// AURORA DRIFT — audio: tiny WebAudio engine hum, skid noise, chimes.
// Everything starts only after a user gesture; M toggles mute. No files.

var AD_AUDIO = (function () {
  'use strict';

  var ctx = null, master = null, engineOsc = null, engineGain = null,
      skidSrc = null, skidGain = null, skidFilter = null;
  var muted = false;
  var started = false;

  function ensure() {
    if (started) return;
    started = true;
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.5;
      master.connect(ctx.destination);

      // Engine: two detuned saws through a lowpass, pitch follows speed.
      engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 55;
      var osc2 = ctx.createOscillator();
      osc2.type = 'square';
      osc2.frequency.value = 28;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      var lp = ctx.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.value = 900;
      engineOsc.connect(lp); osc2.connect(lp);
      lp.connect(engineGain); engineGain.connect(master);
      engineOsc.start(); osc2.start();
      engineOsc._sub = osc2;

      // Skid: looped white noise through a bandpass.
      var len = ctx.sampleRate * 1;
      var buf = ctx.createBuffer(1, len, ctx.sampleRate);
      var data = buf.getChannelData(0);
      for (var i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      skidSrc = ctx.createBufferSource();
      skidSrc.buffer = buf; skidSrc.loop = true;
      skidFilter = ctx.createBiquadFilter();
      skidFilter.type = 'bandpass'; skidFilter.frequency.value = 900;
      skidFilter.Q.value = 0.8;
      skidGain = ctx.createGain();
      skidGain.gain.value = 0;
      skidSrc.connect(skidFilter); skidFilter.connect(skidGain);
      skidGain.connect(master);
      skidSrc.start();
    } catch (e) {
      ctx = null; // audio unavailable: the game plays silent
    }
  }

  function resume() {
    if (ctx && ctx.state === 'suspended') ctx.resume();
  }

  // Per-frame: engine pitch/volume from speed + throttle, skid from drift.
  function update(speed, throttle, drifting, offTrack) {
    if (!ctx || !engineOsc) return;
    var t = ctx.currentTime;
    var norm = Math.min(1, Math.abs(speed) / 565);
    var target = throttle ? 0.05 + norm * 0.10 : 0.02 + norm * 0.04;
    engineGain.gain.setTargetAtTime(target, t, 0.08);
    engineOsc.frequency.setTargetAtTime(55 + norm * 165 + (drifting ? 30 : 0), t, 0.08);
    engineOsc._sub.frequency.setTargetAtTime(28 + norm * 82, t, 0.08);
    var skid = (drifting || offTrack) && Math.abs(speed) > 120 ? 0.10 : 0;
    skidGain.gain.setTargetAtTime(skid, t, 0.05);
  }

  function beep(freq, dur, vol, when) {
    if (!ctx) return;
    var t = ctx.currentTime + (when || 0);
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.value = freq;
    g.gain.setValueAtTime(vol || 0.25, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + dur + 0.02);
  }

  function countdownBeep(final) {
    if (final) { beep(880, 0.5, 0.35); beep(1320, 0.5, 0.15, 0.02); }
    else beep(440, 0.22, 0.3);
  }

  function checkpoint() { beep(1046, 0.12, 0.2); beep(1568, 0.18, 0.15, 0.07); }

  function fanfare() {
    var notes = [523, 659, 784, 1046, 784, 1046];
    notes.forEach(function (f, i) { beep(f, 0.28, 0.28, i * 0.13); });
  }

  function scrape() {
    if (!ctx) return;
    beep(180, 0.1, 0.12);
  }

  function toggleMute() {
    muted = !muted;
    if (master) master.gain.value = muted ? 0 : 0.5;
    return muted;
  }

  return {
    ensure: ensure, resume: resume, update: update,
    countdownBeep: countdownBeep, checkpoint: checkpoint,
    fanfare: fanfare, scrape: scrape, toggleMute: toggleMute,
    get muted() { return muted; }
  };
})();
