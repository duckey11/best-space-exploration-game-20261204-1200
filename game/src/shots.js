// The screenshot scenes behind ?shot=cover|flight|discovery|complete. Each one plays the real
// rules forward from a fresh world, steered by a simple autopilot (turn toward the target,
// thrust when lined up, brake when close, scan when in range, dock to refuel when low), so
// every frame is what a real game looks like and the same seed always gives the same frame.

import { STEP } from './config.js';
import { angleDifference, EVENT_OVER, EVENT_WIN } from './world.js';
import { SCREEN_COMPLETE, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const START_SECONDS = 6;
const MAX_SECONDS = 600;

/**
 * One autopilot decision for the current state. `target` is a world point to fly to, or null
 * to hold still. The pilot steers away from the star whenever it drifts too close, brakes
 * for a gentle approach, and asks for a scan whenever one can start.
 */
function autopilotInput(world, target) {
  const state = world.state;
  const ship = state.ship;
  const speed = Math.hypot(ship.vx, ship.vy);
  const input = { thrust: false, left: false, right: false, brake: false, scan: true, pulse: null };

  const distToStar = Math.hypot(ship.x - 3000, ship.y - 2100);
  let aimX;
  let aimY;
  if (distToStar < 850) {
    // Escape the star's pull first: fly straight away from it.
    aimX = ship.x + (ship.x - 3000);
    aimY = ship.y + (ship.y - 2100);
  } else if (target !== null) {
    aimX = target.x;
    aimY = target.y;
  } else {
    if (speed > 40) input.brake = true;
    return input;
  }

  const distanceToTarget = Math.hypot(aimX - ship.x, aimY - ship.y);
  const desired = Math.atan2(aimY - ship.y, aimX - ship.x);
  const diff = angleDifference(ship.angle, desired);
  if (diff < -0.08) input.left = true;
  else if (diff > 0.08) input.right = true;
  if (Math.abs(diff) < 0.6 && distanceToTarget > 130) input.thrust = true;
  if (distanceToTarget < 400 && speed > 70) input.brake = true;
  return input;
}

function nearestUnsurveyedSite(state) {
  let best = null;
  let bestDistance = Infinity;
  for (const site of state.sites) {
    if (site.surveyed) continue;
    const d = Math.hypot(site.x - state.ship.x, site.y - state.ship.y);
    if (d < bestDistance) { best = site; bestDistance = d; }
  }
  return best;
}

function nearestStation(state) {
  let best = null;
  let bestDistance = Infinity;
  for (const station of state.stations) {
    const d = Math.hypot(station.x - state.ship.x, station.y - state.ship.y);
    if (d < bestDistance) { best = station; bestDistance = d; }
  }
  return best;
}

/** Fly to `site` and scan it. Returns false if the ship is destroyed on the way. */
function flyToSiteAndScan(world, site) {
  const state = world.state;
  for (let step = 0; step < MAX_SECONDS / STEP; step += 1) {
    if (site.surveyed) return true;
    const spec = world.shipSpec();
    const inRange = Math.hypot(site.x - state.ship.x, site.y - state.ship.y) - site.radius <= spec.scanRadius;
    const events = world.step(STEP, autopilotInput(world, site), false);
    if (events & EVENT_OVER) return false;
    if (inRange && state.scanTarget === null) {
      // The autopilot's scan flag starts the channel; wait for it to finish.
      for (let wait = 0; wait < 3 / STEP; wait += 1) {
        const more = world.step(STEP, { thrust: false, left: false, right: false, brake: true, scan: true, pulse: null }, false);
        if (more & EVENT_OVER) return false;
        if (site.surveyed) return true;
      }
    }
    // Low on fuel: detour to the nearest station, dock, fill up, come back.
    // The margin is generous: running dry between stations strands the ship.
    if (state.ship.fuel < 55) {
      if (!refuel(world)) return false;
    }
  }
  return site.surveyed;
}

/** Fly to the nearest station, dock, and wait until the tanks are full. */
function refuel(world) {
  const state = world.state;
  const station = nearestStation(state);
  for (let step = 0; step < 240 / STEP; step += 1) {
    if (state.ship.docked && state.ship.fuel >= state.ship.maxFuel - 0.5) return true;
    const events = world.step(STEP, autopilotInput(world, station), false);
    if (events & EVENT_OVER) return false;
  }
  return state.ship.fuel > 60;
}

/**
 * Set `world` to the named scene (cover, flight, discovery or complete; any other name is
 * cover) and return the screen to draw over it and the ship chosen for it.
 */
export function stageShot(name, world) {
  world.reset(2); // The Surveyor, for its long scan radius.
  const state = world.state;

  if (name !== 'flight' && name !== 'discovery' && name !== 'complete') {
    for (let index = 0; index < START_SECONDS / STEP; index += 1) {
      world.step(STEP, { thrust: false, left: false, right: false, brake: false, scan: false, pulse: null }, true);
    }
    return { screen: SCREEN_TITLE, shipIndex: 2 };
  }

  if (name === 'flight') {
    const site = state.sites.find((candidate) => candidate.id === 'kethra');
    flyToSiteAndScan(world, site);
    // Brake to a stop beside the planet and let the discovery banner fade, so the
    // frame is mid-flight: ship, planet, HUD and log all in view, banner gone.
    for (let index = 0; index < 3.6 / STEP; index += 1) {
      if (world.step(STEP, { thrust: false, left: false, right: false, brake: true, scan: false, pulse: null }, false) & EVENT_OVER) break;
    }
    return { screen: SCREEN_PLAY, shipIndex: 2 };
  }

  if (name === 'discovery') {
    const site = state.sites.find((candidate) => candidate.id === 'veyla');
    flyToSiteAndScan(world, site);
    // A few frames after the scan lands: the banner is up and the ring is still expanding.
    for (let index = 0; index < 0.35 / STEP; index += 1) {
      world.step(STEP, { thrust: false, left: false, right: false, brake: true, scan: false, pulse: null }, false);
    }
    return { screen: SCREEN_PLAY, shipIndex: 2 };
  }

  // complete: survey every site, nearest first, refuelling on the way.
  for (let round = 0; round < 8; round += 1) {
    const site = nearestUnsurveyedSite(state);
    if (site === null) break;
    if (!flyToSiteAndScan(world, site)) break;
  }
  const won = state.surveyedCount >= 8;
  return { screen: won ? SCREEN_COMPLETE : SCREEN_PLAY, shipIndex: 2 };
}
