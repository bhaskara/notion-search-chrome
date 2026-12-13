# src/options

The options page (opened from the extension's entry in `chrome://extensions`).

| File | Contents |
| --- | --- |
| `index.html` | Markup: default workspace, title-only matching, jump-to-open-tab, results per search, shortcut. |
| `options.css` | Styling (dark only). |
| `main.ts` | Loads the stored settings, saves each change immediately, refreshes the workspace list from Notion, and opens Chrome's shortcut page. |
