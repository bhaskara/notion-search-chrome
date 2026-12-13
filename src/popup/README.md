# src/popup

The search palette, shown when the shortcut or toolbar button is pressed.

| File | Contents |
| --- | --- |
| `index.html` | Markup: search field, workspace chip, result list, status line, key hints. |
| `popup.css` | Styling (dark only). |
| `main.ts` | Controller: dispatches actions to the reducer in `core/palette.ts`, debounces and cancels searches, renders the state, and opens the chosen page. |

Searches are sent 120 ms after the last keystroke, and a newer query aborts
the request in flight. Pressing Enter while a search is pending waits for its
results rather than opening a row left over from an older query.
