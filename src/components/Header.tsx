interface HeaderProps {
  totalCount: number;
  isFiltered: boolean;
  onResetHome: () => void;
}

export function BrandMark({ className = 'size-6' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <path
        d="M6.5 3.5h12.5l6.5 6.5v16.5a2 2 0 0 1-2 2h-17a2 2 0 0 1-2-2v-21a2 2 0 0 1 2-2Z"
        className="fill-brand"
      />
      <path
        d="M19 3.5v4.75a1.75 1.75 0 0 0 1.75 1.75h4.75L19 3.5Z"
        fill="#edd6f2"
      />
      <path
        d="M10.5 13h9.5v2.6h-6.6v2.7h5.2v2.5h-5.2v4.7h-2.9V13Z"
        fill="#ffffff"
      />
    </svg>
  );
}

export function Header({ totalCount, isFiltered, onResetHome }: HeaderProps) {
  const homeHref = typeof window !== 'undefined' ? window.location.pathname || '/' : '/';
  const label = isFiltered ? 'FileSure home — reset search' : 'FileSure home';

  return (
    <header
      className="border-b border-line bg-canvas"
      style={{ paddingTop: 'env(safe-area-inset-top)' }}
    >
      <div className="safe-x mx-auto flex h-16 max-w-[1120px] items-center justify-between gap-4">
        <a
          href={homeHref}
          onClick={(event) => {
            if (
              event.metaKey ||
              event.ctrlKey ||
              event.shiftKey ||
              event.altKey ||
              event.button !== 0
            ) {
              return;
            }
            event.preventDefault();
            onResetHome();
          }}
          aria-label={label}
          className="group -mx-1.5 flex shrink-0 items-center gap-1 rounded-md px-1.5 py-1 transition-opacity duration-150 ease-out hover:opacity-80"
        >
          <BrandMark className="size-8 shrink-0" />
          <span className="text-xl font-bold text-brand">
            FILESURE
          </span>
        </a>

        <p className="text-right text-xs text-muted tabular-nums">
          Sample data · {totalCount} companies
        </p>
      </div>
    </header>
  );
}
