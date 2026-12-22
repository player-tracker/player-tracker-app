// The offline queue: what happens to a coach's attendance sheet and a payment when there is no
// signal. These tests run the real queue code against a small in-memory stand-in for IndexedDB,
// so the rules are proven without a browser.

import assert from 'node:assert/strict';
import test from 'node:test';

import { classify, orderOps, nextBatch, newOpId, flushOps, putOp, listOps, pendingCount, sendOrQueue } from '../web/app/offline.js';

/** Just enough IndexedDB for this file: one store, synchronous operations, async completion. */
function installFakeIndexedDb() {
  const stores = new Map();
  const fake = {
    open() {
      const request = { result: null, error: null, onsuccess: null, onerror: null, onupgradeneeded: null };
      setTimeout(() => {
        const db = {
          objectStoreNames: { contains: (name) => stores.has(name) },
          createObjectStore: (name) => {
            stores.set(name, new Map());
            return {};
          },
          close() {},
          transaction(name) {
            const map = stores.get(name) || new Map();
            const tx = { error: null, onerror: null, onabort: null, _complete: null };
            Object.defineProperty(tx, 'oncomplete', {
              get: () => tx._complete,
              set: (fn) => {
                tx._complete = fn;
                setTimeout(() => fn && fn(), 0);
              },
            });
            tx.objectStore = () => ({
              put: (value) => (map.set(value.id, value), { result: value.id }),
              get: (id) => ({ result: map.get(id) }),
              getAll: () => ({ result: [...map.values()] }),
              delete: (id) => (map.delete(id), { result: undefined }),
              count: () => ({ result: map.size }),
            });
            return tx;
          },
        };
        request.result = db;
        if (!stores.has('ops')) {
          if (request.onupgradeneeded) request.onupgradeneeded();
        }
        if (request.onsuccess) request.onsuccess();
      }, 0);
      return request;
    },
  };
  globalThis.indexedDB = fake;
  return {
    clear() {
      for (const map of stores.values()) map.clear();
    },
    restore() {
      delete globalThis.indexedDB;
    },
  };
}

const fail = (status, code) => Object.assign(new Error(code || 'failed'), { status, code });

test('classify tells a recorded write from a refused one and a lost connection', () => {
  assert.equal(classify(0, 'network_error'), 'retry');
  assert.equal(classify(undefined, undefined), 'retry');
  assert.equal(classify(503, 'offline'), 'retry');
  assert.equal(classify(500, 'error'), 'retry');
  assert.equal(classify(409, 'conflict'), 'done'); // the row is already there
  assert.equal(classify(200, undefined), 'done');
  assert.equal(classify(400, 'invalid_request'), 'reject');
  assert.equal(classify(403, 'forbidden'), 'reject');
});

test('operations flush oldest first, and one batch is bounded', () => {
  const ops = [
    { id: 'b', created_at: 20 },
    { id: 'a', created_at: 10 },
    { id: 'c', created_at: 30 },
  ];
  assert.deepEqual(orderOps(ops).map((o) => o.id), ['a', 'b', 'c']);
  assert.deepEqual(nextBatch(ops, 2).map((o) => o.id), ['a', 'b']);
  assert.deepEqual(orderOps([]), []);
});

test('every operation id is its own', () => {
  const ids = new Set(Array.from({ length: 50 }, () => newOpId()));
  assert.equal(ids.size, 50);
});

test('a write with no connection is kept on the device and sent once the connection returns', async () => {
  const fake = installFakeIndexedDb();
  try {
    fake.clear();
    const queued = await sendOrQueue({
      kind: 'attendance',
      payload: { session_id: 's1', records: [{ player_id: 'p1', status: 'present' }] },
      send: async () => {
        throw fail(0, 'network_error');
      },
    });
    assert.equal(queued.queued, true);
    assert.equal(await pendingCount(), 1);

    const sent = [];
    const result = await flushOps(async (op) => {
      sent.push(op);
    });
    assert.equal(result.sent, 1);
    assert.equal(result.rejected.length, 0);
    assert.equal(result.remaining, 0);
    assert.equal(sent[0].payload.session_id, 's1');
    assert.deepEqual(await listOps(), []);
  } finally {
    fake.restore();
  }
});

test('a refusal is dropped and reported, so one bad record cannot block the queue', async () => {
  const fake = installFakeIndexedDb();
  try {
    fake.clear();
    await putOp({ id: 'bad', kind: 'payment', payload: { id: 'bad' } });
    await putOp({ id: 'good', kind: 'attendance', payload: { session_id: 's1', records: [] } });
    const result = await flushOps(async (op) => {
      if (op.id === 'bad') throw fail(400, 'invalid_request');
    });
    assert.equal(result.sent, 1);
    assert.equal(result.rejected.length, 1);
    assert.equal(result.rejected[0].op.id, 'bad');
    assert.equal(result.remaining, 0);
  } finally {
    fake.restore();
  }
});

test('a server error keeps the write for the next attempt instead of losing it', async () => {
  const fake = installFakeIndexedDb();
  try {
    fake.clear();
    await putOp({ id: 'later', kind: 'payment', payload: { id: 'later' } });
    const result = await flushOps(async () => {
      throw fail(503, 'offline');
    });
    assert.equal(result.sent, 0);
    assert.equal(result.remaining, 1);
  } finally {
    fake.restore();
  }
});

test('a recorded write is never queued again: 409 means it is already there', async () => {
  const fake = installFakeIndexedDb();
  try {
    fake.clear();
    const answer = await sendOrQueue({
      kind: 'payment',
      payload: { id: 'p' },
      send: async () => {
        throw fail(409, 'conflict');
      },
    });
    assert.equal(answer.queued, false);
    assert.equal(await pendingCount(), 0);
  } finally {
    fake.restore();
  }
});
