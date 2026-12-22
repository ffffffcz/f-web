// Deterministic daily seed, 5-game series generator, scoring curves, and share card formatter

const EPOCH_DATE = '2026-12-22'; // Day #1 launch anchor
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
  const diffDays = Math.floor((curUtc - epochUtc) / 86400000);
  return Math.max(1, diffDays + 1);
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

function pickOne(rng, pool) {
  return pool[Math.floor(rng() * pool.length)];
}

/**
 * Generate the deterministic 5-game daily series for a given YYYY-MM-DD key.
 */
export function buildDailySeries(dateKey = getLocalDateKey()) {
  const rng = mulberry32(hashString(`f-web-daily-darts::${dateKey}`));
  const edition = getEditionNumber(dateKey);

  // Game 2: Sniper — 3 escalating targets (Wedge -> Double -> Treble or Bull)
  const sniperStage1Num = pickOne(rng, [20, 19, 18, 17, 16, 15, 14]);
  const sniperStage2Num = pickOne(
    rng,
    [20, 18, 16, 14, 12, 10, 8].filter(n => n !== sniperStage1Num)
  );
  const sniperStage3Choices = [
    { type: 'bed', number: 20, mult: 3, label: 'T20', desc: 'Treble 20' },
    { type: 'bed', number: 19, mult: 3, label: 'T19', desc: 'Treble 19' },
    { type: 'bed', number: 18, mult: 3, label: 'T18', desc: 'Treble 18' },
    { type: 'bull', innerOnly: false, number: 25, mult: 1, label: 'BULL', desc: 'Outer or Inner Bull' },
  ];
  const sniperStage3 = pickOne(rng, sniperStage3Choices);

  const sniperTargets = [
    { type: 'number', number: sniperStage1Num, label: `${sniperStage1Num}`, desc: `Any ${sniperStage1Num}` },
    { type: 'bed', number: sniperStage2Num, mult: 2, label: `D${sniperStage2Num}`, desc: `Double ${sniperStage2Num}` },
    sniperStage3,
  ];

  // Game 3: Cricket Sprint — 3 daily numbers to close (3 marks each, 6 darts)
  const includeBull = rng() < 0.38;
  let cricketNumbers;
  if (includeBull) {
    const pair = pickUnique(rng, [20, 19, 18, 17, 16, 15], 2).sort((a, b) => b - a);
    cricketNumbers = [...pair, 25];
  } else {
    cricketNumbers = pickUnique(rng, [20, 19, 18, 17, 16, 15], 3).sort((a, b) => b - a);
  }

  // Game 4: The Checkout — iconic Double-Out target achievable in 2–3 darts
  const checkoutPool = [
    52, 56, 60, 64, 68, 70, 72, 74, 76, 80,
    81, 82, 84, 86, 88, 90, 92, 94, 96, 98,
    100, 104, 107, 110, 116, 120, 121,
  ];
  const checkoutTarget = pickOne(rng, checkoutPool);

  return {
    dateKey,
    edition,
    readableDate: formatReadableDate(dateKey),
    games: [
      {
        id: 'high3',
        index: 0,
        roman: 'I',
        shortName: 'High 3',
        title: 'High Three',
        description: 'Open up your arm. Score as many points as possible in three darts.',
        maxDarts: 3,
        goalLabel: '120+ Gold',
      },
      {
        id: 'sniper',
        index: 1,
        roman: 'II',
        shortName: 'Sniper',
        title: 'Three Targets',
        description: 'Hit the three highlighted targets in order before you run out of darts.',
        maxDarts: 6,
        targets: sniperTargets,
        goalLabel: '3 / 3',
      },
      {
        id: 'cricket',
        index: 2,
        roman: 'III',
        shortName: 'Cricket',
        title: 'Cricket Sprint',
        description: 'Close all three numbers with 3 marks each. Doubles count as 2, trebles as 3.',
        maxDarts: 6,
        numbers: cricketNumbers,
        goalLabel: '9 Marks',
      },
      {
        id: 'checkout',
        index: 3,
        roman: 'IV',
        shortName: 'Checkout',
        title: `Checkout ${checkoutTarget}`,
        description: `Take out ${checkoutTarget} cleanly on a double within two visits.`,
        maxDarts: 6,
        targetScore: checkoutTarget,
        goalLabel: 'Double Out',
      },
      {
        id: 'bullseye',
        index: 4,
        roman: 'V',
        shortName: 'Bullseye',
        title: 'Bullseye Finale',
        description: 'Three darts at the center cork. Scored by ring and millimeter proximity.',
        maxDarts: 3,
        goalLabel: 'Dead Center',
      },
    ],
  };
}

/**
 * Determine rating tier ('gold' | 'silver' | 'bronze' | 'none') and pip count (0..3)
 */
export function getTier(points) {
  if (points >= 80) return { tier: 'gold', pips: 3, symbol: '●●●', label: 'Gold' };
  if (points >= 52) return { tier: 'silver', pips: 2, symbol: '●●○', label: 'Silver' };
  if (points >= 24) return { tier: 'bronze', pips: 1, symbol: '●○○', label: 'Bronze' };
  return { tier: 'none', pips: 0, symbol: '○○○', label: 'Miss' };
}

/**
 * Score Game I: High Three (0..100)
 */
export function scoreHighThree(totalScore) {
  const pts = Math.min(100, Math.round((totalScore / 150) * 100));
  const detail =
    totalScore === 180
      ? 'Maximum 180! Unbelievable visit.'
      : totalScore >= 120
        ? `Scored ${totalScore} in three darts.`
        : `Scored ${totalScore} points.`;
  return {
    points: pts,
    note: `${totalScore} pts`,
    detail,
    ...getTier(pts),
  };
}

/**
 * Score Game II: Sniper (0..100)
 */
export function scoreSniper(targetsHit, dartsUsed, maxDarts) {
  let pts;
  if (targetsHit === 3) {
    const dartsLeft = maxDarts - dartsUsed;
    pts = Math.min(100, 84 + dartsLeft * 6);
  } else {
    pts = targetsHit * 28;
  }
  const detail =
    targetsHit === 3
      ? `Cleared all 3 targets in ${dartsUsed} dart${dartsUsed === 1 ? '' : 's'}.`
      : `Hit ${targetsHit} of 3 targets.`;
  return {
    points: pts,
    note: targetsHit === 3 ? `3/3 (${dartsUsed}d)` : `${targetsHit}/3`,
    detail,
    ...getTier(pts),
  };
}

/**
 * Score Game III: Cricket Sprint (0..100)
 */
export function scoreCricket(totalMarks, dartsUsed, maxDarts) {
  let pts;
  if (totalMarks >= 9) {
    const dartsLeft = maxDarts - dartsUsed;
    pts = Math.min(100, 90 + dartsLeft * 5);
  } else {
    pts = totalMarks * 10;
  }
  const detail =
    totalMarks >= 9
      ? `Closed all 3 numbers in ${dartsUsed} darts.`
      : `Landed ${totalMarks} of 9 marks.`;
  return {
    points: pts,
    note: totalMarks >= 9 ? `Closed (${dartsUsed}d)` : `${totalMarks}/9`,
    detail,
    ...getTier(pts),
  };
}

/**
 * Score Game IV: The Checkout (0..100)
 */
export function scoreCheckout(checkedOut, startScore, remaining, dartsUsed) {
  let pts;
  if (checkedOut) {
    if (dartsUsed <= 3) pts = 100;
    else if (dartsUsed === 4) pts = 92;
    else if (dartsUsed === 5) pts = 86;
    else pts = 80;
  } else {
    const cleared = Math.max(0, startScore - remaining);
    pts = Math.min(60, Math.round((cleared / startScore) * 60));
  }
  const detail = checkedOut
    ? `Checked out ${startScore} in ${dartsUsed} dart${dartsUsed === 1 ? '' : 's'}!`
    : `Finished with ${remaining} remaining.`;
  return {
    points: pts,
    note: checkedOut ? `Out (${dartsUsed}d)` : `${remaining} left`,
    detail,
    ...getTier(pts),
  };
}

/**
 * Score a single dart in Game V: Bullseye (0..34)
 */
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

/**
 * Score Game V: Bullseye Finale (0..100)
 */
export function scoreBullseyeRound(dartHits) {
  const sum = dartHits.reduce((acc, h) => acc + scoreBullDart(h), 0);
  const pts = Math.min(100, sum);
  const closest = dartHits.length ? Math.min(...dartHits.map(h => h.mm)) : 170;
  const innerBulls = dartHits.filter(h => h.number === 25 && h.mult === 2).length;
  const detail =
    innerBulls >= 2
      ? `${innerBulls} inner bulls · ${closest.toFixed(1)}mm closest`
      : `Closest dart: ${closest.toFixed(1)}mm`;
  return {
    points: pts,
    note: `${closest.toFixed(1)}mm`,
    detail,
    closestMm: closest,
    ...getTier(pts),
  };
}

/**
 * Format a clean, copyable Wordle-style daily scorecard.
 */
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
