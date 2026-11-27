// Text formatting for money, time and big numbers. Pure; used by the sim's text and by the UI.
import { TIME } from '../config.js';

/** Deci-credits → "1.5 cr" (whole amounts drop the decimal: "34 cr"). */
export function cr(tenths) {
  const value = Math.round(tenths) / 10;
  const text = Number.isInteger(value) ? String(value) : value.toFixed(1);
  return `${text} cr`;
}

const pad = (n) => String(n).padStart(2, '0');

/** Game hours → "14:20" (the hour of day). */
export function clock(t) {
  let minutes = Math.floor((((t % 24) + 24) % 24) * 60 + 1e-6);
  if (minutes >= 1440) minutes -= 1440;
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}

/** Game hours → "Sixday 31 · Triday". */
export function dateLine(t) {
  const day = Math.floor(t / 24) + 1;
  const weekday = TIME.weekdays[(((day - 1) % 6) + 6) % 6];
  const sixday = TIME.sixdayOffset + Math.floor((day - 1) / 6) + 1;
  return `Sixday ${sixday} · ${weekday}`;
}

/** Minutes → "1h 20m", "45m", "2h". */
export function dur(minutes) {
  const total = Math.max(0, Math.round(minutes));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h && m) return `${h}h ${m}m`;
  if (h) return `${h}h`;
  return `${m}m`;
}

/** 41206113904 → "41,206,113,904". */
export function big(n) {
  const sign = n < 0 ? '−' : '';
  const digits = String(Math.floor(Math.abs(n)));
  return sign + digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** Level numbers with a true minus sign: −62. */
export function level(n) {
  return n < 0 ? `−${Math.abs(n)}` : String(n);
}
