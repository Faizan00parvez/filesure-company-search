import { describe, expect, it } from 'vitest';
import type { FilterState } from '../types/company';
import { findHighlightRanges } from '../components/HighlightText';
import { ALL_STATES, ALL_STATUSES, loadCompanies, parseCsv } from './csv';
import { formatDate, formatInrCompact, formatInrExact, getCompanyAgeYears, parseCin } from './format';
import { getNearTwins, normalizeText, searchCompanies } from './search';

const companies = loadCompanies();

describe('Spelling recovery', () => {
  it('keeps records visible while a misspelled name is still being typed', () => {
    const expected = searchCompanies(companies, 'Aarohan').matches;
    expect(expected).toHaveLength(19);
    for (const query of ['aro', 'aroh', 'aroha', 'arohan', 'aroha', 'aroh', 'aro']) {
      const result = searchCompanies(companies, query);
      expect(result.correction).toBe('Aarohan');
      expect(result.matches.map(m => m.company.company_number).sort())
        .toEqual(expected.map(m => m.company.company_number).sort());
    }
    expect(searchCompanies(companies, 'aroha ag').matches)
      .toEqual(searchCompanies(companies, 'Aarohan ag').matches);
    expect(searchCompanies(companies, 'habou').correction).toBe('Harbourly');
  });

  it('starts typo recovery at three letters and prefers literal sector prefixes', () => {
    expect(searchCompanies(companies, 'ar').correction).toBeUndefined();
    expect(searchCompanies(companies, 'hab').correction).toBe('Harbourly');
    const sector = searchCompanies(companies, 'agr');
    expect(sector.correction).toBeUndefined();
    expect(sector.matches.some(m => m.company.name.includes('Agro'))).toBe(true);
  });

  it.each([
    ['tra', 'Trading', 'Tarangini'],
    ['che', 'Chemicals', 'Chandika'],
    ['ele', 'Electricals', 'Everline'],
    ['pac', 'Packaging', 'Parvatiya'],
    ['log', 'Logistics', 'Lotusfield'],
    ['inf', 'Infra', 'Indrayani'],
    ['agr', 'Agro', 'Aarohan'],
  ])('keeps %s sector results and offers the similar company name', (query, sector, brand) => {
    const result = searchCompanies(companies, query);
    expect(result.correction).toBeUndefined();
    expect(result.matches.some(m => m.company.name.includes(sector))).toBe(true);
    expect(result.suggestions).toContain(brand);
    expect(searchCompanies(companies, brand.slice(0, 3)).suggestions).toEqual([]);
  });

  it('shows the entire Harbourly family, including 7 former names, without a second search', () => {
    const result = searchCompanies(companies, 'haborly');
    expect(result.correction).toBe('Harbourly');
    expect(result.matches).toHaveLength(34);
    expect(result.matches.filter((m) => m.matchedField === 'old_name')).toHaveLength(7);
    expect(result.matches.map((m) => m.company.company_number))
      .toEqual(searchCompanies(companies, 'Harbourly').matches.map((m) => m.company.company_number));
  });

  it('keeps the sector, filters, facets and sort when correcting a brand', () => {
    const filters: FilterState = { states: ['Telangana'], statuses: ['Active'] };
    const result = searchCompanies(companies, 'haborly trading', filters, 'capital_desc');
    expect(result.correction).toBe('Harbourly Trading');
    expect(result.matches.map((m) => m.company.company_number)).toContain('U98736TG2000PTC157129');
    const expected = searchCompanies(companies, 'Harbourly Trading', filters, 'capital_desc');
    expect(result.matches).toEqual(expected.matches);
    expect(result.stateFacets).toEqual(expected.stateFacets);
    expect(result.statusFacets).toEqual(expected.statusFacets);
    for (const prefix of ['t', 'tr', 'tra', 'trad', 'tradi', 'tradin']) {
      const partial = searchCompanies(companies, `haborly ${prefix}`);
      expect(partial.matches.some((m) => m.company.company_number === 'U98736TG2000PTC157129')).toBe(true);
    }
    expect(searchCompanies(companies, 'haborly nonsense').matches).toHaveLength(0);
  });

  it('allows opting out without immediately applying the same correction', () => {
    for (const query of ['haborly', 'aarohn', 'aroha', 'aro']) {
      const result = searchCompanies(companies, query, undefined, 'relevance', true);
      expect(result.matches).toHaveLength(0);
      expect(result.correction).toBeUndefined();
      expect(result.suggestions.length).toBeGreaterThan(0);
    }
  });

  it('does not pick a winner for tied candidates or auto-apply a weak guess', () => {
    const tied = ['Harbourly', 'Habborrly'].map((brand, index) => {
      const name = `${brand} Foods Limited`;
      const normalizedName = normalizeText(name);
      const nameTokens = normalizedName.split(' ');
      return {
        ...companies[index], name, normalizedName, nameTokens,
        compactName: nameTokens.join(''),
        coreName: nameTokens.slice(0, 2).join(' '),
        nameCoreTokens: nameTokens.slice(0, 2),
        old_name: '', normalizedOldName: '', oldNameTokens: [],
      };
    });
    const result = searchCompanies(tied, 'haborly');
    expect(result.correction).toBeUndefined();
    expect(result.suggestions).toHaveLength(2);
    expect(result.matches.map(m => m.company.company_number).sort())
      .toEqual(tied.map(c => c.company_number).sort());
    const weak = searchCompanies(companies, 'haborli');
    expect(weak.correction).toBeUndefined();
    expect(weak.suggestions).toContain('Harbourly');
    expect(weak.similarOnly).toBe(true);
    expect(weak.matches).toHaveLength(34);
    expect(weak.matches.filter(m => m.matchedField === 'old_name')).toHaveLength(7);
    expect(weak.matches.every(m => m.isFuzzy)).toBe(true);
    expect(searchCompanies(companies, 'haborli', undefined, 'relevance', true).matches).toEqual([]);
  });

  it('keeps filters, sorting and counts for similar results', () => {
    const filters: FilterState = { states: ['Telangana'], statuses: ['Active'] };
    const preview = searchCompanies(companies, 'haborli trading', filters, 'capital_desc');
    const accepted = searchCompanies(companies, 'Harbourly Trading', filters, 'capital_desc');
    expect(preview.suggestions).toContain('Harbourly Trading');
    expect(preview.matches.map(m => m.company)).toEqual(accepted.matches.map(m => m.company));
    expect(preview.stateFacets).toEqual(accepted.stateFacets);
    expect(preview.statusFacets).toEqual(accepted.statusFacets);
    expect(preview.unfilteredMatchCount).toBe(2);
  });

  it('suggests the whole phrase when both words have typos', () => {
    const result = searchCompanies(companies, 'manthn logisitcs');
    expect(result.suggestions).toContain('Manthan Logistics');
    expect(result.matches).toHaveLength(7);
    expect(result.similarOnly).toBe(true);
  });

  it('leaves real names, CINs, pasted text and unrelated input alone', () => {
    for (const query of ['Harbourly', 'U16488TG1997PTC100685', 'zqxwvbkj', '!!!', 'x'.repeat(500)]) {
      const result = searchCompanies(companies, query);
      expect(result.correction).toBeUndefined();
      expect(result.suggestions).toEqual([]);
    }
  });
});

describe('Search while typing', () => {
  it('finds current and former names from their initial, without matching suffixes', () => {
    const { matches } = searchCompanies(companies, ' A ');
    expect(matches.filter((m) => m.matchedField === 'name')).toHaveLength(17);
    expect(matches.filter((m) => m.matchedField === 'old_name')).toHaveLength(2);
    expect(matches.every((m) => m.matchedField !== 'cin' && m.company[m.matchedField].startsWith('A'))).toBe(true);
    expect(matches[0].matchedField).toBe('name');
  });

  it('keeps every current and former name findable at every keystroke', () => {
    for (const field of ['name', 'old_name'] as const) {
      const queries = new Map<string, Set<string>>();
      for (const company of companies) {
        const name = company[field];
        if (!name) continue;
        for (let end = 1; end <= name.length; end++) {
          const prefix = name.slice(0, end);
          if (!queries.has(prefix)) queries.set(prefix, new Set());
          queries.get(prefix)!.add(company.company_number);
        }
      }
      for (const [prefix, expected] of queries) {
        const subset = companies.filter((company) => expected.has(company.company_number));
        expect(searchCompanies(subset, prefix).matches.length, prefix).toBe(expected.size);
      }
    }
  });

  it('ranks leading names before sector matches and respects filters', () => {
    const { matches } = searchCompanies(companies, 'in');
    expect(matches[0].company.name).toMatch(/^Indrayani/);
    expect(matches.some((m) => m.company.name.includes(' Infra'))).toBe(true);
    const filtered = searchCompanies(companies, 'a', { states: ['Telangana'], statuses: ['Amalgamated'] });
    expect(filtered.matches.map((m) => m.company.company_number)).toContain('U62177TG1996PTC124660');
    expect(filtered.matches.every(({ company }) => company.state === 'Telangana' && company.status === 'Amalgamated')).toBe(true);
  });

  it('highlights only typed letters, even in a second word', () => {
    for (const query of ['a', 'aa', 'aar', 'aarohan a', 'aarohan ag']) {
      const match = searchCompanies(companies, query).matches.find((m) => m.company.name === 'Aarohan Agro Limited')!;
      expect(findHighlightRanges(match.company.name, match.matchedTokens, undefined, match.prefixLengths))
        .toEqual([{ start: 0, end: query.length }]);
    }
  });

  it('matches every partial CIN and registration prefix without treating U alone as all 600 records', () => {
    expect(searchCompanies(companies, 'U').matches.every((m) => m.matchedField !== 'cin')).toBe(true);
    const cin = 'U16488TG1997PTC100685';
    for (const text of [cin, cin.slice(-6)]) {
      for (let n = text === cin ? 2 : 1; n <= text.length; n++) {
        const prefix = text.slice(0, n);
        expect(searchCompanies(companies, prefix).matches.some((m) => m.company.company_number === cin), prefix).toBe(true);
      }
    }
  });

  it('offers a correction for an actual typo, not an incomplete initial', () => {
    expect(searchCompanies(companies, 'aarohn').matches[0].correctionHint).toBe('Aarohan');
    expect(searchCompanies(companies, 'x').suggestions).toEqual([]);
  });
});

describe('CSV loader & dataset integrity', () => {
  it('loads all 600 companies cleanly with pre-indexed fields', () => {
    expect(companies).toHaveLength(600);
    expect(ALL_STATES).toHaveLength(10);
    expect(ALL_STATUSES).toEqual(['Active', 'Amalgamated', 'Under Liquidation', 'Strike Off']);

    const cinSet = new Set(companies.map((c) => c.company_number));
    expect(cinSet.size).toBe(600);

    for (const company of companies) {
      expect(company.normalizedCin).toHaveLength(21);
      expect(company.entityType === 'Private' || company.entityType === 'Public').toBe(true);
      expect(company.incorporatedYear).toBeGreaterThanOrEqual(1980);
      expect(Number.isFinite(company.paid_up_capital_inr)).toBe(true);
    }
  });

  it('handles RFC-4180 quoted fields, escaped quotes, BOM, and CRLF', () => {
    const sample = '\uFEFFa,b,c\r\n"hello, world","say ""hi""",123\r\nplain,value,456\r\n';
    expect(parseCsv(sample)).toEqual([
      ['a', 'b', 'c'],
      ['hello, world', 'say "hi"', '123'],
      ['plain', 'value', '456'],
    ]);
  });
});

describe('CIN search & OCR recovery', () => {
  it('matches an exact CIN', () => {
    const res = searchCompanies(companies, 'U16488TG1997PTC100685');
    expect(res.matches).toHaveLength(1);
    expect(res.matches[0].tier).toBe('exact_cin');
    expect(res.matches[0].matchedField).toBe('cin');
    expect(res.matches[0].isFuzzy).toBe(false);
    expect(res.matches[0].company.name).toBe('Manthan Logistics Private Limited');
  });

  it('matches lowercase and dashed CIN as exact_cin', () => {
    const res = searchCompanies(companies, 'u16488-tg-1997-ptc-100685');
    expect(res.matches).toHaveLength(1);
    expect(res.matches[0].tier).toBe('exact_cin');
    expect(res.matches[0].company.company_number).toBe('U16488TG1997PTC100685');
  });

  it('matches partial CIN prefix', () => {
    const res = searchCompanies(companies, 'U16488TG1997');
    expect(res.matches.length).toBeGreaterThanOrEqual(1);
    expect(res.matches[0].tier).toBe('partial_cin');
    expect(res.matches[0].company.company_number).toBe('U16488TG1997PTC100685');
  });

  it('matches last 6 digits of a CIN', () => {
    const res = searchCompanies(companies, '100685');
    expect(res.matches).toHaveLength(1);
    expect(res.matches[0].tier).toBe('partial_cin');
    expect(res.matches[0].company.company_number).toBe('U16488TG1997PTC100685');
  });

  it('matches uppercase hyphenated CIN as exact_cin', () => {
    const res = searchCompanies(companies, 'U16488-TG-1997-PTC-100685');
    expect(res.matches).toHaveLength(1);
    expect(res.matches[0].tier).toBe('exact_cin');
    expect(res.matches[0].company.company_number).toBe('U16488TG1997PTC100685');
  });

  it('matches last 6 digits "100000" for the first company (Chandika Textiles Private Limited)', () => {
    const res = searchCompanies(companies, '100000');
    expect(res.matches).toHaveLength(1);
    expect(res.matches[0].tier).toBe('partial_cin');
    expect(res.matches[0].company.company_number).toBe('U63241UP2023PTC100000');
    expect(res.matches[0].company.name).toBe('Chandika Textiles Private Limited');
  });

  it('recovers from adjacent transposition typo in CIN', () => {
    const res = searchCompanies(companies, 'U16488TG1997PTC100658');
    expect(res.matches.length).toBeGreaterThanOrEqual(1);
    expect(res.matches[0].tier).toBe('fuzzy_cin');
    expect(res.matches[0].isFuzzy).toBe(true);
    expect(res.matches[0].company.company_number).toBe('U16488TG1997PTC100685');
    expect(res.matches[0].correctionHint).toBe('U16488TG1997PTC100685');
  });

  it('recovers from OCR O/0 confusion in CIN digit positions', () => {
    const res = searchCompanies(companies, 'U16488TG1997PTC1OO685');
    expect(res.matches.length).toBeGreaterThanOrEqual(1);
    expect(res.matches[0].tier).toBe('fuzzy_cin');
    expect(res.matches[0].isFuzzy).toBe(true);
    expect(res.matches[0].company.company_number).toBe('U16488TG1997PTC100685');
  });

  it('extracts embedded 21-character CIN from a 300-character pasted invoice', () => {
    const invoice =
      'TAX INVOICE #FS-2026-99184 | Issued for corporate compliance review and GST reconciliation purposes. ' +
      'Please remit payment against the following legal entity record on file with MCA: ' +
      'Vendor CIN U16488TG1997PTC100685 (registered office Telangana). ' +
      'Reference PO-88392014 due within thirty calendar days from receipt.';
    expect(invoice.length).toBeGreaterThan(280);

    const res = searchCompanies(companies, invoice);
    expect(res.notice?.type).toBe('long_query_cin_extracted');
    expect(res.notice?.extractedCin).toBe('U16488TG1997PTC100685');
    expect(res.matches).toHaveLength(1);
    expect(res.matches[0].tier).toBe('exact_cin');
    expect(res.matches[0].company.company_number).toBe('U16488TG1997PTC100685');
  });

  it('extracts embedded CIN U91543WB1991PTC100411 from a 500-character pasted invoice', () => {
    const invoice =
      'TAX INVOICE #INV-2026-440192 | Vendor master compliance verification packet for statutory audit and annual filing reconciliation. ' +
      'Please verify legal entity details directly against Ministry of Corporate Affairs (MCA) records before releasing payment batch #77812. ' +
      'Registered entity reference CIN: U91543WB1991PTC100411 — West Bengal RoC jurisdiction, GSTIN verification pending final sign-off from treasury. ' +
      'Bank remittance instructions remain unchanged; quote invoice reference on all NEFT/RTGS advices.';
    expect(invoice.length).toBeGreaterThanOrEqual(480);

    const res = searchCompanies(companies, invoice);
    expect(res.notice?.type).toBe('long_query_cin_extracted');
    expect(res.notice?.extractedCin).toBe('U91543WB1991PTC100411');
    expect(res.matches).toHaveLength(1);
    expect(res.matches[0].tier).toBe('exact_cin');
    expect(res.matches[0].company.name).toBe('Quillon Agro India Private Limited');
  });
});

describe('Name normalization, abbreviations & compound brands', () => {
  it('matches exact name and differentiates Private Limited vs Limited', () => {
    const exactPrivate = searchCompanies(companies, 'Manthan Logistics Private Limited');
    const exactTier = exactPrivate.matches.filter((m) => m.tier === 'exact_name');
    expect(exactTier).toHaveLength(5);
    expect(exactTier.every((m) => m.company.name === 'Manthan Logistics Private Limited')).toBe(true);

    const exactPublic = searchCompanies(companies, 'Manthan Logistics Limited');
    expect(exactPublic.matches[0].tier).toBe('exact_name');
    expect(exactPublic.matches[0].company.name).toBe('Manthan Logistics Limited');
    expect(exactPublic.matches[0].company.entityType).toBe('Public');
  });

  it('expands Pvt Ltd abbreviations to match Private Limited', () => {
    const res = searchCompanies(companies, 'Manthan Logistics Pvt Ltd');
    const exactTier = res.matches.filter((m) => m.tier === 'exact_name');
    expect(exactTier).toHaveLength(5);
    expect(normalizeText('Everline Foods Pvt. Ltd.')).toBe('everline foods private limited');
  });

  it('handles parentheses around (India) identically to India', () => {
    const withParens = searchCompanies(companies, 'Girnar Infra (India) Limited');
    const withoutParens = searchCompanies(companies, 'Girnar Infra India Limited');
    expect(withParens.matches[0].tier).toBe('exact_name');
    expect(withParens.matches.map((m) => m.company.company_number)).toEqual(
      withoutParens.matches.map((m) => m.company.company_number),
    );
  });

  it('matches split compound brands (blue peak, lotus field, west brook)', () => {
    const bluePeak = searchCompanies(companies, 'blue peak');
    expect(bluePeak.matches.length).toBeGreaterThan(0);
    expect(bluePeak.matches.every((m) => /bluepeak/i.test(m.company.name) || /bluepeak/i.test(m.company.old_name))).toBe(true);

    const lotusField = searchCompanies(companies, 'lotus field');
    expect(lotusField.matches.length).toBeGreaterThan(0);
    expect(lotusField.matches.every((m) => /lotusfield/i.test(m.company.name) || /lotusfield/i.test(m.company.old_name))).toBe(true);

    const westBrook = searchCompanies(companies, 'west brook');
    expect(westBrook.matches.length).toBeGreaterThan(0);
    expect(westBrook.matches.every((m) => /westbrooke/i.test(m.company.name) || /westbrooke/i.test(m.company.old_name))).toBe(true);

    const bluePeakSoftware = searchCompanies(companies, 'Blue peak software');
    expect(bluePeakSoftware.matches.length).toBeGreaterThan(0);
    expect(
      bluePeakSoftware.matches.every(
        (m) =>
          /bluepeak\s+software/i.test(m.company.name) ||
          /bluepeak\s+software/i.test(m.company.old_name),
      ),
    ).toBe(true);
  });
});

describe('Fuzzy spelling tolerance & short-token precision', () => {
  it.each([
    ['Vasundhara', 'Vasundhra'],
    ['Harborly', 'Harbourly'],
    ['Quilon', 'Quillon'],
    ['Arohan', 'Aarohan'],
    ['Zefirus', 'Zephyrus'],
    ['Manthan Logistcs', 'Logistics'],
  ])('corrects "%s" with hint "%s"', (query, expectedHint) => {
    const res = searchCompanies(companies, query);
    expect(res.matches.length).toBeGreaterThan(0);
    expect(res.matches[0].isFuzzy).toBe(true);
    expect(res.matches[0].correctionHint).toBe(expectedHint);
    expect(res.matches[0].company.name.toLowerCase()).toContain(expectedHint.toLowerCase());
  });

  it('matches Indian brand variants (Sahiadri/Sahyadri, Kaveri Trading, Nilgiri/Nilgirika, Rangolia)', () => {
    for (const q of ['Sahiadri', 'Sahyadri']) {
      const res = searchCompanies(companies, q);
      expect(res.matches.length, `expected matches for "${q}"`).toBeGreaterThan(0);
      expect(res.matches.every((m) => /sahyadriya/i.test(m.company.name) || /sahyadriya/i.test(m.company.old_name))).toBe(true);
    }

    const kaveri = searchCompanies(companies, 'Kaveri Trading');
    expect(kaveri.matches.length).toBeGreaterThan(0);
    expect(kaveri.matches.some((m) => /kaveriya\s+trading/i.test(m.company.name))).toBe(true);

    for (const q of ['Nilgiri', 'Nilgirika']) {
      const res = searchCompanies(companies, q);
      expect(res.matches.length, `expected matches for "${q}"`).toBeGreaterThan(0);
      expect(res.matches.some((m) => /nilgirica/i.test(m.company.name))).toBe(true);
    }

    const rangolia = searchCompanies(companies, 'Rangolia');
    expect(rangolia.matches.length).toBeGreaterThan(0);
    expect(rangolia.matches.some((m) => /rangoliya/i.test(m.company.name))).toBe(true);
  });

  it('prevents short-token overreach ("ag" matches Agro, never Packaging)', () => {
    const res = searchCompanies(companies, 'ag');
    expect(res.matches.length).toBeGreaterThan(0);
    for (const m of res.matches) {
      const target = m.matchedField === 'old_name' ? m.company.old_name : m.company.name;
      expect(target.toLowerCase()).toMatch(/\bag/);
      expect(m.matchedTokens.every((t) => t.startsWith('ag'))).toBe(true);
      expect(m.matchedTokens).not.toContain('packaging');
    }
  });
});

describe('Old names, collisions & near-twin preservation', () => {
  it('finds companies via old_name with both Pvt Ltd and Private Limited', () => {
    const shortRes = searchCompanies(companies, 'Everline Foods Pvt Ltd');
    const longRes = searchCompanies(companies, 'Everline Foods Private Limited');

    for (const res of [shortRes, longRes]) {
      expect(res.matches).toHaveLength(1);
      expect(res.matches[0].tier).toBe('exact_old_name');
      expect(res.matches[0].matchedField).toBe('old_name');
      expect(res.matches[0].company.company_number).toBe('U91543WB1991PTC100411');
      expect(res.matches[0].company.name).toBe('Quillon Agro India Private Limited');
    }
  });

  it('surfaces both current-name and old-name collision matches for "Udayan Healthcare Limited"', () => {
    const res = searchCompanies(companies, 'Udayan Healthcare Limited');
    const exactName = res.matches.filter((m) => m.tier === 'exact_name');
    const exactOld = res.matches.filter((m) => m.tier === 'exact_old_name');

    expect(exactName.map((m) => m.company.state).sort()).toEqual(['Delhi', 'Uttar Pradesh']);
    expect(exactOld).toHaveLength(1);
    expect(exactOld[0].company.name).toBe('Vasundhra Packaging Limited');
    expect(exactOld[0].company.state).toBe('Maharashtra');
    expect(exactOld[0].matchedField).toBe('old_name');

    // Current exact matches rank ahead of old_name exact match
    expect(res.matches.slice(0, 2).every((m) => m.tier === 'exact_name')).toBe(true);
    expect(res.matches[2].tier).toBe('exact_old_name');
  });

  it('preserves all 7 Manthan Logistics family records in deterministic order', () => {
    const first = searchCompanies(companies, 'Manthan Logistics');
    const second = searchCompanies(companies, 'Manthan Logistics');

    expect(first.matches).toHaveLength(7);
    expect(new Set(first.matches.map((m) => m.company.company_number)).size).toBe(7);

    const exactPrivateTwins = first.matches.filter(
      (m) => m.company.name === 'Manthan Logistics Private Limited',
    );
    expect(exactPrivateTwins).toHaveLength(5);
    expect(first.exactNameGroupsInResults).toBe(5);

    const activeTgTwins = exactPrivateTwins.filter(
      (m) => m.company.state === 'Telangana' && m.company.status === 'Active',
    );
    expect(activeTgTwins).toHaveLength(2);
    expect(first.matches.map((m) => m.company.company_number)).toEqual(
      second.matches.map((m) => m.company.company_number),
    );
    expect(first.matches[0].tier).toBe('core_name');
    expect(first.matches[0].company.status).toBe('Active');
    expect(first.matches[6].company.name).toBe('Manthan Logistics India Private Limited');
  });

  it('returns near-twins sorted with exact-name twins and Active first', () => {
    const target = companies.find((c) => c.company_number === 'U16488TG1997PTC100685')!;
    const twins = getNearTwins(target, companies);
    expect(twins).toHaveLength(6);
    expect(twins.some((t) => t.company_number === target.company_number)).toBe(false);
    expect(twins.slice(0, 4).every((t) => t.name === target.name)).toBe(true);
    expect(twins.slice(0, 3).every((t) => t.status === 'Active')).toBe(true);
  });
});

describe('Self-excluding facets & filter-conflict recovery', () => {
  it('exposes real state facets when a conflicting state filter produces 0 results', () => {
    const res = searchCompanies(companies, 'Everline Foods', {
      states: ['Maharashtra'],
      statuses: [],
    });
    expect(res.matches).toHaveLength(0);
    expect(res.unfilteredMatchCount).toBe(1);
    expect(res.stateFacets).toEqual([{ value: 'West Bengal', count: 1 }]);
    expect(res.statusFacets).toEqual([]);
  });

  it('keeps status facets independent of selected statuses', () => {
    const res = searchCompanies(companies, 'Manthan Logistics', {
      states: ['Telangana'],
      statuses: ['Strike Off'],
    });
    expect(res.matches).toHaveLength(0);
    expect(res.unfilteredMatchCount).toBe(7);
    expect(res.statusFacets).toEqual([{ value: 'Active', count: 2 }]);
  });

  it('recovers from conflicting state + status filters via clearing or switching stateFacets', () => {
    const conflicted = searchCompanies(companies, 'Manthan Logistics', {
      states: ['Maharashtra'],
      statuses: ['Active'],
    });
    expect(conflicted.matches).toHaveLength(0);
    expect(conflicted.unfilteredMatchCount).toBe(7);
    expect(conflicted.stateFacets).toEqual([
      { value: 'Telangana', count: 2 },
      { value: 'Karnataka', count: 1 },
      { value: 'Rajasthan', count: 1 },
    ]);

    const cleared = searchCompanies(companies, 'Manthan Logistics', {
      states: [],
      statuses: [],
    });
    expect(cleared.matches).toHaveLength(conflicted.unfilteredMatchCount);

    const targetFacet = conflicted.stateFacets[0];
    const switched = searchCompanies(companies, 'Manthan Logistics', {
      states: [targetFacet.value],
      statuses: ['Active'],
    });
    expect(switched.matches).toHaveLength(targetFacet.count);
    expect(switched.matches.every((m) => m.company.state === targetFacet.value && m.company.status === 'Active')).toBe(true);
  });
});

describe('Edge queries & suggestions', () => {
  it('returns all filtered records sorted by name for empty query', () => {
    const res = searchCompanies(companies, '   ', { states: [], statuses: [] }, 'relevance');
    expect(res.matches).toHaveLength(600);
    expect(res.notice).toBeNull();
    expect(res.matches[0].company.name.localeCompare(res.matches[1].company.name)).toBeLessThanOrEqual(0);
  });

  it('handles punctuation-only queries without matching all 600 companies', () => {
    const res = searchCompanies(companies, '!!! --- ()');
    expect(res.matches).toHaveLength(0);
    expect(res.unfilteredMatchCount).toBe(0);
    expect(res.notice?.type).toBe('punctuation_only');
  });

  it('truncates 500-char random prose safely with a notice', () => {
    const prose = 'lorem ipsum dolor sit amet '.repeat(22);
    expect(prose.length).toBeGreaterThan(500);
    const res = searchCompanies(companies, prose);
    expect(res.notice?.type).toBe('long_query_truncated');
    expect(res.effectiveQuery.length).toBeLessThanOrEqual(80);
    expect(res.matches).toHaveLength(0);
  });

  it('truncates a 1,000-character pasted string without CIN safely in under 50ms', () => {
    const longText = 'quarterly compliance filing annexure vendor verification notes '.repeat(17);
    expect(longText.length).toBeGreaterThan(1000);
    const start = performance.now();
    const res = searchCompanies(companies, longText);
    const elapsedMs = performance.now() - start;

    expect(res.notice?.type).toBe('long_query_truncated');
    expect(res.effectiveQuery.length).toBeLessThanOrEqual(80);
    expect(elapsedMs).toBeLessThan(50);
  });

  it('returns clickable suggestions for near-miss typos and empty array for gibberish', () => {
    const nearMiss = searchCompanies(companies, 'Vasundharra');
    if (nearMiss.unfilteredMatchCount === 0) {
      expect(nearMiss.suggestions).toContain('Vasundhra');
    } else {
      expect(nearMiss.matches[0].correctionHint).toBe('Vasundhra');
    }

    const guaranteedMiss = searchCompanies(companies, 'Vasundharraaa');
    expect(guaranteedMiss.unfilteredMatchCount).toBe(0);
    expect(guaranteedMiss.suggestions.length).toBeLessThanOrEqual(4);

    const gibberish = searchCompanies(companies, 'zqxwvbkj');
    expect(gibberish.matches).toHaveLength(0);
    expect(gibberish.suggestions).toEqual([]);
  });
});

describe('Formatters', () => {
  it('formats INR compact values in Indian units without trailing zeros', () => {
    expect(formatInrCompact(42900000)).toBe('₹4.29 Cr');
    expect(formatInrCompact(47400000)).toBe('₹4.74 Cr');
    expect(formatInrCompact(40000000)).toBe('₹4 Cr');
    expect(formatInrCompact(1420000)).toBe('₹14.2 L');
    expect(formatInrCompact(600000)).toBe('₹6 L');
    expect(formatInrCompact(50000)).toBe('₹50,000');
  });

  it('formats INR exact values, dates, and company age', () => {
    expect(formatInrExact(42900000)).toBe('₹4,29,00,000');
    expect(formatDate('1997-10-23')).toBe('23 Oct 1997');
    expect(getCompanyAgeYears('1997-10-23', 2026)).toBe(29);
  });

  it('parses valid 21-character Indian CINs and rejects invalid ones', () => {
    expect(parseCin('U16488TG1997PTC100685')).toEqual({
      listingCode: 'U',
      listingLabel: 'Unlisted',
      nicCode: '16488',
      stateCode: 'TG',
      year: 1997,
      companyTypeCode: 'PTC',
      companyTypeLabel: 'Private Limited',
      registrationNumber: '100685',
    });
    expect(parseCin('L72900MH2020PLC123456')?.listingLabel).toBe('Listed');
    expect(parseCin('INVALID')).toBeNull();
  });
});
