/**
 * Compact toolbar popup controller.
 * Shares exact state, countdown logic, and live sync with New Tab pages & badge.
 */

import {
  computeNextTickDelayMs,
  computeStreakSnapshot,
  formatStartDatePill,
  fromDatetimeLocalValue,
  toDatetimeLocalValue,
} from './js/streak-core.js';
import {
  DEFAULT_TITLE,
  loadState,
  requestBadgeRefresh,
  saveStatePatch,
  subscribeStateChanges,
} from './js/storage.js';

const previewCard = document.getElementById('popupPreviewCard');
const statusPill = document.getElementById('popupStatusPill');
const startLabel = document.getElementById('popupStartLabel');
const titleDisplay = document.getElementById('popupTitleDisplay');
const daysEl = document.getElementById('popupDays');
const timeEl = document.getElementById('popupTime');

const titleInput = document.getElementById('popupTitleInput');
const startInput = document.getElementById('popupStartInput');
const nowBtn = document.getElementById('popupNowBtn');
const secondsToggle = document.getElementById('popupSecondsToggle');
const resetBtn = document.getElementById('popupResetBtn');

let state = null;
let tickTimerId = null;
let lastBadgeSig = '';
let isConfirmingReset = false;
let resetTimerId = null;

function renderPreview() {
  if (!state) return;
  const snap = computeStreakSnapshot(state.startTime, Date.now());

  previewCard.classList.toggle('is-future', snap.isFuture);
  statusPill.textContent = snap.isFuture ? 'Starts In' : 'Active';
  startLabel.textContent = formatStartDatePill(state.startTime, snap.isFuture);
  titleDisplay.textContent = state.title;
  daysEl.textContent = snap.daysDisplay;
  timeEl.textContent = state.showSeconds
    ? `${snap.hoursDisplay}:${snap.minutesDisplay}:${snap.secondsDisplay}`
    : `${snap.hoursDisplay}:${snap.minutesDisplay}`;

  const sig = `${snap.isFuture ? 'F' : 'A'}:${snap.badgeText}`;
  if (lastBadgeSig && lastBadgeSig !== sig) {
    requestBadgeRefresh();
  }
  lastBadgeSig = sig;
}

function scheduleNextTick() {
  clearTimeout(tickTimerId);
  if (!state) return;
  const delay = computeNextTickDelayMs(state.startTime, Date.now());
  tickTimerId = setTimeout(() => {
    renderPreview();
    scheduleNextTick();
  }, delay);
}

function renderInputs() {
  if (document.activeElement !== titleInput) {
    titleInput.value = state.title;
  }
  if (document.activeElement !== startInput) {
    startInput.value = toDatetimeLocalValue(state.startTime);
  }
  secondsToggle.setAttribute('aria-checked', String(Boolean(state.showSeconds)));
}

function applyStartTime(newMs) {
  if (!Number.isFinite(newMs)) return;
  state.startTime = newMs;
  renderPreview();
  scheduleNextTick();
  renderInputs();
  saveStatePatch({ startTime: newMs });
  requestBadgeRefresh();
}

function clearResetConfirm() {
  clearTimeout(resetTimerId);
  isConfirmingReset = false;
  resetBtn.textContent = 'Reset Streak';
  resetBtn.classList.remove('is-confirming');
}

let titleDebounce = null;
titleInput.addEventListener('input', () => {
  clearTimeout(titleDebounce);
  const val = titleInput.value.trim() || DEFAULT_TITLE;
  state.title = val;
  titleDisplay.textContent = val;
  titleDebounce = setTimeout(() => {
    saveStatePatch({ title: val });
    requestBadgeRefresh();
  }, 160);
});

titleInput.addEventListener('blur', () => {
  clearTimeout(titleDebounce);
  const val = titleInput.value.trim() || DEFAULT_TITLE;
  state.title = val;
  titleDisplay.textContent = val;
  titleInput.value = val;
  saveStatePatch({ title: val });
  requestBadgeRefresh();
});

startInput.addEventListener('change', () => {
  const parsed = fromDatetimeLocalValue(startInput.value);
  if (parsed !== null) {
    applyStartTime(parsed);
  }
});

nowBtn.addEventListener('click', () => {
  applyStartTime(Date.now());
});

secondsToggle.addEventListener('click', () => {
  const next = !state.showSeconds;
  state.showSeconds = next;
  renderInputs();
  renderPreview();
  saveStatePatch({ showSeconds: next });
});

resetBtn.addEventListener('click', () => {
  if (!isConfirmingReset) {
    isConfirmingReset = true;
    resetBtn.textContent = 'Click again to confirm';
    resetBtn.classList.add('is-confirming');
    clearTimeout(resetTimerId);
    resetTimerId = setTimeout(clearResetConfirm, 3500);
    return;
  }
  clearResetConfirm();
  applyStartTime(Date.now());
});

subscribeStateChanges((changes) => {
  if (!state) return;
  if (typeof changes.title === 'string') {
    state.title = changes.title.trim() || DEFAULT_TITLE;
    renderPreview();
    renderInputs();
  }
  if (Number.isFinite(changes.startTime)) {
    state.startTime = changes.startTime;
    renderPreview();
    scheduleNextTick();
    renderInputs();
  }
  if (typeof changes.showSeconds === 'boolean') {
    state.showSeconds = changes.showSeconds;
    renderPreview();
    renderInputs();
  }
});

async function init() {
  state = await loadState();
  renderInputs();
  renderPreview();
  scheduleNextTick();
  requestBadgeRefresh();
}

init();
