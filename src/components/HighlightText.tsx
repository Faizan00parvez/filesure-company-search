import { normalizeText } from '../lib/search';

export interface TextRange {
  start: number;
  end: number;
}

/**
 * Returns non-overlapping character ranges inside `text` that match either
 * `exactSubstring` or canonical `tokens`.
 */
export function findHighlightRanges(
  text: string,
  tokens: string[],
  exactSubstring?: string,
  prefixLengths?: Record<string, number>,
): TextRange[] {
  if (!text) return [];

  if (exactSubstring) {
    const index = text.toLowerCase().indexOf(exactSubstring.toLowerCase());
    if (index !== -1) {
      return [{ start: index, end: index + exactSubstring.length }];
    }
  }

  if (tokens.length === 0) return [];

  const wanted = new Set(tokens.map(normalizeText));
  const parts = text.split(/([^\p{L}\p{N}&]+)/u);

  const ranges: TextRange[] = [];
  let cursor = 0;

  parts.forEach((part, index) => {
    const start = cursor;
    const end = cursor + part.length;
    cursor = end;
    if (!part) return;

    if (index % 2 === 1) return;
    const token = normalizeText(part);
    if (!wanted.has(token)) return;
    const matchEnd = Math.min(end, start + (prefixLengths?.[token] ?? part.length));

    const previous = ranges.at(-1);
    if (previous && previous.end === start - parts[index - 1].length) {
      previous.end = matchEnd;
    } else {
      ranges.push({ start, end: matchEnd });
    }
  });

  return ranges;
}

interface HighlightTextProps {
  text: string;
  prefixLengths?: Record<string, number>;
  /** Canonical tokens from SearchMatch.matchedTokens, e.g. ["everline", "private"]. */
  tokens: string[];
  /** When set (e.g. partial CIN match), highlights only the exact matching substring. */
  exactSubstring?: string;
}

/**
 * Highlights the words of `text` that the search engine matched.
 */
export function HighlightText({ text, tokens, exactSubstring, prefixLengths }: HighlightTextProps) {
  const ranges = findHighlightRanges(text, tokens, exactSubstring, prefixLengths);
  if (ranges.length === 0) return text;

  const nodes = [];
  let cursor = 0;
  for (const range of ranges) {
    if (range.start > cursor) {
      nodes.push(text.slice(cursor, range.start));
    }
    nodes.push(<mark key={range.start}>{text.slice(range.start, range.end)}</mark>);
    cursor = range.end;
  }
  if (cursor < text.length) {
    nodes.push(text.slice(cursor));
  }
  return nodes;
}
