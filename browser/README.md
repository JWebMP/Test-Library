# Headless-browser verification for JWebMP plugins

A plugin's Java test renders a page through the real public API and writes it with `com.jwebmp.testing.BrowserFixture`
(`target/browser-fixtures/<name>.html` plus `<name>.json`, the npm packages the plugin's `@TsDependency` annotations declare).
A spec in `<plugin>/src/test/browser/*.spec.mjs` then serves that exact page, installs exactly those packages from the npm
registry (cached under `testlib/browser/.cache`), serves the Vert.x connector's framework script at `/jwscr`, and drives the page in
the installed Chrome (or Edge) through `playwright-core`. No browser download is needed.

```powershell
cd JWebMP/testlib/browser; npm install          # once
cd ../../plugins/jqplot; mvn test               # writes target/browser-fixtures
node ../../testlib/browser/run.mjs .            # runs src/test/browser/*.spec.mjs with node:test
```

Specs get `PLUGIN_DIR` and `JWEBMP_BROWSER_HARNESS` in the environment and import the harness with
`await import(process.env.JWEBMP_BROWSER_HARNESS)`; see the jqPlot specs for an example including a regression guard that withholds a script
and a negative case. A missing fixture, an unavailable package or no browser throws; nothing passes by default.
