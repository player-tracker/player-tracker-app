// Offline writes: the two things a coach records on a court with no signal.
//
// The product rules this file exists for (dev kit, module 10):
//   * the coach keeps working offline; the write is kept on the device and sent when the
//     connection comes back,
//   * a retry must never record the same attendance twice, and never take the same payment twice,
//   * a refusal is never silent: an operation the server rejects is dropped from the queue and
//     reported, because a lost attendance sheet is worse than a visible error.
//
// Idempotency is carried by the operation id, created once on the device:
//   attendance - the API upserts on (session_id, player_id), so replaying is harmless;
//   payment    - the client id becomes the row id, so a second insert conflicts and is read as
//                "already recorded" instead of taking the money twice.

const DB_NAME = 'pt-offline';
const STORE = 'ops';
const VERSION = 1;

/** A new operation id. Random, created on the device, kept with the operation. */
export function newOpId() {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  // Very old browsers: still unique enough for one device's queue.
  return 'op-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

/**
 * What to do with an answer.
 * 'done'   - the write is recorded (or was already), drop it from the queue
 * 'reject' - the server refused it, drop it and tell the coach
 * 'retry'  - no usable answer, keep it for the next flush
 */
export function classify(status, code) {
  if (code === 'network_error') return 'retry';
  if (!status) return 'retry';
  if (status === 409) return 'done'; // the row is already there: that is success, not failure
  if (status >= 500) return 'retry';
  if (status >= 400) return 'reject';
  return 'done';
}

/** Oldest first. Two coaches on one device still get one order. */
export function orderOps(ops) {
  return [...(ops || [])].sort((a, b) => (a.created_at || 0) - (b.created_at || 0));
}

/** The operations a single flush attempts, oldest first. */
export function nextBatch(ops, limit = 25) {
  return orderOps(ops).slice(0, limit);
}

/** True when this browser can keep a queue at all. */
export function hasQueue() {
  return typeof indexedDB !== 'undefined' && indexedDB !== null;
}

function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function withStore(mode, fn) {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const store = tx.objectStore(STORE);
      const answer = fn(store);
      // A request's result is filled in before the transaction completes, so reading it here is
      // safe; anything that is not a request is passed through as it is.
      tx.oncomplete = () => resolve(answer && typeof answer === 'object' && 'result' in answer ? answer.result : answer);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function putOp(op) {
  const record = { created_at: Date.now(), attempts: 0, ...op };
  await withStore('readwrite', (store) => store.put(record));
  return record;
}

export async function listOps() {
  if (!hasQueue()) return [];
  return (await withStore('readonly', (store) => store.getAll())) || [];
}

export async function deleteOp(id) {
  await withStore('readwrite', (store) => store.delete(id));
}

export async function pendingCount() {
  if (!hasQueue()) return 0;
  return (await withStore('readonly', (store) => store.count())) || 0;
}

/** True when a failure is a connection failure rather than an answer from the server. */
export function isOffline(error) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  if (!error) return false;
  const code = error.code || '';
  return code === 'network_error' || error.name === 'TypeError';
}

/**
 * Send now, or keep it on the device.
 *
 * @param {object} options
 * @param {(op:object)=>Promise<any>} options.send  performs the write for one operation
 * @param {string} options.kind                     'attendance' | 'payment'
 * @param {object} options.payload                  what the API needs
 * @returns {Promise<{queued:boolean, id:string, data?:any, error?:any}>}
 */
export async function sendOrQueue({ send, kind, payload, id }) {
  const op = { id: id || newOpId(), kind, payload };
  if (typeof navigator !== 'undefined' && navigator.onLine === false && hasQueue()) {
    await putOp(op);
    return { queued: true, id: op.id };
  }
  try {
    const data = await send(op);
    return { queued: false, id: op.id, data };
  } catch (error) {
    const verdict = classify(error && error.status, error && error.code);
    if (verdict === 'retry' && hasQueue()) {
      await putOp(op);
      return { queued: true, id: op.id };
    }
    if (verdict === 'done') return { queued: false, id: op.id, data: null };
    return { queued: false, id: op.id, error };
  }
}

/**
 * Send everything waiting, oldest first.
 * Stops at the first connection failure (the rest would fail the same way) but keeps going past a
 * refusal, so one bad operation cannot block the queue.
 *
 * @returns {Promise<{sent:number, rejected:Array<{op:object, error:any}>, remaining:number}>}
 */
export async function flushOps(send, { limit = 25 } = {}) {
  const batch = nextBatch(await listOps(), limit);
  const rejected = [];
  let sent = 0;
  for (const op of batch) {
    try {
      await send(op);
      await deleteOp(op.id);
      sent += 1;
    } catch (error) {
      const verdict = classify(error && error.status, error && error.code);
      if (verdict === 'retry') return { sent, rejected, remaining: await pendingCount() };
      await deleteOp(op.id);
      if (verdict === 'reject') rejected.push({ op, error });
    }
  }
  return { sent, rejected, remaining: await pendingCount() };
}
