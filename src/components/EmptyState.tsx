import type { FilterState, SearchResponse } from '../types/company';

interface EmptyStateProps {
  query: string;
  response: SearchResponse;
  onFiltersChange: (filters: FilterState) => void;
  onClearSearch: () => void;
}

const recoveryButton =
  'mt-5 inline-flex h-10 items-center justify-center rounded-md border border-line-strong bg-canvas px-4 text-sm font-medium text-ink transition-colors duration-150 ease-out hover:border-slate-400 hover:bg-subtle';

export function EmptyState({
  query,
  response,
  onFiltersChange,
  onClearSearch,
}: EmptyStateProps) {
  const { unfilteredMatchCount, notice } = response;

  if (notice?.type === 'punctuation_only') {
    return (
      <div className="py-6">
        <h2 className="text-base font-semibold text-ink">Enter letters or numbers to search</h2>
        <p className="mx-auto mt-1.5 max-w-prose text-sm leading-relaxed text-secondary">
          Punctuation alone cannot match a company name or CIN.
        </p>
        <button type="button" onClick={onClearSearch} className={recoveryButton}>
          Clear search
        </button>
      </div>
    );
  }

  if (unfilteredMatchCount > 0) {
    const isOne = unfilteredMatchCount === 1;
    return (
      <div className="py-6">
        <h2 className="text-base font-semibold text-ink">No results with the current filters</h2>
        <p className="mx-auto mt-1.5 max-w-prose text-sm leading-relaxed text-secondary tabular-nums">
          {unfilteredMatchCount} {isOne ? 'company matches' : 'companies match'} without these filters.
        </p>
        <button
          type="button"
          onClick={() => onFiltersChange({ states: [], statuses: [] })}
          className={recoveryButton}
        >
          Clear filters
        </button>
      </div>
    );
  }

  if (notice?.type === 'long_query_truncated') {
    return (
      <div className="border-b border-line py-10">
        <h2 className="font-semibold">No match in the pasted text</h2>
        <p className="mt-2 text-sm text-secondary">{notice.message}</p>
        <button type="button" onClick={onClearSearch} className={recoveryButton}>
          Clear search
        </button>
      </div>
    );
  }

  const trimmed = notice?.extractedCin ?? query.trim();
  const shownQuery = trimmed.length > 60 ? `${trimmed.slice(0, 60)}…` : trimmed;
  const incomplete = trimmed.length < 3 || /(?:^|\s)\S$/.test(trimmed);

  return (
    <div className="py-6">
      <h2 className="text-base font-semibold break-words text-ink">
        {incomplete ? 'No matches yet' : <>No companies found for “{shownQuery}”</>}
      </h2>
      <p className="mx-auto mt-1.5 max-w-prose text-sm leading-relaxed text-secondary">
        {incomplete
          ? 'Keep typing a company name or enter the first few characters of its CIN.'
          : 'Try a shorter name, a former name or the last 6 digits of the CIN.'}
      </p>
      <button type="button" onClick={onClearSearch} className={recoveryButton}>
        Clear search
      </button>
    </div>
  );
}
