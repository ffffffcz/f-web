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

const COLORS = {
  surroundOuter: '#121110',
  surroundInner: '#1b1917',
  blackBed: '#171614',
  creamBed: '#e6dac1',
  redBed: '#b92b27',
  greenBed: '#1b6a42',
  wireHighlight: 'rgba(232, 228, 220, 0.72)',
  wireCore: '#a7a298',
  wireShadow: 'rgba(0, 0, 0, 0.55)',
  numberInk: '#e8e1d2',
  brass: '#d6ac63',
};

/**
 * Convert normalized board coordinates (nx, ny) where 1.0 = outer double edge
 * into a structured dart hit object.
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

  // Angle measured clockwise from 12 o'clock (-PI/2)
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

/**
 * Return the ideal normalized (nx, ny) center for a given target bed.
 */
export function getBedCenter(number, mult = 1) {
  if (number === 25) {
    if (mult === 2) return { nx: 0, ny: 0 };
    return { nx: 0, ny: -(RADII.INNER_BULL + RADII.OUTER_BULL) * 0.5 };
  }
  const idx = SECTORS.indexOf(number);
  if (idx === -1) return { nx: 0, ny: 0 };
  const angle = -Math.PI / 2 + idx * SECTOR_ANGLE;
  let r = 0.785;
  if (mult === 3) r = (RADII.TREBLE_INNER + RADII.TREBLE_OUTER) * 0.5;
  else if (mult === 2) r = (RADII.DOUBLE_INNER + RADII.DOUBLE_OUTER) * 0.5;
  return { nx: Math.cos(angle) * r, ny: Math.sin(angle) * r };
}

/**
 * Check whether a landed hit matches a specific target descriptor.
 */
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
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.boardCache = document.createElement('canvas');
    this.cacheCtx = this.boardCache.getContext('2d');

    this.size = 560;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.cx = 280;
    this.cy = 280;
    this.scale = 200; // pixels per normalized unit (1.0 = outer double)

    this.embeddedDarts = [];
    this.flyingDart = null;
    this.pinholes = [];
    this.hitFlash = null;
    this.highlights = [];
    this.showBullRings = false;

    this.aimState = {
      visible: false,
      nx: 0,
      ny: 0,
      charging: false,
      chargeAccuracy: 0, // 1 = dead-on sweet spot, 0 = wide
      ringRatio: 1, // visual outer ring ratio
      sweetSpot: false,
      fatigue: 0,
    };

    this.resize();
  }

  resize() {
    const parent = this.canvas.parentElement;
    const rect = parent ? parent.getBoundingClientRect() : this.canvas.getBoundingClientRect();
    const cssSize = Math.max(220, Math.floor(Math.min(rect.width, rect.height) || 340));
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.size = cssSize;
    this.canvas.style.width = `${cssSize}px`;
    this.canvas.style.height = `${cssSize}px`;
    this.canvas.width = Math.round(cssSize * this.dpr);
    this.canvas.height = Math.round(cssSize * this.dpr);

    this.cx = cssSize / 2;
    this.cy = cssSize / 2;
    // Leave clean breathing room outside surround for flights & spotlight halo
    this.scale = (cssSize * 0.482) / RADII.SURROUND;

    this.renderBoardCache();
  }

  boardToScreen(nx, ny) {
    return {
      x: this.cx + nx * this.scale,
      y: this.cy + ny * this.scale,
    };
  }

  screenToBoard(clientX, clientY, yOffsetPx = 0) {
    const rect = this.canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top + yOffsetPx;
    return {
      nx: (x - this.cx) / this.scale,
      ny: (y - this.cy) / this.scale,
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
          this.pinholes.push({ nx: dart.nx, ny: dart.ny, alpha: 0.42 });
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
    // Slight natural angle variation per dart
    const tiltAngle = -0.32 + (Math.random() - 0.5) * 0.16;
    const flightColor = '#b92b27';

    this.flyingDart = {
      startTime: now,
      duration: 215,
      startNx: Math.max(-0.45, Math.min(0.45, targetNx * 0.32)),
      startNy: 1.62,
      targetNx,
      targetNy,
      tiltAngle,
      flightColor,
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

  renderBoardCache() {
    const w = this.canvas.width;
    const h = this.canvas.height;
    this.boardCache.width = w;
    this.boardCache.height = h;

    const ctx = this.cacheCtx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    const cx = this.cx;
    const cy = this.cy;
    const R = this.scale;

    ctx.clearRect(0, 0, this.size, this.size);

    // Outer ambient shadow under the board
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy + R * 0.04, R * RADII.SURROUND * 1.01, 0, Math.PI * 2);
    ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
    ctx.shadowBlur = R * 0.18;
    ctx.fillStyle = '#090807';
    ctx.fill();
    ctx.restore();

    // Matte black surround ring with subtle bevel
    const surroundGrad = ctx.createRadialGradient(
      cx - R * 0.16,
      cy - R * 0.28,
      R * 0.4,
      cx,
      cy,
      R * RADII.SURROUND
    );
    surroundGrad.addColorStop(0, '#221f1c');
    surroundGrad.addColorStop(0.76, '#151311');
    surroundGrad.addColorStop(0.96, '#0f0e0d');
    surroundGrad.addColorStop(1, '#26221e');

    ctx.beginPath();
    ctx.arc(cx, cy, R * RADII.SURROUND, 0, Math.PI * 2);
    ctx.fillStyle = surroundGrad;
    ctx.fill();

    // Subtle rim bevel
    ctx.beginPath();
    ctx.arc(cx, cy, R * RADII.SURROUND - 1, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(239, 232, 219, 0.12)';
    ctx.lineWidth = 1.25;
    ctx.stroke();

    // Draw all 20 sectors
    for (let i = 0; i < 20; i++) {
      const a0 = -Math.PI / 2 + (i - 0.5) * SECTOR_ANGLE;
      const a1 = a0 + SECTOR_ANGLE;
      const isEven = i % 2 === 0;
      const singleColor = isEven ? COLORS.blackBed : COLORS.creamBed;
      const ringColor = isEven ? COLORS.redBed : COLORS.greenBed;

      // Full single wedge
      this._drawArcBand(ctx, cx, cy, R * RADII.OUTER_BULL, R * RADII.DOUBLE_OUTER, a0, a1, singleColor);
      // Treble ring
      this._drawArcBand(ctx, cx, cy, R * RADII.TREBLE_INNER, R * RADII.TREBLE_OUTER, a0, a1, ringColor);
      // Double ring
      this._drawArcBand(ctx, cx, cy, R * RADII.DOUBLE_INNER, R * RADII.DOUBLE_OUTER, a0, a1, ringColor);
    }

    // Outer & Inner Bull
    ctx.beginPath();
    ctx.arc(cx, cy, R * RADII.OUTER_BULL, 0, Math.PI * 2);
    ctx.fillStyle = COLORS.greenBed;
    ctx.fill();

    ctx.beginPath();
    ctx.arc(cx, cy, R * RADII.INNER_BULL, 0, Math.PI * 2);
    ctx.fillStyle = COLORS.redBed;
    ctx.fill();

    // Subtle procedural sisal bristle grain clipped to playing surface
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, R * RADII.DOUBLE_OUTER, 0, Math.PI * 2);
    ctx.clip();

    // Deterministic speckle pattern so board texture is crisp and consistent
    let seed = 133791;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const dotCount = Math.round(R * 12);
    for (let i = 0; i < dotCount; i++) {
      const rr = Math.sqrt(rand()) * R * RADII.DOUBLE_OUTER;
      const th = rand() * Math.PI * 2;
      const px = cx + Math.cos(th) * rr;
      const py = cy + Math.sin(th) * rr;
      const light = rand() > 0.5;
      ctx.fillStyle = light ? 'rgba(255, 248, 232, 0.035)' : 'rgba(0, 0, 0, 0.075)';
      ctx.fillRect(px, py, 1.3, 1.3);
    }

    // Warm overhead spotlight shading across the bristle surface
    const lightGrad = ctx.createRadialGradient(
      cx - R * 0.14,
      cy - R * 0.34,
      R * 0.08,
      cx,
      cy + R * 0.12,
      R * 1.15
    );
    lightGrad.addColorStop(0, 'rgba(255, 244, 218, 0.09)');
    lightGrad.addColorStop(0.55, 'rgba(255, 244, 218, 0.0)');
    lightGrad.addColorStop(1, 'rgba(0, 0, 0, 0.24)');
    ctx.fillStyle = lightGrad;
    ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
    ctx.restore();

    // Spider wires (shadow pass then brushed steel pass)
    const wireWidth = Math.max(1.15, R * 0.0068);
    const drawSpider = (offsetY, stroke, width) => {
      ctx.save();
      ctx.translate(0, offsetY);
      ctx.strokeStyle = stroke;
      ctx.lineWidth = width;

      // Concentric wire rings
      for (const rNorm of [
        RADII.INNER_BULL,
        RADII.OUTER_BULL,
        RADII.TREBLE_INNER,
        RADII.TREBLE_OUTER,
        RADII.DOUBLE_INNER,
        RADII.DOUBLE_OUTER,
      ]) {
        ctx.beginPath();
        ctx.arc(cx, cy, R * rNorm, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Radial sector wires (from outer bull to outer double)
      for (let i = 0; i < 20; i++) {
        const a = -Math.PI / 2 + (i - 0.5) * SECTOR_ANGLE;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * R * RADII.OUTER_BULL, cy + Math.sin(a) * R * RADII.OUTER_BULL);
        ctx.lineTo(cx + Math.cos(a) * R * RADII.DOUBLE_OUTER, cy + Math.sin(a) * R * RADII.DOUBLE_OUTER);
        ctx.stroke();
      }
      ctx.restore();
    };

    drawSpider(1.2, COLORS.wireShadow, wireWidth * 1.3);
    drawSpider(0, COLORS.wireCore, wireWidth);
    drawSpider(-0.35, COLORS.wireHighlight, wireWidth * 0.45);

    // Outer number wire ring
    ctx.beginPath();
    ctx.arc(cx, cy, R * RADII.NUMBER_RING, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(185, 178, 166, 0.16)';
    ctx.lineWidth = Math.max(1, R * 0.005);
    ctx.stroke();

    // Crisp upright wire numerals
    const fontSize = Math.max(12, Math.round(R * 0.125));
    ctx.font = `600 ${fontSize}px 'DM Sans', -apple-system, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let i = 0; i < 20; i++) {
      const a = -Math.PI / 2 + i * SECTOR_ANGLE;
      const nx = cx + Math.cos(a) * R * RADII.NUMBER_RING;
      const ny = cy + Math.sin(a) * R * RADII.NUMBER_RING;

      // Subtle dark pill behind numeral to break the wire ring cleanly
      ctx.fillStyle = '#151311';
      ctx.beginPath();
      ctx.arc(nx, ny, fontSize * 0.62, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
      ctx.fillText(String(SECTORS[i]), nx, ny + 1.2);
      ctx.fillStyle = COLORS.numberInk;
      ctx.fillText(String(SECTORS[i]), nx, ny);
    }

    ctx.restore();
  }

  _drawArcBand(ctx, cx, cy, rInner, rOuter, a0, a1, fillStyle) {
    ctx.beginPath();
    ctx.arc(cx, cy, rOuter, a0, a1);
    ctx.arc(cx, cy, rInner, a1, a0, true);
    ctx.closePath();
    ctx.fillStyle = fillStyle;
    ctx.fill();
  }

  _traceBedPath(ctx, target) {
    const cx = this.cx;
    const cy = this.cy;
    const R = this.scale;

    if (target.type === 'bull' || target.number === 25) {
      const r = target.innerOnly || target.mult === 2 ? R * RADII.INNER_BULL : R * RADII.OUTER_BULL;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      return true;
    }

    const idx = SECTORS.indexOf(target.number);
    if (idx === -1) return false;
    const a0 = -Math.PI / 2 + (idx - 0.5) * SECTOR_ANGLE;
    const a1 = a0 + SECTOR_ANGLE;

    let rIn = R * RADII.OUTER_BULL;
    let rOut = R * RADII.DOUBLE_OUTER;
    if (target.type === 'bed') {
      if (target.mult === 3) {
        rIn = R * RADII.TREBLE_INNER;
        rOut = R * RADII.TREBLE_OUTER;
      } else if (target.mult === 2) {
        rIn = R * RADII.DOUBLE_INNER;
        rOut = R * RADII.DOUBLE_OUTER;
      } else if (target.ring === 'inner-single') {
        rIn = R * RADII.OUTER_BULL;
        rOut = R * RADII.TREBLE_INNER;
      } else if (target.ring === 'outer-single') {
        rIn = R * RADII.TREBLE_OUTER;
        rOut = R * RADII.DOUBLE_INNER;
      } else {
        // Any single bed: highlight outer single (main aiming bed) + inner single
        rIn = R * RADII.OUTER_BULL;
        rOut = R * RADII.DOUBLE_INNER;
      }
    }

    ctx.beginPath();
    ctx.arc(cx, cy, rOut, a0, a1);
    ctx.arc(cx, cy, rIn, a1, a0, true);
    ctx.closePath();
    return true;
  }

  render(now) {
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    ctx.clearRect(0, 0, this.size, this.size);

    // 1. Cached regulation board
    ctx.drawImage(this.boardCache, 0, 0, this.size, this.size);

    // 2. Subtle pinholes from earlier throws
    for (const p of this.pinholes) {
      const pt = this.boardToScreen(p.nx, p.ny);
      ctx.fillStyle = `rgba(0, 0, 0, ${p.alpha})`;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 1.35, 0, Math.PI * 2);
      ctx.fill();
    }

    // 3. Target highlights (Sniper / Cricket / Checkout / Bullseye)
    if (this.highlights.length > 0) {
      const pulse = 0.5 + 0.5 * Math.sin(now * 0.0042);
      ctx.save();
      for (const target of this.highlights) {
        if (!this._traceBedPath(ctx, target)) continue;
        ctx.fillStyle = `rgba(214, 172, 99, ${0.19 + pulse * 0.13})`;
        ctx.fill();
        ctx.strokeStyle = `rgba(246, 212, 146, ${0.65 + pulse * 0.3})`;
        ctx.lineWidth = Math.max(1.8, this.scale * 0.011);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Optional precision distance rings for Game 5 Bullseye
    if (this.showBullRings) {
      ctx.save();
      ctx.setLineDash([3, 4]);
      ctx.strokeStyle = 'rgba(214, 172, 99, 0.28)';
      ctx.lineWidth = 1;
      for (const mm of [30, 60]) {
        ctx.beginPath();
        ctx.arc(this.cx, this.cy, (mm / BOARD_RADIUS_MM) * this.scale, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 4. Hit impact flash
    if (this.hitFlash) {
      const elapsed = now - this.hitFlash.startTime;
      const t = elapsed / this.hitFlash.duration;
      if (t >= 1) {
        this.hitFlash = null;
      } else {
        const alpha = (1 - t) * (1 - t) * 0.55;
        const h = this.hitFlash.hit;
        const target =
          h.number === 25
            ? { type: 'bull', innerOnly: h.mult === 2 }
            : { type: 'bed', number: h.number, mult: h.mult, ring: h.ring };
        ctx.save();
        if (this._traceBedPath(ctx, target)) {
          ctx.fillStyle = `rgba(255, 240, 200, ${alpha})`;
          ctx.fill();
        }
        ctx.restore();
      }
    }

    // 5. Embedded darts (sorted top-to-bottom so lower darts layer cleanly)
    const sortedDarts = [...this.embeddedDarts].sort((a, b) => a.ny - b.ny);
    for (const dart of sortedDarts) {
      this._drawEmbeddedDart(ctx, dart, now);
    }

    // 6. Flying dart animation
    if (this.flyingDart) {
      const f = this.flyingDart;
      const elapsed = now - f.startTime;
      const rawT = Math.min(1, elapsed / f.duration);

      if (rawT >= 1) {
        this.embeddedDarts.push({
          nx: f.targetNx,
          ny: f.targetNy,
          tiltAngle: f.tiltAngle,
          flightColor: f.flightColor,
          landTime: now,
        });
        const cb = f.onLand;
        this.flyingDart = null;
        if (cb) cb();
      } else {
        this._drawFlyingDart(ctx, f, rawT);
      }
    }

    // 7. Aim reticle & brass focus timing ring
    if (this.aimState.visible && !this.flyingDart) {
      this._drawReticle(ctx, now);
    }

    // 8. Subtle ready dart peeking at bottom when aiming
    if (this.aimState.visible && !this.flyingDart) {
      this._drawReadyDart(ctx);
    }

    ctx.restore();
  }

  _drawEmbeddedDart(ctx, dart, now) {
    const pt = this.boardToScreen(dart.nx, dart.ny);
    const s = this.scale * 0.0046; // proportional to board size

    // Damped flight wobble right after impact
    const age = Math.max(0, (now - dart.landTime) / 1000);
    const wobble = age < 0.45 ? Math.exp(-10 * age) * Math.sin(48 * age) * 0.095 : 0;

    // Slight perspective angle pointing slightly away from board center
    const tailLen = 58 * s;
    const angle = -Math.PI / 2 + dart.tiltAngle + dart.nx * 0.16 + wobble;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);

    const tipX = pt.x;
    const tipY = pt.y;
    const tailX = tipX + dx * tailLen;
    const tailY = tipY + dy * tailLen;

    // Cast shadow onto board surface (light from top-left)
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(tipX + dx * tailLen * 0.65 + 10 * s, tipY + dy * tailLen * 0.65 + 22 * s);
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.44)';
    ctx.lineWidth = 4.2 * s;
    ctx.lineCap = 'round';
    ctx.stroke();

    // Pinhole shadow at entry
    ctx.fillStyle = 'rgba(0, 0, 0, 0.78)';
    ctx.beginPath();
    ctx.arc(tipX, tipY, 2.3 * s, 0, Math.PI * 2);
    ctx.fill();

    // Draw dart body in local rotated space
    ctx.translate(tipX, tipY);
    ctx.rotate(angle);

    // Steel tip
    ctx.strokeStyle = '#c8c4bc';
    ctx.lineWidth = 1.8 * s;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(10 * s, 0);
    ctx.stroke();

    // Tungsten/brass barrel
    const barrelGrad = ctx.createLinearGradient(0, -3.4 * s, 0, 3.4 * s);
    barrelGrad.addColorStop(0, '#f0e2c0');
    barrelGrad.addColorStop(0.45, '#b89455');
    barrelGrad.addColorStop(1, '#5d4724');
    ctx.fillStyle = barrelGrad;
    ctx.beginPath();
    ctx.moveTo(9 * s, -1.7 * s);
    ctx.lineTo(13 * s, -3.4 * s);
    ctx.lineTo(31 * s, -3.1 * s);
    ctx.lineTo(34 * s, -2.0 * s);
    ctx.lineTo(34 * s, 2.0 * s);
    ctx.lineTo(31 * s, 3.1 * s);
    ctx.lineTo(13 * s, 3.4 * s);
    ctx.lineTo(9 * s, 1.7 * s);
    ctx.closePath();
    ctx.fill();

    // Knurled grip rings
    ctx.strokeStyle = 'rgba(20, 16, 12, 0.75)';
    ctx.lineWidth = 1.2 * s;
    for (const gx of [17, 21, 25]) {
      ctx.beginPath();
      ctx.moveTo(gx * s, -3.1 * s);
      ctx.lineTo(gx * s, 3.1 * s);
      ctx.stroke();
    }

    // Matte shaft
    ctx.strokeStyle = '#2c2824';
    ctx.lineWidth = 2.6 * s;
    ctx.beginPath();
    ctx.moveTo(34 * s, 0);
    ctx.lineTo(48 * s, 0);
    ctx.stroke();

    // Flights (2 visible angled fins + ridge highlight)
    ctx.fillStyle = '#c53832';
    ctx.beginPath();
    ctx.moveTo(43 * s, -1.2 * s);
    ctx.lineTo(50 * s, -9.8 * s);
    ctx.lineTo(62 * s, -7.8 * s);
    ctx.lineTo(61 * s, -1.2 * s);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#8b211d';
    ctx.beginPath();
    ctx.moveTo(43 * s, 1.2 * s);
    ctx.lineTo(50 * s, 9.8 * s);
    ctx.lineTo(62 * s, 7.8 * s);
    ctx.lineTo(61 * s, 1.2 * s);
    ctx.closePath();
    ctx.fill();

    // Ivory flight stripe accent
    ctx.strokeStyle = 'rgba(244, 236, 220, 0.7)';
    ctx.lineWidth = 1.1 * s;
    ctx.beginPath();
    ctx.moveTo(44 * s, 0);
    ctx.lineTo(62 * s, 0);
    ctx.stroke();

    ctx.restore();
  }

  _drawFlyingDart(ctx, f, t) {
    // Ease out slightly as dart flies away from camera
    const ease = 1 - Math.pow(1 - t, 1.75);
    const arcLift = Math.sin(t * Math.PI) * 0.24;

    const curNx = f.startNx + (f.targetNx - f.startNx) * ease;
    const curNy = f.startNy + (f.targetNy - f.startNy) * ease - arcLift;

    const pt = this.boardToScreen(curNx, curNy);
    const targetPt = this.boardToScreen(f.targetNx, f.targetNy);

    // Approaching shadow on the board
    const shadowAlpha = 0.08 + ease * 0.34;
    const shadowOffset = (1 - ease) * 32;
    ctx.save();
    ctx.fillStyle = `rgba(0, 0, 0, ${shadowAlpha})`;
    ctx.beginPath();
    ctx.ellipse(
      targetPt.x + shadowOffset * 0.35,
      targetPt.y + shadowOffset * 0.7,
      (10 - ease * 6) * (this.scale * 0.0046),
      (4.5 - ease * 2) * (this.scale * 0.0046),
      0,
      0,
      Math.PI * 2
    );
    ctx.fill();

    // Scale shrinks as dart travels toward board
    const scaleFactor = (2.15 - ease * 1.15) * (this.scale * 0.0048);
    const pitchAngle = -Math.PI / 2 + f.tiltAngle * ease;

    ctx.translate(pt.x, pt.y);
    ctx.rotate(pitchAngle);

    // Point
    ctx.strokeStyle = '#d8d4cc';
    ctx.lineWidth = 2.0 * scaleFactor;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(12 * scaleFactor, 0);
    ctx.stroke();

    // Barrel
    ctx.fillStyle = '#c8a15d';
    ctx.beginPath();
    ctx.roundRect(10 * scaleFactor, -3.2 * scaleFactor, 24 * scaleFactor, 6.4 * scaleFactor, 2 * scaleFactor);
    ctx.fill();

    // Shaft
    ctx.strokeStyle = '#2c2824';
    ctx.lineWidth = 2.8 * scaleFactor;
    ctx.beginPath();
    ctx.moveTo(34 * scaleFactor, 0);
    ctx.lineTo(48 * scaleFactor, 0);
    ctx.stroke();

    // Flights (larger from rear perspective early in flight)
    const finSpread = (1 + (1 - ease) * 0.35) * 10 * scaleFactor;
    ctx.fillStyle = '#c53832';
    ctx.beginPath();
    ctx.moveTo(43 * scaleFactor, 0);
    ctx.lineTo(50 * scaleFactor, -finSpread);
    ctx.lineTo(63 * scaleFactor, -finSpread * 0.8);
    ctx.lineTo(61 * scaleFactor, 0);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#8b211d';
    ctx.beginPath();
    ctx.moveTo(43 * scaleFactor, 0);
    ctx.lineTo(50 * scaleFactor, finSpread);
    ctx.lineTo(63 * scaleFactor, finSpread * 0.8);
    ctx.lineTo(61 * scaleFactor, 0);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  _drawReticle(ctx, now) {
    const pt = this.boardToScreen(this.aimState.nx, this.aimState.ny);
    const targetR = Math.max(10, this.scale * 0.056);

    ctx.save();
    ctx.translate(pt.x, pt.y);

    // Soft dark halo for visibility on both cream and black beds
    ctx.beginPath();
    ctx.arc(0, 0, targetR, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.lineWidth = 3.2;
    ctx.stroke();

    // Inner target ring (the brass ring to match!)
    const ringColor = this.aimState.sweetSpot
      ? '#f3cf82'
      : this.aimState.charging
        ? 'rgba(214, 172, 99, 0.92)'
        : 'rgba(239, 232, 219, 0.62)';

    ctx.beginPath();
    ctx.arc(0, 0, targetR, 0, Math.PI * 2);
    ctx.strokeStyle = ringColor;
    ctx.lineWidth = this.aimState.sweetSpot ? 2.2 : 1.5;
    ctx.stroke();

    // Center pinpoint dot
    ctx.beginPath();
    ctx.arc(0, 0, 2.2, 0, Math.PI * 2);
    ctx.fillStyle = this.aimState.sweetSpot ? '#fff3d6' : 'rgba(239, 232, 219, 0.9)';
    ctx.fill();

    // Tiny crosshair ticks
    const tickIn = targetR + 3;
    const tickOut = targetR + 7;
    ctx.strokeStyle = 'rgba(239, 232, 219, 0.45)';
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * tickIn, Math.sin(a) * tickIn);
      ctx.lineTo(Math.cos(a) * tickOut, Math.sin(a) * tickOut);
      ctx.stroke();
    }

    // Contracting focus timing ring when holding to throw
    if (this.aimState.charging) {
      const outerR = targetR * this.aimState.ringRatio;
      const isSweet = this.aimState.sweetSpot;

      // Subtle fill flash inside sweet spot
      if (isSweet) {
        ctx.beginPath();
        ctx.arc(0, 0, targetR, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(214, 172, 99, 0.22)';
        ctx.fill();
      }

      ctx.beginPath();
      ctx.arc(0, 0, Math.max(2, outerR), 0, Math.PI * 2);
      ctx.strokeStyle = isSweet
        ? '#ffe2a3'
        : this.aimState.fatigue > 0.4
          ? 'rgba(209, 98, 92, 0.85)'
          : 'rgba(239, 232, 219, 0.88)';
      ctx.lineWidth = isSweet ? 2.8 : 2.0;
      ctx.stroke();
    }

    ctx.restore();
  }

  _drawReadyDart(ctx) {
    // Subtle first-person dart barrel peeking at bottom-center, pulling back when holding
    const pullBack = this.aimState.charging ? 14 : 0;
    const shiftX = Math.max(-36, Math.min(36, this.aimState.nx * 28));
    const baseX = this.cx + shiftX;
    const baseY = this.size + 14 + pullBack;
    const angle = -Math.PI / 2 + this.aimState.nx * 0.14;

    ctx.save();
    ctx.translate(baseX, baseY);
    ctx.rotate(angle);
    ctx.globalAlpha = this.aimState.charging ? 0.9 : 0.55;

    // Steel tip
    ctx.strokeStyle = '#d6d2ca';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(32, 0);
    ctx.lineTo(54, 0);
    ctx.stroke();

    // Barrel
    ctx.fillStyle = '#c49d58';
    ctx.beginPath();
    ctx.roundRect(0, -4.5, 34, 9, 3);
    ctx.fill();

    ctx.restore();
  }
}
