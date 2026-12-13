// Pure helpers about Notion page URLs and about where to open a chosen page:
// building a page's URL, recognising which page a tab is showing, and planning
// whether to switch to an existing tab, navigate the current one or open a new
// one.

import { NOTION_ORIGIN } from './notionApi';
import type { TabInfo } from './types';

/** What the tabs adapter should do to show a page. */
export type OpenPlan =
  | { readonly kind: 'activate'; readonly tabId: number; readonly windowId: number }
  | { readonly kind: 'navigate'; readonly url: string }
  | { readonly kind: 'create'; readonly url: string };

/** Inputs to {@link planOpen}. */
export interface OpenRequest {
  /** Id of the page to show, dashed or undashed. */
  readonly pageId: string;
  /** The user asked for a new tab (Ctrl+Enter). */
  readonly newTab: boolean;
  /** Setting: prefer a tab that already shows the page. */
  readonly jumpToOpenTab: boolean;
  /** Currently open tabs to consider; non-Notion tabs are ignored. */
  readonly tabs: readonly TabInfo[];
}

/** Lower-case a page id and strip its dashes, giving 32 hex characters. */
export function compactId(id: string): string {
  return id.replaceAll('-', '').toLowerCase();
}

/**
 * URL that opens a page in the Notion web app.
 *
 * @param pageId - Page id, dashed or undashed.
 * @returns The page's canonical address, `<origin>/p/<32-hex id>`.
 */
export function pageUrl(pageId: string): string {
  return `${NOTION_ORIGIN}/p/${compactId(pageId)}`;
}

/**
 * Id of the page a Notion tab is showing.
 *
 * Notion page addresses end in the page's 32-hex id (`/p/0123...cdef?v=...`),
 * optionally preceded by a slug (`/workspace/Meeting-notes-0123...cdef`).
 *
 * @param url - Any string; need not be a valid URL.
 * @returns The compact (undashed, lower-case) id, or null if `url` is not a
 *   Notion page address.
 */
export function pageIdFromUrl(url: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.origin !== NOTION_ORIGIN) return null;
  const lastSegment = parsed.pathname.split('/').pop() ?? '';
  const match = /(?:^|-)([0-9a-f]{32})$/i.exec(lastSegment);
  return match?.[1] === undefined ? null : match[1].toLowerCase();
}

/**
 * Decide how to show a page.
 *
 * @returns `create` if a new tab was requested; otherwise `activate` for the
 *   first tab already showing the page when `jumpToOpenTab` is set and one
 *   exists; otherwise `navigate` (the current tab goes to the page).
 */
export function planOpen(request: OpenRequest): OpenPlan {
  const url = pageUrl(request.pageId);
  if (request.newTab) return { kind: 'create', url };
  if (request.jumpToOpenTab) {
    const target = compactId(request.pageId);
    const open = request.tabs.find((tab) => pageIdFromUrl(tab.url) === target);
    if (open !== undefined) return { kind: 'activate', tabId: open.id, windowId: open.windowId };
  }
  return { kind: 'navigate', url };
}
