/**
 * Pure date, streak, countdown, and toolbar badge calculations.
 * Shared across the New Tab page, toolbar popup, and MV3 background worker.
 */

export const MS_PER_SECOND = 1000;
export const SECONDS_PER_MINUTE = 60;
export const SECONDS_PER_HOUR = 3600;
export const SECONDS_PER_DAY = 86400;
export const MS_PER_DAY = SECONDS_PER_DAY * MS_PER_SECOND;

export const BADGE_COLOR_ACTIVE = '#16A34A';
export const BADGE_COLOR_FUTURE = '#D97706';
export const BADGE_TEXT_COLOR = '#FFFFFF';

export function pad2(num) {
  return String(Math.max(0, Math.floor(num))).padStart(2, '0');
}

/**
 * Computes the live streak or negative future countdown snapshot.
 *
 * Active streak (nowMs >= startTimeMs):
 *   - Uses floor elapsed seconds starting at 0d 00:00:00.
 *   - Green theme, badge text is "0", "1", "14", etc.
 *
 * Future start date (nowMs < startTimeMs):
 *   - Uses ceil remaining seconds so e.g. 2 days ahead shows -2 days 00:00:00,
 *     under 1 day left shows -0 days HH:MM:SS, and counts down smoothly
 *     (-0d 00:00:03 -> -0d 00:00:02 -> -0d 00:00:01 -> active 0d 00:00:00)
 *     flipping to active green at the exact start timestamp.
 *   - Amber theme, badge text is "-2", "-1", "-0", etc.
 */
export function computeStreakSnapshot(startTimeMs, nowMs = Date.now()) {
  const safeStart = Number.isFinite(startTimeMs) ? startTimeMs : nowMs;
  const diffMs = nowMs - safeStart;
  const isFuture = diffMs < 0;

  let totalSeconds;
  if (isFuture) {
    const remainingMs = safeStart - nowMs;
    totalSeconds = Math.ceil(remainingMs / MS_PER_SECOND);
  } else {
    totalSeconds = Math.floor(diffMs / MS_PER_SECOND);
  }

  const days = Math.floor(totalSeconds / SECONDS_PER_DAY);
  const remAfterDays = totalSeconds % SECONDS_PER_DAY;
  const hours = Math.floor(remAfterDays / SECONDS_PER_HOUR);
  const remAfterHours = remAfterDays % SECONDS_PER_HOUR;
  const minutes = Math.floor(remAfterHours / SECONDS_PER_MINUTE);
  const seconds = remAfterHours % SECONDS_PER_MINUTE;

  const daysDisplay = isFuture ? `-${days}` : String(days);

  return {
    isFuture,
    totalSeconds,
    days,
    hours,
    minutes,
    seconds,
    daysDisplay,
    hoursDisplay: pad2(hours),
    minutesDisplay: pad2(minutes),
    secondsDisplay: pad2(seconds),
    badgeText: formatBadgeText(days, isFuture),
    badgeColor: isFuture ? BADGE_COLOR_FUTURE : BADGE_COLOR_ACTIVE,
    badgeTextColor: BADGE_TEXT_COLOR,
  };
}

/**
 * Formats compact toolbar badge text with 'd' suffix (e.g. "0d", "14d", "-2d", "-0d"),
 * keeping text <= 4 characters so Chrome displays it cleanly.
 */
export function formatBadgeText(days, isFuture) {
  if (isFuture) {
    if (days >= 1000) return `-${Math.floor(days / 1000)}k`;
    if (days >= 100) return `-${days}`;
    return `-${days}d`;
  }
  if (days >= 10000) return `${Math.floor(days / 1000)}k`;
  if (days >= 1000) return String(days);
  return `${days}d`;
}

/**
 * Returns the exact delay (ms) until the next visual second tick or
 * active/future boundary flip, eliminating interval drift.
 */
export function computeNextTickDelayMs(startTimeMs, nowMs = Date.now()) {
  const safeStart = Number.isFinite(startTimeMs) ? startTimeMs : nowMs;
  const diffMs = nowMs - safeStart;

  if (diffMs < 0) {
    const remainingMs = safeStart - nowMs;
    const remMod = remainingMs % MS_PER_SECOND;
    const baseDelay = remMod === 0 ? MS_PER_SECOND : remMod;
    return Math.min(baseDelay, remainingMs) + 5;
  }

  return MS_PER_SECOND - (diffMs % MS_PER_SECOND) + 5;
}

/**
 * Returns the epoch timestamp (ms) when the day-count badge will next change,
 * including the exact startTime transition from amber -0 to green 0.
 */
export function computeNextBadgeTransitionMs(startTimeMs, nowMs = Date.now()) {
  const safeStart = Number.isFinite(startTimeMs) ? startTimeMs : nowMs;
  if (nowMs < safeStart) {
    const remainingMs = safeStart - nowMs;
    if (remainingMs <= MS_PER_DAY) {
      return safeStart + 10;
    }
    const nextLowerDayMultiple = Math.floor((remainingMs - 1) / MS_PER_DAY) * MS_PER_DAY;
    return safeStart - nextLowerDayMultiple + 10;
  }

  const elapsedDays = Math.floor((nowMs - safeStart) / MS_PER_DAY);
  return safeStart + (elapsedDays + 1) * MS_PER_DAY + 10;
}

/**
 * Formats the small start-date pill underneath the counter.
 */
export function formatStartDatePill(startTimeMs, isFuture) {
  const date = new Date(startTimeMs);
  if (Number.isNaN(date.getTime())) {
    return isFuture ? 'Starts soon' : 'Started now';
  }

  const datePart = date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  const timePart = date.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });

  const prefix = isFuture ? 'Starts' : 'Since';
  return `${prefix} ${datePart} · ${timePart}`;
}

/**
 * Formats an epoch timestamp into a local <input type="datetime-local"> string.
 */
export function toDatetimeLocalValue(timestampMs) {
  const date = new Date(timestampMs);
  if (Number.isNaN(date.getTime())) return '';
  const yyyy = date.getFullYear();
  const mm = pad2(date.getMonth() + 1);
  const dd = pad2(date.getDate());
  const hh = pad2(date.getHours());
  const min = pad2(date.getMinutes());
  return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
}

/**
 * Parses a local <input type="datetime-local"> value into epoch ms.
 * Returns null if invalid.
 */
export function fromDatetimeLocalValue(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  const match = value
    .trim()
    .match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (!match) return null;
  const [, y, m, d, hh, mm, ss = '0'] = match;
  const date = new Date(
    Number(y),
    Number(m) - 1,
    Number(d),
    Number(hh),
    Number(mm),
    Number(ss),
    0
  );
  const ms = date.getTime();
  return Number.isNaN(ms) ? null : ms;
}

/**
 * Formats an epoch timestamp into a local <input type="date"> string ('YYYY-MM-DD').
 */
export function toDateInputValue(timestampMs) {
  const date = new Date(timestampMs);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

/**
 * Formats an epoch timestamp into a local <input type="time"> string ('HH:mm').
 */
export function toTimeInputValue(timestampMs) {
  const date = new Date(timestampMs);
  if (Number.isNaN(date.getTime())) return '';
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

/**
 * Combines local <input type="date"> ('YYYY-MM-DD') and <input type="time"> ('HH:mm')
 * into epoch ms. Returns null if date is invalid.
 */
export function fromDateAndTimeValues(dateStr, timeStr = '00:00') {
  if (typeof dateStr !== 'string' || !dateStr.trim()) return null;
  const dm = dateStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!dm) return null;
  const tm = String(timeStr || '00:00')
    .trim()
    .match(/^(\d{2}):(\d{2})(?::(\d{2}))?$/);
  const hh = tm ? Number(tm[1]) : 0;
  const mm = tm ? Number(tm[2]) : 0;
  const ss = tm && tm[3] ? Number(tm[3]) : 0;
  const date = new Date(Number(dm[1]), Number(dm[2]) - 1, Number(dm[3]), hh, mm, ss, 0);
  const ms = date.getTime();
  return Number.isNaN(ms) ? null : ms;
}

/**
 * Returns local calendar date key 'YYYY-MM-DD' for daily puzzle tracking.
 */
export function getLocalDateKey(nowMs = Date.now()) {
  const d = new Date(nowMs);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}
