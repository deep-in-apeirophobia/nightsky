// Copies the on-device log to the account's repository and back.
//
// Every local event becomes one dev.atrin.nightsky.observation record whose
// record key is the event's id, so pushing an event twice rewrites the same
// record. Records in an atproto repository are public.

import { getAccount, getAgent } from './auth.js';
import { NSID, prefs } from './config.js';
import { TID_PATTERN } from './tid.js';

const LOCAL_ONLY = ['id', 'type', 'at', 'synced', 'place'];

/** The record for an event. The place is left out unless the person chose to share it. */
export function toRecord(event, { shareLocation = false } = {}) {
  const record = { $type: NSID.observation, kind: event.type, createdAt: new Date(event.at).toISOString() };
  for (const [key, value] of Object.entries(event)) if (!LOCAL_ONLY.includes(key)) record[key] = value;
  if (shareLocation && event.place) record.place = event.place;
  return record;
}

/** The event for a record, or null if it is not one of ours. */
export function fromRecord(rkey, record) {
  const at = Date.parse(record?.createdAt);
  if (!TID_PATTERN.test(rkey) || typeof record?.kind !== 'string' || !Number.isFinite(at)) return null;
  const { $type, kind, createdAt, ...fields } = record;
  return { v: 1, tz: 0, night: createdAt.slice(0, 10), ...fields, id: rkey, type: kind, at, synced: 1 };
}

/** Sends every unsynced event. Stops at the first failure, keeping what went through. */
export async function push(agent, store, { shareLocation = false } = {}) {
  let pushed = 0;
  for (const event of await store.query({ synced: false })) {
    await agent.com.atproto.repo.putRecord({
      repo: agent.assertDid,
      collection: NSID.observation,
      rkey: event.id,
      record: toRecord(event, { shareLocation }),
    });
    await store.markSynced([event.id]);
    pushed++;
  }
  return pushed;
}

/** Fetches the records this device does not have yet, such as a log made on another device. */
export async function pull(agent, store) {
  const known = new Set((await store.all()).map((e) => e.id)),
    fresh = [];
  let cursor;
  for (let page = 0; page < 100; page++) {
    const { data } = await agent.com.atproto.repo.listRecords({
      repo: agent.assertDid,
      collection: NSID.observation,
      limit: 100,
      cursor,
    });
    for (const { uri, value } of data.records) {
      const event = fromRecord(uri.split('/').pop(), value);
      if (event && !known.has(event.id)) fresh.push(event);
    }
    cursor = data.cursor;
    if (!cursor || !data.records.length) break;
  }
  if (fresh.length) await store.put(fresh);
  return fresh;
}

/**
 * Called when "share approximate location" changes. Events that carry a place
 * and are already on the PDS are queued again, so the next push adds the place
 * to them or takes it back off.
 */
export async function replace(store) {
  const placed = await store.query({ synced: true, where: (e) => !!e.place });
  await store.markSynced(
    placed.map((e) => e.id),
    0,
  );
}

let running = null;
const report = (status) => {
  prefs.set('lastSync', status);
  globalThis.dispatchEvent?.(new CustomEvent('nightsky:sync', { detail: status }));
  return status;
};

/** Resolves once no sync is running. */
export const idle = () => running ?? Promise.resolve();

/** Whether sync would do anything: signed in and the sync toggle on. */
export const syncEnabled = () => !!getAccount() && prefs.get('sync', false) === true;

/**
 * Push, then pull unless { pull: false }. Does nothing and resolves to null
 * when logged out, offline or switched off. One run at a time.
 * Resolves to { at, pushed, pulled, error }.
 */
export function sync(store, { pull: alsoPull = true } = {}) {
  if (!syncEnabled() || globalThis.navigator?.onLine === false) return Promise.resolve(null);
  return (running ||= (async () => {
    const status = { at: Date.now(), pushed: 0, pulled: 0, error: null };
    try {
      const agent = await getAgent();
      if (!agent) throw new Error('Could not reach your account.');
      status.pushed = await push(agent, store, { shareLocation: prefs.get('shareLocation', false) === true });
      if (alsoPull) {
        const fresh = await pull(agent, store);
        status.pulled = fresh.length;
        for (const event of fresh)
          globalThis.dispatchEvent?.(new CustomEvent('nightsky:activity', { detail: { ...event, pulled: true } }));
      }
    } catch (error) {
      status.error = String(error?.message || error);
    }
    running = null;
    return report(status);
  })());
}
