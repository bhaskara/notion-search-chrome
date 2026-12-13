// Domain types shared by the pure core, the adapters and the UI. Everything
// here is plain immutable data; nothing refers to Chrome or to the network.

/** How a page or workspace icon should be drawn. */
export type Icon =
  | { readonly kind: 'emoji'; readonly value: string }
  | { readonly kind: 'image'; readonly url: string }
  | { readonly kind: 'none' };

/** One Notion workspace ("space") the signed-in user can search. */
export interface Workspace {
  /** Space id, a dashed UUID. */
  readonly id: string;
  readonly name: string;
  /** Id of the Notion user the workspace was listed under. */
  readonly userId: string;
  readonly icon: Icon;
}

/** One page returned by a search. */
export interface SearchResult {
  /** Page (block) id, a dashed UUID. */
  readonly id: string;
  readonly title: string;
  /** Name of the page's parent page or database; empty if unknown or top-level. */
  readonly path: string;
  readonly icon: Icon;
}

/** A run of text that either is or is not part of a query match. */
export interface Segment {
  readonly text: string;
  readonly match: boolean;
}

/** User-configurable behaviour, persisted by the settings adapter. */
export interface Settings {
  /** Workspace the palette opens on; null means the first one Notion lists. */
  readonly defaultWorkspaceId: string | null;
  /** Match page titles only, rather than page contents as well. */
  readonly titleOnly: boolean;
  /** On Enter, switch to a tab already showing the page instead of navigating. */
  readonly jumpToOpenTab: boolean;
  /** Maximum number of results requested per search. */
  readonly limit: number;
}

/** The subset of a browser tab the core needs to decide where to open a page. */
export interface TabInfo {
  readonly id: number;
  readonly windowId: number;
  readonly url: string;
}
