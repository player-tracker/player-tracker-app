import assert from 'node:assert/strict';
import test from 'node:test';
import { createGamesRouter } from '../web/modules/games/server/routes.mjs';

const id = '40000000-0000-0000-0000-000000000001';
function fixture(known) {
  const calls = [];
  const router = createGamesRouter({ supa: async (path, opts) => {
    calls.push({path, ...opts});
    assert.equal(opts.token, 'synthetic-user-token');
    if (path.startsWith('/rest/v1/players?')) return { status: 200, data: [{
      id, name: 'لاعب اختبار المقاسات', birth_date: '2013-12-20', gender: known ? 'male' : null,
      height_cm: 172, weight_kg: 62,
    }] };
    if (path.startsWith('/rest/v1/rpc/player_height_status?')) return { status: 200, data: [{
      player_id: id, age_group: 'u14', min_height_cm: 183, delta_cm: -11, status: 'below',
    }] };
    return { status: 200, data: [] };
  } });
  const request = (format) => router({ method: 'GET', token: 'synthetic-user-token',
    url: new URL(`http://test.invalid/api/reports/player/${id}?format=${format}`) });
  return { calls, request };
}

test('reads the specific height status with the caller token and renders Arabic PDF', async () => {
  const {calls, request} = fixture(true);
  const json = await request('json');
  assert.equal(json.body.subject.height_cm, 172);
  assert.equal(json.body.subject.weight_kg, 62);
  assert.equal(json.body.height_standard.delta_cm, -11);
  const check = calls.find(({method}) => method === 'POST');
  assert.equal(check.path, `/rest/v1/rpc/player_height_status?player_id=eq.${id}`);
  const pdf = await request('pdf');
  assert.equal(pdf.headers['content-type'], 'application/pdf');
  assert.match(pdf.headers['content-disposition'], /filename\*=UTF-8''.*%D9/);
  assert.match(pdf.raw.subarray(0, 20).toString(), /^%PDF-/);
});

test('keeps measurements without asking the federation RPC when gender is unknown', async () => {
  const {calls, request} = fixture(false);
  const {body} = await request('json');
  assert.equal(body.subject.height_cm, 172);
  assert.equal(body.subject.weight_kg, 62);
  assert.equal(body.height_standard, undefined);
  assert.equal(calls.some(({method}) => method === 'POST'), false);
});
