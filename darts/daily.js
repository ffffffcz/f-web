// Deterministic daily 5-round Pub Night series (zero menus, pure physical pub chaos!):
// I. Neon Hot-Zone | II. Prop Smash | III. Watch the Lane | IV. Don't Spill | V. Last Call

const EPOCH_DATE = '2026-12-22';
export const ROMAN = ['I', 'II', 'III', 'IV', 'V'];

export function getLocalDateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getEditionNumber(dateKey) {
  const [ey, em, ed] = EPOCH_DATE.split('-').map(Number);
  const [y, m, d] = dateKey.split('-').map(Number);
  const epochUtc = Date.UTC(ey, em - 1, ed);
  const curUtc = Date.UTC(y, m - 1, d);
  return Math.max(1, Math.floor((curUtc - epochUtc) / 86400000) + 1);
}

export function formatReadableDate(dateKey) {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function hashString(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function rand() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pickUnique(rng, pool, count) {
  const arr = [...pool];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr.slice(0, count);
}

/**
 * Generate the deterministic 5-round Daily Pub Night series for a date key.
 * Crowd escalates every other round:
 * - Rounds I-II: Quiet Bar (crowdStage 0)
 * - Rounds III-IV: Busy Animal Bar + Crossing Patrons (crowdStage 1)
 * - Round V: Packed Last Call Bar + Crossing Patrons (crowdStage 2)
 */
export function buildDailySeries(dateKey = getLocalDateKey(), propName = 'Ornaments') {
  const rng = mulberry32(hashString(`f-web-pub-darts-v3::${dateKey}`));
  const edition = getEditionNumber(dateKey);

  // Round I: Neon Hot-Zone sweep
  const sweepDir = rng() > 0.5 ? 1 : -1;
  const sweepSpeed = 0.55 + rng() * 0.22;

  // Round II: Prop Smash — 3 breakable seasonal props pinned onto distinct wedges
  const propNumbers = pickUnique(rng, [20, 19, 18, 17, 16, 15, 14, 12, 10, 8], 3);
  const propRadii = [0.76, 0.44, 0.62];
  const propColors = ['#e0423b', '#e5bd60', '#38a86b'];
  const props = propNumbers.map((num, i) => ({
    id: `prop-${i}`,
    number: num,
    radius: propRadii[i],
    hitRadius: 0.145,
    color: propColors[i % propColors.length],
    label: String(num),
  }));

  // Round IV: Don't Spill — 3 Penalty Coasters pinned over prime beds
  const coasterNumbers = pickUnique(rng, [20, 19, 18, 17, 16, 15], 3);
  const coasterRadii = [0.64, 0.72, 0.58];
  const coasters = coasterNumbers.map((num, i) => ({
    id: `coaster-${i}`,
    number: num,
    radius: coasterRadii[i],
    hitRadius: 0.155,
    label: String(num),
  }));

  return {
    dateKey,
    edition,
    readableDate: formatReadableDate(dateKey),
    games: [
      {
        id: 'hotzone',
        index: 0,
        roman: 'I',
        shortName: 'Hot-Zone',
        title: 'Neon Hot-Zone',
        maxDarts: 3,
        crowdStage: 0,
        crowdAudio: 0.16,
        patronsActive: false,
        sweepDir,
        sweepSpeed,
      },
      {
        id: 'props',
        index: 1,
        roman: 'II',
        shortName: 'Smash',
        title: `Smash ${propName}`,
        maxDarts: 5,
        crowdStage: 0,
        crowdAudio: 0.26,
        patronsActive: false,
        props,
      },
      {
        id: 'lane',
        index: 2,
        roman: 'III',
        shortName: 'Shots',
        title: 'Shots Round',
        maxDarts: 5,
        crowdStage: 1,
        crowdAudio: 0.62,
        patronsActive: true,
        patronSpeed: 0.42,
        isShotRound: true,
      },
      {
        id: 'coasters',
        index: 3,
        roman: 'IV',
        shortName: "Don't Spill",
        title: "Don't Spill",
        maxDarts: 5,
        crowdStage: 1,
        crowdAudio: 0.72,
        patronsActive: true,
        patronSpeed: 0.34,
        coasters,
      },
      {
        id: 'lastcall',
        index: 4,
        roman: 'V',
        shortName: 'Last Call',
        title: 'Last Call',
        maxDarts: 3,
        crowdStage: 2,
        crowdAudio: 0.94,
        patronsActive: true,
        patronSpeed: 0.38,
      },
    ],
  };
}

export function getTier(points) {
  if (points >= 80) return { tier: 'gold', pips: 3, symbol: '●●●', label: 'Gold' };
  if (points >= 52) return { tier: 'silver', pips: 2, symbol: '●●○', label: 'Silver' };
  if (points >= 24) return { tier: 'bronze', pips: 1, symbol: '●○○', label: 'Bronze' };
  return { tier: 'none', pips: 0, symbol: '○○○', label: 'Miss' };
}

export function scoreHotZone(totalScore, hotHits) {
  const pts = Math.min(100, Math.round((totalScore / 210) * 100));
  const detail =
    hotHits === 3
      ? `${totalScore} pts · 3/3 inside the hot-zone!`
      : `${totalScore} pts · ${hotHits} hot-zone hit${hotHits === 1 ? '' : 's'}.`;
  return { points: pts, note: `${totalScore} pts`, detail, ...getTier(pts) };
}

export function scorePropSmash(smashedCount, dartsUsed, maxDarts) {
  let pts;
  if (smashedCount === 3) {
    const left = maxDarts - dartsUsed;
    pts = Math.min(100, 86 + left * 7);
  } else {
    pts = smashedCount * 28;
  }
  const detail =
    smashedCount === 3
      ? `Shattered all 3 in ${dartsUsed} darts!`
      : `Shattered ${smashedCount} of 3 targets.`;
  return {
    points: pts,
    note: smashedCount === 3 ? `3/3 (${dartsUsed}d)` : `${smashedCount}/3`,
    detail,
    ...getTier(pts),
  };
}

export function scoreWatchLane(totalScore, patronsHit) {
  const pts = Math.max(0, Math.min(100, Math.round((totalScore / 155) * 100)));
  const detail =
    patronsHit === 0
      ? `${totalScore} pts · Clean lane, zero patrons hit!`
      : `${totalScore} pts · Clipped ${patronsHit} patron${patronsHit === 1 ? '' : 's'}.`;
  return {
    points: pts,
    note: patronsHit === 0 ? `${totalScore} clean` : `${totalScore} (${patronsHit} bonk)`,
    detail,
    ...getTier(pts),
  };
}

export function scoreCoasters(totalScore, spills) {
  const pts = Math.max(0, Math.min(100, Math.round((totalScore / 150) * 100)));
  const detail =
    spills === 0
      ? `${totalScore} pts · Clean pour, zero spills!`
      : `${totalScore} pts · Spilled ${spills} drink${spills === 1 ? '' : 's'}.`;
  return {
    points: pts,
    note: spills === 0 ? `${totalScore} clean` : `${totalScore} (${spills}x spill)`,
    detail,
    ...getTier(pts),
  };
}

export function scoreBullDart(hit) {
  if (hit.number === 25 && hit.mult === 2) return 34;
  if (hit.number === 25 && hit.mult === 1) return 26;
  const mm = hit.mm;
  if (mm <= 35) {
    const frac = 1 - (mm - 17.34) / (35 - 17.34);
    return Math.round(16 + Math.max(0, Math.min(1, frac)) * 8);
  }
  if (mm <= 75) {
    const frac = 1 - (mm - 35) / 40;
    return Math.round(6 + Math.max(0, Math.min(1, frac)) * 9);
  }
  if (mm <= 130) {
    const frac = 1 - (mm - 75) / 55;
    return Math.round(1 + Math.max(0, Math.min(1, frac)) * 4);
  }
  return 0;
}

export function scoreLastCall(dartHits) {
  const sum = dartHits.reduce((acc, h) => acc + scoreBullDart(h), 0);
  const pts = Math.min(100, sum);
  const closest = dartHits.length ? Math.min(...dartHits.map(h => h.mm)) : 170;
  const innerBulls = dartHits.filter(h => h.number === 25 && h.mult === 2).length;
  const detail =
    innerBulls >= 2
      ? `${innerBulls} bulls plastered · ${closest.toFixed(1)}mm`
      : `Closest dart: ${closest.toFixed(1)}mm`;
  return {
    points: pts,
    note: `${closest.toFixed(1)}mm`,
    detail,
    closestMm: closest,
    ...getTier(pts),
  };
}

export function formatShareText(series, results, streak) {
  const total = results.reduce((sum, r) => sum + (r ? r.points : 0), 0);
  const lines = [
    `Daily Darts #${series.edition} · ${series.readableDate}`,
    `${total} / 500${streak > 1 ? ` · ${streak}-day streak` : ''}`,
    '',
  ];
  for (let i = 0; i < series.games.length; i++) {
    const g = series.games[i];
    const r = results[i];
    const pips = r ? r.symbol : '○○○';
    const pts = r ? String(r.points).padStart(3, ' ') : '  0';
    lines.push(`${g.roman.padEnd(3, ' ')} ${pips}  ${pts}  ${g.shortName} (${r ? r.note : '-'})`);
  }
  lines.push('', 'frankycampuzano.com/darts');
  return lines.join('\n');
}
