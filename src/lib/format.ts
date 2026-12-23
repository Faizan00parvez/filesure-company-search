const CRORE = 1_00_00_000;
const LAKH = 1_00_000;

const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

const dateFormatter = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

function trimTrailingZeros(value: string): string {
  return value.replace(/\.?0+$/, '');
}

/**
 * Formats INR amounts in compact Indian units (Cr / L) without trailing zeros.
 * Examples: 42900000 -> "₹4.29 Cr", 1420000 -> "₹14.2 L", 600000 -> "₹6 L", 50000 -> "₹50,000".
 */
export function formatInrCompact(amount: number): string {
  const sign = amount < 0 ? '-' : '';
  const abs = Math.abs(amount);

  if (abs >= CRORE) {
    return `${sign}₹${trimTrailingZeros((abs / CRORE).toFixed(2))} Cr`;
  }
  if (abs >= LAKH) {
    return `${sign}₹${trimTrailingZeros((abs / LAKH).toFixed(2))} L`;
  }
  return `${sign}${inrFormatter.format(abs)}`;
}

/**
 * Formats an exact INR figure using Indian digit grouping (e.g., "₹4,29,00,000").
 */
export function formatInrExact(amount: number): string {
  return inrFormatter.format(amount);
}

/**
 * Formats an ISO YYYY-MM-DD date as e.g. "23 Oct 1997" using UTC to avoid timezone drift.
 */
export function formatDate(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return isoDate;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return dateFormatter.format(date);
}

/**
 * Computes company age in completed integer years.
 * Pass `refYear` for year-only comparison; otherwise compares against today's UTC date.
 */
export function getCompanyAgeYears(isoDate: string, refYear?: number): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return 0;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (refYear !== undefined) {
    return Math.max(0, refYear - year);
  }

  const now = new Date();
  let age = now.getUTCFullYear() - year;
  const nowMonth = now.getUTCMonth() + 1;
  const nowDay = now.getUTCDate();
  if (nowMonth < month || (nowMonth === month && nowDay < day)) {
    age--;
  }
  return Math.max(0, age);
}

export interface ParsedCin {
  listingCode: string;
  listingLabel: string;
  nicCode: string;
  stateCode: string;
  year: number;
  companyTypeCode: string;
  companyTypeLabel: string;
  registrationNumber: string;
}

const LISTING_LABELS: Record<string, string> = {
  U: 'Unlisted',
  L: 'Listed',
};

const COMPANY_TYPE_LABELS: Record<string, string> = {
  PTC: 'Private Limited',
  PLC: 'Public Limited',
  GOI: 'Government of India',
  SGC: 'State Government',
  OPC: 'One Person Company',
  NPL: 'Section 8 / Non-Profit',
  GAP: 'Guarantee & Association',
};

/**
 * Parses a standard 21-character Indian Corporate Identification Number (CIN).
 * Format: [L|U][5-digit NIC][2-letter State][4-digit Year][3-letter Type][6-digit Reg]
 */
export function parseCin(cin: string): ParsedCin | null {
  const clean = cin.trim().toUpperCase();
  if (!/^[A-Z]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6}$/.test(clean)) {
    return null;
  }

  const listingCode = clean[0];
  const companyTypeCode = clean.slice(12, 15);

  return {
    listingCode,
    listingLabel: LISTING_LABELS[listingCode] ?? listingCode,
    nicCode: clean.slice(1, 6),
    stateCode: clean.slice(6, 8),
    year: Number.parseInt(clean.slice(8, 12), 10),
    companyTypeCode,
    companyTypeLabel: COMPANY_TYPE_LABELS[companyTypeCode] ?? companyTypeCode,
    registrationNumber: clean.slice(15, 21),
  };
}
