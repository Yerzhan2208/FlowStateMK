/**
 * Every tunable number lives here. Values come from CLAUDE.md and report
 * section 4. Gesture thresholds are first guesses; tune them on
 * /debug.html with a real camera.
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
      holdMs: 1000, // report: held still for 1.0 s
      cooldownMs: 1500, // report: then a 1.5 s cooldown
      maxMoveRatio: 0.25, // wrist may drift this fraction of the hand size and still count as "still"
    },
    swipe: {
      windowMs: 350, // report 5.2: within about 0.35 s
      minDistanceH: 2.0, // report 5.2 says "about 2.5 h"; 2.0 after a real swipe failed at 2.5 (tune with the debug panel)
      maxDyH: 1, // report 5.2: vertical movement below 1 hand size (net change, so a natural arc still counts)
      cooldownMs: 1500,
    },
    cooldownMs: 1500, // report 5.2: after ANY accepted gesture, palm and swipe wait this long
    smoothing: {
      alpha: 0.5, // weight of the newest frame in the landmark moving average (report 5.2)
      resetAfterMs: 200, // restart the average after a gap this long
    },
    handednessSwapped: false, // flip if the debug panel shows "left" for your right hand
    wristVolume: {
      linearLimitCm: 10, // V = 2R up to here (report 4.10)
      handRefCm: 9, // assumed wrist -> middle-finger knuckle length
      sideZone: 0.25, // outer fraction of the frame that counts as "to the side"
      armMs: 300, // hand held in the side zone this long before the overlay opens
      fistLockMs: 300, // closed fist held this long locks the level
      lostMs: 1000, // hand gone this long ends the adjustment
      maxWristY: 0.85, // wrist must be above this fraction of the frame height
    },
    minHandSizePx: 40, // ignore small (far away / on the desk) hands, at 640 × 480
    maxFps: 30,
  },

  camera: {
    width: 640,
    height: 480,
  },

  voice: {
    capsuleMs: 4000,
    liveCapsuleMs: 2500, // live transcript capsule closes if no new words arrive for this long
    restartDelayMs: 300,
    lang: 'en-US',
  },

  presence: {
    checkIntervalMs: 1000, // faceMesh once per second, not every frame
    options: [60, 120, 'off'], // seconds, View › Presence
    defaultAwayS: 60,
  },

  feedback: {
    maxLatencyMs: 100,
  },
});
