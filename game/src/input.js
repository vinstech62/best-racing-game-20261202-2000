// AURORA DRIFT — input: keyboard + mouse. One shared state object;
// main.js reads it every frame. Also owns the "any key / click" gesture
// the audio engine needs before it can start.

var AD_INPUT = (function () {
  'use strict';

  var keys = {};
  var pressed = {};   // edge-triggered: consumed by main.js each frame
  var anyGesture = false;
  var onGesture = null;

  var KEYMAP = {
    ArrowUp: 'up', KeyW: 'up',
    ArrowDown: 'down', KeyS: 'down',
    ArrowLeft: 'left', KeyA: 'left',
    ArrowRight: 'right', KeyD: 'right',
    Space: 'drift',
    KeyP: 'pause', KeyR: 'restart', KeyM: 'mute', Enter: 'confirm'
  };

  function gesture() {
    if (!anyGesture) {
      anyGesture = true;
      if (onGesture) onGesture();
    }
  }

  window.addEventListener('keydown', function (e) {
    var action = KEYMAP[e.code];
    if (action) {
      if (e.code === 'Space' || e.code.indexOf('Arrow') === 0) e.preventDefault();
      if (!keys[action]) pressed[action] = true;
      keys[action] = true;
      gesture();
    }
  });
  window.addEventListener('keyup', function (e) {
    var action = KEYMAP[e.code];
    if (action) keys[action] = false;
  });
  window.addEventListener('mousedown', function () { gesture(); pressed.confirm = true; });
  window.addEventListener('blur', function () {
    for (var k in keys) keys[k] = false;
  });

  // Read + clear edge presses. Call once per frame.
  function consume() {
    var p = pressed;
    pressed = {};
    return p;
  }

  function state() {
    return {
      up: !!keys.up, down: !!keys.down,
      left: !!keys.left, right: !!keys.right,
      drift: !!keys.drift
    };
  }

  return {
    state: state, consume: consume,
    get anyGesture() { return anyGesture; },
    set onGesture(fn) { onGesture = fn; }
  };
})();
