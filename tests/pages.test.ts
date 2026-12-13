// Tests for core/pages.ts: page URLs, recognising the page a tab shows, and
// planning where to open a page.

import { describe, expect, it } from 'vitest';
import { compactId, pageIdFromUrl, pageUrl, planOpen } from '../src/core/pages';

const PAGE_ID = '01234567-89ab-4cde-8f01-23456789abcd';
const COMPACT = '0123456789ab4cde8f0123456789abcd';

describe('page URLs', () => {
  /** Ids are compared and linked in their undashed lower-case form. */
  it('compacts ids', () => {
    expect(compactId(PAGE_ID)).toBe(COMPACT);
    expect(compactId(COMPACT.toUpperCase())).toBe(COMPACT);
  });

  /** The URL is the Notion origin, /p/, and the compact id. */
  it('builds a page URL', () => {
    expect(pageUrl(PAGE_ID)).toBe(`https://app.notion.com/p/${COMPACT}`);
  });
});

describe('pageIdFromUrl', () => {
  /** Canonical /p/ addresses, and slugged or workspace-prefixed ones, all end in the id. */
  it('reads the id from Notion page addresses', () => {
    expect(pageIdFromUrl(`https://app.notion.com/p/${COMPACT}`)).toBe(COMPACT);
    expect(pageIdFromUrl(`https://app.notion.com/p/${COMPACT}?v=0123456789ab4cde8f0123456789abff`)).toBe(COMPACT);
    expect(pageIdFromUrl(`https://app.notion.com/Meeting-notes-${COMPACT}`)).toBe(COMPACT);
    expect(pageIdFromUrl(`https://app.notion.com/my-space/Meeting-notes-${COMPACT}?pvs=4#abc`)).toBe(COMPACT);
    expect(pageIdFromUrl(`https://app.notion.com/p/${COMPACT.toUpperCase()}`)).toBe(COMPACT);
  });

  /** Other hosts, non-page paths and non-URLs give null. */
  it('returns null for anything else', () => {
    expect(pageIdFromUrl(`https://example.com/${COMPACT}`)).toBeNull();
    expect(pageIdFromUrl(`https://www.notion.so/${COMPACT}`)).toBeNull();
    expect(pageIdFromUrl('https://app.notion.com/settings')).toBeNull();
    expect(pageIdFromUrl(`https://app.notion.com/x${COMPACT}`)).toBeNull();
    expect(pageIdFromUrl('not a url')).toBeNull();
  });
});

describe('planOpen', () => {
  const tabs = [
    { id: 1, windowId: 10, url: 'https://example.com/' },
    { id: 2, windowId: 20, url: `https://app.notion.com/p/${COMPACT}?v=0123456789ab4cde8f0123456789abff` },
  ];
  const url = `https://app.notion.com/p/${COMPACT}`;

  /** Enter on a page that is already open switches to its tab. */
  it('activates a tab already showing the page', () => {
    expect(planOpen({ pageId: PAGE_ID, newTab: false, jumpToOpenTab: true, tabs })).toEqual({
      kind: 'activate',
      tabId: 2,
      windowId: 20,
    });
  });

  /** Enter on a page that is not open navigates the current tab. */
  it('navigates when the page is not open', () => {
    expect(planOpen({ pageId: PAGE_ID, newTab: false, jumpToOpenTab: true, tabs: tabs.slice(0, 1) })).toEqual({
      kind: 'navigate',
      url,
    });
  });

  /** With the setting off, an open tab is ignored. */
  it('navigates when jumping is disabled', () => {
    expect(planOpen({ pageId: PAGE_ID, newTab: false, jumpToOpenTab: false, tabs })).toEqual({ kind: 'navigate', url });
  });

  /** Ctrl+Enter always opens a new tab, even if the page is open elsewhere. */
  it('creates a tab when a new tab is requested', () => {
    expect(planOpen({ pageId: PAGE_ID, newTab: true, jumpToOpenTab: true, tabs })).toEqual({ kind: 'create', url });
  });
});
