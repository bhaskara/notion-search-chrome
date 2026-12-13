// Pure settings logic: the defaults, validation of whatever was read back from
// storage, and choosing which workspace the palette opens on.

import type { Settings, Workspace } from './types';

/** Bounds on the number of results requested per search. */
export const MIN_LIMIT = 5;
export const MAX_LIMIT = 50;

export const DEFAULT_SETTINGS: Settings = {
  defaultWorkspaceId: null,
  titleOnly: true,
  jumpToOpenTab: true,
  limit: 20,
};

/**
 * Turn a value read from storage into valid settings.
 *
 * @param raw - Anything: storage may be empty, hold an older layout, or have
 *   been edited by hand.
 * @returns Settings in which every field is valid; a missing or invalid field
 *   takes its default, and `limit` is rounded and clamped to
 *   [MIN_LIMIT, MAX_LIMIT].
 */
export function normalizeSettings(raw: unknown): Settings {
  const stored = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  const limit =
    typeof stored.limit === 'number' && Number.isFinite(stored.limit)
      ? Math.min(MAX_LIMIT, Math.max(MIN_LIMIT, Math.round(stored.limit)))
      : DEFAULT_SETTINGS.limit;
  return {
    defaultWorkspaceId:
      typeof stored.defaultWorkspaceId === 'string' && stored.defaultWorkspaceId.length > 0
        ? stored.defaultWorkspaceId
        : DEFAULT_SETTINGS.defaultWorkspaceId,
    titleOnly: typeof stored.titleOnly === 'boolean' ? stored.titleOnly : DEFAULT_SETTINGS.titleOnly,
    jumpToOpenTab: typeof stored.jumpToOpenTab === 'boolean' ? stored.jumpToOpenTab : DEFAULT_SETTINGS.jumpToOpenTab,
    limit,
  };
}

/**
 * Id of the workspace the palette should open on.
 *
 * @returns The configured default if it is among `workspaces`; otherwise the
 *   first workspace; null if there are none.
 */
export function resolveDefaultWorkspaceId(workspaces: readonly Workspace[], settings: Settings): string | null {
  const configured = workspaces.find((workspace) => workspace.id === settings.defaultWorkspaceId);
  return configured?.id ?? workspaces[0]?.id ?? null;
}
