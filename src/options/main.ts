// Options page entry point: shows the stored settings, saves every change as
// it is made, and links to Chrome's own page for rebinding the shortcut.

import { NotionAuthError, NotionClient } from '../adapters/notionClient';
import { loadSettings, loadWorkspaceCache, saveSettings, saveWorkspaceCache } from '../adapters/storage';
import { MAX_LIMIT, MIN_LIMIT, normalizeSettings } from '../core/settings';
import type { Settings, Workspace } from '../core/types';

/** Value of the "no explicit default" entry in the workspace menu. */
const AUTOMATIC = '';

/** Look up an element that the options HTML is known to contain. */
function element<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (found === null) throw new Error(`Options HTML is missing #${id}`);
  return found as T;
}

const workspaceSelect = element<HTMLSelectElement>('default-workspace');
const workspaceStatus = element<HTMLElement>('workspace-status');
const titleOnlyBox = element<HTMLInputElement>('title-only');
const jumpBox = element<HTMLInputElement>('jump-to-open-tab');
const limitInput = element<HTMLInputElement>('limit');
const shortcutLabel = element<HTMLElement>('shortcut');
const changeShortcutButton = element<HTMLButtonElement>('change-shortcut');

/** Fill the workspace menu, keeping `selectedId` chosen even if it is not listed. */
function showWorkspaces(workspaces: readonly Workspace[], selectedId: string | null): void {
  const automatic = new Option('First workspace Notion lists', AUTOMATIC);
  const options = workspaces.map((workspace) => new Option(workspace.name, workspace.id));
  if (selectedId !== null && !workspaces.some((workspace) => workspace.id === selectedId)) {
    options.push(new Option('(workspace not currently available)', selectedId));
  }
  workspaceSelect.replaceChildren(automatic, ...options);
  workspaceSelect.value = selectedId ?? AUTOMATIC;
}

/** Show a note under the workspace menu, or hide it when `text` is empty. */
function showWorkspaceStatus(text: string): void {
  workspaceStatus.hidden = text.length === 0;
  workspaceStatus.textContent = text;
}

/** The settings as currently entered in the form, validated. */
function readForm(): Settings {
  return normalizeSettings({
    defaultWorkspaceId: workspaceSelect.value,
    titleOnly: titleOnlyBox.checked,
    jumpToOpenTab: jumpBox.checked,
    limit: limitInput.valueAsNumber,
  });
}

/** Persist the form and show the values as normalised. */
async function save(): Promise<void> {
  const settings = readForm();
  limitInput.value = String(settings.limit);
  await saveSettings(settings);
}

/** Show the shortcut currently bound to opening the popup. */
async function showShortcut(): Promise<void> {
  const commands = await chrome.commands.getAll();
  const shortcut = commands.find((command) => command.name === '_execute_action')?.shortcut ?? '';
  shortcutLabel.textContent = shortcut.length > 0 ? shortcut : 'not set';
}

/** Populate the form, then refresh the workspace list from Notion. */
async function init(): Promise<void> {
  const settings = await loadSettings();
  titleOnlyBox.checked = settings.titleOnly;
  jumpBox.checked = settings.jumpToOpenTab;
  limitInput.min = String(MIN_LIMIT);
  limitInput.max = String(MAX_LIMIT);
  limitInput.value = String(settings.limit);
  const cache = await loadWorkspaceCache();
  showWorkspaces(cache?.workspaces ?? [], settings.defaultWorkspaceId);
  await showShortcut();

  const client = new NotionClient((url, init) => fetch(url, init));
  let workspaces: Workspace[];
  try {
    workspaces = await client.getSpaces();
  } catch (error) {
    showWorkspaceStatus(
      error instanceof NotionAuthError
        ? 'Sign in to Notion in this browser to list your workspaces.'
        : `Could not list workspaces: ${error instanceof Error ? error.message : String(error)}`,
    );
    return;
  }
  await saveWorkspaceCache(workspaces);
  showWorkspaces(workspaces, readForm().defaultWorkspaceId);
  showWorkspaceStatus('');
}

for (const control of [workspaceSelect, titleOnlyBox, jumpBox, limitInput]) {
  control.addEventListener('change', () => void save());
}

changeShortcutButton.addEventListener('click', () => {
  // chrome:// pages cannot be linked to; they can be opened through the tabs API.
  void chrome.tabs.create({ url: 'chrome://extensions/shortcuts' });
});

void init();
