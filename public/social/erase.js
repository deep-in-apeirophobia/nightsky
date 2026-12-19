// "Delete my Nightsky data from Bluesky": removes the records this app wrote
// to the signed-in account's repository. Fetched only when someone asks.
//
// Only our own collections are touched: the stargazing log
// (dev.atrin.nightsky.observation) and badges (dev.atrin.nightsky.badge).
// Events, replies and Bluesky posts live in shared collections and stay.

import { NSID, permits, prefs } from './config.js';

export const OWN_COLLECTIONS = [NSID.observation, NSID.badge];
const BATCH = 100;

/** Whether the granted scope lets us delete from our collections: true, false, or null when unknown. */
export function canErase(scope) {
  const each = OWN_COLLECTIONS.map((collection) => permits(scope, collection, 'delete'));
  return each.includes(false) ? false : each.includes(null) ? null : true;
}

/**
 * Deletes every record in our collections from the agent's repository.
 * Resolves to how many were deleted. Rejects on the first failure; what was
 * deleted before that stays deleted, and running it again carries on.
 */
export async function eraseRemote(agent, { collections = OWN_COLLECTIONS, progress } = {}) {
  const repo = agent.assertDid,
    api = agent.com.atproto.repo;
  let deleted = 0;
  for (const collection of collections) {
    // Always the first page: what was on it is gone by the next request.
    for (let page = 0; page < 500; page++) {
      const { data } = await api.listRecords({ repo, collection, limit: BATCH });
      const rkeys = data.records.map((record) => String(record.uri).split('/').pop()).filter(Boolean);
      if (!rkeys.length) break;
      try {
        await api.applyWrites({ repo, writes: rkeys.map((rkey) => ({ $type: 'com.atproto.repo.applyWrites#delete', collection, rkey })) });
      } catch {
        // A server that refuses the batch still takes them one at a time.
        for (const rkey of rkeys) await api.deleteRecord({ repo, collection, rkey });
      }
      deleted += rkeys.length;
      progress?.(deleted);
    }
  }
  return deleted;
}

/**
 * After the remote copy is gone: nothing on this device is on the PDS any
 * more, so mark it all unsynced. Turning sync back on later sends it again.
 */
export async function forgetSynced(store) {
  await store.markSynced(
    (await store.all()).map((event) => event.id),
    0,
  );
  const badges = prefs.get('badges');
  if (badges) {
    for (const earned of Object.values(badges)) earned.synced = 0;
    prefs.set('badges', badges);
  }
  prefs.set('lastSync', null);
}

/** "Also clear on this device": the log, and what was worked out from it. */
export async function eraseLocal(store) {
  await store.clear();
  for (const key of ['badges', 'badges.did', 'moon.seen', 'moon.offered', 'lastSync']) prefs.set(key, null);
}
