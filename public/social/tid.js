// atproto TIDs: 13 sortable base32 characters holding a 53-bit microsecond
// timestamp and a 10-bit clock id. Each local event gets one when it is
// recorded, and the same TID is its record key on the PDS, so syncing twice
// writes the same record twice instead of two records.

const ALPHABET = '234567abcdefghijklmnopqrstuvwxyz';
export const TID_PATTERN = /^[234567abcdefghij][234567abcdefghijklmnopqrstuvwxyz]{12}$/;

let lastMicros = 0;

/** A TID for an event at `ms` (epoch milliseconds). Never repeats within a page. */
export function tid(ms = Date.now(), clock = Math.floor(Math.random() * 1024)) {
  lastMicros = Math.max(Math.floor(ms) * 1000, lastMicros + 1);
  let value = (BigInt(lastMicros) << 10n) | BigInt(clock & 1023),
    text = '';
  for (let i = 0; i < 13; i++) {
    text = ALPHABET[Number(value & 31n)] + text;
    value >>= 5n;
  }
  return text;
}

/** The epoch milliseconds a TID was made at. */
export function tidTime(text) {
  let value = 0n;
  for (const letter of text) value = (value << 5n) | BigInt(ALPHABET.indexOf(letter));
  return Number((value >> 10n) / 1000n);
}
