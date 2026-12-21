// Names, scopes and saved preferences shared by the social modules.

export const NSID = {
  observation: 'dev.atrin.nightsky.observation',
  badge: 'dev.atrin.nightsky.badge',
  // Stargazing events use the shared calendar lexicons, not ours (see events-core.js).
  calendarEvent: 'community.lexicon.calendar.event',
  calendarRsvp: 'community.lexicon.calendar.rsvp',
};

// The narrowest OAuth scopes that cover what the app does:
//   repo:<our collections>             create, update and delete our own records
//   repo:community.lexicon.calendar.*  host a stargazing event and reply to one
//   repo:app.bsky.feed.post?action=create   publish a Bluesky post, nothing else
//   blob:image/*                       upload the photos attached to that post
// Reading profiles and feeds is deliberately left out. See README.md.
export const SCOPE = [
  'atproto',
  `repo:${NSID.observation}`,
  `repo:${NSID.badge}`,
  `repo:${NSID.calendarEvent}`,
  `repo:${NSID.calendarRsvp}`,
  'repo:app.bsky.feed.post?action=create',
  'blob:image/*',
].join(' ');
// For a PDS that predates granular permissions. Far broader, so it is only
// requested after the server has refused SCOPE.
export const FALLBACK_SCOPE = 'atproto transition:generic';

/**
 * Whether a granted scope lets us do `action` ('create', 'update' or
 * 'delete') in a collection: true, false, or null when the scope is unknown
 * (then we try, and the server has the last word).
 */
export function permits(scope, collection, action) {
  if (!scope) return null;
  const granted = String(scope).split(/\s+/);
  if (granted.includes('transition:generic')) return true;
  return granted.some((s) => {
    const [, name, query = ''] = /^repo:([^?]+)(?:\?(.*))?$/.exec(s) || [];
    if (name !== collection && name !== '*') return false;
    const actions = new URLSearchParams(query).getAll('action');
    return !actions.length || actions.includes(action);
  });
}

/**
 * What the app asks for now that a sign-in made earlier was not granted. Not
 * empty means features added since then need the person to sign in again.
 */
export function missingScopes(scope) {
  if (!scope) return [];
  const granted = String(scope).split(/\s+/);
  return granted.includes('transition:generic') ? [] : SCOPE.split(' ').filter((s) => !granted.includes(s));
}

export const PRODUCTION = 'https://nightsky.atrin.dev';
// Must stay identical to public/client-metadata.json (a test checks).
export const CLIENT_METADATA = {
  client_id: PRODUCTION + '/client-metadata.json',
  client_name: 'Nightsky',
  client_uri: PRODUCTION,
  logo_uri: PRODUCTION + '/icon-512.png',
  redirect_uris: [PRODUCTION + '/'],
  scope: SCOPE + ' transition:generic',
  grant_types: ['authorization_code', 'refresh_token'],
  response_types: ['code'],
  token_endpoint_auth_method: 'none',
  application_type: 'web',
  dpop_bound_access_tokens: true,
};
// Turns a handle into a DID. It sees the handle being signed in and nothing else.
export const HANDLE_RESOLVER = 'https://bsky.social';

/**
 * The OAuth client metadata for where the app is running: the published one
 * in production, atproto's loopback client on localhost, null anywhere else
 * (login is unavailable there).
 */
export function clientMetadata(location = globalThis.location) {
  if (location.origin === PRODUCTION) return CLIENT_METADATA;
  if (!['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) return null;
  // Loopback clients must come back to an IP address, never "localhost".
  const host = location.hostname === '[::1]' ? '[::1]' : '127.0.0.1',
    redirect = `http://${host}${location.port ? ':' + location.port : ''}/`,
    scope = SCOPE + ' transition:generic';
  return {
    client_id: 'http://localhost?' + new URLSearchParams({ scope, redirect_uri: redirect }),
    scope,
    redirect_uris: [redirect],
    response_types: ['code'],
    grant_types: ['authorization_code', 'refresh_token'],
    token_endpoint_auth_method: 'none',
    application_type: 'native',
    dpop_bound_access_tokens: true,
  };
}

// Preferences live beside the app's own, under nightsky.social.*.
export const prefs = {
  get(key, fallback = null) {
    try {
      return JSON.parse(localStorage.getItem('nightsky.social.' + key)) ?? fallback;
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      if (value == null) localStorage.removeItem('nightsky.social.' + key);
      else localStorage.setItem('nightsky.social.' + key, JSON.stringify(value));
    } catch {}
  },
};
