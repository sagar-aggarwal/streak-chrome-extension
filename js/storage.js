/**
 * Chrome storage persistence and cross-tab sync helper.
 * Uses chrome.storage.local when running in Chrome extension context,
 * with a clean localStorage fallback for standalone preview/testing.
 */

import { getLocalDateKey } from './streak-core.js';

export const DEFAULT_TITLE = 'Current Streak';

export const DEFAULT_SHORTCUTS = [
  { id: 'def-google', title: 'Google', url: 'https://www.google.com' },
  { id: 'def-gmail', title: 'Gmail', url: 'https://mail.google.com' },
  { id: 'def-youtube', title: 'YouTube', url: 'https://www.youtube.com' },
  { id: 'def-github', title: 'GitHub', url: 'https://github.com' },
];

export const STATE_KEYS = [
  'title',
  'startTime',
  'showSeconds',
  'puzzlesEnabled',
  'shortcuts',
  'puzzleMode',
  'tablesRange',
  'quickMathDifficulty',
  'puzzleStats',
  'tableWeights',
];

const FALLBACK_KEY = 'streak_extension_state_v1';

function hasChromeStorage() {
  return (
    typeof chrome !== 'undefined' &&
    Boolean(chrome.storage) &&
    Boolean(chrome.storage.local)
  );
}

export function createDefaultPuzzleStats(nowMs = Date.now()) {
  return {
    dateKey: getLocalDateKey(nowMs),
    todaySolved: 0,
    streak: 0,
    bestStreak: 0,
    bestDigits: 5,
    bestGridLevel: 1,
  };
}

export function normalizePuzzleStats(raw, nowMs = Date.now()) {
  const today = getLocalDateKey(nowMs);
  const base = createDefaultPuzzleStats(nowMs);
  if (!raw || typeof raw !== 'object') return base;

  const sameDay = raw.dateKey === today;
  return {
    dateKey: today,
    todaySolved: sameDay && Number.isFinite(raw.todaySolved) ? Math.max(0, raw.todaySolved) : 0,
    streak: Number.isFinite(raw.streak) ? Math.max(0, raw.streak) : 0,
    bestStreak: Number.isFinite(raw.bestStreak) ? Math.max(0, raw.bestStreak) : 0,
    bestDigits: Number.isFinite(raw.bestDigits) ? Math.max(5, raw.bestDigits) : 5,
    bestGridLevel: Number.isFinite(raw.bestGridLevel) ? Math.max(1, raw.bestGridLevel) : 1,
  };
}

export function normalizeState(raw = {}, nowMs = Date.now()) {
  const title =
    typeof raw.title === 'string' && raw.title.trim().length > 0
      ? raw.title.trim()
      : DEFAULT_TITLE;
  const startTime = Number.isFinite(raw.startTime) ? raw.startTime : nowMs;
  const showSeconds = typeof raw.showSeconds === 'boolean' ? raw.showSeconds : true;
  const puzzlesEnabled =
    typeof raw.puzzlesEnabled === 'boolean' ? raw.puzzlesEnabled : true;
  const shortcuts = Array.isArray(raw.shortcuts)
    ? raw.shortcuts.filter(
        (s) => s && typeof s.id === 'string' && typeof s.url === 'string' && s.url.trim()
      )
    : DEFAULT_SHORTCUTS.map((s) => ({ ...s }));
  const validModes = ['tables', 'quickmath', 'digits', 'grid'];
  const puzzleMode = validModes.includes(raw.puzzleMode) ? raw.puzzleMode : 'tables';
  const validRanges = ['2-12', '12-25', '2-25'];
  const tablesRange = validRanges.includes(raw.tablesRange) ? raw.tablesRange : '2-12';
  const validDiffs = ['easy', 'medium', 'hard'];
  const quickMathDifficulty = validDiffs.includes(raw.quickMathDifficulty)
    ? raw.quickMathDifficulty
    : 'easy';
  const puzzleStats = normalizePuzzleStats(raw.puzzleStats, nowMs);
  const tableWeights =
    raw.tableWeights && typeof raw.tableWeights === 'object' && !Array.isArray(raw.tableWeights)
      ? { ...raw.tableWeights }
      : {};

  return {
    title,
    startTime,
    showSeconds,
    puzzlesEnabled,
    shortcuts,
    puzzleMode,
    tablesRange,
    quickMathDifficulty,
    puzzleStats,
    tableWeights,
  };
}

async function rawGet(keys) {
  if (hasChromeStorage()) {
    return chrome.storage.local.get(keys);
  }
  try {
    const str = globalThis.localStorage?.getItem(FALLBACK_KEY);
    return str ? JSON.parse(str) : {};
  } catch {
    return {};
  }
}

async function rawSet(patch) {
  if (hasChromeStorage()) {
    await chrome.storage.local.set(patch);
    return;
  }
  try {
    const existing = await rawGet(null);
    const merged = { ...existing, ...patch };
    globalThis.localStorage?.setItem(FALLBACK_KEY, JSON.stringify(merged));
  } catch {
    // Ignore storage quota errors in fallback mode
  }
}

/**
 * Loads full extension state, persisting defaults on very first run so
 * startTime and shortcuts stay identical across tabs and popup.
 */
export async function loadState() {
  const nowMs = Date.now();
  const raw = await rawGet(STATE_KEYS);
  const normalized = normalizeState(raw, nowMs);

  // Persist initial values for any uninitialized keys so every open tab agrees.
  const initPatch = {};
  if (!Number.isFinite(raw.startTime)) initPatch.startTime = normalized.startTime;
  if (typeof raw.title !== 'string') initPatch.title = normalized.title;
  if (typeof raw.showSeconds !== 'boolean') initPatch.showSeconds = normalized.showSeconds;
  if (typeof raw.puzzlesEnabled !== 'boolean') initPatch.puzzlesEnabled = normalized.puzzlesEnabled;
  if (!Array.isArray(raw.shortcuts)) initPatch.shortcuts = normalized.shortcuts;
  if (!raw.puzzleMode) initPatch.puzzleMode = normalized.puzzleMode;
  if (!raw.tablesRange) initPatch.tablesRange = normalized.tablesRange;
  if (!raw.quickMathDifficulty) initPatch.quickMathDifficulty = normalized.quickMathDifficulty;
  if (!raw.puzzleStats || raw.puzzleStats.dateKey !== normalized.puzzleStats.dateKey) {
    initPatch.puzzleStats = normalized.puzzleStats;
  }
  if (!raw.tableWeights) initPatch.tableWeights = normalized.tableWeights;

  if (Object.keys(initPatch).length > 0) {
    await rawSet(initPatch);
  }

  return normalized;
}

/**
 * Saves a partial update to Chrome storage.
 */
export async function saveStatePatch(patch) {
  if (!patch || typeof patch !== 'object') return;
  await rawSet(patch);
}

/**
 * Subscribes to storage updates from other open New Tabs, popup, or background.
 * Callback receives (changedKeyMap, fullNormalizedStatePromise).
 */
export function subscribeStateChanges(onChange) {
  if (hasChromeStorage()) {
    const listener = (changes, areaName) => {
      if (areaName !== 'local') return;
      const relevant = {};
      let hasAny = false;
      for (const key of STATE_KEYS) {
        if (Object.prototype.hasOwnProperty.call(changes, key)) {
          relevant[key] = changes[key].newValue;
          hasAny = true;
        }
      }
      if (hasAny) {
        onChange(relevant);
      }
    };
    chrome.storage.onChanged.addListener(listener);
    return () => chrome.storage.onChanged.removeListener(listener);
  }

  const fallbackListener = (event) => {
    if (event.key !== FALLBACK_KEY || !event.newValue) return;
    try {
      const parsed = JSON.parse(event.newValue);
      onChange(parsed);
    } catch {
      // Ignore malformed JSON
    }
  };
  globalThis.addEventListener?.('storage', fallbackListener);
  return () => globalThis.removeEventListener?.('storage', fallbackListener);
}

/**
 * Requests the MV3 background service worker to refresh the toolbar badge now.
 */
export function requestBadgeRefresh() {
  if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
    try {
      const maybePromise = chrome.runtime.sendMessage({ type: 'SYNC_BADGE' });
      if (maybePromise && typeof maybePromise.catch === 'function') {
        maybePromise.catch(() => {});
      }
    } catch {
      // Ignore when service worker is reloading
    }
  }
}
