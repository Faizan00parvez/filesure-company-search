import { useMemo, type RefObject } from 'react';
import { ChevronRight } from 'lucide-react';
import { formatDate, formatInrCompact, formatInrExact } from '../lib/format';
import type { IndexedCompany, SearchMatch } from '../types/company';
import { CinText } from './CinText';
import { HighlightText } from './HighlightText';
import { StatusDot } from './StatusDot';

export const rowId = (company: IndexedCompany) => `row-${company.company_number}`;

interface RegistryListProps {
  listRef: RefObject<HTMLTableSectionElement | null>;
  allMatches: SearchMatch[];
  visibleMatches: SearchMatch[];
  query: string;
  activeCin: string | null;
  onOpen: (company: IndexedCompany) => void;
}

export function RegistryList({
  listRef,
  allMatches,
  visibleMatches,
  query,
  activeCin,
  onOpen,
}: RegistryListProps) {
  const nameCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const { company } of allMatches) {
      const key = company.normalizedName;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return counts;
  }, [allMatches]);

  const hasDirectMatch = allMatches.some((item) => !item.isFuzzy);

  return (
    <table className="registry">
      <caption className="sr-only">Company search results</caption>
      <thead>
        <tr>
          <th scope="col">Company &amp; CIN</th>
          <th scope="col">State</th>
          <th scope="col">Incorporated</th>
          <th scope="col">Paid-up capital</th>
          <th scope="col">Status</th>
        </tr>
      </thead>
      <tbody ref={listRef}>
        {visibleMatches.map(({ company, matchedField, matchedTokens, prefixLengths, isFuzzy, tier }) => {
          const cin = company.company_number;
          const active = activeCin === cin;
          const duplicate = (nameCounts.get(company.normalizedName) ?? 0) > 1;
          return (
            <tr key={cin} id={rowId(company)} data-active={active}>
              <th scope="row">
                <button
                  type="button"
                  data-registry-row=""
                  aria-current={active || undefined}
                  aria-describedby={`facts-${cin}`}
                  onClick={() => onOpen(company)}
                  className="text-left font-semibold"
                >
                  {matchedField === 'name'
                    ? <HighlightText text={company.name} tokens={matchedTokens} prefixLengths={prefixLengths} />
                    : company.name}
                  <CinText
                    cin={cin}
                    highlightLastSix={duplicate}
                    tokens={matchedField === 'cin' ? matchedTokens : []}
                    exactSubstring={tier === 'partial_cin' ? query.replace(/[^A-Za-z0-9]/g, '') : undefined}
                    className="mt-1 block text-[13px] font-normal text-muted"
                  />
                  <ChevronRight aria-hidden="true" className="row-arrow" />
                </button>
                <span id={`facts-${cin}`} className="sr-only">
                  {company.state}, {company.status}, incorporated {formatDate(company.incorporated)}
                </span>
                {company.old_name && (
                  <span className="mt-1 block text-[13px] font-normal text-secondary">
                    {matchedField === 'old_name'
                      ? <>Former name: <HighlightText text={company.old_name} tokens={matchedTokens} prefixLengths={prefixLengths} /></>
                      : `Formerly ${company.old_name}`}
                  </span>
                )}
                {isFuzzy && hasDirectMatch && <span className="block text-xs text-accent">Similar match</span>}
              </th>
              <td>{company.state}</td>
              <td><span className="mobile-label">Incorporated</span>{formatDate(company.incorporated)}</td>
              <td title={formatInrExact(company.paid_up_capital_inr)}>
                <span className="mobile-label">Paid-up capital</span>
                {formatInrCompact(company.paid_up_capital_inr)}
              </td>
              <td><StatusDot status={company.status} /></td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
