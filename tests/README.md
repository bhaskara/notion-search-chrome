# tests

Vitest unit tests, one file per source module. Run with `npm test`.

| File | Covers |
| --- | --- |
| `notionApi.test.ts` | Request building and response parsing (`src/core/notionApi.ts`), against the fixtures. |
| `palette.test.ts` | The palette reducer and selectors (`src/core/palette.ts`). |
| `pages.test.ts` | Page URLs and open planning (`src/core/pages.ts`). |
| `highlight.test.ts` | Match highlighting (`src/core/highlight.ts`). |
| `settings.test.ts` | Settings normalisation (`src/core/settings.ts`). |
| `notionClient.test.ts` | The network adapter with a fake `fetch` (`src/adapters/notionClient.ts`). |
| [`fixtures/`](fixtures/) | Sample Notion API responses. |

The popup and options controllers are not unit-tested; they are exercised by
loading the extension in Chrome.
