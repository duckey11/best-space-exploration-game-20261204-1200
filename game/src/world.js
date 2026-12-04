// The game's rules and state, with no drawing and no browser in it: the ship and its physics,
// the eight survey sites, the two refuel stations, the asteroid belt, the star's gravity well
// and solar-flare zone, fuel and hull, resources, the discovery log, and winning and losing.
// step() advances one fixed step and returns what happened as bit flags, so the caller can
// react (sounds, announcements) without the world knowing about screens or sound.
// Nothing here allocates after createWorld returns, apart from short-lived log entries.

import { BELT, GRAVITY, GRAVITY_MAX_ACCEL, PHYSICS, RESOURCES, SHIPS, SITES, STAR, STATIONS, WORLD } from './config.js';

export const EVENT_HIT = 1;
export const EVENT_DISCOVER = 2;
export const EVENT_OVER = 4;
export const EVENT_WIN = 8;
export const EVENT_DOCK = 16;
export const EVENT_SCAN_START = 32;

export const OVER_DESTROYED = 'destroyed';
export const OVER_STRANDED = 'stranded';

/** Mission clock as the log stamps it: "T+03:12". */
export function formatMissionTime(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return `T+${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
}

function distance(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

/** Shortest signed turn from `from` to `to`, in radians, in (-PI, PI]. */
export function angleDifference(from, to) {
  let diff = to - from;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff <= -Math.PI) diff += Math.PI * 2;
  return diff;
}

export function createWorld(random) {
  const ship = {
    x: 2250, y: 2700, angle: -Math.PI / 2, vx: 0, vy: 0,
    hull: 100, maxHull: 100, fuel: 100, maxFuel: 100,
    shipIndex: 2, invulnerable: 0, thrusting: false, docked: false,
  };

  const sites = SITES.map((site) => ({ ...site, surveyed: false }));
  const stations = STATIONS.map((station) => ({ ...station }));

  // The asteroid belt: rocks on slow circular orbits around the star, plus a scatter
  // of strays across the sector. Each rock keeps its own polygon outline.
  const asteroids = [];
  for (let index = 0; index < BELT.count; index += 1) {
    const orbitRadius = BELT.innerRadius + random() * (BELT.outerRadius - BELT.innerRadius);
    const orbitAngle = random() * Math.PI * 2;
    const size = 10 + random() * 17;
    const vertices = [];
    const points = 7 + Math.floor(random() * 4);
    for (let p = 0; p < points; p += 1) vertices.push(0.72 + random() * 0.55);
    asteroids.push({
      kind: 'belt', orbitRadius, orbitAngle, orbitSpeed: (0.02 + random() * 0.03) * (random() < 0.5 ? 1 : -1),
      x: STAR.x + Math.cos(orbitAngle) * orbitRadius, y: STAR.y + Math.sin(orbitAngle) * orbitRadius,
      radius: size, spin: (random() - 0.5) * 0.8, rotation: random() * Math.PI * 2, vertices,
    });
  }
  for (let index = 0; index < PHYSICS.scatteredAsteroids; index += 1) {
    let x = 0;
    let y = 0;
    let safe = false;
    for (let tries = 0; tries < 20 && !safe; tries += 1) {
      x = 300 + random() * (WORLD.width - 600);
      y = 300 + random() * (WORLD.height - 600);
      safe = distance(x, y, STAR.x, STAR.y) > 850
        && sites.every((site) => distance(x, y, site.x, site.y) > site.radius + 160)
        && stations.every((station) => distance(x, y, station.x, station.y) > 220);
    }
    const size = 9 + random() * 15;
    const vertices = [];
    const points = 7 + Math.floor(random() * 4);
    for (let p = 0; p < points; p += 1) vertices.push(0.72 + random() * 0.55);
    asteroids.push({
      kind: 'stray', vx: (random() - 0.5) * 14, vy: (random() - 0.5) * 14,
      x, y, radius: size, spin: (random() - 0.5) * 0.8, rotation: random() * Math.PI * 2, vertices,
    });
  }

  // The starfield: three parallax layers of stars fixed in world space.
  const stars = [];
  for (let layer = 0; layer < 3; layer += 1) {
    const count = layer === 0 ? 130 : layer === 1 ? 90 : 60;
    for (let index = 0; index < count; index += 1) {
      stars.push({
        layer,
        x: random() * WORLD.width, y: random() * WORLD.height,
        size: 0.6 + random() * (layer === 2 ? 1.8 : 1.1),
        twinkle: random() * Math.PI * 2,
      });
    }
  }

  // Nebula clouds: big soft blobs fixed in world space, for the renderer to glow.
  const nebulae = [];
  for (let index = 0; index < 9; index += 1) {
    nebulae.push({
      x: 400 + random() * (WORLD.width - 800),
      y: 400 + random() * (WORLD.height - 800),
      radius: 320 + random() * 420,
      hue: ['#3b2a7a', '#173a5e', '#5e173a', '#1d4a3a'][index % 4],
    });
  }

  const particles = [];
  for (let index = 0; index < 240; index += 1) {
    particles.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, size: 2, color: '#ffffff' });
  }
  const scanRings = [];
  for (let index = 0; index < 8; index += 1) {
    scanRings.push({ active: false, x: 0, y: 0, radius: 0, maxRadius: 300, life: 0 });
  }

  const resources = {};
  for (const resource of RESOURCES) resources[resource.key] = 0;

  const state = {
    ship, sites, stations, asteroids, stars, nebulae, particles, scanRings,
    resources, log: [], elapsed: 0, surveyedCount: 0,
    scanTarget: null, scanTimer: 0, banner: null, overReason: null,
    inFlare: false, lowFuel: false, lowHull: false, dockedStation: null,
    resourceTotal: 0,
  };

  function addLog(text) {
    state.log.push({ time: formatMissionTime(state.elapsed), text });
    if (state.log.length > 40) state.log.shift();
  }

  function spawnParticle(x, y, vx, vy, life, size, color) {
    for (let index = 0; index < particles.length; index += 1) {
      const particle = particles[index];
      if (particle.active) continue;
      particle.active = true;
      particle.x = x; particle.y = y; particle.vx = vx; particle.vy = vy;
      particle.life = life; particle.maxLife = life; particle.size = size; particle.color = color;
      return;
    }
  }

  function spawnScanRing(x, y, maxRadius) {
    for (let index = 0; index < scanRings.length; index += 1) {
      const ring = scanRings[index];
      if (ring.active) continue;
      ring.active = true; ring.x = x; ring.y = y; ring.radius = 0; ring.maxRadius = maxRadius; ring.life = 1;
      return;
    }
  }

  function shipSpec() {
    return SHIPS[state.ship.shipIndex];
  }

  function reset(shipIndex) {
    const spec = SHIPS[shipIndex] ?? SHIPS[2];
    state.ship.shipIndex = SHIPS.indexOf(spec);
    state.ship.x = 2250; state.ship.y = 2700; state.ship.angle = -Math.PI / 2;
    state.ship.vx = 0; state.ship.vy = 0;
    state.ship.hull = spec.maxHull; state.ship.maxHull = spec.maxHull;
    state.ship.fuel = spec.maxFuel; state.ship.maxFuel = spec.maxFuel;
    state.ship.invulnerable = 0; state.ship.thrusting = false; state.ship.docked = false;
    for (const site of sites) site.surveyed = false;
    for (const particle of particles) particle.active = false;
    for (const ring of scanRings) ring.active = false;
    for (const resource of RESOURCES) resources[resource.key] = 0;
    state.log.length = 0;
    state.elapsed = 0; state.surveyedCount = 0;
    state.scanTarget = null; state.scanTimer = 0; state.banner = null; state.overReason = null;
    state.inFlare = false; state.lowFuel = false; state.lowHull = false; state.dockedStation = null;
    state.resourceTotal = 0;
    addLog('Launch from Wayfarer Rest. Survey all 8 sites.');
  }

  /** The nearest unsurveyed site inside this ship's scan range, or null. */
  function nearestScannableSite() {
    const spec = shipSpec();
    let best = null;
    let bestDistance = Infinity;
    for (const site of sites) {
      if (site.surveyed) continue;
      const d = distance(ship.x, ship.y, site.x, site.y) - site.radius;
      if (d <= spec.scanRadius && d < bestDistance) { best = site; bestDistance = d; }
    }
    return best;
  }

  /** The station the ship is close enough (and slow enough) to dock with, or null. */
  function nearestDockableStation() {
    const speed = Math.hypot(ship.vx, ship.vy);
    if (speed > PHYSICS.dockMaxSpeed) return null;
    for (const station of stations) {
      if (distance(ship.x, ship.y, station.x, station.y) <= station.radius + PHYSICS.dockRadius) return station;
    }
    return null;
  }

  function startScan(site) {
    state.scanTarget = site;
    state.scanTimer = PHYSICS.scanChannelSeconds;
    spawnScanRing(site.x, site.y, site.radius + 160);
    return EVENT_SCAN_START;
  }

  function completeScan(site) {
    site.surveyed = true;
    state.surveyedCount += 1;
    resources[site.resource] += site.amount;
    state.resourceTotal += site.amount;
    state.scanTarget = null;
    state.scanTimer = 0;
    spawnScanRing(site.x, site.y, site.radius + 260);
    addLog(`${site.name} surveyed — ${site.blurb}`);
    const resourceName = RESOURCES.find((r) => r.key === site.resource).name;
    state.banner = {
      title: `DISCOVERY LOGGED — ${site.name.toUpperCase()}`,
      sub: `+${site.amount} ${resourceName}  ·  Site ${state.surveyedCount} of 8`,
      t: 3.2,
    };
    let events = EVENT_DISCOVER;
    if (state.surveyedCount >= sites.length) events |= EVENT_WIN;
    return events;
  }

  /**
   * One fixed step. `input` is { thrust, left, right, brake, scan, pulse } where pulse is
   * { x, y } in world coordinates when the player clicked, else null. With `harmless` set
   * (the title screen's backdrop) the ship drifts but nothing can hurt it and nothing scores.
   */
  function step(dt, input, harmless) {
    let events = 0;
    state.elapsed += dt;
    const spec = shipSpec();

    if (state.banner !== null) {
      state.banner.t -= dt;
      if (state.banner.t <= 0) state.banner = null;
    }

    // Steering: turn, then thrust along the nose. Braking damps velocity and sips fuel.
    if (input.left) ship.angle -= spec.turn * dt;
    if (input.right) ship.angle += spec.turn * dt;
    const hasFuel = ship.fuel > 0;
    ship.thrusting = false;
    if (input.thrust && hasFuel && !harmless) {
      ship.vx += Math.cos(ship.angle) * spec.thrust * dt;
      ship.vy += Math.sin(ship.angle) * spec.thrust * dt;
      ship.fuel = Math.max(0, ship.fuel - PHYSICS.thrustFuelPerSecond * spec.fuelBurn * dt);
      ship.thrusting = true;
      const backX = ship.x - Math.cos(ship.angle) * 18;
      const backY = ship.y - Math.sin(ship.angle) * 18;
      spawnParticle(backX, backY, -Math.cos(ship.angle) * 90 + (random() - 0.5) * 40, -Math.sin(ship.angle) * 90 + (random() - 0.5) * 40, 0.35, 3, '#ffb347');
    }
    if (input.brake && hasFuel && !harmless) {
      const damp = Math.max(0, 1 - PHYSICS.brakeStrength * dt);
      ship.vx *= damp; ship.vy *= damp;
      ship.fuel = Math.max(0, ship.fuel - PHYSICS.brakeFuelPerSecond * dt);
    }

    // The star's gravity well pulls the ship in; the pull grows sharply close in.
    const dxStar = STAR.x - ship.x;
    const dyStar = STAR.y - ship.y;
    const distStar = Math.max(240, Math.hypot(dxStar, dyStar));
    const gravity = Math.min(GRAVITY_MAX_ACCEL, GRAVITY / (distStar * distStar));
    ship.vx += (dxStar / distStar) * gravity * dt;
    ship.vy += (dyStar / distStar) * gravity * dt;

    // Light drag, then a soft speed cap so no ship runs away forever.
    const drag = Math.max(0, 1 - PHYSICS.drag * dt);
    ship.vx *= drag; ship.vy *= drag;
    const speed = Math.hypot(ship.vx, ship.vy);
    if (speed > spec.maxSpeed) {
      ship.vx = (ship.vx / speed) * spec.maxSpeed;
      ship.vy = (ship.vy / speed) * spec.maxSpeed;
    }

    ship.x = Math.min(WORLD.width - 40, Math.max(40, ship.x + ship.vx * dt));
    ship.y = Math.min(WORLD.height - 40, Math.max(40, ship.y + ship.vy * dt));
    if (ship.invulnerable > 0) ship.invulnerable = Math.max(0, ship.invulnerable - dt);

    // Solar flares: inside the flare radius the hull burns. The star itself is solid.
    const distToStarCentre = distance(ship.x, ship.y, STAR.x, STAR.y);
    state.inFlare = distToStarCentre < STAR.flareRadius;
    if (state.inFlare && !harmless) {
      ship.hull -= STAR.flareDamagePerSecond * dt;
      if (random() < dt * 6) {
        spawnParticle(ship.x, ship.y, (random() - 0.5) * 120, (random() - 0.5) * 120, 0.4, 3, '#ff7a3c');
      }
    }
    if (distToStarCentre < STAR.radius + PHYSICS.shipRadius && !harmless) {
      ship.hull = 0;
    }

    // Asteroids orbit (belt) or drift (strays); a hit damages the hull and shoves the ship.
    for (let index = 0; index < asteroids.length; index += 1) {
      const rock = asteroids[index];
      rock.rotation += rock.spin * dt;
      if (rock.kind === 'belt') {
        rock.orbitAngle += rock.orbitSpeed * dt;
        rock.x = STAR.x + Math.cos(rock.orbitAngle) * rock.orbitRadius;
        rock.y = STAR.y + Math.sin(rock.orbitAngle) * rock.orbitRadius;
      } else {
        rock.x += rock.vx * dt;
        rock.y += rock.vy * dt;
        if (rock.x < 60 || rock.x > WORLD.width - 60) rock.vx *= -1;
        if (rock.y < 60 || rock.y > WORLD.height - 60) rock.vy *= -1;
      }
      if (harmless || ship.invulnerable > 0) continue;
      const d = distance(ship.x, ship.y, rock.x, rock.y);
      if (d < rock.radius + PHYSICS.shipRadius) {
        const hitSpeed = Math.hypot(ship.vx, ship.vy);
        const damage = PHYSICS.asteroidDamageBase + hitSpeed * PHYSICS.asteroidDamagePerSpeed;
        ship.hull -= damage;
        ship.invulnerable = PHYSICS.invulnerableSeconds;
        const push = Math.max(60, hitSpeed * 0.6);
        ship.vx += ((ship.x - rock.x) / Math.max(1, d)) * push;
        ship.vy += ((ship.y - rock.y) / Math.max(1, d)) * push;
        for (let p = 0; p < 10; p += 1) {
          spawnParticle(rock.x, rock.y, (random() - 0.5) * 220, (random() - 0.5) * 220, 0.5, 3, '#ffd23c');
        }
        events |= EVENT_HIT;
      }
    }

    // Mouse click: a scan pulse at that point in the world. Near an unsurveyed site it
    // starts the scan channel, the same as pressing E.
    if (input.pulse !== null && !harmless) {
      spawnScanRing(input.pulse.x, input.pulse.y, 220);
      if (state.scanTarget === null) {
        let best = null;
        let bestDistance = Infinity;
        for (const site of sites) {
          if (site.surveyed) continue;
          const d = distance(input.pulse.x, input.pulse.y, site.x, site.y) - site.radius;
          if (d <= spec.scanRadius && d < bestDistance) { best = site; bestDistance = d; }
        }
        if (best !== null) events |= startScan(best);
      }
    }

    // E: start scanning the nearest site in range. The channel needs the ship to stay close.
    if (input.scan && state.scanTarget === null && !harmless) {
      const site = nearestScannableSite();
      if (site !== null) events |= startScan(site);
    }
    if (state.scanTarget !== null) {
      const site = state.scanTarget;
      const d = distance(ship.x, ship.y, site.x, site.y) - site.radius;
      if (d > spec.scanRadius + 40 || site.surveyed) {
        state.scanTarget = null;
        state.scanTimer = 0;
      } else {
        state.scanTimer -= dt;
        if (state.scanTimer <= 0) events |= completeScan(site);
      }
    }

    // Docking: slow near a station and the fuel trickles back, free. The docking clamps
    // hold a docked ship in place (unless it thrusts to leave), so the star's gravity
    // cannot drag it off the station mid-refuel.
    const station = nearestDockableStation();
    state.dockedStation = station;
    ship.docked = station !== null;
    if (station !== null && !input.thrust && !harmless) {
      ship.vx = 0;
      ship.vy = 0;
      ship.x += (station.x - ship.x) * Math.min(1, 2 * dt);
      ship.y += (station.y - ship.y) * Math.min(1, 2 * dt);
    }
    if (station !== null && !harmless) {
      const wasFull = ship.fuel >= ship.maxFuel;
      ship.fuel = Math.min(ship.maxFuel, ship.fuel + PHYSICS.refuelPerSecond * dt);
      if (!wasFull && ship.fuel >= ship.maxFuel) addLog(`Tanks full at ${station.name}.`);
    }
    if (station !== null && state.log.length > 0 && !state._dockedAnnounced) {
      state._dockedAnnounced = true;
      events |= EVENT_DOCK;
      addLog(`Docked at ${station.name} — refuelling.`);
    }
    if (station === null) state._dockedAnnounced = false;

    // Particles and scan rings age out.
    for (let index = 0; index < particles.length; index += 1) {
      const particle = particles[index];
      if (!particle.active) continue;
      particle.life -= dt;
      if (particle.life <= 0) { particle.active = false; continue; }
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
    }
    for (let index = 0; index < scanRings.length; index += 1) {
      const ring = scanRings[index];
      if (!ring.active) continue;
      ring.life -= dt * 0.9;
      ring.radius += (ring.maxRadius - ring.radius) * dt * 3 + 60 * dt;
      if (ring.life <= 0 || ring.radius >= ring.maxRadius) ring.active = false;
    }

    state.lowFuel = ship.fuel < ship.maxFuel * 0.25;
    state.lowHull = ship.hull < ship.maxHull * 0.3;

    // Losing: hull gone, or out of fuel and drifted to a stop with nowhere to refuel.
    if (!harmless) {
      if (ship.hull <= 0) {
        ship.hull = 0;
        state.overReason = OVER_DESTROYED;
        events |= EVENT_OVER;
      } else if (ship.fuel <= 0 && Math.hypot(ship.vx, ship.vy) < PHYSICS.strandedMinSpeed && station === null) {
        state.overReason = OVER_STRANDED;
        events |= EVENT_OVER;
      }
    }
    return events;
  }

  reset(2);
  return {
    state, reset, step, nearestScannableSite, nearestDockableStation,
    shipSpec, formatMissionTime,
  };
}
