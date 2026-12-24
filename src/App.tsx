import { useEffect, useEffectEvent, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { AnimatePresence, MotionConfig } from 'motion/react';
import { flushSync } from 'react-dom';
import { CompanyDrawer } from './components/CompanyDrawer';
import { EmptyState } from './components/EmptyState';
import { Header } from './components/Header';
import { RegistryList, rowId } from './components/RegistryList';
import { ResultsToolbar } from './components/ResultsToolbar';
import { SearchControls } from './components/SearchControls';
import { ALL_STATES, ALL_STATUSES, loadCompanies } from './lib/csv';
import { searchCompanies } from './lib/search';
import type { FilterState, IndexedCompany, SearchResponse, SortOption } from './types/company';

const PAGE_SIZE = 25;
const NO_FILTERS: FilterState = { states: [], statuses: [] };
const SORT_OPTIONS: SortOption[] = [
  'relevance',
  'name_asc',
  'incorporated_desc',
  'incorporated_asc',
  'capital_desc',
];

const companies = loadCompanies();

// Same breakpoint as Tailwind's lg:, where the inspector pane replaces the drawer.
const desktopQuery = window.matchMedia('(width >= 64rem)');

function useIsDesktop(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      desktopQuery.addEventListener('change', onChange);
      return () => desktopQuery.removeEventListener('change', onChange);
    },
    () => desktopQuery.matches,
  );
}

/** Reads shareable state from the URL, ignoring any value we do not recognise. */
function readUrl() {
  const params = new URLSearchParams(window.location.search);
  const states = params.get('states')?.split(',') ?? [];
  const statuses = params.get('statuses')?.split(',') ?? [];
  const filters: FilterState = {
    states: ALL_STATES.filter((state) => states.includes(state)).slice(0, 1),
    statuses: ALL_STATUSES.filter((status) => statuses.includes(status)).slice(0, 1),
  };
  return {
    query: params.get('q') ?? '',
    original: params.get('original') === '1',
    filters,
    sort: SORT_OPTIONS.find((option) => option === params.get('sort')) ?? 'relevance',
  };
}

function writeUrl(query: string, filters: FilterState, sort: SortOption, original = false) {
  const params = new URLSearchParams();
  if (query.trim()) params.set('q', query.trim());
  if (original && query.trim()) params.set('original', '1');
  if (filters.states.length) params.set('states', filters.states.join(','));
  if (filters.statuses.length) params.set('statuses', filters.statuses.join(','));
  if (sort !== 'relevance') params.set('sort', sort);
  const search = params.toString();
  window.history.replaceState(null, '', search ? `?${search}` : window.location.pathname);
}

export default function App() {
  return (
    // "user" turns off transform animations for people who ask their OS for reduced motion.
    <MotionConfig reducedMotion="user">
      <Workbench />
    </MotionConfig>
  );
}

function Workbench() {
  const [initial] = useState(readUrl);
  const [query, setQuery] = useState(initial.query);
  const [original, setOriginal] = useState(initial.original);
  const [filters, setFilters] = useState(initial.filters);
  const [sort, setSort] = useState(initial.sort);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [picked, setPicked] = useState<{
    company: IndexedCompany;
    response: SearchResponse;
  } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const paneRef = useRef<HTMLElement>(null);
  const listRef = useRef<HTMLTableSectionElement>(null);
  const urlTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isDesktop = useIsDesktop();

  const response = useMemo(
    () => searchCompanies(companies, query, filters, sort, original),
    [query, filters, sort, original],
  );

  const { matches } = response;
  const isSearching = query.trim() !== '';
  const hasActiveFilters = filters.states.length > 0 || filters.statuses.length > 0;
  const hasActiveSearch = isSearching || hasActiveFilters;
  const isFiltered = hasActiveSearch || sort !== 'relevance';
  const visibleMatches = matches.slice(0, visibleCount);
  const remaining = matches.length - visibleMatches.length;

  // Inspector stays closed until the user clicks a company.
  // A pick only lasts for the results it was made in.
  const inspected =
    matches.length === 0 ? null : picked?.response === response ? picked.company : null;
  const hasDesktopInspector = isDesktop && Boolean(inspected);

  useEffect(() => setVisibleCount(PAGE_SIZE), [query, filters, sort, original]);

  // Debounced because Safari throws after 100 replaceState calls in 30 seconds.
  useEffect(() => {
    if (urlTimerRef.current) clearTimeout(urlTimerRef.current);
    urlTimerRef.current = setTimeout(() => {
      urlTimerRef.current = null;
      writeUrl(query, filters, sort, original);
    }, 250);
    return () => {
      if (urlTimerRef.current) {
        clearTimeout(urlTimerRef.current);
        urlTimerRef.current = null;
      }
    };
  }, [query, filters, sort, original]);

  function clearPick() {
    setPicked(null);
  }

  function handleQueryChange(next: string) {
    if (next !== query) clearPick();
    setOriginal(false);
    setQuery(next);
  }

  function handleFiltersChange(next: FilterState) {
    clearPick();
    setFilters(next);
  }

  function handleSortChange(next: SortOption) {
    clearPick();
    setSort(next);
  }

  function inspect(company: IndexedCompany) {
    setPicked({ company, response });
  }

  function closeInspector(restoreFocus = false) {
    const previous = inspected;
    clearPick();
    if (restoreFocus && previous && paneRef.current?.contains(document.activeElement)) {
      document
        .getElementById(rowId(previous))
        ?.querySelector('button')
        ?.focus({ preventScroll: true });
    }
  }

  function openCompany(company: IndexedCompany) {
    if (isDesktop && company === inspected) {
      closeInspector();
      return;
    }
    inspect(company);
  }

  /** ↑/↓ moves the inspected card and keeps the list scroll and keyboard focus in step with it. */
  function browse(step: 1 | -1) {
    const current = visibleMatches.findIndex((match) => match.company === inspected);
    const nextIndex = current === -1 ? 0 : current + step;
    const next = matches[nextIndex]?.company;
    if (!next) return;

    // Rendered synchronously, because the next card may only exist once another page is shown.
    flushSync(() => {
      inspect(next);
      if (nextIndex >= visibleCount) setVisibleCount(visibleCount + PAGE_SIZE);
    });
    const card = document.getElementById(rowId(next));
    card?.scrollIntoView({ block: 'nearest' });
    if (listRef.current?.contains(document.activeElement)) {
      card?.querySelector('button')?.focus({ preventScroll: true });
    }
  }

  /** When the inspector is closed, ↑/↓ moves keyboard focus across cards without forcing it open. */
  function focusCard(step: 1 | -1) {
    if (matches.length === 0) return;
    const focusedIndex = visibleMatches.findIndex((match) => {
      const card = document.getElementById(rowId(match.company));
      return card?.contains(document.activeElement) ?? false;
    });
    const nextIndex = focusedIndex === -1 ? (step === 1 ? 0 : -1) : focusedIndex + step;
    if (nextIndex < 0 || nextIndex >= matches.length) {
      if (focusedIndex !== -1 && step === -1) {
        inputRef.current?.focus({ preventScroll: true });
      }
      return;
    }
    const next = matches[nextIndex].company;
    if (nextIndex >= visibleCount) {
      flushSync(() => setVisibleCount(visibleCount + PAGE_SIZE));
    }
    const card = document.getElementById(rowId(next));
    card?.scrollIntoView({ block: 'nearest' });
    card?.querySelector('button')?.focus({ preventScroll: true });
  }

  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || event.isComposing) return;
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    if (document.querySelector('dialog[open], [role="listbox"]')) return;

    const target = event.target as HTMLElement;
    if (target.closest('[role="combobox"][aria-expanded="true"], [role="option"]')) return;
    const isSearchInput = target === inputRef.current;
    const isPageFocused = target === document.body;

    if (event.key === '/' && !target.closest('input, textarea, select')) {
      event.preventDefault();
      inputRef.current?.focus();
      inputRef.current?.select();
    } else if (event.key === 'Escape') {
      if (isDesktop && inspected) {
        event.preventDefault();
        closeInspector(true);
      } else if (isSearchInput || isPageFocused) {
        event.preventDefault();
        handleQueryChange('');
      }
    } else if (event.key === 'Enter' && isPageFocused && isDesktop) {
      // From the search box, Enter arrives through the form's submit instead.
      if (inspected) {
        paneRef.current?.querySelector('button')?.focus({ preventScroll: true });
      } else if (matches.length > 0) {
        flushSync(() => inspect(matches[0].company));
        paneRef.current?.querySelector('button')?.focus({ preventScroll: true });
      }
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      // The inspector, state filter and sort menu keep their native arrow keys.
      if (!isDesktop || paneRef.current?.contains(target)) return;
      if (!isSearchInput && !listRef.current?.contains(target) && !isPageFocused) return;
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      if (inspected) browse(step);
      else focusCard(step);
    }
  });

  useEffect(() => {
    // Portalled menus can restore :focus-visible after a pointer selection.
    const root = document.documentElement;
    const pointer = () => root.setAttribute('data-pointer', '');
    const keyboard = () => root.removeAttribute('data-pointer');
    document.addEventListener('pointerdown', pointer, true);
    document.addEventListener('keydown', keyboard, true);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', pointer, true);
      document.removeEventListener('keydown', keyboard, true);
      document.removeEventListener('keydown', onKeyDown);
      keyboard();
    };
  }, []);

  const onPointerDown = useEffectEvent((event: PointerEvent) => {
    if (event.button !== 0) return;
    if (document.querySelector('dialog[open]')) return;

    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;

    if (
      paneRef.current?.contains(target) ||
      target.closest('[data-registry-row]') ||
      target.closest('dialog, [role="listbox"]')
    ) {
      return;
    }

    closeInspector(false);
  });

  useEffect(() => {
    if (!hasDesktopInspector) return;
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [hasDesktopInspector]);

  function resetHome() {
    if (urlTimerRef.current) clearTimeout(urlTimerRef.current);
    writeUrl('', NO_FILTERS, 'relevance');
    clearPick();
    setOriginal(false);
    setQuery('');
    setFilters(NO_FILTERS);
    setSort('relevance');
    setVisibleCount(PAGE_SIZE);
    window.scrollTo(0, 0);
    inputRef.current?.focus({ preventScroll: true });
  }

  const summary = `${matches.length} ${response.similarOnly ? 'similar ' : ''}${matches.length === 1 ? 'company' : 'companies'}`;

  return (
    <>
      <Header totalCount={companies.length} isFiltered={isFiltered} onResetHome={resetHome} />
      <main>
        <SearchControls
          inputRef={inputRef}
          query={query}
          filters={filters}
          response={response}
          onQueryChange={handleQueryChange}
          onFiltersChange={handleFiltersChange}
          onUseOriginal={() => {
            setOriginal(true);
            inputRef.current?.focus({ preventScroll: true });
          }}
          onSubmit={() => {
            inputRef.current?.blur();
            if (!matches.length) return;
            const results = document.querySelector<HTMLElement>('section[aria-label="Search results"]');
            if (!response.correction && !response.suggestions.length) results?.scrollIntoView({ block: 'start' });
            (listRef.current?.querySelector('button') ?? results)?.focus({ preventScroll: true });
          }}
        />
        <section aria-label="Search results" tabIndex={-1} className="safe-x safe-bottom mx-auto max-w-[1120px] pt-6 outline-none">
          {matches.length > 0 && (
            <ResultsToolbar
              summary={summary}
              isBrowsing={!isSearching}
              isFiltered={isFiltered}
              sort={sort}
              onSortChange={handleSortChange}
              onResetAll={resetHome}
            />
          )}
          {matches.length === 0 ? (
            <div role="status" className="mx-auto max-w-xl text-center text-pretty">
              <EmptyState
                query={query}
                response={response}
                onFiltersChange={handleFiltersChange}
                onClearSearch={() => {
                  handleQueryChange('');
                  inputRef.current?.focus();
                }}
              />
            </div>
          ) : (
            <RegistryList
              listRef={listRef}
              allMatches={matches}
              visibleMatches={visibleMatches}
              query={response.effectiveQuery}
              activeCin={inspected?.company_number ?? null}
              onOpen={openCompany}
            />
          )}
          {remaining > 0 && (
            <button
              type="button"
              onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}
              className="mx-auto mt-6 block rounded-lg border border-line-strong px-5 py-3 text-sm font-medium hover:bg-subtle"
            >
              Show {Math.min(remaining, PAGE_SIZE)} more ({remaining} remaining)
            </button>
          )}
        </section>
      </main>
      <AnimatePresence>
        {inspected && (
          <CompanyDrawer
            company={inspected}
            companies={companies}
            desktop={isDesktop}
            paneRef={paneRef}
            onClose={() => closeInspector(true)}
          />
        )}
      </AnimatePresence>
    </>
  );
}
