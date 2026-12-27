/**
 * Chrome-style 64px circular quick shortcuts:
 * - Real website favicons via Chrome MV3 _favicon API (+ Google fallback for unvisited public sites)
 * - Deterministic colored letter-circle fallback with zero broken-image flash
 * - Drag-and-drop reordering
 * - Subtle hover remove button
 * - Add Shortcut modal (search & pin Chrome bookmarks OR add custom link)
 */

const LETTER_PALETTE = [
  '#10B981', // emerald
  '#3B82F6', // blue
  '#8B5CF6', // violet
  '#EC4899', // pink
  '#F59E0B', // amber
  '#06B6D4', // cyan
  '#6366F1', // indigo
  '#EF4444', // rose/red
  '#14B8A6', // teal
  '#F97316', // orange
];

let sentinelSignaturePromise = null;

function isExtensionContext() {
  return (
    typeof chrome !== 'undefined' &&
    Boolean(chrome.runtime) &&
    typeof chrome.runtime.getURL === 'function'
  );
}

export function normalizeUrl(rawInput) {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) return null;

  let candidate = trimmed;
  if (!/^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(candidate)) {
    candidate = `https://${candidate}`;
  }

  try {
    const parsed = new URL(candidate);
    const allowed = ['http:', 'https:', 'chrome:', 'chrome-extension:', 'file:'];
    if (!allowed.includes(parsed.protocol)) return null;
    if ((parsed.protocol === 'http:' || parsed.protocol === 'https:') && !parsed.hostname) {
      return null;
    }
    return parsed.href;
  } catch {
    return null;
  }
}

export function extractHostname(url) {
  try {
    return new URL(url).hostname.replace(/^www\./i, '');
  } catch {
    return '';
  }
}

export function deriveTitleFromUrl(url) {
  const host = extractHostname(url);
  if (!host) return 'Link';
  const base = host.split('.')[0] || host;
  return base.charAt(0).toUpperCase() + base.slice(1);
}

export function getLetterBadgeMeta(title, url) {
  const source = (title && title.trim()) || extractHostname(url) || '?';
  const letterMatch = source.match(/[A-Za-z0-9]/);
  const letter = (letterMatch ? letterMatch[0] : source.charAt(0) || '?').toUpperCase();

  const seed = extractHostname(url) || source.toLowerCase();
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  const color = LETTER_PALETTE[hash % LETTER_PALETTE.length];
  return { letter, color };
}

function isPublicHttpHost(url) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const h = parsed.hostname.toLowerCase();
    if (!h || h === 'localhost' || h.endsWith('.local') || h.endsWith('.invalid')) return false;
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h)) return false;
    if (h.includes(':')) return false;
    return h.includes('.');
  } catch {
    return false;
  }
}

function computeCanvasSignature(img) {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 16;
    canvas.height = 16;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.clearRect(0, 0, 16, 16);
    ctx.drawImage(img, 0, 0, 16, 16);
    const data = ctx.getImageData(0, 0, 16, 16).data;
    let h1 = 2166136261;
    for (let i = 0; i < data.length; i += 2) {
      h1 ^= data[i];
      h1 = Math.imul(h1, 16777619) >>> 0;
    }
    return `${data.length}:${h1}`;
  } catch {
    return null;
  }
}

function getChromeDefaultGlobeSignature() {
  if (!isExtensionContext()) return Promise.resolve(null);
  if (!sentinelSignaturePromise) {
    sentinelSignaturePromise = new Promise((resolve) => {
      const sentinel = new Image();
      sentinel.onload = () => resolve(computeCanvasSignature(sentinel));
      sentinel.onerror = () => resolve(null);
      sentinel.src = chrome.runtime.getURL(
        `/_favicon/?pageUrl=${encodeURIComponent('https://nonexistent-sentinel-check.invalid/')}&size=64`
      );
    });
  }
  return sentinelSignaturePromise;
}

function createLetterFallbackEl(title, url, sizeClass = 'shortcut-letter') {
  const { letter, color } = getLetterBadgeMeta(title, url);
  const el = document.createElement('span');
  el.className = sizeClass;
  el.style.backgroundColor = color;
  el.textContent = letter;
  el.setAttribute('aria-hidden', 'true');
  return el;
}

/**
 * Populates an icon container with an immediate colored letter-circle fallback
 * and asynchronously swaps in the real crisp favicon if verified available.
 */
function populateFaviconInto(container, title, url, { imgClass = 'shortcut-favicon', letterClass = 'shortcut-letter' } = {}) {
  container.textContent = '';
  const fallback = createLetterFallbackEl(title, url, letterClass);
  container.appendChild(fallback);

  const showImg = (src) => {
    const img = document.createElement('img');
    img.className = imgClass;
    img.alt = '';
    img.draggable = false;
    img.src = src;
    container.textContent = '';
    container.appendChild(img);
  };

  const tryPublicFallback = () => {
    if (!isPublicHttpHost(url)) return;
    const host = extractHostname(url);
    const googleSrc = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=64`;
    const probe = new Image();
    probe.referrerPolicy = 'no-referrer';
    probe.onload = () => {
      // Google's s2/favicons?sz=64 serves a 16x16 generic globe when unknown,
      // and 32px-64px for real high-res icons.
      if (probe.naturalWidth > 16 && probe.naturalHeight > 16) {
        showImg(googleSrc);
      }
    };
    probe.onerror = () => {
      // Keep the colored letter-circle fallback cleanly.
    };
    probe.src = googleSrc;
  };

  if (isExtensionContext()) {
    const chromeSrc = chrome.runtime.getURL(
      `/_favicon/?pageUrl=${encodeURIComponent(url)}&size=64`
    );
    const probe = new Image();
    probe.onload = async () => {
      if (probe.naturalWidth === 0) {
        tryPublicFallback();
        return;
      }
      const sentinelSig = await getChromeDefaultGlobeSignature();
      const thisSig = computeCanvasSignature(probe);
      if (sentinelSig && thisSig && sentinelSig === thisSig) {
        // Chrome returned its uncached default globe; try public favicon or keep letter circle.
        tryPublicFallback();
        return;
      }
      showImg(chromeSrc);
    };
    probe.onerror = () => {
      tryPublicFallback();
    };
    probe.src = chromeSrc;
  } else {
    tryPublicFallback();
  }
}

export function createShortcutId() {
  return `sc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function reorderShortcutsList(list, draggedId, targetId, position = 'before') {
  const fromIdx = list.findIndex((item) => item.id === draggedId);
  const targetIdx = list.findIndex((item) => item.id === targetId);
  if (fromIdx === -1 || targetIdx === -1 || fromIdx === targetIdx) {
    return list;
  }

  const next = list.slice();
  const [moved] = next.splice(fromIdx, 1);
  let insertIdx = next.findIndex((item) => item.id === targetId);
  if (position === 'after') {
    insertIdx += 1;
  }
  next.splice(insertIdx, 0, moved);
  return next;
}

async function fetchAllChromeBookmarks() {
  if (
    typeof chrome === 'undefined' ||
    !chrome.bookmarks ||
    typeof chrome.bookmarks.getTree !== 'function'
  ) {
    return { supported: false, items: [] };
  }

  try {
    const tree = await chrome.bookmarks.getTree();
    const items = [];

    const walk = (nodes, folderTrail) => {
      for (const node of nodes || []) {
        if (node.url) {
          const normalized = normalizeUrl(node.url);
          if (normalized) {
            items.push({
              id: node.id,
              title: (node.title && node.title.trim()) || deriveTitleFromUrl(normalized),
              url: normalized,
              host: extractHostname(normalized),
              folder: folderTrail.join(' / '),
            });
          }
        } else if (node.children) {
          const nextTrail =
            node.title && node.title.trim() ? [...folderTrail, node.title.trim()] : folderTrail;
          walk(node.children, nextTrail);
        }
      }
    };

    walk(tree, []);
    return { supported: true, items };
  } catch {
    return { supported: false, items: [] };
  }
}

export function createShortcutsController({
  gridEl,
  modalBackdropEl,
  modalCloseBtn,
  tabBookmarksBtn,
  tabCustomBtn,
  bookmarksPaneEl,
  customPaneEl,
  bookmarkSearchInput,
  bookmarkListEl,
  bookmarkEmptyEl,
  customFormEl,
  customTitleInput,
  customUrlInput,
  customErrorEl,
  customPreviewCircleEl,
  customPreviewLabelEl,
  onShortcutsChange,
}) {
  let shortcuts = [];
  let draggedId = null;
  let allBookmarks = [];
  let bookmarksSupported = true;
  let activeTab = 'bookmarks';

  function clearDropIndicators() {
    gridEl.querySelectorAll('.drop-before, .drop-after, .is-dragging').forEach((node) => {
      node.classList.remove('drop-before', 'drop-after', 'is-dragging');
    });
  }

  function renderGrid() {
    gridEl.textContent = '';

    for (const item of shortcuts) {
      const tile = document.createElement('div');
      tile.className = 'shortcut-tile';
      tile.draggable = true;
      tile.dataset.shortcutId = item.id;

      const link = document.createElement('a');
      link.className = 'shortcut-link';
      link.href = item.url;
      link.title = `${item.title} — ${item.url}`;
      link.draggable = false;

      const circle = document.createElement('div');
      circle.className = 'shortcut-circle';
      populateFaviconInto(circle, item.title, item.url);

      const label = document.createElement('span');
      label.className = 'shortcut-label';
      label.textContent = item.title || deriveTitleFromUrl(item.url);

      link.appendChild(circle);
      link.appendChild(label);

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'shortcut-remove';
      removeBtn.setAttribute('aria-label', `Remove ${label.textContent}`);
      removeBtn.title = 'Remove shortcut';
      removeBtn.innerHTML =
        '<svg viewBox="0 0 16 16" width="10" height="10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 4l8 8M12 4l-8 8"/></svg>';

      removeBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const next = shortcuts.filter((s) => s.id !== item.id);
        shortcuts = next;
        renderGrid();
        onShortcutsChange(next);
        if (!modalBackdropEl.hidden && activeTab === 'bookmarks') {
          renderBookmarksList();
        }
      });

      // Drag-and-drop handlers
      tile.addEventListener('dragstart', (e) => {
        draggedId = item.id;
        tile.classList.add('is-dragging');
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', item.id);
        }
      });

      tile.addEventListener('dragover', (e) => {
        if (!draggedId || draggedId === item.id) return;
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
        const rect = tile.getBoundingClientRect();
        const isAfter = e.clientX > rect.left + rect.width / 2;
        tile.classList.toggle('drop-before', !isAfter);
        tile.classList.toggle('drop-after', isAfter);
      });

      tile.addEventListener('dragleave', () => {
        tile.classList.remove('drop-before', 'drop-after');
      });

      tile.addEventListener('drop', (e) => {
        e.preventDefault();
        const sourceId = draggedId || e.dataTransfer?.getData('text/plain');
        if (!sourceId || sourceId === item.id) {
          clearDropIndicators();
          return;
        }
        const rect = tile.getBoundingClientRect();
        const pos = e.clientX > rect.left + rect.width / 2 ? 'after' : 'before';
        const next = reorderShortcutsList(shortcuts, sourceId, item.id, pos);
        clearDropIndicators();
        draggedId = null;
        if (next !== shortcuts) {
          shortcuts = next;
          renderGrid();
          onShortcutsChange(next);
        }
      });

      tile.addEventListener('dragend', () => {
        draggedId = null;
        clearDropIndicators();
      });

      tile.appendChild(link);
      tile.appendChild(removeBtn);
      gridEl.appendChild(tile);
    }

    // Trailing Add Shortcut tile
    const addTile = document.createElement('div');
    addTile.className = 'shortcut-tile shortcut-tile-add';

    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'shortcut-add-btn';
    addBtn.id = 'addShortcutBtn';

    const addCircle = document.createElement('div');
    addCircle.className = 'shortcut-circle shortcut-circle-add';
    addCircle.innerHTML =
      '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>';

    const addLabel = document.createElement('span');
    addLabel.className = 'shortcut-label';
    addLabel.textContent = 'Add shortcut';

    addBtn.appendChild(addCircle);
    addBtn.appendChild(addLabel);
    addBtn.addEventListener('click', () => openModal());

    addTile.appendChild(addBtn);
    gridEl.appendChild(addTile);
  }

  function setModalTab(tab) {
    activeTab = tab;
    const isBookmarks = tab === 'bookmarks';
    tabBookmarksBtn.classList.toggle('is-active', isBookmarks);
    tabBookmarksBtn.setAttribute('aria-selected', String(isBookmarks));
    tabCustomBtn.classList.toggle('is-active', !isBookmarks);
    tabCustomBtn.setAttribute('aria-selected', String(!isBookmarks));
    bookmarksPaneEl.hidden = !isBookmarks;
    customPaneEl.hidden = isBookmarks;

    if (isBookmarks) {
      renderBookmarksList();
      requestAnimationFrame(() => bookmarkSearchInput.focus());
    } else {
      updateCustomPreview();
      requestAnimationFrame(() => customUrlInput.focus());
    }
  }

  function isUrlPinned(url) {
    const norm = normalizeUrl(url);
    return shortcuts.some((s) => normalizeUrl(s.url) === norm);
  }

  function addShortcutItem(title, url) {
    const normalized = normalizeUrl(url);
    if (!normalized) return false;
    const cleanTitle = (title && title.trim()) || deriveTitleFromUrl(normalized);
    const next = [...shortcuts, { id: createShortcutId(), title: cleanTitle, url: normalized }];
    shortcuts = next;
    renderGrid();
    onShortcutsChange(next);
    return true;
  }

  function renderBookmarksList() {
    bookmarkListEl.textContent = '';
    const query = bookmarkSearchInput.value.trim().toLowerCase();
    const terms = query ? query.split(/\s+/).filter(Boolean) : [];

    if (!bookmarksSupported) {
      bookmarkEmptyEl.hidden = false;
      bookmarkEmptyEl.textContent =
        'Chrome bookmarks are available when loaded as an extension. Switch to Custom link to add any URL.';
      return;
    }

    const filtered = allBookmarks.filter((bm) => {
      if (terms.length === 0) return true;
      const hay = `${bm.title} ${bm.url} ${bm.folder}`.toLowerCase();
      return terms.every((t) => hay.includes(t));
    });

    if (filtered.length === 0) {
      bookmarkEmptyEl.hidden = false;
      bookmarkEmptyEl.textContent =
        allBookmarks.length === 0
          ? 'No Chrome bookmarks found. Switch to Custom link to add one.'
          : 'No matching bookmarks found.';
      return;
    }

    bookmarkEmptyEl.hidden = true;
    const limit = Math.min(filtered.length, 80);

    for (let i = 0; i < limit; i += 1) {
      const bm = filtered[i];
      const pinned = isUrlPinned(bm.url);

      const row = document.createElement('div');
      row.className = 'bookmark-row';

      const iconWrap = document.createElement('div');
      iconWrap.className = 'bookmark-icon';
      populateFaviconInto(iconWrap, bm.title, bm.url, {
        imgClass: 'bookmark-favicon',
        letterClass: 'bookmark-letter',
      });

      const meta = document.createElement('div');
      meta.className = 'bookmark-meta';

      const titleEl = document.createElement('div');
      titleEl.className = 'bookmark-title';
      titleEl.textContent = bm.title;

      const subEl = document.createElement('div');
      subEl.className = 'bookmark-sub';
      subEl.textContent = bm.folder ? `${bm.host} · ${bm.folder}` : bm.host;

      meta.appendChild(titleEl);
      meta.appendChild(subEl);

      const pinBtn = document.createElement('button');
      pinBtn.type = 'button';
      pinBtn.className = pinned ? 'bookmark-pin-btn is-pinned' : 'bookmark-pin-btn';
      pinBtn.textContent = pinned ? 'Pinned' : 'Pin';
      pinBtn.disabled = pinned;

      pinBtn.addEventListener('click', () => {
        if (isUrlPinned(bm.url)) return;
        addShortcutItem(bm.title, bm.url);
        pinBtn.textContent = 'Pinned';
        pinBtn.classList.add('is-pinned');
        pinBtn.disabled = true;
      });

      row.appendChild(iconWrap);
      row.appendChild(meta);
      row.appendChild(pinBtn);
      bookmarkListEl.appendChild(row);
    }
  }

  function updateCustomPreview() {
    const rawUrl = customUrlInput.value.trim();
    const norm = normalizeUrl(rawUrl);
    const title = customTitleInput.value.trim() || (norm ? deriveTitleFromUrl(norm) : 'Shortcut');
    customPreviewLabelEl.textContent = title;
    customPreviewCircleEl.textContent = '';

    if (norm) {
      populateFaviconInto(customPreviewCircleEl, title, norm);
    } else {
      customPreviewCircleEl.appendChild(createLetterFallbackEl(title, rawUrl || title));
    }
  }

  async function openModal() {
    customErrorEl.textContent = '';
    customFormEl.reset();
    bookmarkSearchInput.value = '';
    modalBackdropEl.hidden = false;

    const result = await fetchAllChromeBookmarks();
    bookmarksSupported = result.supported;
    allBookmarks = result.items;

    // Default to Bookmarks tab if bookmarks exist, otherwise Custom link
    setModalTab(bookmarksSupported && allBookmarks.length > 0 ? 'bookmarks' : 'custom');
  }

  function closeModal() {
    modalBackdropEl.hidden = true;
    customErrorEl.textContent = '';
  }

  // Modal event listeners
  modalCloseBtn.addEventListener('click', closeModal);
  modalBackdropEl.addEventListener('click', (e) => {
    if (e.target === modalBackdropEl) closeModal();
  });

  tabBookmarksBtn.addEventListener('click', () => setModalTab('bookmarks'));
  tabCustomBtn.addEventListener('click', () => setModalTab('custom'));

  bookmarkSearchInput.addEventListener('input', () => renderBookmarksList());

  let previewTimer = null;
  const schedulePreview = () => {
    customErrorEl.textContent = '';
    clearTimeout(previewTimer);
    previewTimer = setTimeout(updateCustomPreview, 120);
  };
  customUrlInput.addEventListener('input', schedulePreview);
  customTitleInput.addEventListener('input', schedulePreview);

  customFormEl.addEventListener('submit', (e) => {
    e.preventDefault();
    const normalized = normalizeUrl(customUrlInput.value);
    if (!normalized) {
      customErrorEl.textContent = 'Please enter a valid website URL (e.g. github.com).';
      customUrlInput.focus();
      return;
    }
    addShortcutItem(customTitleInput.value, normalized);
    closeModal();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !modalBackdropEl.hidden) {
      closeModal();
    }
  });

  return {
    setShortcuts(nextList) {
      shortcuts = Array.isArray(nextList) ? nextList.slice() : [];
      renderGrid();
      if (!modalBackdropEl.hidden && activeTab === 'bookmarks') {
        renderBookmarksList();
      }
    },
    isModalOpen() {
      return !modalBackdropEl.hidden;
    },
    closeModal,
  };
}
