import { Dropdown } from './Dropdown';
import type { RefObject } from 'react';
import { MapPin, CircleDot, Search, X } from 'lucide-react';
import { ALL_STATES, ALL_STATUSES } from '../lib/csv';
import { normalizeText } from '../lib/search';
import {
  MATCH_TIER_RANK,
  type CompanyStatus,
  type FilterState,
  type QueryNotice,
  type SearchMatch,
  type SearchResponse,
} from '../types/company';

export const EXAMPLE_QUERIES = [
  'Manthan Logistics',
  'Everline Foods',
];

interface SearchControlsProps {
  inputRef: RefObject<HTMLInputElement | null>;
  query: string;
  filters: FilterState;
  response: SearchResponse;
  onQueryChange: (query: string) => void;
  onFiltersChange: (filters: FilterState) => void;
  onSubmit: () => void;
  onUseOriginal: () => void;
}

function getBestMatch(matches: SearchMatch[]): SearchMatch | null {
  return matches.reduce<SearchMatch | null>(
    (top, match) =>
      top && MATCH_TIER_RANK[top.tier] <= MATCH_TIER_RANK[match.tier] ? top : match,
    null,
  );
}

function nameCompletions(matches: SearchMatch[], query: string) {
  const prefix = normalizeText(query);
  const names = new Set<string>();
  for (const { company, matchedField, isFuzzy } of matches) {
    if (isFuzzy || matchedField === 'cin') continue;
    const name = company[matchedField].replace(/\s+(?:(?:private|pvt)\s+)?(?:limited|ltd)$/i, '');
    const normalized = normalizeText(name);
    if (normalized === prefix) return [];
    if (normalized.startsWith(prefix)) names.add(name);
    if (names.size === 2) break;
  }
  return [...names];
}

export function SearchControls({
  inputRef,
  query,
  filters,
  response,
  onQueryChange,
  onFiltersChange,
  onSubmit,
  onUseOriginal,
}: SearchControlsProps) {
  const trimmed = query.trim();
  const isBrowsing = trimmed === '';
  const selectedState = filters.states[0] ?? '';
  const selectedStatus = filters.statuses[0] ?? '';
  const { correction } = response;
  const bestMatch = !isBrowsing ? getBestMatch(response.matches) : null;
  const completions = bestMatch && !response.notice && !bestMatch.isFuzzy
    ? nameCompletions(response.matches, trimmed)
    : [];
  const examples = isBrowsing ? EXAMPLE_QUERIES : completions;

  function applyQuery(next: string, refocus = true) {
    onQueryChange(next);
    if (refocus) {
      inputRef.current?.focus();
    }
  }

  return (
    <section aria-labelledby="search-heading" className="lookup">
      <div className="safe-x mx-auto max-w-3xl">
        <h1 id="search-heading" className="text-center text-[clamp(1.75rem,4vw,2.875rem)] leading-tight font-semibold text-balance">
          Find the right <span className="text-brand">company.</span>
        </h1>
        <p className="mt-2 text-center text-sm text-pretty text-secondary sm:text-base">
          Search by current name, former name or CIN.
        </p>
        <form
          role="search"
          className="mt-5 overflow-hidden rounded-2xl border border-line-strong bg-white shadow-sm"
          onSubmit={(event) => {
            event.preventDefault();
            onSubmit();
          }}
        >
          <div className="flex items-center gap-1 p-2">
            <Search className="ml-2 hidden size-5 shrink-0 text-muted sm:block" aria-hidden="true" />
            <input
              ref={inputRef}
              type="search"
              aria-label="Company name or CIN"
              placeholder="Company name or CIN"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="search"
              value={query}
              onChange={(event) => onQueryChange(event.target.value)}
              className="h-11 min-w-0 flex-1 px-2 text-base placeholder:text-muted focus:outline-none"
            />
            {query && (
              <button type="button" onClick={() => applyQuery('')} aria-label="Clear search"
                className="grid size-9 shrink-0 place-items-center rounded-full text-muted hover:bg-subtle">
                <X className="size-4" aria-hidden="true" />
              </button>
            )}
            <button type="submit" className="flex h-11 items-center justify-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-white hover:bg-accent-hover active:opacity-90 sm:px-7">
              <Search className="size-4 sm:hidden" aria-hidden="true" />
              <span className="sr-only sm:not-sr-only">Search</span>
            </button>
          </div>
          <div className="grid grid-cols-2 divide-x divide-line border-t border-line bg-subtle">
            <Filter label="State" value={selectedState} options={ALL_STATES} counts={response.stateFacets}
              onChange={(state) => onFiltersChange({ ...filters, states: state ? [state] : [] })} />
            <Filter label="Status" value={selectedStatus} options={ALL_STATUSES} counts={response.statusFacets}
              onChange={(status) => onFiltersChange({ ...filters, statuses: status ? [status as CompanyStatus] : [] })} />
          </div>
        </form>

      <div className="mt-3 min-h-[34px] text-center text-pretty">
        {correction ? (
          <div role="status" className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-sm text-secondary">
            <span>
              {response.matches.length ? 'Showing results for' : 'Searching for'}{' '}
              <button type="button" className="font-semibold text-accent hover:underline"
                onClick={() => applyQuery(correction)}>
                {correction}
              </button>
            </span>
            <button type="button" className="min-h-8 break-words underline underline-offset-4 hover:text-accent"
              onClick={onUseOriginal}>
              Search instead for “{trimmed}”
            </button>
          </div>
        ) : response.suggestions.length > 0 ? (
          <div role="status" className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-sm text-secondary">
            <span>{response.unfilteredMatchCount && !response.similarOnly ? 'Also try' : 'Did you mean'}</span>
            {response.suggestions.slice(0, 3).map((name) => (
              <button key={name} type="button" onClick={() => applyQuery(name)}
                className="min-h-8 font-semibold break-words text-accent underline underline-offset-4">
                {name}
              </button>
            ))}
            {response.similarOnly && (
              <button type="button" className="min-h-8 underline underline-offset-4 hover:text-accent"
                onClick={onUseOriginal}>
                Search instead for “{trimmed}”
              </button>
            )}
          </div>
        ) : examples.length > 0 ? (
          <p className="flex items-center justify-center gap-2 text-[13px] leading-6 text-muted max-sm:[&>button+button]:hidden">
            <span>{isBrowsing ? 'Try' : 'Narrow to'}</span>
            {examples.map((example) => (
              <button
                key={example}
                type="button"
                onClick={() => applyQuery(example)}
                className="truncate rounded-full border border-line bg-white px-3 py-1 text-ink hover:border-brand hover:text-accent"
              >
                {example}
              </button>
            ))}
          </p>
        ) : response.notice && response.notice.type !== 'punctuation_only' && response.matches.length > 0 ? (
          <NoticeLine notice={response.notice} onUseQuery={(next) => applyQuery(next, false)} />
        ) : bestMatch?.isFuzzy ? (
          <p role="status" className="text-sm leading-8 text-secondary">
            {bestMatch.matchedField === 'cin' ? (
              'Closest CIN match. Check the number before using this record.'
            ) : 'Showing similar names.'}
          </p>
        ) : null}
      </div>
      </div>
    </section>
  );
}

function Filter({ label, value, options, counts, onChange }: {
  label: 'State' | 'Status';
  value: string;
  options: readonly string[];
  counts: SearchResponse['stateFacets'];
  onChange: (value: string) => void;
}) {
  return (
    <Dropdown
      id={`${label.toLowerCase()}-filter`}
      label={label}
      icon={label === 'State' ? MapPin : CircleDot}
      value={value}
      onChange={onChange}
      options={[
        { value: '', label: label === 'State' ? 'All states' : 'All statuses' },
        ...options.map((option) => ({
          value: option,
          label: option,
          count: counts.find((facet) => facet.value === option)?.count ?? 0,
        })),
      ]}
    />
  );
}

function NoticeLine({
  notice,
  onUseQuery,
}: {
  notice: QueryNotice;
  onUseQuery: (next: string) => void;
}) {
  const { extractedCin, message } = notice;

  return (
    <div
      role="status"
      className="flex flex-col gap-2 border-l-2 border-accent bg-subtle px-3.5 py-2 text-[13px] text-secondary sm:flex-row sm:items-center sm:justify-between"
    >
      <p className="min-w-0 break-words">{message}</p>
      {extractedCin ? (
        <button
          type="button"
          onClick={() => onUseQuery(extractedCin)}
          className="shrink-0 self-start rounded-sm font-medium text-accent underline-offset-2 hover:text-accent-hover hover:underline sm:self-auto"
        >
          Use CIN only
        </button>
      ) : (
        <button
          type="button"
          onClick={() => onUseQuery('')}
          className="shrink-0 self-start rounded-sm font-medium text-accent underline-offset-2 hover:text-accent-hover hover:underline sm:self-auto"
        >
          Clear search
        </button>
      )}
    </div>
  );
}
