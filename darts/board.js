import { getBeerLevel, getThemeForDate, PATRON_SPRITES, THEMES } from '/darts/themes.js';

export const SECTORS = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];

export const RADII = {
  INNER_BULL: 0.046,
  OUTER_BULL: 0.104,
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
  creamBed: '#e8dcc3',
  redBed: '#bd2d29',
  greenBed: '#1c6d44',
  wireHighlight: 'rgba(236, 231, 222, 0.72)',
  wireCore: '#a9a398',
  wireShadow: 'rgba(0, 0, 0, 0.58)',
  numberInk: '#efe8d9',
};

export function sectorIndexToAngle(idx) {
  return -Math.PI / 2 + idx * SECTOR_ANGLE;
}

export function getBedCoords(number, radius = 0.72) {
  if (number === 25) return { nx: 0, ny: 0 };
  const idx = SECTORS.indexOf(number);
  if (idx === -1) return { nx: 0, ny: 0 };
  const a = sectorIndexToAngle(idx);
  return { nx: Math.cos(a) * radius, ny: Math.sin(a) * radius };
}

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

export function getHotZoneMultiplier(hit, hotAngle) {
  if (hit.isMiss) return 1;
  if (hit.isBull) return 2;
  const hitAngle = Math.atan2(hit.ny, hit.nx);
  let diff = Math.atan2(Math.sin(hitAngle - hotAngle), Math.cos(hitAngle - hotAngle));
  diff = Math.abs(diff);
  if (diff <= SECTOR_ANGLE * 0.55) return 3;
  if (diff <= SECTOR_ANGLE * 1.55) return 2;
  return 1;
}

function loadImg(src, onReady) {
  const im = new Image();
  im.onload = () => {
    im._ready = true;
    if (onReady) onReady(im);
  };
  im.src = src;
  return im;
}

/**
 * Bake warm dim pub lighting onto full-res low-poly patron cutouts (strictly inside opaque pixels)
 * AND build a compact 1/4-res alpha mask for instant O(1) pixel-accurate dart hit testing.
 */
function tintPatronForPub(img) {
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  g.drawImage(img, 0, 0);

  // Warm amber/mahogany pub tint strictly clipped to opaque sprite pixels (preserves 100% transparent background)
  g.globalCompositeOperation = 'source-atop';
  const grad = g.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, 'rgba(240, 178, 96, 0.16)');
  grad.addColorStop(0.45, 'rgba(96, 48, 20, 0.26)');
  grad.addColorStop(1, 'rgba(18, 10, 6, 0.54)');
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);

  // Compact alpha mask (~216x288) for zero-stall pixel-exact mid-flight collision
  const maskW = Math.max(64, Math.round(w * 0.25));
  const maskH = Math.max(64, Math.round(h * 0.25));
  const mc = document.createElement('canvas');
  mc.width = maskW;
  mc.height = maskH;
  const mg = mc.getContext('2d', { willReadFrequently: true });
  mg.drawImage(img, 0, 0, maskW, maskH);
  const rgba = mg.getImageData(0, 0, maskW, maskH).data;
  const alphaMask = new Uint8Array(maskW * maskH);
  for (let i = 0; i < alphaMask.length; i++) {
    alphaMask[i] = rgba[i * 4 + 3];
  }

  c._ready = true;
  c.naturalWidth = w;
  c.naturalHeight = h;
  return { canvas: c, alphaMask, maskW, maskH };
}

/**
 * Bake warm dim pub lighting strictly inside opaque pixels (source-atop) so foreground
 * monkeys and bar-ledge glassware sit inside the cozy pub room rather than floating pasted-on.
 */
function tintSpriteForPub(img, kind = 'monkey') {
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  g.drawImage(img, 0, 0);

  g.globalCompositeOperation = 'source-atop';
  if (kind === 'glass') {
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, 'rgba(255, 206, 128, 0.10)');
    grad.addColorStop(0.55, 'rgba(128, 68, 24, 0.14)');
    grad.addColorStop(1, 'rgba(24, 12, 5, 0.28)');
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
  } else {
    // Warm overhead pub lamp rim + cozy dim room shadow along the lower torso
    const grad = g.createLinearGradient(w * 0.65, 0, w * 0.25, h);
    grad.addColorStop(0, 'rgba(255, 198, 118, 0.13)');
    grad.addColorStop(0.45, 'rgba(112, 56, 20, 0.15)');
    grad.addColorStop(1, 'rgba(18, 9, 4, 0.36)');
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
  }

  c._ready = true;
  c.naturalWidth = w;
  c.naturalHeight = h;
  return c;
}

/**
 * Create a lightweight cached tileable film-grain texture once so every layer
 * (room backdrop, dartboard, patrons, monkey, glassware) shares one cohesive indie finish.
 */
function createFilmGrainCanvas(size = 128) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');
  const imgData = g.createImageData(size, size);
  const d = imgData.data;
  let seed = 918273645;
  for (let i = 0; i < d.length; i += 4) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const v = (seed >>> 24) & 255;
    // Slight warm tint in highlights, deep charcoal in lows
    d[i] = Math.min(255, v + 8);
    d[i + 1] = v;
    d[i + 2] = Math.max(0, v - 10);
    d[i + 3] = 22;
  }
  g.putImageData(imgData, 0, 0);
  return c;
}

export class DartboardRenderer {
  constructor(canvas, initialThemeId = getThemeForDate()) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');

    this.boardCache = document.createElement('canvas');
    this.boardCacheCtx = this.boardCache.getContext('2d');
    this.boardCacheSize = 512;

    this.filmGrainCanvas = createFilmGrainCanvas(128);
    this.filmGrainPattern = this.ctx.createPattern(this.filmGrainCanvas, 'repeat');

    this.width = 360;
    this.height = 460;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.themeId = THEMES[initialThemeId] ? initialThemeId : getThemeForDate();
    this.theme = THEMES[this.themeId];
    this.beerCount = 1;
    this.beerLevel = getBeerLevel(1);

    // Crowd stage crossfading (0 = Quiet, 1 = Busy Animals, 2 = Packed Last Call)
    this.crowdStage = 0;
    this.prevCrowdStage = 0;
    this.crowdFade = 1;

    // Load layered assets (wide pub stages, dedicated crisp zoom wall, monkey poses, low-poly pints/shots, full-res patrons)
    this.bgImgs = [];
    this.zoomWallImg = null;
    this.monkeyImgs = { aim: null, throw: null, drink: null, shot: null };
    this.pintImgs = { full: null, empty: null };
    this.pintImgs.full = loadImg('/darts/assets/pint_full.webp', im => {
      this.pintImgs.full = tintSpriteForPub(im, 'glass');
    });
    this.pintImgs.empty = loadImg('/darts/assets/pint_empty.webp', im => {
      this.pintImgs.empty = tintSpriteForPub(im, 'glass');
    });
    this.shotImgs = { full: null, empty: null };
    this.shotImgs.full = loadImg('/darts/assets/shot_full.webp', im => {
      this.shotImgs.full = tintSpriteForPub(im, 'glass');
    });
    this.shotImgs.empty = loadImg('/darts/assets/shot_empty.webp', im => {
      this.shotImgs.empty = tintSpriteForPub(im, 'glass');
    });
    this.patronImgs = PATRON_SPRITES.map(p => {
      const entry = { ...p, img: null, tinted: null, alphaMask: null, maskW: 0, maskH: 0 };
      entry.img = loadImg(p.src, loaded => {
        const baked = tintPatronForPub(loaded);
        entry.tinted = baked.canvas;
        entry.alphaMask = baked.alphaMask;
        entry.maskW = baked.maskW;
        entry.maskH = baked.maskH;
      });
      return entry;
    });
    this._loadThemeAssets();

    // Dynamic Squint & Snap camera zoom (0 = wide bar, 1 = zoomed tight on dartboard)
    this.zoomT = 0;
    this.targetZoom = 0;
    this.holdZoomUntil = 0;

    // Layout metrics
    this.imgRect = { x: 0, y: 0, w: 360, h: 480 };
    this.zoomRect = { x: 0, y: 0, w: 360, h: 480 };
    this.baseBoard = { x: 290, y: 205, r: 26 };
    this.curBoard = { x: 290, y: 205, r: 26, scale: 1 };
    this.maxZoom = 3.6;

    // Drunk FX & juice state
    this.camRoll = 0;
    this.camDriftX = 0;
    this.camDriftY = 0;
    this.hiccupOffset = 0;
    this.drunkSpike = 0;
    this.shotFlash = 0;
    this.shakeAmp = 0;
    this.lampFlicker = 0;

    // Ambient pub dust / confetti motes
    this.motes = Array.from({ length: 18 }, (_, i) => ({
      x: ((i * 37 + 11) % 100) / 100,
      y: ((i * 53 + 7) % 100) / 100,
      r: 1.0 + (i % 3) * 0.65,
      speed: 0.015 + (i % 4) * 0.008,
      phase: i * 1.25,
    }));

    // Gameplay visual objects
    this.embeddedDarts = [];
    this.flyingDart = null;
    this.pinholes = [];
    this.hitFlash = null;
    this.particles = [];
    this.highlights = [];
    this.showBullRings = false;

    // Interactive round overlays
    this.hotZone = { active: false, angle: -Math.PI / 2, speed: 0.6, dir: 1 };
    this.pinnedProps = [];
    this.coasters = [];

    // Crossing Animal Patrons (strolling edge-to-edge across the open pub floor)
    this.patronSystem = {
      enabled: false,
      speed: 0.38,
      active: null,
      nextSpawnAt: 0,
      lastSpriteIdx: 1,
    };

    // Fluid foreground Monkey animation state (lives inside the bar scene!)
    this.monkeyAnim = {
      throwUntil: 0,
      throwStart: 0,
      howlUntil: 0,
      howlStart: 0,
      drinking: false,
      drinkIsShot: false,
      drinkStart: 0,
      drinkDuration: 1050,
      drinkTargetBeers: 1,
      drinkOnDone: null,
      squintCoil: 0,
    };

    this.aimState = {
      visible: false,
      nx: 0,
      ny: 0,
      charging: false,
      chargeProgress: 0,
      fatigue: 0,
    };

    this.resize();
  }

  _loadThemeAssets() {
    const activeTheme = this.themeId;
    this.bgImgs = this.theme.bgStages.map((stage, idx) =>
      loadImg(stage.src, () => {
        if (this.themeId !== activeTheme) return;
        if (idx === this.crowdStage || idx === 0) this._updateImageMetrics();
      })
    );
    this.zoomWallImg = loadImg(this.theme.zoomWall, () => {
      if (this.themeId === activeTheme) this._updateImageMetrics();
    });
    this.monkeyImgs = { aim: null, throw: null, drink: null, shot: null };
    for (const pose of ['aim', 'throw', 'drink', 'shot']) {
      const src = this.theme.monkey[pose];
      if (!src) continue;
      this.monkeyImgs[pose] = loadImg(src, im => {
        if (this.themeId === activeTheme) {
          this.monkeyImgs[pose] = tintSpriteForPub(im, 'monkey');
        }
      });
    }
  }

  _getStageMeta(idx = this.crowdStage) {
    const stages = this.theme.bgStages;
    return stages[Math.max(0, Math.min(stages.length - 1, idx))];
  }

  setCrowdStage(stage) {
    const clamped = Math.max(0, Math.min(this.bgImgs.length - 1, stage));
    if (clamped !== this.crowdStage) {
      this.prevCrowdStage = this.crowdStage;
      this.crowdStage = clamped;
      this.crowdFade = 0;
      this._updateImageMetrics();
    }
  }

  setBeerCount(count) {
    this.beerCount = Math.max(1, Math.min(5, count));
    this.beerLevel = getBeerLevel(this.beerCount);
  }

  setCrossingPatrons(enabled, speed = 0.38) {
    this.patronSystem.enabled = Boolean(enabled);
    this.patronSystem.speed = speed;
    if (!enabled) {
      this.patronSystem.active = null;
    } else if (!this.patronSystem.active) {
      // Spawn first crossing patron shortly after round begins so player immediately sees them!
      this.patronSystem.nextSpawnAt = performance.now() + 950;
    }
  }

  /**
   * Check whether a dart landing at board coordinates (nx, ny) is intercepted by a crossing animal patron!
   */
  checkPatronIntercept(nx, ny) {
    const p = this.patronSystem.active;
    if (!p || p.spooked) return null;
    // Floor-grounded patron: feet on wooden floor (~+5.65), head/shoulders/beer tray sweep across (-0.82 .. +1.35)
    const halfW = 0.52;
    const minY = -0.82 + p.yOffset;
    const maxY = 1.35 + p.yOffset;
    if (Math.abs(nx - p.xNorm) <= halfW && ny >= minY && ny <= maxY) {
      p.spooked = true;
      p.spookTimer = 0.65;
      const meta = this.patronImgs[p.spriteIdx];
      return {
        name: meta.name,
        shout: meta.shout,
        nx: p.xNorm,
        ny: Math.max(-0.55, Math.min(0.65, ny)),
      };
    }
    return null;
  }

  triggerHiccup() {
    this.hiccupOffset = 1.15;
    this.drunkSpike = Math.max(this.drunkSpike, 0.38);
  }

  triggerDrunkSpike(intensity = 1.0) {
    this.drunkSpike = Math.max(this.drunkSpike, intensity);
    this.hiccupOffset = Math.max(this.hiccupOffset, 1.0);
    this.shakeAmp = Math.max(this.shakeAmp, 8.5 * intensity);
    this.shotFlash = Math.max(this.shotFlash, Math.min(1, 0.65 * intensity));
  }

  triggerBullseyeHowl() {
    const now = performance.now();
    this.monkeyAnim.howlStart = now;
    this.monkeyAnim.howlUntil = now + 850;
  }

  triggerImpactShake(amp = 4.5, flicker = false) {
    this.shakeAmp = Math.max(this.shakeAmp, amp);
    if (flicker) this.lampFlicker = 1.0;
  }

  setSquintTarget(squinting, holdMs = 0) {
    this.targetZoom = squinting ? 1 : 0;
    if (squinting) {
      // Immediately interrupt previous throw pose so rapid throws feel instant
      this.monkeyAnim.throwUntil = 0;
    }
    if (holdMs > 0) this.holdZoomUntil = performance.now() + holdMs;
  }

  triggerDrinkAnimation(newBeerCount, onDone, isShot = false) {
    this.targetZoom = 0;
    this.holdZoomUntil = 0;
    this.monkeyAnim.drinking = true;
    this.monkeyAnim.drinkIsShot = Boolean(isShot);
    this.monkeyAnim.drinkStart = performance.now();
    this.monkeyAnim.drinkDuration = isShot ? 880 : 1050;
    this.monkeyAnim.drinkTargetBeers = Math.max(1, Math.min(5, newBeerCount));
    this.monkeyAnim.drinkOnDone = onDone;
    if (isShot) {
      this.shotFlash = 0.85;
      this.drunkSpike = 1.25;
      this.shakeAmp = 7.5;
    }
  }

  skipDrinkAnimation() {
    if (!this.monkeyAnim.drinking) return;
    this.monkeyAnim.drinking = false;
    this.setBeerCount(this.monkeyAnim.drinkTargetBeers);
    const cb = this.monkeyAnim.drinkOnDone;
    this.monkeyAnim.drinkOnDone = null;
    if (cb) cb();
  }

  isDrinking() {
    return this.monkeyAnim.drinking;
  }

  setHotZone(active, speed = 0.6, dir = 1) {
    this.hotZone.active = active;
    this.hotZone.speed = speed;
    this.hotZone.dir = dir;
  }

  getHotZoneAngle() {
    return this.hotZone.angle;
  }

  setPinnedProps(props = []) {
    this.pinnedProps = props;
  }

  setCoasters(coasters = []) {
    this.coasters = coasters;
  }

  setHighlights(highlights = [], options = {}) {
    this.highlights = highlights;
    this.showBullRings = Boolean(options.showBullRings);
  }

  setAimState(partial) {
    Object.assign(this.aimState, partial);
  }

  spawnBurst(nx, ny, kind = 'shatter', baseColor = '#ffd480') {
    const count = kind === 'foam' ? 22 : kind === 'shatter' ? 22 : 12;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = kind === 'foam' ? 0.55 + Math.random() * 1.5 : 0.7 + Math.random() * 2.2;
      this.particles.push({
        nx,
        ny,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - (kind === 'shatter' ? 0.45 : 0.35),
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 12,
        size: kind === 'foam' ? 0.026 + Math.random() * 0.036 : 0.02 + Math.random() * 0.028,
        life: 0,
        maxLife: 0.45 + Math.random() * 0.35,
        kind,
        color:
          kind === 'foam'
            ? i % 3 === 0
              ? '#e4a33b'
              : '#faf3e4'
            : kind === 'brick'
              ? i % 2 === 0
                ? '#ffd98a'
                : '#b6694a'
              : i % 3 === 0
                ? '#fff4d4'
                : baseColor,
      });
    }
  }

  clearDarts(recordPinholes = true) {
    if (recordPinholes) {
      for (const d of this.embeddedDarts) {
        if (Math.hypot(d.nx, d.ny) <= RADII.SURROUND * 0.98) {
          this.pinholes.push({ nx: d.nx, ny: d.ny, alpha: 0.42 });
        }
      }
      if (this.pinholes.length > 48) this.pinholes.splice(0, this.pinholes.length - 48);
    }
    this.embeddedDarts = [];
    this.flyingDart = null;
  }

  launchDart(targetNx, targetNy, onLand, checkPatron = false) {
    const now = performance.now();
    this.monkeyAnim.throwStart = now;
    this.monkeyAnim.throwUntil = now + 540;
    this.holdZoomUntil = now + 390;
    this.flyingDart = {
      startTime: now,
      duration: 210,
      targetNx,
      targetNy,
      tiltAngle: -0.24 + (Math.random() - 0.5) * 0.12,
      launchZoom: this.zoomT,
      checkPatron: Boolean(checkPatron),
      onLand,
    };
  }

  triggerHitFlash(hit) {
    if (hit.isMiss) return;
    this.hitFlash = { hit, startTime: performance.now(), duration: 380 };
  }

  resize() {
    const parent = this.canvas.parentElement;
    const rect = parent ? parent.getBoundingClientRect() : this.canvas.getBoundingClientRect();
    const w = Math.max(260, Math.floor(rect.width || 360));
    const h = Math.max(300, Math.floor(rect.height || 460));

    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = w;
    this.height = h;
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);

    this._updateImageMetrics();
    this._renderHiResBoardCache();
  }

  _updateImageMetrics() {
    const w = this.width;
    const h = this.height;
    const ref = this.bgImgs[this.crowdStage] || this.bgImgs[0];
    const imgW = ref && ref._ready ? ref.naturalWidth : 900;
    const imgH = ref && ref._ready ? ref.naturalHeight : 1200;

    const scale = Math.max(w / imgW, h / imgH);
    const drawW = imgW * scale;
    const drawH = imgH * scale;
    const drawX = (w - drawW) * 0.55;
    const drawY = (h - drawH) * 0.5;
    this.imgRect = { x: drawX, y: drawY, w: drawW, h: drawH };

    const anchor = this._getStageMeta();
    this.baseBoard = {
      x: drawX + anchor.cx * drawW,
      y: drawY + anchor.cy * drawH,
      r: anchor.rPlay * drawW,
    };

    // High-res close-up dart wall rect (covers viewport cleanly centered on the brick alcove)
    const zw = this.zoomWallImg && this.zoomWallImg._ready ? this.zoomWallImg.naturalWidth : 864;
    const zh = this.zoomWallImg && this.zoomWallImg._ready ? this.zoomWallImg.naturalHeight : 1152;
    const zScale = Math.max(w / zw, h / zh);
    const zDrawW = zw * zScale;
    const zDrawH = zh * zScale;
    this.zoomRect = {
      x: (w - zDrawW) * 0.5,
      y: (h - zDrawH) * 0.5,
      w: zDrawW,
      h: zDrawH,
    };

    const targetPlayR = Math.min(w, h) * 0.325;
    this.maxZoom = Math.max(2.6, Math.min(6.2, targetPlayR / Math.max(12, this.baseBoard.r)));
  }

  _renderHiResBoardCache() {
    const targetPlayR = Math.min(this.width, this.height) * 0.34;
    const fullCssSize = Math.max(320, Math.ceil(targetPlayR * RADII.SURROUND * 2.2));
    this.boardCacheSize = fullCssSize;
    this.boardCache.width = Math.round(fullCssSize * this.dpr);
    this.boardCache.height = Math.round(fullCssSize * this.dpr);

    const ctx = this.boardCacheCtx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    ctx.clearRect(0, 0, fullCssSize, fullCssSize);

    const cx = fullCssSize / 2;
    const cy = fullCssSize / 2;
    const R = (fullCssSize / 2) / (RADII.SURROUND * 1.08);
    this.boardCachePlayR = R;

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx - R * 0.04, cy + R * 0.05, R * RADII.SURROUND * 1.02, 0, Math.PI * 2);
    ctx.shadowColor = 'rgba(0, 0, 0, 0.78)';
    ctx.shadowBlur = R * 0.16;
    ctx.fillStyle = '#0c0a09';
    ctx.fill();
    ctx.restore();

    const surroundGrad = ctx.createRadialGradient(cx - R * 0.15, cy - R * 0.25, R * 0.2, cx, cy, R * RADII.SURROUND);
    surroundGrad.addColorStop(0, '#25211e');
    surroundGrad.addColorStop(0.8, '#151311');
    surroundGrad.addColorStop(1, '#0e0d0c');
    ctx.beginPath();
    ctx.arc(cx, cy, R * RADII.SURROUND, 0, Math.PI * 2);
    ctx.fillStyle = surroundGrad;
    ctx.fill();

    ctx.beginPath();
    ctx.arc(cx, cy, R * RADII.SURROUND - 1, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(238, 228, 210, 0.14)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    for (let i = 0; i < 20; i++) {
      const a0 = -Math.PI / 2 + (i - 0.5) * SECTOR_ANGLE;
      const a1 = a0 + SECTOR_ANGLE;
      const isEven = i % 2 === 0;
      const singleCol = isEven ? BOARD_COLORS.blackBed : BOARD_COLORS.creamBed;
      const ringCol = isEven ? BOARD_COLORS.redBed : BOARD_COLORS.greenBed;

      this._drawArcBand(ctx, cx, cy, R * RADII.OUTER_BULL, R * RADII.DOUBLE_OUTER, a0, a1, singleCol);
      this._drawArcBand(ctx, cx, cy, R * RADII.TREBLE_INNER, R * RADII.TREBLE_OUTER, a0, a1, ringCol);
      this._drawArcBand(ctx, cx, cy, R * RADII.DOUBLE_INNER, R * RADII.DOUBLE_OUTER, a0, a1, ringCol);
    }

    ctx.beginPath();
    ctx.arc(cx, cy, R * RADII.OUTER_BULL, 0, Math.PI * 2);
    ctx.fillStyle = BOARD_COLORS.greenBed;
    ctx.fill();

    ctx.beginPath();
    ctx.arc(cx, cy, R * RADII.INNER_BULL, 0, Math.PI * 2);
    ctx.fillStyle = BOARD_COLORS.redBed;
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, R * RADII.DOUBLE_OUTER, 0, Math.PI * 2);
    ctx.clip();

    let seed = 424291;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < Math.round(R * 10); i++) {
      const rr = Math.sqrt(rand()) * R * RADII.DOUBLE_OUTER;
      const th = rand() * Math.PI * 2;
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255, 248, 232, 0.04)' : 'rgba(0, 0, 0, 0.08)';
      ctx.fillRect(cx + Math.cos(th) * rr, cy + Math.sin(th) * rr, 1.3, 1.3);
    }

    const spot = ctx.createRadialGradient(cx, cy - R * 0.42, R * 0.06, cx, cy + R * 0.1, R * 1.18);
    spot.addColorStop(0, 'rgba(255, 238, 198, 0.16)');
    spot.addColorStop(0.55, 'rgba(255, 238, 198, 0)');
    spot.addColorStop(1, 'rgba(0, 0, 0, 0.25)');
    ctx.fillStyle = spot;
    ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
    ctx.restore();

    const wireW = Math.max(1.1, R * 0.0082);
    const drawSpider = (oy, stroke, width) => {
      ctx.save();
      ctx.translate(0, oy);
      ctx.strokeStyle = stroke;
      ctx.lineWidth = width;
      for (const rn of [
        RADII.INNER_BULL,
        RADII.OUTER_BULL,
        RADII.TREBLE_INNER,
        RADII.TREBLE_OUTER,
        RADII.DOUBLE_INNER,
        RADII.DOUBLE_OUTER,
      ]) {
        ctx.beginPath();
        ctx.arc(cx, cy, R * rn, 0, Math.PI * 2);
        ctx.stroke();
      }
      for (let i = 0; i < 20; i++) {
        const a = -Math.PI / 2 + (i - 0.5) * SECTOR_ANGLE;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * R * RADII.OUTER_BULL, cy + Math.sin(a) * R * RADII.OUTER_BULL);
        ctx.lineTo(cx + Math.cos(a) * R * RADII.DOUBLE_OUTER, cy + Math.sin(a) * R * RADII.DOUBLE_OUTER);
        ctx.stroke();
      }
      ctx.restore();
    };

    drawSpider(1.1, BOARD_COLORS.wireShadow, wireW * 1.35);
    drawSpider(0, BOARD_COLORS.wireCore, wireW);
    drawSpider(-0.3, BOARD_COLORS.wireHighlight, wireW * 0.45);

    ctx.beginPath();
    ctx.arc(cx, cy, R * RADII.NUMBER_RING, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(205, 196, 180, 0.18)';
    ctx.lineWidth = 1;
    ctx.stroke();

    const fs = Math.max(11, Math.round(R * 0.128));
    ctx.font = `600 ${fs}px 'DM Sans', -apple-system, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < 20; i++) {
      const a = sectorIndexToAngle(i);
      const nx = cx + Math.cos(a) * R * RADII.NUMBER_RING;
      const ny = cy + Math.sin(a) * R * RADII.NUMBER_RING;
      ctx.fillStyle = '#151311';
      ctx.beginPath();
      ctx.arc(nx, ny, fs * 0.62, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(0, 0, 0, 0.72)';
      ctx.fillText(String(SECTORS[i]), nx, ny + 1);
      ctx.fillStyle = BOARD_COLORS.numberInk;
      ctx.fillText(String(SECTORS[i]), nx, ny);
    }

    ctx.restore();
  }

  _drawArcBand(ctx, cx, cy, rIn, rOut, a0, a1, fill) {
    ctx.beginPath();
    ctx.arc(cx, cy, rOut, a0, a1);
    ctx.arc(cx, cy, rIn, a1, a0, true);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  }

  boardToScreen(nx, ny) {
    return {
      x: this.curBoard.x + nx * this.curBoard.r,
      y: this.curBoard.y + ny * this.curBoard.r,
    };
  }

  screenDeltaToBoardDelta(dx, dy) {
    const cosR = Math.cos(-this.camRoll);
    const sinR = Math.sin(-this.camRoll);
    const rdx = dx * cosR - dy * sinR;
    const rdy = dx * sinR + dy * cosR;
    const steerR = Math.max(this.curBoard.r, this.baseBoard.r * this.maxZoom * 0.85);
    return { dnx: rdx / steerR, dny: rdy / steerR };
  }

  screenToBoard(clientX, clientY, yOffsetPx = 0) {
    const rect = this.canvas.getBoundingClientRect();
    let x = clientX - rect.left;
    let y = clientY - rect.top + yOffsetPx;

    const cx = this.width * 0.5;
    const cy = this.height * 0.5;
    x -= cx + this.camDriftX;
    y -= cy + this.camDriftY - this.hiccupOffset * 7;
    const cosR = Math.cos(-this.camRoll);
    const sinR = Math.sin(-this.camRoll);
    const ux = x * cosR - y * sinR + cx;
    const uy = x * sinR + y * cosR + cy;

    return {
      nx: (ux - this.curBoard.x) / Math.max(10, this.curBoard.r),
      ny: (uy - this.curBoard.y) / Math.max(10, this.curBoard.r),
    };
  }

  _updatePatrons(now, dtSec) {
    const ps = this.patronSystem;
    if (!ps.enabled) return;

    if (ps.active) {
      const p = ps.active;
      // Natural readable pace right across the dartboard lane; slightly brisker across the wide left pub aisle
      const aisleBoost = p.xNorm < -3.2 ? 2.15 : 1.0;
      const spd = (p.spooked ? ps.speed * 3.2 : ps.speed) * aisleBoost;
      p.xNorm += p.dir * spd * dtSec * 3.6;
      p.phase += dtSec * (p.spooked ? 18 : 7.4 * (aisleBoost > 1 ? 1.25 : 1));
      if (p.spooked) p.spookTimer = Math.max(0, p.spookTimer - dtSec);

      // Despawn ONLY once completely off the right screen edge (+6.2) or off the left screen edge behind the monkey (-17.5)
      if ((p.dir > 0 && p.xNorm > 6.2) || (p.dir < 0 && p.xNorm < -17.5)) {
        ps.active = null;
        ps.nextSpawnAt = now + 1350 + Math.random() * 1550;
      }
    } else if (now >= ps.nextSpawnAt && !this.monkeyAnim.drinking) {
      const spriteIdx = (ps.lastSpriteIdx + 1) % this.patronImgs.length;
      ps.lastSpriteIdx = spriteIdx;
      const dir = Math.random() > 0.5 ? 1 : -1;
      // When zoomed in, start just off-screen left (-5.2) or right (+5.2) so they arrive promptly;
      // in wide view, enter cleanly from completely off the left or right edge of the pub!
      const startLeft = this.zoomT > 0.55 ? -4.8 : -16.8;
      ps.active = {
        spriteIdx,
        dir,
        xNorm: dir > 0 ? startLeft : 5.9,
        yOffset: (Math.random() - 0.5) * 0.2,
        phase: 0,
        spooked: false,
        spookTimer: 0,
      };
    }
  }

  /**
   * Compute exact screen-space transform for a crossing patron strolling across the open diagonal pub floor.
   * Shared by both _drawCrossingPatron and _hitTestPatronPixel so visuals & collision match 1:1.
   */
  _getPatronLayout(p, easeZ) {
    const meta = this.patronImgs[p.spriteIdx];
    const sprite = meta && (meta.tinted || meta.img);
    if (!sprite || !sprite._ready) return null;

    // Follow the real 1-point perspective wooden pub floor:
    // Near dartboard (xNorm ~ 0): feet sit cleanly on the floor below the board (ny ~ +5.45)
    // Walking left toward camera-foreground (xNorm < 0): floor angles down in front of the barstools
    // and patron scales up naturally in perspective before passing behind your monkey off the left edge!
    const leftForward = Math.max(0, -p.xNorm);
    const wideWeight = 1 - easeZ;
    const footNy = 5.45 + p.yOffset + leftForward * 0.36 * wideWeight;
    const footPt = this.boardToScreen(p.xNorm, footNy);

    const perspScale = 1 + Math.min(0.42, leftForward * 0.036) * wideWeight;
    const drawH = this.curBoard.r * 7.55 * perspScale;
    const drawW = drawH * (sprite.naturalWidth / sprite.naturalHeight);

    const stepCycle = Math.abs(Math.sin(p.phase));
    const strideBob = stepCycle * drawH * 0.022;
    const waddleTilt = Math.sin(p.phase) * 0.03 + 0.022;
    const spookHop = p.spooked ? Math.sin(p.spookTimer * Math.PI * 3) * drawH * 0.06 : 0;
    const scaleY = 1 + (stepCycle - 0.5) * 0.026;
    const scaleX = 1 / scaleY;

    return {
      meta,
      sprite,
      footPt,
      tx: footPt.x,
      ty: footPt.y - strideBob - spookHop,
      sx: p.dir * scaleX,
      sy: scaleY,
      rot: waddleTilt + (p.spooked ? -0.14 : 0),
      drawW,
      drawH,
    };
  }

  /**
   * Pixel-accurate hit test against the crossing patron's opaque alpha mask at exact screen coords (screenX, screenY).
   */
  _hitTestPatronPixel(screenX, screenY, easeZ) {
    const p = this.patronSystem.active;
    if (!p || p.spooked) return null;
    const L = this._getPatronLayout(p, easeZ);
    if (!L || !L.meta.alphaMask) return null;

    // Invert translate -> scale -> rotate from _drawCrossingPatron
    const dx = screenX - L.tx;
    const dy = screenY - L.ty;
    const ux = dx / L.sx;
    const uy = dy / L.sy;
    const cosR = Math.cos(-L.rot);
    const sinR = Math.sin(-L.rot);
    const lx = ux * cosR - uy * sinR;
    const ly = ux * sinR + uy * cosR;

    const u = (lx + L.drawW * 0.5) / L.drawW;
    const v = (ly + L.drawH * 0.93) / L.drawH;
    if (u < 0 || u >= 1 || v < 0 || v >= 1) return null;

    const cx = Math.floor(u * L.meta.maskW);
    const cy = Math.floor(v * L.meta.maskH);
    const mask = L.meta.alphaMask;
    const mw = L.meta.maskW;
    const mh = L.meta.maskH;

    // Sample a tiny 3x3 neighborhood so grazing an ear or beer mug rim registers cleanly
    let hitOpaque = false;
    for (let oy = -1; oy <= 1 && !hitOpaque; oy++) {
      const py = cy + oy;
      if (py < 0 || py >= mh) continue;
      for (let ox = -1; ox <= 1; ox++) {
        const px = cx + ox;
        if (px < 0 || px >= mw) continue;
        if (mask[py * mw + px] > 48) {
          hitOpaque = true;
          break;
        }
      }
    }
    if (!hitOpaque) return null;

    p.spooked = true;
    p.spookTimer = 0.65;
    return {
      name: L.meta.name,
      shout: L.meta.shout,
      nx: (screenX - this.curBoard.x) / Math.max(10, this.curBoard.r),
      ny: (screenY - this.curBoard.y) / Math.max(10, this.curBoard.r),
    };
  }

  // ---- Main 60fps Frame Loop ----
  render(now, dtSec = 0.016) {
    const ctx = this.ctx;
    const lvl = this.beerLevel;
    const sec = now * 0.001;

    // 1. Update dynamic Squint & Snap zoom + crowd crossfade + monkey coil
    const desiredZoom = this.targetZoom > 0.5 || now < this.holdZoomUntil ? 1 : 0;
    const zoomRate = desiredZoom > this.zoomT ? 11.5 : 7.2;
    this.zoomT += (desiredZoom - this.zoomT) * Math.min(1, dtSec * zoomRate);
    if (Math.abs(desiredZoom - this.zoomT) < 0.002) this.zoomT = desiredZoom;

    if (this.crowdFade < 1) {
      this.crowdFade = Math.min(1, this.crowdFade + dtSec * 1.4);
    }

    const desiredCoil = this.aimState.charging ? 1 : 0;
    this.monkeyAnim.squintCoil += (desiredCoil - this.monkeyAnim.squintCoil) * Math.min(1, dtSec * 11);

    // Update sweeping Hot-Zone & crossing animal patrons
    if (this.hotZone.active) {
      this.hotZone.angle += this.hotZone.speed * this.hotZone.dir * dtSec;
    }
    this._updatePatrons(now, dtSec);

    // Decay transient FX
    this.hiccupOffset *= Math.pow(0.05, dtSec);
    if (this.hiccupOffset < 0.004) this.hiccupOffset = 0;
    this.drunkSpike *= Math.pow(0.32, dtSec);
    if (this.drunkSpike < 0.005) this.drunkSpike = 0;
    this.shotFlash *= Math.pow(0.12, dtSec);
    if (this.shotFlash < 0.005) this.shotFlash = 0;
    this.shakeAmp *= Math.pow(0.002, dtSec);
    if (this.shakeAmp < 0.1) this.shakeAmp = 0;
    this.lampFlicker *= Math.pow(0.08, dtSec);
    if (this.lampFlicker < 0.01) this.lampFlicker = 0;

    // Update particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dtSec;
      if (p.life >= p.maxLife) {
        this.particles.splice(i, 1);
      } else {
        p.nx += p.vx * dtSec;
        p.ny += p.vy * dtSec;
        p.vy += 2.6 * dtSec;
        p.rot += p.vrot * dtSec;
      }
    }

    // Update drink animation progress right inside the live bar!
    let drinkT = 0;
    if (this.monkeyAnim.drinking) {
      drinkT = (now - this.monkeyAnim.drinkStart) / this.monkeyAnim.drinkDuration;
      if (drinkT >= 1) {
        this.monkeyAnim.drinking = false;
        this.setBeerCount(this.monkeyAnim.drinkTargetBeers);
        const cb = this.monkeyAnim.drinkOnDone;
        this.monkeyAnim.drinkOnDone = null;
        if (cb) cb();
        drinkT = 0;
      }
    }

    // Compute board transform under Squint zoom
    const easeZ = this.zoomT * this.zoomT * (3 - 2 * this.zoomT);
    const curScale = Math.pow(this.maxZoom, easeZ);
    const curBoardX = this.baseBoard.x + (this.width * 0.5 - this.baseBoard.x) * easeZ;
    const curBoardY = this.baseBoard.y + (this.height * 0.49 - this.baseBoard.y) * easeZ;
    const curBoardR = this.baseBoard.r * curScale;
    this.curBoard = { x: curBoardX, y: curBoardY, r: curBoardR, scale: curScale };

    // Smoothstep crossfade into the dedicated crisp high-res zoomed brick wall during Squint
    const rawZoomFade = Math.max(0, Math.min(1, (easeZ - 0.22) / 0.56));
    const zoomWallAlpha = rawZoomFade * rawZoomFade * (3 - 2 * rawZoomFade);

    // Progressive drunk camera roll, figure-8 drift, and breathing room-swim!
    const shakeX = this.shakeAmp > 0 ? (Math.random() - 0.5) * this.shakeAmp * 2 : 0;
    const shakeY = this.shakeAmp > 0 ? (Math.random() - 0.5) * this.shakeAmp * 2 : 0;
    const drunkMult = 1 + this.drunkSpike * 0.85;
    this.camRoll =
      (Math.sin(sec * 0.95) * lvl.cameraRoll + Math.cos(sec * 0.53) * (lvl.cameraRoll * 0.52)) * drunkMult;
    this.camDriftX =
      (Math.sin(sec * 0.82) * lvl.cameraDrift + Math.cos(sec * 1.41) * lvl.cameraDrift * 0.28) * drunkMult + shakeX;
    this.camDriftY =
      (Math.cos(sec * 1.05) * (lvl.cameraDrift * 0.72) + Math.sin(sec * 0.58) * lvl.cameraDrift * 0.24) * drunkMult +
      shakeY;

    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    ctx.fillStyle = '#090706';
    ctx.fillRect(0, 0, this.width, this.height);

    // Apply drunk camera transform around viewport center (with breathing room-swim zoom pulse!)
    const swimScale = 1 + Math.sin(sec * 1.32) * (lvl.roomSwim || 0) * drunkMult;
    const overscan = (1 + Math.abs(this.camRoll) * 1.05 + lvl.cameraDrift * 0.0038) * Math.max(1, swimScale);
    ctx.save();
    ctx.translate(
      this.width * 0.5 + this.camDriftX,
      this.height * 0.5 + this.camDriftY - this.hiccupOffset * 11
    );
    ctx.rotate(this.camRoll);
    ctx.scale(overscan, overscan);
    ctx.translate(-this.width * 0.5, -this.height * 0.5);

    // 2. Crowd-staged Low-Poly 3D Pub Background (smoothly crossfades as bar fills up!)
    const bgX = curBoardX + (this.imgRect.x - this.baseBoard.x) * curScale;
    const bgY = curBoardY + (this.imgRect.y - this.baseBoard.y) * curScale;
    const bgW = this.imgRect.w * curScale;
    const bgH = this.imgRect.h * curScale;

    if (zoomWallAlpha < 0.99) {
      const prevBg = this.bgImgs[this.prevCrowdStage];
      const curBg = this.bgImgs[this.crowdStage];
      if (this.crowdFade < 1 && prevBg && prevBg._ready) {
        ctx.drawImage(prevBg, bgX, bgY, bgW, bgH);
        if (curBg && curBg._ready) {
          ctx.save();
          ctx.globalAlpha = this.crowdFade;
          ctx.drawImage(curBg, bgX, bgY, bgW, bgH);
          ctx.restore();
        }
      } else if (curBg && curBg._ready) {
        ctx.drawImage(curBg, bgX, bgY, bgW, bgH);
      }
    }

    // 2b. Dedicated Crisp High-Res Close-Up Brick Wall during Squint (zero blurry upscaling!)
    if (zoomWallAlpha > 0.01 && this.zoomWallImg && this.zoomWallImg._ready) {
      const zScaleBoost = 0.94 + 0.06 * easeZ;
      const zW = this.zoomRect.w * zScaleBoost;
      const zH = this.zoomRect.h * zScaleBoost;
      const zX = this.width * 0.5 - zW * 0.5;
      const zY = this.height * 0.5 - zH * 0.5;
      ctx.save();
      ctx.globalAlpha = zoomWallAlpha;
      ctx.drawImage(this.zoomWallImg, zX, zY, zW, zH);
      ctx.restore();
    }

    if (easeZ < 0.75) {
      this._drawPubAmbiance(ctx, sec, 1 - easeZ * 1.2);
    }

    if (this.lampFlicker > 0.02) {
      ctx.fillStyle = `rgba(0, 0, 0, ${Math.abs(Math.sin(now * 0.09)) * this.lampFlicker * 0.35})`;
      ctx.fillRect(0, 0, this.width, this.height);
    }

    // 3. Crisp HiDPI Regulation Dartboard overlaid onto the brick wall
    const drawBoardSize = (this.boardCacheSize / this.boardCachePlayR) * curBoardR;
    ctx.drawImage(
      this.boardCache,
      curBoardX - drawBoardSize * 0.5,
      curBoardY - drawBoardSize * 0.5,
      drawBoardSize,
      drawBoardSize
    );

    // Stronger swimming twin double-vision ghost dartboards (really felt from SHOTS! -> Plastered!)
    const dv = Math.min(0.85, lvl.doubleVision + this.drunkSpike * 0.32 + this.hiccupOffset * 0.22);
    if (dv > 0.02) {
      const orbitPulse = 0.65 + 0.35 * Math.sin(sec * 0.9);
      const shiftX = Math.sin(sec * 1.65) * (6 + dv * 26) * (0.45 + easeZ * 0.7) * orbitPulse;
      const shiftY = Math.cos(sec * 1.25) * (3 + dv * 13) * (0.45 + easeZ * 0.7) * orbitPulse;
      ctx.save();
      ctx.globalAlpha = Math.min(0.46, dv * 0.52);
      ctx.drawImage(
        this.boardCache,
        curBoardX - drawBoardSize * 0.5 + shiftX,
        curBoardY - drawBoardSize * 0.5 + shiftY,
        drawBoardSize,
        drawBoardSize
      );
      ctx.globalAlpha = Math.min(0.32, dv * 0.32);
      ctx.drawImage(
        this.boardCache,
        curBoardX - drawBoardSize * 0.5 - shiftX * 0.8,
        curBoardY - drawBoardSize * 0.5 - shiftY * 0.75,
        drawBoardSize,
        drawBoardSize
      );
      ctx.restore();
    }

    // 4. Pinholes, Hot-Zone, Highlights, Coasters, Breakable Props, Hit Flash, Embedded Darts
    for (const p of this.pinholes) {
      const pt = this.boardToScreen(p.nx, p.ny);
      ctx.fillStyle = `rgba(0, 0, 0, ${p.alpha})`;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, Math.max(0.8, curBoardR * 0.01), 0, Math.PI * 2);
      ctx.fill();
    }

    if (this.hotZone.active) this._drawHotZone(ctx, curBoardX, curBoardY, curBoardR, now);
    if (this.highlights.length > 0) this._drawHighlights(ctx, curBoardX, curBoardY, curBoardR, now);
    if (this.showBullRings) {
      ctx.save();
      ctx.setLineDash([3, 4]);
      ctx.strokeStyle = 'rgba(232, 188, 102, 0.42)';
      ctx.lineWidth = Math.max(1, curBoardR * 0.008);
      for (const mm of [30, 60]) {
        ctx.beginPath();
        ctx.arc(curBoardX, curBoardY, (mm / BOARD_RADIUS_MM) * curBoardR, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    if (this.coasters.length > 0) this._drawCoasters(ctx, now);
    if (this.pinnedProps.length > 0) this._drawPinnedProps(ctx, now);

    if (this.hitFlash) {
      const t = (now - this.hitFlash.startTime) / this.hitFlash.duration;
      if (t >= 1) this.hitFlash = null;
      else this._drawHitFlash(ctx, curBoardX, curBoardY, curBoardR, this.hitFlash.hit, (1 - t) * (1 - t) * 0.58);
    }

    const sorted = [...this.embeddedDarts].sort((a, b) => a.ny - b.ny);
    for (const d of sorted) this._drawEmbeddedDart(ctx, d, now);

    // 5. WALKING ANIMAL PATRON (strolling edge-to-edge across the open wooden pub floor!)
    if (this.patronSystem.active) {
      this._drawCrossingPatron(ctx, this.patronSystem.active, easeZ);
    }

    // 6. Shatter / Foam / Brick particles
    this._drawParticles(ctx);

    // 7. Flying 3D dart + mid-flight pixel-accurate patron interception!
    if (this.flyingDart) {
      const f = this.flyingDart;
      const rawT = Math.min(1, (now - f.startTime) / f.duration);

      // Check pixel-exact patron collision mid-flight right as the dart crosses the walkway plane!
      let intercepted = null;
      if (f.checkPatron && this.patronSystem.active && !this.patronSystem.active.spooked && rawT >= 0.52 && rawT <= 0.88) {
        const dartPos = this._computeFlyingDartPos(f, rawT, easeZ);
        intercepted = this._hitTestPatronPixel(dartPos.x, dartPos.y, easeZ);
      }

      if (intercepted) {
        const cb = f.onLand;
        this.flyingDart = null;
        if (cb) cb(intercepted.nx, intercepted.ny, f.tiltAngle, now, intercepted);
      } else if (rawT >= 1) {
        const cb = f.onLand;
        this.flyingDart = null;
        if (cb) cb(f.targetNx, f.targetNy, f.tiltAngle, now, null);
      } else {
        this._drawFlyingDart(ctx, f, rawT, easeZ);
      }
    }

    // 8. Foreground Stack of 1..5 Pints on the Wooden Bar Rail + Live Animated Low-Poly Monkey!
    if (easeZ < 0.92) {
      this._drawForegroundPints(ctx, bgX, bgY, bgW, bgH, 1 - easeZ * 0.95, drinkT);
      this._drawAnimatedMonkey(ctx, bgX, bgY, bgW, bgH, now, sec, easeZ, drinkT);
    }

    // 9. Squint & Snap Crosshair Reticle (always above crossing patrons so you can see where you're aiming!)
    if (this.aimState.visible && !this.flyingDart) {
      this._drawSquintReticle(ctx);
    }

    ctx.restore(); // End drunk camera transform

    // 10. Subtle Squint vignette & Plastered warm edge haze
    if (easeZ > 0.05) {
      const sqVig = ctx.createRadialGradient(
        this.width * 0.5,
        this.height * 0.49,
        Math.min(this.width, this.height) * 0.34,
        this.width * 0.5,
        this.height * 0.5,
        Math.max(this.width, this.height) * 0.72
      );
      sqVig.addColorStop(0, 'rgba(0, 0, 0, 0)');
      sqVig.addColorStop(1, `rgba(6, 5, 4, ${easeZ * 0.56})`);
      ctx.fillStyle = sqVig;
      ctx.fillRect(0, 0, this.width, this.height);
    }

    if (dv > 0.08) {
      const haze = ctx.createRadialGradient(
        this.width * 0.5,
        this.height * 0.48,
        this.width * (0.28 - dv * 0.1),
        this.width * 0.5,
        this.height * 0.5,
        Math.max(this.width, this.height) * 0.68
      );
      haze.addColorStop(0, 'rgba(220, 145, 45, 0)');
      haze.addColorStop(0.7, `rgba(180, 96, 22, ${dv * 0.18})`);
      haze.addColorStop(1, `rgba(128, 42, 12, ${Math.min(0.55, dv * 0.44)})`);
      ctx.fillStyle = haze;
      ctx.fillRect(0, 0, this.width, this.height);
    }

    // Golden-amber buzz kick flash right when slamming Round III SHOTS! or spilling a drink
    if (this.shotFlash > 0.02) {
      const sGlow = ctx.createRadialGradient(
        this.width * 0.5,
        this.height * 0.5,
        this.width * 0.08,
        this.width * 0.5,
        this.height * 0.5,
        Math.max(this.width, this.height) * 0.72
      );
      sGlow.addColorStop(0, `rgba(255, 212, 112, ${this.shotFlash * 0.22})`);
      sGlow.addColorStop(1, `rgba(210, 108, 22, ${this.shotFlash * 0.46})`);
      ctx.fillStyle = sGlow;
      ctx.fillRect(0, 0, this.width, this.height);
    }

    // 11. Unified indie pub color-grade + subtle cached film grain (ties backdrop, dartboard, patrons & monkey into one world)
    ctx.fillStyle = 'rgba(255, 186, 98, 0.032)';
    ctx.fillRect(0, 0, this.width, this.height);

    const frameVig = ctx.createRadialGradient(
      this.width * 0.5,
      this.height * 0.46,
      Math.min(this.width, this.height) * 0.36,
      this.width * 0.5,
      this.height * 0.5,
      Math.max(this.width, this.height) * 0.78
    );
    frameVig.addColorStop(0, 'rgba(0, 0, 0, 0)');
    frameVig.addColorStop(1, 'rgba(12, 6, 3, 0.24)');
    ctx.fillStyle = frameVig;
    ctx.fillRect(0, 0, this.width, this.height);

    if (this.filmGrainPattern) {
      ctx.save();
      ctx.globalAlpha = 0.22;
      ctx.fillStyle = this.filmGrainPattern;
      ctx.fillRect(0, 0, this.width, this.height);
      ctx.restore();
    }

    ctx.restore();
  }

  /**
   * Draw an animated full-res low-poly animal patron walking naturally edge-to-edge
   * across the open wooden pub floor (passing behind the foreground monkey & bar rail on the left).
   */
  _drawCrossingPatron(ctx, p, easeZ) {
    const L = this._getPatronLayout(p, easeZ);
    if (!L) return;

    ctx.save();

    // 1. Grounded floor contact shadow under the patron's feet (visible in wide bar view)
    if (easeZ < 0.72) {
      ctx.save();
      ctx.globalAlpha = (1 - easeZ * 1.3) * 0.52;
      ctx.fillStyle = '#090604';
      ctx.beginPath();
      ctx.ellipse(
        L.footPt.x,
        L.footPt.y + L.drawH * 0.01,
        L.drawW * 0.34,
        Math.max(3, L.drawH * 0.04),
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();
      ctx.restore();
    }

    // 2. Soft depth shadow cast onto the dartboard wall when zoomed in and crossing the board
    if (easeZ > 0.15 && Math.abs(p.xNorm) < 2.2) {
      const boardPt = this.boardToScreen(p.xNorm, 0.2);
      ctx.save();
      ctx.globalAlpha = easeZ * 0.24;
      const castGrad = ctx.createRadialGradient(
        boardPt.x,
        boardPt.y,
        this.curBoard.r * 0.15,
        boardPt.x,
        boardPt.y,
        this.curBoard.r * 1.15
      );
      castGrad.addColorStop(0, 'rgba(6, 4, 3, 0.9)');
      castGrad.addColorStop(1, 'rgba(6, 4, 3, 0)');
      ctx.fillStyle = castGrad;
      ctx.fillRect(
        this.curBoard.x - this.curBoard.r * 1.5,
        this.curBoard.y - this.curBoard.r * 1.5,
        this.curBoard.r * 3.0,
        this.curBoard.r * 3.0
      );
      ctx.restore();
    }

    // 3. Draw full-res warm-pub-lit walking patron anchored firmly at their feet
    ctx.translate(L.tx, L.ty);
    ctx.scale(L.sx, L.sy);
    ctx.rotate(L.rot);

    ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
    ctx.shadowBlur = Math.max(6, L.drawH * 0.02);
    ctx.drawImage(L.sprite, -L.drawW * 0.5, -L.drawH * 0.93, L.drawW, L.drawH);

    ctx.restore();
  }

  /**
   * Draw the foreground low-poly monkey with escalating drunk physicality right inside the bar:
   * - Escalating drunken lean, woozy sway, hiccup jumps, and orbiting dizzy stars at Rounds IV-V
   * - Snappy coil on Squint, forward lunge on Snap, ecstatic howl bounce on Bullseye
   * - Smooth pint chug OR punchy head-back Round III shot slam!
   */
  _drawAnimatedMonkey(ctx, bgX, bgY, bgW, bgH, now, sec, easeZ, drinkT) {
    const lvl = this.beerLevel;
    const isThrowing = now < this.monkeyAnim.throwUntil;
    const isHowling = now < this.monkeyAnim.howlUntil;
    const isDrinking = drinkT > 0;

    // Anchor monkey cleanly flush to the lower-left foreground wooden bar edge
    const baseSize = Math.min(this.width * 0.72, bgW * 0.62);
    const anchorX = this.width * 0.28;
    const anchorY = this.height - baseSize * 0.36;

    // Escalating organic breathing + noticeably heavier drunk leaning & swaying!
    const drunkTier = Math.max(0, lvl.beers - 1); // 0..4
    const breathScaleY = 1 + Math.sin(sec * 2.15) * (0.012 + drunkTier * 0.005);
    const drunkSwayX =
      Math.sin(sec * (1.25 + drunkTier * 0.14)) * (2.5 + drunkTier * 5.2) +
      Math.cos(sec * 0.72) * drunkTier * 2.4;
    const drunkSwayY = Math.abs(Math.sin(sec * 1.1)) * drunkTier * 2.2;
    const drunkRot =
      Math.sin(sec * (1.08 + drunkTier * 0.12)) * (0.012 + drunkTier * 0.036) +
      Math.cos(sec * 0.65) * (drunkTier * 0.014);

    let img = this.monkeyImgs.aim;
    let dx = drunkSwayX;
    let dy = drunkSwayY - this.hiccupOffset * 13;
    let rot = drunkRot + this.hiccupOffset * 0.07;
    let sx = 1;
    let sy = breathScaleY;
    let alpha = Math.max(0, 1 - easeZ * 1.15);

    if (isDrinking) {
      const isShot = this.monkeyAnim.drinkIsShot;
      const lift =
        drinkT < 0.16
          ? drinkT / 0.16
          : drinkT < 0.82
            ? 1
            : Math.max(0, 1 - (drinkT - 0.82) / 0.18);
      const easeLift = lift * lift * (3 - 2 * lift);

      if (drinkT >= 0.12 && drinkT <= 0.86) {
        img =
          isShot && this.monkeyImgs.shot && this.monkeyImgs.shot._ready
            ? this.monkeyImgs.shot
            : this.monkeyImgs.drink;
      }
      if (isShot) {
        // Punchy head-back shot slam!
        const slamKick = drinkT > 0.55 && drinkT < 0.78 ? Math.sin(((drinkT - 0.55) / 0.23) * Math.PI) : 0;
        dx += easeLift * bgW * 0.14;
        dy += -easeLift * bgH * 0.055 + slamKick * 12;
        rot += -easeLift * 0.15 + slamKick * 0.12;
        sx = 1 + easeLift * 0.17;
        sy = 1 + easeLift * 0.17 - slamKick * 0.06;
      } else {
        const gulpBounce = drinkT > 0.2 && drinkT < 0.8 ? Math.sin((drinkT - 0.2) * Math.PI * 6) : 0;
        dx += easeLift * bgW * 0.12;
        dy += -easeLift * bgH * 0.035 + gulpBounce * 5;
        rot += -easeLift * 0.07 + gulpBounce * 0.05;
        sx = 1 + easeLift * 0.14;
        sy = 1 + easeLift * 0.14 - gulpBounce * 0.025;
      }
      alpha = 1;
    } else if (isHowling) {
      // Ecstatic bullseye howl bounce!
      img = this.monkeyImgs.throw;
      const ht = Math.min(1, (now - this.monkeyAnim.howlStart) / 850);
      const cheerHop = Math.abs(Math.sin(ht * Math.PI * 3)) * 14 * (1 - ht * 0.4);
      dy -= cheerHop;
      rot += Math.sin(ht * Math.PI * 6) * 0.08 * (1 - ht * 0.4);
      sx = 1 + (1 - ht) * 0.04;
      sy = 1 + (1 - ht) * 0.05;
    } else if (isThrowing) {
      img = this.monkeyImgs.throw;
      const tt = Math.min(1, (now - this.monkeyAnim.throwStart) / 380);
      const lunge = Math.sin(Math.min(1, tt * 1.8) * Math.PI);
      dx += lunge * 14;
      dy -= lunge * 8;
      rot += lunge * 0.075;
    } else if (this.monkeyAnim.squintCoil > 0.01) {
      // Coil back slightly as you press & hold to Squint
      const c = this.monkeyAnim.squintCoil;
      dx -= c * 11;
      dy += c * 5;
      rot -= c * 0.055;
    }

    if (!img || !img._ready || alpha <= 0.02) return;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(anchorX + dx, anchorY + dy);
    ctx.rotate(rot);
    ctx.scale(sx, sy);

    // Subtle warm pub rim-shadow grounding the monkey onto the foreground bar
    ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 6;
    ctx.drawImage(img, -baseSize * 0.48, -baseSize * 0.62, baseSize, baseSize);
    ctx.shadowBlur = 0;

    // Live fizzy foam bubbles / golden shot sparks rising while monkey drinks!
    if (isDrinking && drinkT > 0.18 && drinkT < 0.84) {
      const sparkCount = this.monkeyAnim.drinkIsShot ? 12 : 8;
      for (let i = 0; i < sparkCount; i++) {
        const bp = (drinkT * 2.5 + i * 0.14) % 1;
        const bx = baseSize * 0.16 + Math.sin(sec * 8 + i * 2) * 18;
        const by = -baseSize * 0.18 - bp * baseSize * 0.32;
        ctx.globalAlpha = Math.sin(bp * Math.PI) * 0.82;
        ctx.strokeStyle = this.monkeyAnim.drinkIsShot ? '#ffd46b' : '#fff2d2';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(bx, by, 2.2 + (i % 3) * 1.5, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // Floating dizzy bubbles starting at Round III (SHOTS!) + orbiting golden dizzy stars at Rounds IV-V!
    if (!isDrinking && lvl.beers >= 3) {
      const bubbleCount = lvl.beers >= 5 ? 5 : lvl.beers === 4 ? 4 : 2;
      for (let i = 0; i < bubbleCount; i++) {
        const p = (sec * 0.58 + i * (1 / bubbleCount)) % 1;
        const bx = -baseSize * 0.04 + Math.sin(sec * 2.8 + i * 2.1) * (14 + drunkTier * 4);
        const by = -baseSize * 0.54 - p * 36;
        ctx.globalAlpha = alpha * Math.sin(p * Math.PI) * 0.65;
        ctx.strokeStyle = '#f8e6bd';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(bx, by, 2.8 + (i % 3) * 1.5, 0, Math.PI * 2);
        ctx.stroke();
      }

      if (lvl.beers >= 4) {
        const starCount = lvl.beers === 5 ? 4 : 3;
        const orbitRx = baseSize * (lvl.beers === 5 ? 0.24 : 0.19);
        const orbitRy = baseSize * 0.055;
        const orbitCy = -baseSize * 0.56;
        for (let i = 0; i < starCount; i++) {
          const a = sec * (lvl.beers === 5 ? 3.4 : 2.5) + (i / starCount) * Math.PI * 2;
          const stx = -baseSize * 0.05 + Math.cos(a) * orbitRx;
          const sty = orbitCy + Math.sin(a) * orbitRy;
          const depthScale = 0.72 + 0.35 * (Math.sin(a) * 0.5 + 0.5);
          const sr = (lvl.beers === 5 ? 5.6 : 4.6) * depthScale;
          ctx.save();
          ctx.globalAlpha = alpha * (0.45 + 0.5 * (Math.sin(a) * 0.5 + 0.5));
          ctx.translate(stx, sty);
          ctx.rotate(sec * 2.6 + i);
          ctx.fillStyle = i % 2 === 0 ? '#ffe184' : '#fff4cf';
          ctx.beginPath();
          for (let k = 0; k < 8; k++) {
            const ka = (k * Math.PI) / 4;
            const kr = k % 2 === 0 ? sr : sr * 0.38;
            const px = Math.cos(ka) * kr;
            const py = Math.sin(ka) * kr;
            if (k === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }
    }

    ctx.restore();
  }

  /**
   * Draw the monkey's growing night tab on the foreground wooden ledge:
   * Pint 1 -> Pint 2 -> Round III SHOT GLASS -> Pint 3 -> Pint 4!
   */
  _drawForegroundPints(ctx, bgX, bgY, bgW, bgH, alpha, drinkT) {
    if (alpha <= 0.02) return;
    const total = this.monkeyAnim.drinking ? this.monkeyAnim.drinkTargetBeers : this.beerCount;
    const scale = Math.min(0.95, this.width / 390);
    const rightX = this.width - 36 * scale;
    const baseY = this.height * 0.922;
    const spacing = Math.min(36 * scale, (this.width * 0.44) / Math.max(1, total - 0.35));
    const pintH = 58 * scale;

    ctx.save();
    ctx.globalAlpha = alpha;
    for (let i = 0; i < total; i++) {
      const isNewest = i === total - 1;
      // Hide newest glass from bar ledge while monkey has it lifted to its mouth!
      if (isNewest && drinkT > 0.12 && drinkT < 0.86) continue;

      const isShotSlot = i === 2; // Round III = Shots Round!
      const px = rightX - (total - 1 - i) * spacing;
      const py = baseY - (total - 1 - i) * (5 * scale);
      const sprite = isShotSlot
        ? isNewest
          ? this.shotImgs.full
          : this.shotImgs.empty
        : isNewest
          ? this.pintImgs.full
          : this.pintImgs.empty;

      if (sprite && sprite._ready) {
        const aspect = sprite.naturalWidth / sprite.naturalHeight;
        const baseH = isShotSlot ? pintH * 0.56 : pintH;
        const drawH = isNewest ? baseH * 1.06 : baseH * 0.98;
        const drawW = drawH * aspect;

        // Grounded warm pub contact shadow on the wooden bar ledge
        ctx.save();
        ctx.fillStyle = 'rgba(10, 5, 2, 0.48)';
        ctx.beginPath();
        ctx.ellipse(px - 2 * scale, py + 1.5 * scale, drawW * 0.46, 4.2 * scale, 0, 0, Math.PI * 2);
        ctx.fill();

        // Draw chunky faceted low-poly 3D pint or shot glass resting cleanly on the ledge
        ctx.shadowColor = 'rgba(0, 0, 0, 0.34)';
        ctx.shadowBlur = 6 * scale;
        ctx.shadowOffsetY = 2 * scale;
        ctx.drawImage(sprite, px - drawW * 0.5, py - drawH + 3 * scale, drawW, drawH);
        ctx.restore();
      }
    }
    ctx.restore();
  }

  _drawPubAmbiance(ctx, sec, alpha) {
    if (alpha <= 0.02) return;
    ctx.save();
    for (const m of this.motes) {
      const x = ((m.x + Math.sin(sec * 0.6 + m.phase) * 0.025 + 1) % 1) * this.width;
      const y = ((m.y + sec * m.speed) % 1) * this.height * 0.78;
      const twinkle = 0.25 + 0.45 * Math.abs(Math.sin(sec * 2.1 + m.phase));
      ctx.fillStyle = this.theme.ambientLights[Math.floor(m.phase) % this.theme.ambientLights.length];
      ctx.globalAlpha = alpha * twinkle * 0.36;
      ctx.beginPath();
      ctx.arc(x, y, m.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawHotZone(ctx, cx, cy, R, now) {
    const a = this.hotZone.angle;
    const pulse = 0.75 + 0.25 * Math.sin(now * 0.008);
    ctx.save();
    for (const offset of [-1, 1]) {
      const a0 = a + (offset - 0.5) * SECTOR_ANGLE;
      const a1 = a0 + SECTOR_ANGLE;
      this._drawArcBand(ctx, cx, cy, R * RADII.OUTER_BULL, R * RADII.DOUBLE_OUTER, a0, a1, `rgba(255, 200, 96, ${0.15 * pulse})`);
    }
    const c0 = a - SECTOR_ANGLE * 0.5;
    const c1 = a + SECTOR_ANGLE * 0.5;
    this._drawArcBand(ctx, cx, cy, R * RADII.OUTER_BULL, R * RADII.DOUBLE_OUTER, c0, c1, `rgba(255, 212, 112, ${0.34 * pulse})`);
    ctx.beginPath();
    ctx.arc(cx, cy, R * RADII.DOUBLE_OUTER, c0, c1);
    ctx.arc(cx, cy, R * RADII.OUTER_BULL, c1, c0, true);
    ctx.closePath();
    ctx.strokeStyle = `rgba(255, 232, 168, ${0.85 * pulse})`;
    ctx.lineWidth = Math.max(1.5, R * 0.014);
    ctx.stroke();

    if (R > 42) {
      const lx = cx + Math.cos(a) * R * 0.78;
      const ly = cy + Math.sin(a) * R * 0.78;
      ctx.font = `700 ${Math.max(11, Math.round(R * 0.12))}px 'JetBrains Mono', monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(0, 0, 0, 0.75)';
      ctx.fillText('3×', lx, ly + 1);
      ctx.fillStyle = '#fff1c4';
      ctx.fillText('3×', lx, ly);
    }
    ctx.restore();
  }

  _drawPinnedProps(ctx, now) {
    const R = this.curBoard.r;
    const kind = this.theme.propKind;
    const pulse = 0.5 + 0.5 * Math.sin(now * 0.006);

    for (const p of this.pinnedProps) {
      if (p.smashed) continue;
      const pt = this.boardToScreen(p.nx, p.ny);
      const pr = Math.max(5.5, p.hitRadius * R * 0.78);

      ctx.save();
      ctx.translate(pt.x, pt.y);

      ctx.beginPath();
      ctx.arc(0, 0, pr * (1.28 + pulse * 0.14), 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255, 230, 158, ${0.42 + pulse * 0.3})`;
      ctx.lineWidth = Math.max(1.2, pr * 0.12);
      ctx.stroke();

      ctx.fillStyle = 'rgba(0, 0, 0, 0.48)';
      ctx.beginPath();
      ctx.arc(-pr * 0.18, pr * 0.24, pr, 0, Math.PI * 2);
      ctx.fill();

      if (kind === 'ornament') {
        ctx.fillStyle = '#d6b15e';
        ctx.fillRect(-pr * 0.28, -pr * 1.18, pr * 0.56, pr * 0.34);

        const grad = ctx.createRadialGradient(-pr * 0.28, -pr * 0.3, pr * 0.12, 0, 0, pr);
        grad.addColorStop(0, '#fff2d6');
        grad.addColorStop(0.28, p.color);
        grad.addColorStop(1, '#3a1010');
        ctx.fillStyle = grad;
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
          const x = Math.cos(a) * pr;
          const y = Math.sin(a) * pr;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 240, 210, 0.55)';
        ctx.lineWidth = 1;
        ctx.stroke();
      } else if (kind === 'star') {
        ctx.fillStyle = '#f2ce74';
        ctx.beginPath();
        for (let i = 0; i < 10; i++) {
          const a = -Math.PI / 2 + (i * Math.PI) / 5;
          const rad = i % 2 === 0 ? pr * 1.15 : pr * 0.52;
          const x = Math.cos(a) * rad;
          const y = Math.sin(a) * rad;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#fff5d1';
        ctx.lineWidth = 1.1;
        ctx.stroke();
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * Math.PI * 2;
          const rad = i % 2 === 0 ? pr * 1.06 : pr * 0.88;
          const x = Math.cos(a) * rad;
          const y = Math.sin(a) * rad;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 242, 210, 0.7)';
        ctx.lineWidth = 1.1;
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  _drawCoasters(ctx, now) {
    const R = this.curBoard.r;
    const pulse = 0.5 + 0.5 * Math.sin(now * 0.005);

    for (const c of this.coasters) {
      const pt = this.boardToScreen(c.nx, c.ny);
      const cr = Math.max(6, c.hitRadius * R * 0.86);

      ctx.save();
      ctx.translate(pt.x, pt.y);

      ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
      ctx.beginPath();
      ctx.arc(-cr * 0.12, cr * 0.18, cr, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = c.spilled ? '#4b2321' : '#8c2623';
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
        const x = Math.cos(a) * cr;
        const y = Math.sin(a) * cr;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = `rgba(246, 224, 186, ${0.58 + pulse * 0.25})`;
      ctx.lineWidth = Math.max(1.1, cr * 0.1);
      ctx.stroke();

      if (cr >= 11) {
        ctx.font = `700 ${Math.max(7, Math.round(cr * 0.46))}px 'JetBrains Mono', monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#f8ecd5';
        ctx.fillText(c.spilled ? '✕' : 'SIP', 0, 0.5);
      }
      ctx.restore();
    }
  }

  _drawHighlights(ctx, cx, cy, R, now) {
    const pulse = 0.5 + 0.5 * Math.sin(now * 0.0046);
    ctx.save();
    for (const t of this.highlights) {
      ctx.beginPath();
      if (t.type === 'bull' || t.number === 25) {
        const rr = t.innerOnly || t.mult === 2 ? R * RADII.INNER_BULL : R * RADII.OUTER_BULL;
        ctx.arc(cx, cy, rr, 0, Math.PI * 2);
      } else {
        const idx = SECTORS.indexOf(t.number);
        if (idx === -1) continue;
        const a0 = -Math.PI / 2 + (idx - 0.5) * SECTOR_ANGLE;
        const a1 = a0 + SECTOR_ANGLE;
        let rIn = R * RADII.OUTER_BULL;
        let rOut = R * RADII.DOUBLE_OUTER;
        if (t.type === 'bed') {
          if (t.mult === 3) {
            rIn = R * RADII.TREBLE_INNER;
            rOut = R * RADII.TREBLE_OUTER;
          } else if (t.mult === 2) {
            rIn = R * RADII.DOUBLE_INNER;
            rOut = R * RADII.DOUBLE_OUTER;
          } else {
            rIn = R * RADII.OUTER_BULL;
            rOut = R * RADII.DOUBLE_INNER;
          }
        }
        ctx.arc(cx, cy, rOut, a0, a1);
        ctx.arc(cx, cy, rIn, a1, a0, true);
        ctx.closePath();
      }
      ctx.fillStyle = `rgba(226, 178, 98, ${0.22 + pulse * 0.14})`;
      ctx.fill();
      ctx.strokeStyle = `rgba(255, 224, 158, ${0.72 + pulse * 0.25})`;
      ctx.lineWidth = Math.max(1.4, R * 0.012);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawHitFlash(ctx, cx, cy, R, hit, alpha) {
    ctx.save();
    ctx.beginPath();
    if (hit.number === 25) {
      ctx.arc(cx, cy, R * (hit.mult === 2 ? RADII.INNER_BULL : RADII.OUTER_BULL), 0, Math.PI * 2);
    } else {
      const idx = SECTORS.indexOf(hit.number);
      if (idx === -1) {
        ctx.restore();
        return;
      }
      const a0 = -Math.PI / 2 + (idx - 0.5) * SECTOR_ANGLE;
      const a1 = a0 + SECTOR_ANGLE;
      let rIn = R * RADII.OUTER_BULL;
      let rOut = R * RADII.DOUBLE_OUTER;
      if (hit.mult === 3) {
        rIn = R * RADII.TREBLE_INNER;
        rOut = R * RADII.TREBLE_OUTER;
      } else if (hit.mult === 2) {
        rIn = R * RADII.DOUBLE_INNER;
        rOut = R * RADII.DOUBLE_OUTER;
      } else if (hit.ring === 'inner-single') {
        rIn = R * RADII.OUTER_BULL;
        rOut = R * RADII.TREBLE_INNER;
      } else {
        rIn = R * RADII.TREBLE_OUTER;
        rOut = R * RADII.DOUBLE_INNER;
      }
      ctx.arc(cx, cy, rOut, a0, a1);
      ctx.arc(cx, cy, rIn, a1, a0, true);
      ctx.closePath();
    }
    ctx.fillStyle = `rgba(255, 244, 212, ${alpha})`;
    ctx.fill();
    ctx.restore();
  }

  _drawEmbeddedDart(ctx, dart, now) {
    const pt = this.boardToScreen(dart.nx, dart.ny);
    const s = Math.max(0.28, this.curBoard.r * 0.0052);
    const age = Math.max(0, (now - dart.landTime) / 1000);
    const wobble = age < 0.42 ? Math.exp(-11 * age) * Math.sin(48 * age) * 0.1 : 0;
    const angle = -Math.PI / 2 + dart.tiltAngle + dart.nx * 0.14 + wobble;

    ctx.save();
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.lineWidth = 4 * s;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
    ctx.lineTo(pt.x + Math.cos(angle) * 32 * s - 9 * s, pt.y + Math.sin(angle) * 32 * s + 18 * s);
    ctx.stroke();

    ctx.fillStyle = 'rgba(0, 0, 0, 0.85)';
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 2.2 * s, 0, Math.PI * 2);
    ctx.fill();

    ctx.translate(pt.x, pt.y);
    ctx.rotate(angle);

    ctx.strokeStyle = '#d4d0c8';
    ctx.lineWidth = 1.8 * s;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(10 * s, 0);
    ctx.stroke();

    ctx.fillStyle = '#e5be6a';
    ctx.beginPath();
    ctx.moveTo(9 * s, -1.6 * s);
    ctx.lineTo(14 * s, -3.5 * s);
    ctx.lineTo(31 * s, -3.0 * s);
    ctx.lineTo(34 * s, 0);
    ctx.lineTo(9 * s, 0);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#9c732d';
    ctx.beginPath();
    ctx.moveTo(9 * s, 0);
    ctx.lineTo(34 * s, 0);
    ctx.lineTo(31 * s, 3.0 * s);
    ctx.lineTo(14 * s, 3.5 * s);
    ctx.lineTo(9 * s, 1.6 * s);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#26221e';
    ctx.lineWidth = 2.5 * s;
    ctx.beginPath();
    ctx.moveTo(34 * s, 0);
    ctx.lineTo(48 * s, 0);
    ctx.stroke();

    ctx.fillStyle = this.theme.flightPrimary;
    ctx.beginPath();
    ctx.moveTo(42 * s, -1 * s);
    ctx.lineTo(50 * s, -9.8 * s);
    ctx.lineTo(62 * s, -7.8 * s);
    ctx.lineTo(60 * s, -1 * s);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = this.theme.flightSecondary;
    ctx.beginPath();
    ctx.moveTo(42 * s, 1 * s);
    ctx.lineTo(50 * s, 9.8 * s);
    ctx.lineTo(62 * s, 7.8 * s);
    ctx.lineTo(60 * s, 1 * s);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  _computeFlyingDartPos(f, u, easeZ = 1) {
    const targetPt = this.boardToScreen(f.targetNx, f.targetNy);
    const wideStartX = this.width * 0.43;
    const wideStartY = this.height * 0.66;
    const zoomStartX = Math.min(targetPt.x - 28, this.width * 0.36);
    const zoomStartY = this.height * 1.04;
    const zBlend = Math.max(easeZ, f.launchZoom || 0);
    const startX = wideStartX + (zoomStartX - wideStartX) * zBlend;
    const startY = wideStartY + (zoomStartY - wideStartY) * zBlend;
    const arcHeight = Math.min(this.width, this.height) * (0.12 + 0.045 * zBlend);
    const z = 1 - Math.pow(1 - u, 1.48);
    return {
      z,
      x: startX + (targetPt.x - startX) * z,
      y: startY + (targetPt.y - startY) * z - Math.sin(u * Math.PI) * arcHeight,
      targetPt,
    };
  }

  _drawFlyingDart(ctx, f, t, easeZ = 1) {
    const cur = this._computeFlyingDartPos(f, t, easeZ);
    const prev = this._computeFlyingDartPos(f, Math.max(0, t - 0.04), easeZ);
    const tailPrev = this._computeFlyingDartPos(f, Math.max(0, t - 0.14), easeZ);
    const targetPt = cur.targetPt;

    // Exact tangent angle for the tail (dart tip at 0,0; flights extend along +X)
    const vx = cur.x - prev.x;
    const vy = cur.y - prev.y;
    const velTailAngle = Math.atan2(-vy, -vx);
    const endAngle = -Math.PI / 2 + f.tiltAngle + f.targetNx * 0.14;

    // Shortest-angle wrap so the dart smoothly pitches nose-down along the parabola and NEVER flips backwards
    const shortestDiff = Math.atan2(
      Math.sin(endAngle - velTailAngle),
      Math.cos(endAngle - velTailAngle)
    );
    const settleT = Math.max(0, (t - 0.58) / 0.42);
    const settleEase = settleT * settleT * (3 - 2 * settleT);
    const angle = velTailAngle + shortestDiff * settleEase;

    // True perspective depth shrink -> arrives at exact embedded dart scale at t = 1
    const baseS = Math.max(0.28, this.curBoard.r * 0.0052);
    const perspScale = 1 / (0.42 + cur.z * 0.58);
    const s = baseS * perspScale;
    // Slight length foreshortening while close to the camera (looking slightly from behind the flights)
    const lenScale = 0.66 + 0.34 * cur.z;

    ctx.save();

    // 1. Subtle translucent air-streak trail following the parabolic arc
    if (t > 0.06 && t < 0.96) {
      const trailGrad = ctx.createLinearGradient(cur.x, cur.y, tailPrev.x, tailPrev.y);
      trailGrad.addColorStop(0, `rgba(255, 242, 214, ${0.28 * (1 - t * 0.55)})`);
      trailGrad.addColorStop(1, 'rgba(255, 242, 214, 0)');
      ctx.strokeStyle = trailGrad;
      ctx.lineWidth = Math.max(1.5, 4.5 * s);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cur.x + Math.cos(angle) * 28 * s * lenScale, cur.y + Math.sin(angle) * 28 * s * lenScale);
      ctx.lineTo(tailPrev.x, tailPrev.y);
      ctx.stroke();
    }

    // 2. Approaching contact shadow on the dartboard surface as dart nears impact
    const shadowAlpha = Math.max(0, (cur.z - 0.25) / 0.75) * 0.42;
    if (shadowAlpha > 0.02) {
      const dist = 1 - cur.z;
      ctx.fillStyle = `rgba(0, 0, 0, ${shadowAlpha})`;
      ctx.beginPath();
      ctx.ellipse(
        targetPt.x - dist * 16,
        targetPt.y + dist * 24,
        (9.5 - cur.z * 5) * Math.max(0.45, baseS),
        (4.2 - cur.z * 2) * Math.max(0.45, baseS),
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();
    }

    // 3. Foreshortened 3D dart body (tip at 0,0 -> barrel -> shaft -> 4-fin flights)
    ctx.translate(cur.x, cur.y);
    ctx.rotate(angle);

    // Steel needle point
    ctx.strokeStyle = '#e0dcd4';
    ctx.lineWidth = 1.9 * s;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(10 * s * lenScale, 0);
    ctx.stroke();

    // Two-tone brass low-poly barrel (matches embedded dart)
    ctx.fillStyle = '#e5be6a';
    ctx.beginPath();
    ctx.moveTo(9 * s * lenScale, -1.6 * s);
    ctx.lineTo(14 * s * lenScale, -3.5 * s);
    ctx.lineTo(31 * s * lenScale, -3.0 * s);
    ctx.lineTo(34 * s * lenScale, 0);
    ctx.lineTo(9 * s * lenScale, 0);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#9c732d';
    ctx.beginPath();
    ctx.moveTo(9 * s * lenScale, 0);
    ctx.lineTo(34 * s * lenScale, 0);
    ctx.lineTo(31 * s * lenScale, 3.0 * s);
    ctx.lineTo(14 * s * lenScale, 3.5 * s);
    ctx.lineTo(9 * s * lenScale, 1.6 * s);
    ctx.closePath();
    ctx.fill();

    // Dark shaft
    ctx.strokeStyle = '#26221e';
    ctx.lineWidth = 2.5 * s;
    ctx.beginPath();
    ctx.moveTo(34 * s * lenScale, 0);
    ctx.lineTo(48 * s * lenScale, 0);
    ctx.stroke();

    // Flights (slightly fuller cross-fin look from behind near release, matching embedded profile on land)
    const finSpread = 9.8 + (1 - cur.z) * 2.2;
    ctx.fillStyle = this.theme.flightPrimary;
    ctx.beginPath();
    ctx.moveTo(42 * s * lenScale, -0.8 * s);
    ctx.lineTo(50 * s * lenScale, -finSpread * s);
    ctx.lineTo(62 * s * lenScale, -(finSpread - 2.0) * s);
    ctx.lineTo(60 * s * lenScale, -0.8 * s);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = this.theme.flightSecondary;
    ctx.beginPath();
    ctx.moveTo(42 * s * lenScale, 0.8 * s);
    ctx.lineTo(50 * s * lenScale, finSpread * s);
    ctx.lineTo(62 * s * lenScale, (finSpread - 2.0) * s);
    ctx.lineTo(60 * s * lenScale, 0.8 * s);
    ctx.closePath();
    ctx.fill();

    // Subtle center spine fin catching warm pub light during flight
    if (cur.z < 0.88) {
      ctx.strokeStyle = 'rgba(255, 244, 218, 0.45)';
      ctx.lineWidth = 1.4 * s;
      ctx.beginPath();
      ctx.moveTo(44 * s * lenScale, 0);
      ctx.lineTo(61 * s * lenScale, 0);
      ctx.stroke();
    }

    ctx.restore();
  }

  _drawParticles(ctx) {
    if (this.particles.length === 0) return;
    const R = this.curBoard.r;
    ctx.save();
    for (const p of this.particles) {
      const pt = this.boardToScreen(p.nx, p.ny);
      const alpha = Math.max(0, 1 - p.life / p.maxLife);
      const sz = Math.max(2, p.size * R);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;

      if (p.kind === 'foam') {
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, sz * 0.85, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.save();
        ctx.translate(pt.x, pt.y);
        ctx.rotate(p.rot);
        ctx.beginPath();
        ctx.moveTo(0, -sz);
        ctx.lineTo(sz * 0.85, sz * 0.65);
        ctx.lineTo(-sz * 0.85, sz * 0.65);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }
    ctx.restore();
  }

  _drawSquintReticle(ctx) {
    const pt = this.boardToScreen(this.aimState.nx, this.aimState.ny);
    const baseR = Math.max(10, Math.min(18, this.curBoard.r * 0.095));
    const charge = this.aimState.chargeProgress;
    const locked = charge >= 0.85 && this.aimState.fatigue < 0.35;
    const outerR = baseR * (1.85 - charge * 0.85);

    ctx.save();
    ctx.translate(pt.x, pt.y);

    ctx.beginPath();
    ctx.arc(0, 0, baseR, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.62)';
    ctx.lineWidth = 3.2;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, baseR, 0, Math.PI * 2);
    ctx.strokeStyle = locked
      ? '#ffe399'
      : this.aimState.fatigue > 0.35
        ? 'rgba(224, 100, 94, 0.9)'
        : 'rgba(239, 232, 219, 0.82)';
    ctx.lineWidth = locked ? 2.3 : 1.6;
    ctx.stroke();

    if (this.aimState.charging && charge < 0.98) {
      ctx.beginPath();
      ctx.arc(0, 0, outerR, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(226, 178, 98, 0.68)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.arc(0, 0, 2.3, 0, Math.PI * 2);
    ctx.fillStyle = locked ? '#fff3cf' : '#efe8db';
    ctx.fill();

    const tickIn = baseR + 3;
    const tickOut = baseR + 7;
    ctx.strokeStyle = locked ? 'rgba(255, 227, 153, 0.85)' : 'rgba(239, 232, 219, 0.5)';
    ctx.lineWidth = 1.3;
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * tickIn, Math.sin(a) * tickIn);
      ctx.lineTo(Math.cos(a) * tickOut, Math.sin(a) * tickOut);
      ctx.stroke();
    }
    ctx.restore();
  }
}
