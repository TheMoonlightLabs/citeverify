import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const html = readFileSync(resolve(__dirname, '../docs/index.html'), 'utf8');
const appJs = readFileSync(resolve(__dirname, '../docs/app.js'), 'utf8');

test('Prop-10/13 UI Smoke: primary getElementById() targets in docs/app.js exist in docs/index.html', () => {
  const domIds = new Set([...html.matchAll(/\bid=["']([^"']+)["']/g)].map((m) => m[1]));
  const requiredIds = ['input-text', 'status-bar', 'results-list', 'summary-pills', 'btn-sample', 'btn-verify'];
  for (const id of requiredIds) {
    assert.ok(domIds.has(id), `Missing required DOM id="${id}" in docs/index.html`);
    assert.ok(appJs.includes(`"${id}"`) || appJs.includes(`'${id}'`), `Expected docs/app.js to reference id="${id}"`);
  }
});
