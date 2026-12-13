// Tests for core/settings.ts: normalising stored settings and choosing the
// default workspace.

import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, MAX_LIMIT, MIN_LIMIT, normalizeSettings, resolveDefaultWorkspaceId } from '../src/core/settings';
import type { Workspace } from '../src/core/types';

/** A workspace with the given id and otherwise fixed fields. */
function workspace(id: string): Workspace {
  return { id, name: id.toUpperCase(), userId: 'u1', icon: { kind: 'none' } };
}

describe('normalizeSettings', () => {
  /** Empty or unusable storage gives the defaults. */
  it('falls back to defaults', () => {
    expect(normalizeSettings(undefined)).toEqual(DEFAULT_SETTINGS);
    expect(normalizeSettings('junk')).toEqual(DEFAULT_SETTINGS);
    expect(normalizeSettings({ titleOnly: 'yes', limit: 'many', defaultWorkspaceId: '' })).toEqual(DEFAULT_SETTINGS);
  });

  /** Valid stored values are kept. */
  it('keeps valid values', () => {
    const stored = { defaultWorkspaceId: 'w2', titleOnly: false, jumpToOpenTab: false, limit: 30 };
    expect(normalizeSettings(stored)).toEqual(stored);
  });

  /** The limit is rounded and clamped to its bounds. */
  it('clamps the limit', () => {
    expect(normalizeSettings({ limit: 1 }).limit).toBe(MIN_LIMIT);
    expect(normalizeSettings({ limit: 1000 }).limit).toBe(MAX_LIMIT);
    expect(normalizeSettings({ limit: 12.6 }).limit).toBe(13);
    expect(normalizeSettings({ limit: Number.NaN }).limit).toBe(DEFAULT_SETTINGS.limit);
  });
});

describe('resolveDefaultWorkspaceId', () => {
  const workspaces = [workspace('w1'), workspace('w2')];

  /** A configured workspace that exists is used. */
  it('uses the configured workspace', () => {
    expect(resolveDefaultWorkspaceId(workspaces, { ...DEFAULT_SETTINGS, defaultWorkspaceId: 'w2' })).toBe('w2');
  });

  /** No configuration, or a workspace that has gone, falls back to the first. */
  it('falls back to the first workspace', () => {
    expect(resolveDefaultWorkspaceId(workspaces, DEFAULT_SETTINGS)).toBe('w1');
    expect(resolveDefaultWorkspaceId(workspaces, { ...DEFAULT_SETTINGS, defaultWorkspaceId: 'gone' })).toBe('w1');
  });

  /** With no workspaces there is nothing to choose. */
  it('returns null without workspaces', () => {
    expect(resolveDefaultWorkspaceId([], DEFAULT_SETTINGS)).toBeNull();
  });
});
