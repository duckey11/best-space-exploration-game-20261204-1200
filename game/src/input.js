// Keyboard and pointer input. Held keys give thrust, turning and braking; one-shot presses
// (scan, pause, mute, restart, ship choice) are queued as bit flags and taken once by the loop,
// so a press between two frames is never lost and never counted twice. A mouse click is kept
// as a screen point and taken once, for the scan pulse.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_MUTE = 4;
export const ACTION_RESTART = 8;
export const ACTION_SCAN = 16;
export const ACTION_SHIP_1 = 32;
export const ACTION_SHIP_2 = 64;
export const ACTION_SHIP_3 = 128;

const THRUST = new Set(['KeyW', 'ArrowUp']);
const LEFT = new Set(['KeyA', 'ArrowLeft']);
const RIGHT = new Set(['KeyD', 'ArrowRight']);
const BRAKE = new Set(['KeyS', 'Space', 'ArrowDown']);
const CONFIRM = new Set(['Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const MUTE = new Set(['KeyM']);
const RESTART = new Set(['KeyR']);
const SCAN = new Set(['KeyE']);
const SHIP_KEYS = { Digit1: ACTION_SHIP_1, Digit2: ACTION_SHIP_2, Digit3: ACTION_SHIP_3 };

export function createInput(target) {
  let thrust = false;
  let left = false;
  let right = false;
  let brake = false;
  let actions = 0;
  let click = null;

  window.addEventListener('keydown', (event) => {
    if (THRUST.has(event.code)) thrust = true;
    else if (LEFT.has(event.code)) left = true;
    else if (RIGHT.has(event.code)) right = true;
    else if (BRAKE.has(event.code)) brake = true;
    else if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (MUTE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_MUTE;
    } else if (RESTART.has(event.code)) {
      if (!event.repeat) actions |= ACTION_RESTART;
    } else if (SCAN.has(event.code)) {
      if (!event.repeat) actions |= ACTION_SCAN;
    } else if (SHIP_KEYS[event.code] !== undefined) {
      if (!event.repeat) actions |= SHIP_KEYS[event.code];
    } else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (THRUST.has(event.code)) thrust = false;
    else if (LEFT.has(event.code)) left = false;
    else if (RIGHT.has(event.code)) right = false;
    else if (BRAKE.has(event.code)) brake = false;
  });
  // A key released while the tab is hidden never sends keyup: let go of everything on blur.
  window.addEventListener('blur', () => {
    thrust = false; left = false; right = false; brake = false;
  });
  target.addEventListener('pointerdown', (event) => {
    click = { x: event.clientX, y: event.clientY };
  });

  return {
    /** Held-key state for this frame: thrust, turn left/right, brake. */
    held() {
      return { thrust, left, right, brake };
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    /** The click since the last call, in client pixels, or null. */
    takeClick() {
      const taken = click;
      click = null;
      return taken;
    },
  };
}
