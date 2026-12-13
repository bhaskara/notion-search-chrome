// Tests for core/highlight.ts: splitting a title into matched and unmatched runs.

import { describe, expect, it } from 'vitest';
import { highlightSegments } from '../src/core/highlight';

describe('highlightSegments', () => {
  /** Matching ignores case and keeps the title's own casing. */
  it('marks a case-insensitive match', () => {
    expect(highlightSegments('Roadmap 2026', 'road')).toEqual([
      { text: 'Road', match: true },
      { text: 'map 2026', match: false },
    ]);
  });

  /** Each query word is marked wherever it occurs; adjacent marks merge. */
  it('marks every word of the query', () => {
    expect(highlightSegments('map of maps', 'map of')).toEqual([
      { text: 'map', match: true },
      { text: ' ', match: false },
      { text: 'of', match: true },
      { text: ' ', match: false },
      { text: 'map', match: true },
      { text: 's', match: false },
    ]);
    expect(highlightSegments('abcd', 'ab cd')).toEqual([{ text: 'abcd', match: true }]);
  });

  /** No match, or no query, leaves the title as one plain run. */
  it('returns one unmatched segment when nothing matches', () => {
    expect(highlightSegments('Roadmap', 'xyz')).toEqual([{ text: 'Roadmap', match: false }]);
    expect(highlightSegments('Roadmap', '   ')).toEqual([{ text: 'Roadmap', match: false }]);
  });

  /** An empty title has no segments. */
  it('returns nothing for empty text', () => {
    expect(highlightSegments('', 'road')).toEqual([]);
  });

  /** Segments always reassemble to the original text. */
  it('preserves the text', () => {
    const text = 'İstanbul trip — notes';
    const joined = highlightSegments(text, 'trip')
      .map((segment) => segment.text)
      .join('');
    expect(joined).toBe(text);
  });
});
