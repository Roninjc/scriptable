# Widget preview

Runs a widget script in Node against a mocked Scriptable API and renders it as HTML (light + dark, several data scenarios).

    node preview/preview.js                      # Countries a year, small, incl. your real data
    node preview/preview.js "widgets/X.js" --size medium --open
    node preview/preview.js a.js b.js --zoom 1.2 # several designs side by side
    node preview/preview.js a.js --param x,y     # same script with different widget parameters

`node preview/storage-test.js` checks that the widget survives an unreadable/evicted iCloud year file, failing writes, missing files and a new year (it must never show 0 for unreadable data nor overwrite a year it couldn't read).

Output: `preview/out/index.html` (git-ignored). Real data is read from Scriptable's iCloud folder when present (`--no-real` to skip).
Flag icons are served from `assets/flags/`; set `NOFLAGS=1` to preview the emoji fallback.
Approximate: fonts/text metrics and the image background (stubbed to the themed color) differ slightly from iOS.
## Service widgets

Run `node preview/preview.js widgets/*.js --no-real` from the repository root.
Open `preview/out/index.html`. For service scenarios alone, pass
`"widgets/Shopping list.js" "widgets/Servers healthz.js"`.
Fixtures cycle through success, empty shopping list with API 503, and offline.
Shopping starts with a synthetic local list. The existing widget accesses
`localList.lastChanged` on a successful first fetch even if localList is null,
so this preview does not cover a clean install.

Use `createRuntime(options).importModule('Cache')` for isolated helper tests.
See [examples](../tests/helpers.test.js). Options include a Keychain Map
(`keychain`), `pending` and `delivered` arrays, `modules` overrides, and
`request(req)` returning `{ statusCode, body }` with an already decoded body.
Requests without a handler fail offline. No device credentials, network or
notification delivery are used by these mocks. Local and cloud files share
one in-memory store. GPS can be supplied via `online`. Symbols, relative time,
fonts and backgrounds are approximations. Only execute trusted scripts.
