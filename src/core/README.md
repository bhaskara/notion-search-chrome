# src/core

Pure functions and immutable data. Nothing here touches Chrome, the DOM or the
network, so all of it is unit-tested directly.

| File | Contents |
| --- | --- |
| `types.ts` | Domain types: `Workspace`, `SearchResult`, `Settings`, `Icon`, `TabInfo`. |
| `notionApi.ts` | Notion's internal API wire format: builds the search request, parses the search and workspace-list responses. The one place to fix if Notion changes its API. |
| `palette.ts` | The palette's state and reducer: query, workspaces, results, selection, and sequence numbers that discard stale responses. |
| `pages.ts` | Page URLs, recognising which page a tab shows, and planning where to open a page. |
| `highlight.ts` | Splits a title into matched and unmatched runs for display. |
| `settings.ts` | Setting defaults, validation, and choice of the default workspace. |
