// Network adapter for Notion's internal web API. It sends requests with the
// browser's own Notion cookies (the extension holds host permission for
// app.notion.com, so Chrome attaches them) and never reads or stores a token.
// Wire formats are delegated to core/notionApi.ts.

import {
  NOTION_ORIGIN,
  buildSearchBody,
  parseSearchResponse,
  parseSpaces,
  type SearchParams,
} from '../core/notionApi';
import type { SearchResult, Workspace } from '../core/types';

/** Raised when Notion answers 401: there is no signed-in Notion session. */
export class NotionAuthError extends Error {
  override readonly name = 'NotionAuthError';
}

/** Raised when Notion answers with any other non-2xx status. */
export class NotionHttpError extends Error {
  override readonly name = 'NotionHttpError';

  constructor(
    readonly status: number,
    endpoint: string,
  ) {
    super(`Notion ${endpoint} failed with HTTP ${status}`);
  }
}

/** The part of `fetch` this client uses; injectable for tests. */
export type FetchFn = (url: string, init: RequestInit) => Promise<Response>;

export class NotionClient {
  /**
   * @param fetchFn - Function used for every request. In the extension this is
   *   the global `fetch` (wrapped, so it keeps its `this`).
   * @param origin - Origin of the Notion web app.
   */
  constructor(
    private readonly fetchFn: FetchFn,
    private readonly origin: string = NOTION_ORIGIN,
  ) {}

  /**
   * List the workspaces of the signed-in user.
   *
   * @throws NotionAuthError if no Notion session exists; NotionHttpError on
   *   another HTTP failure; NotionShapeError if the response is not understood;
   *   whatever `fetchFn` throws on network failure or abort.
   */
  async getSpaces(signal?: AbortSignal): Promise<Workspace[]> {
    return parseSpaces(await this.post('getSpaces', {}, {}, signal));
  }

  /**
   * Search one workspace.
   *
   * @param params - The search; `query` must be non-empty.
   * @param userId - Id of the Notion user the workspace is listed under
   *   (`Workspace.userId`); tells Notion which account to act as.
   * @returns Results, best match first.
   * @throws As for {@link getSpaces}.
   */
  async search(params: SearchParams, userId: string, signal?: AbortSignal): Promise<SearchResult[]> {
    const headers = { 'x-notion-active-user-header': userId, 'x-notion-space-id': params.spaceId };
    return parseSearchResponse(await this.post('search', buildSearchBody(params), headers, signal));
  }

  /** POST a JSON body to an /api/v3 endpoint and return the decoded JSON reply. */
  private async post(
    endpoint: string,
    body: unknown,
    headers: Record<string, string>,
    signal: AbortSignal | undefined,
  ): Promise<unknown> {
    const response = await this.fetchFn(`${this.origin}/api/v3/${endpoint}`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: signal ?? null,
    });
    if (response.status === 401) throw new NotionAuthError('Not signed in to Notion');
    if (!response.ok) throw new NotionHttpError(response.status, endpoint);
    return response.json();
  }
}
