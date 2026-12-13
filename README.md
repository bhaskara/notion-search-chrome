# Quick Search for Notion

A Chrome extension that does the equivalent of Notion's Ctrl-K: press a
shortcut anywhere in Chrome, type part of a page title, pick a page from the
list that narrows as you type.

- **Login:** uses the Notion session already in the browser. The extension
  calls the same internal endpoints the Notion web app calls, with Chrome
  attaching the cookies; it never reads or stores a token.
- **Workspaces:** opens on a default workspace (set in the options) and
  switches between workspaces with `Tab`.
- **Shortcut:** `Alt+K` by default; rebind it at `chrome://extensions/shortcuts`.

| Key | Action |
| --- | --- |
| `↑` `↓` or `Ctrl+P` `Ctrl+N` | Move the selection |
| `Enter` | Open the page in the current tab, or switch to a tab already showing it |
| `Ctrl+Enter` | Open the page in a new tab |
| `Tab` / `Shift+Tab` | Search the next / previous workspace |
| `Esc` | Close |

## Status

Notion's internal API is undocumented, so it can change without notice. The
request and response formats in [`src/core/notionApi.ts`](src/core/notionApi.ts)
were checked against the live web app (`app.notion.com`) on 2026-12-13: the
search body, the "Title only" filter (`navigableBlockContentOnly`), the record
layout of the search and workspace-list responses, and page addresses
(`/p/<id>`).

Not yet verified:

- The built extension has not been run in Chrome. In particular it is untested
  whether Notion accepts these requests from an extension page (cookies and
  `Origin` header) rather than from its own pages.
- Page and workspace icons: none appeared in the responses examined.

## Install

```sh
npm install
npm run build
```

Then open `chrome://extensions`, turn on Developer mode, choose **Load
unpacked** and select the `dist/` directory. After changing the source, run the
build again and press reload on the extension card.

## Development

```sh
npm test         # unit tests (vitest)
npm run check    # type-check (tsc)
npm run watch    # rebuild the scripts on change
```

Node is needed only to build and test; the built extension has no runtime
dependencies.

## Repository layout

| Path | Contents |
| --- | --- |
| [`src/`](src/) | The extension's source: manifest, pure core, adapters, popup and options page. |
| [`tests/`](tests/) | Unit tests and response fixtures. |
| `build.mjs` | Build script: bundles the entry points and copies static files into `dist/`. |
| `dist/` | Build output (not committed); the directory Chrome loads. |
