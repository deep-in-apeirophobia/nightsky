// Times are in milliseconds since 1970, UTC.

export const MINUTE = 60000;
export const HOUR = 3600000;
export const DAY = 86400000;

const pad = (x) => String(x).padStart(2, '0');
// For a Date shifted so that its UTC fields hold local time.
export const clockText = (date) => `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}`;
export const dateText = (date, format) => date.toLocaleDateString('en-US', { timeZone: 'UTC', ...format });
