// Pure translation between Notion's internal web API (the undocumented
// /api/v3 endpoints the Notion web app itself calls) and this extension's
// domain types: building request bodies and parsing response JSON.
//
// The API is undocumented and can change without notice. Everything that
// depends on its wire format lives in this file, so a change on Notion's side
// should be fixable here (plus the fixtures under tests/fixtures/).

import type { Icon, SearchResult, Workspace } from './types';

/** Origin of the Notion web app; all API calls and page URLs hang off it. */
export const NOTION_ORIGIN = 'https://www.notion.so';

/** Raised when a response does not have the shape this module expects. */
export class NotionShapeError extends Error {
  override readonly name = 'NotionShapeError';
}

/** Parameters of one search. */
export interface SearchParams {
  readonly query: string;
  /** Id of the workspace to search. */
  readonly spaceId: string;
  /** Maximum number of results to request. */
  readonly limit: number;
  /** Match page titles only. */
  readonly titleOnly: boolean;
}

type JsonRecord = Record<string, unknown>;

/** True for a non-null, non-array object. */
function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Return `value` as an object, or throw a NotionShapeError naming `what`. */
function expectRecord(value: unknown, what: string): JsonRecord {
  if (!isRecord(value)) {
    throw new NotionShapeError(`Expected ${what} to be an object, got ${describe(value)}`);
  }
  return value;
}

/** Short human-readable description of a JSON value's type, for error text. */
function describe(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'an array';
  return typeof value;
}

/**
 * Unwrap one entry of a Notion record map to the record itself.
 *
 * Notion has served two layouts: `{ value: record, role }` and the newer
 * `{ value: { value: record, role }, spaceId }`. Both are accepted.
 *
 * @returns The record, or null if `entry` holds none.
 */
function unwrapRecord(entry: unknown): JsonRecord | null {
  if (!isRecord(entry) || !isRecord(entry.value)) return null;
  const outer = entry.value;
  if (isRecord(outer.value) && !('id' in outer)) return outer.value;
  return outer;
}

/**
 * Flatten Notion rich text (`[["Hello ", [...]], ["world"]]`) to a plain string.
 *
 * @returns The concatenated text, or null if `value` is not rich text or is empty.
 */
function plainText(value: unknown): string | null {
  if (!Array.isArray(value)) return null;
  const text = value
    .map((chunk) => (Array.isArray(chunk) && typeof chunk[0] === 'string' ? chunk[0] : ''))
    .join('');
  return text.length > 0 ? text : null;
}

/**
 * Interpret a Notion icon string.
 *
 * Emoji are kept as text. Image icons are kept only when Notion itself hosts
 * them (built-in icons such as `/icons/book_gray.svg`); uploaded or external
 * images are dropped, because they need signed URLs and because the popup
 * should not load images from arbitrary hosts.
 */
export function parseIcon(value: unknown): Icon {
  if (typeof value !== 'string' || value.length === 0) return { kind: 'none' };
  if (value.startsWith('/')) return { kind: 'image', url: `${NOTION_ORIGIN}${value}` };
  if (value.startsWith(`${NOTION_ORIGIN}/`)) return { kind: 'image', url: value };
  if (value.includes(':') || value.includes('/')) return { kind: 'none' };
  return { kind: 'emoji', value };
}

/**
 * Build the JSON body for `POST /api/v3/search`.
 *
 * @param params - What to search for and where. `query` should be non-empty
 *   and `limit` a positive integer; neither is checked here.
 * @returns A fresh, JSON-serialisable request body.
 */
export function buildSearchBody(params: SearchParams): JsonRecord {
  return {
    type: 'BlocksInSpace',
    query: params.query,
    spaceId: params.spaceId,
    limit: params.limit,
    filters: {
      isDeletedOnly: false,
      excludeTemplates: false,
      navigableBlockContentOnly: params.titleOnly,
      requireEditPermissions: false,
      includePublicPagesWithoutExplicitAccess: false,
      ancestors: [],
      createdBy: [],
      editedBy: [],
      lastEditedTime: {},
      createdTime: {},
      inTeams: [],
    },
    sort: { field: 'relevance' },
    source: 'quick_find_input_change',
  };
}

/**
 * Parse the response of `POST /api/v3/getSpaces` into a workspace list.
 *
 * The response is keyed by user id; each user lists the spaces they belong
 * to. Workspaces are returned in the order of the user's sidebar
 * (`space_view_pointers`) where Notion provides it, with any others after, and
 * a workspace reachable through several users appears once.
 *
 * @param json - The decoded response body.
 * @returns The workspaces, possibly empty.
 * @throws NotionShapeError if the body is not an object of per-user objects.
 */
export function parseSpaces(json: unknown): Workspace[] {
  const users = expectRecord(json, 'the getSpaces response');
  const seen = new Set<string>();
  const workspaces: Workspace[] = [];
  for (const [userId, rawUser] of Object.entries(users)) {
    const user = expectRecord(rawUser, `getSpaces entry for user ${userId}`);
    const spaces = isRecord(user.space) ? user.space : {};
    const order = sidebarOrder(user, userId);
    const rank = (id: string): number => {
      const index = order.indexOf(id);
      return index === -1 ? order.length : index;
    };
    const ids = Object.keys(spaces).sort((a, b) => rank(a) - rank(b));
    for (const id of ids) {
      const record = unwrapRecord(spaces[id]);
      if (record === null || seen.has(id)) continue;
      seen.add(id);
      workspaces.push({
        id,
        name: typeof record.name === 'string' && record.name.length > 0 ? record.name : 'Untitled workspace',
        userId,
        icon: parseIcon(record.icon),
      });
    }
  }
  return workspaces;
}

/** Space ids in the order of the user's sidebar, or [] if Notion sent none. */
function sidebarOrder(user: JsonRecord, userId: string): string[] {
  const roots = isRecord(user.user_root) ? user.user_root : {};
  const root = unwrapRecord(roots[userId]);
  const pointers = root !== null && Array.isArray(root.space_view_pointers) ? root.space_view_pointers : [];
  return pointers
    .map((pointer) => (isRecord(pointer) ? pointer.spaceId : undefined))
    .filter((id): id is string => typeof id === 'string');
}

/** Notion wraps matched text in a made-up tag, e.g. `<gzkNfoUU>match</gzkNfoUU>`. */
const HIGHLIGHT_TAG = /<\/?gzkNfoUU>/g;

/**
 * Parse the response of `POST /api/v3/search` into results, best match first.
 *
 * A result's title is taken from its page block, else from the database
 * (collection) the block displays, else from the search highlight, else it is
 * "Untitled".
 *
 * @param json - The decoded response body.
 * @returns One entry per element of the response's `results`, in order.
 * @throws NotionShapeError if `results` is not an array or an element has no
 *   string `id`.
 */
export function parseSearchResponse(json: unknown): SearchResult[] {
  const body = expectRecord(json, 'the search response');
  if (!Array.isArray(body.results)) {
    throw new NotionShapeError(`Expected search response "results" to be an array, got ${describe(body.results)}`);
  }
  const recordMap = isRecord(body.recordMap) ? body.recordMap : {};
  const blocks = isRecord(recordMap.block) ? recordMap.block : {};
  const collections = isRecord(recordMap.collection) ? recordMap.collection : {};

  return body.results.map((rawResult, index) => {
    const result = expectRecord(rawResult, `search result ${index}`);
    if (typeof result.id !== 'string') {
      throw new NotionShapeError(`Search result ${index} has no string "id"`);
    }
    const highlight = isRecord(result.highlight) ? result.highlight : {};
    const block = unwrapRecord(blocks[result.id]);
    const collection =
      block !== null && typeof block.collection_id === 'string' ? unwrapRecord(collections[block.collection_id]) : null;

    const blockTitle = block !== null && isRecord(block.properties) ? plainText(block.properties.title) : null;
    const collectionTitle = collection !== null ? plainText(collection.name) : null;
    const highlightTitle =
      typeof highlight.title === 'string' && highlight.title.length > 0
        ? highlight.title.replace(HIGHLIGHT_TAG, '')
        : null;

    const blockIcon = block !== null && isRecord(block.format) ? parseIcon(block.format.page_icon) : parseIcon(null);
    const icon = blockIcon.kind !== 'none' || collection === null ? blockIcon : parseIcon(collection.icon);

    return {
      id: result.id,
      title: blockTitle ?? collectionTitle ?? highlightTitle ?? 'Untitled',
      path: typeof highlight.pathText === 'string' ? highlight.pathText : '',
      icon,
    };
  });
}
