# Build plan

Each phase ends with a working app. Paste the prompt for a phase into Claude Code, review what it built in the browser, then move on. Start every phase in plan mode (Shift+Tab) so you can approve the plan before code is written.

---

## Phase 0 – Scaffold

> Read CLAUDE.md and section 4 of docs/Project_Design_Report_Group_22.pdf. Set up a Vite + vanilla JS project with p5.js, ml5.js v1, Vitest and the Manrope font. Create the folder structure (src/core, src/input, src/ui, src/audio, src/config.js), the command bus and an empty state store. Add the design tokens as CSS variables. Don't build any screens yet. Show me the plan first.

**Done when:** `npm run dev` shows a blank page with the right background and font, and `npm test` runs.

## Phase 1 – Timer core and Focus Session (keyboard only)

> Build the timer state machine (idle → focus → break → … → finished, with paused as a substate) as a pure module with unit tests. Then build the Focus Session screen (docs/screens/fig-4.7, docs/reference-html/Main.html): focus ring, labels, the 76 px Pause button and 56 px secondary buttons with their keys printed below, sound and thoughts panels, gesture hint bar, status chips. Wire Space, +, B and F through the command bus. Add the break theme (fig-4.11): amber colours, cup icon, "Focus now" button, and the label change.

**Done when:** a 25-minute sprint can be run, paused, extended and switched to break entirely from the keyboard.

## Phase 2 – Menus, Start Session, Summary, persistence

> Build the menu bar exactly as the menu map in fig-4.2 and Session menu in fig-4.8: five titles, shortcuts shown on the right, separators, greyed-out disabled items, the Sprint length submenu, Alt to open, Esc to close, arrow keys to move. Build Start Session (fig-4.6) with the recent-sessions list and the new-session form, and Session Summary (fig-4.14) with the timeline and the thought checklist with Copy all. Save sessions and thoughts to localStorage. Returning users open on Start Session.

**Done when:** every command in the CLAUDE.md table works from the menu and its key.

## Phase 3 – Sound

> Generate brown noise, pink noise and rainfall-style noise, plus binaural beats, with the Web Audio API (no files). Hook up the Sound menu, keys 1–4, ↑ ↓ M and the sound panel slider. Break mode switches to rainfall. Add the soft chime 30 s before a break ends and at the end of each sprint.

## Phase 4 – Hand gestures

> Add the camera with p5.js instance mode and ml5 handPose. Write pure classifier modules for open palm (held 1 s), swipe and wrist height, with unit tests on recorded landmark fixtures. Make a small debug page that draws the landmarks and prints the classifier output so I can tune thresholds in config.js. Then connect the gestures to the command bus, the Hand status chip and the hold ring. Build the volume overlay (fig-4.9) with the Go-Go mapping from CLAUDE.md, and the Gesture Tutorial (fig-4.5) that ticks each gesture once it is recognised.

**Done when:** pause, break switching and volume work by hand with no false triggers while I type normally for 5 minutes.

## Phase 5 – Voice

> Add continuous speech recognition with the Web Speech API and a phrase parser module with unit tests. "Sudden thought: …" shows the dark transcript capsule (fig-4.10), adds the thought to the top of the list labelled "New · just parked", and offers Undo and Edit for 4 seconds. Also support "add 5 minutes" and "start 50-minute sprint". Show the Mic status chip.

## Phase 6 – Presence

> Add ml5 faceMesh, run once per second. If no face is seen for the configured time (60 s / 2 min / off from View › Presence), pause the timer, set the Present chip to "No face", and show the Welcome back message box (fig-4.12) with Resume and Keep paused when the face returns.

## Phase 7 – Compact mode

> Build compact mode (fig-4.13) using the Document Picture-in-Picture API so the card floats above other apps, snapped to the top-right. It needs the mini ring, time, sprint number, 52 px Pause button and status chips. Keep gesture and voice recognition running while the main tab is hidden; check whether the browser throttles the detection loop in a background tab and move the loop into the PiP window if it does. Fall back to an in-window compact layout where the API is unavailable.

**Do a 30-minute spike on this at the start of the project.** It is the biggest technical risk.

## Phase 8 – Setup flow and polish

> Build Welcome & Permissions (fig-4.4) with the 3-step progress bar, separate camera and mic requests with their reasons, and the "Skip, I'll use keyboard and touch" route. Handle denied permissions. Then go through the Eight Golden Rules table in the report and check each against the built app; list anything that doesn't meet it and fix it.
