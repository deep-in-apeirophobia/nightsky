// atproto OAuth. Nothing in here runs, and the vendored library is not
// fetched, until someone signs in, comes back from signing in, or has an
// account saved from an earlier visit.

import { clientMetadata, FALLBACK_SCOPE, HANDLE_RESOLVER, prefs, SCOPE } from './config.js';

let library, clientReady, session, agent, restoring;

const vendor = () => (library ||= import('../vendor/atproto.js').catch((e) => ((library = null), Promise.reject(e))));
const announce = () => window.dispatchEvent(new CustomEvent('nightsky:auth', { detail: getAccount() }));

/** Whether signing in can work where the app is running (production or localhost). */
export const loginAvailable = () => !!clientMetadata() && !!globalThis.crypto?.subtle && !!globalThis.indexedDB;

/** The saved account, { did, handle, scope }, or null. Synchronous, works offline, loads nothing. */
export const getAccount = () => prefs.get('account');

function forget() {
  session = agent = null;
  prefs.set('account', null);
  announce();
}

async function client() {
  const metadata = clientMetadata();
  if (!metadata) throw new Error('Signing in only works on nightsky.atrin.dev or localhost.');
  return (clientReady ||= vendor().then(
    ({ BrowserOAuthClient }) =>
      new BrowserOAuthClient({
        clientMetadata: metadata,
        handleResolver: HANDLE_RESOLVER,
        // The fragment belongs to the app's shortcuts (#guide, #tour, #sky).
        responseMode: 'query',
        onSessionDeleted: (did) => getAccount()?.did === did && forget(),
      }),
  ));
}

async function adopt(next) {
  session = next;
  agent = new (await vendor()).Agent(session);
  const old = getAccount(),
    account = { did: session.did, handle: old?.did === session.did ? old.handle : null, scope: old?.scope ?? null };
  try {
    account.scope = (await session.getTokenInfo(false)).scope;
    account.handle = (await agent.com.atproto.repo.describeRepo({ repo: session.did })).data.handle;
  } catch {}
  prefs.set('account', account);
  announce();
  return session;
}

/** True when the address is the return trip from the authorization server. */
export function isCallback(location = globalThis.location) {
  const params = new URLSearchParams(location.search);
  return params.has('state') && (params.has('code') || params.has('error'));
}

/**
 * Finishes a sign-in that is coming back, or restores the saved session.
 * Resolves to { session, state, error }; state is 'account' right after a
 * sign-in. Safe to call often: it does the work once.
 */
export function restore() {
  return (restoring ||= (async () => {
    const result = { session: null, state: null, error: null };
    try {
      if (isCallback()) {
        const oauth = await client();
        if (oauth.findRedirectUrl()) {
          // Also takes the parameters back out of the address bar.
          const done = await oauth.initCallback();
          result.state = done.state;
          result.session = await adopt(done.session);
          return result;
        }
      }
      const account = getAccount();
      if (account) result.session = await adopt(await (await client()).restore(account.did));
    } catch (error) {
      result.error = error;
      // A failed restore may only mean no network. The saved account stays
      // unless the library says the session itself is gone (onSessionDeleted).
      restoring = null;
    }
    return result;
  })());
}

/** The logged-in @atproto/api Agent, or null when logged out or the session cannot be restored right now. */
export async function getAgent() {
  if (agent) return agent;
  if (!getAccount() && !isCallback()) return null;
  await restore();
  return agent ?? null;
}

export const cleanHandle = (text) => String(text).trim().replace(/^@/, '').toLowerCase();

/**
 * Builds the authorization URL for a handle, DID or PDS address. Asks for the
 * narrow scopes first and only falls back to transition:generic when the
 * server rejects them as scopes.
 */
export async function authorizeUrl(input, state = 'account') {
  const oauth = await client(),
    who = /^(did:|https?:)/i.test(String(input).trim()) ? String(input).trim() : cleanHandle(input);
  try {
    return await oauth.authorize(who, { scope: SCOPE, state });
  } catch (error) {
    if (error?.error !== 'invalid_scope') throw error;
    return oauth.authorize(who, { scope: FALLBACK_SCOPE, state });
  }
}

/** Sends the browser to the account's authorization server. The page unloads if it works. */
export async function login(input) {
  if (location.hostname === 'localhost') {
    // The loopback client must return to an IP address, which is another
    // origin with its own storage, so start from there.
    location.href = `http://127.0.0.1${location.port ? ':' + location.port : ''}/#account`;
    return;
  }
  location.href = (await authorizeUrl(input)).href;
}

/** Revokes the session and forgets the account. The stargazing log on this device is untouched. */
export async function logout() {
  try {
    await (session ?? (await restore()).session)?.signOut();
  } catch {}
  restoring = null;
  forget();
}
