import { getBeerLevel, getThemeForDate, THEMES } from '/darts/themes.js';

export const SECTORS = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];

// Normalized radii relative to outer edge of the Double ring (R = 1.0 = 170mm)
export const RADII = {
  INNER_BULL: 0.044,
  OUTER_BULL: 0.102,
  TREBLE_INNER: 0.568,
  TREBLE_OUTER: 0.632,
  DOUBLE_INNER: 0.938,
  DOUBLE_OUTER: 1.0,
  NUMBER_RING: 1.152,
  SURROUND: 1.3,
};

export const BOARD_RADIUS_MM = 170;

const SECTOR_ANGLE = (Math.PI * 2) / 20;

const BOARD_COLORS = {
  blackBed: '#171614',
  creamBed: '#e6dac1',
  redBed: '#b92b27',
  greenBed: '#1b6a42',
  wireHighlight: 'rgba(232, 228, 220, 0.72)',
  wireCore: '#a7a298',
  wireShadow: 'rgba(0, 0, 0, 0.58)',
  numberInk: '#ebe3d3',
};

// ---- 3D Vector Math Helpers ----
function sub3(a, b) {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function dot3(a, b) {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function cross3(a, b) {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function norm3(v) {
  const len = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

/**
 * Evaluate normalized board coordinates (nx, ny) where 1.0 = outer double edge.
 */
export function evaluateHit(nx, ny) {
  const dist = Math.hypot(nx, ny);
  const mmFromCenter = dist * BOARD_RADIUS_MM;

  if (dist <= RADII.INNER_BULL) {
    return {
      number: 25,
      mult: 2,
      score: 50,
      label: 'DBULL',
      shortLabel: 'BULL',
      ring: 'inner-bull',
      isDouble: true,
      isBull: true,
      isMiss: false,
      mm: mmFromCenter,
      nx,
      ny,
    };
  }

  if (dist <= RADII.OUTER_BULL) {
    return {
      number: 25,
      mult: 1,
      score: 25,
      label: 'BULL',
      shortLabel: '25',
      ring: 'outer-bull',
      isDouble: false,
      isBull: true,
      isMiss: false,
      mm: mmFromCenter,
      nx,
      ny,
    };
  }

  if (dist > RADII.DOUBLE_OUTER) {
    return {
      number: 0,
      mult: 0,
      score: 0,
      label: 'MISS',
      shortLabel: 'MISS',
      ring: 'miss',
      isDouble: false,
      isBull: false,
      isMiss: true,
      mm: mmFromCenter,
      nx,
      ny,
    };
  }

  let angle = Math.atan2(ny, nx) + Math.PI / 2 + SECTOR_ANGLE / 2;
  angle = ((angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  const sectorIdx = Math.floor(angle / SECTOR_ANGLE) % 20;
  const number = SECTORS[sectorIdx];

  if (dist >= RADII.DOUBLE_INNER && dist <= RADII.DOUBLE_OUTER) {
    return {
      number,
      mult: 2,
      score: number * 2,
      label: `D${number}`,
      shortLabel: `D${number}`,
      ring: 'double',
      isDouble: true,
      isBull: false,
      isMiss: false,
      mm: mmFromCenter,
      nx,
      ny,
    };
  }

  if (dist >= RADII.TREBLE_INNER && dist <= RADII.TREBLE_OUTER) {
    return {
      number,
      mult: 3,
      score: number * 3,
      label: `T${number}`,
      shortLabel: `T${number}`,
      ring: 'treble',
      isDouble: false,
      isBull: false,
      isMiss: false,
      mm: mmFromCenter,
      nx,
      ny,
    };
  }

  return {
    number,
    mult: 1,
    score: number,
    label: `${number}`,
    shortLabel: `${number}`,
    ring: dist < RADII.TREBLE_INNER ? 'inner-single' : 'outer-single',
    isDouble: false,
    isBull: false,
    isMiss: false,
    mm: mmFromCenter,
    nx,
    ny,
  };
}

export function hitMatchesTarget(hit, target) {
  if (!target || hit.isMiss) return false;
  if (target.type === 'bull') {
    if (target.innerOnly) return hit.number === 25 && hit.mult === 2;
    return hit.number === 25;
  }
  if (target.type === 'number') {
    return hit.number === target.number;
  }
  if (target.type === 'bed') {
    if (target.number === 25) {
      return target.mult === 2 ? hit.number === 25 && hit.mult === 2 : hit.number === 25;
    }
    return hit.number === target.number && hit.mult === target.mult;
  }
  return false;
}

export class DartboardRenderer {
  constructor(canvas, initialThemeId = getThemeForDate()) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');

    // Offscreen caches: full static bar wall + isolated board layer (for subtle double-vision FX!)
    this.sceneCache = document.createElement('canvas');
    this.sceneCacheCtx = this.sceneCache.getContext('2d');
    this.boardOnlyCache = document.createElement('canvas');
    this.boardOnlyCtx = this.boardOnlyCache.getContext('2d');

    this.width = 360;
    this.height = 440;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.themeId = THEMES[initialThemeId] ? initialThemeId : getThemeForDate();
    this.theme = THEMES[this.themeId];
    this.beerCount = 1;
    this.beerLevel = getBeerLevel(1);

    // 3D Camera positioned slightly to the RIGHT looking slightly left-forward toward the pub wall
    this.camPos = { x: 0.74, y: 0.16, z: 4.35 };
    this.lookAt = { x: -0.14, y: 0.34, z: 0 };
    this.vpX = 180;
    this.vpY = 220;
    this.focal = 600;
    this._recomputeCameraBasis();

    // Dynamic drunk camera state (updated per frame, inverted during screenToBoard)
    this.camRoll = 0;
    this.camDriftX = 0;
    this.camDriftY = 0;
    this.hiccupOffset = 0;

    // Ambient window snowflakes (Christmas) & subtle champagne confetti motes (New Year's 2027)
    this.snowflakes = Array.from({ length: 18 }, (_, i) => ({
      x: ((i * 37) % 100) / 100,
      y: ((i * 53) % 100) / 100,
      r: 0.9 + (i % 3) * 0.55,
      speed: 0.08 + (i % 4) * 0.035,
    }));
    this.confetti = Array.from({ length: 16 }, (_, i) => ({
      x: ((i * 41 + 13) % 100) / 100,
      y: ((i * 29 + 7) % 100) / 100,
      size: 1.6 + (i % 3) * 0.9,
      speed: 0.035 + (i % 4) * 0.014,
      phase: i * 1.1,
    }));

    // Gameplay visual state
    this.embeddedDarts = [];
    this.flyingDart = null;
    this.pinholes = [];
    this.hitFlash = null;
    this.highlights = [];
    this.showBullRings = false;

    // Monkey animation state
    this.monkey = {
      throwAnimStart: 0,
      throwAnimDuration: 280,
      drinking: false,
      drinkStart: 0,
      drinkDuration: 1380,
      drinkOnDone: null,
      drinkTargetBeers: 1,
      nextBlink: performance.now() + 2600,
      blinkUntil: 0,
      hasDartInHand: true,
    };

    this.aimState = {
      visible: false,
      nx: 0,
      ny: 0,
      charging: false,
      ringRatio: 1,
      sweetSpot: false,
      fatigue: 0,
      chargeProgress: 0,
    };

    this.resize();
  }

  _recomputeCameraBasis() {
    this.forward = norm3(sub3(this.lookAt, this.camPos));
    const worldDown = { x: 0, y: 1, z: 0 };
    this.right = norm3(cross3(this.forward, worldDown));
    this.down = norm3(cross3(this.right, this.forward));
  }

  setTheme(themeId) {
    if (!THEMES[themeId]) return;
    this.themeId = themeId;
    this.theme = THEMES[themeId];
    this.renderCaches();
  }

  setBeerCount(count) {
    this.beerCount = Math.max(1, Math.min(5, count));
    this.beerLevel = getBeerLevel(this.beerCount);
  }

  setHasDartInHand(hasDart) {
    this.monkey.hasDartInHand = Boolean(hasDart);
  }

  triggerHiccup() {
    this.hiccupOffset = 1.0;
  }

  triggerDrinkAnimation(newBeerCount, onDone) {
    this.monkey.drinking = true;
    this.monkey.drinkStart = performance.now();
    this.monkey.drinkTargetBeers = Math.max(1, Math.min(5, newBeerCount));
    this.monkey.drinkOnDone = onDone;
  }

  skipDrinkAnimation() {
    if (!this.monkey.drinking) return;
    this.monkey.drinking = false;
    this.setBeerCount(this.monkey.drinkTargetBeers);
    const cb = this.monkey.drinkOnDone;
    this.monkey.drinkOnDone = null;
    if (cb) cb();
  }

  isDrinking() {
    return this.monkey.drinking;
  }

  resize() {
    const parent = this.canvas.parentElement;
    const rect = parent ? parent.getBoundingClientRect() : this.canvas.getBoundingClientRect();
    const w = Math.max(260, Math.floor(rect.width || 360));
    const h = Math.max(280, Math.floor(rect.height || 420));

    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = w;
    this.height = h;
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);

    // Tune camera framing cleanly for both tall mobile viewports and squarer compact viewports
    const aspect = w / h;
    this.vpX = w * 0.48;
    this.vpY = h * 0.48;
    // Scale focal so the angled dartboard fills ~62-66% of the frame width and sits cleanly above the monkey
    const baseUnit = Math.min(w, h * 0.88);
    this.focal = baseUnit * (aspect > 0.95 ? 1.18 : 1.24);

    // Adjust vertical lookAt slightly on shorter viewports so board never clips top
    this.lookAt = {
      x: -0.15,
      y: aspect > 0.92 ? 0.30 : 0.38,
      z: 0,
    };
    this._recomputeCameraBasis();
    this.renderCaches();
  }

  /**
   * Project 3D world point (wx, wy, wz) onto unshaken scene canvas coordinates.
   * Board lies on plane wz = 0, centered at (0, 0, 0), outer double radius = 1.0.
   */
  project3D(wx, wy, wz = 0) {
    const rel = {
      x: wx - this.camPos.x,
      y: wy - this.camPos.y,
      z: wz - this.camPos.z,
    };
    const cz = dot3(rel, this.forward);
    const safeZ = Math.max(0.25, cz);
    const cx = dot3(rel, this.right);
    const cy = dot3(rel, this.down);
    return {
      x: this.vpX + (cx / safeZ) * this.focal,
      y: this.vpY + (cy / safeZ) * this.focal,
      z: cz,
      scale: this.focal / safeZ,
    };
  }

  boardToScreen(nx, ny, nz = 0) {
    return this.project3D(nx, ny, nz);
  }

  /**
   * Exact inverse projection from client screen coords -> normalized dartboard (nx, ny),
   * accounting for both 3D camera perspective AND current drunken camera roll/drift.
   */
  screenToBoard(clientX, clientY, yOffsetPx = 0) {
    const rect = this.canvas.getBoundingClientRect();
    let x = clientX - rect.left;
    let y = clientY - rect.top + yOffsetPx;

    // Invert drunk camera roll & drift around canvas center
    const cx = this.width * 0.5;
    const cy = this.height * 0.5;
    x -= cx + this.camDriftX;
    y -= cy + this.camDriftY - this.hiccupOffset * 7;
    const cosR = Math.cos(-this.camRoll);
    const sinR = Math.sin(-this.camRoll);
    const ux = x * cosR - y * sinR + cx;
    const uy = x * sinR + y * cosR + cy;

    // Ray-plane intersection with board plane wz = 0
    const u = (ux - this.vpX) / this.focal;
    const v = (uy - this.vpY) / this.focal;
    const dir = {
      x: this.forward.x + u * this.right.x + v * this.down.x,
      y: this.forward.y + u * this.right.y + v * this.down.y,
      z: this.forward.z + u * this.right.z + v * this.down.z,
    };

    const t = Math.abs(dir.z) > 1e-5 ? -this.camPos.z / dir.z : 4.35;
    return {
      nx: this.camPos.x + t * dir.x,
      ny: this.camPos.y + t * dir.y,
    };
  }

  setHighlights(highlights = [], options = {}) {
    this.highlights = highlights;
    this.showBullRings = Boolean(options.showBullRings);
  }

  setAimState(partial) {
    Object.assign(this.aimState, partial);
  }

  clearDarts(recordPinholes = true) {
    if (recordPinholes) {
      for (const dart of this.embeddedDarts) {
        if (Math.hypot(dart.nx, dart.ny) <= RADII.SURROUND * 0.98) {
          this.pinholes.push({ nx: dart.nx, ny: dart.ny, alpha: 0.4 });
        }
      }
      if (this.pinholes.length > 48) {
        this.pinholes.splice(0, this.pinholes.length - 48);
      }
    }
    this.embeddedDarts = [];
    this.flyingDart = null;
  }

  launchDart(targetNx, targetNy, onLand) {
    const now = performance.now();
    this.monkey.throwAnimStart = now;

    // Launch in true 3D from monkey's right throwing paw in foreground-left toward angled board
    this.flyingDart = {
      startTime: now,
      duration: 235,
      startPos: { x: -0.42, y: 1.02, z: 2.65 },
      targetNx,
      targetNy,
      tiltX: (Math.random() - 0.5) * 0.03,
      tiltY: -0.055 + (Math.random() - 0.5) * 0.02,
      onLand,
    };
  }

  triggerHitFlash(hit) {
    if (hit.isMiss) return;
    this.hitFlash = {
      hit,
      startTime: performance.now(),
      duration: 420,
    };
  }

  // ---- Static Scene & Angled 3D Dartboard Caching ----
  renderCaches() {
    this.sceneCache.width = this.canvas.width;
    this.sceneCache.height = this.canvas.height;
    this.boardOnlyCache.width = this.canvas.width;
    this.boardOnlyCache.height = this.canvas.height;

    const sctx = this.sceneCacheCtx;
    sctx.save();
    sctx.scale(this.dpr, this.dpr);
    sctx.clearRect(0, 0, this.width, this.height);
    this._drawPubBackdrop(sctx);
    sctx.restore();

    const bctx = this.boardOnlyCtx;
    bctx.save();
    bctx.scale(this.dpr, this.dpr);
    bctx.clearRect(0, 0, this.width, this.height);
    this._drawPerspectiveDartboard(bctx);
    bctx.restore();
  }

  _drawPubBackdrop(ctx) {
    const w = this.width;
    const h = this.height;
    const th = this.theme;

    // 1. Base warm pub wall gradient
    const wallGrad = ctx.createLinearGradient(0, 0, w, h);
    wallGrad.addColorStop(0, th.wallTop);
    wallGrad.addColorStop(0.5, th.wallMid);
    wallGrad.addColorStop(1, th.wallBottom);
    ctx.fillStyle = wallGrad;
    ctx.fillRect(0, 0, w, h);

    // 2. Subtle angled perspective pub bricks on upper wall (projected onto wall plane z = -0.14)
    ctx.save();
    ctx.strokeStyle = th.brickMortar;
    ctx.lineWidth = 1;
    for (let row = -8; row <= 4; row++) {
      const wy = -2.2 + row * 0.34;
      const pL = this.project3D(-3.4, wy, -0.15);
      const pR = this.project3D(2.8, wy, -0.15);
      ctx.beginPath();
      ctx.moveTo(pL.x, pL.y);
      ctx.lineTo(pR.x, pR.y);
      ctx.stroke();

      const offset = (row & 1) ? 0.36 : 0;
      for (let col = -5; col <= 4; col++) {
        const wx = col * 0.72 + offset;
        const p1 = this.project3D(wx, wy, -0.15);
        const p2 = this.project3D(wx, wy + 0.34, -0.15);
        const p3 = this.project3D(wx + 0.7, wy + 0.34, -0.15);
        const p4 = this.project3D(wx + 0.7, wy, -0.15);

        // Occasional slightly warmer aged brick tile
        if (((row * 7 + col * 13) & 3) === 0) {
          ctx.fillStyle = th.brickTone;
          ctx.beginPath();
          ctx.moveTo(p1.x, p1.y);
          ctx.lineTo(p4.x, p4.y);
          ctx.lineTo(p3.x, p3.y);
          ctx.lineTo(p2.x, p2.y);
          ctx.closePath();
          ctx.fill();
        }
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
      }
    }
    ctx.restore();

    // 3. Lower wood wainscoting paneling receding in perspective along wall
    const wainscotTop = 1.25;
    const wl1 = this.project3D(-3.5, wainscotTop, -0.14);
    const wr1 = this.project3D(3.0, wainscotTop, -0.14);
    const wr2 = this.project3D(3.0, 3.6, -0.14);
    const wl2 = this.project3D(-3.5, 3.6, -0.14);

    ctx.fillStyle = th.woodDark;
    ctx.beginPath();
    ctx.moveTo(wl1.x, wl1.y);
    ctx.lineTo(wr1.x, wr1.y);
    ctx.lineTo(wr2.x, wr2.y);
    ctx.lineTo(wl2.x, wl2.y);
    ctx.closePath();
    ctx.fill();

    // Wainscot top chair rail
    ctx.strokeStyle = th.woodLight;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(wl1.x, wl1.y);
    ctx.lineTo(wr1.x, wr1.y);
    ctx.stroke();

    // Vertical paneling seams
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.38)';
    ctx.lineWidth = 1.2;
    for (let x = -2.8; x <= 2.4; x += 0.45) {
      const pt = this.project3D(x, wainscotTop, -0.14);
      const pb = this.project3D(x, 3.4, -0.14);
      ctx.beginPath();
      ctx.moveTo(pt.x, pt.y);
      ctx.lineTo(pb.x, pb.y);
      ctx.stroke();
    }

    // 4. Far-left cozy pub detail: seasonal window (Christmas / NYE 2027) OR backlit bar shelf
    if (th.decor === 'christmas' || th.decor === 'newyear') {
      this._drawPubWindowFrame(ctx, th.decor);
    } else {
      this._drawBarShelfBottles(ctx);
    }

    // 5. Recessed Wooden Dartboard Backboard / Surround Cabinet on wall
    const cabHalfW = 1.54;
    const cabHalfH = 1.56;
    const cTL = this.project3D(-cabHalfW, -cabHalfH, -0.12);
    const cTR = this.project3D(cabHalfW, -cabHalfH, -0.12);
    const cBR = this.project3D(cabHalfW, cabHalfH, -0.12);
    const cBL = this.project3D(-cabHalfW, cabHalfH, -0.12);

    // Cabinet cast shadow on wall (shifted left-down from overhead light & right POV)
    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.56)';
    ctx.beginPath();
    ctx.moveTo(cTL.x - 10, cTL.y + 8);
    ctx.lineTo(cTR.x - 4, cTR.y + 8);
    ctx.lineTo(cBR.x - 4, cBR.y + 14);
    ctx.lineTo(cBL.x - 12, cBL.y + 14);
    ctx.closePath();
    ctx.fill();

    // Cabinet face
    const cabGrad = ctx.createLinearGradient(cTL.x, cTL.y, cBR.x, cBR.y);
    cabGrad.addColorStop(0, th.cabinetEdge);
    cabGrad.addColorStop(0.5, th.cabinetWood);
    cabGrad.addColorStop(1, '#120c0a');
    ctx.fillStyle = cabGrad;
    ctx.beginPath();
    ctx.moveTo(cTL.x, cTL.y);
    ctx.lineTo(cTR.x, cTR.y);
    ctx.lineTo(cBR.x, cBR.y);
    ctx.lineTo(cBL.x, cBL.y);
    ctx.closePath();
    ctx.fill();

    // Left 3D depth edge of cabinet (visible because camera is to the right!)
    const cTLb = this.project3D(-cabHalfW, -cabHalfH, -0.2);
    const cBLb = this.project3D(-cabHalfW, cabHalfH, -0.2);
    ctx.fillStyle = '#120b08';
    ctx.beginPath();
    ctx.moveTo(cTL.x, cTL.y);
    ctx.lineTo(cTLb.x, cTLb.y);
    ctx.lineTo(cBLb.x, cBLb.y);
    ctx.lineTo(cBL.x, cBL.y);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(214, 172, 99, 0.16)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(cTL.x, cTL.y);
    ctx.lineTo(cTR.x, cTR.y);
    ctx.lineTo(cBR.x, cBR.y);
    ctx.lineTo(cBL.x, cBL.y);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();

    // 6. Seasonal topper draped over the dartboard cabinet
    if (th.decor === 'christmas') {
      this._drawCabinetGarland(ctx, cTL, cTR);
    } else if (th.decor === 'newyear') {
      this._drawNewYearBunting(ctx, cTL, cTR);
    }

    // 7. Overhead Pub Sconce Lamp + warm spotlight cone
    const lampPt = this.project3D(0.02, -1.78, 0.24);
    const boardCenter = this.project3D(0, 0, 0);

    // Warm downward tungsten spotlight cone
    const spotGrad = ctx.createRadialGradient(
      boardCenter.x,
      boardCenter.y - 30,
      10,
      boardCenter.x,
      boardCenter.y + 10,
      Math.max(w, h) * 0.56
    );
    spotGrad.addColorStop(0, th.lampGlow);
    spotGrad.addColorStop(0.52, 'rgba(214, 154, 72, 0.07)');
    spotGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = spotGrad;
    ctx.fillRect(0, 0, w, h);

    // Lamp arm & brass shade
    const wallMount = this.project3D(0.02, -1.84, -0.14);
    ctx.strokeStyle = th.lampTrim;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(wallMount.x, wallMount.y);
    ctx.quadraticCurveTo(lampPt.x, wallMount.y - 8, lampPt.x, lampPt.y);
    ctx.stroke();

    // Lamp shade hood
    ctx.fillStyle = th.lampShade;
    ctx.beginPath();
    ctx.ellipse(lampPt.x, lampPt.y + 4, 24, 9, -0.05, Math.PI, Math.PI * 2);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = th.lampTrim;
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Warm glowing bulb underside
    ctx.fillStyle = th.lampCore;
    ctx.beginPath();
    ctx.ellipse(lampPt.x, lampPt.y + 5, 13, 3.2, -0.05, 0, Math.PI * 2);
    ctx.fill();

    // 8. Moody edge vignette so the pub feels intimate and warm
    const vig = ctx.createRadialGradient(w * 0.52, h * 0.42, w * 0.22, w * 0.5, h * 0.5, Math.max(w, h) * 0.78);
    vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vig.addColorStop(1, 'rgba(0, 0, 0, 0.58)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);
  }

  _drawBarShelfBottles(ctx) {
    // Subtle backlit amber bottles on the far-left pub wall
    const shelfL = this.project3D(-3.0, 0.22, -0.12);
    const shelfR = this.project3D(-1.72, 0.22, -0.12);

    ctx.save();
    // Warm shelf backlight glow
    const glow = ctx.createRadialGradient(
      (shelfL.x + shelfR.x) * 0.5,
      shelfL.y - 24,
      4,
      (shelfL.x + shelfR.x) * 0.5,
      shelfL.y - 16,
      58
    );
    glow.addColorStop(0, 'rgba(224, 152, 62, 0.22)');
    glow.addColorStop(1, 'rgba(224, 152, 62, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(shelfL.x - 20, shelfL.y - 75, 110, 90);

    // Bottle silhouettes
    const bottles = [
      { wx: -2.65, h: 0.48, w: 0.13, col: 'rgba(182, 108, 36, 0.55)' },
      { wx: -2.38, h: 0.56, w: 0.14, col: 'rgba(54, 104, 62, 0.52)' },
      { wx: -2.10, h: 0.44, w: 0.13, col: 'rgba(154, 52, 34, 0.52)' },
      { wx: -1.88, h: 0.52, w: 0.12, col: 'rgba(210, 146, 56, 0.5)' },
    ];
    for (const b of bottles) {
      const base = this.project3D(b.wx, 0.2, -0.12);
      const top = this.project3D(b.wx, 0.2 - b.h, -0.12);
      const bh = Math.max(12, base.y - top.y);
      const bw = Math.max(6, (b.w / b.h) * bh);
      ctx.fillStyle = b.col;
      ctx.beginPath();
      ctx.roundRect(base.x - bw / 2, base.y - bh * 0.72, bw, bh * 0.72, 3);
      ctx.fill();
      ctx.fillRect(base.x - bw * 0.2, base.y - bh, bw * 0.4, bh * 0.3);
    }

    // Wooden shelf plank
    ctx.strokeStyle = '#4c3220';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(shelfL.x, shelfL.y);
    ctx.lineTo(shelfR.x, shelfR.y);
    ctx.stroke();
    ctx.restore();
  }

  _drawPubWindowFrame(ctx, decor) {
    // Cozy frosted pub window on the upper-left wall
    const tl = this.project3D(-2.9, -1.35, -0.14);
    const tr = this.project3D(-1.78, -1.35, -0.14);
    const br = this.project3D(-1.78, 0.15, -0.14);
    const bl = this.project3D(-2.9, 0.15, -0.14);

    ctx.save();
    const sky = ctx.createLinearGradient(tl.x, tl.y, bl.x, bl.y);
    if (decor === 'newyear') {
      sky.addColorStop(0, '#060814');
      sky.addColorStop(1, '#141932');
    } else {
      sky.addColorStop(0, '#0d1826');
      sky.addColorStop(1, '#1c2f42');
    }
    ctx.fillStyle = sky;
    ctx.beginPath();
    ctx.moveTo(tl.x, tl.y);
    ctx.lineTo(tr.x, tr.y);
    ctx.lineTo(br.x, br.y);
    ctx.lineTo(bl.x, bl.y);
    ctx.closePath();
    ctx.fill();

    if (decor === 'christmas') {
      // Frosted snow buildup along window sill
      ctx.fillStyle = 'rgba(232, 240, 248, 0.36)';
      ctx.beginPath();
      ctx.moveTo(bl.x, bl.y);
      ctx.lineTo(br.x, br.y);
      ctx.lineTo(br.x, br.y - 6);
      ctx.quadraticCurveTo((bl.x + br.x) * 0.5, bl.y - 10, bl.x, bl.y - 5);
      ctx.closePath();
      ctx.fill();
    }

    // Window mullions
    ctx.strokeStyle = '#2d1c13';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(tl.x, tl.y);
    ctx.lineTo(tr.x, tr.y);
    ctx.lineTo(br.x, br.y);
    ctx.lineTo(bl.x, bl.y);
    ctx.closePath();
    ctx.stroke();

    const mTop = this.project3D(-2.34, -1.35, -0.14);
    const mBot = this.project3D(-2.34, 0.15, -0.14);
    const mLeft = this.project3D(-2.9, -0.6, -0.14);
    const mRight = this.project3D(-1.78, -0.6, -0.14);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(mTop.x, mTop.y);
    ctx.lineTo(mBot.x, mBot.y);
    ctx.moveTo(mLeft.x, mLeft.y);
    ctx.lineTo(mRight.x, mRight.y);
    ctx.stroke();
    ctx.restore();
  }

  _drawCabinetGarland(ctx, cTL, cTR) {
    ctx.save();
    const steps = 28;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const gx = cTL.x + (cTR.x - cTL.x) * t;
      const sag = Math.sin(t * Math.PI) * 11;
      const gy = cTL.y + (cTR.y - cTL.y) * t + sag - 2;

      // Pine needle clusters
      for (let j = -1; j <= 1; j++) {
        ctx.fillStyle = j === 0 ? '#1d4d32' : '#143824';
        ctx.beginPath();
        ctx.ellipse(gx + j * 3, gy + Math.abs(j) * 1.5, 6.5, 3.2, (j * 0.6) + (t - 0.5) * 0.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // Crimson holly berries every few clusters
      if (i > 1 && i < steps - 1 && i % 5 === 0) {
        ctx.fillStyle = '#c82b27';
        ctx.beginPath();
        ctx.arc(gx - 2, gy + 1, 2.2, 0, Math.PI * 2);
        ctx.arc(gx + 2, gy + 2, 2.2, 0, Math.PI * 2);
        ctx.arc(gx, gy - 1.5, 2.0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  _drawNewYearBunting(ctx, cTL, cTR) {
    // Sleek midnight-and-champagne-gold "2027" pennant banner draped over dartboard cabinet
    ctx.save();
    const midX = (cTL.x + cTR.x) * 0.5;
    const midY = (cTL.y + cTR.y) * 0.5 + 14;

    // Fine gold cord
    ctx.strokeStyle = 'rgba(230, 195, 115, 0.72)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(cTL.x, cTL.y);
    ctx.quadraticCurveTo(midX, midY, cTR.x, cTR.y);
    ctx.stroke();

    const flags = ['', '2', '0', '2', '7', ''];
    const count = flags.length;
    const span = cTR.x - cTL.x;
    const flagW = Math.min(26, span / (count + 1.8));
    const flagH = Math.max(15, flagW * 0.92);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count;
      const omt = 1 - t;
      const fx = omt * omt * cTL.x + 2 * omt * t * midX + t * t * cTR.x;
      const fy = omt * omt * cTL.y + 2 * omt * t * midY + t * t * cTR.y;

      const isGold = i % 2 === 1;
      ctx.fillStyle = isGold ? '#d9b15e' : '#181b28';
      ctx.strokeStyle = 'rgba(235, 204, 134, 0.65)';
      ctx.lineWidth = 0.9;

      ctx.beginPath();
      ctx.moveTo(fx - flagW * 0.46, fy);
      ctx.lineTo(fx + flagW * 0.46, fy);
      ctx.lineTo(fx, fy + flagH);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      if (flags[i]) {
        ctx.font = `700 ${Math.round(flagW * 0.48)}px 'JetBrains Mono', monospace`;
        ctx.fillStyle = isGold ? '#15120d' : '#f1d388';
        ctx.fillText(flags[i], fx, fy + flagH * 0.36);
      }
    }
    ctx.restore();
  }

  /**
   * Draw the regulation sisal dartboard projected in true 3D perspective on plane wz = 0,
   * including its 3D cylindrical side wall thickness!
   */
  _drawPerspectiveDartboard(ctx) {
    // 1. 3D Cylindrical side depth of the bristle board (z = -0.11 to z = 0)
    const rimSteps = 72;
    ctx.save();
    ctx.fillStyle = '#0e0d0c';
    ctx.beginPath();
    for (let i = 0; i <= rimSteps; i++) {
      const a = (i / rimSteps) * Math.PI * 2;
      const p = this.project3D(Math.cos(a) * RADII.SURROUND, Math.sin(a) * RADII.SURROUND, -0.11);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
    ctx.fill();

    // Connect outer surround back rim to front rim on the visible left crescent
    const sideGrad = ctx.createLinearGradient(0, this.height * 0.1, 0, this.height * 0.7);
    sideGrad.addColorStop(0, '#2a2622');
    sideGrad.addColorStop(0.5, '#191715');
    sideGrad.addColorStop(1, '#0c0b0a');
    ctx.fillStyle = sideGrad;
    ctx.beginPath();
    for (let i = 0; i <= 36; i++) {
      const a = Math.PI * 0.45 + (i / 36) * Math.PI * 1.1;
      const pF = this.project3D(Math.cos(a) * RADII.SURROUND, Math.sin(a) * RADII.SURROUND, 0);
      if (i === 0) ctx.moveTo(pF.x, pF.y);
      else ctx.lineTo(pF.x, pF.y);
    }
    for (let i = 36; i >= 0; i--) {
      const a = Math.PI * 0.45 + (i / 36) * Math.PI * 1.1;
      const pB = this.project3D(Math.cos(a) * RADII.SURROUND, Math.sin(a) * RADII.SURROUND, -0.11);
      ctx.lineTo(pB.x, pB.y);
    }
    ctx.closePath();
    ctx.fill();

    // 2. Matte black front surround ring
    const center = this.project3D(0, 0, 0);
    const edgePt = this.project3D(RADII.SURROUND, 0, 0);
    const approxR = Math.hypot(edgePt.x - center.x, edgePt.y - center.y);

    const surroundGrad = ctx.createRadialGradient(
      center.x - approxR * 0.15,
      center.y - approxR * 0.25,
      approxR * 0.2,
      center.x,
      center.y,
      approxR * 1.05
    );
    surroundGrad.addColorStop(0, '#24211e');
    surroundGrad.addColorStop(0.78, '#161412');
    surroundGrad.addColorStop(1, '#100f0e');

    this._traceCircle3D(ctx, RADII.SURROUND, 72);
    ctx.fillStyle = surroundGrad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(239, 232, 219, 0.14)';
    ctx.lineWidth = 1.1;
    ctx.stroke();

    // 3. All 20 sectors projected in 3D
    for (let i = 0; i < 20; i++) {
      const a0 = -Math.PI / 2 + (i - 0.5) * SECTOR_ANGLE;
      const a1 = a0 + SECTOR_ANGLE;
      const isEven = i % 2 === 0;
      const singleColor = isEven ? BOARD_COLORS.blackBed : BOARD_COLORS.creamBed;
      const ringColor = isEven ? BOARD_COLORS.redBed : BOARD_COLORS.greenBed;

      this._drawArcBand3D(ctx, RADII.OUTER_BULL, RADII.DOUBLE_OUTER, a0, a1, singleColor);
      this._drawArcBand3D(ctx, RADII.TREBLE_INNER, RADII.TREBLE_OUTER, a0, a1, ringColor);
      this._drawArcBand3D(ctx, RADII.DOUBLE_INNER, RADII.DOUBLE_OUTER, a0, a1, ringColor);
    }

    // 4. Outer & Inner Bull
    this._traceCircle3D(ctx, RADII.OUTER_BULL, 36);
    ctx.fillStyle = BOARD_COLORS.greenBed;
    ctx.fill();

    this._traceCircle3D(ctx, RADII.INNER_BULL, 28);
    ctx.fillStyle = BOARD_COLORS.redBed;
    ctx.fill();

    // 5. Subtle procedural sisal bristle grain & overhead warm tungsten gradient
    ctx.save();
    this._traceCircle3D(ctx, RADII.DOUBLE_OUTER, 64);
    ctx.clip();

    let seed = 133791;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const dotCount = Math.round(approxR * 9);
    for (let i = 0; i < dotCount; i++) {
      const rr = Math.sqrt(rand()) * RADII.DOUBLE_OUTER;
      const th = rand() * Math.PI * 2;
      const p = this.project3D(Math.cos(th) * rr, Math.sin(th) * rr, 0);
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255, 248, 232, 0.036)' : 'rgba(0, 0, 0, 0.078)';
      ctx.fillRect(p.x, p.y, 1.2, 1.2);
    }

    const lightGrad = ctx.createRadialGradient(
      center.x - approxR * 0.08,
      center.y - approxR * 0.42,
      approxR * 0.05,
      center.x,
      center.y + approxR * 0.12,
      approxR * 1.15
    );
    lightGrad.addColorStop(0, 'rgba(255, 240, 204, 0.13)');
    lightGrad.addColorStop(0.55, 'rgba(255, 240, 204, 0.0)');
    lightGrad.addColorStop(1, 'rgba(0, 0, 0, 0.28)');
    ctx.fillStyle = lightGrad;
    ctx.fillRect(0, 0, this.width, this.height);
    ctx.restore();

    // 6. Brushed steel spider wires projected in 3D
    const wireW = Math.max(1.0, approxR * 0.0085);
    const drawSpider = (offsetY, stroke, width) => {
      ctx.save();
      ctx.translate(0, offsetY);
      ctx.strokeStyle = stroke;
      ctx.lineWidth = width;
      for (const rNorm of [
        RADII.INNER_BULL,
        RADII.OUTER_BULL,
        RADII.TREBLE_INNER,
        RADII.TREBLE_OUTER,
        RADII.DOUBLE_INNER,
        RADII.DOUBLE_OUTER,
      ]) {
        this._traceCircle3D(ctx, rNorm, 56);
        ctx.stroke();
      }
      for (let i = 0; i < 20; i++) {
        const a = -Math.PI / 2 + (i - 0.5) * SECTOR_ANGLE;
        const pIn = this.project3D(Math.cos(a) * RADII.OUTER_BULL, Math.sin(a) * RADII.OUTER_BULL, 0);
        const pOut = this.project3D(Math.cos(a) * RADII.DOUBLE_OUTER, Math.sin(a) * RADII.DOUBLE_OUTER, 0);
        ctx.beginPath();
        ctx.moveTo(pIn.x, pIn.y);
        ctx.lineTo(pOut.x, pOut.y);
        ctx.stroke();
      }
      ctx.restore();
    };

    drawSpider(1.0, BOARD_COLORS.wireShadow, wireW * 1.3);
    drawSpider(0, BOARD_COLORS.wireCore, wireW);
    drawSpider(-0.3, BOARD_COLORS.wireHighlight, wireW * 0.45);

    // 7. Number ring & upright numerals in 3D perspective
    this._traceCircle3D(ctx, RADII.NUMBER_RING, 64);
    ctx.strokeStyle = 'rgba(195, 186, 170, 0.16)';
    ctx.lineWidth = 1;
    ctx.stroke();

    const baseFont = Math.max(10, Math.round(approxR * 0.115));
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let i = 0; i < 20; i++) {
      const a = -Math.PI / 2 + i * SECTOR_ANGLE;
      const p = this.project3D(Math.cos(a) * RADII.NUMBER_RING, Math.sin(a) * RADII.NUMBER_RING, 0.01);
      // Slight perspective font scaling based on depth
      const depthFactor = p.scale / (this.focal / 4.4);
      const fs = Math.max(9.5, Math.round(baseFont * Math.max(0.84, Math.min(1.16, depthFactor))));
      ctx.font = `600 ${fs}px 'DM Sans', -apple-system, sans-serif`;

      ctx.fillStyle = '#151311';
      ctx.beginPath();
      ctx.arc(p.x, p.y, fs * 0.62, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
      ctx.fillText(String(SECTORS[i]), p.x, p.y + 1);
      ctx.fillStyle = BOARD_COLORS.numberInk;
      ctx.fillText(String(SECTORS[i]), p.x, p.y);
    }

    ctx.restore();
  }

  _traceCircle3D(ctx, rNorm, segments = 48, z = 0) {
    ctx.beginPath();
    for (let i = 0; i <= segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      const p = this.project3D(Math.cos(a) * rNorm, Math.sin(a) * rNorm, z);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
  }

  _drawArcBand3D(ctx, rIn, rOut, a0, a1, fillStyle) {
    const steps = 8;
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const a = a0 + ((a1 - a0) * i) / steps;
      const p = this.project3D(Math.cos(a) * rOut, Math.sin(a) * rOut, 0);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    for (let i = steps; i >= 0; i--) {
      const a = a0 + ((a1 - a0) * i) / steps;
      const p = this.project3D(Math.cos(a) * rIn, Math.sin(a) * rIn, 0);
      ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
    ctx.fillStyle = fillStyle;
    ctx.fill();
  }

  _traceBedPath3D(ctx, target) {
    if (target.type === 'bull' || target.number === 25) {
      const r = target.innerOnly || target.mult === 2 ? RADII.INNER_BULL : RADII.OUTER_BULL;
      this._traceCircle3D(ctx, r, 32, 0.004);
      return true;
    }

    const idx = SECTORS.indexOf(target.number);
    if (idx === -1) return false;
    const a0 = -Math.PI / 2 + (idx - 0.5) * SECTOR_ANGLE;
    const a1 = a0 + SECTOR_ANGLE;

    let rIn = RADII.OUTER_BULL;
    let rOut = RADII.DOUBLE_OUTER;
    if (target.type === 'bed') {
      if (target.mult === 3) {
        rIn = RADII.TREBLE_INNER;
        rOut = RADII.TREBLE_OUTER;
      } else if (target.mult === 2) {
        rIn = RADII.DOUBLE_INNER;
        rOut = RADII.DOUBLE_OUTER;
      } else if (target.ring === 'inner-single') {
        rIn = RADII.OUTER_BULL;
        rOut = RADII.TREBLE_INNER;
      } else if (target.ring === 'outer-single') {
        rIn = RADII.TREBLE_OUTER;
        rOut = RADII.DOUBLE_INNER;
      } else {
        rIn = RADII.OUTER_BULL;
        rOut = RADII.DOUBLE_INNER;
      }
    }

    const steps = 10;
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const a = a0 + ((a1 - a0) * i) / steps;
      const p = this.project3D(Math.cos(a) * rOut, Math.sin(a) * rOut, 0.004);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    for (let i = steps; i >= 0; i--) {
      const a = a0 + ((a1 - a0) * i) / steps;
      const p = this.project3D(Math.cos(a) * rIn, Math.sin(a) * rIn, 0.004);
      ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
    return true;
  }

  // ---- Main 60fps Frame Render ----
  render(now) {
    const ctx = this.ctx;
    const lvl = this.beerLevel;
    const sec = now * 0.001;

    // Update drunken camera roll/drift & hiccup decay
    this.hiccupOffset *= 0.88;
    if (this.hiccupOffset < 0.005) this.hiccupOffset = 0;

    this.camRoll = Math.sin(sec * 0.85) * lvl.cameraRoll + Math.cos(sec * 0.47) * (lvl.cameraRoll * 0.45);
    this.camDriftX = Math.sin(sec * 0.72) * lvl.cameraDrift;
    this.camDriftY = Math.cos(sec * 0.94) * (lvl.cameraDrift * 0.65);

    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    ctx.fillStyle = '#090706';
    ctx.fillRect(0, 0, this.width, this.height);

    // Apply subtle drunken camera sway around canvas center (with slight zoom so corners never reveal black gaps!)
    const zoom = 1 + Math.abs(lvl.cameraRoll) * 0.9 + lvl.cameraDrift * 0.0025;
    ctx.save();
    ctx.translate(this.width * 0.5 + this.camDriftX, this.height * 0.5 + this.camDriftY - this.hiccupOffset * 7);
    ctx.rotate(this.camRoll);
    ctx.scale(zoom, zoom);
    ctx.translate(-this.width * 0.5, -this.height * 0.5);

    // 1. Pub backdrop
    ctx.drawImage(this.sceneCache, 0, 0, this.width, this.height);

    // 2. Animated seasonal window & twinkling lights
    if (this.theme.decor === 'christmas') {
      this._drawWindowSnow(ctx, sec);
      this._drawFairyLights(ctx, sec, ['#ffd480', '#e35548', '#ffe4a8', '#48b878']);
    } else if (this.theme.decor === 'newyear') {
      this._drawWindowFireworks(ctx, sec);
      this._drawFairyLights(ctx, sec, ['#ffe7a8', '#f2c567', '#fff8e1', '#d9a441']);
      this._drawNewYearConfetti(ctx, sec);
    }

    // 3. Angled 3D Dartboard (plus subtle drunken double-vision ghost at Beer 3-5!)
    ctx.drawImage(this.boardOnlyCache, 0, 0, this.width, this.height);

    if (lvl.doubleVision > 0) {
      const dvShiftX = Math.sin(sec * 1.45) * (6 + lvl.doubleVision * 16);
      const dvShiftY = Math.cos(sec * 1.15) * (2.5 + lvl.doubleVision * 7);
      ctx.save();
      ctx.globalAlpha = lvl.doubleVision * 0.48;
      ctx.drawImage(this.boardOnlyCache, dvShiftX, dvShiftY, this.width, this.height);
      ctx.globalAlpha = lvl.doubleVision * 0.25;
      ctx.drawImage(this.boardOnlyCache, -dvShiftX * 0.6, -dvShiftY * 0.6, this.width, this.height);
      ctx.restore();
    }

    // 4. Pinholes
    for (const p of this.pinholes) {
      const pt = this.project3D(p.nx, p.ny, 0.002);
      ctx.fillStyle = `rgba(0, 0, 0, ${p.alpha})`;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 1.3, 0, Math.PI * 2);
      ctx.fill();
    }

    // 5. Target bed highlights
    if (this.highlights.length > 0 && !this.monkey.drinking) {
      const pulse = 0.5 + 0.5 * Math.sin(now * 0.0044);
      ctx.save();
      for (const target of this.highlights) {
        if (!this._traceBedPath3D(ctx, target)) continue;
        ctx.fillStyle = `rgba(214, 172, 99, ${0.20 + pulse * 0.14})`;
        ctx.fill();
        ctx.strokeStyle = `rgba(248, 214, 148, ${0.68 + pulse * 0.28})`;
        ctx.lineWidth = 1.9;
        ctx.stroke();
      }
      ctx.restore();
    }

    if (this.showBullRings) {
      ctx.save();
      ctx.setLineDash([3, 4]);
      ctx.strokeStyle = 'rgba(214, 172, 99, 0.32)';
      ctx.lineWidth = 1;
      for (const mm of [30, 60]) {
        this._traceCircle3D(ctx, mm / BOARD_RADIUS_MM, 40, 0.004);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 6. Hit flash
    if (this.hitFlash) {
      const t = (now - this.hitFlash.startTime) / this.hitFlash.duration;
      if (t >= 1) {
        this.hitFlash = null;
      } else {
        const alpha = (1 - t) * (1 - t) * 0.58;
        const h = this.hitFlash.hit;
        const target =
          h.number === 25
            ? { type: 'bull', innerOnly: h.mult === 2 }
            : { type: 'bed', number: h.number, mult: h.mult, ring: h.ring };
        ctx.save();
        if (this._traceBedPath3D(ctx, target)) {
          ctx.fillStyle = `rgba(255, 240, 200, ${alpha})`;
          ctx.fill();
        }
        ctx.restore();
      }
    }

    // 7. Embedded 3D darts protruding toward oche along +Z
    const sortedDarts = [...this.embeddedDarts].sort((a, b) => a.ny - b.ny);
    for (const dart of sortedDarts) {
      this._drawEmbeddedDart3D(ctx, dart, now);
    }

    // 8. Aim reticle & brass focus timing ring (on the angled board plane)
    if (this.aimState.visible && !this.flyingDart && !this.monkey.drinking) {
      this._drawReticle(ctx);
    }

    // 9. Flying 3D dart (from monkey's hand to angled board)
    if (this.flyingDart) {
      const f = this.flyingDart;
      const rawT = Math.min(1, (now - f.startTime) / f.duration);
      if (rawT >= 1) {
        this.embeddedDarts.push({
          nx: f.targetNx,
          ny: f.targetNy,
          tiltX: f.tiltX,
          tiltY: f.tiltY,
          landTime: now,
        });
        const cb = f.onLand;
        this.flyingDart = null;
        if (cb) cb();
      } else {
        this._drawFlyingDart3D(ctx, f, rawT);
      }
    }

    // 10. Foreground wooden bar rail + accumulating beer pints (right) + Monkey holding dart (left)
    this._drawBarRailAndPints(ctx, now);
    this._drawMonkeyCharacter(ctx, now);

    // 11. Subtle warm drunken bloom vignette at Beer 4-5
    if (lvl.doubleVision > 0.15) {
      const haze = ctx.createRadialGradient(
        this.width * 0.52,
        this.height * 0.42,
        this.width * 0.28,
        this.width * 0.5,
        this.height * 0.5,
        Math.max(this.width, this.height) * 0.72
      );
      haze.addColorStop(0, 'rgba(214, 152, 68, 0)');
      haze.addColorStop(1, `rgba(180, 96, 26, ${lvl.doubleVision * 0.24})`);
      ctx.fillStyle = haze;
      ctx.fillRect(0, 0, this.width, this.height);
    }

    ctx.restore();
    ctx.restore();
  }

  _drawWindowSnow(ctx, sec) {
    const tl = this.project3D(-2.86, -1.32, -0.14);
    const tr = this.project3D(-1.82, -1.32, -0.14);
    const br = this.project3D(-1.82, 0.11, -0.14);
    const bl = this.project3D(-2.86, 0.11, -0.14);

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(tl.x, tl.y);
    ctx.lineTo(tr.x, tr.y);
    ctx.lineTo(br.x, br.y);
    ctx.lineTo(bl.x, bl.y);
    ctx.closePath();
    ctx.clip();

    ctx.fillStyle = 'rgba(235, 244, 255, 0.65)';
    for (const s of this.snowflakes) {
      const u = (s.x + Math.sin(sec * 0.8 + s.y * 8) * 0.06 + 1) % 1;
      const v = (s.y + sec * s.speed) % 1;
      const x = tl.x + (tr.x - tl.x) * u;
      const y = tl.y + (bl.y - tl.y) * v;
      ctx.beginPath();
      ctx.arc(x, y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawWindowFireworks(ctx, sec) {
    const tl = this.project3D(-2.86, -1.32, -0.14);
    const tr = this.project3D(-1.82, -1.32, -0.14);
    const br = this.project3D(-1.82, 0.11, -0.14);
    const bl = this.project3D(-2.86, 0.11, -0.14);

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(tl.x, tl.y);
    ctx.lineTo(tr.x, tr.y);
    ctx.lineTo(br.x, br.y);
    ctx.lineTo(bl.x, bl.y);
    ctx.closePath();
    ctx.clip();

    const bursts = [
      { u: 0.42, v: 0.28, offset: 0.0, col: '#ffe29a' },
      { u: 0.72, v: 0.56, offset: 0.48, col: '#f5b867' },
    ];
    for (const b of bursts) {
      const cycle = (sec * 0.45 + b.offset) % 1;
      const cx = tl.x + (tr.x - tl.x) * b.u;
      const cy = tl.y + (bl.y - tl.y) * b.v;
      const alpha = cycle < 0.7 ? Math.sin((cycle / 0.7) * Math.PI) : 0;
      const rad = 3 + cycle * 14;
      if (alpha <= 0.02) continue;

      ctx.strokeStyle = b.col;
      ctx.globalAlpha = alpha * 0.78;
      ctx.lineWidth = 1.1;
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * rad * 0.35, cy + Math.sin(a) * rad * 0.35);
        ctx.lineTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  _drawNewYearConfetti(ctx, sec) {
    ctx.save();
    for (const c of this.confetti) {
      const x = ((c.x + Math.sin(sec * 0.7 + c.phase) * 0.03 + 1) % 1) * this.width;
      const y = ((c.y + sec * c.speed) % 1) * this.height * 0.86;
      const glint = 0.28 + 0.38 * Math.abs(Math.sin(sec * 2.2 + c.phase));
      ctx.fillStyle = `rgba(245, 214, 134, ${glint})`;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(sec * 1.4 + c.phase);
      ctx.fillRect(-c.size * 0.6, -c.size * 0.3, c.size * 1.2, c.size * 0.6);
      ctx.restore();
    }
    ctx.restore();
  }

  _drawFairyLights(ctx, sec, palette = ['#ffd480', '#e35548', '#ffe4a8', '#48b878']) {
    // Cozy warm string lights draped across the top of the pub wall
    const leftPt = { x: -4, y: this.height * 0.045 };
    const midPt = { x: this.width * 0.48, y: this.height * 0.095 };
    const rightPt = { x: this.width + 4, y: this.height * 0.035 };

    ctx.save();
    // Dark cord
    ctx.strokeStyle = 'rgba(20, 16, 14, 0.72)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(leftPt.x, leftPt.y);
    ctx.quadraticCurveTo(midPt.x, midPt.y, rightPt.x, rightPt.y);
    ctx.stroke();

    const bulbCount = 13;
    for (let i = 1; i < bulbCount; i++) {
      const t = i / bulbCount;
      const omt = 1 - t;
      const bx = omt * omt * leftPt.x + 2 * omt * t * midPt.x + t * t * rightPt.x;
      const by = omt * omt * leftPt.y + 2 * omt * t * midPt.y + t * t * rightPt.y;
      const color = palette[i % palette.length];
      const twinkle = 0.62 + 0.38 * Math.sin(sec * 2.6 + i * 1.35);

      const halo = ctx.createRadialGradient(bx, by + 3, 0.5, bx, by + 3, 13);
      halo.addColorStop(0, color);
      halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.globalAlpha = twinkle * 0.46;
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(bx, by + 3, 13, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = 0.75 + twinkle * 0.25;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.ellipse(bx, by + 3.2, 2.2, 3.1, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawEmbeddedDart3D(ctx, dart, now) {
    const age = Math.max(0, (now - dart.landTime) / 1000);
    const wobble = age < 0.45 ? Math.exp(-10 * age) * Math.sin(46 * age) * 0.032 : 0;

    // Tip stuck at z = 0, tail extends outward toward camera (+z) with slight upward/angled pitch
    const tip = this.project3D(dart.nx, dart.ny, 0);
    const barrelEnd = this.project3D(dart.nx + dart.tiltX + wobble, dart.ny + dart.tiltY - 0.025, 0.24);
    const tail = this.project3D(dart.nx + dart.tiltX * 1.9 + wobble * 1.8, dart.ny + dart.tiltY * 1.9 - 0.06, 0.52);

    // Cast shadow onto board plane (z = 0) down-left from overhead lamp
    const shadowEnd = this.project3D(dart.nx - 0.11, dart.ny + 0.16, 0.002);
    ctx.save();
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.46)';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(tip.x, tip.y);
    ctx.lineTo(shadowEnd.x, shadowEnd.y);
    ctx.stroke();

    // Pinhole at entry
    ctx.fillStyle = 'rgba(0, 0, 0, 0.85)';
    ctx.beginPath();
    ctx.arc(tip.x, tip.y, 2.0, 0, Math.PI * 2);
    ctx.fill();

    // Draw dart body along screen vector tip -> tail
    const angle = Math.atan2(tail.y - tip.y, tail.x - tip.x);
    const len = Math.max(18, Math.hypot(tail.x - tip.x, tail.y - tip.y));
    const s = Math.max(0.55, Math.min(1.15, len / 42));

    ctx.translate(tip.x, tip.y);
    ctx.rotate(angle);

    // Steel needle
    ctx.strokeStyle = '#cfcac2';
    ctx.lineWidth = 1.6 * s;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(len * 0.18, 0);
    ctx.stroke();

    // Brass/tungsten barrel
    const bStart = len * 0.16;
    const bEnd = len * 0.56;
    const barrelGrad = ctx.createLinearGradient(0, -3.2 * s, 0, 3.2 * s);
    barrelGrad.addColorStop(0, '#f2e2be');
    barrelGrad.addColorStop(0.5, '#ba9351');
    barrelGrad.addColorStop(1, '#5d4622');
    ctx.fillStyle = barrelGrad;
    ctx.beginPath();
    ctx.roundRect(bStart, -2.8 * s, bEnd - bStart, 5.6 * s, 2.2 * s);
    ctx.fill();

    // Grip rings
    ctx.strokeStyle = 'rgba(18, 14, 10, 0.72)';
    ctx.lineWidth = 1.0 * s;
    for (const frac of [0.28, 0.36, 0.44]) {
      ctx.beginPath();
      ctx.moveTo(len * frac, -2.7 * s);
      ctx.lineTo(len * frac, 2.7 * s);
      ctx.stroke();
    }

    // Shaft
    ctx.strokeStyle = '#2b2622';
    ctx.lineWidth = 2.2 * s;
    ctx.beginPath();
    ctx.moveTo(bEnd, 0);
    ctx.lineTo(len * 0.84, 0);
    ctx.stroke();

    // Flights (theme colored!)
    const fStart = len * 0.74;
    const fEnd = len * 1.12;
    ctx.fillStyle = this.theme.flightPrimary;
    ctx.beginPath();
    ctx.moveTo(fStart, -0.8 * s);
    ctx.lineTo(fStart + (fEnd - fStart) * 0.35, -8.8 * s);
    ctx.lineTo(fEnd, -6.8 * s);
    ctx.lineTo(fEnd - 1.5 * s, -0.8 * s);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = this.theme.flightSecondary;
    ctx.beginPath();
    ctx.moveTo(fStart, 0.8 * s);
    ctx.lineTo(fStart + (fEnd - fStart) * 0.35, 8.8 * s);
    ctx.lineTo(fEnd, 6.8 * s);
    ctx.lineTo(fEnd - 1.5 * s, 0.8 * s);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(246, 238, 224, 0.65)';
    ctx.lineWidth = 0.9 * s;
    ctx.beginPath();
    ctx.moveTo(fStart, 0);
    ctx.lineTo(fEnd, 0);
    ctx.stroke();

    ctx.restore();
  }

  _drawFlyingDart3D(ctx, f, t) {
    const ease = 1 - Math.pow(1 - t, 1.55);
    const arcLift = Math.sin(t * Math.PI) * 0.44;

    const tipX = f.startPos.x + (f.targetNx - f.startPos.x) * ease;
    const tipY = f.startPos.y + (f.targetNy - f.startPos.y) * ease - arcLift;
    const tipZ = f.startPos.z * (1 - ease);

    // Tangent tail position behind tip along flight vector
    const prevT = Math.max(0, t - 0.14);
    const prevEase = 1 - Math.pow(1 - prevT, 1.55);
    const prevLift = Math.sin(prevT * Math.PI) * 0.44;
    const tailX = f.startPos.x + (f.targetNx - f.startPos.x) * prevEase;
    const tailY = f.startPos.y + (f.targetNy - f.startPos.y) * prevEase - prevLift;
    const tailZ = f.startPos.z * (1 - prevEase) + 0.25;

    const pTip = this.project3D(tipX, tipY, tipZ);
    const pTail = this.project3D(tailX, tailY, tailZ);

    // Approaching shadow on board
    const targetPt = this.project3D(f.targetNx, f.targetNy, 0);
    const shadowAlpha = 0.08 + ease * 0.34;
    ctx.save();
    ctx.fillStyle = `rgba(0, 0, 0, ${shadowAlpha})`;
    ctx.beginPath();
    ctx.ellipse(
      targetPt.x + (1 - ease) * 14,
      targetPt.y + (1 - ease) * 24,
      (9 - ease * 5),
      (4.2 - ease * 2),
      0,
      0,
      Math.PI * 2
    );
    ctx.fill();

    const angle = Math.atan2(pTail.y - pTip.y, pTail.x - pTip.x);
    const s = Math.max(0.75, Math.min(2.1, pTip.scale / 170));
    const bodyLen = 46 * s;

    ctx.translate(pTip.x, pTip.y);
    ctx.rotate(angle);

    // Needle
    ctx.strokeStyle = '#dedad2';
    ctx.lineWidth = 1.8 * s;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(bodyLen * 0.22, 0);
    ctx.stroke();

    // Barrel
    ctx.fillStyle = '#cca25a';
    ctx.beginPath();
    ctx.roundRect(bodyLen * 0.2, -3.0 * s, bodyLen * 0.36, 6.0 * s, 2 * s);
    ctx.fill();

    // Shaft
    ctx.strokeStyle = '#292420';
    ctx.lineWidth = 2.4 * s;
    ctx.beginPath();
    ctx.moveTo(bodyLen * 0.56, 0);
    ctx.lineTo(bodyLen * 0.85, 0);
    ctx.stroke();

    // Flights
    ctx.fillStyle = this.theme.flightPrimary;
    ctx.beginPath();
    ctx.moveTo(bodyLen * 0.72, 0);
    ctx.lineTo(bodyLen * 0.86, -10.5 * s);
    ctx.lineTo(bodyLen * 1.15, -8.5 * s);
    ctx.lineTo(bodyLen * 1.12, 0);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = this.theme.flightSecondary;
    ctx.beginPath();
    ctx.moveTo(bodyLen * 0.72, 0);
    ctx.lineTo(bodyLen * 0.86, 10.5 * s);
    ctx.lineTo(bodyLen * 1.15, 8.5 * s);
    ctx.lineTo(bodyLen * 1.12, 0);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  _drawBarRailAndPints(ctx, now) {
    const w = this.width;
    const h = this.height;
    const th = this.theme;
    const railY = h * 0.90;

    ctx.save();
    // Wooden bar rail perspective edge along bottom
    const barGrad = ctx.createLinearGradient(0, railY - 6, 0, h);
    barGrad.addColorStop(0, th.barTop);
    barGrad.addColorStop(0.28, '#2d1c12');
    barGrad.addColorStop(1, th.barFront);

    ctx.fillStyle = barGrad;
    ctx.beginPath();
    ctx.moveTo(-20, railY + 4);
    ctx.lineTo(w + 20, railY - 6);
    ctx.lineTo(w + 20, h + 20);
    ctx.lineTo(-20, h + 20);
    ctx.closePath();
    ctx.fill();

    // Polished warm wood edge highlight
    ctx.strokeStyle = 'rgba(232, 198, 146, 0.18)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-20, railY + 4);
    ctx.lineTo(w + 20, railY - 6);
    ctx.stroke();

    // Accumulating beer pints on the right side of the bar rail (1 to 5!)
    // Previous pints are empty with foam rings; current active pint is frothy & full (unless monkey is lifting it to drink!)
    const totalShown = this.monkey.drinking ? this.monkey.drinkTargetBeers : this.beerCount;
    const baseRightX = w * 0.91;
    const spacing = Math.min(26, w * 0.068);

    for (let i = 0; i < totalShown; i++) {
      const isNewest = i === totalShown - 1;
      // While monkey is lifting the newest pint to drink, hide it from the bar rail!
      if (isNewest && this.monkey.drinking) {
        const dt = (now - this.monkey.drinkStart) / this.monkey.drinkDuration;
        if (dt > 0.12 && dt < 0.86) continue;
      }

      const px = baseRightX - (totalShown - 1 - i) * spacing;
      const py = railY + 2 - (px / w) * 8;
      const fillRatio = isNewest ? 0.82 : 0.06; // Previous beers finished, current beer frothy!
      this._drawPintGlass(ctx, px, py, 0.84, fillRatio);
    }

    ctx.restore();
  }

  _drawPintGlass(ctx, x, baseY, scale = 1, fillRatio = 0.85) {
    const th = this.theme;
    const gh = 36 * scale;
    const topW = 20 * scale;
    const botW = 13.5 * scale;

    ctx.save();
    ctx.translate(x, baseY);

    // Coaster under pint
    ctx.fillStyle = th.coasterColor || '#2c241d';
    ctx.beginPath();
    ctx.ellipse(0, 1.5 * scale, botW * 0.82, 3.2 * scale, 0, 0, Math.PI * 2);
    ctx.fill();

    // Glass shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.beginPath();
    ctx.ellipse(-2 * scale, 1 * scale, botW * 0.65, 2.5 * scale, 0, 0, Math.PI * 2);
    ctx.fill();

    // Beer liquid fill
    if (fillRatio > 0.02) {
      const liqH = gh * 0.84 * fillRatio;
      const topFrac = liqH / gh;
      const liqTopW = botW + (topW - botW) * topFrac;
      const liqGrad = ctx.createLinearGradient(-liqTopW * 0.5, 0, liqTopW * 0.5, 0);
      liqGrad.addColorStop(0, th.beerDeep);
      liqGrad.addColorStop(0.45, th.beerColor);
      liqGrad.addColorStop(1, th.beerDeep);

      ctx.fillStyle = liqGrad;
      ctx.beginPath();
      ctx.moveTo(-botW * 0.45, -2 * scale);
      ctx.lineTo(botW * 0.45, -2 * scale);
      ctx.lineTo(liqTopW * 0.46, -2 * scale - liqH);
      ctx.lineTo(-liqTopW * 0.46, -2 * scale - liqH);
      ctx.closePath();
      ctx.fill();

      // Frothy foam head
      const foamY = -2 * scale - liqH;
      ctx.fillStyle = th.beerFoam;
      ctx.beginPath();
      ctx.ellipse(0, foamY, liqTopW * 0.47, 3.6 * scale, 0, 0, Math.PI * 2);
      ctx.fill();
      if (fillRatio > 0.3) {
        ctx.fillRect(-liqTopW * 0.46, foamY - 3.2 * scale, liqTopW * 0.92, 3.5 * scale);
        ctx.beginPath();
        ctx.ellipse(0, foamY - 3.2 * scale, liqTopW * 0.46, 3.0 * scale, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // Subtle foam lacing inside empty finished glass
      ctx.strokeStyle = 'rgba(245, 236, 216, 0.24)';
      ctx.lineWidth = 1.1 * scale;
      ctx.beginPath();
      ctx.ellipse(0, -gh * 0.48, topW * 0.36, 2.2 * scale, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Outer glass silhouette & specular sheen
    ctx.strokeStyle = 'rgba(240, 236, 228, 0.42)';
    ctx.lineWidth = 1.2 * scale;
    ctx.beginPath();
    ctx.moveTo(-topW * 0.5, -gh);
    ctx.lineTo(-botW * 0.5, 0);
    ctx.lineTo(botW * 0.5, 0);
    ctx.lineTo(topW * 0.5, -gh);
    ctx.stroke();

    // Rim ellipse
    ctx.beginPath();
    ctx.ellipse(0, -gh, topW * 0.5, 2.6 * scale, 0, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(248, 244, 236, 0.5)';
    ctx.stroke();

    // Vertical glass highlight
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.26)';
    ctx.lineWidth = 1.4 * scale;
    ctx.beginPath();
    ctx.moveTo(topW * 0.28, -gh * 0.88);
    ctx.lineTo(botW * 0.26, -gh * 0.14);
    ctx.stroke();

    ctx.restore();
  }

  /**
   * Draw the foreground-left pub Monkey (over-the-right-shoulder 3/4 view):
   * - Holds a dart in its right throwing paw (draws back on hold, flicks forward on release!)
   * - Drinks a frothy pint between rounds!
   * - Wears a festive sweater & crooked Santa hat in Christmas mode (pub vest in Standard Pub!)
   * - Shows progressive drunkenness (blush, droopy eyes, swaying posture, crooked hat, dizzy bubbles)
   */
  _drawMonkeyCharacter(ctx, now) {
    const w = this.width;
    const h = this.height;
    const th = this.theme;
    const lvl = this.beerLevel;
    const sec = now * 0.001;

    // Blink schedule
    if (now > this.monkey.nextBlink) {
      this.monkey.blinkUntil = now + 135;
      this.monkey.nextBlink = now + 2400 + Math.random() * 2800;
    }
    const isBlinking = now < this.monkey.blinkUntil;

    // Drink animation progress (0..1)
    let drinkT = 0;
    if (this.monkey.drinking) {
      drinkT = (now - this.monkey.drinkStart) / this.monkey.drinkDuration;
      if (drinkT >= 1) {
        this.monkey.drinking = false;
        this.setBeerCount(this.monkey.drinkTargetBeers);
        const cb = this.monkey.drinkOnDone;
        this.monkey.drinkOnDone = null;
        if (cb) cb();
        drinkT = 0;
      }
    }

    // Throw follow-through progress
    const throwAge = now - this.monkey.throwAnimStart;
    const throwT = throwAge < this.monkey.throwAnimDuration ? throwAge / this.monkey.throwAnimDuration : 1;

    // Scale monkey neatly to viewport
    const s = Math.min(w / 370, h / 430) * 0.96;
    const drunkSwayX = Math.sin(sec * 1.4) * (2 + lvl.beers * 2.2);
    const drunkSwayRot = Math.sin(sec * 1.25) * (0.015 + lvl.beers * 0.016);
    const breathY = Math.sin(sec * 2.1) * 1.6;

    // Anchor monkey cleanly in bottom-left foreground so dartboard stays 100% unobstructed
    const mx = w * 0.19 + drunkSwayX;
    const my = h * 0.92 + breathY - this.hiccupOffset * 5;

    ctx.save();
    ctx.translate(mx, my);
    ctx.scale(s, s);
    ctx.rotate(drunkSwayRot);

    // ---- 1. Curly Monkey Tail peeking behind left shoulder ----
    ctx.save();
    ctx.strokeStyle = '#533522';
    ctx.lineWidth = 7.5;
    ctx.lineCap = 'round';
    const tailWag = Math.sin(sec * 2.0) * 6;
    ctx.beginPath();
    ctx.moveTo(-40, 12);
    ctx.bezierCurveTo(-72, -4 + tailWag, -76, -42 + tailWag, -56, -48 + tailWag * 0.6);
    ctx.stroke();
    ctx.restore();

    // ---- 2. Torso & Pub Vest / Festive Knit Sweater ----
    ctx.save();
    const torsoGrad = ctx.createLinearGradient(-40, -56, 38, 28);
    torsoGrad.addColorStop(0, th.monkeyVest);
    torsoGrad.addColorStop(1, '#18100d');
    ctx.fillStyle = torsoGrad;
    ctx.beginPath();
    ctx.moveTo(-48, 36);
    ctx.quadraticCurveTo(-46, -48, -14, -60);
    ctx.lineTo(18, -56);
    ctx.quadraticCurveTo(44, -40, 42, 36);
    ctx.closePath();
    ctx.fill();

    // Subtle knit collar / trim
    ctx.strokeStyle = th.monkeyVestTrim;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(-16, -56);
    ctx.quadraticCurveTo(4, -44, 20, -54);
    ctx.stroke();

    // Christmas sweater Fair Isle subtle diamond motif
    if (th.monkeyAttire === 'christmas') {
      ctx.fillStyle = 'rgba(229, 212, 179, 0.34)';
      for (let i = -2; i <= 2; i++) {
        const dx = i * 14 + 2;
        const dy = -26;
        ctx.beginPath();
        ctx.moveTo(dx, dy - 4);
        ctx.lineTo(dx + 4, dy);
        ctx.lineTo(dx, dy + 4);
        ctx.lineTo(dx - 4, dy);
        ctx.closePath();
        ctx.fill();
      }
    } else if (th.monkeyAttire === 'newyear') {
      // Crisp tuxedo shirt V and champagne-gold bow tie
      ctx.fillStyle = '#efe8db';
      ctx.beginPath();
      ctx.moveTo(-6, -55);
      ctx.lineTo(18, -53);
      ctx.lineTo(10, -28);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#e2bc68';
      ctx.beginPath();
      ctx.moveTo(10, -47);
      ctx.lineTo(1, -52);
      ctx.lineTo(1, -42);
      ctx.closePath();
      ctx.moveTo(10, -47);
      ctx.lineTo(19, -51);
      ctx.lineTo(19, -42);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.arc(10, -47, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // ---- 3. Head (3/4 profile looking right-upward toward the dartboard) ----
    // Head tilts back slightly while gulping beer!
    const drinkHeadTilt =
      drinkT > 0.22 && drinkT < 0.78
        ? -0.34 * Math.sin(((drinkT - 0.22) / 0.56) * Math.PI)
        : 0;

    ctx.save();
    ctx.translate(2, -88);
    ctx.rotate(drinkHeadTilt + Math.sin(sec * 1.7) * lvl.hatTilt * 0.08);

    // Far-side ear (right-back)
    ctx.fillStyle = '#5e3c25';
    ctx.beginPath();
    ctx.arc(28, -4, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#d3a57d';
    ctx.beginPath();
    ctx.arc(29, -3, 6.5, 0, Math.PI * 2);
    ctx.fill();

    // Main furry cranium
    const furGrad = ctx.createRadialGradient(8, -14, 6, 0, 0, 38);
    furGrad.addColorStop(0, '#855838');
    furGrad.addColorStop(0.58, '#5f3b23');
    furGrad.addColorStop(1, '#3d2415');
    ctx.fillStyle = furGrad;
    ctx.beginPath();
    ctx.arc(0, 0, 31, 0, Math.PI * 2);
    ctx.fill();

    // Warm tan face mask & snout facing right toward dartboard
    ctx.fillStyle = '#d9ad84';
    ctx.beginPath();
    ctx.ellipse(16, 4, 19, 17, 0.12, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(26, 8, 12, 10, 0.18, 0, Math.PI * 2);
    ctx.fill();

    // Rosy drunk blush on cheek (intensifies with each beer!)
    if (lvl.blush > 0.04) {
      ctx.fillStyle = `rgba(218, 72, 66, ${lvl.blush * 0.52})`;
      ctx.beginPath();
      ctx.ellipse(14, 10, 8, 5, 0.1, 0, Math.PI * 2);
      ctx.fill();
      if (lvl.beers >= 4) {
        // Red nose tip when hammered/plastered
        ctx.fillStyle = `rgba(214, 64, 58, ${lvl.blush * 0.58})`;
        ctx.beginPath();
        ctx.arc(33, 4, 3.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Nostril & cheerful/goofy mouth
    ctx.fillStyle = '#4a2b18';
    ctx.beginPath();
    ctx.arc(31, 5, 1.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#4a2b18';
    ctx.lineWidth = 1.9;
    ctx.lineCap = 'round';
    if (drinkT > 0.28 && drinkT < 0.72) {
      // Open gulping mouth
      ctx.fillStyle = '#3b1d14';
      ctx.beginPath();
      ctx.ellipse(29, 13, 4.5, 3.5, 0.1, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Subtle focused smile (looser grin when drunk!)
      ctx.beginPath();
      ctx.moveTo(21, 13);
      ctx.quadraticCurveTo(28, 16 + lvl.beers * 0.7, 34, 11.5);
      ctx.stroke();
    }

    // Expressive Eye (facing toward board, with progressive droopy eyelid!)
    const eyeX = 18;
    const eyeY = -4;
    if (isBlinking || (drinkT > 0.3 && drinkT < 0.7)) {
      ctx.strokeStyle = '#361e10';
      ctx.lineWidth = 2.1;
      ctx.beginPath();
      ctx.moveTo(eyeX - 5, eyeY + 1);
      ctx.quadraticCurveTo(eyeX, eyeY - 2, eyeX + 5, eyeY + 1);
      ctx.stroke();
    } else {
      // Sclera
      ctx.fillStyle = '#f5efe4';
      ctx.beginPath();
      ctx.ellipse(eyeX, eyeY, 5.2, 5.6, 0, 0, Math.PI * 2);
      ctx.fill();

      // Pupil looking toward aim target (wanders slightly when plastered!)
      const lookX = Math.max(-1.5, Math.min(2.2, (this.aimState.nx + 0.3) * 1.4)) + (lvl.beers >= 5 ? Math.sin(sec * 3) * 0.9 : 0);
      const lookY = Math.max(-1.8, Math.min(1.6, this.aimState.ny * 1.3));
      ctx.fillStyle = '#1b120c';
      ctx.beginPath();
      ctx.arc(eyeX + 1.2 + lookX, eyeY + lookY, 2.7, 0, Math.PI * 2);
      ctx.fill();

      // Tiny eye sparkle
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(eyeX + 2.1 + lookX, eyeY - 1.1 + lookY, 0.9, 0, Math.PI * 2);
      ctx.fill();

      // Droopy heavy eyelid scales with beers!
      const droopPx = lvl.eyelidDroop * 6.4;
      if (droopPx > 0.5) {
        ctx.fillStyle = '#c89a72';
        ctx.beginPath();
        ctx.ellipse(eyeX, eyeY - 5.5 + droopPx * 0.55, 5.8, Math.max(2, droopPx * 0.65), 0.14, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#4e2f1b';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(eyeX - 5.2, eyeY - 4.5 + droopPx);
        ctx.lineTo(eyeX + 5.2, eyeY - 3.6 + droopPx);
        ctx.stroke();
      }
    }

    // Near-side ear (camera-facing left side of head)
    ctx.fillStyle = '#6c4429';
    ctx.beginPath();
    ctx.arc(-26, -2, 12.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#d6a880';
    ctx.beginPath();
    ctx.arc(-25, -1, 7.6, 0, Math.PI * 2);
    ctx.fill();

    // ---- Seasonal Headgear (tilts & flops more with every beer!) ----
    if (th.monkeyAttire === 'christmas') {
      ctx.save();
      ctx.translate(-2, -23);
      ctx.rotate(-0.18 - lvl.hatTilt * 0.55 + Math.sin(sec * 2.2) * lvl.hatTilt * 0.12);

      // Velvet red hat cone flopping gently to the left
      const hatGrad = ctx.createLinearGradient(-22, -26, 20, 4);
      hatGrad.addColorStop(0, '#c72c28');
      hatGrad.addColorStop(1, '#7c1816');
      ctx.fillStyle = hatGrad;
      ctx.beginPath();
      ctx.moveTo(-24, 4);
      ctx.quadraticCurveTo(-18, -32, 6, -28);
      ctx.quadraticCurveTo(22, -24, 24, 3);
      ctx.closePath();
      ctx.fill();

      // Floppy tip drooping down-left
      const pomX = -32 - lvl.hatTilt * 6;
      const pomY = -12 + Math.sin(sec * 3.1) * (1.8 + lvl.beers * 0.7);
      ctx.fillStyle = '#9e1f1c';
      ctx.beginPath();
      ctx.moveTo(-14, -22);
      ctx.quadraticCurveTo(-30, -26, pomX, pomY);
      ctx.quadraticCurveTo(-24, -12, -16, -6);
      ctx.closePath();
      ctx.fill();

      // Fluffy white brim trim
      ctx.fillStyle = '#f2ece1';
      ctx.beginPath();
      ctx.roundRect(-26, -3, 52, 11, 6);
      ctx.fill();

      // Fluffy pom-pom
      ctx.fillStyle = '#f6f1e8';
      ctx.beginPath();
      ctx.arc(pomX, pomY, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (th.monkeyAttire === 'newyear') {
      // Midnight & champagne-gold New Year's party cone hat
      ctx.save();
      ctx.translate(-3, -24);
      ctx.rotate(-0.16 - lvl.hatTilt * 0.52 + Math.sin(sec * 2.1) * lvl.hatTilt * 0.1);

      const coneGrad = ctx.createLinearGradient(-16, -38, 16, 4);
      coneGrad.addColorStop(0, '#f3d384');
      coneGrad.addColorStop(0.55, '#c99b44');
      coneGrad.addColorStop(1, '#7a5a1e');
      ctx.fillStyle = coneGrad;
      ctx.beginPath();
      ctx.moveTo(-17, 4);
      ctx.lineTo(0, -38);
      ctx.lineTo(17, 4);
      ctx.closePath();
      ctx.fill();

      // Diagonal midnight bands across party cone
      ctx.save();
      ctx.clip();
      ctx.strokeStyle = '#181c2c';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(-22, -6);
      ctx.lineTo(22, -16);
      ctx.moveTo(-22, -22);
      ctx.lineTo(22, -32);
      ctx.stroke();
      ctx.restore();

      // Crisp gold rim trim
      ctx.fillStyle = '#f3d88e';
      ctx.beginPath();
      ctx.roundRect(-19, 0, 38, 6, 3);
      ctx.fill();

      // Fluffy champagne pom-pom topper
      ctx.fillStyle = '#fff0c2';
      ctx.beginPath();
      ctx.arc(0, -40, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else {
      // Cute tuft of fur on top of head in Standard Pub mode
      ctx.strokeStyle = '#6c4429';
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-4, -30);
      ctx.quadraticCurveTo(-1, -40, 7, -36);
      ctx.moveTo(2, -30);
      ctx.quadraticCurveTo(8, -39, 14, -34);
      ctx.stroke();
    }

    // Dizzy bubbles drifting above monkey's head at Beer 4–5!
    if (lvl.beers >= 4) {
      ctx.save();
      const count = lvl.beers === 5 ? 3 : 2;
      for (let i = 0; i < count; i++) {
        const phase = (sec * 0.55 + i * 0.37) % 1;
        const bx = 6 + Math.sin(sec * 2.4 + i * 2.1) * 14;
        const by = -38 - phase * 28;
        ctx.globalAlpha = Math.sin(phase * Math.PI) * 0.55;
        ctx.strokeStyle = '#f2e4c6';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(bx, by, 3 + i * 1.2, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    ctx.restore(); // End head

    // ---- 4. Throwing Right Arm & Paw Holding the Dart (or Lifting Pint while Drinking!) ----
    if (drinkT > 0) {
      // Raise pint glass smoothly to mouth and gulp!
      const lift =
        drinkT < 0.25
          ? drinkT / 0.25
          : drinkT < 0.78
            ? 1
            : Math.max(0, 1 - (drinkT - 0.78) / 0.22);
      const gulpProgress = drinkT > 0.25 ? Math.min(1, (drinkT - 0.25) / 0.5) : 0;
      const handX = 36 + (1 - lift) * 28;
      const handY = -22 - lift * 52;

      // Arm sleeve & forearm
      ctx.strokeStyle = th.monkeyVest;
      ctx.lineWidth = 17;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(16, -38);
      ctx.quadraticCurveTo(44, -18, handX, handY + 8);
      ctx.stroke();

      // Tilt pint glass to lips during gulp
      ctx.save();
      ctx.translate(handX + 8, handY + 8);
      ctx.rotate(-lift * 0.62);
      this._drawPintGlass(ctx, 0, 12, 0.95, Math.max(0.08, 0.85 * (1 - gulpProgress * 0.85)));
      ctx.restore();

      // Monkey paw gripping pint
      ctx.fillStyle = '#c99b72';
      ctx.beginPath();
      ctx.ellipse(handX + 2, handY + 6, 8.5, 6.5, -0.3, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Normal throwing stance: Monkey holds a dart in its right paw!
      // Pull back smoothly when charging, flick forward smoothly on release!
      const pull = this.aimState.charging ? 1 : 0;
      const flick = throwT < 1 ? Math.sin(throwT * Math.PI) : 0;
      const aimXOffset = Math.max(-10, Math.min(14, this.aimState.nx * 10));
      const aimYOffset = Math.max(-12, Math.min(10, this.aimState.ny * 10));
      const wobbleHandX = Math.sin(sec * 2.5) * (lvl.beers * 1.4);
      const wobbleHandY = Math.cos(sec * 2.1) * (lvl.beers * 1.2);

      const pawX = 52 + aimXOffset - pull * 13 + flick * 18 + wobbleHandX;
      const pawY = -62 + aimYOffset + pull * 10 - flick * 14 + wobbleHandY;

      // Upper arm & forearm reaching up-right from shoulder
      ctx.strokeStyle = th.monkeyVest;
      ctx.lineWidth = 17;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(18, -40);
      ctx.quadraticCurveTo(48, -28 + pull * 6, pawX - 6, pawY + 14);
      ctx.stroke();

      // Furred wrist
      ctx.strokeStyle = '#6c4429';
      ctx.lineWidth = 11;
      ctx.beginPath();
      ctx.moveTo(pawX - 10, pawY + 16);
      ctx.lineTo(pawX - 2, pawY + 3);
      ctx.stroke();

      // Held Dart (visible whenever not mid-flight and darts remain!)
      if (this.monkey.hasDartInHand && !this.flyingDart && throwT > 0.65) {
        ctx.save();
        ctx.translate(pawX + 2, pawY - 2);
        // Point dart subtly toward the dartboard!
        const dartAngle = -0.62 + this.aimState.ny * 0.16 - pull * 0.12;
        ctx.rotate(dartAngle);

        // Flights behind paw
        ctx.fillStyle = this.theme.flightPrimary;
        ctx.beginPath();
        ctx.moveTo(-16, 0);
        ctx.lineTo(-26, -8.5);
        ctx.lineTo(-36, -6.5);
        ctx.lineTo(-34, 0);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = this.theme.flightSecondary;
        ctx.beginPath();
        ctx.moveTo(-16, 0);
        ctx.lineTo(-26, 8.5);
        ctx.lineTo(-36, 6.5);
        ctx.lineTo(-34, 0);
        ctx.closePath();
        ctx.fill();

        // Shaft
        ctx.strokeStyle = '#292420';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(-20, 0);
        ctx.lineTo(-4, 0);
        ctx.stroke();

        // Brass barrel held in fingertips
        ctx.fillStyle = '#d4aa60';
        ctx.beginPath();
        ctx.roundRect(-5, -3.2, 22, 6.4, 2.5);
        ctx.fill();

        // Steel tip gleaming forward
        ctx.strokeStyle = '#e5e1d8';
        ctx.lineWidth = 1.9;
        ctx.beginPath();
        ctx.moveTo(17, 0);
        ctx.lineTo(31, 0);
        ctx.stroke();
        ctx.restore();
      }

      // Tan monkey paw & fingers pinching the dart barrel
      ctx.fillStyle = '#d2a47a';
      ctx.beginPath();
      ctx.ellipse(pawX, pawY + 2, 8.5, 6.5, -0.35, 0, Math.PI * 2);
      ctx.fill();
      // Thumb tip
      ctx.fillStyle = '#dfb58e';
      ctx.beginPath();
      ctx.ellipse(pawX + 4, pawY - 2, 4.2, 3.0, -0.5, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  _drawReticle(ctx) {
    const pt = this.project3D(this.aimState.nx, this.aimState.ny, 0.01);
    const targetR = Math.max(9.5, Math.min(15, this.width * 0.032));

    ctx.save();
    ctx.translate(pt.x, pt.y);

    // Subtle dark halo for legibility over cream or black beds
    ctx.beginPath();
    ctx.arc(0, 0, targetR, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.6)';
    ctx.lineWidth = 3.0;
    ctx.stroke();

    const ringColor = this.aimState.sweetSpot
      ? '#f5d285'
      : this.aimState.charging
        ? 'rgba(214, 172, 99, 0.94)'
        : 'rgba(239, 232, 219, 0.68)';

    ctx.beginPath();
    ctx.arc(0, 0, targetR, 0, Math.PI * 2);
    ctx.strokeStyle = ringColor;
    ctx.lineWidth = this.aimState.sweetSpot ? 2.2 : 1.5;
    ctx.stroke();

    // Center dot
    ctx.beginPath();
    ctx.arc(0, 0, 2.1, 0, Math.PI * 2);
    ctx.fillStyle = this.aimState.sweetSpot ? '#fff3d6' : 'rgba(239, 232, 219, 0.92)';
    ctx.fill();

    // Contracting focus timing ring while holding
    if (this.aimState.charging) {
      const outerR = targetR * this.aimState.ringRatio;
      const isSweet = this.aimState.sweetSpot;

      if (isSweet) {
        ctx.beginPath();
        ctx.arc(0, 0, targetR, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(214, 172, 99, 0.22)';
        ctx.fill();
      }

      ctx.beginPath();
      ctx.arc(0, 0, Math.max(2, outerR), 0, Math.PI * 2);
      ctx.strokeStyle = isSweet
        ? '#ffe5a8'
        : this.aimState.fatigue > 0.4
          ? 'rgba(218, 98, 92, 0.88)'
          : 'rgba(239, 232, 219, 0.9)';
      ctx.lineWidth = isSweet ? 2.8 : 2.0;
      ctx.stroke();
    }

    ctx.restore();
  }
}
