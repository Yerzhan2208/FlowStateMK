# FlowStateMK

A browser-based Pomodoro focus timer for CS3483 Multimodal Interface Design (Group 22). Users control it with **hand gestures, voice, and keyboard/pointer**. Every command must work by keyboard and pointer alone; gestures and voice are faster optional routes.

## Source of truth

- `docs/Project_Design_Report_Group_22.pdf`: the submitted design. **Section 4 is the spec.** Do not add features that are not in it. If the report is ambiguous, ask before guessing.
- `docs/screens/fig-4.x-*.png`: the final screens, numbered as in the report.
- `docs/reference-html/*.html`: the same screens as static HTML with inline styles. Reuse their layout, spacing, colours and copy. Ignore the `<x-dc>`, `<helmet>` and `data-dc-script` wrappers; they come from the design tool.
- `docs/BUILD_PLAN.md`: the phases to build in. Work one phase at a time.

## Stack

- Vite + vanilla JavaScript (ES modules). No UI framework.
- p5.js in **instance mode** for the camera canvas (`createCapture`) and hand-landmark drawing.
- ml5.js v1 (`ml5.handPose`, `ml5.faceMesh`) for gestures and presence.
- Web Speech API (`webkitSpeechRecognition`) for voice. Target desktop Chrome.
- Web Audio API for every sound (noise generators, chime). No audio files.
- `localStorage` for sessions and thoughts. No backend; nothing leaves the device.
- Vitest for unit tests of pure logic.

Camera and mic need a secure context: develop on `http://localhost`.

## Architecture rule: one command bus

Every input (key, menu item, button, gesture, voice phrase) dispatches the **same named command** to a single command bus (`src/core/commands.js`). The UI reacts only to state changes, never to where a command came from. This keeps all routes consistent (Golden Rule 1) and lets each input module be built and tested separately.

Commands and default keys (from the menu map, Fig 4.2):

| Command | Key | Gesture | Voice |
| --- | --- | --- | --- |
| togglePause | Space | open palm held 1 s | – |
| addFiveMinutes | + | – | "add 5 minutes" |
| switchToBreak / switchToFocus | B / F | horizontal swipe | – |
| skipBreak (disabled during focus) | S | – | – |
| setSprintLength(25 / 50 / custom) | – | – | "start 50-minute sprint" (new session) |
| startNewSession… | Ctrl+N | – | – |
| endSession… | Ctrl+E | – | – |
| selectSound(1–4) | 1 2 3 4 | – | – |
| volumeUp / volumeDown / mute | ↑ ↓ M | wrist height (Go-Go mapping) | – |
| parkThought(text) | T (opens text field) | – | "sudden thought: …" |
| showThoughts | L | – | – |
| toggleCompact | C | – | – |
| toggleGestureHints / toggleGlow | H / G | – | – |
| openMenu | Alt | – | – |

## Design tokens

```
--bg #F2F4F1   --ink #1E2925   --muted #5B6862   --line #DCE2DE
--sage #4F7F69 --tint #E3ECE6  --deep #2E5242  --sage-soft #A9C7B7
break:  --amber #C48A42  --sand #F6F2EC  --amber-line #E2C49C
font: Manrope (300 for the timer numerals, 400–700 elsewhere)
```

## Sizes that must not change (Fitts' law results, report 4.4)

- Pause button: **76 px circle**. Secondary buttons (+5 min, Break): **56 px tall**.
- Menu bar: **44 px**, flush with the top edge of the window.
- Compact card: snapped to the **top-right corner**, Pause **52 px**.
- Voice capsule buttons: 44 px.
- Focus ring: 360 px.

## Recognition behaviour (tunable values in `src/config.js`)

- **Open palm**: all five fingers extended, held still for 1.0 s, with a filling ring as feedback. Then a 1.5 s cooldown.
- **Swipe**: wrist x-velocity above a threshold within ~300 ms, in either direction. Then a cooldown. Mirror the camera so left is left.
- **Wrist-height volume** (report 4.10): starts when a hand is raised to the side; R = wrist rise in cm from the start point; V = 2R for R ≤ 10, V = 20 + 2(R−10) + 0.6(R−10)² for R > 10, clamped to 0–100. Estimate cm from hand size in pixels (wrist → middle-finger knuckle as a reference length). A closed fist locks the level and closes the overlay.
- **Voice**: continuous recognition that restarts on `end`. Parse "sudden thought: X", "add five/5 minutes", "start 25/50-minute sprint". Show the transcript capsule, keep the timer running, and offer Undo/Edit for 4 s.
- **Presence**: run faceMesh once per second, not every frame. No face for 60 s → pause and show the "Welcome back" message box when a face returns. Options: 60 s / 2 min / off (View › Presence).
- Every recognised gesture or phrase must give visible feedback within ~100 ms.
- Colour is never the only cue: focus/break also changes the label, icon and button text.

## Working rules

- Build the phases in `docs/BUILD_PLAN.md` in order. The keyboard path must work before any camera or mic code exists.
- After each phase: run `npm run dev`, check the screens against `docs/screens`, run `npm test`, then commit with a message naming the phase.
- Keep pure logic (timer state machine, Go-Go mapping, phrase parser, gesture classifiers) in separate modules with unit tests. Record a few real landmark frames to JSON fixtures for the gesture tests.
- Load ml5 models once and reuse them. Never run handPose and faceMesh at full frame rate together.
- Handle a denied camera or mic gracefully: show the status chip as off and keep the app usable.
