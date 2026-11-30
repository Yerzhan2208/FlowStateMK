/**
 * Every tunable number lives here. Values come from CLAUDE.md and report
 * section 4. Gesture thresholds are first guesses; tune them on debug.html
 * in Phase 4.
 */
export const config = Object.freeze({
  timer: {
    sprintMinutes: [25, 50],
    defaultSprintMinutes: 25,
    defaultSprints: 4,
    breakMinutes: 5,
    addMinutes: 5,
    tickMs: 250,
  },

  sound: {
    defaultVolume: 62,
    volumeStep: 5,
    chimeBeforeBreakEndsS: 30,
  },

  gestures: {
    openPalm: {
      holdMs: 1000,
      cooldownMs: 1500,
      maxWristMovePx: 25, // movement allowed while "held still"
    },
    swipe: {
      windowMs: 300,
      minVelocityPxPerMs: 1.2,
      cooldownMs: 1200,
    },
    wristVolume: {
      linearLimitCm: 10, // V = 2R up to here
      handRefCm: 9, // assumed wrist -> middle-finger knuckle length
      sideZone: 0.25, // outer fraction of the frame that counts as "to the side"
      fistLockMs: 300,
    },
    minHandSizePx: 60, // ignore small (far away / on the desk) hands
  },

  voice: {
    capsuleMs: 4000,
    restartDelayMs: 300,
  },

  presence: {
    checkIntervalMs: 1000,
    options: [60, 120, 'off'], // seconds, View › Presence
    defaultAwayS: 60,
  },

  feedback: {
    maxLatencyMs: 100,
  },
});
