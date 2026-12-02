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
      progress: -back / AD_TRACK.spacing, // unwrapped distance along the track (samples)
      lap: 1, lapStart: 0, // lap counting via progress
      lapTimes: [], bestLap: null,
      lastLapMs: null,
      finished: false, finishMs: null,
      // AI state — each rival holds its own lane across the track width,
      // so the field spreads out instead of piling onto one line.
      lane: [0, -32, 30, -16, 38, -44][gridSlot] || 0,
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
  // `cars` is the whole field, for the overtake check.
  function aiDrive(car, dt, player, time, cars) {
    var total = TRK.total;
    // Steering lookahead (~200 px ahead of the car).
    var look = Math.floor(car.progress) + Math.floor(AD_CONFIG.aiLookahead / TRK.spacing);
    var idx = ((look % total) + total) % total;
    var s = TRK.samples[idx];
    // Braking scan starts at the car's OWN sample, not the lookahead:
    // the scan must see the corner the car is already driving through.
    // Starting it at the lookahead let the car re-accelerate mid-hairpin
    // because the tightening radius under it was never scanned.
    var scanIdx = ((Math.floor(car.progress) % total) + total) % total;

    // Corner ahead: scan the racing line ahead and, for each sample,
    // the fastest speed the corner there allows. A corner far away must
    // not slow the car now: the speed it allows grows with the braking
    // distance left (v² = v_corner² + 2·a·d). Take the minimum.
    // curve is a raw second-difference; ~0.7 is a gentle bend, ~2 is a
    // proper corner, ~3.5+ is the hairpin. At 430 px/s the car cannot
    // turn a 120 px radius, so it must arrive at the hairpin near
    // 150 px/s or it understeers into the wall.

    // Rubber-band: chase the player when behind, ease off when ahead.
    var gap = totalProgress(player) - totalProgress(car);
    var band = 1;
    if (gap > 0) band = 1 + Math.min(0.14, gap / total * 2.2);   // behind: faster
    else band = 1 - Math.min(0.10, (-gap) / total * 1.6);        // ahead: slower

    var targetSpeed = CFG.aiBaseSpeed * car.skill * band;
    for (var k = 0; k < 22; k++) {
      var si = ((scanIdx + k * 2) % total + total) % total;
      // curve = 1/R (per px). Fastest speed that can hold radius R:
      // v/R ≤ max turn rate 3.6·max(0.55, 1−v/763). The two regimes
      // meet at v = 3.6/(1/R + 3.6/763) and v = 1.98·R; take the
      // smaller, with a 0.85 safety margin for the racing line.
      var cv = TRK.samples[si].curve;
      var R = cv > 0.0001 ? 1 / cv : 1e9;
      var cornerSpeed = 0.70 * Math.min(
        3.6 / (1 / R + 3.6 / 763), 1.98 * R, CFG.aiBaseSpeed * car.skill);
      // PATH distance to the sample, not straight-line distance: the
      // hairpin folds back on itself, so a corner 600 px along the track
      // can sit 250 px away as the crow flies — Euclidean distance
      // brakes far too late (and once let the car re-accelerate into
      // the hairpin at 470).
      var dsamp = (((si - car.progress) % total) + total) % total;
      var dist = dsamp * TRK.spacing;
      var reachable = Math.sqrt(cornerSpeed * cornerSpeed + 2 * 180 * dist);
      if (reachable < targetSpeed) targetSpeed = reachable;
    }

    // Mistakes: every few seconds, a small steering wobble or a lift off.
    // The wobble stays small (±0.25 rad/s): anything bigger throws the
    // car into the wall on every corner instead of reading as a mistake.
    car.mistakeT -= dt;
    if (car.mistakeT <= 0) {
      car.mistakeT = 6 + Math.random() * 6;
      car.wobble = (Math.random() - 0.5) * 0.5;
      if (Math.random() < 0.3) targetSpeed *= 0.55; // lifted off / wide
    }
    car.wobble *= Math.pow(0.4, dt);

    // Overtake: if a rival is directly ahead and close, aim for the
    // opposite side of the track instead of ramming their bumper.
    var avoid = 0;
    if (cars) {
      var hx = Math.cos(car.angle), hy = Math.sin(car.angle);
      for (var i = 0; i < cars.length; i++) {
        var o = cars[i];
        if (o === car) continue;
        var ox = o.x - car.x, oy = o.y - car.y;
        var fwd = ox * hx + oy * hy;
        var side = ox * (-hy) + oy * hx;
        if (fwd > 10 && fwd < 120 && Math.abs(side) < 46) {
          avoid = side > 0 ? -48 : 48;
          break;
        }
      }
    }

    // Target point on the racing line, with the car's own lane offset.
    var tx = s.x + s.nx * (car.lane + avoid);
    var ty = s.y + s.ny * (car.lane + avoid);
    // Pure pursuit: the turn rate that puts the car on the target point
    // is ω = v·2·sin(α)/d. Steering by raw angle saturates at full lock
    // on a far lookahead and cuts every corner into the inside wall.
    var tdx = tx - car.x, tdy = ty - car.y;
    var tdist = Math.max(60, Math.hypot(tdx, tdy));
    var desired = Math.atan2(tdy, tdx);
    var alpha = angleDiff(desired, car.angle);
    // Pure pursuit needs a floor on speed: at a standstill v≈0 commands
    // zero steering and the car can never turn away from a wall. The
    // physics already inverts steering while reversing, so the signed
    // floor stays consistent in both directions.
    var vEff = Math.abs(car.speed) < 80 ? (car.speed < 0 ? -80 : 80) : car.speed;
    var omega = vEff * 2 * Math.sin(alpha) / tdist;
    var authority = Math.max(0.55, 1 - Math.abs(car.speed) / (CFG.maxSpeed * 1.35));
    var maxRate = CFG.steerRate * authority;
    // Pure pursuit has a dead zone at α≈π (facing away from the target,
    // sin α ≈ 0): a spun car commands no steering and stays pinned to
    // the wall forever. Blend in a direct heading term when slow, so a
    // stopped or crawling car always turns toward its target.
    var slow = 1 - Math.min(1, Math.abs(car.speed) / 200);
    var steerInput = Math.max(-1, Math.min(1,
      (omega + car.wobble) / maxRate + alpha * 1.5 * slow));
    var throttle = car.speed < targetSpeed ? 1 : 0;
    var brake = car.speed > targetSpeed * 1.02 ? 1 : 0;
    return { steer: steerInput, throttle: throttle, brake: brake, drift: false, targetSpeed: Math.round(targetSpeed) };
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
