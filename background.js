/**
 * Manifest V3 background service worker.
 * Keeps the toolbar icon badge synced with the active day count (green)
 * or future countdown (-N / -0, amber) and flips automatically at startTime.
 */

import {
  computeNextBadgeTransitionMs,
  computeStreakSnapshot,
} from './js/streak-core.js';
import { loadState } from './js/storage.js';

const ALARM_PERIODIC = 'streak-badge-periodic';
const ALARM_TRANSITION = 'streak-badge-transition';

async function syncToolbarBadge() {
  try {
    const state = await loadState();
    const nowMs = Date.now();
    const snap = computeStreakSnapshot(state.startTime, nowMs);

    await chrome.action.setBadgeText({ text: snap.badgeText });
    await chrome.action.setBadgeBackgroundColor({ color: snap.badgeColor });
    if (typeof chrome.action.setBadgeTextColor === 'function') {
      await chrome.action.setBadgeTextColor({ color: snap.badgeTextColor });
    }

    const dayWord = snap.days === 1 ? 'day' : 'days';
    const tooltip = snap.isFuture
      ? `${state.title} — Starts in ${snap.days} ${dayWord}, ${snap.hoursDisplay}:${snap.minutesDisplay}`
      : `${state.title} — ${snap.days} ${dayWord}`;
    await chrome.action.setTitle({ title: tooltip });

    // Schedule exact transition alarm for the next day boundary or startTime flip
    const nextTransitionMs = computeNextBadgeTransitionMs(state.startTime, nowMs);
    if (Number.isFinite(nextTransitionMs) && nextTransitionMs > nowMs) {
      await chrome.alarms.create(ALARM_TRANSITION, { when: nextTransitionMs });
    }
  } catch (err) {
    console.warn('[Streak] Badge sync warning:', err);
  }
}

async function ensurePeriodicAlarm() {
  try {
    const existing = await chrome.alarms.get(ALARM_PERIODIC);
    if (!existing) {
      await chrome.alarms.create(ALARM_PERIODIC, { periodInMinutes: 1 });
    }
  } catch (err) {
    console.warn('[Streak] Alarm setup warning:', err);
  }
}

chrome.runtime.onInstalled.addListener(async () => {
  await ensurePeriodicAlarm();
  await syncToolbarBadge();
});

chrome.runtime.onStartup.addListener(async () => {
  await ensurePeriodicAlarm();
  await syncToolbarBadge();
});

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === ALARM_PERIODIC || alarm.name === ALARM_TRANSITION) {
    await syncToolbarBadge();
  }
});

chrome.storage.onChanged.addListener(async (changes, areaName) => {
  if (areaName !== 'local') return;
  if (changes.startTime || changes.title) {
    await syncToolbarBadge();
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message && message.type === 'SYNC_BADGE') {
    syncToolbarBadge().then(() => sendResponse({ ok: true }));
    return true;
  }
  return false;
});

// Run immediately on service worker wake-up
ensurePeriodicAlarm();
syncToolbarBadge();
