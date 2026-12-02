// AURORA DRIFT — render: camera, cars, skid marks, smoke, sparks,
// speed lines, particles, HUD (DOM) and the minimap. All drawing is
// Canvas 2D; the HUD is DOM so it stays crisp at any size.

var AD_RENDER = (function () {
  'use strict';

  var CFG = AD_CONFIG;
  var TRK = AD_TRACK;

  var canvas, ctx, mini, miniCtx;
  var shakeT = 0, shakeMag = 0;

  // Effects state, owned here.
  var skids = [];    // {x,y,angle,life}
  var smokes = [];   // {x,y,vx,vy,r,life}
  var sparks = [];   // {x,y,vx,vy,life}
  var particles = []; // {x,y,vx,vy,life,color,r}

  function init(canvasEl, miniEl) {
    canvas = canvasEl;
    ctx = canvas.getContext('2d');
    mini = miniEl;
    miniCtx = mini.getContext('2d');
  }

  function addShake(mag, dur) {
    shakeMag = Math.max(shakeMag, mag);
    shakeT = Math.max(shakeT, dur);
  }

  function addSkid(x, y, angle) {
    skids.push({ x: x, y: y, angle: angle, life: 1 });
    if (skids.length > 420) skids.splice(0, skids.length - 420);
  }

  function addSmoke(x, y) {
    smokes.push({
      x: x, y: y,
      vx: (Math.random() - 0.5) * 40, vy: (Math.random() - 0.5) * 40 - 20,
      r: 7 + Math.random() * 8, life: 1
    });
    if (smokes.length > 240) smokes.splice(0, smokes.length - 240);
  }

  function addSparks(x, y) {
    for (var i = 0; i < 10; i++) {
      var a = Math.random() * Math.PI * 2, sp = 120 + Math.random() * 260;
      sparks.push({
        x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 1
      });
    }
  }

  function burst(x, y, color, n) {
    for (var i = 0; i < (n || 18); i++) {
      var a = Math.random() * Math.PI * 2, sp = 60 + Math.random() * 240;
      particles.push({
        x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life: 1, color: color, r: 2 + Math.random() * 3
      });
    }
  }

  function updateFx(dt) {
    var i;
    for (i = skids.length - 1; i >= 0; i--) {
      skids[i].life -= dt * 0.08;
      if (skids[i].life <= 0) skids.splice(i, 1);
    }
    for (i = smokes.length - 1; i >= 0; i--) {
      var s = smokes[i];
      s.life -= dt * 1.1; s.x += s.vx * dt; s.y += s.vy * dt; s.r += 26 * dt;
      if (s.life <= 0) smokes.splice(i, 1);
    }
    for (i = sparks.length - 1; i >= 0; i--) {
      var k = sparks[i];
      k.life -= dt * 2.2; k.x += k.vx * dt; k.y += k.vy * dt;
      k.vx *= 0.92; k.vy *= 0.92;
      if (k.life <= 0) sparks.splice(i, 1);
    }
    for (i = particles.length - 1; i >= 0; i--) {
      var p = particles[i];
      p.life -= dt * 1.4; p.x += p.vx * dt; p.y += p.vy * dt;
      p.vx *= 0.94; p.vy *= 0.94;
      if (p.life <= 0) particles.splice(i, 1);
    }
    if (shakeT > 0) shakeT -= dt;
    else shakeMag = 0;
  }

  // Camera: follow the player with a velocity lookahead, clamped to the world.
  function cameraFor(player) {
    var look = 0.22;
    var cx = player.x + player.vx * look - CFG.canvasW / 2;
    var cy = player.y + player.vy * look - CFG.canvasH / 2;
    var b = TRK.bounds;
    cx = Math.max(b.x - 80, Math.min(cx, b.x + b.w - CFG.canvasW + 80));
    cy = Math.max(b.y - 80, Math.min(cy, b.y + b.h - CFG.canvasH + 80));
    if (shakeT > 0) {
      cx += (Math.random() - 0.5) * shakeMag;
      cy += (Math.random() - 0.5) * shakeMag;
    }
    return { x: cx, y: cy };
  }

  function draw(state, time) {
    var player = state.player;
    var cam = cameraFor(player);
    ctx.save();
    ctx.clearRect(0, 0, CFG.canvasW, CFG.canvasH);
    ctx.translate(-Math.round(cam.x), -Math.round(cam.y));

    TRK.draw(ctx, cam, time);
    drawSkids();
    drawCars(state.cars, time);
    drawSmokes();
    drawSparks();
    drawParticles();
    drawSpeedLines(player);
    ctx.restore();

    drawMinimap(state.cars, player);
  }

  function drawSkids() {
    ctx.save();
    ctx.strokeStyle = 'rgba(10, 10, 14, 0.55)';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    skids.forEach(function (s) {
      ctx.globalAlpha = s.life * 0.55;
      ctx.beginPath();
      ctx.moveTo(s.x - Math.cos(s.angle) * 9, s.y - Math.sin(s.angle) * 9);
      ctx.lineTo(s.x + Math.cos(s.angle) * 9, s.y + Math.sin(s.angle) * 9);
      ctx.stroke();
    });
    ctx.restore();
  }

  function drawCars(cars, time) {
    // Draw far cars first so the player sits on top when overlapping.
    var sorted = cars.slice().sort(function (a, b) {
      return (a.isPlayer ? 1 : 0) - (b.isPlayer ? 1 : 0);
    });
    sorted.forEach(function (car) { drawCar(car, time); });
  }

  function drawCar(car, time) {
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(car.angle);

    // Headlight cones at night.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    var beam = ctx.createLinearGradient(18, 0, 150, 0);
    beam.addColorStop(0, 'rgba(255, 244, 190, 0.30)');
    beam.addColorStop(1, 'rgba(255, 244, 190, 0)');
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(16, -7); ctx.lineTo(150, -42);
    ctx.lineTo(150, 42); ctx.lineTo(16, 7);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.roundRect(-19, -11 + 3, 40, 24, 7);
    ctx.fill();

    // Body.
    ctx.fillStyle = car.color;
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-19, -11, 40, 22, 7);
    ctx.fill();
    ctx.stroke();

    // Cabin + stripe.
    ctx.fillStyle = car.accent;
    ctx.beginPath();
    ctx.roundRect(-6, -8, 13, 16, 4);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillRect(8, -2, 6, 4);

    // Wheels (front pair turns with steering — simplified: fixed angle).
    ctx.fillStyle = '#0c0c10';
    [[12, -12], [12, 10], [-12, -12], [-12, 10]].forEach(function (w) {
      ctx.fillRect(w[0] - 4, w[1] - 2, 9, 5);
    });

    // Player marker: chevron above the car.
    if (car.isPlayer) {
      ctx.rotate(-car.angle);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(0, -30);
      ctx.lineTo(-8, -40); ctx.lineTo(8, -40);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Name tag (world space, unrotated).
    ctx.save();
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = car.isPlayer ? '#ffffff' : 'rgba(255,255,255,0.75)';
    ctx.fillText(car.name, car.x, car.y - 30);
    ctx.restore();
  }

  function drawSmokes() {
    ctx.save();
    smokes.forEach(function (s) {
      ctx.globalAlpha = s.life * 0.45;
      ctx.fillStyle = '#cfd6dd';
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.restore();
  }

  function drawSparks() {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    sparks.forEach(function (k) {
      ctx.globalAlpha = k.life;
      ctx.fillStyle = '#ffd76a';
      ctx.fillRect(k.x - 2, k.y - 2, 4, 4);
    });
    ctx.restore();
  }

  function drawParticles() {
    ctx.save();
    particles.forEach(function (p) {
      ctx.globalAlpha = p.life;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.restore();
  }

  function drawSpeedLines(player) {
    var sp = Math.hypot(player.vx, player.vy);
    if (sp < 380) return;
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,' + Math.min(0.35, (sp - 380) / 900) + ')';
    ctx.lineWidth = 2;
    for (var i = 0; i < 10; i++) {
      var a = Math.random() * Math.PI * 2;
      var r = 180 + Math.random() * 320;
      var x = player.x + Math.cos(a) * r, y = player.y + Math.sin(a) * r;
      var len = 20 + (sp - 380) * 0.12;
      var d = Math.atan2(player.vy, player.vx);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(d) * len, y + Math.sin(d) * len);
      ctx.stroke();
    }
    ctx.restore();
  }

  // --- HUD (DOM) ---
  var hud = {};
  function bindHud(ids) { hud = ids; }

  function fmtMs(ms) {
    if (ms === null || ms === undefined) return '--:--.---';
    var m = Math.floor(ms / 60000), s = Math.floor(ms / 1000) % 60,
        mm = Math.floor(ms % 1000);
    return (m > 0 ? m + ':' : '') +
      (m > 0 ? String(s).padStart(2, '0') : s) + '.' +
      String(mm).padStart(3, '0');
  }

  function updateHud(state) {
    var p = state.player;
    if (hud.lap) hud.lap.textContent = 'LAP ' + Math.min(p.lap, CFG.laps) + '/' + CFG.laps;
    if (hud.speed) hud.speed.textContent = Math.round(Math.abs(p.speed) * CFG.kmhFactor);
    if (hud.pos) {
      var r = AD_CARS.rank(state.cars, p);
      hud.pos.textContent = 'P' + r.position;
      hud.pos.style.color = r.position === 1 ? '#7dff6a' : '#ffffff';
    }
    if (hud.timer) hud.timer.textContent = fmtMs(state.raceMs);
    if (hud.laps) {
      var lines = p.lapTimes.map(function (t, i) {
        return 'LAP ' + (i + 1) + '  ' + fmtMs(t);
      });
      if (p.bestLap !== null) lines.push('BEST  ' + fmtMs(p.bestLap));
      hud.laps.innerHTML = lines.join('<br>');
    }
    if (hud.sector) hud.sector.textContent = 'SECTOR ' + (AD_PHYSICS.sector(p) + 1) + '/' + CFG.checkpointCount;
    if (hud.msg) hud.msg.textContent = state.message || '';
    if (hud.mute) hud.mute.textContent = AD_AUDIO.muted ? 'MUTED (M)' : 'SOUND ON (M)';
  }

  function drawMinimap(cars, player) {
    if (!miniCtx) return;
    var W = mini.width, H = mini.height, b = TRK.bounds;
    var sc = Math.min(W / b.w, H / b.h);
    var ox = (W - b.w * sc) / 2, oy = (H - b.h * sc) / 2;
    miniCtx.clearRect(0, 0, W, H);
    miniCtx.fillStyle = 'rgba(6, 10, 18, 0.85)';
    miniCtx.fillRect(0, 0, W, H);
    miniCtx.strokeStyle = '#37e6ff';
    miniCtx.lineWidth = 2;
    miniCtx.beginPath();
    TRK.samples.forEach(function (s, i) {
      var x = ox + (s.x - b.x) * sc, y = oy + (s.y - b.y) * sc;
      if (i === 0) miniCtx.moveTo(x, y); else miniCtx.lineTo(x, y);
    });
    miniCtx.closePath();
    miniCtx.stroke();
    // Start line tick.
    var st = TRK.start;
    miniCtx.fillStyle = '#ffffff';
    miniCtx.fillRect(ox + (st.x - b.x) * sc - 2, oy + (st.y - b.y) * sc - 2, 4, 4);
    // Cars.
    cars.forEach(function (car) {
      var x = ox + (car.x - b.x) * sc, y = oy + (car.y - b.y) * sc;
      miniCtx.fillStyle = car.color;
      miniCtx.beginPath();
      miniCtx.arc(x, y, car.isPlayer ? 4.5 : 3, 0, Math.PI * 2);
      miniCtx.fill();
      if (car.isPlayer) {
        miniCtx.strokeStyle = '#ffffff';
        miniCtx.lineWidth = 1.5;
        miniCtx.stroke();
      }
    });
  }

  return {
    init: init, draw: draw, updateFx: updateFx,
    addShake: addShake, addSkid: addSkid, addSmoke: addSmoke,
    addSparks: addSparks, burst: burst,
    bindHud: bindHud, updateHud: updateHud, fmtMs: fmtMs,
    sparksFx: function (x, y) { addSparks(x, y); }
  };
})();
