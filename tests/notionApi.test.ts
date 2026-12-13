// Tests for core/notionApi.ts: request building and response parsing, run
// against the fixtures in tests/fixtures/.

import { describe, expect, it } from 'vitest';
import {
  NotionShapeError,
  buildSearchBody,
  parseIcon,
  parseSearchResponse,
  parseSpaces,
} from '../src/core/notionApi';
import spacesFixture from './fixtures/getSpaces.json';
import searchFixture from './fixtures/search.json';

describe('parseIcon', () => {
  /** Emoji pass through as text. */
  it('keeps emoji', () => {
    expect(parseIcon('🗺️')).toEqual({ kind: 'emoji', value: '🗺️' });
  });

  /** Notion's built-in icons are site-relative paths. */
  it('resolves Notion-hosted icons', () => {
    expect(parseIcon('/icons/car_gray.svg')).toEqual({
      kind: 'image',
      url: 'https://app.notion.com/icons/car_gray.svg',
    });
  });

  /** Uploaded and external images are never loaded. */
  it('drops other URLs and missing icons', () => {
    expect(parseIcon('https://example-uploads.test/logo.png')).toEqual({ kind: 'none' });
    expect(parseIcon('attachment:abc:logo.png')).toEqual({ kind: 'none' });
    expect(parseIcon(undefined)).toEqual({ kind: 'none' });
  });
});

describe('buildSearchBody', () => {
  /** The body carries the query, workspace, limit and title-only choice. */
  it('builds a workspace search', () => {
    const body = buildSearchBody({ query: 'road', spaceId: 'space-1', limit: 20, titleOnly: true });
    expect(body).toMatchObject({
      type: 'BlocksInSpace',
      query: 'road',
      spaceId: 'space-1',
      limit: 20,
      sort: { field: 'relevance' },
      source: 'quick_find',
      filters: { navigableBlockContentOnly: true },
    });
    expect(buildSearchBody({ query: 'road', spaceId: 'space-1', limit: 20, titleOnly: false })).toMatchObject({
      filters: { navigableBlockContentOnly: false },
    });
  });
});

describe('parseSpaces', () => {
  /** Sidebar order first, then spaces without a sidebar entry; stale sidebar entries are ignored. */
  it('lists workspaces in sidebar order', () => {
    const workspaces = parseSpaces(spacesFixture);
    expect(workspaces.map((workspace) => workspace.name)).toEqual(['Main', 'Side Project', 'Unpinned']);
    expect(workspaces[0]).toEqual({
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      name: 'Main',
      userId: '11111111-1111-4111-8111-111111111111',
      icon: { kind: 'none' },
    });
    expect(workspaces[1]?.icon).toEqual({ kind: 'emoji', value: '🧪' });
  });

  /** A workspace listed under two users appears once (also: the older flat record layout). */
  it('deduplicates workspaces across users', () => {
    const space = { s1: { value: { id: 's1', name: 'Shared' }, role: 'editor' } };
    const workspaces = parseSpaces({ u1: { space }, u2: { space } });
    expect(workspaces).toEqual([{ id: 's1', name: 'Shared', userId: 'u1', icon: { kind: 'none' } }]);
  });

  /** A signed-in user with no spaces gives an empty list, not an error. */
  it('accepts a user without spaces', () => {
    expect(parseSpaces({ u1: {} })).toEqual([]);
  });

  /** Non-object top-level entries are metadata, not users. */
  it('skips top-level metadata', () => {
    expect(parseSpaces({ __version__: 3, u1: {} })).toEqual([]);
  });

  /** Anything but an object is reported, not silently ignored. */
  it('rejects a non-object body', () => {
    expect(() => parseSpaces([])).toThrow(NotionShapeError);
    expect(() => parseSpaces(null)).toThrow(NotionShapeError);
  });
});

describe('parseSearchResponse', () => {
  const results = parseSearchResponse(searchFixture);

  /** Results keep the response's order. */
  it('keeps result order', () => {
    expect(results.map((result) => result.title)).toEqual([
      'Road trips',
      'Roadmap',
      'Off-road ideas',
      'Old road notes',
      'Untitled',
    ]);
  });

  /** A database page has no title of its own; name and icon come from its collection. */
  it('names a database page after its collection', () => {
    expect(results[0]).toEqual({
      id: '22222222-2222-4222-8222-222222222222',
      title: 'Road trips',
      path: '',
      icon: { kind: 'image', url: 'https://app.notion.com/icons/car_gray.svg' },
    });
  });

  /** A database row: rich-text title flattened, own icon, the database as its path. */
  it('reads a database row', () => {
    expect(results[1]).toEqual({
      id: '01234567-89ab-4cde-8f01-23456789abcd',
      title: 'Roadmap',
      path: 'Road trips',
      icon: { kind: 'emoji', value: '🗺️' },
    });
  });

  /** A sub-page's path is its parent page's title. */
  it('reads a sub-page', () => {
    expect(results[2]).toMatchObject({ title: 'Off-road ideas', path: 'Projects', icon: { kind: 'none' } });
  });

  /** Without a block record, the highlight (minus its marker tags) is the title. */
  it('falls back to the highlight title', () => {
    expect(results[3]).toMatchObject({ title: 'Old road notes', path: '', icon: { kind: 'none' } });
  });

  /** With nothing to go on the page is still listed. */
  it('falls back to "Untitled"', () => {
    expect(results[4]).toMatchObject({ title: 'Untitled', path: '' });
  });

  /** The older flat record layout is still understood. */
  it('accepts the flat record layout', () => {
    const flat = {
      results: [{ id: 'b1' }],
      recordMap: { block: { b1: { value: { id: 'b1', type: 'page', properties: { title: [['Flat']] } }, role: 'editor' } } },
    };
    expect(parseSearchResponse(flat)).toEqual([{ id: 'b1', title: 'Flat', path: '', icon: { kind: 'none' } }]);
  });

  /** A response without results or record map is an empty result list. */
  it('accepts an empty response', () => {
    expect(parseSearchResponse({ results: [], total: 0 })).toEqual([]);
  });

  /** Unexpected layouts are reported with a specific error. */
  it('rejects malformed responses', () => {
    expect(() => parseSearchResponse({})).toThrow(/"results" to be an array/);
    expect(() => parseSearchResponse({ results: [{}] })).toThrow(/Search result 0 has no string "id"/);
    expect(() => parseSearchResponse('nope')).toThrow(NotionShapeError);
  });
});
