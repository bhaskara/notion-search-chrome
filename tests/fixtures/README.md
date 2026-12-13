# tests/fixtures

Sample responses from Notion's internal API, used by the parsing tests.

| File | Endpoint |
| --- | --- |
| `getSpaces.json` | `POST /api/v3/getSpaces`: one user with three workspaces. |
| `search.json` | `POST /api/v3/search`: four results covering a plain page, a database page, a result with no block record, and a result with nothing but an id. |

These are **hand-written with made-up ids and names**, from public knowledge of
the API's layout; they are not captures of real traffic. Both fixtures include
records in each of the two record-map layouts Notion has served
(`{ value: record }` and `{ value: { value: record } }`). When real responses
are captured, replace these with sanitised versions of them.
