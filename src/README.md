# src

Source of the extension. `npm run build` bundles it into `dist/`, which is what
Chrome loads.

| Path | Contents |
| --- | --- |
| `manifest.json` | Extension manifest (Manifest V3): permissions, popup, options page, shortcut. |
| [`core/`](core/) | Pure logic with no Chrome or network access; everything the tests cover. |
| [`adapters/`](adapters/) | The only code that touches the network, `chrome.storage` and `chrome.tabs`. |
| [`popup/`](popup/) | The search palette shown by the shortcut. |
| [`options/`](options/) | The options page. |

The split follows ports-and-adapters: `core/` decides, `adapters/` act, and the
two entry points (`popup/main.ts`, `options/main.ts`) wire them to the DOM.
There is no background service worker; the popup does everything while open.
