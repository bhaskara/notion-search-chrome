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
      url: 'https://www.notion.so/icons/car_gray.svg',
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
      filters: { navigableBlockContentOnly: true },
    });
  });
});

describe('parseSpaces', () => {
  /** Sidebar order first, then spaces without a sidebar entry; both record layouts. */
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

  /** A workspace listed under two users appears once. */
  it('deduplicates workspaces across users', () => {
    const space = { s1: { value: { id: 's1', name: 'Shared' }, role: 'editor' } };
    const workspaces = parseSpaces({ u1: { space }, u2: { space } });
    expect(workspaces).toEqual([{ id: 's1', name: 'Shared', userId: 'u1', icon: { kind: 'none' } }]);
  });

  /** A signed-in user with no spaces gives an empty list, not an error. */
  it('accepts a user without spaces', () => {
    expect(parseSpaces({ u1: {} })).toEqual([]);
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
    expect(results.map((result) => result.id)).toEqual([
      '01234567-89ab-4cde-8f01-23456789abcd',
      '22222222-2222-4222-8222-222222222222',
      '33333333-3333-4333-8333-333333333333',
      '44444444-4444-4444-8444-444444444444',
    ]);
  });

  /** A page's title is its rich-text title flattened; its icon is the page icon. */
  it('reads title, path and icon from the page block', () => {
    expect(results[0]).toEqual({
      id: '01234567-89ab-4cde-8f01-23456789abcd',
      title: 'Roadmap',
      path: 'Projects / 2026',
      icon: { kind: 'emoji', value: '🗺️' },
    });
  });

  /** A database page has no title of its own; name and icon come from its collection. */
  it('falls back to the collection for database pages', () => {
    expect(results[1]).toEqual({
      id: '22222222-2222-4222-8222-222222222222',
      title: 'Road trips',
      path: '',
      icon: { kind: 'image', url: 'https://www.notion.so/icons/car_gray.svg' },
    });
  });

  /** Without a block record, the highlight (minus its marker tags) is the title. */
  it('falls back to the highlight title', () => {
    expect(results[2]).toMatchObject({ title: 'Old road notes', path: 'Archive', icon: { kind: 'none' } });
  });

  /** With nothing to go on the page is still listed. */
  it('falls back to "Untitled"', () => {
    expect(results[3]).toMatchObject({ title: 'Untitled', path: '' });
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
