// The error table in docs/API-CONTRACTS.md and the ERROR_STATUS map in api/server.js must agree.
//
// A documented code that the server does not recognise reaches the client as a generic 400
// "error", and no client can switch on that. This test is the guard: add a code to one side and
// the other side has to follow. Run: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const server = readFileSync(join(root, 'api', 'server.js'), 'utf8');
const contract = readFileSync(join(root, 'docs', 'API-CONTRACTS.md'), 'utf8');

function implemented() {
  const start = server.indexOf('const ERROR_STATUS = {');
  assert.ok(start > -1, 'ERROR_STATUS map not found in api/server.js');
  const end = server.indexOf('};', start);
  const body = server.slice(start, end);
  const map = new Map();
  for (const line of body.split('\n')) {
    if (line.trim().startsWith('//')) continue;
    for (const m of line.matchAll(/([a-z_]+):\s*(\d{3})/g)) map.set(m[1], Number(m[2]));
  }
  return map;
}

function documented() {
  // section 11 holds the complete list: "| HTTP | error code | when |"
  const start = contract.indexOf('## 11. Errors the API actually returns');
  assert.ok(start > -1, 'section 11 not found in docs/API-CONTRACTS.md');
  const section = contract.slice(start, contract.indexOf('\n## ', start + 5));
  const map = new Map();
  for (const line of section.split('\n')) {
    if (!line.startsWith('|')) continue;
    const cells = line.split('|').map((c) => c.trim());
    const status = Number(cells[1]);
    if (!status) continue;
    for (const m of cells[2].matchAll(/`([a-z_]+)`/g)) map.set(m[1], status);
  }
  return map;
}

test('every code documented in the contract is implemented with the same status', () => {
  const impl = implemented();
  const doc = documented();
  assert.ok(doc.size > 10, 'expected the contract to document its error codes');
  const missing = [];
  const wrongStatus = [];
  for (const [code, status] of doc) {
    if (!impl.has(code)) missing.push(code);
    else if (impl.get(code) !== status) wrongStatus.push(`${code}: contract ${status}, server ${impl.get(code)}`);
  }
  assert.deepEqual(missing, [], 'documented but not implemented (would reach the client as "error")');
  assert.deepEqual(wrongStatus, [], 'implemented with a different status than the contract');
});

test('every code the server implements is documented', () => {
  const doc = documented();
  const undocumented = [...implemented().keys()].filter((code) => !doc.has(code));
  assert.deepEqual(undocumented, [], 'implemented but missing from the contract');
});

test('pro_required is a real code, not a generic error', () => {
  // the finding that started this test: a free academy creating a court got {"error":"error"}
  assert.equal(implemented().get('pro_required'), 400);
});

test('every fail() call uses the status the map gives that code', () => {
  const map = implemented();
  const files = ['api/server.js', 'api/routes.js', 'api/billing/checkout.js', 'api/billing/webhook.js'];
  const wrong = [];
  for (const rel of files) {
    let src = '';
    try { src = readFileSync(join(root, rel), 'utf8'); } catch { continue; }
    for (const m of src.matchAll(/fail\(res,\s*(\d{3}),\s*'([a-z_]+)'/g)) {
      const [, status, code] = m;
      if (!map.has(code)) wrong.push(`${rel}: ${code} not in ERROR_STATUS`);
      else if (map.get(code) !== Number(status)) wrong.push(`${rel}: ${code} sent as ${status}, map says ${map.get(code)}`);
    }
  }
  assert.deepEqual(wrong, []);
});
