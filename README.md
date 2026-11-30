# FlowStateMK

Pomodoro focus timer controlled by **hand gestures, voice, and keyboard/pointer** (CS3483 Group 22).
The design is in `docs/Project_Design_Report_Group_22.pdf` (section 4). How it is built and what is still to test is in `docs/IMPLEMENTATION_PLAN.md`.

## Run

```bash
npm install
npm run dev      # http://localhost:5173  (camera and mic need localhost or https)
npm test         # unit + jsdom tests
npm run build    # production build in dist/
```

Use desktop Chrome. Camera and microphone are optional: every command also works by keyboard and pointer.

## Keys

| Key | Command | Key | Command |
| --- | --- | --- | --- |
| Space | pause / resume | 1–4 | brown / rain / pink / binaural |
| + | add 5 minutes | ↑ ↓ M | volume up / down / mute |
| B / F | break / focus | T / L | park a thought / show all |
| S | skip break | C | compact mode |
| Ctrl+N / Ctrl+E | new / end session | H / G | gesture hints / glow |
| Alt | open the menu bar | ? | gesture guide |

Gestures: open palm held 1 s (pause), swipe (break/focus), hand raised to the side then wrist up/down (volume, close your hand to lock).
Voice: "Sudden thought: …", "Add five minutes", "Start 50-minute sprint".

## Tuning gestures

In the app, press **`** (backquote) or open `http://localhost:5173/?debug` for a small floating camera window. It shows the landmarks (green = used, amber = seen but rejected) and what each classifier sees, live, while you use the real screens.

Open `http://localhost:5173/debug.html`. It shows the landmarks and what each classifier sees. Thresholds live in `src/config.js`.
Use **Record** to save a few seconds of a gesture, then put the file in `tests/fixtures/landmarks/`, and `npm test` will replay it.

## Layout

- `src/core`: command bus, store, timer state machine, session/summary logic (pure, tested)
- `src/input`: keyboard, gestures (`hand/`), voice (`voice/`), presence, camera
- `src/audio`: generated sound (Web Audio, no files)
- `src/ui`: screens, menu bar, overlays, compact mode
