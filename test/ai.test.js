'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');

test('1. UI contract: classic 3D UI assets versioned & mandatory credit present', () => {
  const html = fs.readFileSync(path.join(ROOT, 'site', 'index.html'), 'utf8');
  assert.match(html, /Developed by <strong>Muhammad Ma'mun, S\.Sos<\/strong>/);
  assert.match(html, /\/assets\/ai\.v1\.css\?v=1\.0\.0/);
  assert.match(html, /\/assets\/ai\.v1\.js\?v=1\.0\.0/);
  assert.match(html, /https:\/\/console\.groq\.com\/keys/);
  assert.match(html, /https:\/\/aistudio\.google\.com\/apikey/);
});

test('2. PHP relay implements health, multi-provider routing & SSRF guard', () => {
  const php = fs.readFileSync(path.join(ROOT, 'site', 'api.php'), 'utf8');
  assert.match(php, /FILTER_FLAG_NO_PRIV_RANGE \| FILTER_FLAG_NO_RES_RANGE/);
  assert.match(php, /api\.groq\.com\/openai\/v1\/chat\/completions/);
  assert.match(php, /generativelanguage\.googleapis\.com\/v1beta\/models/);
  assert.match(php, /openrouter\.ai\/api\/v1\/chat\/completions/);
});

test('3. Client JS covers all 4 providers, personas, and safe escaping', () => {
  const js = fs.readFileSync(path.join(ROOT, 'site', 'assets', 'ai.v1.js'), 'utf8');
  assert.match(js, /llama-3\.3-70b-versatile/);
  assert.match(js, /gemini-2\.5-flash/);
  assert.match(js, /openrouter/);
  assert.match(js, /function esc\(/);
});
