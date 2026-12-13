// Tabs adapter: lists the open Notion tabs and carries out an OpenPlan
// (switch to a tab, navigate the current tab, or open a new one). The decision
// itself is made by core/pages.ts.

import { NOTION_ORIGIN } from '../core/notionApi';
import type { OpenPlan } from '../core/pages';
import type { TabInfo } from '../core/types';

/**
 * List the open tabs showing Notion, across all windows.
 *
 * Chrome reveals a tab's URL only for hosts the extension has permission for,
 * which is why this can see Notion tabs without the broad "tabs" permission.
 */
export async function listNotionTabs(): Promise<TabInfo[]> {
  const tabs = await chrome.tabs.query({ url: `${NOTION_ORIGIN}/*` });
  return tabs.flatMap((tab) =>
    tab.id !== undefined && tab.url !== undefined ? [{ id: tab.id, windowId: tab.windowId, url: tab.url }] : [],
  );
}

/**
 * Carry out a plan for showing a page.
 *
 * `navigate` acts on the active tab of the window the popup was opened from.
 */
export async function executeOpenPlan(plan: OpenPlan): Promise<void> {
  switch (plan.kind) {
    case 'activate':
      await chrome.tabs.update(plan.tabId, { active: true });
      await chrome.windows.update(plan.windowId, { focused: true });
      return;
    case 'navigate': {
      const [current] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (current?.id === undefined) {
        await chrome.tabs.create({ url: plan.url });
      } else {
        await chrome.tabs.update(current.id, { url: plan.url });
      }
      return;
    }
    case 'create':
      await chrome.tabs.create({ url: plan.url });
      return;
  }
}
