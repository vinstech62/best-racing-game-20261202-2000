// AURORA DRIFT — main: game loop, state machine (title / countdown /
// race / paused / finished), race flow, results, debug ?scene= presets.
// Fully playable with no parameters; ?scene= only presets initial state
// for screenshots.

var AD_MAIN = (function () {
  'use strict';

  var CFG = AD_CONFIG;
  var canvas, overlay, titleEl, resultsEl, countEl;
  var cars, player;
  var state = 'title';       // title | countdown | race | paused | finished
  var raceMs = 0, countMs = 0, countStep = -1;
  var lastT = 0, message = '', messageT = 0, lastPos = 6;
  var bestTotal = null;
  var scene = null;

  var fx = {
    sparks: function (x, y) { AD_RENDER.addSparks(x, y); }
  };

  function $(id) { return document.getElementById(id); }

  function init() {
    canvas = $('game');
    canvas.width = CFG.canvasW;
    canvas.height = CFG.canvasH;
    overlay = $('overlay');
    titleEl = $('title');
    resultsEl = $('results');
    countEl = $('countdown');

    AD_RENDER.init(canvas, $('minimap'));
    AD_RENDER.bindHud({
      lap: $('hud-lap'), speed: $('hud-speed').querySelector('b'), pos: $('hud-pos'),
      timer: $('hud-timer'), laps: $('hud-laps'), sector: $('hud-sector'),
      msg: $('hud-msg'), mute: $('hud-mute')
    });

    try {
      var b = window.localStorage.getItem('aurora-drift-best');
      if (b) bestTotal = parseInt(b, 10);
    } catch (e) { bestTotal = null; }
    if (bestTotal !== null) {
      $('best-time').textContent = 'BEST TIME  ' + AD_RENDER.fmtMs(bestTotal);
    }

    var params = new URLSearchParams(window.location.search);
    scene = params.get('scene');

    resetRace();
    AD_INPUT.onGesture = function () {
      AD_AUDIO.ensure();
      AD_AUDIO.resume();
    };

    if (scene === 'start') startCountdown();
    else if (scene === 'race') presetRace();
    else if (scene === 'drift') presetDrift();
    else if (scene === 'finish') presetFinish();
    else showTitle();

    window.requestAnimationFrame(loop);
  }

  function resetRace() {
    cars = AD_CARS.buildField();
    player = cars[0];
    raceMs = 0;
    countMs = 0; countStep = -1;
    message = ''; messageT = 0; lastPos = 6;
    cars.forEach(function (c) { c.lapStart = 0; });
    showOnly(null);
    updateHudState();
  }

  function showOnly(el) {
    [titleEl, resultsEl, countEl].forEach(function (n) {
      if (n) n.style.display = 'none';
    });
    if (el) el.style.display = 'block';
  }

  function showTitle() {
    state = 'title';
    showOnly(titleEl);
    updateHudState();
  }

  function startCountdown() {
    resetRace();
    state = 'countdown';
    countMs = 0; countStep = -1;
    showOnly(countEl);
    updateHudState();
  }

  function startRace() {
    state = 'race';
    showOnly(null);
    setMessage('GO!', 1.2);
  }

  function finishRace() {
    state = 'finished';
    var r = AD_CARS.rank(cars, player);
    var isBest = bestTotal === null || raceMs < bestTotal;
    if (isBest) {
      bestTotal = raceMs;
      try { window.localStorage.setItem('aurora-drift-best', String(raceMs)); } catch (e) {}
    }
    AD_AUDIO.fanfare();
    // Results screen.
    $('res-pos').textContent = 'P' + r.position + ' / ' + cars.length;
    $('res-time').textContent = 'TOTAL  ' + AD_RENDER.fmtMs(raceMs);
    $('res-best').textContent = 'BEST LAP  ' + AD_RENDER.fmtMs(player.bestLap);
    $('res-laps').innerHTML = player.lapTimes.map(function (t, i) {
      return 'LAP ' + (i + 1) + ' — ' + AD_RENDER.fmtMs(t);
    }).join('<br>');
    $('res-note').textContent = isBest
      ? 'NEW BEST TIME!'
      : 'Best: ' + AD_RENDER.fmtMs(bestTotal) + ' — press R to race again';
    showOnly(resultsEl);
    updateHudState();
  }

  // --- debug ?scene= presets (initial state only; the game still plays) ---
  function placeOnTrack(car, frac, lat, speed) {
    var idx = Math.floor(frac * AD_TRACK.total);
    var s = AD_TRACK.samples[idx];
    car.x = s.x + s.nx * lat;
    car.y = s.y + s.ny * lat;
    car.angle = Math.atan2(s.ty, s.tx);
    car.sample = idx;
    car._prevSample = idx;
    car._px = car.x; car._py = car.y;
    car.progress = idx;
    car.speed = speed || 0;
    car.vx = Math.cos(car.angle) * car.speed;
    car.vy = Math.sin(car.angle) * car.speed;
  }

  function presetRace() {
    // Mid-race, lap 2, flat out on the long bottom straight (the
    // start/finish straight), pack close, at speed.
    resetRace();
    state = 'race';
    raceMs = 50000;
    player.lap = 2;
    player.lapStart = 36000;
    player.lapTimes = [36000];
    player.bestLap = 36000;
    placeOnTrack(player, 0.10, -14, 430);
    player.progress = AD_TRACK.total + Math.floor(AD_TRACK.total * 0.10);
    cars.forEach(function (c, i) {
      if (c.isPlayer) return;
      var frac = 0.10 + (i % 2 === 0 ? 0.014 : -0.011) - (i * 0.003);
      placeOnTrack(c, frac, (i % 2 === 0 ? 18 : -30), 400 + i * 8);
      c.lap = 2;
      c.lapStart = 36000;
      c.progress = AD_TRACK.total + Math.floor(frac * AD_TRACK.total);
      c.autoDrive = false;
    });
    player.autoDrive = true; // keeps the shot alive: the car drives itself
    lastPos = AD_CARS.rank(cars, player).position; // no fake P6→P1 message
    showOnly(null);
    updateHudState();
  }

  function presetDrift() {
    // Mid-drift through the hairpin (frac ~0.97), smoke + skid marks seeded.
    resetRace();
    state = 'race';
    raceMs = 45000;
    player.lap = 2;
    // lapStart 10.1s: the car crosses the line ~0.9s after the shot, so
    // the completed lap-2 time reads ~35.8s, matching lap 1.
    player.lapStart = 10100;
    player.lapTimes = [35800];
    player.bestLap = 35800;
    placeOnTrack(player, 0.97, 10, 320);
    player.progress = AD_TRACK.total + Math.floor(AD_TRACK.total * 0.97);
    player.drifting = true;
    player.driftTime = 0.6;
    player.autoDrive = true;
    cars.forEach(function (c, i) {
      if (c.isPlayer) return;
      var frac = 0.97 - 0.03 - i * 0.012;
      placeOnTrack(c, frac, (i % 2 === 0 ? 20 : -24), 280 + i * 5);
      c.lap = 2;
      c.lapStart = 35800;
      c.progress = AD_TRACK.total + Math.floor(frac * AD_TRACK.total);
    });
    // Seed skid marks + smoke along the hairpin entry.
    for (var k = 0; k < 26; k++) {
      var f = 0.97 - k * 0.0016;
      var s = AD_TRACK.samples[Math.floor(f * AD_TRACK.total)];
      AD_RENDER.addSkid(s.x + s.nx * (10 - k * 0.4), s.y + s.ny * (10 - k * 0.4),
        Math.atan2(s.ty, s.tx));
      if (k % 2 === 0) AD_RENDER.addSmoke(s.x + s.nx * 14, s.y + s.ny * 14);
    }
    lastPos = AD_CARS.rank(cars, player).position; // no fake position message
    showOnly(null);
    updateHudState();
  }

  function presetFinish() {
    resetRace();
    state = 'finished';
    raceMs = 111700;
    player.lap = 4;
    player.lapTimes = [36000, 37500, 38200];
    player.bestLap = 36000;
    player.finished = true;
    player.finishMs = raceMs;
    player.progress = 3 * AD_TRACK.total + 5;
    // Rivals stay parked on the grid near the line; only their lap /
    // progress / finish values are set, so the HUD rank agrees with the
    // results screen (P2: NOVA finished just ahead of the player).
    cars.forEach(function (c, i) {
      if (c.isPlayer) return;
      c.finished = true;
      if (i === 1) {
        c.lap = 4;
        c.progress = 3 * AD_TRACK.total + 20;
        c.finishMs = 131020;
      } else {
        c.lap = 3;
        c.progress = 3 * AD_TRACK.total - 60 - i * 120;
        c.finishMs = raceMs + 2400 + i * 1800;
      }
    });
    $('res-pos').textContent = 'P2 / 6';
    $('res-time').textContent = 'TOTAL  ' + AD_RENDER.fmtMs(raceMs);
    $('res-best').textContent = 'BEST LAP  ' + AD_RENDER.fmtMs(player.bestLap);
    $('res-laps').innerHTML = player.lapTimes.map(function (t, i) {
      return 'LAP ' + (i + 1) + ' — ' + AD_RENDER.fmtMs(t);
    }).join('<br>');
    $('res-note').textContent = 'NEW BEST TIME! — press R to race again';
    showOnly(resultsEl);
    updateHudState();
  }

  function setMessage(text, dur) {
    message = text;
    messageT = dur || 2;
  }

  function updateHudState() {
    AD_RENDER.updateHud({
      player: player, cars: cars, raceMs: raceMs, message: message
    });
  }

  // --- main loop ---
  function loop(t) {
    window.requestAnimationFrame(loop);
    var dt = Math.min(0.05, (t - lastT) / 1000 || 0.016);
    lastT = t;
    var pressed = AD_INPUT.consume();
    var input = AD_INPUT.state();

    if (pressed.mute) AD_AUDIO.toggleMute();
    if (pressed.restart && (state === 'race' || state === 'paused' || state === 'finished')) {
      startCountdown();
    }
    if (pressed.pause && (state === 'race' || state === 'paused')) {
      state = state === 'race' ? 'paused' : 'race';
      setMessage(state === 'paused' ? 'PAUSED — P to resume' : '', 0.1);
    }

    if (state === 'title') {
      if (pressed.confirm) startCountdown();
      idleCamera(dt);
    } else if (state === 'countdown') {
      countMs += dt * 1000;
      var step = Math.floor(countMs / 1000); // 0,1,2,3
      if (step !== countStep) {
        countStep = step;
        if (step < 3) {
          countEl.textContent = String(3 - step);
          countEl.style.color = '#ffcf3f';
          AD_AUDIO.countdownBeep(false);
        } else {
          countEl.textContent = 'GO!';
          countEl.style.color = '#7dff6a';
          AD_AUDIO.countdownBeep(true);
          startRace();
        }
      }
      // Cars sit on the grid, engines revving.
      AD_AUDIO.update(0, true, false, false);
    } else if (state === 'race') {
      raceMs += dt * 1000;
      stepRace(dt, input, pressed);
    } else if (state === 'paused') {
      // Frozen; HUD still updates.
    } else if (state === 'finished') {
      if (pressed.confirm) startCountdown();
      // Cars cruise on; the player car coasts.
      cars.forEach(function (c) {
        if (!c.finished) {
          var ctrl = AD_CARS.aiDrive(c, dt, player, t, cars);
          AD_PHYSICS.stepCar(c, ctrl, dt, fx);
        }
      });
      AD_PHYSICS.collide(cars);
    }

    if (messageT > 0) {
      messageT -= dt;
      if (messageT <= 0) message = '';
    }

    AD_RENDER.updateFx(dt);
    AD_RENDER.draw({ player: player, cars: cars, raceMs: raceMs, message: message }, t);
    if (state !== 'title') updateHudState();
    else AD_RENDER.updateHud({ player: player, cars: cars, raceMs: 0, message: '' });
  }

  // Title screen: slow camera drift around the start straight.
  var idleT = 0;
  function idleCamera(dt) {
    idleT += dt;
    var s = AD_TRACK.start;
    player.x = s.x + Math.cos(idleT * 0.08) * 260;
    player.y = s.y + Math.sin(idleT * 0.08) * 160;
    player.vx = 0; player.vy = 0;
  }

  function stepRace(dt, input, pressed) {
    // Player control (or autopilot in ?scene=race / ?scene=drift).
    var ctrl;
    if (player.autoDrive) {
      ctrl = AD_CARS.aiDrive(player, dt, player, performance.now(), cars);
      ctrl.drift = player.drifting;
      if (scene === 'drift' && !player.drifting && player.speed > 150) {
        ctrl.drift = true; // keep sliding through the hairpin for the shot
      }
    } else {
      ctrl = {
        steer: (input.left ? -1 : 0) + (input.right ? 1 : 0),
        throttle: input.up ? 1 : 0,
        brake: input.down ? 1 : 0,
        drift: input.drift
      };
    }
    var ev = AD_PHYSICS.stepCar(player, ctrl, dt, fx);
    if (ev.scraped) {
      AD_RENDER.addShake(7, 0.25);
      AD_AUDIO.scrape();
    }
    if (player.drifting) {
      // Skid marks at the rear wheels + smoke.
      var bx = player.x - Math.cos(player.angle) * 14;
      var by = player.y - Math.sin(player.angle) * 14;
      AD_RENDER.addSkid(bx, by, player.angle);
      player.smokeT -= dt;
      if (player.smokeT <= 0) {
        AD_RENDER.addSmoke(bx, by);
        player.smokeT = 0.03;
      }
    }

    // AI rivals.
    cars.forEach(function (c) {
      if (c.isPlayer || c.finished) return;
      var cCtrl = AD_CARS.aiDrive(c, dt, player, performance.now(), cars);
      AD_PHYSICS.stepCar(c, cCtrl, dt, fx);
    });
    AD_PHYSICS.collide(cars);

    // Lap + finish logic.
    cars.forEach(function (c) {
      var res = AD_PHYSICS.lapCheck(c, raceMs, CFG.laps);
      if (res === 'lap' && c.isPlayer) {
        AD_AUDIO.checkpoint();
        var s = AD_TRACK.samples[c.sample];
        AD_RENDER.burst(s.x, s.y, '#7dff6a', 16);
        if (c.lap <= CFG.laps) setMessage('LAP ' + c.lap + '/' + CFG.laps, 2);
      }
      if (res === 'finish' && c.isPlayer) finishRace();
    });

    // Position changes.
    var r = AD_CARS.rank(cars, player);
    if (r.position !== lastPos) {
      if (r.position < lastPos) setMessage('P' + lastPos + ' → P' + r.position + '!', 1.6);
      lastPos = r.position;
    }

    // Audio follows the player.
    AD_AUDIO.update(player.speed, !!ctrl.throttle, player.drifting, player.offTrack);
  }

  document.addEventListener('DOMContentLoaded', init);

  // Debug handle for headless playtests (read-only state, no cheats).
  window.AD_DEBUG = {
    get cars() { return cars; },
    get player() { return player; },
    get state() { return state; },
    get raceMs() { return raceMs; }
  };

  return { init: init };
})();
