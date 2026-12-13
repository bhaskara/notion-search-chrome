# src/adapters

The code with side effects, kept thin: each adapter delegates decisions to
`core/`.

| File | Contents |
| --- | --- |
| `notionClient.ts` | `NotionClient`: POSTs to Notion's `/api/v3` endpoints with the browser's cookies; maps HTTP failures to typed errors. `fetch` is injected, so it is tested with a fake. |
| `storage.ts` | Settings in `chrome.storage.sync`; the cached workspace list in `chrome.storage.local`. |
| `tabs.ts` | Lists open Notion tabs and carries out an `OpenPlan` (switch tab, navigate, new tab). |
