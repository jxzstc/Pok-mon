# Browser smoke checks

The game itself has no install or build step. Run its local server with Node.js:

```powershell
node tools/serve.cjs
```

Open `http://127.0.0.1:4173`. Supply another port with `node tools/serve.cjs 8080`.

The browser checks need Playwright. Keep this optional test dependency outside the repository:

```powershell
$qaDependencies = Join-Path $env:TEMP 'pokemon-trails-qa'
npm.cmd install --prefix $qaDependencies playwright --no-audit --no-fund
$env:NODE_PATH = Join-Path $qaDependencies 'node_modules'
node tests/smoke.cjs
```

Use `node tests/smoke.cjs --mobile-only` to rerun just the mobile and offline checks after a responsive layout change.

The runner uses installed Microsoft Edge or Google Chrome on Windows. Set `BROWSER_PATH` to select another Chromium executable, or install Playwright Chromium with `npx playwright install chromium` in your dependency environment. No external server needs to be running: the test starts an ephemeral loopback server and closes it when finished.

Coverage includes starter selection, WebGL initialization, keyboard movement, menu pause, combat, capture, switching, fainted turn handling, Pokedex search and filters, collection rewards, graphics settings, save export/import and reload, mobile landscape layout, and service worker offline reload. Battle and collection fixtures use the existing exposed game API for reproducible setup; player actions use actual keyboard, click, select, upload, and download events.

Each run prints the temporary directory containing screenshots, an exported save, and `report.json`. Set `QA_OUTPUT_DIR` to choose an evidence directory. The test fails on JavaScript exceptions, console errors, failed HTTP asset responses, or failed behavior assertions. Vendor and browser warnings remain in the report for inspection.

Headless rendering uses SwiftShader. Its speed does not represent hardware GPU frame rate; desktop, mobile, and offline contexts run sequentially to limit software rendering load.

The offline check stops its origin server, switches the browser context offline, and verifies that the service worker supplies the reloaded document and saved game. It does not use `navigator.onLine` as a cache availability signal.
