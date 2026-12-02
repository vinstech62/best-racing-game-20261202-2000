// AURORA DRIFT — track: closed-circuit geometry, checkpoints, drawing.
// The circuit is a Catmull-Rom loop through AD_CONFIG.controlPoints.
// Centerline samples carry point, tangent and curvature for AI + physics.

var AD_TRACK = (function () {
  'use strict';

  var CFG = AD_CONFIG;
  var pts = CFG.controlPoints;
  var N = pts.length;
  var per = CFG.samplesPerSegment;

  // Catmull-Rom sample of one segment.
  function catmull(p0, p1, p2, p3, t) {
    var t2 = t * t, t3 = t2 * t;
    return [
      0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t +
        (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
        (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
      0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t +
        (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
        (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)
    ];
  }

  // Build centerline samples: {x, y, tx, ty, nx, ny, curve}
  var samples = [];
  for (var i = 0; i < N; i++) {
    var p0 = pts[(i - 1 + N) % N], p1 = pts[i],
        p2 = pts[(i + 1) % N], p3 = pts[(i + 2) % N];
    for (var s = 0; s < per; s++) {
      var p = catmull(p0, p1, p2, p3, s / per);
      samples.push({ x: p[0], y: p[1], tx: 0, ty: 0, nx: 0, ny: 0, curve: 0 });
    }
  }
  var total = samples.length;

  // Tangents and normals from neighbours.
  for (var j = 0; j < total; j++) {
    var a = samples[(j - 1 + total) % total], b = samples[(j + 1) % total],
        c = samples[j];
    var dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
    c.tx = dx / len; c.ty = dy / len;
    c.nx = -c.ty; c.ny = c.tx;
  }

  // Average centerline spacing between samples (for AI lookahead math).
  var trackLen = 0;
  for (var li = 0; li < total; li++) {
    var sA = samples[li], sB = samples[(li + 1) % total];
    trackLen += Math.hypot(sB.x - sA.x, sB.y - sA.y);
  }
  var spacing = trackLen / total;

  // Smooth curvature, second pass (needs all tangents set first):
  // heading change over a ±6-sample window divided by the arc length.
  // The raw second difference spikes at isolated samples (the AI's
  // braking scan samples every other one and can miss the spike
  // entirely), while the windowed value reads the hairpin as tight
  // along its whole length. c.curve = 1/R (per px).
  for (var k = 0; k < total; k++) {
    var tA = samples[(k - 6 + total) % total], tB = samples[(k + 6) % total];
    var hA = Math.atan2(tA.ty, tA.tx), hB = Math.atan2(tB.ty, tB.tx);
    var dH = hB - hA;
    while (dH > Math.PI) dH -= Math.PI * 2;
    while (dH < -Math.PI) dH += Math.PI * 2;
    samples[k].curve = Math.abs(dH) / (12 * spacing);
  }

  var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  samples.forEach(function (s) {
    if (s.x < minX) minX = s.x; if (s.x > maxX) maxX = s.x;
    if (s.y < minY) minY = s.y; if (s.y > maxY) maxY = s.y;
  });
  var bounds = {
    x: minX - 220, y: minY - 220,
    w: (maxX - minX) + 440, h: (maxY - minY) + 440
  };

  // Nearest centerline sample to (x, y). With a hint (the car's last
  // sample) the search stays LOCAL (a few samples either side): the
  // hairpin folds back on itself, so a whole-track search flips to the
  // wrong leg — and even a wide window lets the nearest sample jump
  // ahead when the car cuts a corner, which drags the AI lookahead
  // around the bend and feeds a cut-inside spiral. The car moves
  // under one sample per frame, so a tight window cannot lose it.
  function nearest(x, y, hint) {
    var best = hint || 0, bestD = Infinity;
    var lo, hi;
    if (hint === undefined || hint === null) { lo = 0; hi = total; }
    else { lo = hint - 8; hi = hint + 12; }
    for (var i = lo; i < hi; i++) {
      var idx = ((i % total) + total) % total;
      var dx = samples[idx].x - x, dy = samples[idx].y - y;
      var d = dx * dx + dy * dy;
      if (d < bestD) { bestD = d; best = idx; }
    }
    return { index: best, dist: Math.sqrt(bestD), signed: 0 };
  }

  // Signed lateral offset from the centerline at sample i.
  function lateral(x, y, i) {
    var s = samples[i];
    return (x - s.x) * s.nx + (y - s.y) * s.ny;
  }

  // Checkpoint gates: evenly spaced sample indices around the loop.
  var gates = [];
  for (var g = 0; g < CFG.checkpointCount; g++) {
    gates.push(Math.floor(g * total / CFG.checkpointCount));
  }

  // Start/finish line sits at sample 0 (bottom straight, heading east).
  var start = samples[0];

  function draw(ctx, cam, time) {
    var half = CFG.trackHalf;

    // --- ground: night grass with a subtle aurora wash ---
    var grd = ctx.createLinearGradient(bounds.x, bounds.y, bounds.x + bounds.w, bounds.y + bounds.h);
    grd.addColorStop(0, '#0a1f16');
    grd.addColorStop(0.5, '#0c241c');
    grd.addColorStop(1, '#0a1a24');
    ctx.fillStyle = grd;
    ctx.fillRect(bounds.x, bounds.y, bounds.w, bounds.h);

    // Aurora bands drifting over the grass.
    ctx.save();
    ctx.globalAlpha = 0.10 + 0.04 * Math.sin(time * 0.0004);
    for (var b = 0; b < 3; b++) {
      ctx.fillStyle = b === 0 ? '#37e6a0' : (b === 1 ? '#4dc3ff' : '#c77dff');
      ctx.beginPath();
      var yBase = bounds.y + bounds.h * (0.25 + b * 0.28) + Math.sin(time * 0.0003 + b * 2.1) * 40;
      ctx.moveTo(bounds.x, yBase);
      for (var x = bounds.x; x <= bounds.x + bounds.w; x += 90) {
        ctx.lineTo(x, yBase + Math.sin(x * 0.004 + time * 0.0006 + b) * 46);
      }
      ctx.lineTo(bounds.x + bounds.w, yBase + 130);
      ctx.lineTo(bounds.x, yBase + 130);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Speckled grass texture (deterministic dots).
    ctx.fillStyle = 'rgba(255,255,255,0.03)';
    for (var d = 0; d < 260; d++) {
      var gx = bounds.x + ((d * 397) % bounds.w);
      var gy = bounds.y + ((d * 631) % bounds.h);
      ctx.fillRect(gx, gy, 3, 3);
    }

    // --- gravel runoff: wide soft band under the asphalt ---
    drawRibbon(ctx, half + 34, '#1c1a20');
    drawRibbon(ctx, half + 26, '#232028');

    // --- asphalt ---
    drawRibbon(ctx, half, '#26262e');
    drawRibbon(ctx, half - 6, '#2b2b34');

    // --- centre dashed line ---
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 214, 90, 0.55)';
    ctx.lineWidth = 4;
    ctx.setLineDash([26, 34]);
    ctx.beginPath();
    samples.forEach(function (s, i) {
      if (i === 0) ctx.moveTo(s.x, s.y); else ctx.lineTo(s.x, s.y);
    });
    ctx.closePath();
    ctx.stroke();
    ctx.restore();

    // --- neon edges (cyan outer, magenta inner glow) ---
    ctx.save();
    ctx.shadowColor = '#37e6ff';
    ctx.shadowBlur = 14;
    ctx.strokeStyle = '#37e6ff';
    ctx.lineWidth = 3;
    strokeOffset(ctx, half - 3);
    ctx.restore();
    ctx.save();
    ctx.shadowColor = '#ff4dd8';
    ctx.shadowBlur = 12;
    ctx.strokeStyle = 'rgba(255, 77, 216, 0.8)';
    ctx.lineWidth = 2;
    strokeOffset(ctx, -(half - 3));
    ctx.restore();

    // --- start / finish: checkered line across the track ---
    drawStartLine(ctx);

    // --- corner markers: numbered boards at the hairpin + S-curve ---
    drawCornerBoard(ctx, 'HAIRPIN', 0.86);
    drawCornerBoard(ctx, 'S-CURVES', 0.42);
  }

  // Stroke the centerline path offset laterally by `off` px.
  function strokeOffset(ctx, off) {
    ctx.beginPath();
    samples.forEach(function (s, i) {
      var x = s.x + s.nx * off, y = s.y + s.ny * off;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.stroke();
  }

  // Filled ribbon along the centerline, width w.
  function drawRibbon(ctx, w, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (var i = 0; i < total; i++) {
      var s = samples[i];
      var x = s.x + s.nx * w, y = s.y + s.ny * w;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    for (var j = total - 1; j >= 0; j--) {
      var s2 = samples[j];
      ctx.lineTo(s2.x - s2.nx * w, s2.y - s2.ny * w);
    }
    ctx.closePath();
    ctx.fill();
  }

  function drawStartLine(ctx) {
    var s = start, half = CFG.trackHalf;
    var cols = 8, rows = 2, cell = (half * 2) / cols;
    for (var r = 0; r < rows; r++) {
      for (var c = 0; c < cols; c++) {
        var lat = -half + c * cell + cell / 2;
        var along = (r - 0.5) * cell;
        var x = s.x + s.nx * lat + s.tx * along;
        var y = s.y + s.ny * lat + s.ty * along;
        ctx.fillStyle = (r + c) % 2 === 0 ? '#f4f4f4' : '#14141a';
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(Math.atan2(s.ty, s.tx));
        ctx.fillRect(-cell / 2, -cell / 2, cell + 1, cell + 1);
        ctx.restore();
      }
    }
    // "START" painted on the straight just before the line.
    ctx.save();
    ctx.translate(s.x - s.tx * 90, s.y - s.ty * 90);
    ctx.rotate(Math.atan2(s.ty, s.tx));
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = 'bold 44px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('START', 0, 0);
    ctx.restore();
  }

  function drawCornerBoard(ctx, label, frac) {
    var s = samples[Math.floor(frac * total)];
    ctx.save();
    ctx.translate(s.x + s.nx * (CFG.trackHalf + 62), s.y + s.ny * (CFG.trackHalf + 62));
    ctx.fillStyle = 'rgba(8, 12, 20, 0.85)';
    ctx.strokeStyle = '#37e6ff';
    ctx.lineWidth = 2;
    ctx.font = 'bold 20px system-ui, sans-serif';
    var w = ctx.measureText(label).width + 36;
    ctx.beginPath();
    ctx.roundRect(-w / 2, -20, w, 40, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#bff6ff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 0, 1);
    ctx.restore();
  }

  return {
    samples: samples, total: total, bounds: bounds, gates: gates, start: start,
    spacing: spacing,
    nearest: nearest, lateral: lateral, draw: draw
  };
})();
