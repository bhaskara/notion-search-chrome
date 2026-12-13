# tests/fixtures

Sample responses from Notion's internal API, used by the parsing tests.

| File | Endpoint |
| --- | --- |
| `getSpaces.json` | `POST /api/v3/getSpaces`: one user with three workspaces. |
| `search.json` | `POST /api/v3/search`: five results. |

The layout (keys, nesting, record wrappers, highlight markup) follows real
responses observed on 2026-12-13, but every id, name and title is **made up**;
no real workspace content is stored here. `search.json` covers a database
page, a database row, a sub-page whose parent is in the record map, a result
with no block record, and a result with nothing but an id. `getSpaces.json`
includes a sidebar pointer to a workspace that is no longer listed, as real
responses do.
