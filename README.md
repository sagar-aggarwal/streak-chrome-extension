# Streak

A minimal Manifest V3 Chrome extension that replaces the New Tab page with a clean **Streak Counter** on a pure white background — with future countdown support, Chrome-style circular quick shortcuts, and an optional **Brain Reps** mental practice panel.

## Features

- **Minimal New Tab Identity**: Pure white background, `New Tab` tab title, minimal mint icon, and zero overlays injected onto regular websites.
- **Streak Counter Card**: Thin green border, inline-editable title, live ticking Days / Hours / Minutes / Seconds, and a clickable start-date pill.
- **Future Start Date Countdowns**: Setting a future start date switches to an amber border with a `Starts In` label, `-N` / `-0` day display, and an amber toolbar badge — counting down smoothly to zero and flipping automatically to the active green streak at the exact start time.
- **Settings Drawer & Toolbar Popup**: Edit the title, pick a start date & time, toggle live seconds, and reset the streak from either the New Tab Settings drawer or the compact toolbar popup, with a live day-count toolbar badge.
- **Circular Quick Shortcuts**: 64px soft gray circles directly beneath the counter with real website favicons, colored letter-circle fallbacks, drag-and-drop reordering, hover remove button, and an Add Shortcut modal for searching Chrome bookmarks or adding custom links.
- **Brain Reps Panel (Toggleable)**:
  - **Tables**: `2–12`, `12–25`, or `2–25` multiplication practice with weighted repetition of missed pairs.
  - **Quick Math**: `Easy`, `Medium`, and `Hard` mixed arithmetic and squares.
  - **Digits**: Working-memory flash recall starting at 5 digits and scaling up.
  - **Grid**: Spatial memory tile recall starting on `3×3` and scaling to `4×4`.
  - Tracks daily solved count and puzzle streak without ever stealing focus from Chrome's address bar on page load.
  - Toggle switch next to Settings hides the puzzle panel completely and snaps the Streak Counter and shortcuts back to dead center.
- **Synced Storage**: All settings, shortcuts, and puzzle progress persist in `chrome.storage.local` and stay synced across open New Tabs and the popup.

## Install Locally (Load Unpacked)

1. Open `chrome://extensions` in Google Chrome.
2. Turn on **Developer mode** in the top-right corner.
3. Click **Load unpacked** and select this repository folder.
4. Open a new tab and pin the **Streak** icon to your toolbar for the live day badge and compact popup.
