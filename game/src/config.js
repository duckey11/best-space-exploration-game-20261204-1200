// STARLIGHT DRIFT — every tuning number, colour and piece of content in one place.
// The screen is a fixed 1280x720 logical area; the renderer scales it to the window.
// The sector itself is much larger (WORLD 6000x4200) and the camera follows the ship.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** The seed every fresh run uses, so repeated runs play identically. */
export const DEFAULT_SEED = 20261204;

export const WORLD = { width: 6000, height: 4200 };

/** The central star: its light, its gravity well and its solar-flare danger zone. */
export const STAR = { x: 3000, y: 2100, radius: 220, flareRadius: 700, flareDamagePerSecond: 7 };

/** Gravity pull of the star: acceleration = GRAVITY / distance^2, capped below. */
export const GRAVITY = 4.0e7;
export const GRAVITY_MAX_ACCEL = 300;

/** The asteroid belt: a ring of rocks orbiting the star between these radii. */
export const BELT = { innerRadius: 1150, outerRadius: 1550, count: 90 };

/** The three ships offered on the title screen. */
export const SHIPS = [
  {
    id: 'scout',
    name: 'KESTREL',
    role: 'Scout',
    blurb: 'Fast and frugal. Thin hull, sharp eyes.',
    thrust: 330,
    turn: 3.6,
    maxHull: 60,
    maxFuel: 100,
    fuelBurn: 0.85,
    scanRadius: 300,
    maxSpeed: 390,
    color: '#59d8ff',
  },
  {
    id: 'hauler',
    name: 'BULWARK',
    role: 'Hauler',
    blurb: 'Slow and armoured. Carries a big survey hold.',
    thrust: 210,
    turn: 2.3,
    maxHull: 170,
    maxFuel: 130,
    fuelBurn: 1.35,
    scanRadius: 180,
    maxSpeed: 260,
    color: '#ffb347',
  },
  {
    id: 'surveyor',
    name: 'LANTERN',
    role: 'Surveyor',
    blurb: 'Balanced hull, long-range scanners. The all-rounder.',
    thrust: 265,
    turn: 2.9,
    maxHull: 110,
    maxFuel: 115,
    fuelBurn: 1.0,
    scanRadius: 430,
    maxSpeed: 320,
    color: '#8dff9e',
  },
];

/**
 * The eight survey sites. Each one is a named place worth reaching, with its own palette,
 * its own resource payout, and one line of flavour the discovery log records.
 */
export const SITES = [
  { id: 'kethra', name: 'Kethra-3', kind: 'ice', x: 820, y: 760, radius: 92, color: '#9fd8ff', color2: '#e8f6ff', resource: 'he3', amount: 14, blurb: 'Cryovolcanoes vent frozen helium into the dark.' },
  { id: 'pyrrhos', name: 'Pyrrhos', kind: 'volcanic', x: 5180, y: 820, radius: 104, color: '#ff7a3c', color2: '#ffd23c', resource: 'ti', amount: 16, blurb: 'Lava rivers run under a sky of ash.' },
  { id: 'veyla', name: 'Veyla', kind: 'crystal', x: 1150, y: 3380, radius: 58, color: '#c9a7ff', color2: '#f2e9ff', resource: 'xeno', amount: 10, blurb: 'A moon grown entirely out of singing crystal.' },
  { id: 'hollow-ark', name: 'Hollow Ark', kind: 'derelict', x: 4920, y: 3320, radius: 72, color: '#9aa3b2', color2: '#ff5d5d', resource: 'relic', amount: 3, blurb: 'A dead generation ship. Someone left the lights on.' },
  { id: 'veil', name: 'Veil of Lyra', kind: 'nebula', x: 3000, y: 480, radius: 140, color: '#ff7ad9', color2: '#7a5cff', resource: 'xeno', amount: 12, blurb: 'A nursery of stars, thick with xenocrystal dust.' },
  { id: 'aurelia', name: 'Aurelia Prime', kind: 'desert', x: 860, y: 2150, radius: 96, color: '#e8b25a', color2: '#fff0c9', resource: 'ti', amount: 14, blurb: 'Dune seas hide titanium beneath the sand.' },
  { id: 'thalos', name: 'Thalos', kind: 'ocean', x: 5450, y: 2150, radius: 98, color: '#3fa7ff', color2: '#bfe9ff', resource: 'he3', amount: 16, blurb: 'One endless ocean. Helium-3 bubbles from the vents.' },
  { id: 'nyx', name: 'Nyx-9', kind: 'ringed', x: 3050, y: 3750, radius: 130, color: '#d8b25a', color2: '#8a6fd8', resource: 'relic', amount: 2, blurb: 'A ringed giant guarding an ancient relic cache.' },
];

/** The two refuel stations. Docking is free but slow: fuel trickles back while docked. */
export const STATIONS = [
  { id: 'wayfarer', name: 'Wayfarer Rest', x: 2400, y: 2950, radius: 46 },
  { id: 'beacon', name: 'Beacon-9', x: 3700, y: 1250, radius: 46 },
];

export const RESOURCES = [
  { key: 'he3', name: 'Helium-3', short: 'He-3', color: '#59d8ff' },
  { key: 'ti', name: 'Titanium', short: 'Ti', color: '#e8b25a' },
  { key: 'xeno', name: 'Xenocrystal', short: 'Xe', color: '#c9a7ff' },
  { key: 'relic', name: 'Relic', short: 'Relic', color: '#ff7ad9' },
];

export const PHYSICS = {
  drag: 0.12,
  brakeStrength: 2.4,
  thrustFuelPerSecond: 2.4,
  brakeFuelPerSecond: 0.8,
  refuelPerSecond: 14,
  dockRadius: 46,
  dockMaxSpeed: 70,
  scanChannelSeconds: 0.9,
  shipRadius: 15,
  asteroidDamageBase: 10,
  asteroidDamagePerSpeed: 0.045,
  invulnerableSeconds: 1.0,
  strandedMinSpeed: 12,
  scatteredAsteroids: 30,
};

export const PALETTE = {
  backdrop: '#04060f',
  deepSpace: '#070b1d',
  panel: 'rgba(8, 14, 32, 0.82)',
  panelBorder: '#2a3a5f',
  text: '#eef2ff',
  muted: '#93a1c4',
  gold: '#f2c94c',
  danger: '#ff5d5d',
  ok: '#8dff9e',
  fuel: '#59d8ff',
  hull: '#8dff9e',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best (fastest) completed survey is kept between visits (this browser only). */
export const BEST_KEY = 'starlight-drift.best-seconds';
