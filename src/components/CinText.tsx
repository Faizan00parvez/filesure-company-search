import { findHighlightRanges, type TextRange } from './HighlightText';

interface CinTextProps {
  cin: string;
  /** Emphasizes the last 6 digits in dark ink against a quieter prefix when duplicate names appear. */
  highlightLastSix?: boolean;
  /** Optional highlight tokens when matchedField === 'cin'. */
  tokens?: string[];
  /** Optional exact substring for partial CIN matches. */
  exactSubstring?: string;
  className?: string;
}

function renderSlice(text: string, sliceStart: number, ranges: TextRange[]) {
  if (ranges.length === 0) return text;
  const sliceEnd = sliceStart + text.length;
  const nodes = [];
  let cursor = sliceStart;

  for (const range of ranges) {
    const start = Math.max(range.start, sliceStart);
    const end = Math.min(range.end, sliceEnd);
    if (start >= end) continue;
    if (start > cursor) {
      nodes.push(text.slice(cursor - sliceStart, start - sliceStart));
    }
    nodes.push(
      <mark key={`${sliceStart}-${start}`}>{text.slice(start - sliceStart, end - sliceStart)}</mark>,
    );
    cursor = end;
  }

  if (cursor < sliceEnd) {
    nodes.push(text.slice(cursor - sliceStart));
  }
  return nodes;
}

export function CinText({
  cin,
  highlightLastSix = false,
  tokens = [],
  exactSubstring,
  className = '',
}: CinTextProps) {
  // A registration fragment can also appear in the industry or year digits.
  const ranges = exactSubstring && /^\d{1,6}$/.test(exactSubstring)
    ? findHighlightRanges(cin.slice(-6), [], exactSubstring).map(({ start, end }) => ({
        start: cin.length - 6 + start, end: cin.length - 6 + end,
      }))
    : findHighlightRanges(cin, tokens, exactSubstring);

  if (!highlightLastSix || cin.length <= 6) {
    return (
      <span className={`font-mono tabular-nums ${className}`}>
        {renderSlice(cin, 0, ranges)}
      </span>
    );
  }

  const splitAt = cin.length - 6;
  const prefix = cin.slice(0, splitAt);
  const serial = cin.slice(splitAt);

  return (
    <span className={`font-mono tabular-nums ${className}`}>
      <span className="font-normal text-muted">{renderSlice(prefix, 0, ranges)}</span>
      <span className="rounded-[3px] bg-slate-100 px-0.5 font-semibold text-ink">
        {renderSlice(serial, splitAt, ranges)}
      </span>
    </span>
  );
}
