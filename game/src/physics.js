// AURORA DRIFT — physics: car movement, drift, walls, off-track,
// collisions, and lap / checkpoint logic (no lap cheating: progress is
// unwrapped distance along the centerline, so cutting a corner or
// driving backwards can never gain a lap).

var AD_PHYSICS = (function () {
  'use strict';

  var CFG = AD_CONFIG;
  var TRK = AD_TRACK;

  // Advance one car by dt seconds. `ctrl` = {steer, throttle, brake, drift}.
  // Returns an events object for sound/particles: {scraped, offTrack, drift}.
  function stepCar(car, ctrl, dt, fx) {
    var half = CFG.trackHalf;
    var ev = { scraped: false, offTrack: false, drift: false };

    // --- steering: sharper at low speed, calmer at full speed ---
    // NOTE: steering only inverts when clearly reversing (speed < -30).
    // Inverting on the noisy sign of a near-zero speed flips the steering
    // every frame and traps the car facing the wall forever.
    var speedAbs = Math.abs(car.speed);
    var reversing = car.speed < -30;
    var steerAuthority = Math.max(0.55, 1 - speedAbs / (CFG.maxSpeed * 1.35));
    var steerRate = CFG.steerRate * steerAuthority *
      (car.drifting ? CFG.driftSteerBoost : 1);
    car.angle += ctrl.steer * steerRate * dt * (reversing ? -1 : 1);

    // --- longitudinal: throttle / brake / reverse ---
    if (ctrl.throttle) car.speed += CFG.accel * dt;
    if (ctrl.brake) {
      if (car.speed > 30) car.speed -= CFG.brake * dt;
      else car.speed -= CFG.accel * 0.45 * dt; // reverse
    }
    if (!ctrl.throttle && !ctrl.brake) car.speed -= car.speed * 0.35 * dt;

    // --- drift: hold Space while turning at speed ---
    var wantDrift = ctrl.drift && speedAbs > 120 && Math.abs(ctrl.steer) > 0.25;
    if (wantDrift && !car.drifting) { car.drifting = true; car.driftTime = 0; }
    if (car.drifting) {
      car.driftTime += dt;
      ev.drift = true;
      if (!wantDrift) {
        // Clean exit on tarmac: small boost out of the corner.
        car.drifting = false;
        if (!car.offTrack) {
          car.speed += Math.min(CFG.driftBoost, 30 + car.driftTime * 40);
        }
        car.driftTime = 0;
      }
    }

    // --- velocity follows heading, with grip (less while drifting) ---
    var grip = car.drifting ? CFG.driftGrip : CFG.grip;
    var hx = Math.cos(car.angle), hy = Math.sin(car.angle);
    var fwd = car.vx * hx + car.vy * hy;
    var latX = car.vx - hx * fwd, latY = car.vy - hy * fwd;
    var latDamp = Math.pow(1 - grip, dt * 60);
    car.vx = hx * car.speed + latX * latDamp;
    car.vy = hy * car.speed + latY * latDamp;

    // Cap speed, integrate.
    var v = Math.hypot(car.vx, car.vy);
    var cap = car.offTrack ? CFG.offTrackMax : CFG.maxSpeed * 1.12;
    if (v > cap) { car.vx *= cap / v; car.vy *= cap / v; }
    car.x += car.vx * dt;
    car.y += car.vy * dt;

    // --- track position: nearest sample, lateral offset, surface ---
    var near = TRK.nearest(car.x, car.y, car.sample);
    car.sample = near.index;
    var lat = TRK.lateral(car.x, car.y, near.index);
    var carHalf = 20;
    car.offTrack = Math.abs(lat) > half - 6;
    if (car.offTrack) {
      ev.offTrack = true;
      car.speed -= car.speed * CFG.offTrackDrag * dt;
      car.vx -= car.vx * CFG.offTrackDrag * dt;
      car.vy -= car.vy * CFG.offTrackDrag * dt;
    }

    // --- wall: hard edge past the gravel, scrape + bounce ---
    var limit = half + 30;
    if (Math.abs(lat) > limit - carHalf) {
      var s = TRK.samples[near.index];
      var over = Math.abs(lat) - (limit - carHalf);
      var side = lat > 0 ? 1 : -1;
      car.x -= s.nx * side * over;
      car.y -= s.ny * side * over;
      // Kill the velocity component into the wall, keep the rest.
      var into = car.vx * s.nx * side + car.vy * s.ny * side;
      if (into > 0) {
        car.vx -= s.nx * side * into * (1 + CFG.wallBounce);
        car.vy -= s.ny * side * into * (1 + CFG.wallBounce);
      }
      if (speedAbs > 120 && car.scrapeT <= 0) {
        ev.scraped = true;
        car.scrapeT = 0.25;
        // One speed cut per scrape event — never per frame, or a car
        // sliding along a wall bleeds to a crawl in under a second.
        // (car.speed is rebuilt from vx/vy below, so the cut lives in the
        // velocity: shave the tangential component a little too.)
        car.vx *= 0.94; car.vy *= 0.94;
        if (fx) fx.sparks(car.x + s.nx * side * -18, car.y + s.ny * side * -18);
      }
    }
    if (car.scrapeT > 0) car.scrapeT -= dt;

    // --- progress along the track (unwrapped) ---
    // Project the car's actual movement onto the centerline tangent:
    // counting nearest-sample jumps lets progress run ahead of the car
    // whenever the lookup favours a sample further along the track
    // (cutting a corner), which once "completed" a lap in 16 s on an
    // 11 200 px circuit. Movement projection cannot jump.
    var pdx = car.x - (car._px === undefined ? car.x : car._px);
    var pdy = car.y - (car._py === undefined ? car.y : car._py);
    var sT = TRK.samples[near.index];
    car.progress += (pdx * sT.tx + pdy * sT.ty) / TRK.spacing;
    car._px = car.x; car._py = car.y;
    car._prevSample = near.index;

    car.speed = Math.hypot(car.vx, car.vy) *
      (car.vx * hx + car.vy * hy >= 0 ? 1 : -1);
    return ev;
  }

  // Simple circle repulsion between cars so they cannot overlap.
  function collide(cars) {
    for (var i = 0; i < cars.length; i++) {
      for (var j = i + 1; j < cars.length; j++) {
        var a = cars[i], b = cars[j];
        var dx = b.x - a.x, dy = b.y - a.y;
        var d = Math.hypot(dx, dy);
        var min = 36;
        if (d > 0.01 && d < min) {
          var push = (min - d) / 2;
          var nx = dx / d, ny = dy / d;
          a.x -= nx * push; a.y -= ny * push;
          b.x += nx * push; b.y += ny * push;
          // Exchange a little speed along the push axis.
          var rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
          if (rel < 0) {
            a.vx += nx * rel * 0.4; a.vy += ny * rel * 0.4;
            b.vx -= nx * rel * 0.4; b.vy -= ny * rel * 0.4;
          }
        }
      }
    }
  }

  // Lap bookkeeping after a step: returns 'lap' / 'finish' / null.
  // A lap only counts when the unwrapped progress passes the start line
  // having covered the whole loop (progress >= lap * total).
  function lapCheck(car, raceMs, totalLaps) {
    if (car.finished) return null;
    var lapEnd = car.lap * TRK.total;
    if (car.progress >= lapEnd) {
      var lapMs = raceMs - car.lapStart;
      car.lapTimes.push(lapMs);
      car.lastLapMs = lapMs;
      if (car.bestLap === null || lapMs < car.bestLap) car.bestLap = lapMs;
      car.lapStart = raceMs;
      car.lap++;
      if (car.lap > totalLaps) {
        car.finished = true;
        car.finishMs = raceMs;
        return 'finish';
      }
      return 'lap';
    }
    return null;
  }

  // Current sector (0..checkpointCount-1) inside the lap, for the HUD.
  function sector(car) {
    var inLap = ((car.progress % TRK.total) + TRK.total) % TRK.total;
    return Math.floor(inLap / TRK.total * CFG.checkpointCount);
  }

  return {
    stepCar: stepCar, collide: collide, lapCheck: lapCheck, sector: sector
  };
})();
