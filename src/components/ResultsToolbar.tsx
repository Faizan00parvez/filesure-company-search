import { Dropdown } from './Dropdown';
import { ArrowDownUp } from 'lucide-react';
import type { SortOption } from '../types/company';

const SORT_LABELS: Record<SortOption, string> = {
  relevance: 'Best match',
  name_asc: 'Name A–Z',
  incorporated_desc: 'Newest first',
  incorporated_asc: 'Oldest first',
  capital_desc: 'Highest capital',
};

interface ResultsToolbarProps {
  summary: string;
  isBrowsing: boolean;
  isFiltered: boolean;
  sort: SortOption;
  onSortChange: (sort: SortOption) => void;
  onResetAll: () => void;
}

export function ResultsToolbar({
  summary,
  isBrowsing,
  isFiltered,
  sort,
  onSortChange,
  onResetAll,
}: ResultsToolbarProps) {
  const shownSort: SortOption = isBrowsing && sort === 'relevance' ? 'name_asc' : sort;
  const options = (Object.keys(SORT_LABELS) as SortOption[]).filter(
    (option) => !(isBrowsing && option === 'relevance'),
  );

  return (
    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-2 pb-3">
      <div className="flex items-center gap-3">
        <p role="status" className="text-base font-semibold text-ink tabular-nums">
          {summary}
        </p>
        {isFiltered && (
          <button
            type="button"
            onClick={onResetAll}
            className="rounded-sm text-[13px] font-medium text-accent underline-offset-2 transition-colors duration-150 ease-out hover:text-accent-hover hover:underline"
          >
            Reset
          </button>
        )}
      </div>

      <Dropdown
        id="sort-results"
        label="Sort"
        variant="sort"
        icon={ArrowDownUp}
        value={shownSort}
        onChange={(next) => onSortChange(next as SortOption)}
        options={options.map((value) => ({ value, label: SORT_LABELS[value] }))}
      />
    </div>
  );
}
