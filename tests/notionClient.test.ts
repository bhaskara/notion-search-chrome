// Tests for adapters/notionClient.ts with an injected fake fetch: what is
// sent, and how HTTP outcomes map to results and errors.

import { describe, expect, it } from 'vitest';
import { NotionAuthError, NotionClient, NotionHttpError, type FetchFn } from '../src/adapters/notionClient';
import { NotionShapeError } from '../src/core/notionApi';
import searchFixture from './fixtures/search.json';

interface Call {
  readonly url: string;
  readonly init: RequestInit;
}

/** A fetch that records its calls and answers each with `status` and `body`. */
function fakeFetch(status: number, body: unknown): { fetchFn: FetchFn; calls: Call[] } {
  const calls: Call[] = [];
  const fetchFn: FetchFn = async (url, init) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(body), { status });
  };
  return { fetchFn, calls };
}

const PARAMS = { query: 'road', spaceId: 'space-1', limit: 20, titleOnly: true };

describe('NotionClient', () => {
  /** Search posts JSON with cookies and the acting user to /api/v3/search. */
  it('sends an authenticated search request', async () => {
    const { fetchFn, calls } = fakeFetch(200, searchFixture);
    const results = await new NotionClient(fetchFn).search(PARAMS, 'user-1');

    expect(results).toHaveLength(5);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe('https://app.notion.com/api/v3/search');
    expect(calls[0]?.init).toMatchObject({
      method: 'POST',
      credentials: 'include',
      headers: {
        'content-type': 'application/json',
        'x-notion-active-user-header': 'user-1',
        'x-notion-space-id': 'space-1',
      },
    });
    expect(JSON.parse(String(calls[0]?.init.body))).toMatchObject({ query: 'road', spaceId: 'space-1', limit: 20 });
  });

  /** The workspace list comes from an empty-bodied POST to /api/v3/getSpaces. */
  it('lists workspaces', async () => {
    const space = { s1: { value: { id: 's1', name: 'Main' }, role: 'editor' } };
    const { fetchFn, calls } = fakeFetch(200, { u1: { space } });
    const workspaces = await new NotionClient(fetchFn).getSpaces();

    expect(workspaces).toEqual([{ id: 's1', name: 'Main', userId: 'u1', icon: { kind: 'none' } }]);
    expect(calls[0]?.url).toBe('https://app.notion.com/api/v3/getSpaces');
    expect(calls[0]?.init.body).toBe('{}');
  });

  /** The abort signal reaches fetch so a superseded search can be cancelled. */
  it('passes the abort signal through', async () => {
    const { fetchFn, calls } = fakeFetch(200, { results: [] });
    const controller = new AbortController();
    await new NotionClient(fetchFn).search(PARAMS, 'user-1', controller.signal);
    expect(calls[0]?.init.signal).toBe(controller.signal);
  });

  /** 401 (the body Notion really sends when signed out) is an auth error. */
  it('maps 401 to NotionAuthError', async () => {
    const { fetchFn } = fakeFetch(401, { isNotionError: true, name: 'UnauthorizedError' });
    await expect(new NotionClient(fetchFn).getSpaces()).rejects.toBeInstanceOf(NotionAuthError);
  });

  /** Other failures carry the status and endpoint. */
  it('maps other failures to NotionHttpError', async () => {
    const { fetchFn } = fakeFetch(500, {});
    await expect(new NotionClient(fetchFn).search(PARAMS, 'user-1')).rejects.toMatchObject({
      name: 'NotionHttpError',
      status: 500,
      message: 'Notion search failed with HTTP 500',
    });
    await expect(new NotionClient(fetchFn).search(PARAMS, 'user-1')).rejects.toBeInstanceOf(NotionHttpError);
  });

  /** A 200 with an unexpected body surfaces as a shape error, not as no results. */
  it('surfaces unexpected response shapes', async () => {
    const { fetchFn } = fakeFetch(200, { unexpected: true });
    await expect(new NotionClient(fetchFn).search(PARAMS, 'user-1')).rejects.toBeInstanceOf(NotionShapeError);
  });
});
