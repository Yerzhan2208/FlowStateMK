# FlowStateMK – Implementation plan

Companion to `BUILD_PLAN.md`. That file says *what* each phase delivers; this one says *how*: module layout, state shape, the command registry, test targets, risks found while reading the docs, and open questions that need a group decision before the phase that depends on them.

Sources: `CLAUDE.md`, report section 4, `docs/screens/fig-4.*`, `docs/reference-html/*`.

---

## 0. Status (2026-11-30): all phases built

Phases 0–8 are implemented and committed, one commit per phase. `npm test` runs 190 tests: pure logic, plus jsdom tests that drive the app the way a user would. The table below says what was checked how.

| Area | Unit / jsdom tests | Checked in real Chrome | Still needs a person |
| --- | --- | --- | --- |
| Timer, Focus, Break, keys | yes | yes (fig 4.7, 4.11) | – |
| Menus, Start, Summary, storage | yes | yes (fig 4.6, 4.8, 4.14), reload restores a running session | real Ctrl+E, lone Alt, Ctrl+N in full screen |
| Sound (Web Audio) | generators, cues, controller | engine starts after a gesture, no errors (muted) | **listen** to brown/pink/rain/binaural + chimes |
| Gestures | classifiers on synthetic frames, controller → bus | ml5 loads, exposes handPose | **camera test**: tune `config.js` on `/debug.html`, record fixtures, 5-minute typing test (BUILD_PLAN "done when") |
| Voice | parser, controller with a fake recogniser | – | **mic test** in Chrome; check whether on-device recognition is offered |
| Presence | tracker + app flow with fake checks | – | **camera test** (lighting, angle) |
| Compact mode | in-window fallback | real Document PiP window opens on C, styles + 52 px Pause, "Parked" note fits | detection keeps running with the main tab hidden (needs camera) |
| Welcome / setup | yes | yes (fig 4.4, 4.5 with camera off) | camera/mic permission prompts |

The landmark tests use a synthetic hand model (`src/input/hand/handShape.js`), because real frames need someone in front of a camera. Record real ones with the **Record** button on `/debug.html` and save them to `tests/fixtures/landmarks/`. `tests/gestures.fixtures.test.js` then replays every file against its label.

---

## 1. Repo state (2026-11-30, before Phase 0)

- Git repo initialised on `master`, **no commits**. Only `CLAUDE.md` and `docs/` exist. No `package.json` yet.
- `docs/reference-html/*.html` are fixed 1280 × 800 frames with inline styles. They reference a missing `./support.js` (design-tool runtime) – ignore it.
- Node v24 is installed, so Vite 6/7 and Vitest 3 are fine.

First step before Phase 0: add a `.gitignore` (`node_modules/`, `dist/`, `.env*`, `.claude/settings.local.json`) and commit the docs as the baseline.

---

## 2. Architecture

### 2.1 Folder layout

```
index.html                 app shell (menu bar + screen root + overlay root)
debug.html                 Phase 4 gesture tuning page (not linked from the app)
src/
  main.js                  boot: store, bus, keyboard, screens, restore from storage
  config.js                every tunable number (thresholds, timings, cooldowns)
  styles/tokens.css        design tokens from CLAUDE.md as CSS variables
  styles/base.css          Manrope, resets, .theme-break overrides
  core/
    commands.js            command bus + registry (name, label, key, enabled(state), run)
    store.js               tiny observable store: getState / setState / subscribe(selector)
    timer.js        (pure) timer state machine, time-stamp based
    session.js      (pure) session plan: sprints, breaks, "ends about", summary stats
    eventlog.js     (pure) append-only session log {t, type, cmd, source}
    persistence.js         localStorage load/save, versioned keys
  input/
    keymap.js       (pure) key event → command name (+ guards for text fields)
    keyboard.js            listens on window, dispatches through the bus
    pointer.js             helpers for buttons/menu items → bus
    camera.js              one shared getUserMedia stream + p5 instance (createCapture)
    hand/handpose.js       ml5.handPose wrapper, emits landmark frames
    hand/openPalm.js (pure) classifier: 5 fingers extended + still for 1.0 s
    hand/swipe.js    (pure) classifier: wrist x-velocity within ~300 ms, cooldown
    hand/wristVolume.js (pure) raise-to-side start, cm estimate, fist lock
    hand/gogo.js     (pure) V(R) mapping from report 4.10
    voice/speech.js        webkitSpeechRecognition, continuous, restart on end
    voice/parser.js  (pure) transcript → {cmd, args} | null
    presence.js            ml5.faceMesh at 1 Hz + absence timer
  audio/
    engine.js              AudioContext, master gain, crossfade between sounds
    noise.js               brown / pink / rainfall generators (AudioWorklet or buffer)
    binaural.js            two detuned oscillators, hard-panned
    chime.js               soft synthesized chime
  ui/
    menuBar.js             5 titles, keyboard navigation, submenus
    screens/welcome.js  tutorial.js  start.js  focus.js  summary.js
    components/ring.js (SVG)  chips.js  soundPanel.js  thoughtsPanel.js
                hintBar.js  buttons.js  glow.js
    overlays/volume.js  capsule.js  away.js  thoughtField.js  dialog.js
    compact/pip.js  compactCard.js
tests/
  timer.test.js session.test.js keymap.test.js commands.test.js
  gogo.test.js openPalm.test.js swipe.test.js wristVolume.test.js parser.test.js
  fixtures/landmarks/*.json   recorded from debug.html
```

`(pure)` = no DOM, no browser APIs; takes data in, returns data out; unit-tested in Vitest's `node` environment. Everything else is thin glue.

### 2.2 Command bus

```js
register({ name: 'togglePause', label: 'Pause / Resume', key: 'Space',
           enabled: s => s.timer.phase === 'focus' || s.timer.phase === 'break',
           run: (state, args) => newState })
dispatch(name, args = {}, meta = { source: 'key' | 'pointer' | 'menu' | 'gesture' | 'voice' | 'auto' })
```

- **One registry drives everything**: the menu reads `label`, `key` and `enabled()` from it, so greyed-out items and blocked shortcuts can never disagree (e.g. Skip break).
- The UI never reads `meta.source`. Only `eventlog.js` stores it, because the Summary needs it ("extended by 5 minutes **by voice**", "Paused 3 times **by palm gesture**") and thought cards show "· voice". This keeps Golden Rule 1 while still meeting fig 4.14.
- `dispatch` returns synchronously and the store notifies subscribers on the same tick, so feedback is well under the 100 ms target.

### 2.3 State shape

```js
{
  screen: 'welcome' | 'tutorial' | 'start' | 'focus' | 'summary',
  setupDone: bool,
  session: { id, task, sprintMin, sprints, breakMin: 5, sound, options: { presence, chime }, startedAt },
  timer:   { phase: 'idle'|'focus'|'break'|'finished', paused, sprintIndex,
             durationMs, endsAt /* epoch ms while running */, remainingMs /* while paused */ },
  sound:   { id: 'brown'|'rain'|'pink'|'binaural', volume: 0–100, muted },
  thoughts:[ { id, text, createdAt, sprintIndex, source, done } ],
  view:    { compact, hints, glow, presence: 60 | 120 | 'off', fullscreen },
  status:  { hand: 'off'|'idle'|'found'|'tracking', mic: 'off'|'listening', face: 'off'|'present'|'absent' },
  ui:      { menu: { open, path }, overlay: null | 'volume'|'capsule'|'away'|'thoughtField'|'thoughtsList'|'dialog', ... },
  log:     [ ... ]  // current session's event log
}
```

**Timer is time-stamp based** (`endsAt - now`), not a decrementing counter. Background tabs throttle `setInterval` hard, and compact mode depends on the main tab being hidden, so the displayed time must be recomputed from the clock on every tick.

### 2.4 Timer state machine (pure)

```
idle ──start──▶ focus(1) ──expire──▶ break(1) ──expire──▶ focus(2) … focus(N) ──expire──▶ finished
                 │  ▲                  │
                 B │ F / S             │
                 ▼  │                  │
                break ◀────────────────┘
paused = substate flag on focus/break (Space)
endSession (Ctrl+E) from any running state ──▶ finished (current block marked "ended early")
```

- No break after the last sprint: fig 4.6 shows 4 × 25 + 3 × 5 = 1 h 55 min.
- `addFiveMinutes` extends the current block (focus or break).
- Every transition appends to the event log so the Summary timeline (Focus / Break / Ended early) can be rebuilt from it.

### 2.5 Persistence (localStorage)

| Key | Content |
| --- | --- |
| `fsmk.v1.prefs` | setupDone, sound, volume, view toggles, presence setting |
| `fsmk.v1.sessions` | last ~20 finished sessions: settings + stats + timeline (for Recent sessions and Summary) |
| `fsmk.v1.thoughts` | all thoughts with `done` flag |
| `fsmk.v1.active` | the running session, so a page reload restores it paused |

All reads in try/catch with defaults; schema version in the key.

---

## 3. Phase-by-phase tasks

Each phase: build → `npm run dev` and compare with `docs/screens` → `npm test` → commit `Phase N: …`.

### Phase 0 – Scaffold
1. `npm create vite@latest` (vanilla JS), add `p5`, `ml5`, `vitest`, `jsdom`.
2. **Load ml5 lazily** (`await import('ml5')` only after camera permission) so the keyboard-only path never downloads TensorFlow. If the npm build fails under Vite, fall back to a pinned CDN `<script>` loaded on demand. Verify this in Phase 0, not Phase 4.
3. Manrope from Google Fonts (300–700), `tokens.css`, `base.css`.
4. `commands.js`, `store.js` (empty), `config.js` with placeholders.
5. One smoke test so `npm test` passes.
6. **Spikes (time-boxed, ~30 min each, results noted in this file):**
   - Document Picture-in-Picture: open a PiP window, run a `requestAnimationFrame` loop + video there while the main tab is hidden.
   - Browser shortcuts: can the page take Ctrl+N, Ctrl+E, Ctrl+C, a lone Alt, F11 in Chrome on Windows? (see Risks R1–R3)

**Phase 0 findings (2026-11-30):**
- p5 is pinned to **1.11.13**, not 2.x. ml5 v1 is built against p5 1.x.
- ml5 1.4.0 has a `postinstall: patch-package` script but doesn't declare `patch-package` as a dependency, so `npm install` fails. Fix: `patch-package` is a devDependency of ours, so the hook runs and finds no patches.
- `import('ml5')` bundles with Vite 8 as a separate ~5 MB lazy chunk. Checked in Chrome: it loads in ~1.8 s and exposes `handPose` and `faceMesh`. **R8 resolved.**
- In dev, the first lazy `import('ml5')` made Vite reload the page while it pre-bundled the new dependency, which would wipe a running session. Fixed with `optimizeDeps.include: ['ml5']` in `vite.config.js`.
- `npm audit` flagged ml5's transitive deps (vega, d3-color, node-fetch) and `tmp`. `ml5/dist/ml5.min.js` is self-contained (no `require()` calls), so those packages never run. Fixed with `overrides` in `package.json` plus patch-package 8.0.1, and `npm audit` now reports 0. If ml5 is upgraded, re-check the overrides.
- Shortcut spike (partial): the page receives Ctrl+E and can cancel it. The test keys came from the browser extension's synthetic input, which may skip Chrome's own shortcut handling, so **Ctrl+E and a lone Alt still need a check by hand**. Ctrl+N was not tested because Chrome reserves it (R1).
- **Not done yet:** the PiP spike (Phase 7 risk).

**Phase 1 notes:**
- Q3 decided as proposed: B ends the sprint "early" and starts its break, and F and S both start the next sprint (S also logs a skip). If B is pressed on the last sprint, that break is taken and the session finishes when it ends.
- Paused state shows a **play icon and "Resume · Space"**. Fig 4.12 still draws the pause icon there, but the report's feedback rule ("label changes to Paused") and Golden Rule 3 favour showing the action the button will take.
- Until Start Session exists (Phase 2), the app opens a default 4 × 25 session paused at 25:00, and Space starts it.
- Layout: the bottom bar is in normal flow, and the ring-to-buttons gap shrinks below an 800 px window height so the captions are never covered. At 800 px and taller it matches the reference.

### Phase 1 – Timer core + Focus Session (keyboard only)
- `timer.js` + tests: start, tick, expire → next block, pause/resume keeps remaining time, +5 min, B/F/S, end, last sprint → finished.
- `keymap.js` + tests: Space, `+` (also `=` and NumpadAdd, since `+` needs Shift on most layouts), B, F, S; ignored while typing in an input.
- Focus screen from `Main.html`: menu bar shell (titles only), label pill, 360 px SVG ring, 300-weight numerals, "left of 25:00 · task", buttons (76 px Pause, 56 px +5 min / Break) with key captions, sound panel, thoughts panel, hint bar, status chips (all "off" for now).
- Break theme from `F6-Break.html`: `.theme-break` swaps tokens to amber/sand, cup icon, "Break · after sprint 2 of 4", button text "Focus now · Key: F", chime note.
- Temporary: start a default 4 × 25 session on load until Phase 2 adds Start Session.

**Phase 2 notes (done):**
- Menus come from `src/core/menuModel.js`. Labels, keys and greyed-out states come from the command registry, and a test checks every row of the CLAUDE.md table against the menu and the key map.
- During a break, the Session menu item "Switch to break · B" becomes "Switch to focus · F", so F is reachable from the menu too.
- Dialogs follow one pattern: the menu or key opens the dialog, and its confirm button dispatches the same command with `{ confirmed: true }`. This applies to End session…, Start new session…, Custom… and Park a thought….
- Q6 and Q7 defaults are implemented. T opens a dark capsule with a text field, L opens a list dialog, and Help items open one dialog. The Gesture guide includes the live menu map.
- Q1: Ctrl+N stays as designed. In full screen (F11 or View › Full screen) the app calls Keyboard Lock for `KeyN` so the page can receive Ctrl+N. **Not yet verified in a real browser.**
- Disabled until their phase: Compact mode (Phase 7) and Replay tutorial (Phase 4/8).
- Persistence: a running session is saved every 5 s and on every change. After a reload within 60 s it keeps running. After longer it comes back paused at the time it was last seen.
- The summary narrative adds "Ended early during sprint N." when the session was ended with End session….
- After a session starts, the new-session form keeps the settings but clears the task name. Repeating a session is what Recent sessions is for.

### Phase 2 – Menus, Start Session, Summary, persistence
- Menu bar from fig 4.2 / fig 4.8 / `F3b-Menu.html`, generated from the command registry. Alt opens, ←/→ between titles, ↑/↓ within, → / Enter opens a submenu, Esc and outside click close, timer keeps running. Radio dots (sound, sprint length, presence), check marks (hints, glow).
- Commands added: skipBreak, setSprintLength, startNewSession…, endSession…, selectSound (state only, no audio yet), volume up/down/mute (state only), parkThought (T opens text field), showThoughts (L), copyAll, clearDone, toggleCompact (stub), toggleHints, toggleGlow, fullscreen (F11 via Fullscreen API), presence submenu (state only), Help items.
- Start Session (`F3-Start.html`): recent list with Start (repeats that setup), form (task, 25/50 radios, sprints spin box, soundscape dropdown, two checkboxes), live "Ends about … · total …".
- Summary (`F8-Summary.html`): stats, timeline from the event log, narrative line from logged sources, thought checklist, Copy all (Clipboard API), "Done for now" / "Start another session".
- Routing: setupDone ? Start Session : Welcome (Welcome itself is Phase 8; until then go straight to Start).

### Phase 3 – Sound
- One `AudioContext` created on first user gesture (autoplay policy). Brown/pink via AudioWorklet (or looped 10 s buffers), rainfall = filtered noise + random drop transients, binaural = 200 Hz / 210 Hz hard-panned.
- Crossfade ~500 ms on switch; volume via master `GainNode` with `setTargetAtTime` (no clicks).
- Break auto-switches to rainfall and restores the focus sound after. Chime 30 s before a break ends and at the end of each sprint (respect the "Soft chime" option).

### Phase 4 – Hand gestures
- `camera.js`: one stream shared by handPose (Phase 4) and faceMesh (Phase 6). p5 instance mode, mirrored.
- `debug.html`: draws landmarks, prints classifier output, has a **Record** button that dumps N frames to JSON → `tests/fixtures/landmarks/`. Record: open palm held, palm moving, swipe L, swipe R, typing on keyboard, fist, raise-to-side.
- Classifiers as pure functions over a frame history, all thresholds from `config.js`. Unit tests replay fixtures and assert: palm fires once after ≥1.0 s; typing fixture fires nothing; swipe direction is correct after mirroring.
- False-trigger guards: minimum hand size (hand near camera, not on the desk), cooldowns, hand must be in the upper part of the frame, no gesture while the volume overlay is active.
- UI: Hand chip states, hold ring around the Pause button filling over 1 s, volume overlay (`F4-Volume.html`) with Go-Go mapping + fist lock + fade, Gesture Tutorial (`F2-Tutorial.html`) ticking each gesture.
- `gogo.test.js`: V(0)=0, V(10)=20, V(20)=100, clamped, monotonic.

### Phase 5 – Voice
- `parser.js` + tests: "sudden thought: X" (also without colon, case-insensitive, punctuation from the recogniser), "add five/5 minutes", "start 25/50(-)minute sprint", plus number words.
- `speech.js`: continuous + interimResults, restart on `end`/`error` with backoff, Mic chip.
- Capsule (`F5-Thought.html`): live transcript, "Saved to thoughts · timer still running", Undo / Edit (44 px), hides after 4 s; new card outlined "New · just parked".

### Phase 6 – Presence
- faceMesh on the shared stream, `setInterval(1000)` single-shot detect, **never** while handPose is mid-inference (simple mutex).
- Absence counter from config/view setting; auto-pause via `dispatch('togglePause', {}, {source: 'auto'})`; Present chip "No face"; on return show Away dialog (`F9-Away.html`) with the exact sentence, "Resume · Space" / "Keep paused".
- Respect the "Pause when I step away" session option and View › Presence.

### Phase 7 – Compact mode
- `documentPictureInPicture.requestWindow({ width, height })`, copy styles into it, render `compactCard.js` (mini ring, time, sprint, 52 px Pause, Hand/Mic/sound chips, "Parked · …" confirmation).
- Move the detection loop into the PiP window if the spike shows the main tab's loop stops (expected: `requestAnimationFrame` does not run in hidden tabs).
- Fallback where the API is missing: in-window compact card fixed to the top-right corner.

### Phase 8 – Setup flow + polish
- Welcome (`F1-Welcome.html`): 3-step progress, separate Camera / Mic requests with reasons, "Skip, I'll use keyboard and touch".
- Denied permission → chip "off", app fully usable; Help › Camera tips explains how to re-enable.
- Go through the Eight Golden Rules table in the report, list gaps, fix them. Check a11y: focus-visible rings, ARIA roles on the menu (`menubar`/`menu`/`menuitemradio`), `aria-live` for the timer label and capsule.

---

## 4. Ways to split the work (5 members)

After Phase 1 lands (bus, store, timer, focus screen), the input modules only touch the bus, so they can be built in parallel on separate branches:

| Track | Phases | Depends on |
| --- | --- | --- |
| A – Core & screens | 0, 1, 2 | – |
| B – Audio | 3 | Phase 1 store |
| C – Gestures + tutorial + volume overlay | 4 | Phase 1 bus; camera spike |
| D – Voice + presence | 5, 6 | Phase 1 bus; shared camera from C for 6 |
| E – Compact + setup + polish | 7 (spike early), 8 | Phases 1–2 |

Pure modules (`gogo`, `parser`, classifiers) can start on day one with only tests.

---

## 5. Risks found while reading the docs

| # | Risk | Plan |
| --- | --- | --- |
| R1 | **Ctrl+N is reserved by Chrome** (opens a new window; pages cannot `preventDefault` it outside fullscreen with Keyboard Lock). The spec maps Start new… to Ctrl+N. | Keep the menu item and label; confirm in the Phase 0 spike. Needs a group decision (Q1). |
| R2 | **Ctrl+C = Copy all** clashes with normal copy. | Only fire when no text is selected and focus is not in an input. |
| R3 | A lone **Alt** on Windows Chrome may focus the browser menu. | Open our menu on Alt *keyup* when no other key was pressed, and `preventDefault`; verify in spike. |
| R4 | **`webkitSpeechRecognition` in Chrome sends audio to Google's servers** by default, which conflicts with "nothing leaves the device". | Check whether on-device recognition is available in the target Chrome version and use it if so; otherwise the welcome/mic copy should not claim audio stays local (Q2). |
| R5 | Background tabs stop `requestAnimationFrame` and throttle timers; ml5's `detectStart` uses rAF. | Time-stamp timer (2.3); move detection into the PiP window (Phase 7). Audio playback reduces timer throttling but not rAF. |
| R6 | False gesture triggers while typing (done criterion: 5 min typing, zero triggers). | Size/region gates, cooldowns, typing fixture in tests. |
| R7 | Running handPose + faceMesh together is slow. | One stream, faceMesh at 1 Hz, mutex between them, models loaded once. |
| R8 | ml5 v1 + Vite bundling. | Verify in Phase 0; CDN fallback. |
| R9 | Screens are drawn at 1280 × 800; Fitts sizes are fixed px. | Centre a max-width layout; never scale the 76/56/44/52 px targets. |

---

## 6. Open questions (report is ambiguous – decide before the phase)

Each has a proposed default that adds no new feature.

| # | Phase | Question | Proposed default |
| --- | --- | --- | --- |
| Q1 | 2 | Ctrl+N can't be captured in Chrome. Keep it anyway, or change the shortcut? | Keep "Ctrl+N" in the menu as designed, note the limitation in the report; menu route always works. |
| Q2 | 5 | Speech privacy (R4). | Use on-device recognition if available; otherwise adjust mic copy. |
| Q3 | 1 | Pressing B mid-sprint: does that sprint count as done? F vs S during break – same effect? | B ends the current sprint as "Ended early" (matches the Summary legend) and starts its break; F and S both start the next sprint now, S logged as "skipped". |
| Q4 | 4 | Swipe: either direction (CLAUDE.md) or "Swipe left to return early" (fig 4.11)? | Either direction toggles; keep the fig 4.11 copy or change it to "Swipe to return early". |
| Q5 | 1 | Screen glow "time left at a glance" – what exactly changes? | Glow uses the phase colour and grows stronger in the last 2 minutes; G toggles it. |
| Q6 | 2 | No screen for: T text field, "Show all" (L), Custom… sprint length, End session… confirm. | T reuses the capsule layout with an input; L expands the thoughts panel into an overlay list; Custom… and End session… use one small dialog component (number field 5–90 min / "End session now?"). |
| Q7 | 2 | Help items (Gesture guide ?, Voice commands, Camera tips) aren't drawn. | Gesture guide = menu map + gesture list (report 4.3 says so); Voice commands = the three phrases; Camera tips = the tips from the tutorial screen. |
| Q8 | 5 | "Start 50-minute sprint" during a running session? | Works on Start Session only; ignored elsewhere. |
| Q9 | 4 | "Hand raised to the side" for volume – exact trigger? | Wrist in the outer 25 % of the frame and above shoulder height for 300 ms; tuned in `config.js`. |

**Decisions taken while building (defaults from the table above, unless noted):**
- Q3: as proposed. Phase 8 also added reversal (see the Golden Rules review): F within 10 s of an early break restores the interrupted sprint.
- Q4: either swipe direction toggles focus/break. The break note keeps the fig 4.11 copy ("Swipe left to return early").
- Q5: the glow is the static inset glow from the reference screens, in the phase colour, toggled with G. It does not yet change with time left. **Open:** decide whether it should.
- Q8: "Start 25/50-minute sprint" starts a session only when none is running. Otherwise a toast explains why nothing happened.
- Q9: volume starts when an open hand is held in the outer 25 % of the frame for 300 ms (`config.gestures.wristVolume`).
- **Q10 (new):** the report's V = 2R would set the volume to 0 the moment the overlay opens, because R is measured from the start point. The implementation moves *from the current volume*: V = clamp(V₀ ± f(|R|)), where f is the report's Go-Go function, so f(20 cm) = 100. See `src/input/hand/gogo.js`.
- Voice privacy (R4): Chrome's on-device recognition is used when the browser offers it. Help › Voice commands says honestly whether audio leaves the device.
- Compact mode: the page cannot choose where Chrome places the PiP window, so the "snapped to the top-right" requirement applies only to the in-window fallback. Chrome remembers where the user drags the PiP window.

**Aligned with the final report (Final_Report_Group_22.docx, section 5.2), 2026-12-05:**
- Landmarks are smoothed with a moving average (`createSmoother`, `config.gestures.smoothing`).
- Swipe is measured in hand sizes h: at least 2.5 h sideways within 0.35 s, vertical drift under 1 h.
- One 1.5 s cooldown after any accepted gesture (palm or swipe), not only after the same one.
- Tracking hand (right / left / either) is chosen on the Gesture Tutorial screen and saved in the preferences. handPose now detects up to 2 hands so the chosen one can be picked. **To check with a real camera:** the debug panel (` key) shows which side ml5 reports; if it is mirrored, set `config.gestures.handednessSwapped = true`.
- Palm-hold time (Table 7 "1.0 s (adjustable)", §6.5f) is chosen on the Gesture Tutorial screen: 0.7 s / 1 s / 1.5 s. The hint bar, gesture guide and tutorial text follow the choice.
- Compact mode on switching (Table 4): uses Chrome's automatic picture-in-picture. While a session is on the Focus screen the app registers the Media Session `enterpictureinpicture` handler, and Chrome calls it when the user **switches tab** while the page uses the camera or mic (or plays media). Limits: Chrome decides when it is eligible (the user can turn it off in site settings), it does not fire when switching to another *app* window, and other browsers ignore it. C and View › Compact mode always work. **To check in Chrome:** turn the camera on, start a session, switch tab.

---

## 7. Eight Golden Rules review (Phase 8)

The report has no Eight Golden Rules table (BUILD_PLAN refers to one), so the app was checked against Shneiderman's rules directly.

| Rule | How the app meets it | Gap found → fix |
| --- | --- | --- |
| 1. Consistency | One command bus. Menu, keys, buttons, gestures and voice run the same commands, with labels and keys from one registry (a test checks the CLAUDE.md table). | – |
| 2. Universal usability | Keys for experts, menus for novices, gestures/voice optional. ARIA roles on the menus, visible focus, every command works without camera or mic. | No reduced-motion support → `prefers-reduced-motion` turns transitions off. |
| 3. Informative feedback | Hold ring for the palm, theme change on swipe, volume overlay, voice capsule, chips, toasts for voice. | Volume/sound/hint/glow keys on Start Session and Presence changes from the menu had no visible result → a short toast (`feedbackText` in `src/app.js`). |
| 4. Dialogs that yield closure | Summary ends the session. "Saved to thoughts", "Volume locked", confirm dialogs. | – |
| 5. Prevent errors | End/New session confirm. Disabled items greyed. Shortcuts off in text fields. Ctrl+C only without a selection. Gesture cooldowns, size/region filters. Long presence timeout. | – |
| 6. Easy reversal | Undo/Edit for voice thoughts, Keep paused, Clear done only removes ticked items. | An accidental swipe/B cost the whole sprint (F started the next one) → F within 10 s restores the interrupted sprint and says "Back to sprint N · mm:ss left". |
| 7. Internal locus of control | Nothing happens without user input, except the explained presence pause, which can be turned off. Devices are toggled from the chips. Sound only while a session runs. | – |
| 8. Reduce short-term memory load | Hint bar, key captions under buttons, shortcuts in menus, menu map in Help › Gesture guide. | – |
