import type {
  CompanyStatus,
  FacetCount,
  FilterState,
  IndexedCompany,
  MatchTier,
  QueryNotice,
  SearchMatch,
  SearchResponse,
  SortOption,
} from '../types/company';
import { MATCH_TIER_RANK } from '../types/company';

const EMBEDDED_CIN_REGEX = /(?<![A-Z0-9])[LU]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6}(?![A-Z0-9])/i;
const MAX_QUERY_LENGTH = 140;
const TRUNCATE_LENGTH = 80;

const ABBREVIATION_MAP: Record<string, string> = {
  pvt: 'private',
  ltd: 'limited',
  co: 'company',
};

const STATUS_ORDER: Record<CompanyStatus, number> = {
  Active: 0,
  Amalgamated: 1,
  'Under Liquidation': 2,
  'Strike Off': 3,
};

// ---------------------------------------------------------------------------
// Text Normalization Helpers (shared with csv.ts for consistent indexing)
// ---------------------------------------------------------------------------

/**
 * Lowercases, strips punctuation/parentheses, expands legal abbreviations
 * (pvt -> private, ltd -> limited, co -> company, & -> and), and collapses spaces.
 */
export function normalizeText(raw: string): string {
  if (!raw) return '';
  const cleaned = raw
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[()\-./,\\'"[\]{}:;!?@#$%^*+=_~`<>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return '';
  return cleaned
    .split(' ')
    .map((tok) => ABBREVIATION_MAP[tok] ?? tok)
    .join(' ');
}

export function toCompact(normalized: string): string {
  return normalized.replace(/\s+/g, '');
}

/** Strips trailing legal suffixes ("private limited" / "limited") while keeping "india". */
export function toCoreName(normalized: string): string {
  return normalized.replace(/\s+(private\s+limited|limited)$/, '').trim();
}

/** Strips "india" and legal suffixes for near-twin / family grouping. */
export function toCoreFamilyKey(normalized: string): string {
  return normalized
    .replace(/\s+(private\s+limited|limited)$/, '')
    .replace(/\bindia\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokenize(normalized: string): string[] {
  return normalized ? normalized.split(' ').filter(Boolean) : [];
}

// ---------------------------------------------------------------------------
// Distance & OCR Utilities
// ---------------------------------------------------------------------------

/** Optimal String Alignment (restricted Damerau-Levenshtein) distance. */
function damerauLevenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  if (a === b) return 0;

  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let best = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        best = Math.min(best, dp[i - 2][j - 2] + 1);
      }
      dp[i][j] = best;
    }
  }
  return dp[m][n];
}

function phoneticFold(token: string): string {
  return token.replace(/ph/g, 'f').replace(/y/g, 'i');
}

function maxFuzzyDistance(len: number): number {
  if (len <= 3) return 0;
  if (len <= 7) return 1;
  return 2;
}

/**
 * Position-aware OCR repair for 21-char Indian CINs:
 *   digit positions (1-5, 8-11, 15-20): O->0, I/L->1, S->5
 *   letter positions (0, 6-7, 12-14): 0->O, 1->I
 */
function repairCinOcr(cleanCin: string): string {
  if (cleanCin.length !== 21) return cleanCin;
  const letterPositions = new Set([0, 6, 7, 12, 13, 14]);
  const digitMap: Record<string, string> = { O: '0', I: '1', L: '1', S: '5' };
  const letterMap: Record<string, string> = { '0': 'O', '1': 'I' };

  let out = '';
  for (let i = 0; i < cleanCin.length; i++) {
    const ch = cleanCin[i];
    out += letterPositions.has(i) ? (letterMap[ch] ?? ch) : (digitMap[ch] ?? ch);
  }
  return out;
}

function isCinLikeQuery(cleanCin: string): boolean {
  return (
    /^[UL]\d/.test(cleanCin) ||
    /^\d{1,6}$/.test(cleanCin) ||
    /^\d{5}[A-Z]{2}/.test(cleanCin) ||
    (cleanCin.length >= 14 && /\d/.test(cleanCin))
  );
}

/** Returns the original-cased token from the raw company name corresponding to a canonical token. */
function findDisplayToken(rawText: string, canonicalToken: string): string {
  const words = rawText.split(/[\s()\-./,\\'"[\]{}:;!?]+/).filter(Boolean);
  for (const word of words) {
    if (normalizeText(word) === canonicalToken) {
      return word;
    }
  }
  return canonicalToken.charAt(0).toUpperCase() + canonicalToken.slice(1);
}

// ---------------------------------------------------------------------------
// Internal Candidate Evaluation
// ---------------------------------------------------------------------------

interface ScoredMatch {
  match: SearchMatch;
  fuzzyEdits: number;
  coverage: number;
  startsWithQuery?: boolean;
}

interface TokenCandidate {
  fieldIndex: number;
  token: string;
  kind: 'exact' | 'prefix' | 'fuzzy';
  edits: number;
}

function evaluateSingleToken(
  qt: string,
  fieldTokens: string[],
  used: Set<number>,
): TokenCandidate | null {
  const maxDist = maxFuzzyDistance(qt.length);
  const qtPhonetic = qt.length >= 5 ? phoneticFold(qt) : qt;
  let best: TokenCandidate | null = null;

  for (let j = 0; j < fieldTokens.length; j++) {
    if (used.has(j)) continue;
    const ft = fieldTokens[j];

    if (ft === qt) {
      return { fieldIndex: j, token: ft, kind: 'exact', edits: 0 };
    }

    if (ft.startsWith(qt) || (qt === 'pv' && ft === 'private') || (qt === 'lt' && ft === 'limited')) {
      if (!best || best.kind === 'fuzzy') {
        best = { fieldIndex: j, token: ft, kind: 'prefix', edits: 0 };
      }
      continue;
    }

    if (maxDist > 0 && Math.abs(ft.length - qt.length) <= maxDist) {
      let dist = damerauLevenshtein(qt, ft);
      if (dist > maxDist && qt.length >= 5 && ft.length >= 5) {
        const ftPhonetic = phoneticFold(ft);
        if (ftPhonetic !== ft || qtPhonetic !== qt) {
          dist = Math.min(dist, damerauLevenshtein(qtPhonetic, ftPhonetic));
        }
      }
      if (dist <= maxDist) {
        if (!best || (best.kind === 'fuzzy' && dist < best.edits)) {
          best = { fieldIndex: j, token: ft, kind: 'fuzzy', edits: dist };
        }
      }
    }
  }

  return best;
}

function matchCin(company: IndexedCompany, cleanCin: string): ScoredMatch | null {
  if (!isCinLikeQuery(cleanCin)) return null;

  if (company.normalizedCin === cleanCin) {
    return {
      match: {
        company,
        tier: 'exact_cin',
        matchedField: 'cin',
        isFuzzy: false,
        matchedTokens: [company.company_number],
      },
      fuzzyEdits: 0,
      coverage: 1,
    };
  }

  const serial = company.normalizedCin.slice(-6);
  const isPartial = company.normalizedCin.startsWith(cleanCin) ||
    serial.startsWith(cleanCin) || (cleanCin.length >= 5 && serial.endsWith(cleanCin));

  if (isPartial) {
    return {
      match: {
        company,
        tier: 'partial_cin',
        matchedField: 'cin',
        isFuzzy: false,
        matchedTokens: [company.company_number],
      },
      fuzzyEdits: 0,
      coverage: cleanCin.length / company.normalizedCin.length,
    };
  }

  if (cleanCin.length >= 14 && cleanCin.length <= 23) {
    const repaired = repairCinOcr(cleanCin);
    const dist = Math.min(
      damerauLevenshtein(cleanCin, company.normalizedCin),
      repaired !== cleanCin ? damerauLevenshtein(repaired, company.normalizedCin) : Infinity,
    );
    if (dist <= 2) {
      return {
        match: {
          company,
          tier: 'fuzzy_cin',
          matchedField: 'cin',
          isFuzzy: true,
          matchedTokens: [company.company_number],
          correctionHint: company.company_number,
        },
        fuzzyEdits: Math.max(1, dist),
        coverage: 1 - dist / company.normalizedCin.length,
      };
    }
  }

  return null;
}

function matchTextField(
  company: IndexedCompany,
  field: 'name' | 'old_name',
  qNorm: string,
  qCompact: string,
  qCore: string,
  qCoreCompact: string,
  qTokens: string[],
): ScoredMatch | null {
  const rawField = field === 'name' ? company.name : company.old_name;
  const fieldNorm = field === 'name' ? company.normalizedName : company.normalizedOldName;
  if (!fieldNorm) return null;
  // A lone initial refers to the company, not every sector or legal suffix.
  if (qNorm.length === 1 && !fieldNorm.startsWith(qNorm)) return null;

  const fieldCompact = field === 'name' ? company.compactName : company.compactOldName;
  const fieldCore = field === 'name' ? company.coreName : company.coreOldName;
  const fieldTokens = field === 'name' ? company.nameTokens : company.oldNameTokens;
  const fieldCoreTokens = field === 'name' ? company.nameCoreTokens : company.oldNameCoreTokens;

  if (qNorm === fieldNorm || (qNorm.length >= 4 && qCompact === fieldCompact)) {
    const tier: MatchTier = field === 'name' ? 'exact_name' : 'exact_old_name';
    return {
      match: {
        company,
        tier,
        matchedField: field,
        isFuzzy: false,
        matchedTokens: [...fieldTokens],
      },
      fuzzyEdits: 0,
      coverage: 1,
    };
  }

  const fieldCoreCompact = toCompact(fieldCore);
  if (
    qCore.length > 0 &&
    (qCore === fieldCore || (qCore.length >= 4 && qCoreCompact === fieldCoreCompact))
  ) {
    const tier: MatchTier = field === 'name' ? 'core_name' : 'core_old_name';
    return {
      match: {
        company,
        tier,
        matchedField: field,
        isFuzzy: false,
        matchedTokens: [...fieldCoreTokens],
      },
      fuzzyEdits: 0,
      coverage: 1,
    };
  }

  if (qTokens.length === 0) return null;

  const used = new Set<number>();
  const matchedTokens: string[] = [];
  const prefixLengths: Record<string, number> = {};
  let fuzzyEdits = 0;
  let hasFuzzy = false;
  let correctionHint: string | undefined;

  for (let i = 0; i < qTokens.length; i++) {
    const qt = qTokens[i];
    const nextToken = i + 1 < qTokens.length ? qTokens[i + 1] : null;
    const single = evaluateSingleToken(qt, fieldTokens, used);

    // Adjacent-token join handles split compound brands (e.g. "blue peak" -> "bluepeak").
    let chosen = single;
    let consumedTwo = false;

    if (nextToken) {
      const joined = qt + nextToken;
      const joinedMatch = evaluateSingleToken(joined, fieldTokens, used);
      if (joinedMatch) {
        const extendsSingle =
          single !== null &&
          single.kind !== 'exact' &&
          joinedMatch.fieldIndex === single.fieldIndex;
        const shouldJoin =
          joinedMatch.kind === 'exact' ||
          (!single && (joinedMatch.kind !== 'fuzzy' || joined.length >= 6)) ||
          (extendsSingle &&
            (joinedMatch.kind === 'prefix' ||
              (joined.length >= 6 &&
                !evaluateSingleToken(
                  nextToken,
                  fieldTokens,
                  new Set([...used, single.fieldIndex]),
                ))));
        if (shouldJoin) {
          chosen = joinedMatch;
          consumedTwo = true;
        }
      }
    }

    if (!chosen) return null;

    used.add(chosen.fieldIndex);
    matchedTokens.push(chosen.token);
    if (chosen.kind === 'prefix') {
      prefixLengths[chosen.token] = qt.length + (consumedTwo ? nextToken?.length ?? 0 : 0);
    }
    if (consumedTwo) i++;

    if (chosen.kind === 'fuzzy') {
      hasFuzzy = true;
      fuzzyEdits += chosen.edits;
      if (!correctionHint) {
        correctionHint = findDisplayToken(rawField, chosen.token);
      }
    }
  }

  const tier: MatchTier =
    field === 'name'
      ? hasFuzzy
        ? 'fuzzy_name'
        : 'token_name'
      : hasFuzzy
        ? 'fuzzy_old_name'
        : 'token_old_name';

  return {
    match: {
      company,
      tier,
      matchedField: field,
      isFuzzy: hasFuzzy,
      matchedTokens,
      prefixLengths,
      ...(correctionHint ? { correctionHint } : {}),
    },
    startsWithQuery: fieldCompact.startsWith(qCompact),
    fuzzyEdits,
    // "Limited" shouldn't outrank "Private Limited" just because it has fewer words.
    coverage: matchedTokens.length / Math.max(fieldCoreTokens.length, matchedTokens.length),
  };
}

// ---------------------------------------------------------------------------
// Sorting, Facets & Suggestions
// ---------------------------------------------------------------------------

function compareScoredMatches(a: ScoredMatch, b: ScoredMatch, sort: SortOption): number {
  if (sort === 'name_asc') {
    const byName = a.match.company.name.localeCompare(b.match.company.name);
    return byName !== 0
      ? byName
      : a.match.company.company_number.localeCompare(b.match.company.company_number);
  }
  if (sort === 'incorporated_desc') {
    const byDate = b.match.company.incorporated.localeCompare(a.match.company.incorporated);
    return byDate !== 0
      ? byDate
      : a.match.company.company_number.localeCompare(b.match.company.company_number);
  }
  if (sort === 'incorporated_asc') {
    const byDate = a.match.company.incorporated.localeCompare(b.match.company.incorporated);
    return byDate !== 0
      ? byDate
      : a.match.company.company_number.localeCompare(b.match.company.company_number);
  }
  if (sort === 'capital_desc') {
    const byCap = b.match.company.paid_up_capital_inr - a.match.company.paid_up_capital_inr;
    return byCap !== 0
      ? byCap
      : a.match.company.company_number.localeCompare(b.match.company.company_number);
  }

  // Deterministic relevance order
  const tierDiff = MATCH_TIER_RANK[a.match.tier] - MATCH_TIER_RANK[b.match.tier];
  if (tierDiff !== 0) return tierDiff;

  const editDiff = a.fuzzyEdits - b.fuzzyEdits;
  if (editDiff !== 0) return editDiff;

  if (a.startsWithQuery !== b.startsWithQuery) return a.startsWithQuery ? -1 : 1;

  const covDiff = b.coverage - a.coverage;
  if (Math.abs(covDiff) > 1e-6) return covDiff;

  const aActive = a.match.company.status === 'Active' ? 0 : 1;
  const bActive = b.match.company.status === 'Active' ? 0 : 1;
  if (aActive !== bActive) return aActive - bActive;

  const byName = a.match.company.name.localeCompare(b.match.company.name);
  if (byName !== 0) return byName;

  return a.match.company.company_number.localeCompare(b.match.company.company_number);
}

function buildFacets(items: ScoredMatch[], key: 'state' | 'status'): FacetCount[] {
  const counts = new Map<string, number>();
  for (const item of items) {
    const value = item.match.company[key];
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  const facets = Array.from(counts.entries()).map(([value, count]) => ({ value, count }));
  if (key === 'status') {
    return facets.sort(
      (a, b) =>
        (STATUS_ORDER[a.value as CompanyStatus] ?? 99) -
        (STATUS_ORDER[b.value as CompanyStatus] ?? 99),
    );
  }
  return facets.sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
}

function countExactNameGroups(matches: SearchMatch[]): number {
  const nameCounts = new Map<string, number>();
  for (const m of matches) {
    nameCounts.set(m.company.normalizedName, (nameCounts.get(m.company.normalizedName) ?? 0) + 1);
  }
  let total = 0;
  for (const m of matches) {
    if ((nameCounts.get(m.company.normalizedName) ?? 0) >= 2) total++;
  }
  return total;
}

interface Suggestion {
  display: string;
  edits: number;
  confident: boolean;
}

// Compare complete phrases, not isolated misspellings: fixing a brand must
// never silently discard the sector or a later word the user supplied.
function buildSuggestions(companies: IndexedCompany[], tokens: string[]): Suggestion[] {
  if (!tokens.length || tokens.length > 6 || tokens.some((word) => !/^[a-z]+$/.test(word))) return [];
  const candidates = new Map<string, Suggestion>();

  function consider(words: string[], display: string[]) {
    if (words.length !== tokens.length) return;
    let edits = 0;
    let confident = true;
    for (let i = 0; i < words.length; i++) {
      const word = words[i];
      const typed = tokens[i];
      if (word === typed) continue;
      if (i > 0 && i === tokens.length - 1 && word.startsWith(typed)) {
        display[i] = typed;
        continue;
      }
      if (typed.length < 3) return;
      // An unfinished ending isn't a spelling error. Allow a single typo
      // inside the prefix, including a skipped letter ("aroha" -> "aaroha").
      if (word.length > typed.length && typed[0] === word[0] &&
          (damerauLevenshtein(word.slice(0, typed.length + 1), typed) === 1 ||
           damerauLevenshtein(word.slice(0, typed.length), typed) === 1)) {
        edits++;
        continue;
      }
      const length = Math.max(word.length, typed.length);
      if (Math.abs(word.length - typed.length) > 3) return;
      const distance = damerauLevenshtein(word, typed);
      edits += distance;
      if (edits > 3 || distance > length * 0.4) return;
      if (distance > length * 0.25 || typed[0] !== word[0]) confident = false;
    }
    if (edits) {
      const key = display.join(' ');
      candidates.set(key, { display: key, edits, confident: confident && edits <= 2 });
    }
  }

  const seen = new Set<string>();
  for (const company of companies) {
    for (const name of [company.name, company.old_name]) {
      if (!name || seen.has(name)) continue;
      seen.add(name);
      const words = name.split(/\s+/);
      const normalized = name === company.name ? company.nameTokens : company.oldNameTokens;
      if (tokens.length === 1) {
        // For three-letter typos, compare name starts only. Otherwise
        // "aro" ties Aarohan with the sector Agro. Literal matches ran first.
        const limit = tokens[0].length === 3 ? 1 : 2;
        for (let i = 0; i < Math.min(limit, normalized.length); i++) {
          consider([normalized[i]], [words[i]]);
        }
      } else if (tokens.length <= normalized.length) {
        consider(normalized.slice(0, tokens.length), words.slice(0, tokens.length));
      }
    }
  }

  return [...candidates.values()]
    .sort((a, b) => a.edits - b.edits || a.display.localeCompare(b.display))
    .slice(0, 4);
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Deterministic client-side search across all pre-indexed companies.
 * Computes self-excluding state and status facets for filter-conflict recovery.
 */
export function searchCompanies(
  companies: IndexedCompany[],
  query: string,
  filters: FilterState = { states: [], statuses: [] },
  sort: SortOption = 'relevance',
  original = false,
): SearchResponse {
  const rawTrimmed = query.trim();
  const stateSet = new Set(filters.states);
  const statusSet = new Set(filters.statuses);

  let effectiveQuery = rawTrimmed;
  let notice: QueryNotice | null = null;

  if (rawTrimmed.length > 30) {
    const embedded = EMBEDDED_CIN_REGEX.exec(rawTrimmed);
    if (embedded) {
      const extractedCin = embedded[0].toUpperCase();
      effectiveQuery = extractedCin;
      notice = {
        type: 'long_query_cin_extracted',
        message: `Extracted CIN ${extractedCin} from your pasted text.`,
        extractedCin,
      };
    } else if (rawTrimmed.length > MAX_QUERY_LENGTH) {
      effectiveQuery = rawTrimmed.slice(0, TRUNCATE_LENGTH).trim();
      notice = {
        type: 'long_query_truncated',
        message:
          'That looks like a very long input. Showing results for the first 80 characters — try entering just the company name or 21-character CIN.',
      };
    }
  }

  const cleanCin = effectiveQuery.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const qNorm = normalizeText(effectiveQuery);
  const qCompact = toCompact(qNorm);
  const qCore = toCoreName(qNorm);
  const qCoreCompact = toCompact(qCore);
  const qTokens = tokenize(qNorm);

  let unfilteredScored: ScoredMatch[];

  if (!rawTrimmed) {
    unfilteredScored = companies.map((company) => ({
      match: {
        company,
        tier: 'exact_name' as const,
        matchedField: 'name' as const,
        isFuzzy: false,
        matchedTokens: [],
      },
      fuzzyEdits: 0,
      coverage: 1,
    }));
  } else if (qNorm.length === 0 && cleanCin.length === 0) {
    return {
      matches: [],
      unfilteredMatchCount: 0,
      totalDatasetCount: companies.length,
      stateFacets: [],
      statusFacets: [],
      suggestions: [],
      notice: {
        type: 'punctuation_only',
        message: 'Enter letters, numbers, or a 21-character CIN to search.',
      },
      effectiveQuery,
      exactNameGroupsInResults: 0,
    };
  } else {
    unfilteredScored = [];
    for (const company of companies) {
      const candidates: ScoredMatch[] = [];
      const cinMatch = matchCin(company, cleanCin);
      if (cinMatch) candidates.push(cinMatch);

      if (qNorm.length > 0) {
        const nameMatch = matchTextField(
          company,
          'name',
          qNorm,
          qCompact,
          qCore,
          qCoreCompact,
          qTokens,
        );
        if (nameMatch && !(original && nameMatch.match.isFuzzy)) candidates.push(nameMatch);

        const oldMatch = matchTextField(
          company,
          'old_name',
          qNorm,
          qCompact,
          qCore,
          qCoreCompact,
          qTokens,
        );
        if (oldMatch && !(original && oldMatch.match.isFuzzy)) candidates.push(oldMatch);
      }

      if (candidates.length > 0) {
        candidates.sort((a, b) => compareScoredMatches(a, b, 'relevance'));
        unfilteredScored.push(candidates[0]);
      }
    }
  }

  let correction: string | undefined;
  let similarOnly = false;
  let suggestions: string[] = [];
  if (!notice && !/\d/.test(effectiveQuery) && rawTrimmed) {
    if (unfilteredScored.length === 0) {
      const choices = buildSuggestions(companies, qTokens);
      const [best, runnerUp] = choices;
      suggestions = choices.map((choice) => choice.display);
      if (!original && best?.confident && best.edits !== runnerUp?.edits) {
        // A single non-correcting pass keeps facets, ranking and provenance
        // identical to searching for the suggested spelling directly.
        const corrected = searchCompanies(companies, best.display, filters, sort, true);
        if (corrected.unfilteredMatchCount) return { ...corrected, correction: best.display };
      } else if (!original && best) {
        // Preview equally close spellings without silently choosing one.
        // Merge before filtering so counts and filter recovery stay accurate.
        const byCin = new Map<string, ScoredMatch>();
        for (const choice of choices.slice(0, 3)) {
          if (choice.edits !== best.edits) break;
          const preview = searchCompanies(companies, choice.display, undefined, 'relevance', true);
          for (const match of preview.matches) {
            const cin = match.company.company_number;
            const previous = byCin.get(cin);
            if (previous && previous.match.matchedField !== 'old_name') continue;
            byCin.set(cin, {
              match: {
                ...match, isFuzzy: true, correctionHint: choice.display,
                tier: match.matchedField === 'name' ? 'fuzzy_name' : 'fuzzy_old_name',
              },
              fuzzyEdits: choice.edits,
              coverage: 1,
            });
          }
        }
        unfilteredScored = [...byCin.values()];
        similarOnly = unfilteredScored.length > 0;
      }
    } else if (qTokens.length === 1 && qNorm.length === 3 &&
        !companies.some(c => c.normalizedName.startsWith(qNorm) || c.normalizedOldName.startsWith(qNorm))) {
      // A sector prefix like "tra" can also be a mistyped name. Keep the
      // literal results and let the user choose the alternative explicitly.
      suggestions = buildSuggestions(companies, qTokens)
        .filter(choice => choice.confident)
        .map(choice => choice.display);
    } else if (unfilteredScored.every(({ match }) => match.isFuzzy)) {
      const hints = new Set(unfilteredScored.map(({ match }) => match.correctionHint));
      if (qTokens.length === 1 && hints.size === 1) {
        correction = unfilteredScored[0].match.correctionHint;
      } else {
        suggestions = buildSuggestions(companies, qTokens).map(choice => choice.display);
        similarOnly = true;
      }
    }
  }

  // Self-excluding facets: state facets ignore selected states; status facets ignore selected statuses.
  const forStateFacets =
    statusSet.size === 0
      ? unfilteredScored
      : unfilteredScored.filter((item) => statusSet.has(item.match.company.status));
  const forStatusFacets =
    stateSet.size === 0
      ? unfilteredScored
      : unfilteredScored.filter((item) => stateSet.has(item.match.company.state));

  const filteredScored = unfilteredScored.filter(
    (item) =>
      (stateSet.size === 0 || stateSet.has(item.match.company.state)) &&
      (statusSet.size === 0 || statusSet.has(item.match.company.status)),
  );

  const effectiveSort: SortOption = !rawTrimmed && sort === 'relevance' ? 'name_asc' : sort;
  filteredScored.sort((a, b) => compareScoredMatches(a, b, effectiveSort));

  const matches = filteredScored.map((item) => item.match);

  return {
    matches,
    unfilteredMatchCount: unfilteredScored.length,
    totalDatasetCount: companies.length,
    stateFacets: buildFacets(forStateFacets, 'state'),
    statusFacets: buildFacets(forStatusFacets, 'status'),
    suggestions,
    similarOnly,
    correction,
    notice,
    effectiveQuery,
    exactNameGroupsInResults: countExactNameGroups(matches),
  };
}

/**
 * Returns other companies sharing the same core family key (exact-name twins first,
 * then Active first, then state, name, and CIN for deterministic ordering).
 */
export function getNearTwins(
  company: IndexedCompany,
  allCompanies: IndexedCompany[],
): IndexedCompany[] {
  return allCompanies
    .filter(
      (candidate) =>
        candidate.company_number !== company.company_number &&
        candidate.coreFamilyKey === company.coreFamilyKey,
    )
    .sort((a, b) => {
      const aExact = a.normalizedName === company.normalizedName ? 0 : 1;
      const bExact = b.normalizedName === company.normalizedName ? 0 : 1;
      if (aExact !== bExact) return aExact - bExact;

      const aActive = a.status === 'Active' ? 0 : 1;
      const bActive = b.status === 'Active' ? 0 : 1;
      if (aActive !== bActive) return aActive - bActive;

      const byState = a.state.localeCompare(b.state);
      if (byState !== 0) return byState;

      const byName = a.name.localeCompare(b.name);
      if (byName !== 0) return byName;

      return a.company_number.localeCompare(b.company_number);
    });
}
