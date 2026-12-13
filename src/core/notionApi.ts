// Pure translation between Notion's internal web API (the undocumented
// /api/v3 endpoints the Notion web app itself calls) and this extension's
// domain types: building request bodies and parsing response JSON.
//
// The API is undocumented and can change without notice. Everything that
// depends on its wire format lives in this file, so a change on Notion's side
// should be fixable here (plus the fixtures under tests/fixtures/). The
// formats were checked against the live web app on 2026-12-13.

import type { Icon, SearchResult, Workspace } from './types';

/** Origin of the Notion web app; all API calls and page URLs hang off it. */
export const NOTION_ORIGIN = 'https://app.notion.com';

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
 * Notion currently serves `{ value: { value: record, role }, spaceId }`; the
 * older `{ value: record, role }` layout is accepted as well.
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
 * `navigableBlockContentOnly` is what the web app's "Title only" toggle sets.
 * The app also sends session ids, recently visited pages and ids to exclude;
 * the endpoint accepts the request without them.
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
      excludeSurrogateCollections: false,
      excludedParentCollectionIds: [],
    },
    sort: { field: 'relevance' },
    source: 'quick_find',
  };
}

/**
 * Parse the response of `POST /api/v3/getSpaces` into a workspace list.
 *
 * The response is keyed by user id; each user lists the spaces they belong
 * to. Workspaces are returned in the order of the user's sidebar
 * (`space_view_pointers`) where Notion provides it, with any others after, and
 * a workspace reachable through several users appears once. Top-level entries
 * that are not objects (metadata such as a version number) are skipped.
 *
 * @param json - The decoded response body.
 * @returns The workspaces, possibly empty.
 * @throws NotionShapeError if the body is not an object.
 */
export function parseSpaces(json: unknown): Workspace[] {
  const users = expectRecord(json, 'the getSpaces response');
  const seen = new Set<string>();
  const workspaces: Workspace[] = [];
  for (const [userId, rawUser] of Object.entries(users)) {
    if (!isRecord(rawUser)) continue;
    const user = rawUser;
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

/** The `block` and `collection` tables of a search response's record map. */
interface RecordTables {
  readonly block: JsonRecord;
  readonly collection: JsonRecord;
}

/** The collection (database) a block displays, or null if it displays none. */
function collectionOf(block: JsonRecord, tables: RecordTables): JsonRecord | null {
  return typeof block.collection_id === 'string' ? unwrapRecord(tables.collection[block.collection_id]) : null;
}

/**
 * Display name of a block: its own title, else the name of the database it
 * displays (database pages carry no title of their own), else null.
 */
function blockName(block: JsonRecord, tables: RecordTables): string | null {
  const own = isRecord(block.properties) ? plainText(block.properties.title) : null;
  if (own !== null) return own;
  const collection = collectionOf(block, tables);
  return collection !== null ? plainText(collection.name) : null;
}

/**
 * Name of a block's parent page or database, or '' when the block sits at the
 * top of the workspace or its parent is not in the record map.
 */
function parentName(block: JsonRecord, tables: RecordTables): string {
  if (typeof block.parent_id !== 'string') return '';
  if (block.parent_table === 'collection') {
    const collection = unwrapRecord(tables.collection[block.parent_id]);
    return (collection !== null ? plainText(collection.name) : null) ?? '';
  }
  if (block.parent_table === 'block') {
    const parent = unwrapRecord(tables.block[block.parent_id]);
    return (parent !== null ? blockName(parent, tables) : null) ?? '';
  }
  return '';
}

/**
 * Parse the response of `POST /api/v3/search` into results, best match first.
 *
 * A result's title is taken from its page block, else from the database
 * (collection) the block displays, else from the search highlight, else it is
 * "Untitled". Its path is the name of its parent page or database when the
 * response includes that record.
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
  const tables: RecordTables = {
    block: isRecord(recordMap.block) ? recordMap.block : {},
    collection: isRecord(recordMap.collection) ? recordMap.collection : {},
  };

  return body.results.map((rawResult, index) => {
    const result = expectRecord(rawResult, `search result ${index}`);
    if (typeof result.id !== 'string') {
      throw new NotionShapeError(`Search result ${index} has no string "id"`);
    }
    const highlight = isRecord(result.highlight) ? result.highlight : {};
    const highlightTitle =
      typeof highlight.title === 'string' && highlight.title.length > 0
        ? highlight.title.replace(HIGHLIGHT_TAG, '')
        : null;
    const block = unwrapRecord(tables.block[result.id]);
    if (block === null) {
      return { id: result.id, title: highlightTitle ?? 'Untitled', path: '', icon: parseIcon(null) };
    }

    const collection = collectionOf(block, tables);
    const blockIcon = isRecord(block.format) ? parseIcon(block.format.page_icon) : parseIcon(null);
    return {
      id: result.id,
      title: blockName(block, tables) ?? highlightTitle ?? 'Untitled',
      path: parentName(block, tables),
      icon: blockIcon.kind !== 'none' || collection === null ? blockIcon : parseIcon(collection.icon),
    };
  });
}
