// The palette's state machine: an immutable state, the actions that change it,
// and a pure reducer. The popup owns the side effects (timers, network, DOM)
// and only ever changes state by dispatching an action here.
//
// Searches are identified by a sequence number. Any action that makes the
// current search obsolete (a new query, another workspace) bumps `requestSeq`;
// a response carrying an older number is ignored, so slow responses cannot
// overwrite newer ones.

import type { SearchResult, Workspace } from './types';

export type Status =
  /** Nothing in flight: either no query, or `results` answers the query. */
  | { readonly kind: 'idle' }
  /** A search for the current query is due or in flight. */
  | { readonly kind: 'loading' }
  /** Notion rejected the request as unauthenticated. */
  | { readonly kind: 'signedOut' }
  | { readonly kind: 'error'; readonly message: string };

export interface PaletteState {
  /** The text in the search field, untrimmed. */
  readonly query: string;
  readonly workspaces: readonly Workspace[];
  /** Workspace being searched; null until the workspace list is known. */
  readonly activeWorkspaceId: string | null;
  readonly results: readonly SearchResult[];
  /** The query `results` answers; used to highlight matches. */
  readonly resultsQuery: string;
  /** Index into `results` of the highlighted row; 0 when there are none. */
  readonly selected: number;
  readonly status: Status;
  /** Sequence number of the newest search; see the file comment. */
  readonly requestSeq: number;
}

export type PaletteAction =
  | { readonly type: 'queryChanged'; readonly query: string }
  | {
      readonly type: 'workspacesLoaded';
      readonly workspaces: readonly Workspace[];
      /** Workspace to select if none is selected yet (or the selected one is gone). */
      readonly defaultWorkspaceId: string | null;
    }
  | { readonly type: 'workspaceCycled'; readonly delta: number }
  | { readonly type: 'selectionMoved'; readonly delta: number }
  | { readonly type: 'selectionSet'; readonly index: number }
  | { readonly type: 'searchSucceeded'; readonly seq: number; readonly results: readonly SearchResult[] }
  | { readonly type: 'searchFailed'; readonly seq: number; readonly message: string }
  | { readonly type: 'workspacesFailed'; readonly message: string }
  | { readonly type: 'signedOut' };

/** A search the popup should run. */
export interface PendingSearch {
  readonly seq: number;
  /** The trimmed, non-empty query. */
  readonly query: string;
  readonly workspace: Workspace;
}

export const INITIAL_STATE: PaletteState = {
  query: '',
  workspaces: [],
  activeWorkspaceId: null,
  results: [],
  resultsQuery: '',
  selected: 0,
  status: { kind: 'idle' },
  requestSeq: 0,
};

/** `value` wrapped into [0, size); 0 when `size` is 0. */
function wrap(value: number, size: number): number {
  return size === 0 ? 0 : ((value % size) + size) % size;
}

/** The workspace being searched, or null if none is selected. */
export function activeWorkspace(state: PaletteState): Workspace | null {
  return state.workspaces.find((workspace) => workspace.id === state.activeWorkspaceId) ?? null;
}

/** The highlighted result, or null if there are no results. */
export function selectedResult(state: PaletteState): SearchResult | null {
  return state.results[state.selected] ?? null;
}

/**
 * The search the popup should run for this state, if any.
 *
 * @returns Null unless the state is `loading` with a non-blank query and a
 *   known active workspace. The returned `seq` must accompany the eventual
 *   `searchSucceeded` / `searchFailed` action.
 */
export function pendingSearch(state: PaletteState): PendingSearch | null {
  const workspace = activeWorkspace(state);
  const query = state.query.trim();
  if (state.status.kind !== 'loading' || workspace === null || query.length === 0) return null;
  return { seq: state.requestSeq, query, workspace };
}

/**
 * Invalidate any search in flight and start over for the state's current
 * query: `loading` if there is a query, otherwise `idle` with no results.
 */
function restartSearch(state: PaletteState, keepResults: boolean): PaletteState {
  const hasQuery = state.query.trim().length > 0;
  const keep = keepResults && hasQuery;
  return {
    ...state,
    results: keep ? state.results : [],
    resultsQuery: keep ? state.resultsQuery : '',
    selected: 0,
    status: hasQuery ? { kind: 'loading' } : { kind: 'idle' },
    requestSeq: state.requestSeq + 1,
  };
}

/**
 * Apply one action to the palette state.
 *
 * @param state - The current state; never mutated.
 * @param action - What happened.
 * @returns The next state. Search responses whose `seq` is not the state's
 *   `requestSeq` are stale and return `state` unchanged.
 */
export function reduce(state: PaletteState, action: PaletteAction): PaletteState {
  switch (action.type) {
    case 'queryChanged':
      // Previous results stay on screen while the new search runs, to avoid
      // the list flickering empty on every keystroke.
      return restartSearch({ ...state, query: action.query }, true);

    case 'workspacesLoaded': {
      const stillThere = action.workspaces.some((workspace) => workspace.id === state.activeWorkspaceId);
      const activeWorkspaceId = stillThere ? state.activeWorkspaceId : action.defaultWorkspaceId;
      const next = { ...state, workspaces: action.workspaces, activeWorkspaceId };
      return activeWorkspaceId === state.activeWorkspaceId ? next : restartSearch(next, false);
    }

    case 'workspaceCycled': {
      if (state.workspaces.length < 2) return state;
      const current = state.workspaces.findIndex((workspace) => workspace.id === state.activeWorkspaceId);
      const target = state.workspaces[wrap(current + action.delta, state.workspaces.length)];
      if (target === undefined || target.id === state.activeWorkspaceId) return state;
      return restartSearch({ ...state, activeWorkspaceId: target.id }, false);
    }

    case 'selectionMoved':
      return { ...state, selected: wrap(state.selected + action.delta, state.results.length) };

    case 'selectionSet':
      return action.index >= 0 && action.index < state.results.length ? { ...state, selected: action.index } : state;

    case 'searchSucceeded':
      if (action.seq !== state.requestSeq) return state;
      return {
        ...state,
        results: action.results,
        resultsQuery: state.query.trim(),
        selected: 0,
        status: { kind: 'idle' },
      };

    case 'searchFailed':
      if (action.seq !== state.requestSeq) return state;
      return { ...state, results: [], resultsQuery: '', selected: 0, status: { kind: 'error', message: action.message } };

    case 'workspacesFailed':
      // A failed refresh is harmless while a (cached) workspace list is in use.
      return state.workspaces.length > 0 ? state : { ...state, status: { kind: 'error', message: action.message } };

    case 'signedOut':
      return {
        ...state,
        results: [],
        resultsQuery: '',
        selected: 0,
        status: { kind: 'signedOut' },
        requestSeq: state.requestSeq + 1,
      };
  }
}
