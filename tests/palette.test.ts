// Tests for core/palette.ts: the palette reducer and its selectors.

import { describe, expect, it } from 'vitest';
import {
  INITIAL_STATE,
  activeWorkspace,
  pendingSearch,
  reduce,
  selectedResult,
  type PaletteAction,
  type PaletteState,
} from '../src/core/palette';
import type { SearchResult, Workspace } from '../src/core/types';

/** A workspace with the given id and otherwise fixed fields. */
function workspace(id: string): Workspace {
  return { id, name: id.toUpperCase(), userId: 'u1', icon: { kind: 'none' } };
}

/** A result with the given id and otherwise fixed fields. */
function result(id: string): SearchResult {
  return { id, title: `Page ${id}`, path: '', icon: { kind: 'none' } };
}

/** Apply actions in order, starting from `state`. */
function run(state: PaletteState, ...actions: PaletteAction[]): PaletteState {
  return actions.reduce(reduce, state);
}

const WORKSPACES = [workspace('w1'), workspace('w2'), workspace('w3')];
const READY = run(INITIAL_STATE, { type: 'workspacesLoaded', workspaces: WORKSPACES, defaultWorkspaceId: 'w2' });

describe('workspaces', () => {
  /** The default workspace becomes active when the list first arrives. */
  it('selects the default workspace on load', () => {
    expect(activeWorkspace(READY)?.id).toBe('w2');
    expect(READY.status).toEqual({ kind: 'idle' });
  });

  /** A refreshed list keeps the user's current choice and any search in flight. */
  it('keeps the active workspace across a refresh', () => {
    const searching = run(READY, { type: 'workspaceCycled', delta: 1 }, { type: 'queryChanged', query: 'road' });
    const refreshed = run(searching, { type: 'workspacesLoaded', workspaces: WORKSPACES, defaultWorkspaceId: 'w2' });
    expect(refreshed.activeWorkspaceId).toBe('w3');
    expect(refreshed.requestSeq).toBe(searching.requestSeq);
  });

  /** If the active workspace disappears, the default takes over and the search restarts. */
  it('falls back to the default when the active workspace is gone', () => {
    const searching = run(READY, { type: 'queryChanged', query: 'road' });
    const refreshed = run(searching, {
      type: 'workspacesLoaded',
      workspaces: [workspace('w1')],
      defaultWorkspaceId: 'w1',
    });
    expect(refreshed.activeWorkspaceId).toBe('w1');
    expect(refreshed.requestSeq).toBe(searching.requestSeq + 1);
  });

  /** Cycling wraps in both directions and restarts the search without stale results. */
  it('cycles workspaces with wrap-around', () => {
    const withResults = run(
      READY,
      { type: 'queryChanged', query: 'road' },
      { type: 'searchSucceeded', seq: READY.requestSeq + 1, results: [result('a')] },
    );
    const next = run(withResults, { type: 'workspaceCycled', delta: 1 });
    expect(next.activeWorkspaceId).toBe('w3');
    expect(next.results).toEqual([]);
    expect(next.status).toEqual({ kind: 'loading' });
    expect(run(next, { type: 'workspaceCycled', delta: 1 }).activeWorkspaceId).toBe('w1');
    expect(run(READY, { type: 'workspaceCycled', delta: -2 }).activeWorkspaceId).toBe('w3');
  });

  /** With a single workspace there is nothing to cycle to. */
  it('ignores cycling with one workspace', () => {
    const single = run(INITIAL_STATE, {
      type: 'workspacesLoaded',
      workspaces: [workspace('w1')],
      defaultWorkspaceId: 'w1',
    });
    expect(run(single, { type: 'workspaceCycled', delta: 1 })).toBe(single);
  });

  /** A failed load is an error only when there is no list to fall back on. */
  it('reports a failed workspace load only without a cached list', () => {
    const failed: PaletteAction = { type: 'workspacesFailed', message: 'offline' };
    expect(run(INITIAL_STATE, failed).status).toEqual({ kind: 'error', message: 'offline' });
    expect(run(READY, failed)).toBe(READY);
  });
});

describe('searching', () => {
  /** A non-blank query makes a search pending for the active workspace. */
  it('requests a search when the query changes', () => {
    const state = run(READY, { type: 'queryChanged', query: '  road ' });
    expect(state.status).toEqual({ kind: 'loading' });
    expect(pendingSearch(state)).toEqual({ seq: state.requestSeq, query: 'road', workspace: WORKSPACES[1] });
  });

  /** A blank query clears the list and requests nothing. */
  it('clears results for a blank query', () => {
    const state = run(
      READY,
      { type: 'queryChanged', query: 'road' },
      { type: 'searchSucceeded', seq: READY.requestSeq + 1, results: [result('a')] },
      { type: 'queryChanged', query: '  ' },
    );
    expect(state.results).toEqual([]);
    expect(state.status).toEqual({ kind: 'idle' });
    expect(pendingSearch(state)).toBeNull();
  });

  /** A query typed before the workspace list arrives is searched once it does. */
  it('waits for workspaces before searching', () => {
    const typed = run(INITIAL_STATE, { type: 'queryChanged', query: 'road' });
    expect(typed.status).toEqual({ kind: 'loading' });
    expect(pendingSearch(typed)).toBeNull();
    const loaded = run(typed, { type: 'workspacesLoaded', workspaces: WORKSPACES, defaultWorkspaceId: 'w1' });
    expect(pendingSearch(loaded)).toMatchObject({ query: 'road', workspace: WORKSPACES[0] });
    expect(loaded.requestSeq).toBe(typed.requestSeq + 1);
  });

  /** Old results stay visible while the next search runs, then are replaced. */
  it('keeps previous results while loading', () => {
    const first = run(READY, { type: 'queryChanged', query: 'ro' });
    const shown = run(first, { type: 'searchSucceeded', seq: first.requestSeq, results: [result('a'), result('b')] });
    const typing = run(shown, { type: 'selectionMoved', delta: 1 }, { type: 'queryChanged', query: 'road' });
    expect(typing.results).toEqual(shown.results);
    expect(typing.resultsQuery).toBe('ro');
    expect(typing.selected).toBe(0);
    const done = run(typing, { type: 'searchSucceeded', seq: typing.requestSeq, results: [result('c')] });
    expect(done.results).toEqual([result('c')]);
    expect(done.resultsQuery).toBe('road');
    expect(done.status).toEqual({ kind: 'idle' });
  });

  /** Responses to superseded searches are dropped. */
  it('ignores stale responses', () => {
    const first = run(READY, { type: 'queryChanged', query: 'ro' });
    const second = run(first, { type: 'queryChanged', query: 'road' });
    expect(run(second, { type: 'searchSucceeded', seq: first.requestSeq, results: [result('old')] })).toBe(second);
    expect(run(second, { type: 'searchFailed', seq: first.requestSeq, message: 'boom' })).toBe(second);
  });

  /** A failure of the current search is shown; typing again retries. */
  it('reports failures and recovers on the next query', () => {
    const searching = run(READY, { type: 'queryChanged', query: 'road' });
    const failed = run(searching, { type: 'searchFailed', seq: searching.requestSeq, message: 'HTTP 500' });
    expect(failed.status).toEqual({ kind: 'error', message: 'HTTP 500' });
    expect(pendingSearch(failed)).toBeNull();
    expect(pendingSearch(run(failed, { type: 'queryChanged', query: 'roads' }))).not.toBeNull();
  });

  /** Being signed out clears results and invalidates the search in flight. */
  it('handles being signed out', () => {
    const searching = run(READY, { type: 'queryChanged', query: 'road' });
    const signedOut = run(searching, { type: 'signedOut' });
    expect(signedOut.status).toEqual({ kind: 'signedOut' });
    expect(pendingSearch(signedOut)).toBeNull();
    expect(run(signedOut, { type: 'searchSucceeded', seq: searching.requestSeq, results: [result('a')] })).toBe(signedOut);
  });
});

describe('selection', () => {
  const searching = run(READY, { type: 'queryChanged', query: 'road' });
  const shown = run(searching, {
    type: 'searchSucceeded',
    seq: searching.requestSeq,
    results: [result('a'), result('b'), result('c')],
  });

  /** New results select the first row. */
  it('starts on the first result', () => {
    expect(selectedResult(shown)).toEqual(result('a'));
  });

  /** Moving past either end wraps around. */
  it('moves with wrap-around', () => {
    expect(selectedResult(run(shown, { type: 'selectionMoved', delta: 1 }))).toEqual(result('b'));
    expect(selectedResult(run(shown, { type: 'selectionMoved', delta: -1 }))).toEqual(result('c'));
    expect(selectedResult(run(shown, { type: 'selectionMoved', delta: 3 }))).toEqual(result('a'));
  });

  /** Pointing at a row selects it; out-of-range indices are ignored. */
  it('sets the selection by index', () => {
    expect(selectedResult(run(shown, { type: 'selectionSet', index: 2 }))).toEqual(result('c'));
    expect(run(shown, { type: 'selectionSet', index: 3 })).toBe(shown);
  });

  /** With no results nothing is selected and moving is harmless. */
  it('has no selection without results', () => {
    expect(selectedResult(READY)).toBeNull();
    expect(run(READY, { type: 'selectionMoved', delta: 1 }).selected).toBe(0);
  });
});
