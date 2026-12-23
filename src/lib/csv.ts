import companiesCsv from '../data/companies.csv?raw';
import type { Company, CompanyStatus, EntityType, IndexedCompany } from '../types/company';
import {
  normalizeText,
  toCompact,
  toCoreFamilyKey,
  toCoreName,
  tokenize,
} from './search';

export const ALL_STATUSES: CompanyStatus[] = [
  'Active',
  'Amalgamated',
  'Under Liquidation',
  'Strike Off',
];

const VALID_STATUS_SET = new Set<string>(ALL_STATUSES);

/**
 * Zero-dependency RFC-4180 CSV parser.
 * Handles UTF-8 BOM, CRLF/LF/CR newlines, quoted fields, and escaped quotes ("").
 */
export function parseCsv(raw: string): string[][] {
  const input = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw;
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];

    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (input[i + 1] === '\n') i++;
      row.push(field);
      field = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else if (ch === '\n') {
      row.push(field);
      field = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.length > 1 || row[0] !== '') rows.push(row);
  }

  return rows;
}

function deriveEntityType(cin: string): EntityType {
  const code = cin.slice(12, 15).toUpperCase();
  return code === 'PLC' ? 'Public' : 'Private';
}

function buildIndexedCompanies(rawCsv: string): IndexedCompany[] {
  const rows = parseCsv(rawCsv);
  if (rows.length < 2) return [];

  const header = rows[0].map((col) => col.trim());
  const expected = [
    'company_number',
    'name',
    'old_name',
    'state',
    'incorporated',
    'status',
    'paid_up_capital_inr',
  ];

  const colIndex = expected.map((key) => {
    const idx = header.indexOf(key);
    if (idx === -1) {
      throw new Error(`CSV is missing required column: "${key}"`);
    }
    return idx;
  });

  const baseRecords: Company[] = [];
  for (let r = 1; r < rows.length; r++) {
    const cols = rows[r];
    if (cols.length < expected.length) {
      throw new Error(`CSV row ${r + 1} has ${cols.length} columns; expected ${expected.length}`);
    }

    const status = cols[colIndex[5]].trim();
    if (!VALID_STATUS_SET.has(status)) {
      throw new Error(`CSV row ${r + 1} has unexpected status: "${status}"`);
    }

    const capital = Number(cols[colIndex[6]].trim());
    if (!Number.isFinite(capital)) {
      throw new Error(`CSV row ${r + 1} has invalid paid_up_capital_inr: "${cols[colIndex[6]]}"`);
    }

    baseRecords.push({
      company_number: cols[colIndex[0]].trim(),
      name: cols[colIndex[1]].trim(),
      old_name: cols[colIndex[2]].trim(),
      state: cols[colIndex[3]].trim(),
      incorporated: cols[colIndex[4]].trim(),
      status: status as CompanyStatus,
      paid_up_capital_inr: capital,
    });
  }

  const exactNameCounts = new Map<string, number>();
  const coreFamilyCounts = new Map<string, number>();

  const draft = baseRecords.map((company) => {
    const normalizedCin = company.company_number.toUpperCase().replace(/[^A-Z0-9]/g, '');
    const normalizedName = normalizeText(company.name);
    const coreName = toCoreName(normalizedName);
    const normalizedOldName = normalizeText(company.old_name);
    const coreOldName = toCoreName(normalizedOldName);
    const coreFamilyKey = toCoreFamilyKey(normalizedName);

    exactNameCounts.set(normalizedName, (exactNameCounts.get(normalizedName) ?? 0) + 1);
    coreFamilyCounts.set(coreFamilyKey, (coreFamilyCounts.get(coreFamilyKey) ?? 0) + 1);

    return {
      ...company,
      entityType: deriveEntityType(normalizedCin),
      incorporatedYear: Number.parseInt(company.incorporated.slice(0, 4), 10) || 0,
      normalizedCin,
      normalizedName,
      compactName: toCompact(normalizedName),
      coreName,
      nameTokens: tokenize(normalizedName),
      nameCoreTokens: tokenize(coreName),
      normalizedOldName,
      compactOldName: toCompact(normalizedOldName),
      coreOldName,
      oldNameTokens: tokenize(normalizedOldName),
      oldNameCoreTokens: tokenize(coreOldName),
      coreFamilyKey,
    };
  });

  return draft.map((item) => ({
    ...item,
    exactNameCount: exactNameCounts.get(item.normalizedName) ?? 1,
    coreFamilyCount: coreFamilyCounts.get(item.coreFamilyKey) ?? 1,
  }));
}

let cachedCompanies: IndexedCompany[] | null = null;

/**
 * Parses and pre-indexes all companies from the bundled CSV dataset once.
 */
export function loadCompanies(): IndexedCompany[] {
  if (!cachedCompanies) {
    cachedCompanies = buildIndexedCompanies(companiesCsv);
  }
  return cachedCompanies;
}

export const ALL_STATES: string[] = Array.from(
  new Set(loadCompanies().map((company) => company.state)),
).sort((a, b) => a.localeCompare(b));
