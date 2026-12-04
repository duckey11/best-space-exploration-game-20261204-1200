// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s steps
// (several in a slow frame, none in a fast one), and the renderer paints what is there. The game
// moves between five screens: title (pick a ship), play, paused, mission complete and game over.
// Sound is synthesised live; mute is M. The ship is chosen with 1/2/3 or a click on its card,
// launched with Enter. R restarts after game over or a completed mission.
//
// ?seed=N fixes the sector. ?shot=cover|flight|discovery|complete (with &seed=N) stages that
// scene instead of running the loop, paints it twice and sets window.__shotReady for a screenshot.
import { BEST_KEY, DEFAULT_SEED, SHIPS, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_DISCOVER, EVENT_DOCK, EVENT_HIT, EVENT_OVER, EVENT_SCAN_START, EVENT_WIN, OVER_STRANDED } from './world.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, ACTION_RESTART, ACTION_SCAN, ACTION_SHIP_1, ACTION_SHIP_2, ACTION_SHIP_3, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_COMPLETE, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : DEFAULT_SEED;

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();

function readBest() {
  try {
    const value = Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '', 10);
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(Math.round(value)));
  } catch {
    // Storage can be off (private windows): the best time then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world, scene.screen, scene.shipIndex, readBest(), audio.isMuted());
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let shipIndex = 2; // The Surveyor, the all-rounder, is the default pick.
  let best = readBest();
  let muted = false;
  let accumulator = 0;
  let last = performance.now();
  let scanQueued = false; // The E key is a one-shot press: queued here, spent by step().
  let pendingPulse = null; // A mouse click, converted to a world point by step().

  // Screen readers (and anyone watching the page's text) hear the screen changes and each hit.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.reset(shipIndex);
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce(`Playing as ${SHIPS[shipIndex].name}. Survey all 8 sites.`);
  }

  function endGame(reason) {
    screen = SCREEN_OVER;
    audio.setThrust(false);
    announce(reason === OVER_STRANDED
      ? `Stranded. Out of fuel. ${world.state.surveyedCount} of 8 sites surveyed.`
      : `Ship destroyed. ${world.state.surveyedCount} of 8 sites surveyed.`);
  }

  function completeMission() {
    screen = SCREEN_COMPLETE;
    audio.setThrust(false);
    if (best === null || world.state.elapsed < best) {
      best = world.state.elapsed;
      saveBest(best);
    }
    announce(`Mission complete. All 8 sites surveyed in ${Math.round(world.state.elapsed)} seconds.`);
  }

  /** The one-shot actions taken this frame, applied to the current screen. */
  function handleActions(actions) {
    if (actions & ACTION_MUTE) {
      muted = !muted;
      audio.setMuted(muted);
      announce(muted ? 'Muted.' : 'Sound on.');
    }
    if (actions & ACTION_SHIP_1) shipIndex = 0;
    if (actions & ACTION_SHIP_2) shipIndex = 1;
    if (actions & ACTION_SHIP_3) shipIndex = 2;
    if (screen === SCREEN_TITLE) {
      if (actions & ACTION_CONFIRM) {
        audio.unlock();
        startGame();
      }
      return;
    }
    if (screen === SCREEN_PLAY) {
      if (actions & ACTION_SCAN) scanQueued = true;
      if (actions & ACTION_PAUSE) {
        screen = SCREEN_PAUSED;
        audio.setThrust(false);
        announce('Paused.');
      }
      return;
    }
    if (screen === SCREEN_PAUSED) {
      if (actions & (ACTION_PAUSE | ACTION_CONFIRM)) {
        screen = SCREEN_PLAY;
        announce('Playing.');
      }
      return;
    }
    if ((screen === SCREEN_OVER || screen === SCREEN_COMPLETE) && (actions & (ACTION_RESTART | ACTION_CONFIRM))) {
      audio.unlock();
      startGame();
    }
  }

  /** A mouse click: on the title, pick the ship card it lands on; in flight, a scan pulse. */
  function handleClick() {
    const click = input.takeClick();
    if (click === null) return;
    audio.unlock();
    if (screen === SCREEN_TITLE) {
      const cardWidth = 300;
      const gap = 24;
      const totalWidth = cardWidth * 3 + gap * 2;
      const startX = (1280 - totalWidth) / 2;
      const rect = canvas.getBoundingClientRect();
      const logicalX = (click.x - rect.left) * (1280 / rect.width);
      const logicalY = (click.y - rect.top) * (720 / rect.height);
      for (let index = 0; index < 3; index += 1) {
        const x = startX + index * (cardWidth + gap);
        if (logicalX >= x && logicalX <= x + cardWidth && logicalY >= 268 && logicalY <= 478) {
          shipIndex = index;
          return;
        }
      }
      return;
    }
    if (screen !== SCREEN_PLAY) return;
    pendingPulse = renderer.screenToWorld(click.x, click.y);
    audio.ping();
  }

  function step() {
    if (screen === SCREEN_TITLE) {
      world.step(STEP, { thrust: false, left: false, right: false, brake: false, scan: false, pulse: null }, true);
      return;
    }
    if (screen !== SCREEN_PLAY) return;
    const held = input.held();
    const pulse = pendingPulse;
    pendingPulse = null;
    const events = world.step(STEP, {
      thrust: held.thrust,
      left: held.left,
      right: held.right,
      brake: held.brake,
      scan: scanQueued,
      pulse,
    }, false);
    scanQueued = false;
    audio.setThrust(world.state.ship.thrusting);
    if (world.state.lowHull) audio.alarm(performance.now());
    if (events & EVENT_SCAN_START) audio.ping();
    if (events & EVENT_DISCOVER) audio.chime();
    if (events & EVENT_HIT) {
      audio.hit();
      announce(world.state.ship.hull <= 0 ? 'Ship destroyed.' : 'Asteroid hit. Hull damaged.');
    }
    if (events & EVENT_DOCK) {
      audio.dock();
      announce(`Docked at ${world.state.dockedStation.name}. Refuelling.`);
    }
    if (events & EVENT_WIN) completeMission();
    else if (events & EVENT_OVER) endGame(world.state.overReason);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions(input.takeActions());
    handleClick();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
      audio.setThrust(false);
    }
    renderer.draw(world, screen, shipIndex, best, muted);
  }

  // Leaving the tab pauses a running game rather than letting the ship drift unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      audio.setThrust(false);
      announce('Paused.');
    }
  });

  // A handle for automated play-testing: the live world, screen and ship choice.
  window.__starlight = {
    get state() { return world.state; },
    get screen() { return screen; },
    get shipIndex() { return shipIndex; },
    get muted() { return muted; },
  };

  announce('Starlight Drift. Choose a ship with 1, 2 or 3, then press Enter to launch.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
