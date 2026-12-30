/**
 * Brain Reps puzzle engine & UI controller.
 * Four modes:
 *   1. Tables     (2–12, 12–25, 2–25 multiplication with adaptive missed-pair repetition)
 *   2. Quick Math (Easy, Medium, Hard mixed arithmetic + squares)
 *   3. Digits     (Flash recall starting at 5 digits, scaling up as recalled)
 *   4. Grid       (Spatial flash recall starting on 3×3, scaling cleanly to 4×4)
 *
 * Strictly never steals focus from Chrome's address bar on page load.
 */

import { getLocalDateKey } from './streak-core.js';

// ---------------- Pure Puzzle Generators & Algorithms ----------------

function randInt(min, max, rng = Math.random) {
  return min + Math.floor(rng() * (max - min + 1));
}

function pickOne(arr, rng = Math.random) {
  return arr[Math.floor(rng() * arr.length)];
}

export function makePairKey(a, b) {
  return `${Math.min(a, b)}x${Math.max(a, b)}`;
}

export function parseTablesRange(rangeKey) {
  if (rangeKey === '12-25') {
    return { minA: 12, maxA: 25, minB: 2, maxB: 12 };
  }
  if (rangeKey === '2-25') {
    return { minA: 2, maxA: 25, minB: 2, maxB: 12 };
  }
  return { minA: 2, maxA: 12, minB: 2, maxB: 12 };
}

export function updateTableWeights(weights = {}, a, b, isCorrect) {
  const key = makePairKey(a, b);
  const next = { ...weights };
  const current = Number.isFinite(next[key]) ? next[key] : 1;

  if (isCorrect) {
    const decayed = current - 2;
    if (decayed <= 1) {
      delete next[key];
    } else {
      next[key] = decayed;
    }
  } else {
    next[key] = Math.min(25, current + 6);
  }
  return next;
}

export function pickTablePair(rangeKey, weights = {}, options = {}) {
  const { lastKey = '', duePair = null, rng = Math.random } = options;
  const { minA, maxA, minB, maxB } = parseTablesRange(rangeKey);

  // If a missed pair is due from the short-term spaced queue and fits the active range
  if (
    duePair &&
    duePair.a >= minA &&
    duePair.a <= maxA &&
    duePair.b >= minB &&
    duePair.b <= maxB
  ) {
    const dueKey = makePairKey(duePair.a, duePair.b);
    if (dueKey !== lastKey) {
      return {
        a: duePair.a,
        b: duePair.b,
        answer: duePair.a * duePair.b,
        key: dueKey,
        isReview: true,
      };
    }
  }

  const candidates = [];
  let totalWeight = 0;

  for (let a = minA; a <= maxA; a += 1) {
    for (let b = minB; b <= maxB; b += 1) {
      const key = makePairKey(a, b);
      if (key === lastKey) continue;
      const w = Number.isFinite(weights[key]) && weights[key] > 1 ? weights[key] : 1;
      candidates.push({ a, b, key, w });
      totalWeight += w;
    }
  }

  let threshold = rng() * totalWeight;
  let chosen = candidates[candidates.length - 1];
  for (const item of candidates) {
    threshold -= item.w;
    if (threshold <= 0) {
      chosen = item;
      break;
    }
  }

  return {
    a: chosen.a,
    b: chosen.b,
    answer: chosen.a * chosen.b,
    key: chosen.key,
    isReview: chosen.w > 1,
  };
}

export function generateQuickMath(difficulty = 'easy', rng = Math.random, lastPrompt = '') {
  const buildOne = () => {
    if (difficulty === 'easy') {
      const type = pickOne(['add', 'sub', 'mul', 'div', 'sq'], rng);
      if (type === 'add') {
        const a = randInt(12, 68, rng);
        const b = randInt(7, 39, rng);
        return { prompt: `${a} + ${b}`, answer: a + b, category: 'add' };
      }
      if (type === 'sub') {
        const a = randInt(25, 95, rng);
        const b = randInt(8, a - 5, rng);
        return { prompt: `${a} − ${b}`, answer: a - b, category: 'sub' };
      }
      if (type === 'mul') {
        const a = randInt(3, 12, rng);
        const b = randInt(2, 9, rng);
        return { prompt: `${a} × ${b}`, answer: a * b, category: 'mul' };
      }
      if (type === 'div') {
        const divisor = randInt(2, 9, rng);
        const quotient = randInt(3, 12, rng);
        return { prompt: `${divisor * quotient} ÷ ${divisor}`, answer: quotient, category: 'div' };
      }
      const n = randInt(3, 12, rng);
      return { prompt: `${n}²`, answer: n * n, category: 'sq' };
    }

    if (difficulty === 'medium') {
      const type = pickOne(['add', 'sub', 'mul', 'div', 'sq', 'mix'], rng);
      if (type === 'add') {
        const a = randInt(48, 260, rng);
        const b = randInt(27, 145, rng);
        return { prompt: `${a} + ${b}`, answer: a + b, category: 'add' };
      }
      if (type === 'sub') {
        const a = randInt(95, 320, rng);
        const b = randInt(32, a - 12, rng);
        return { prompt: `${a} − ${b}`, answer: a - b, category: 'sub' };
      }
      if (type === 'mul') {
        const a = randInt(11, 19, rng);
        const b = randInt(3, 12, rng);
        return { prompt: `${a} × ${b}`, answer: a * b, category: 'mul' };
      }
      if (type === 'div') {
        const divisor = randInt(4, 14, rng);
        const quotient = randInt(7, 19, rng);
        return { prompt: `${divisor * quotient} ÷ ${divisor}`, answer: quotient, category: 'div' };
      }
      if (type === 'sq') {
        const n = randInt(11, 25, rng);
        return { prompt: `${n}²`, answer: n * n, category: 'sq' };
      }
      const a = randInt(6, 14, rng);
      const b = randInt(3, 9, rng);
      const c = randInt(7, 29, rng);
      return { prompt: `${a} × ${b} + ${c}`, answer: a * b + c, category: 'mix' };
    }

    // Hard
    const type = pickOne(['add', 'sub', 'mul', 'div', 'sq', 'mix'], rng);
    if (type === 'add') {
      const a = randInt(185, 780, rng);
      const b = randInt(145, 690, rng);
      return { prompt: `${a} + ${b}`, answer: a + b, category: 'add' };
    }
    if (type === 'sub') {
      const a = randInt(350, 960, rng);
      const b = randInt(135, a - 45, rng);
      return { prompt: `${a} − ${b}`, answer: a - b, category: 'sub' };
    }
    if (type === 'mul') {
      const a = randInt(13, 34, rng);
      const b = randInt(12, 23, rng);
      return { prompt: `${a} × ${b}`, answer: a * b, category: 'mul' };
    }
    if (type === 'div') {
      const divisor = randInt(11, 24, rng);
      const quotient = randInt(11, 29, rng);
      return { prompt: `${divisor * quotient} ÷ ${divisor}`, answer: quotient, category: 'div' };
    }
    if (type === 'sq') {
      const n = randInt(16, 35, rng);
      return { prompt: `${n}²`, answer: n * n, category: 'sq' };
    }
    if (rng() < 0.5) {
      const a = randInt(11, 19, rng);
      const b = randInt(6, 12, rng);
      const c = randInt(15, 58, rng);
      return { prompt: `${a} × ${b} − ${c}`, answer: a * b - c, category: 'mix' };
    }
    const n = randInt(11, 21, rng);
    const c = randInt(18, 65, rng);
    return { prompt: `${n}² + ${c}`, answer: n * n + c, category: 'mix' };
  };

  let q = buildOne();
  for (let tries = 0; tries < 8 && q.prompt === lastPrompt; tries += 1) {
    q = buildOne();
  }
  return q;
}

export function generateDigitsSequence(length = 5, rng = Math.random) {
  const safeLen = Math.max(5, Math.min(18, Math.floor(length)));
  let result = '';
  for (let i = 0; i < safeLen; i += 1) {
    let digit;
    for (let attempt = 0; attempt < 6; attempt += 1) {
      digit = i === 0 ? randInt(1, 9, rng) : randInt(0, 9, rng);
      // Avoid 3 identical consecutive digits
      if (i >= 2 && result[i - 1] === String(digit) && result[i - 2] === String(digit)) {
        continue;
      }
      break;
    }
    result += String(digit);
  }
  return result;
}

export function getDigitsFlashDurationMs(length) {
  return Math.min(4500, 1250 + Math.max(0, length - 5) * 360);
}

export function getGridConfig(level = 1) {
  const lv = Math.max(1, Math.floor(level));
  if (lv === 1) return { level: 1, size: 3, targets: 3, flashMs: 1200 };
  if (lv === 2) return { level: 2, size: 3, targets: 4, flashMs: 1350 };
  if (lv === 3) return { level: 3, size: 3, targets: 5, flashMs: 1500 };
  // Scales cleanly to 4×4 from level 4 onward
  const targets = Math.min(11, lv + 1);
  const flashMs = Math.min(2600, 1550 + (lv - 4) * 165);
  return { level: lv, size: 4, targets, flashMs };
}

export function generateGridTargets(size, count, rng = Math.random) {
  const total = size * size;
  const indices = Array.from({ length: total }, (_, idx) => idx);
  for (let i = total - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }
  return indices.slice(0, Math.min(count, total)).sort((a, b) => a - b);
}

export function applyPuzzleOutcome(stats, isCorrect, extra = {}, nowMs = Date.now()) {
  const today = getLocalDateKey(nowMs);
  const sameDay = stats && stats.dateKey === today;
  const baseSolved = sameDay && Number.isFinite(stats.todaySolved) ? stats.todaySolved : 0;
  const baseStreak = stats && Number.isFinite(stats.streak) ? stats.streak : 0;
  const baseBestStreak = stats && Number.isFinite(stats.bestStreak) ? stats.bestStreak : 0;
  const baseBestDigits = stats && Number.isFinite(stats.bestDigits) ? stats.bestDigits : 5;
  const baseBestGrid = stats && Number.isFinite(stats.bestGridLevel) ? stats.bestGridLevel : 1;

  const nextStreak = isCorrect ? baseStreak + 1 : 0;
  const nextSolved = isCorrect ? baseSolved + 1 : baseSolved;

  return {
    dateKey: today,
    todaySolved: nextSolved,
    streak: nextStreak,
    bestStreak: Math.max(baseBestStreak, nextStreak),
    bestDigits: Math.max(baseBestDigits, extra.digitsRecalled || 5),
    bestGridLevel: Math.max(baseBestGrid, extra.gridLevelCleared || 1),
  };
}

// ---------------- UI Controller ----------------

export function createPuzzlesController({
  panelEl,
  todayCountEl,
  streakCountEl,
  bestValueEl,
  tabButtons,
  bodyEl,
  onStatePatch,
}) {
  let activeMode = 'tables';
  let tablesRange = '2-12';
  let quickMathDifficulty = 'easy';
  let tableWeights = {};
  let stats = {
    dateKey: getLocalDateKey(),
    todaySolved: 0,
    streak: 0,
    bestStreak: 0,
    bestDigits: 5,
    bestGridLevel: 1,
  };

  // Mode runtime state (in-memory)
  let currentTableQ = null;
  let missQueue = []; // [{ a, b, cooldown }]
  let currentMathQ = null;

  let digitsLength = 5;
  let digitsPhase = 'idle'; // idle | showing | input | result
  let digitsTarget = '';
  let digitsEntered = '';
  let digitsLastCorrect = false;

  let gridLevel = 1;
  let gridRoundSize = 3;
  let gridPhase = 'idle'; // idle | showing | input | result
  let gridTargets = new Set();
  let gridFound = new Set();
  let gridWrongTile = null;
  let gridLastCorrect = false;

  let activeTimers = [];

  function clearTimers() {
    for (const id of activeTimers) {
      clearTimeout(id);
    }
    activeTimers = [];
  }

  function later(fn, ms) {
    const id = setTimeout(() => {
      activeTimers = activeTimers.filter((t) => t !== id);
      fn();
    }, ms);
    activeTimers.push(id);
    return id;
  }

  function renderStatsHeader() {
    const today = getLocalDateKey();
    const solved = stats.dateKey === today ? stats.todaySolved : 0;
    todayCountEl.textContent = String(solved);
    streakCountEl.textContent = String(stats.streak || 0);
    if (bestValueEl) {
      if (activeMode === 'digits') {
        bestValueEl.textContent = `${stats.bestDigits || 5}d`;
      } else if (activeMode === 'grid') {
        bestValueEl.textContent = `Lv ${stats.bestGridLevel || 1}`;
      } else {
        bestValueEl.textContent = String(stats.bestStreak || 0);
      }
    }
  }

  function renderTabs() {
    tabButtons.forEach((btn) => {
      const isCurrent = btn.dataset.mode === activeMode;
      btn.classList.toggle('is-active', isCurrent);
      btn.setAttribute('aria-selected', String(isCurrent));
    });
  }

  function recordOutcome(isCorrect, extra = {}) {
    stats = applyPuzzleOutcome(stats, isCorrect, extra, Date.now());
    renderStatsHeader();
    onStatePatch({ puzzleStats: stats });
  }

  // ---- Mode 1: Tables ----
  function nextTableQuestion() {
    // Decrement cooldowns in missQueue
    missQueue.forEach((item) => {
      item.cooldown = Math.max(0, item.cooldown - 1);
    });
    const dueIdx = missQueue.findIndex((item) => item.cooldown === 0);
    let duePair = null;
    if (dueIdx !== -1) {
      const candidate = missQueue[dueIdx];
      const { minA, maxA, minB, maxB } = parseTablesRange(tablesRange);
      if (
        candidate.a >= minA &&
        candidate.a <= maxA &&
        candidate.b >= minB &&
        candidate.b <= maxB
      ) {
        duePair = candidate;
        missQueue.splice(dueIdx, 1);
      }
    }

    currentTableQ = pickTablePair(tablesRange, tableWeights, {
      lastKey: currentTableQ ? currentTableQ.key : '',
      duePair,
    });
  }

  function countMissedInRange() {
    const { minA, maxA, minB, maxB } = parseTablesRange(tablesRange);
    const seen = new Set();
    let count = 0;
    for (let a = minA; a <= maxA; a += 1) {
      for (let b = minB; b <= maxB; b += 1) {
        const key = makePairKey(a, b);
        if (seen.has(key)) continue;
        seen.add(key);
        if ((tableWeights[key] || 1) > 1) count += 1;
      }
    }
    return count;
  }

  function renderTables(shouldFocusInput = false) {
    if (!currentTableQ) nextTableQuestion();
    const q = currentTableQ;
    const missedCount = countMissedInRange();

    bodyEl.innerHTML = '';

    const controls = document.createElement('div');
    controls.className = 'puzzle-subbar';

    const pillGroup = document.createElement('div');
    pillGroup.className = 'pill-group';
    [
      { id: '2-12', label: '2–12' },
      { id: '12-25', label: '12–25' },
      { id: '2-25', label: '2–25' },
    ].forEach(({ id, label }) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = id === tablesRange ? 'sub-pill is-active' : 'sub-pill';
      btn.textContent = label;
      btn.addEventListener('click', () => {
        if (tablesRange === id) return;
        clearTimers();
        tablesRange = id;
        currentTableQ = null;
        onStatePatch({ tablesRange });
        renderTables(true);
      });
      pillGroup.appendChild(btn);
    });
    controls.appendChild(pillGroup);

    const stage = document.createElement('div');
    stage.className = 'math-stage';

    const promptBox = document.createElement('div');
    promptBox.className = 'prompt-box';

    const tag = document.createElement('span');
    tag.className = q.isReview ? 'prompt-tag is-review' : 'prompt-tag';
    tag.textContent = q.isReview ? 'REVIEW' : 'TABLES';

    const promptEl = document.createElement('div');
    promptEl.className = 'math-prompt';
    promptEl.textContent = `${q.a} × ${q.b}`;

    promptBox.appendChild(tag);
    promptBox.appendChild(promptEl);

    const form = document.createElement('form');
    form.className = 'answer-row';
    form.autocomplete = 'off';

    const input = document.createElement('input');
    input.type = 'text';
    input.inputMode = 'numeric';
    input.className = 'answer-input';
    input.placeholder = 'Answer';
    input.setAttribute('aria-label', `What is ${q.a} times ${q.b}`);
    input.autocomplete = 'off';
    input.spellcheck = false;

    const submitBtn = document.createElement('button');
    submitBtn.type = 'submit';
    submitBtn.className = 'btn-primary puzzle-submit-btn';
    submitBtn.textContent = 'Check';

    form.appendChild(input);
    form.appendChild(submitBtn);

    const footerRow = document.createElement('div');
    footerRow.className = 'puzzle-footer-row';

    const feedback = document.createElement('span');
    feedback.className = 'puzzle-footer-hint';
    feedback.setAttribute('aria-live', 'polite');
    feedback.textContent =
      missedCount > 0 ? `${missedCount} missed in review` : 'Missed pairs repeat more';

    const skipBtn = document.createElement('button');
    skipBtn.type = 'button';
    skipBtn.className = 'skip-btn';
    skipBtn.textContent = 'Skip →';
    skipBtn.addEventListener('click', () => {
      clearTimers();
      nextTableQuestion();
      renderTables(true);
    });

    footerRow.appendChild(feedback);
    footerRow.appendChild(skipBtn);

    let locked = false;
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (locked) {
        clearTimers();
        nextTableQuestion();
        renderTables(true);
        return;
      }

      const raw = input.value.trim();
      if (!raw) return;
      const parsed = Number(raw);
      if (!Number.isFinite(parsed)) {
        feedback.textContent = 'Enter a number';
        feedback.className = 'puzzle-footer-hint is-error';
        return;
      }

      locked = true;
      const isCorrect = parsed === q.answer;
      tableWeights = updateTableWeights(tableWeights, q.a, q.b, isCorrect);
      onStatePatch({ tableWeights });
      recordOutcome(isCorrect);

      if (isCorrect) {
        input.classList.add('is-correct');
        feedback.textContent = 'Correct!';
        feedback.className = 'puzzle-footer-hint is-correct';
        later(() => {
          nextTableQuestion();
          renderTables(true);
        }, 360);
      } else {
        input.classList.add('is-error');
        feedback.textContent = `${q.a} × ${q.b} = ${q.answer}`;
        feedback.className = 'puzzle-footer-hint is-error';
        // Schedule this missed pair to return after 2 other questions
        missQueue = missQueue.filter((m) => makePairKey(m.a, m.b) !== q.key);
        missQueue.push({ a: q.a, b: q.b, cooldown: 2 });
        later(() => {
          nextTableQuestion();
          renderTables(true);
        }, 1150);
      }
    });

    stage.appendChild(promptBox);
    stage.appendChild(form);
    stage.appendChild(footerRow);

    bodyEl.appendChild(controls);
    bodyEl.appendChild(stage);

    if (shouldFocusInput) {
      input.focus();
    }
  }

  // ---- Mode 2: Quick Math ----
  function nextMathQuestion() {
    currentMathQ = generateQuickMath(
      quickMathDifficulty,
      Math.random,
      currentMathQ ? currentMathQ.prompt : ''
    );
  }

  const CATEGORY_LABELS = {
    add: 'ADDITION',
    sub: 'SUBTRACTION',
    mul: 'MULTIPLY',
    div: 'DIVISION',
    sq: 'SQUARES',
    mix: 'MIXED',
  };

  function renderQuickMath(shouldFocusInput = false) {
    if (!currentMathQ) nextMathQuestion();
    const q = currentMathQ;

    bodyEl.innerHTML = '';

    const controls = document.createElement('div');
    controls.className = 'puzzle-subbar';

    const pillGroup = document.createElement('div');
    pillGroup.className = 'pill-group';
    [
      { id: 'easy', label: 'Easy' },
      { id: 'medium', label: 'Medium' },
      { id: 'hard', label: 'Hard' },
    ].forEach(({ id, label }) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = id === quickMathDifficulty ? 'sub-pill is-active' : 'sub-pill';
      btn.textContent = label;
      btn.addEventListener('click', () => {
        if (quickMathDifficulty === id) return;
        clearTimers();
        quickMathDifficulty = id;
        currentMathQ = null;
        onStatePatch({ quickMathDifficulty });
        renderQuickMath(true);
      });
      pillGroup.appendChild(btn);
    });
    controls.appendChild(pillGroup);

    const stage = document.createElement('div');
    stage.className = 'math-stage';

    const promptBox = document.createElement('div');
    promptBox.className = 'prompt-box';

    const tag = document.createElement('span');
    tag.className = 'prompt-tag';
    tag.textContent = CATEGORY_LABELS[q.category] || 'MATH';

    const promptEl = document.createElement('div');
    promptEl.className = 'math-prompt';
    promptEl.textContent = q.prompt;

    promptBox.appendChild(tag);
    promptBox.appendChild(promptEl);

    const form = document.createElement('form');
    form.className = 'answer-row';
    form.autocomplete = 'off';

    const input = document.createElement('input');
    input.type = 'text';
    input.inputMode = 'numeric';
    input.className = 'answer-input';
    input.placeholder = 'Answer';
    input.setAttribute('aria-label', `Solve ${q.prompt}`);
    input.autocomplete = 'off';
    input.spellcheck = false;

    const submitBtn = document.createElement('button');
    submitBtn.type = 'submit';
    submitBtn.className = 'btn-primary puzzle-submit-btn';
    submitBtn.textContent = 'Check';

    form.appendChild(input);
    form.appendChild(submitBtn);

    const footerRow = document.createElement('div');
    footerRow.className = 'puzzle-footer-row';

    const feedback = document.createElement('span');
    feedback.className = 'puzzle-footer-hint';
    feedback.setAttribute('aria-live', 'polite');
    feedback.textContent = '+, −, ×, ÷ & squares';

    const skipBtn = document.createElement('button');
    skipBtn.type = 'button';
    skipBtn.className = 'skip-btn';
    skipBtn.textContent = 'Skip →';
    skipBtn.addEventListener('click', () => {
      clearTimers();
      nextMathQuestion();
      renderQuickMath(true);
    });

    footerRow.appendChild(feedback);
    footerRow.appendChild(skipBtn);

    let locked = false;
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (locked) {
        clearTimers();
        nextMathQuestion();
        renderQuickMath(true);
        return;
      }

      const raw = input.value.trim();
      if (!raw) return;
      const parsed = Number(raw);
      if (!Number.isFinite(parsed)) {
        feedback.textContent = 'Enter a number';
        feedback.className = 'puzzle-footer-hint is-error';
        return;
      }

      locked = true;
      const isCorrect = parsed === q.answer;
      recordOutcome(isCorrect);

      if (isCorrect) {
        input.classList.add('is-correct');
        feedback.textContent = 'Correct!';
        feedback.className = 'puzzle-footer-hint is-correct';
        later(() => {
          nextMathQuestion();
          renderQuickMath(true);
        }, 360);
      } else {
        input.classList.add('is-error');
        feedback.textContent = `${q.prompt} = ${q.answer}`;
        feedback.className = 'puzzle-footer-hint is-error';
        later(() => {
          nextMathQuestion();
          renderQuickMath(true);
        }, 1200);
      }
    });

    stage.appendChild(promptBox);
    stage.appendChild(form);
    stage.appendChild(footerRow);

    bodyEl.appendChild(controls);
    bodyEl.appendChild(stage);

    if (shouldFocusInput) {
      input.focus();
    }
  }

  // ---- Mode 3: Digits Flash Memory ----
  function startDigitsRound() {
    clearTimers();
    digitsTarget = generateDigitsSequence(digitsLength);
    digitsEntered = '';
    digitsPhase = 'showing';
    renderDigits(false);

    const flashMs = getDigitsFlashDurationMs(digitsLength);
    later(() => {
      if (activeMode !== 'digits' || digitsPhase !== 'showing') return;
      digitsPhase = 'input';
      renderDigits(true);
    }, flashMs);
  }

  function renderDigits(shouldFocus = false) {
    bodyEl.innerHTML = '';

    const subbar = document.createElement('div');
    subbar.className = 'puzzle-subbar';

    const levelBadge = document.createElement('span');
    levelBadge.className = 'level-chip';
    levelBadge.textContent = `${digitsLength} digits`;

    const bestHint = document.createElement('span');
    bestHint.className = 'puzzle-meta-hint';
    bestHint.textContent = `Best: ${stats.bestDigits || 5}`;

    subbar.appendChild(levelBadge);
    subbar.appendChild(bestHint);
    bodyEl.appendChild(subbar);

    const stage = document.createElement('div');
    stage.className = 'memory-stage';

    if (digitsPhase === 'idle') {
      const box = document.createElement('div');
      box.className = 'prompt-box';

      const desc = document.createElement('div');
      desc.className = 'memory-caption';
      desc.textContent = `Memorize a ${digitsLength}-digit number flashed briefly.`;

      box.appendChild(desc);

      const startBtn = document.createElement('button');
      startBtn.type = 'button';
      startBtn.className = 'btn-primary memory-action-btn';
      startBtn.textContent = 'Flash Number';
      startBtn.addEventListener('click', startDigitsRound);

      stage.appendChild(box);
      stage.appendChild(startBtn);
      bodyEl.appendChild(stage);
      if (shouldFocus) startBtn.focus();
      return;
    }

    if (digitsPhase === 'showing') {
      const flashMs = getDigitsFlashDurationMs(digitsLength);
      const box = document.createElement('div');
      box.className = 'prompt-box';

      const display = document.createElement('div');
      display.className = 'digits-flash';
      display.textContent = digitsTarget;

      const barTrack = document.createElement('div');
      barTrack.className = 'flash-bar-track';
      const barFill = document.createElement('div');
      barFill.className = 'flash-bar-fill';
      barFill.style.animationDuration = `${flashMs}ms`;
      barTrack.appendChild(barFill);

      const cap = document.createElement('div');
      cap.className = 'memory-subcaption';
      cap.textContent = 'Remember these digits…';

      box.appendChild(display);
      box.appendChild(barTrack);
      stage.appendChild(box);
      stage.appendChild(cap);
      bodyEl.appendChild(stage);
      return;
    }

    if (digitsPhase === 'input') {
      const cap = document.createElement('div');
      cap.className = 'memory-caption';
      cap.textContent = `Type the ${digitsTarget.length} digits`;

      const form = document.createElement('form');
      form.className = 'answer-row';
      form.autocomplete = 'off';

      const input = document.createElement('input');
      input.type = 'text';
      input.inputMode = 'numeric';
      input.className = 'answer-input digits-input';
      input.placeholder = '•'.repeat(Math.min(digitsTarget.length, 10));
      input.setAttribute('aria-label', 'Recall the flashed digits');
      input.autocomplete = 'off';
      input.spellcheck = false;

      const btn = document.createElement('button');
      btn.type = 'submit';
      btn.className = 'btn-primary puzzle-submit-btn';
      btn.textContent = 'Check';

      form.appendChild(input);
      form.appendChild(btn);

      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const cleaned = input.value.replace(/\s+/g, '');
        if (!cleaned) return;
        digitsEntered = cleaned;
        digitsLastCorrect = cleaned === digitsTarget;

        if (digitsLastCorrect) {
          recordOutcome(true, { digitsRecalled: digitsTarget.length });
          digitsLength = Math.min(18, digitsLength + 1);
        } else {
          recordOutcome(false);
          digitsLength = Math.max(5, digitsLength - 1);
        }

        digitsPhase = 'result';
        renderDigits(true);
      });

      stage.appendChild(cap);
      stage.appendChild(form);
      bodyEl.appendChild(stage);

      if (shouldFocus) {
        input.focus();
      }
      return;
    }

    // result phase
    const status = document.createElement('div');
    status.className = digitsLastCorrect
      ? 'puzzle-feedback is-correct'
      : 'puzzle-feedback is-error';
    status.textContent = digitsLastCorrect
      ? `Spot on! Scaling up to ${digitsLength} digits`
      : 'Not quite — try the next one';

    const compare = document.createElement('div');
    compare.className = 'digits-compare';

    const targetRow = document.createElement('div');
    targetRow.className = 'digits-compare-row';
    targetRow.innerHTML = '<span class="digits-compare-label">Target</span>';
    const targetVal = document.createElement('span');
    targetVal.className = 'digits-compare-value';
    targetVal.textContent = digitsTarget;
    targetRow.appendChild(targetVal);
    compare.appendChild(targetRow);

    if (!digitsLastCorrect) {
      const yoursRow = document.createElement('div');
      yoursRow.className = 'digits-compare-row';
      yoursRow.innerHTML = '<span class="digits-compare-label">Yours</span>';
      const yoursVal = document.createElement('span');
      yoursVal.className = 'digits-compare-value';

      for (let i = 0; i < digitsEntered.length; i += 1) {
        const ch = document.createElement('span');
        ch.textContent = digitsEntered[i];
        ch.className = digitsEntered[i] === digitsTarget[i] ? 'digit-ok' : 'digit-miss';
        yoursVal.appendChild(ch);
      }
      yoursRow.appendChild(yoursVal);
      compare.appendChild(yoursRow);
    }

    const nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'btn-primary memory-action-btn';
    nextBtn.textContent = digitsLastCorrect
      ? `Next (${digitsLength} digits)`
      : `Try Again (${digitsLength} digits)`;
    nextBtn.addEventListener('click', startDigitsRound);

    stage.appendChild(status);
    stage.appendChild(compare);
    stage.appendChild(nextBtn);
    bodyEl.appendChild(stage);

    if (shouldFocus) nextBtn.focus();
  }

  // ---- Mode 4: Grid Spatial Memory ----
  function startGridRound() {
    clearTimers();
    const cfg = getGridConfig(gridLevel);
    gridRoundSize = cfg.size;
    gridTargets = new Set(generateGridTargets(cfg.size, cfg.targets));
    gridFound = new Set();
    gridWrongTile = null;
    gridPhase = 'showing';
    renderGrid(false);

    later(() => {
      if (activeMode !== 'grid' || gridPhase !== 'showing') return;
      gridPhase = 'input';
      renderGrid(false);
    }, cfg.flashMs);
  }

  function handleGridTileClick(idx) {
    if (gridPhase !== 'input') return;
    if (gridFound.has(idx)) return;

    if (gridTargets.has(idx)) {
      gridFound.add(idx);
      if (gridFound.size === gridTargets.size) {
        gridLastCorrect = true;
        gridPhase = 'result';
        const clearedLevel = gridLevel;
        gridLevel += 1;
        recordOutcome(true, { gridLevelCleared: clearedLevel });
        renderGrid(true);
      } else {
        renderGrid(false);
      }
    } else {
      gridWrongTile = idx;
      gridLastCorrect = false;
      gridPhase = 'result';
      gridLevel = Math.max(1, gridLevel - 1);
      recordOutcome(false);
      renderGrid(true);
    }
  }

  function renderGrid(shouldFocusNext = false) {
    const cfg = getGridConfig(gridLevel);
    const displaySize = gridPhase === 'idle' ? cfg.size : gridRoundSize;
    const nextCfg = getGridConfig(gridLevel);

    bodyEl.innerHTML = '';

    const subbar = document.createElement('div');
    subbar.className = 'puzzle-subbar';

    const levelBadge = document.createElement('span');
    levelBadge.className = 'level-chip';
    levelBadge.textContent =
      gridPhase === 'idle' || gridPhase === 'result'
        ? `${nextCfg.size}×${nextCfg.size} · ${nextCfg.targets} tiles`
        : `${cfg.size}×${cfg.size} · ${cfg.targets} tiles`;

    const bestHint = document.createElement('span');
    bestHint.className = 'puzzle-meta-hint';
    bestHint.textContent = `Best: Lv ${stats.bestGridLevel || 1}`;

    subbar.appendChild(levelBadge);
    subbar.appendChild(bestHint);
    bodyEl.appendChild(subbar);

    const stage = document.createElement('div');
    stage.className = 'grid-stage';

    const board = document.createElement('div');
    board.className = `memory-grid grid-${displaySize}`;
    board.setAttribute('role', 'group');
    board.setAttribute('aria-label', `${displaySize} by ${displaySize} memory grid`);

    const totalTiles = displaySize * displaySize;
    for (let i = 0; i < totalTiles; i += 1) {
      const tile = document.createElement('button');
      tile.type = 'button';
      tile.className = 'grid-tile';
      tile.setAttribute('aria-label', `Tile ${i + 1}`);

      if (gridPhase === 'showing' && gridTargets.has(i)) {
        tile.classList.add('is-flashing');
      } else if (gridPhase === 'input') {
        tile.classList.add('is-interactive');
        if (gridFound.has(i)) {
          tile.classList.add('is-hit');
        }
        tile.addEventListener('click', () => handleGridTileClick(i));
      } else if (gridPhase === 'result') {
        if (gridFound.has(i)) {
          tile.classList.add('is-hit');
        } else if (i === gridWrongTile) {
          tile.classList.add('is-wrong');
        } else if (gridTargets.has(i)) {
          tile.classList.add('is-missed');
        }
      }

      if (gridPhase !== 'input') {
        tile.disabled = true;
      }

      board.appendChild(tile);
    }

    stage.appendChild(board);

    const footer = document.createElement('div');
    footer.className = 'grid-footer';

    if (gridPhase === 'idle') {
      const startBtn = document.createElement('button');
      startBtn.type = 'button';
      startBtn.className = 'btn-primary memory-action-btn';
      startBtn.textContent = 'Start Grid';
      startBtn.addEventListener('click', startGridRound);
      footer.appendChild(startBtn);
    } else if (gridPhase === 'showing') {
      const barTrack = document.createElement('div');
      barTrack.className = 'flash-bar-track grid-flash-bar';
      const barFill = document.createElement('div');
      barFill.className = 'flash-bar-fill';
      barFill.style.animationDuration = `${cfg.flashMs}ms`;
      barTrack.appendChild(barFill);
      footer.appendChild(barTrack);
    } else if (gridPhase === 'input') {
      const remaining = gridTargets.size - gridFound.size;
      const hint = document.createElement('span');
      hint.className = 'memory-subcaption';
      hint.textContent = `Click ${remaining} more ${remaining === 1 ? 'tile' : 'tiles'}`;
      footer.appendChild(hint);
    } else {
      const msg = document.createElement('span');
      msg.className = gridLastCorrect
        ? 'puzzle-feedback is-correct grid-status'
        : 'puzzle-feedback is-error grid-status';
      msg.textContent = gridLastCorrect
        ? nextCfg.size === 4 && displaySize === 3
          ? 'Cleared! Scaling up to 4×4'
          : 'Cleared!'
        : 'Missed a tile';

      const nextBtn = document.createElement('button');
      nextBtn.type = 'button';
      nextBtn.className = 'btn-primary memory-action-btn';
      nextBtn.textContent = gridLastCorrect
        ? `Next (${nextCfg.size}×${nextCfg.size})`
        : `Try Again (${nextCfg.size}×${nextCfg.size})`;
      nextBtn.addEventListener('click', startGridRound);

      footer.appendChild(msg);
      footer.appendChild(nextBtn);
      if (shouldFocusNext) {
        requestAnimationFrame(() => nextBtn.focus());
      }
    }

    stage.appendChild(footer);
    bodyEl.appendChild(stage);
  }

  function renderActiveMode(shouldFocus = false) {
    renderTabs();
    renderStatsHeader();
    if (activeMode === 'tables') {
      renderTables(shouldFocus);
    } else if (activeMode === 'quickmath') {
      renderQuickMath(shouldFocus);
    } else if (activeMode === 'digits') {
      renderDigits(shouldFocus);
    } else if (activeMode === 'grid') {
      renderGrid(shouldFocus);
    }
  }

  // Bind mode tab clicks
  tabButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextMode = btn.dataset.mode;
      if (!nextMode || nextMode === activeMode) return;
      clearTimers();
      activeMode = nextMode;
      // Reset transient flash states when switching away and back
      if (digitsPhase === 'showing') digitsPhase = 'idle';
      if (gridPhase === 'showing') gridPhase = 'idle';
      onStatePatch({ puzzleMode: activeMode });
      renderActiveMode(true);
    });
  });

  return {
    /**
     * Hydrates initial state on page load. Strictly NEVER calls .focus().
     */
    init(state) {
      activeMode = state.puzzleMode || 'tables';
      tablesRange = state.tablesRange || '2-12';
      quickMathDifficulty = state.quickMathDifficulty || 'easy';
      tableWeights = state.tableWeights ? { ...state.tableWeights } : {};
      stats = { ...state.puzzleStats };
      currentTableQ = null;
      currentMathQ = null;
      digitsLength = 5;
      digitsPhase = 'idle';
      gridLevel = 1;
      gridRoundSize = 3;
      gridPhase = 'idle';
      renderActiveMode(false);
    },

    /**
     * Applies cross-tab storage updates without stealing focus or disrupting active input.
     */
    applyExternalChanges(changes) {
      let statsUpdated = false;
      let modeOrConfigUpdated = false;

      if (changes.puzzleStats) {
        stats = { ...changes.puzzleStats };
        statsUpdated = true;
      }
      if (changes.tableWeights) {
        tableWeights = { ...changes.tableWeights };
      }
      if (changes.puzzleMode && changes.puzzleMode !== activeMode) {
        clearTimers();
        activeMode = changes.puzzleMode;
        if (digitsPhase === 'showing') digitsPhase = 'idle';
        if (gridPhase === 'showing') gridPhase = 'idle';
        modeOrConfigUpdated = true;
      }
      if (changes.tablesRange && changes.tablesRange !== tablesRange) {
        tablesRange = changes.tablesRange;
        currentTableQ = null;
        if (activeMode === 'tables') modeOrConfigUpdated = true;
      }
      if (changes.quickMathDifficulty && changes.quickMathDifficulty !== quickMathDifficulty) {
        quickMathDifficulty = changes.quickMathDifficulty;
        currentMathQ = null;
        if (activeMode === 'quickmath') modeOrConfigUpdated = true;
      }

      if (modeOrConfigUpdated) {
        renderActiveMode(false);
      } else if (statsUpdated) {
        renderStatsHeader();
      }
    },

    refreshDailyCounterIfNeeded() {
      const today = getLocalDateKey();
      if (stats.dateKey !== today) {
        stats = { ...stats, dateKey: today, todaySolved: 0 };
        renderStatsHeader();
      }
    },

    pauseTransientTimers() {
      clearTimers();
      if (digitsPhase === 'showing') {
        digitsPhase = 'idle';
        if (activeMode === 'digits') renderDigits(false);
      }
      if (gridPhase === 'showing') {
        gridPhase = 'idle';
        if (activeMode === 'grid') renderGrid(false);
      }
    },

    getPanelEl() {
      return panelEl;
    },
  };
}
