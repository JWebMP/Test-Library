// Visits every NgRoutable route of the built JWebMP website (served statically) and reports console/page errors and empty renders.
// External icon/UI kit scripts (kit.fontawesome.com, kit.webawesome.com) answer 403 off their registered domain and are not counted.
// usage: node website-sweep.mjs <baseUrl> <websiteSrcDir> [out.json]
import { chromium } from 'playwright-core';
import fs from 'node:fs'; import path from 'node:path';
const [base, src, out] = process.argv.slice(2);
function walk(d, acc = []) { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); f.isDirectory() ? walk(p, acc) : p.endsWith('.java') && acc.push(p); } return acc; }
const routes = new Set(['']);
for (const f of walk(src)) for (const l of fs.readFileSync(f, 'utf8').split(/\r?\n/)) { const m = /^@NgRoutable\(path = "([^"]*)"/.exec(l); if (m) routes.add(m[1]); }
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const results = [];
for (const r of [...routes].sort()) {
  const ctx = await browser.newContext(); const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', e => errs.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/eventbus|websocket|favicon|net::ERR|status of 40[34]/i.test(m.text())) errs.push('console: ' + m.text().slice(0, 200)); });
  page.on('response', r => { const u = new URL(r.url()); if (r.status() >= 400 && !/^kit\./.test(u.hostname) && !/eventbus/.test(u.pathname)) errs.push(`http ${r.status()}: ${r.url().slice(0, 120)}`); });
  let text = '';
  try { await page.goto(`${base}/${r}`, { waitUntil: 'load', timeout: 20000 }); await page.waitForTimeout(1200); text = (await page.evaluate(() => document.body.innerText)).trim(); } catch (e) { errs.push('nav: ' + e.message.slice(0, 120)); }
  results.push({ route: r, chars: text.length, errs });
  await ctx.close();
}
await browser.close();
const bad = results.filter(x => x.errs.length || x.chars < 40);
console.log(`routes ${results.length}, problems ${bad.length}`);
for (const b of bad.slice(0, 40)) console.log(JSON.stringify(b));
if (out) fs.writeFileSync(out, JSON.stringify(results, null, 1));
