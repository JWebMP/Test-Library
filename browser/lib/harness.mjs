/*
 * Copyright (C) 2026 JWebMP contributors
 * Licensed under the Apache License, Version 2.0.
 *
 * Headless-browser harness for JWebMP plugin verification.
 *
 * A plugin's Java tests render a page through the real public API and write it with
 * com.jwebmp.testing.BrowserFixture (target/browser-fixtures/<name>.html + <name>.json, the npm dependencies declared by the
 * plugin's @TsDependency annotations). A spec then serves that exact page, resolves /node_modules/** from the
 * dependencies the plugin declares (installed from the npm registry, cached), and drives it in a real Chrome.
 *
 * Nothing here fabricates a pass: a fixture that is missing, an npm package that cannot be installed or a browser that
 * cannot start all throw.
 */
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const here = path.dirname(fileURLToPath(import.meta.url));
const cacheRoot = path.resolve(here, '..', '.cache');
const JW_SCRIPT_LOCATION = '/jwscr';
/** The Vert.x connector's framework script; the connector serves it with the host substituted. */
const SITELOADER = path.resolve(here, '..', '..', '..', 'vertx', 'src', 'main', 'java', 'com', 'jwebmp', 'vertx', 'siteloader.js');

const MIME = {
  '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.html': 'text/html', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff': 'font/woff',
  '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.eot': 'application/vnd.ms-fontobject', '.map': 'application/json',
  '.gif': 'image/gif', '.jpg': 'image/jpeg', '.otf': 'font/otf'
};

/** Reads target/browser-fixtures/<name>.html and its dependency sidecar from a plugin directory. */
export function readFixture(pluginDir, name) {
  const base = path.join(pluginDir, 'target', 'browser-fixtures', name);
  if (!fs.existsSync(base + '.html')) {
    throw new Error(`fixture ${name}.html not found in ${pluginDir}/target/browser-fixtures - run the plugin's Java tests first`);
  }
  const html = fs.readFileSync(base + '.html', 'utf8');
  const deps = fs.existsSync(base + '.json') ? JSON.parse(fs.readFileSync(base + '.json', 'utf8')) : {};
  if (!html.trim()) throw new Error(`fixture ${name}.html is empty`);
  return { html, deps };
}

/** Installs the exact declared npm dependencies into a content-addressed cache and returns its node_modules directory. */
export function installDependencies(deps) {
  const key = crypto.createHash('sha1').update(JSON.stringify(Object.entries(deps).sort())).digest('hex').slice(0, 16);
  const dir = path.join(cacheRoot, key);
  const nm = path.join(dir, 'node_modules');
  if (fs.existsSync(path.join(dir, '.installed'))) return nm;
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'fixture', version: '1.0.0', private: true, dependencies: deps }, null, 2));
  if (Object.keys(deps).length) {
    const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    const r = spawnSync(npm, ['install', '--no-audit', '--no-fund', '--ignore-scripts', '--legacy-peer-deps'], { cwd: dir, encoding: 'utf8', shell: process.platform === 'win32' });
    if (r.status !== 0) throw new Error(`npm install failed for ${JSON.stringify(deps)}\n${r.stdout}\n${r.stderr}`);
  }
  fs.mkdirSync(nm, { recursive: true });
  fs.writeFileSync(path.join(dir, '.installed'), new Date().toISOString());
  return nm;
}

/**
 * Serves html at / and the installed packages at /node_modules/**. extraRoutes maps an exact path to
 * (req,res)=>boolean|void; returning true marks it handled. Records every request path and status.
 */
export async function startSite({ html, deps = {}, extraRoutes = {}, nodeModules } = {}) {
  const nm = nodeModules ?? installDependencies(deps);
  const requests = [];
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const record = (status) => requests.push({ path: url.pathname, status });
    const custom = extraRoutes[url.pathname];
    if (custom && custom(req, res, url) === true) { record(res.statusCode); return; }
    if (url.pathname === '/' || url.pathname === '/index.html') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(html); record(200); return;
    }
    if (url.pathname.startsWith('/node_modules/')) {
      const rel = decodeURIComponent(url.pathname.slice('/node_modules/'.length));
      const file = path.resolve(nm, rel);
      if (file.startsWith(path.resolve(nm)) && fs.existsSync(file) && fs.statSync(file).isFile()) {
        res.writeHead(200, { 'content-type': MIME[path.extname(file)] ?? 'application/octet-stream' });
        fs.createReadStream(file).pipe(res); record(200); return;
      }
    }
    res.writeHead(404, { 'content-type': 'text/plain' }); res.end('not found'); record(404);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  return { url: `http://127.0.0.1:${port}/`, origin: `http://127.0.0.1:${port}`, requests, nodeModules: nm, close: () => new Promise((r) => server.close(r)) };
}

let sharedBrowser;
/** Launches the system Chrome (or Edge) once per process. */
export async function browser() {
  if (sharedBrowser) return sharedBrowser;
  const errors = [];
  for (const channel of ['chrome', 'msedge']) {
    try { sharedBrowser = await chromium.launch({ channel, headless: true }); return sharedBrowser; } catch (e) { errors.push(`${channel}: ${e.message}`); }
  }
  throw new Error('no usable Chrome/Edge for headless verification:\n' + errors.join('\n'));
}
export async function closeBrowser() { if (sharedBrowser) { await sharedBrowser.close(); sharedBrowser = undefined; } }

/**
 * Opens the fixture in a fresh browser context and returns { page, context, site, consoleErrors, pageErrors,
 * failedRequests, close }. Console errors, uncaught exceptions and failed requests are collected so a spec can assert
 * a clean load instead of silently ignoring them.
 */
export async function openFixture(pluginDir, name, { extraRoutes, contextOptions, waitUntil = 'load', baseOverride, jwScript = true } = {}) {
  let { html, deps } = baseOverride ?? readFixture(pluginDir, name);
  const routes = { ...extraRoutes };
  if (jwScript && !html.includes(JW_SCRIPT_LOCATION)) {
    // the page framework script every non-Angular JWebMP page loads from the Vert.x connector (defines the jw global; it needs jQuery, so it follows the asset scripts)
    html = html.replace(/<\/head>/i, (m) => `<script src="${JW_SCRIPT_LOCATION}"></script>` + m);
  }
  routes[JW_SCRIPT_LOCATION] ??= (req, res, url) => {
    const host = url.hostname;
    const body = fs.readFileSync(SITELOADER, 'utf8').replace(/SITEADDRESSINSERT/g, host).replace(/ROOTADDRESSINSERT/g, host).replace(/PAGECLASS/g, '');
    res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8' }); res.end(body); return true;
  };
  const site = await startSite({ html, deps, extraRoutes: routes });
  const b = await browser();
  const context = await b.newContext(contextOptions);
  const page = await context.newPage();
  const consoleErrors = [], pageErrors = [], failedRequests = [], consoleMessages = [];
  page.on('console', (m) => { consoleMessages.push(`${m.type()}: ${m.text()}`); if (m.type() === 'error') consoleErrors.push(m.text()); });
  page.on('pageerror', (e) => pageErrors.push(e.message));
  page.on('requestfailed', (r) => failedRequests.push(`${r.url()} ${r.failure()?.errorText}`));
  page.on('response', (r) => { if (r.status() >= 400) failedRequests.push(`${r.url()} HTTP ${r.status()}`); });
  await page.goto(site.url, { waitUntil });
  return { page, context, site, consoleErrors, pageErrors, failedRequests, consoleMessages, close: async () => { await context.close(); await site.close(); } };
}

/** Throws unless the page loaded with no console errors, uncaught exceptions or failed requests. */
export function assertCleanLoad(f, { allowFailed = [] } = {}) {
  const failed = f.failedRequests.filter((x) => !allowFailed.some((a) => x.includes(a)));
  const problems = [...f.pageErrors.map((e) => 'pageerror: ' + e), ...f.consoleErrors.map((e) => 'console.error: ' + e), ...failed.map((e) => 'request: ' + e)];
  if (problems.length) throw new Error('page did not load cleanly:\n' + problems.join('\n'));
}
