// Drawing only: the world's state and the current screen in, pixels out. The 1280x720
// playfield is scaled to fit the window and centred. The camera follows the ship across the
// 6000x4200 sector; the HUD, the discovery log and the minimap stay fixed to the screen so
// they stay readable at any window size. Flat canvas shapes and gradients, no images.

import { BELT, FIELD, FONT, PALETTE, RESOURCES, SHIPS, STAR, WORLD } from './config.js';
import { formatMissionTime } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';
export const SCREEN_COMPLETE = 'complete';

function mod(value, n) {
  return ((value % n) + n) % n;
}

/** A deterministic wobble from two numbers, for planet texture that never changes. */
function wobble(a, b) {
  const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0, width: 0, height: 0 };
  const camera = { x: 0, y: 0 };
  const fonts = new Map();

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    view.width = Math.round(window.innerWidth * ratio);
    view.height = Math.round(window.innerHeight * ratio);
    canvas.width = view.width;
    canvas.height = view.height;
    view.scale = Math.min(view.width / FIELD.width, view.height / FIELD.height);
    view.x = (view.width - FIELD.width * view.scale) / 2;
    view.y = (view.height - FIELD.height * view.scale) / 2;
  }

  function text(value, x, y, size, color, align, weight) {
    const key = `${size}:${weight || ''}`;
    if (!fonts.has(key)) fonts.set(key, `${weight ? `${weight} ` : ''}${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align || 'left';
    context.textBaseline = 'alphabetic';
    context.fillText(value, x, y);
  }

  /** The camera's top-left corner in world coordinates, following the ship. */
  function updateCamera(state, screen) {
    const ship = state.ship;
    let targetX = ship.x - FIELD.width / 2;
    let targetY = ship.y - FIELD.height / 2;
    if (screen === SCREEN_TITLE) {
      // The title drifts slowly across the sector behind the ship cards.
      targetX += Math.sin(state.elapsed * 0.07) * 260;
      targetY += Math.cos(state.elapsed * 0.05) * 160;
    }
    camera.x = Math.min(WORLD.width - FIELD.width, Math.max(0, targetX));
    camera.y = Math.min(WORLD.height - FIELD.height, Math.max(0, targetY));
  }

  /** Convert a client-pixel click into world coordinates. */
  function screenToWorld(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const px = (clientX - rect.left) * (canvas.width / rect.width);
    const py = (clientY - rect.top) * (canvas.height / rect.height);
    return {
      x: (px - view.x) / view.scale + camera.x,
      y: (py - view.y) / view.scale + camera.y,
    };
  }

  function toScreenX(worldX) { return worldX - camera.x; }
  function toScreenY(worldY) { return worldY - camera.y; }

  function drawStarfield(state) {
    context.fillStyle = PALETTE.deepSpace;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    const time = state.elapsed;
    for (let index = 0; index < state.stars.length; index += 1) {
      const star = state.stars[index];
      const parallax = star.layer === 0 ? 0.25 : star.layer === 1 ? 0.5 : 1;
      const x = mod(star.x - camera.x * parallax, FIELD.width);
      const y = mod(star.y - camera.y * parallax, FIELD.height);
      const alpha = 0.45 + 0.35 * Math.sin(time * 1.5 + star.twinkle);
      context.globalAlpha = Math.max(0.15, Math.min(1, alpha));
      context.fillStyle = star.layer === 2 ? '#ffffff' : '#c7d4ff';
      context.beginPath();
      context.arc(x, y, star.size, 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
  }

  function drawNebulae(state) {
    for (let index = 0; index < state.nebulae.length; index += 1) {
      const nebula = state.nebulae[index];
      const x = toScreenX(nebula.x);
      const y = toScreenY(nebula.y);
      if (x < -nebula.radius || x > FIELD.width + nebula.radius || y < -nebula.radius || y > FIELD.height + nebula.radius) continue;
      const gradient = context.createRadialGradient(x, y, 0, x, y, nebula.radius);
      gradient.addColorStop(0, nebula.hue);
      gradient.addColorStop(1, 'rgba(4, 6, 15, 0)');
      context.globalAlpha = 0.5;
      context.fillStyle = gradient;
      context.beginPath();
      context.arc(x, y, nebula.radius, 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
  }

  function drawStar() {
    const x = toScreenX(STAR.x);
    const y = toScreenY(STAR.y);
    if (x < -600 || x > FIELD.width + 600 || y < -600 || y > FIELD.height + 600) return;
    const glow = context.createRadialGradient(x, y, 0, x, y, 560);
    glow.addColorStop(0, 'rgba(255, 214, 120, 0.55)');
    glow.addColorStop(0.35, 'rgba(255, 150, 60, 0.16)');
    glow.addColorStop(1, 'rgba(255, 150, 60, 0)');
    context.fillStyle = glow;
    context.beginPath();
    context.arc(x, y, 560, 0, Math.PI * 2);
    context.fill();
    // Solar-flare danger ring.
    context.strokeStyle = 'rgba(255, 93, 93, 0.5)';
    context.setLineDash([10, 8]);
    context.lineWidth = 2;
    context.beginPath();
    context.arc(x, y, STAR.flareRadius, 0, Math.PI * 2);
    context.stroke();
    context.setLineDash([]);
    text('SOLAR FLARE ZONE', x, y - STAR.flareRadius - 10, 14, 'rgba(255, 93, 93, 0.8)', 'center');
    const body = context.createRadialGradient(x - 60, y - 60, 10, x, y, STAR.radius);
    body.addColorStop(0, '#fff6c9');
    body.addColorStop(0.5, '#ffd23c');
    body.addColorStop(1, '#ff7a3c');
    context.fillStyle = body;
    context.beginPath();
    context.arc(x, y, STAR.radius, 0, Math.PI * 2);
    context.fill();
  }

  function drawAsteroid(rock) {
    const x = toScreenX(rock.x);
    const y = toScreenY(rock.y);
    if (x < -60 || x > FIELD.width + 60 || y < -60 || y > FIELD.height + 60) return;
    context.save();
    context.translate(x, y);
    context.rotate(rock.rotation);
    context.fillStyle = '#6b6f7d';
    context.strokeStyle = '#9aa0b0';
    context.lineWidth = 1.5;
    context.beginPath();
    for (let index = 0; index < rock.vertices.length; index += 1) {
      const angle = (index / rock.vertices.length) * Math.PI * 2;
      const r = rock.radius * rock.vertices[index];
      if (index === 0) context.moveTo(Math.cos(angle) * r, Math.sin(angle) * r);
      else context.lineTo(Math.cos(angle) * r, Math.sin(angle) * r);
    }
    context.closePath();
    context.fill();
    context.stroke();
    context.restore();
  }

  function drawSite(state, site) {
    const x = toScreenX(site.x);
    const y = toScreenY(site.y);
    if (x < -320 || x > FIELD.width + 320 || y < -320 || y > FIELD.height + 320) return;
    const time = state.elapsed;
    const r = site.radius;

    if (site.kind === 'nebula') {
      for (let blob = 0; blob < 5; blob += 1) {
        const bx = x + (wobble(site.x, blob) - 0.5) * r * 1.6;
        const by = y + (wobble(site.y, blob) - 0.5) * r * 1.6;
        const gradient = context.createRadialGradient(bx, by, 0, bx, by, r * 0.75);
        gradient.addColorStop(0, blob % 2 === 0 ? 'rgba(255, 122, 217, 0.5)' : 'rgba(122, 92, 255, 0.5)');
        gradient.addColorStop(1, 'rgba(4, 6, 15, 0)');
        context.fillStyle = gradient;
        context.beginPath();
        context.arc(bx, by, r * 0.75, 0, Math.PI * 2);
        context.fill();
      }
      context.fillStyle = '#ffffff';
      context.beginPath();
      context.arc(x, y, 6, 0, Math.PI * 2);
      context.fill();
    } else {
      // Halo, then the body with a lit edge.
      const halo = context.createRadialGradient(x, y, r * 0.6, x, y, r * 1.7);
      halo.addColorStop(0, site.color + '44');
      halo.addColorStop(1, 'rgba(4, 6, 15, 0)');
      context.fillStyle = halo;
      context.beginPath();
      context.arc(x, y, r * 1.7, 0, Math.PI * 2);
      context.fill();

      const body = context.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.1, x, y, r);
      body.addColorStop(0, site.color2);
      body.addColorStop(0.45, site.color);
      body.addColorStop(1, '#0a0d1a');
      context.fillStyle = body;
      context.beginPath();
      context.arc(x, y, r, 0, Math.PI * 2);
      context.fill();

      if (site.kind === 'ice') {
        context.fillStyle = 'rgba(255, 255, 255, 0.75)';
        context.beginPath(); context.arc(x, y - r * 0.72, r * 0.42, 0, Math.PI); context.fill();
        context.beginPath(); context.arc(x, y + r * 0.72, r * 0.42, 0, Math.PI); context.fill();
        context.fillStyle = 'rgba(120, 170, 220, 0.5)';
        for (let c = 0; c < 5; c += 1) {
          context.beginPath();
          context.arc(x + (wobble(site.x, c) - 0.5) * r, y + (wobble(site.y, c) - 0.5) * r, 5 + wobble(c, site.x) * 9, 0, Math.PI * 2);
          context.fill();
        }
      } else if (site.kind === 'volcanic') {
        context.strokeStyle = site.color2;
        context.lineWidth = 3;
        context.globalAlpha = 0.85;
        for (let c = 0; c < 4; c += 1) {
          const startX = x + (wobble(site.x, c) - 0.5) * r * 1.4;
          const startY = y + (wobble(site.y, c) - 0.5) * r * 1.4;
          context.beginPath();
          context.moveTo(startX, startY);
          context.bezierCurveTo(startX + 30, startY + 14, startX - 20, startY + 30, startX + 24, startY + 44);
          context.stroke();
        }
        context.globalAlpha = 1;
      } else if (site.kind === 'crystal') {
        context.fillStyle = 'rgba(255, 255, 255, 0.55)';
        for (let c = 0; c < 6; c += 1) {
          const fx = x + (wobble(site.x, c) - 0.5) * r * 1.3;
          const fy = y + (wobble(site.y, c) - 0.5) * r * 1.3;
          context.beginPath();
          context.moveTo(fx, fy - 12);
          context.lineTo(fx + 10, fy + 8);
          context.lineTo(fx - 10, fy + 8);
          context.closePath();
          context.fill();
        }
      } else if (site.kind === 'derelict') {
        context.fillStyle = '#3a4152';
        context.fillRect(x - r * 0.9, y - 10, r * 1.8, 20);
        context.fillStyle = '#565e70';
        context.fillRect(x - 14, y - r * 0.8, 28, r * 1.6);
        const blink = Math.sin(time * 3) > 0;
        context.fillStyle = blink ? '#ff5d5d' : '#7a2020';
        context.beginPath();
        context.arc(x + r * 0.55, y - 14, 5, 0, Math.PI * 2);
        context.fill();
      } else if (site.kind === 'desert') {
        context.strokeStyle = 'rgba(120, 80, 20, 0.55)';
        context.lineWidth = 5;
        for (let c = 0; c < 3; c += 1) {
          context.beginPath();
          context.arc(x, y + r * (0.1 + c * 0.28), r * (0.5 + c * 0.18), Math.PI * 1.15, Math.PI * 1.85);
          context.stroke();
        }
      } else if (site.kind === 'ocean') {
        context.strokeStyle = 'rgba(255, 255, 255, 0.6)';
        context.lineWidth = 6;
        context.lineCap = 'round';
        for (let c = 0; c < 3; c += 1) {
          const cy = y + (wobble(site.y, c) - 0.5) * r;
          context.beginPath();
          context.arc(x, cy, r * (0.35 + wobble(c, site.y) * 0.3), Math.PI * 0.9, Math.PI * 1.7);
          context.stroke();
        }
      } else if (site.kind === 'ringed') {
        context.save();
        context.beginPath();
        context.arc(x, y, r, 0, Math.PI * 2);
        context.clip();
        context.fillStyle = 'rgba(138, 111, 216, 0.5)';
        for (let band = 0; band < 4; band += 1) {
          context.fillRect(x - r, y - r + band * (r / 2) + (band % 2) * 6, r * 2, r / 5);
        }
        context.restore();
        context.strokeStyle = 'rgba(216, 178, 90, 0.9)';
        context.lineWidth = 7;
        context.save();
        context.translate(x, y);
        context.rotate(-0.35);
        context.beginPath();
        context.ellipse(0, 0, r * 1.7, r * 0.42, 0, 0, Math.PI * 2);
        context.stroke();
        context.restore();
      }
    }

    // Name label and survey state, always legible against the dark.
    text(site.name, x, y + r + 26, 19, '#ffffff', 'center', '700');
    if (site.surveyed) {
      text('✓ SURVEYED', x, y + r + 48, 14, PALETTE.ok, 'center', '700');
    } else {
      text('UNSURVEYED', x, y + r + 48, 14, PALETTE.muted, 'center');
    }

    // While a scan channel runs on this site, a progress ring closes around it.
    if (state.scanTarget === site) {
      const fraction = 1 - state.scanTimer / 0.9;
      context.strokeStyle = '#8dff9e';
      context.lineWidth = 5;
      context.beginPath();
      context.arc(x, y, r + 18, -Math.PI / 2, -Math.PI / 2 + fraction * Math.PI * 2);
      context.stroke();
      text(`SCANNING ${Math.round(fraction * 100)}%`, x, y - r - 16, 16, '#8dff9e', 'center', '700');
    }
  }

  function drawStation(state, station) {
    const x = toScreenX(station.x);
    const y = toScreenY(station.y);
    if (x < -200 || x > FIELD.width + 200 || y < -200 || y > FIELD.height + 200) return;
    const r = station.radius;
    const time = state.elapsed;
    context.strokeStyle = '#8dff9e';
    context.lineWidth = 3;
    context.beginPath();
    context.arc(x, y, r, 0, Math.PI * 2);
    context.stroke();
    context.strokeStyle = '#5a6b8a';
    context.lineWidth = 8;
    context.beginPath(); context.moveTo(x - r - 26, y); context.lineTo(x + r + 26, y); context.stroke();
    context.beginPath(); context.moveTo(x, y - r - 18); context.lineTo(x, y + r + 18); context.stroke();
    context.fillStyle = '#2a3350';
    context.beginPath();
    context.arc(x, y, r * 0.55, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = '#8dff9e';
    context.lineWidth = 2;
    context.beginPath();
    context.arc(x, y, r * 0.55, 0, Math.PI * 2);
    context.stroke();
    const blink = Math.sin(time * 2.5) > 0;
    context.fillStyle = blink ? '#8dff9e' : '#1d5c2e';
    context.beginPath();
    context.arc(x, y - r - 18, 5, 0, Math.PI * 2);
    context.fill();
    text(station.name, x, y + r + 26, 18, '#ffffff', 'center', '700');
    text('REFUEL — DOCK SLOW', x, y + r + 47, 13, PALETTE.ok, 'center', '700');
  }

  function drawShip(state) {
    const ship = state.ship;
    const spec = SHIPS[ship.shipIndex];
    const x = toScreenX(ship.x);
    const y = toScreenY(ship.y);
    const time = state.elapsed;
    if (ship.invulnerable > 0 && Math.floor(time * 10) % 2 === 0) return; // Blink after a hit.
    context.save();
    context.translate(x, y);
    context.rotate(ship.angle);
    if (ship.thrusting) {
      const flame = 16 + Math.sin(time * 40) * 5 + Math.sin(time * 97) * 3;
      const gradient = context.createLinearGradient(-14, 0, -14 - flame, 0);
      gradient.addColorStop(0, '#ffd23c');
      gradient.addColorStop(1, 'rgba(255, 122, 60, 0)');
      context.fillStyle = gradient;
      context.beginPath();
      context.moveTo(-13, -6);
      context.lineTo(-14 - flame, 0);
      context.lineTo(-13, 6);
      context.closePath();
      context.fill();
    }
    context.fillStyle = spec.color;
    context.strokeStyle = '#ffffff';
    context.lineWidth = 1.5;
    context.beginPath();
    context.moveTo(20, 0);
    context.lineTo(-12, -11);
    context.lineTo(-7, 0);
    context.lineTo(-12, 11);
    context.closePath();
    context.fill();
    context.stroke();
    context.fillStyle = '#0a0d1a';
    context.beginPath();
    context.arc(7, 0, 4, 0, Math.PI * 2);
    context.fill();
    context.restore();
  }

  function drawParticles(state) {
    for (let index = 0; index < state.particles.length; index += 1) {
      const particle = state.particles[index];
      if (!particle.active) continue;
      const alpha = Math.max(0, particle.life / particle.maxLife);
      context.globalAlpha = alpha;
      context.fillStyle = particle.color;
      context.beginPath();
      context.arc(toScreenX(particle.x), toScreenY(particle.y), particle.size, 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
  }

  function drawScanRings(state) {
    for (let index = 0; index < state.scanRings.length; index += 1) {
      const ring = state.scanRings[index];
      if (!ring.active) continue;
      context.globalAlpha = Math.max(0, ring.life);
      context.strokeStyle = '#59d8ff';
      context.lineWidth = 3;
      context.beginPath();
      context.arc(toScreenX(ring.x), toScreenY(ring.y), ring.radius, 0, Math.PI * 2);
      context.stroke();
    }
    context.globalAlpha = 1;
  }

  /** A labelled bar: name, a filled track, and the numbers at the end. */
  function drawBar(label, value, max, y, color, width) {
    const x = 24;
    text(label, x, y + 16, 17, PALETTE.text, 'left', '700');
    const barX = x + 64;
    const barWidth = width - 64;
    context.fillStyle = 'rgba(255, 255, 255, 0.14)';
    context.fillRect(barX, y, barWidth, 20);
    context.fillStyle = color;
    context.fillRect(barX, y, barWidth * Math.max(0, Math.min(1, value / max)), 20);
    context.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    context.lineWidth = 1;
    context.strokeRect(barX, y, barWidth, 20);
    text(`${Math.ceil(value)} / ${max}`, barX + barWidth + 10, y + 17, 17, PALETTE.text, 'left', '700');
  }

  function drawHud(state) {
    const ship = state.ship;
    const spec = SHIPS[ship.shipIndex];

    // Top-left: fuel and hull, big enough to read in a small screenshot.
    context.fillStyle = PALETTE.panel;
    context.fillRect(12, 10, 470, 78);
    context.strokeStyle = PALETTE.panelBorder;
    context.strokeRect(12, 10, 470, 78);
    drawBar('FUEL', ship.fuel, ship.maxFuel, 20, state.lowFuel ? PALETTE.danger : PALETTE.fuel, 400);
    drawBar('HULL', ship.hull, ship.maxHull, 52, state.lowHull ? PALETTE.danger : PALETTE.hull, 400);

    // Top-centre: survey progress.
    text(`SITES  ${state.surveyedCount} / 8`, FIELD.width / 2, 44, 34, PALETTE.gold, 'center', '800');
    text(spec.name, FIELD.width / 2, 70, 16, PALETTE.muted, 'center', '700');

    // Top-right: the resource counts, large.
    context.fillStyle = PALETTE.panel;
    context.fillRect(FIELD.width - 252, 10, 240, 118);
    context.strokeStyle = PALETTE.panelBorder;
    context.strokeRect(FIELD.width - 252, 10, 240, 118);
    let resourceY = 40;
    for (const resource of RESOURCES) {
      text(resource.short, FIELD.width - 238, resourceY, 20, resource.color, 'left', '700');
      text(String(state.resources[resource.key]), FIELD.width - 26, resourceY, 24, PALETTE.text, 'right', '800');
      resourceY += 28;
    }

    // Right side: the discovery log, newest at the bottom.
    const logEntries = state.log.slice(-5);
    const logHeight = 34 + logEntries.length * 34;
    context.fillStyle = PALETTE.panel;
    context.fillRect(FIELD.width - 324, 140, 312, logHeight);
    context.strokeStyle = PALETTE.panelBorder;
    context.strokeRect(FIELD.width - 324, 140, 312, logHeight);
    text('DISCOVERY LOG', FIELD.width - 310, 164, 15, PALETTE.gold, 'left', '800');
    for (let index = 0; index < logEntries.length; index += 1) {
      const entry = logEntries[index];
      const y = 190 + index * 34;
      text(entry.time, FIELD.width - 310, y, 13, PALETTE.muted, 'left', '700');
      const message = entry.text.length > 34 ? `${entry.text.slice(0, 33)}…` : entry.text;
      text(message, FIELD.width - 310, y + 15, 13, PALETTE.text, 'left');
    }

    // Bottom-left: mission clock and speed.
    text(formatMissionTime(state.elapsed), 24, FIELD.height - 44, 26, PALETTE.text, 'left', '800');
    const speed = Math.round(Math.hypot(ship.vx, ship.vy));
    text(`SPEED ${speed}`, 24, FIELD.height - 16, 18, PALETTE.muted, 'left', '700');

    drawMinimap(state);

    // Context prompt, centred near the bottom.
    const scannable = state.scanTarget;
    if (state.dockedStation !== null) {
      text(`DOCKED AT ${state.dockedStation.name.toUpperCase()} — REFUELLING…`, FIELD.width / 2, FIELD.height - 16, 20, PALETTE.ok, 'center', '700');
    } else if (scannable !== null) {
      text(`SCANNING ${scannable.name.toUpperCase()} — HOLD POSITION`, FIELD.width / 2, FIELD.height - 16, 20, PALETTE.ok, 'center', '700');
    } else {
      // Find the nearest unsurveyed site to hint at, without naming the distance.
      let nearest = null;
      let nearestDistance = Infinity;
      for (const site of state.sites) {
        if (site.surveyed) continue;
        const d = Math.hypot(ship.x - site.x, ship.y - site.y) - site.radius;
        if (d < nearestDistance) { nearest = site; nearestDistance = d; }
      }
      if (nearest !== null && nearestDistance <= spec.scanRadius + 60) {
        text(`PRESS E TO SCAN ${nearest.name.toUpperCase()}`, FIELD.width / 2, FIELD.height - 16, 20, PALETTE.gold, 'center', '700');
      } else if (nearest !== null) {
        text(`W THRUST · A/D STEER · S BRAKE · E SCAN · CLICK SCAN PULSE`, FIELD.width / 2, FIELD.height - 16, 16, PALETTE.muted, 'center');
      }
    }

    // Warnings.
    let warningY = 108;
    if (state.lowFuel) {
      text('⚠ LOW FUEL — FIND A STATION', FIELD.width / 2, warningY, 22, PALETTE.danger, 'center', '800');
      warningY += 28;
    }
    if (state.lowHull) {
      text('⚠ HULL CRITICAL', FIELD.width / 2, warningY, 22, PALETTE.danger, 'center', '800');
      warningY += 28;
    }
    if (state.inFlare) {
      text('☀ SOLAR FLARE — BURNING HULL, LEAVE THE STAR', FIELD.width / 2, warningY, 22, PALETTE.danger, 'center', '800');
    }
    if (state.inFlare) {
      const gradient = context.createRadialGradient(FIELD.width / 2, FIELD.height / 2, FIELD.height * 0.35, FIELD.width / 2, FIELD.height / 2, FIELD.height * 0.75);
      gradient.addColorStop(0, 'rgba(255, 60, 60, 0)');
      gradient.addColorStop(1, 'rgba(255, 60, 60, 0.28)');
      context.fillStyle = gradient;
      context.fillRect(0, 0, FIELD.width, FIELD.height);
    }

    // Discovery banner: the big moment, centre screen.
    if (state.banner !== null) {
      const alpha = Math.min(1, state.banner.t / 0.8);
      context.globalAlpha = alpha;
      context.fillStyle = 'rgba(4, 8, 20, 0.78)';
      context.fillRect(0, 218, FIELD.width, 108);
      context.strokeStyle = PALETTE.gold;
      context.lineWidth = 2;
      context.strokeRect(0, 218, FIELD.width, 108);
      text(state.banner.title, FIELD.width / 2, 272, 40, PALETTE.gold, 'center', '800');
      text(state.banner.sub, FIELD.width / 2, 306, 22, PALETTE.text, 'center', '700');
      context.globalAlpha = 1;
    }
  }

  function drawMinimap(state) {
    const mapWidth = 230;
    const mapHeight = 162;
    const mapX = FIELD.width - mapWidth - 16;
    const mapY = FIELD.height - mapHeight - 16;
    const scaleX = mapWidth / WORLD.width;
    const scaleY = mapHeight / WORLD.height;
    context.fillStyle = 'rgba(4, 8, 20, 0.85)';
    context.fillRect(mapX, mapY, mapWidth, mapHeight);
    context.strokeStyle = PALETTE.panelBorder;
    context.strokeRect(mapX, mapY, mapWidth, mapHeight);
    // The star.
    context.fillStyle = '#ffd23c';
    context.beginPath();
    context.arc(mapX + STAR.x * scaleX, mapY + STAR.y * scaleY, 5, 0, Math.PI * 2);
    context.fill();
    // The asteroid belt.
    context.strokeStyle = 'rgba(154, 160, 176, 0.6)';
    context.beginPath();
    context.arc(mapX + STAR.x * scaleX, mapY + STAR.y * scaleY, ((BELT.innerRadius + BELT.outerRadius) / 2) * scaleX, 0, Math.PI * 2);
    context.stroke();
    for (const site of state.sites) {
      context.fillStyle = site.surveyed ? '#8dff9e' : site.color;
      context.beginPath();
      context.arc(mapX + site.x * scaleX, mapY + site.y * scaleY, site.surveyed ? 4 : 5, 0, Math.PI * 2);
      context.fill();
      if (!site.surveyed) {
        context.strokeStyle = site.color;
        context.beginPath();
        context.arc(mapX + site.x * scaleX, mapY + site.y * scaleY, 8, 0, Math.PI * 2);
        context.stroke();
      }
    }
    for (const station of state.stations) {
      context.fillStyle = '#8dff9e';
      context.fillRect(mapX + station.x * scaleX - 3, mapY + station.y * scaleY - 3, 6, 6);
    }
    // The ship.
    const shipX = mapX + state.ship.x * scaleX;
    const shipY = mapY + state.ship.y * scaleY;
    context.save();
    context.translate(shipX, shipY);
    context.rotate(state.ship.angle);
    context.fillStyle = '#ffffff';
    context.beginPath();
    context.moveTo(8, 0);
    context.lineTo(-6, -5);
    context.lineTo(-6, 5);
    context.closePath();
    context.fill();
    context.restore();
    // The camera's viewport.
    context.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    context.strokeRect(mapX + camera.x * scaleX, mapY + camera.y * scaleY, FIELD.width * scaleX, FIELD.height * scaleY);
    text('SECTOR MAP', mapX + 6, mapY + 14, 11, PALETTE.muted, 'left', '700');
  }

  function drawPanel(title, lines, prompt, promptColor) {
    const lineHeight = 30;
    const width = 640;
    const height = 120 + lines.length * lineHeight + 66;
    const x = (FIELD.width - width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = 'rgba(4, 8, 20, 0.88)';
    context.fillRect(x, y, width, height);
    context.strokeStyle = PALETTE.panelBorder;
    context.lineWidth = 2;
    context.strokeRect(x, y, width, height);
    text(title, FIELD.width / 2, y + 62, 44, PALETTE.text, 'center', '800');
    for (let index = 0; index < lines.length; index += 1) {
      text(lines[index], FIELD.width / 2, y + 112 + index * lineHeight, 20, PALETTE.muted, 'center');
    }
    if (prompt) text(prompt, FIELD.width / 2, y + height - 26, 20, promptColor || PALETTE.gold, 'center', '700');
  }

  function drawTitle(state, shipIndex) {
    text('STARLIGHT', FIELD.width / 2, 128, 84, '#ffffff', 'center', '800');
    text('DRIFT', FIELD.width / 2, 196, 84, PALETTE.gold, 'center', '800');
    text('Survey all 8 sites of the sector. Mind your fuel, mind your hull.', FIELD.width / 2, 232, 20, PALETTE.muted, 'center');
    // The three ship cards.
    const cardWidth = 300;
    const gap = 24;
    const totalWidth = cardWidth * 3 + gap * 2;
    const startX = (FIELD.width - totalWidth) / 2;
    const cardY = 268;
    const cardHeight = 210;
    for (let index = 0; index < SHIPS.length; index += 1) {
      const ship = SHIPS[index];
      const x = startX + index * (cardWidth + gap);
      const selected = index === shipIndex;
      context.fillStyle = selected ? 'rgba(89, 216, 255, 0.16)' : PALETTE.panel;
      context.fillRect(x, cardY, cardWidth, cardHeight);
      context.strokeStyle = selected ? ship.color : PALETTE.panelBorder;
      context.lineWidth = selected ? 3 : 1;
      context.strokeRect(x, cardY, cardWidth, cardHeight);
      // A little top-down ship silhouette.
      context.save();
      context.translate(x + cardWidth / 2, cardY + 52);
      context.rotate(-Math.PI / 2);
      context.fillStyle = ship.color;
      context.beginPath();
      context.moveTo(26, 0);
      context.lineTo(-16, -14);
      context.lineTo(-9, 0);
      context.lineTo(-16, 14);
      context.closePath();
      context.fill();
      context.restore();
      text(`${index + 1} — ${ship.name}`, x + cardWidth / 2, cardY + 108, 24, '#ffffff', 'center', '800');
      text(ship.role, x + cardWidth / 2, cardY + 134, 16, ship.color, 'center', '700');
      text(ship.blurb, x + cardWidth / 2, cardY + 160, 14, PALETTE.muted, 'center');
      text(`Hull ${ship.maxHull} · Fuel ${ship.maxFuel} · Scan ${ship.scanRadius}`, x + cardWidth / 2, cardY + 186, 13, PALETTE.text, 'center');
    }
    text('W thrust · A / D steer · S brake · E scan · Click scan pulse · M mute · P pause', FIELD.width / 2, 530, 18, PALETTE.text, 'center');
    text('Dock slow at a green station to refuel for free. Solar flares burn. Asteroids hurt.', FIELD.width / 2, 560, 18, PALETTE.muted, 'center');
    text('Press 1 / 2 / 3 to choose a ship, then ENTER to launch', FIELD.width / 2, 616, 22, PALETTE.gold, 'center', '700');
  }

  /** Paint one frame: the sector, then the HUD or a panel for the screen the game is on. */
  function draw(world, screen, shipIndex, bestSeconds, muted) {
    const state = world.state;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    updateCamera(state, screen);
    drawStarfield(state);
    drawNebulae(state);
    drawStar();
    for (let index = 0; index < state.asteroids.length; index += 1) drawAsteroid(state.asteroids[index]);
    for (let index = 0; index < state.stations.length; index += 1) drawStation(state, state.stations[index]);
    for (let index = 0; index < state.sites.length; index += 1) drawSite(state, state.sites[index]);
    drawScanRings(state);
    drawParticles(state);
    if (screen !== SCREEN_TITLE) drawShip(state);

    if (screen === SCREEN_TITLE) {
      drawTitle(state, shipIndex);
      return;
    }
    drawHud(state);
    if (muted) text('MUTED (M)', FIELD.width - 16, FIELD.height - 196, 15, PALETTE.muted, 'right', '700');
    if (screen === SCREEN_PAUSED) {
      drawPanel('PAUSED', ['The sector waits for you.', 'W thrust · A / D steer · S brake · E scan · Click scan pulse'], 'Press P to resume');
    } else if (screen === SCREEN_OVER) {
      const destroyed = state.overReason === 'destroyed';
      const lines = [
        destroyed ? 'Your hull gave out among the stars.' : 'Out of fuel, drifting, with nowhere to dock.',
        `Sites surveyed: ${state.surveyedCount} of 8`,
        `Mission time: ${formatMissionTime(state.elapsed)}`,
        `Resources gathered: ${state.resourceTotal}`,
      ];
      drawPanel(destroyed ? 'SHIP DESTROYED' : 'STRANDED', lines, 'Press R to fly again');
    } else if (screen === SCREEN_COMPLETE) {
      const lines = [
        `All 8 sites surveyed in ${formatMissionTime(state.elapsed)}`,
        bestSeconds !== null ? `Best survey yet: ${formatMissionTime(bestSeconds)}` : 'Your first completed survey of the sector.',
        `Fuel remaining: ${Math.ceil(state.ship.fuel)} / ${state.ship.maxFuel}`,
        `Hull remaining: ${Math.ceil(state.ship.hull)} / ${state.ship.maxHull}`,
        `Resources: He-3 ${state.resources.he3} · Ti ${state.resources.ti} · Xe ${state.resources.xeno} · Relic ${state.resources.relic}  (total ${state.resourceTotal})`,
        `Ship: ${SHIPS[state.ship.shipIndex].name} the ${SHIPS[state.ship.shipIndex].role}`,
      ];
      drawPanel('MISSION COMPLETE', lines, 'Press R to survey the sector again', PALETTE.ok);
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, screenToWorld };
}
