// Storage adapter: persists the user's settings in chrome.storage.sync (so
// they follow the Chrome profile) and caches the workspace list in
// chrome.storage.local (so the popup can search without first asking Notion
// which workspaces exist).

import { normalizeSettings } from '../core/settings';
import type { Settings, Workspace } from '../core/types';

const SETTINGS_KEY = 'settings';
const WORKSPACES_KEY = 'workspaces';

/** The workspace list as cached, with when it was fetched. */
export interface WorkspaceCache {
  readonly workspaces: readonly Workspace[];
  /** Milliseconds since the epoch at which the list was fetched from Notion. */
  readonly fetchedAt: number;
}

/** Read the settings; missing or invalid fields take their defaults. */
export async function loadSettings(): Promise<Settings> {
  const stored = await chrome.storage.sync.get(SETTINGS_KEY);
  return normalizeSettings(stored[SETTINGS_KEY]);
}

/** Replace the stored settings with `settings`. */
export async function saveSettings(settings: Settings): Promise<void> {
  await chrome.storage.sync.set({ [SETTINGS_KEY]: settings });
}

/**
 * Read the workspace list cached by the last successful fetch.
 *
 * @returns The cache, or null if nothing usable is stored. The cache is
 *   written only by {@link saveWorkspaceCache}, so its entries are trusted
 *   beyond a check of the outer layout.
 */
export async function loadWorkspaceCache(): Promise<WorkspaceCache | null> {
  const stored = await chrome.storage.local.get(WORKSPACES_KEY);
  const cached = stored[WORKSPACES_KEY] as Partial<WorkspaceCache> | undefined;
  if (cached === undefined || !Array.isArray(cached.workspaces) || typeof cached.fetchedAt !== 'number') return null;
  return { workspaces: cached.workspaces, fetchedAt: cached.fetchedAt };
}

/** Replace the cached workspace list, stamping it with the current time. */
export async function saveWorkspaceCache(workspaces: readonly Workspace[]): Promise<void> {
  const cache: WorkspaceCache = { workspaces, fetchedAt: Date.now() };
  await chrome.storage.local.set({ [WORKSPACES_KEY]: cache });
}
