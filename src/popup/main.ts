// Popup entry point: wires the DOM, the adapters and the palette reducer
// together. All state changes go through `dispatch`; this file owns the side
// effects (debounce timer, network requests, rendering, opening pages).

import { NotionAuthError, NotionClient } from '../adapters/notionClient';
import { loadSettings, loadWorkspaceCache, saveWorkspaceCache } from '../adapters/storage';
import { executeOpenPlan, listNotionTabs } from '../adapters/tabs';
import { highlightSegments } from '../core/highlight';
import { NOTION_ORIGIN } from '../core/notionApi';
import { planOpen } from '../core/pages';
import {
  INITIAL_STATE,
  activeWorkspace,
  pendingSearch,
  reduce,
  selectedResult,
  type PaletteAction,
  type PaletteState,
  type PendingSearch,
} from '../core/palette';
import { DEFAULT_SETTINGS, resolveDefaultWorkspaceId } from '../core/settings';
import type { Icon, Settings, Workspace } from '../core/types';

/** Pause after the last keystroke before a search is sent. */
const DEBOUNCE_MS = 120;
/** Age beyond which the cached workspace list is refreshed from Notion. */
const WORKSPACE_CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000;

/** Look up an element that the popup's HTML is known to contain. */
function element<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (found === null) throw new Error(`Popup HTML is missing #${id}`);
  return found as T;
}

const queryInput = element<HTMLInputElement>('query');
const workspaceButton = element<HTMLButtonElement>('workspace');
const workspaceHint = element<HTMLElement>('workspace-hint');
const resultsList = element<HTMLUListElement>('results');
const statusBox = element<HTMLElement>('status');

const client = new NotionClient((url, init) => fetch(url, init));

let state: PaletteState = INITIAL_STATE;
let settings: Settings = DEFAULT_SETTINGS;
let debounceTimer: number | undefined;
let inFlight: AbortController | null = null;
let loadingWorkspaces = false;
/** Set when Enter was pressed while a search was pending: open once it lands. */
let openWhenReady: { readonly newTab: boolean } | null = null;

/** Message text for anything thrown. */
function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Apply an action, then run whatever side effects the new state calls for. */
function dispatch(action: PaletteAction): void {
  const previous = state;
  state = reduce(state, action);
  if (state.requestSeq !== previous.requestSeq) scheduleSearch();
  render();
  if (openWhenReady !== null && state.status.kind !== 'loading') {
    const { newTab } = openWhenReady;
    openWhenReady = null;
    if (state.status.kind === 'idle') void openSelected(newTab);
  }
}

/** Cancel any search due or in flight and schedule the one the state needs. */
function scheduleSearch(): void {
  window.clearTimeout(debounceTimer);
  inFlight?.abort();
  inFlight = null;
  const pending = pendingSearch(state);
  if (pending === null) return;
  debounceTimer = window.setTimeout(() => void runSearch(pending), DEBOUNCE_MS);
}

/** Send one search and dispatch its outcome. */
async function runSearch(pending: PendingSearch): Promise<void> {
  const controller = new AbortController();
  inFlight = controller;
  try {
    const results = await client.search(
      { query: pending.query, spaceId: pending.workspace.id, limit: settings.limit, titleOnly: settings.titleOnly },
      pending.workspace.userId,
      controller.signal,
    );
    dispatch({ type: 'searchSucceeded', seq: pending.seq, results });
  } catch (error) {
    if (controller.signal.aborted) return;
    if (error instanceof NotionAuthError) {
      dispatch({ type: 'signedOut' });
    } else {
      dispatch({ type: 'searchFailed', seq: pending.seq, message: errorMessage(error) });
    }
  }
}

/** Hand a workspace list to the reducer, selecting the configured default. */
function useWorkspaces(workspaces: readonly Workspace[]): void {
  dispatch({
    type: 'workspacesLoaded',
    workspaces,
    defaultWorkspaceId: resolveDefaultWorkspaceId(workspaces, settings),
  });
}

/** Fetch the workspace list from Notion, cache it and start using it. */
async function refreshWorkspaces(): Promise<void> {
  if (loadingWorkspaces) return;
  loadingWorkspaces = true;
  try {
    const workspaces = await client.getSpaces();
    await saveWorkspaceCache(workspaces);
    useWorkspaces(workspaces);
  } catch (error) {
    if (error instanceof NotionAuthError) {
      dispatch({ type: 'signedOut' });
    } else {
      dispatch({ type: 'workspacesFailed', message: errorMessage(error) });
    }
  } finally {
    loadingWorkspaces = false;
  }
}

/** Open the highlighted result and close the popup. */
async function openSelected(newTab: boolean): Promise<void> {
  const result = selectedResult(state);
  if (result === null) return;
  const tabs = newTab || !settings.jumpToOpenTab ? [] : await listNotionTabs();
  await executeOpenPlan(planOpen({ pageId: result.id, newTab, jumpToOpenTab: settings.jumpToOpenTab, tabs }));
  window.close();
}

/** Build the element that shows an icon. */
function iconElement(icon: Icon): HTMLElement {
  const span = document.createElement('span');
  span.className = 'icon';
  if (icon.kind === 'emoji') {
    span.textContent = icon.value;
  } else if (icon.kind === 'image') {
    const image = document.createElement('img');
    image.src = icon.url;
    image.alt = '';
    image.addEventListener('error', () => span.replaceChildren('▤'));
    span.append(image);
  } else {
    span.textContent = '▤';
  }
  return span;
}

/** Text shown below the search field when there are no results to list. */
function statusText(): string {
  const workspace = activeWorkspace(state);
  switch (state.status.kind) {
    case 'signedOut':
      return 'Not signed in to Notion in this browser.';
    case 'error':
      return state.status.message;
    case 'loading':
      return state.results.length === 0 ? 'Searching…' : '';
    case 'idle':
      if (state.query.trim().length === 0) {
        return workspace === null ? '' : `Type to search pages in ${workspace.name}.`;
      }
      return state.results.length === 0 ? 'No matching pages.' : '';
  }
}

/** Redraw the popup from `state`. */
function render(): void {
  const workspace = activeWorkspace(state);
  workspaceButton.hidden = workspace === null;
  if (workspace !== null) {
    const prefix = workspace.icon.kind === 'emoji' ? `${workspace.icon.value} ` : '';
    workspaceButton.textContent = `${prefix}${workspace.name}`;
    workspaceButton.title =
      state.workspaces.length > 1 ? 'Workspace being searched; press Tab to switch' : 'Workspace being searched';
  }
  workspaceHint.hidden = state.workspaces.length < 2;

  const rows = state.results.map((result, index) => {
    const row = document.createElement('li');
    row.className = index === state.selected ? 'result selected' : 'result';
    row.setAttribute('role', 'option');
    row.setAttribute('aria-selected', String(index === state.selected));
    row.dataset.index = String(index);

    const title = document.createElement('div');
    title.className = 'title';
    for (const segment of highlightSegments(result.title, state.resultsQuery)) {
      if (segment.match) {
        const mark = document.createElement('mark');
        mark.textContent = segment.text;
        title.append(mark);
      } else {
        title.append(segment.text);
      }
    }
    const text = document.createElement('div');
    text.className = 'text';
    text.append(title);
    if (result.path.length > 0) {
      const path = document.createElement('div');
      path.className = 'path';
      path.textContent = result.path;
      text.append(path);
    }
    row.append(iconElement(result.icon), text);
    return row;
  });
  resultsList.replaceChildren(...rows);
  rows[state.selected]?.scrollIntoView({ block: 'nearest' });

  const message = statusText();
  statusBox.hidden = message.length === 0;
  statusBox.className = state.status.kind === 'error' ? 'error' : '';
  statusBox.replaceChildren(message);
  if (state.status.kind === 'signedOut') {
    const login = document.createElement('button');
    login.type = 'button';
    login.textContent = 'Open Notion to sign in';
    login.addEventListener('click', () => {
      void chrome.tabs.create({ url: `${NOTION_ORIGIN}/login` }).then(() => window.close());
    });
    statusBox.append(login);
  }
}

/** Index of the result row an event happened in, or null if outside any row. */
function rowIndex(event: Event): number | null {
  const row = event.target instanceof Element ? event.target.closest<HTMLElement>('.result') : null;
  return row?.dataset.index === undefined ? null : Number(row.dataset.index);
}

queryInput.addEventListener('input', () => {
  openWhenReady = null;
  dispatch({ type: 'queryChanged', query: queryInput.value });
  if (state.workspaces.length === 0) void refreshWorkspaces();
});

document.addEventListener('keydown', (event) => {
  const ctrl = event.ctrlKey && !event.altKey && !event.metaKey;
  if (event.key === 'ArrowDown' || (ctrl && event.key === 'n')) {
    dispatch({ type: 'selectionMoved', delta: 1 });
  } else if (event.key === 'ArrowUp' || (ctrl && event.key === 'p')) {
    dispatch({ type: 'selectionMoved', delta: -1 });
  } else if (event.key === 'Tab') {
    dispatch({ type: 'workspaceCycled', delta: event.shiftKey ? -1 : 1 });
  } else if (event.key === 'Enter') {
    // A search still pending means the list may answer an older query, so wait
    // for it rather than open a stale result.
    if (state.status.kind === 'loading') {
      openWhenReady = { newTab: event.ctrlKey };
    } else {
      void openSelected(event.ctrlKey);
    }
  } else {
    return;
  }
  event.preventDefault();
});

workspaceButton.addEventListener('click', () => {
  dispatch({ type: 'workspaceCycled', delta: 1 });
  queryInput.focus();
});

// mousemove rather than mouseenter: a list redrawn under a stationary pointer
// must not steal the keyboard selection.
resultsList.addEventListener('mousemove', (event) => {
  const index = rowIndex(event);
  if (index !== null && index !== state.selected) dispatch({ type: 'selectionSet', index });
});

resultsList.addEventListener('click', (event) => {
  const index = rowIndex(event);
  if (index === null) return;
  dispatch({ type: 'selectionSet', index });
  void openSelected(event.ctrlKey);
});

/** Load settings and the workspace list, from cache where it is fresh enough. */
async function init(): Promise<void> {
  render();
  settings = await loadSettings();
  const cache = await loadWorkspaceCache();
  if (cache !== null && cache.workspaces.length > 0) useWorkspaces(cache.workspaces);
  const stale = cache === null || cache.workspaces.length === 0 || Date.now() - cache.fetchedAt > WORKSPACE_CACHE_MAX_AGE_MS;
  if (stale) await refreshWorkspaces();
}

void init();
