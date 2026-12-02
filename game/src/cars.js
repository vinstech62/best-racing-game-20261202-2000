// AURORA DRIFT — cars: player + AI rivals, racing line, rubber-banding.
// A car is plain state; physics.js moves it, render.js draws it.

var AD_CARS = (function () {
  'use strict';

  var CFG = AD_CONFIG;
  var TRK = AD_TRACK;

  function makeCar(spec, gridSlot) {
    var s = TRK.start;
    // Grid: two columns, staggered behind the start line.
    var row = Math.floor(gridSlot / 2), col = gridSlot % 2;
    var back = 46 + row * 52;
    var lat = col === 0 ? -26 : 26;
    return {
      name: spec.name, color: spec.color, accent: spec.accent,
      skill: spec.skill, aggression: spec.aggression,
      isPlayer: !!spec.isPlayer,
      x: s.x - s.tx * back + s.nx * lat,
      y: s.y - s.ty * back + s.ny * lat,
      angle: Math.atan2(s.ty, s.tx),
      vx: 0, vy: 0, speed: 0,
      sample: 0,           // nearest centerline sample
      progress: -back,     // unwrapped distance along the track (samples)
      lap: 1, lapStart: 0, // lap counting via progress
      lapTimes: [], bestLap: null,
      lastLapMs: null,
      finished: false, finishMs: null,
      // AI state
      lane: (Math.random() - 0.5) * 44,
      mistakeT: Math.random() * 6 + 2,
      wobble: 0,
      // Drift state
      drifting: false, driftTime: 0, driftBoost: 0,
      // Feel
      scrapeT: 0, offTrack: false,
      smokeT: 0,
      autoDrive: false     // debug scenes drive the player car with AI
    };
  }

  function buildField() {
    var cars = [];
    for (var i = 0; i < CFG.cars.length; i++) {
      cars.push(makeCar(CFG.cars[i], i));
    }
    return cars;
  }

  // Rank cars by total progress (lap * total + progress). Returns 1-based
  // position of `car` and a sorted copy.
  function rank(cars, car) {
    var sorted = cars.slice().sort(function (a, b) {
      return totalProgress(b) - totalProgress(a);
    });
    return { position: sorted.indexOf(car) + 1, sorted: sorted };
  }

  function totalProgress(car) {
    return (car.lap - 1) * TRK.total + Math.max(0, car.progress);
  }

  // --- AI driver: steer toward a lookahead point on the racing line,
  // brake for corners, make mistakes, rubber-band to the player. ---
  function aiDrive(car, dt, player, time) {
    var total = TRK.total;
    var look = Math.floor(car.progress) + Math.floor(AD_CONFIG.aiLookahead / 8);
    var idx = ((look % total) + total) % total;
    var s = TRK.samples[idx];

    // Corner ahead: slow down when curvature rises in the next stretch.
    var curveAhead = 0;
    for (var k = 0; k < 14; k++) {
      var c = TRK.samples[((idx + k * 3) % total + total) % total].curve;
      if (c > curveAhead) curveAhead = c;
    }
    // curve is a raw second-difference; ~0.6 is a gentle bend, ~2+ is a hairpin.
    var cornerFactor = Math.max(0.35, 1 - (curveAhead - 0.4) * 0.45);

    // Rubber-band: chase the player when behind, ease off when ahead.
    var gap = totalProgress(player) - totalProgress(car);
    var band = 1;
    if (gap > 0) band = 1 + Math.min(0.14, gap / total * 2.2);   // behind: faster
    else band = 1 - Math.min(0.10, (-gap) / total * 1.6);        // ahead: slower

    var targetSpeed = CFG.aiBaseSpeed * car.skill * cornerFactor * band;

    // Mistakes: every few seconds, wobble or lift off briefly.
    car.mistakeT -= dt;
    if (car.mistakeT <= 0) {
      car.mistakeT = 4 + Math.random() * 7;
      car.wobble = (Math.random() - 0.5) * 1.6;
      if (Math.random() < 0.3) targetSpeed *= 0.55; // lifted off / wide
    }
    car.wobble *= Math.pow(0.4, dt);

    // Target point on the racing line, with the car's own lane offset.
    var tx = s.x + s.nx * car.lane;
    var ty = s.y + s.ny * car.lane;
    var desired = Math.atan2(ty - car.y, tx - car.x);
    var steer = angleDiff(desired, car.angle);
    // Steer input in [-1, 1], eased near the target heading.
    var steerInput = Math.max(-1, Math.min(1, steer * 2.2 + car.wobble));
    var throttle = car.speed < targetSpeed ? 1 : 0;
    var brake = car.speed > targetSpeed * 1.12 ? 1 : 0;
    return { steer: steerInput, throttle: throttle, brake: brake, drift: false };
  }

  function angleDiff(a, b) {
    var d = a - b;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return d;
  }

  return {
    makeCar: makeCar, buildField: buildField, rank: rank,
    totalProgress: totalProgress, aiDrive: aiDrive, angleDiff: angleDiff
  };
})();
