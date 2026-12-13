// Pure helper that splits a result title into matched and unmatched runs, so
// the popup can emphasise the parts of the title the query matched.

import type { Segment } from './types';

/**
 * Split `text` into segments, marking every case-insensitive occurrence of a
 * query word.
 *
 * @param text - The text to split, e.g. a page title.
 * @param query - The search query; split on whitespace into words.
 * @returns Segments whose texts concatenate to `text`, with no empty segment
 *   and no two adjacent segments sharing the same `match` value. A `text` with
 *   no matches (or an empty query) gives a single unmatched segment; an empty
 *   `text` gives [].
 */
export function highlightSegments(text: string, query: string): Segment[] {
  const words = query
    .toLowerCase()
    .split(/\s+/)
    .filter((word) => word.length > 0);
  const haystack = text.toLowerCase();
  // Lower-casing can change a string's length for a few characters; when it
  // does, offsets into `haystack` no longer index `text`, so skip highlighting.
  const marks = new Array<boolean>(text.length).fill(false);
  if (haystack.length === text.length) {
    for (const word of words) {
      let from = haystack.indexOf(word);
      while (from !== -1) {
        marks.fill(true, from, from + word.length);
        from = haystack.indexOf(word, from + word.length);
      }
    }
  }

  const segments: Segment[] = [];
  let start = 0;
  for (let i = 1; i <= text.length; i++) {
    if (i === text.length || marks[i] !== marks[start]) {
      segments.push({ text: text.slice(start, i), match: marks[start] === true });
      start = i;
    }
  }
  return segments;
}
