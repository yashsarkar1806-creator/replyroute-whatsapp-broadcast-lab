// jsdom smoke test: loads both pages with their ES modules and checks key UI renders.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

let JSDOM;
try { ({ JSDOM } = await import('jsdom')); } catch { /* jsdom not installed */ }
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

async function load(page, query = '') {
  const html = await readFile(path.join(root, page), 'utf8');
  const dom = new JSDOM(html, { url: 'http://localhost/' + page + query, pretendToBeVisual: true });
  const { window } = dom;
  // Expose browser globals that the modules use, then import the page's entry module.
  const saved = {};
  for (const k of ['window', 'document', 'localStorage', 'location', 'navigator', 'URLSearchParams', 'Blob', 'URL']) {
    saved[k] = Object.getOwnPropertyDescriptor(globalThis, k);
    Object.defineProperty(globalThis, k, { value: window[k] ?? globalThis[k], configurable: true, writable: true });
  }
  globalThis.structuredClone ??= (v) => JSON.parse(JSON.stringify(v));
  const entry = page === 'index.html' ? 'landing.js' : 'app.js';
  await import(pathToFileURL(path.join(root, 'src', entry)).href + '?t=' + Math.random());
  return { window, restore: () => { for (const [k, d] of Object.entries(saved)) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; } } };
}

test('landing page renders plans, toggles currency and validates waitlist', { skip: !JSDOM && 'jsdom not installed' }, async () => {
  const { window, restore } = await load('index.html', '?debug=1');
  try {
    const d = window.document;
    assert.equal(d.querySelectorAll('#plans .card').length, 3);
    assert.match(d.getElementById('plans').textContent, /₹2,999/);
    d.querySelector('[data-cur="AUD"]').click();
    assert.match(d.getElementById('plans').textContent, /A\$79/);
    d.getElementById('waitlist-form').dispatchEvent(new window.Event('submit', { cancelable: true }));
    assert.match(d.getElementById('err-email').textContent, /valid/);
    const events = window.dataLayer.map((e) => e.event);
    assert.ok(events.includes('page_view') && events.includes('waitlist_error') && events.includes('currency_toggle'));
    assert.ok(d.querySelector('.debug'), 'debug panel shown with ?debug=1');
  } finally { restore(); }
});

test('demo page renders verdicts, triage table and readout', { skip: !JSDOM && 'jsdom not installed' }, async () => {
  const { window, restore } = await load('demo.html');
  try {
    const d = window.document;
    const verdictText = d.getElementById('verdict-table').textContent;
    for (const v of ['Push', 'Hold', 'Throttle', 'Pause']) assert.match(verdictText, new RegExp(v));
    assert.ok(d.querySelectorAll('#reply-table tr').length > 30);
    assert.match(d.getElementById('md-out').textContent, /ReplyRoute readout/);
    assert.ok(d.querySelector('#chart-cadence svg polyline'));
    d.querySelector('[data-cur="AUD"]').click();
    assert.match(d.getElementById('lab-kpis').textContent, /A\$/);
    d.getElementById('try-text').value = 'band karo';
    d.getElementById('try-btn').click();
    await new Promise((r) => setTimeout(r, 50));
    assert.match(d.getElementById('try-out').textContent, /Opt-out/);
  } finally { restore(); }
});
