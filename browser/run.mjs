#!/usr/bin/env node
/*
 * Runs a plugin's browser specs: node testlib/browser/run.mjs <pluginDir> [more plugin dirs]
 * Specs live in <pluginDir>/src/test/browser/*.spec.mjs, use node:test, and import the harness via
 * `await import(process.env.JWEBMP_BROWSER_HARNESS)`. PLUGIN_DIR is exported to them.
 * Exit code is the node:test exit code; the TAP/spec output carries the executed counts.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const dirs = process.argv.slice(2);
if (!dirs.length) { console.error('usage: run.mjs <pluginDir>...'); process.exit(2); }
let status = 0;
for (const d of dirs) {
  const dir = path.resolve(d);
  const specDir = path.join(dir, 'src', 'test', 'browser');
  const specs = fs.existsSync(specDir) ? fs.readdirSync(specDir).filter((f) => f.endsWith('.spec.mjs')).map((f) => path.join(specDir, f)) : [];
  if (!specs.length) { console.error(`no browser specs in ${specDir}`); status = status || 1; continue; }
  const r = spawnSync(process.execPath, ['--test', '--test-reporter=spec', ...specs], {
    stdio: 'inherit', cwd: dir,
    env: { ...process.env, PLUGIN_DIR: dir, JWEBMP_BROWSER_HARNESS: pathToFileURL(path.join(here, 'lib', 'harness.mjs')).href }
  });
  if (r.status !== 0) status = r.status ?? 1;
}
process.exit(status);
