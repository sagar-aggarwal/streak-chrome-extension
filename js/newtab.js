/**
 * New Tab page entry point.
 * Orchestrates the Streak Counter card, inline editable title, Settings drawer,
 * Puzzles visibility toggle, Chrome-style circular shortcuts, Brain Reps panel,
 * and live cross-tab Chrome storage sync — without ever stealing address-bar focus.
 */

import {
  computeNextTickDelayMs,
  computeStreakSnapshot,
  formatStartDatePill,
  fromDateAndTimeValues,
  toDateInputValue,
  toTimeInputValue,
} from './streak-core.js';
import {
  DEFAULT_TITLE,
  loadState,
  requestBadgeRefresh,
  saveStatePatch,
  subscribeStateChanges,
} from './storage.js';
import { createShortcutsController } from './shortcuts.js';
import { createPuzzlesController } from './puzzles.js';

const appShell = document.getElementById('appShell');

// Top-right bar
const puzzlesToggleBtn = document.getElementById('puzzlesToggleBtn');
const settingsOpenBtn = document.getElementById('settingsOpenBtn');

// Streak Counter card
const streakCard = document.getElementById('streakCard');
const statusPillText = document.getElementById('statusPillText');
const streakTitleBtn = document.getElementById('streakTitleBtn');
const streakTitleText = document.getElementById('streakTitleText');
const streakTitleInput = document.getElementById('streakTitleInput');
const valDays = document.getElementById('valDays');
const valHours = document.getElementById('valHours');
const valMinutes = document.getElementById('valMinutes');
const valSeconds = document.getElementById('valSeconds');
const secSep = document.getElementById('secSep');
const secUnit = document.getElementById('secUnit');
const startDatePill = document.getElementById('startDatePill');
const startDatePillText = document.getElementById('startDatePillText');
const brainCloseBtn = document.getElementById('brainCloseBtn');

// Settings drawer
const settingsBackdrop = document.getElementById('settingsBackdrop');
const settingsCloseBtn = document.getElementById('settingsCloseBtn');
const settingsTitleInput = document.getElementById('settingsTitleInput');
const settingsDateInput = document.getElementById('settingsDateInput');
const settingsTimeInput = document.getElementById('settingsTimeInput');
const settingsSecondsToggle = document.getElementById('settingsSecondsToggle');
const settingsPuzzlesToggle = document.getElementById('settingsPuzzlesToggle');
const settingsResetBtn = document.getElementById('settingsResetBtn');
const settingsResetText = document.getElementById('settingsResetText');

// State & timers
let state = null;
let tickTimerId = null;
let lastBadgeSignature = '';
let resetConfirmTimer = null;
let isResetConfirming = false;
let isEditingInlineTitle = false;

// Controllers
const shortcutsCtrl = createShortcutsController({
  gridEl: document.getElementById('shortcutsGrid'),
  modalBackdropEl: document.getElementById('shortcutModalBackdrop'),
  modalCloseBtn: document.getElementById('shortcutModalCloseBtn'),
  tabBookmarksBtn: document.getElementById('tabBookmarksBtn'),
  tabCustomBtn: document.getElementById('tabCustomBtn'),
  bookmarksPaneEl: document.getElementById('bookmarksPane'),
  customPaneEl: document.getElementById('customPane'),
  bookmarkSearchInput: document.getElementById('bookmarkSearchInput'),
  bookmarkListEl: document.getElementById('bookmarkList'),
  bookmarkEmptyEl: document.getElementById('bookmarkEmpty'),
  customFormEl: document.getElementById('customShortcutForm'),
  customTitleInput: document.getElementById('customTitleInput'),
  customUrlInput: document.getElementById('customUrlInput'),
  customErrorEl: document.getElementById('customShortcutError'),
  customPreviewCircleEl: document.getElementById('customPreviewCircle'),
  customPreviewLabelEl: document.getElementById('customPreviewLabel'),
  onShortcutsChange(nextShortcuts) {
    state.shortcuts = nextShortcuts;
    saveStatePatch({ shortcuts: nextShortcuts });
  },
});

const puzzlesCtrl = createPuzzlesController({
  panelEl: document.getElementById('brainRepsPanel'),
  todayCountEl: document.getElementById('puzzleTodayCount'),
  streakCountEl: document.getElementById('puzzleStreakCount'),
  bestValueEl: document.getElementById('puzzleBestValue'),
  tabButtons: Array.from(document.querySelectorAll('.mode-tab')),
  bodyEl: document.getElementById('brainRepsBody'),
  onStatePatch(patch) {
    Object.assign(state, patch);
    saveStatePatch(patch);
  },
});

// ---------------- Streak Rendering & Exact Aligned Clock ----------------

function renderStreakNow() {
  if (!state) return;
  const nowMs = Date.now();
  const snap = computeStreakSnapshot(state.startTime, nowMs);

  streakCard.classList.toggle('is-future', snap.isFuture);
  statusPillText.textContent = snap.isFuture ? 'STARTS IN' : 'STREAK ACTIVE';

  valDays.textContent = snap.daysDisplay;
  valHours.textContent = snap.hoursDisplay;
  valMinutes.textContent = snap.minutesDisplay;
  valSeconds.textContent = snap.secondsDisplay;

  secSep.hidden = !state.showSeconds;
  secUnit.hidden = !state.showSeconds;

  startDatePill.classList.toggle('is-future', snap.isFuture);
  startDatePillText.textContent = formatStartDatePill(state.startTime, snap.isFuture);

  // Sync toolbar badge immediately on day boundary or exact future -> active flip
  const badgeSig = `${snap.isFuture ? 'F' : 'A'}:${snap.badgeText}`;
  if (lastBadgeSignature && lastBadgeSignature !== badgeSig) {
    requestBadgeRefresh();
  }
  lastBadgeSignature = badgeSig;

  puzzlesCtrl.refreshDailyCounterIfNeeded();
}

function scheduleNextTick() {
  clearTimeout(tickTimerId);
  if (!state) return;
  const delay = computeNextTickDelayMs(state.startTime, Date.now());
  tickTimerId = setTimeout(() => {
    renderStreakNow();
    scheduleNextTick();
  }, delay);
}

function renderTitleUI() {
  streakTitleText.textContent = state.title;
  if (document.activeElement !== settingsTitleInput) {
    settingsTitleInput.value = state.title;
  }
}

function renderPuzzlesVisibility() {
  const enabled = Boolean(state.puzzlesEnabled);
  document.body.classList.toggle('puzzles-off', !enabled);
  puzzlesToggleBtn.setAttribute('aria-checked', String(enabled));
  settingsPuzzlesToggle.setAttribute('aria-checked', String(enabled));
  if (!enabled) {
    puzzlesCtrl.pauseTransientTimers();
  }
}

function renderSettingsControls() {
  if (document.activeElement !== settingsTitleInput) {
    settingsTitleInput.value = state.title;
  }
  if (document.activeElement !== settingsDateInput) {
    settingsDateInput.value = toDateInputValue(state.startTime);
  }
  if (document.activeElement !== settingsTimeInput) {
    settingsTimeInput.value = toTimeInputValue(state.startTime);
  }
  settingsSecondsToggle.setAttribute('aria-checked', String(Boolean(state.showSeconds)));
  settingsPuzzlesToggle.setAttribute('aria-checked', String(Boolean(state.puzzlesEnabled)));
}

// ---------------- Inline Editable Title ----------------

function beginInlineTitleEdit() {
  isEditingInlineTitle = true;
  streakTitleInput.value = state.title;
  streakTitleBtn.hidden = true;
  streakTitleInput.hidden = false;
  streakTitleInput.focus();
  streakTitleInput.select();
}

function finishInlineTitleEdit(commit) {
  if (!isEditingInlineTitle) return;
  isEditingInlineTitle = false;

  if (commit) {
    const cleaned = streakTitleInput.value.trim() || DEFAULT_TITLE;
    if (cleaned !== state.title) {
      state.title = cleaned;
      saveStatePatch({ title: cleaned });
      requestBadgeRefresh();
    }
  }

  streakTitleInput.hidden = true;
  streakTitleBtn.hidden = false;
  renderTitleUI();
}

streakTitleBtn.addEventListener('click', beginInlineTitleEdit);

streakTitleInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    finishInlineTitleEdit(true);
  } else if (e.key === 'Escape') {
    e.preventDefault();
    finishInlineTitleEdit(false);
  }
});

streakTitleInput.addEventListener('blur', () => finishInlineTitleEdit(true));

// ---------------- Top-right Puzzles Toggle ----------------

function setPuzzlesEnabled(next) {
  if (!state) return;
  state.puzzlesEnabled = Boolean(next);
  renderPuzzlesVisibility();
  saveStatePatch({ puzzlesEnabled: state.puzzlesEnabled });
}

puzzlesToggleBtn.addEventListener('click', () => {
  if (!state) return;
  setPuzzlesEnabled(!state.puzzlesEnabled);
});

brainCloseBtn.addEventListener('click', () => {
  setPuzzlesEnabled(false);
});

// ---------------- Settings Drawer ----------------

function clearResetConfirmation() {
  clearTimeout(resetConfirmTimer);
  isResetConfirming = false;
  settingsResetText.textContent = 'Reset to Now';
  settingsResetBtn.classList.remove('is-confirming');
}

function openSettingsDrawer(focusTarget = null) {
  if (!state) return;
  clearResetConfirmation();
  renderSettingsControls();
  settingsBackdrop.hidden = false;
  if (focusTarget === 'date') {
    requestAnimationFrame(() => settingsDateInput.focus());
  }
}

function closeSettingsDrawer() {
  clearResetConfirmation();
  settingsBackdrop.hidden = true;
}

settingsOpenBtn.addEventListener('click', () => openSettingsDrawer());
startDatePill.addEventListener('click', () => openSettingsDrawer('date'));
settingsCloseBtn.addEventListener('click', closeSettingsDrawer);
settingsBackdrop.addEventListener('click', (e) => {
  if (e.target === settingsBackdrop) closeSettingsDrawer();
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !settingsBackdrop.hidden) {
    closeSettingsDrawer();
  }
});

let titleSaveTimer = null;
settingsTitleInput.addEventListener('input', () => {
  clearTimeout(titleSaveTimer);
  const val = settingsTitleInput.value.trim() || DEFAULT_TITLE;
  state.title = val;
  streakTitleText.textContent = val;
  titleSaveTimer = setTimeout(() => {
    saveStatePatch({ title: val });
    requestBadgeRefresh();
  }, 180);
});

settingsTitleInput.addEventListener('blur', () => {
  clearTimeout(titleSaveTimer);
  const val = settingsTitleInput.value.trim() || DEFAULT_TITLE;
  state.title = val;
  renderTitleUI();
  saveStatePatch({ title: val });
  requestBadgeRefresh();
});

function applyStartTime(newMs) {
  if (!Number.isFinite(newMs)) return;
  state.startTime = newMs;
  renderStreakNow();
  scheduleNextTick();
  renderSettingsControls();
  saveStatePatch({ startTime: newMs });
  requestBadgeRefresh();
}

function handleDateTimeChange() {
  const parsed = fromDateAndTimeValues(
    settingsDateInput.value,
    settingsTimeInput.value || '00:00'
  );
  if (parsed !== null) {
    applyStartTime(parsed);
  }
}

settingsDateInput.addEventListener('change', handleDateTimeChange);
settingsTimeInput.addEventListener('change', handleDateTimeChange);

settingsSecondsToggle.addEventListener('click', () => {
  const next = !state.showSeconds;
  state.showSeconds = next;
  renderSettingsControls();
  renderStreakNow();
  saveStatePatch({ showSeconds: next });
});

settingsPuzzlesToggle.addEventListener('click', () => {
  if (!state) return;
  setPuzzlesEnabled(!state.puzzlesEnabled);
});

settingsResetBtn.addEventListener('click', () => {
  if (!isResetConfirming) {
    isResetConfirming = true;
    settingsResetText.textContent = 'Click again to confirm';
    settingsResetBtn.classList.add('is-confirming');
    clearTimeout(resetConfirmTimer);
    resetConfirmTimer = setTimeout(clearResetConfirmation, 3500);
    return;
  }

  clearResetConfirmation();
  applyStartTime(Date.now());
});

// ---------------- Cross-tab Sync & Lifecycle ----------------

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && state) {
    renderStreakNow();
    scheduleNextTick();
  }
});

subscribeStateChanges((changes) => {
  if (!state) return;

  if (typeof changes.title === 'string') {
    state.title = changes.title.trim() || DEFAULT_TITLE;
    if (!isEditingInlineTitle) renderTitleUI();
  }

  if (Number.isFinite(changes.startTime)) {
    state.startTime = changes.startTime;
    renderStreakNow();
    scheduleNextTick();
    renderSettingsControls();
  }

  if (typeof changes.showSeconds === 'boolean') {
    state.showSeconds = changes.showSeconds;
    renderStreakNow();
    renderSettingsControls();
  }

  if (typeof changes.puzzlesEnabled === 'boolean') {
    state.puzzlesEnabled = changes.puzzlesEnabled;
    renderPuzzlesVisibility();
  }

  if (Array.isArray(changes.shortcuts)) {
    state.shortcuts = changes.shortcuts;
    shortcutsCtrl.setShortcuts(changes.shortcuts);
  }

  if (
    changes.puzzleMode ||
    changes.tablesRange ||
    changes.quickMathDifficulty ||
    changes.puzzleStats ||
    changes.tableWeights
  ) {
    if (changes.puzzleMode) state.puzzleMode = changes.puzzleMode;
    if (changes.tablesRange) state.tablesRange = changes.tablesRange;
    if (changes.quickMathDifficulty) state.quickMathDifficulty = changes.quickMathDifficulty;
    if (changes.puzzleStats) state.puzzleStats = changes.puzzleStats;
    if (changes.tableWeights) state.tableWeights = changes.tableWeights;
    puzzlesCtrl.applyExternalChanges(changes);
  }
});

// ---------------- Bootstrap (NEVER steals focus from address bar) ----------------

async function bootstrap() {
  state = await loadState();

  renderTitleUI();
  renderPuzzlesVisibility();
  renderSettingsControls();
  shortcutsCtrl.setShortcuts(state.shortcuts);
  puzzlesCtrl.init(state);

  renderStreakNow();
  scheduleNextTick();
  requestBadgeRefresh();

  appShell.classList.add('is-ready');
}

bootstrap();
