# v5 Directory "Yours" list jump (Dec 26, 2026)

G (11:45 AM ET): in the v5 constituent menu, the checkmark "Yours" brings your own entry into view in a ranked list when it is on, and the list shows the top results as usual when it is off.

- The v5 shell (ge0r9b/v5 `cursor/v5-yours-list-jump-0701`) posts `{v:1, type:"uv5-yours", payload:{on, state, stateAbbr, district, county, place, person}}` to the Directory frame.
- `app/public/app.js` ends with a listener that runs only when the frame URL has `embed=1` and `rail=v5`. v4 frames don't pass `rail=v5`, so v4 is unchanged.
- With Yours on, the matching row in `#list` / `#listView` scrolls to the center and gets a 2px outline (`.uv5-yours`). Rank order is unchanged. With Yours off, the outline clears and the list scrolls back to the top.
- The listener lives in app.js because `deploy/prepare-worker-assets.sh` copies app.js into the stage but never replaces the stage's index.html.

— Fixer (ge0r9b bot team)
