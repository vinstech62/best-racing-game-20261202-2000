// AURORA DRIFT — config: constants, tuning, car specs, track definition.
// No libraries, no network. All numbers tuned for 1280x720 at 60fps.

var AD_CONFIG = (function () {
  'use strict';

  var CFG = {
    canvasW: 1280,
    canvasH: 720,

    // Race
    laps: 3,
    carsCount: 6,
    countdownMs: 3000,

    // Track
    trackWidth: 132,
    trackHalf: 66,
    samplesPerSegment: 26,
    checkpointCount: 8,

    // Player physics (px, seconds)
    accel: 560,
    brake: 900,
    reverseMax: 170,
    maxSpeed: 565,
    offTrackMax: 175,
    drag: 0.55,          // per-second velocity damping on tarmac
    offTrackDrag: 2.4,   // per-second damping on grass/gravel
    steerRate: 2.9,      // rad/s at full lock, scaled by speed
    driftSteerBoost: 1.55,
    driftGrip: 0.35,     // how much velocity follows heading while drifting
    grip: 0.92,          // normal lateral grip (velocity aligns to heading)
    driftBoost: 95,      // px/s kick when a drift ends cleanly on tarmac
    wallBounce: 0.45,    // speed kept after a wall scrape

    // AI
    aiLookahead: 150,
    aiBaseSpeed: 470,

    // Display
    kmhFactor: 0.62,     // px/s -> km/h shown on the HUD

    // Track control points (clockwise loop). Hairpin bottom-left,
    // S-curve across the top, long straight along the bottom.
    controlPoints: [
      [300, 1300], [700, 1420], [1400, 1440], [2050, 1400],
      [2320, 1150], [2280, 750], [2380, 400], [2050, 220],
      [1600, 260], [1350, 380], [1150, 220], [750, 230],
      [420, 420], [380, 800], [520, 1080], [350, 1240]
    ],

    // Cars: player + 5 AI rivals. Distinct colours, names, skill.
    cars: [
      { name: 'YOU',     color: '#ffcf3f', accent: '#1a1a22', skill: 1.00, aggression: 0.50, isPlayer: true },
      { name: 'NOVA',    color: '#ff4d6d', accent: '#2b0a12', skill: 0.99, aggression: 0.80, isPlayer: false },
      { name: 'ORION',   color: '#4dc3ff', accent: '#081826', skill: 0.97, aggression: 0.65, isPlayer: false },
      { name: 'VEGA',    color: '#7dff6a', accent: '#0d220a', skill: 0.95, aggression: 0.55, isPlayer: false },
      { name: 'LYRA',    color: '#c77dff', accent: '#1d0b2e', skill: 0.93, aggression: 0.70, isPlayer: false },
      { name: 'COMET',   color: '#ff8c42', accent: '#2a1404', skill: 0.91, aggression: 0.45, isPlayer: false }
    ]
  };

  return CFG;
})();
