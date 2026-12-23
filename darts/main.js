import {
  DartboardRenderer,
  evaluateHit,
  getBedCoords,
  getHotZoneMultiplier,
  RADII,
} from '/darts/board.js';
import { getCheckoutRoute, parseBedToken } from '/darts/checkout.js';
import {
  buildDailySeries,
  formatShareText,
  getLocalDateKey,
  scoreBullDart,
  scoreCoasters,
  scoreHotZone,
  scoreLastCall,
  scorePropSmash,
  scoreWatchLane,
} from '/darts/daily.js';
import { sound } from '/darts/audio.js';
import { haptics } from '/darts/haptics.js';
import { getActiveStreak, loadStore, recordDailyGameResult, resetTodayDaily, saveStore } from '/darts/storage.js';
import { getBeerLevel, getThemeForDate, THEMES } from '/darts/themes.js';

// ---- DOM References ----
const boardFrame = document.getElementById('board-frame');
const canvas = document.getElementById('dartboard-canvas');
const editionTag = document.getElementById('edition-tag');
const modeSwitchBtn = document.getElementById('mode-switch-btn');
const summaryOpenBtn = document.getElementById('summary-open-btn');
const soundToggleBtn = document.getElementById('sound-toggle');
const settingsBtn = document.getElementById('settings-btn');

const seriesStrip = document.getElementById('series-strip');
const seriesStepsEl = document.getElementById('series-steps');
const dailyTotalScoreEl = document.getElementById('daily-total-score');

const gameTitleEl = document.getElementById('game-title');
const beerTagEl = document.getElementById('beer-tag');
const metricMainValueEl = document.getElementById('metric-main-value');
const objectiveLineEl = document.getElementById('objective-line');

const hitCallout = document.getElementById('hit-callout');
const calloutLabel = document.getElementById('callout-label');
const calloutSub = document.getElementById('callout-sub');

const dockPlay = document.getElementById('dock-play');
const visitSlotsEl = document.getElementById('visit-slots');
const dartsRemainingEl = document.getElementById('darts-remaining');
const turnStatusEl = document.getElementById('turn-status');
const undoBtn = document.getElementById('undo-btn');
const freeResetBtn = document.getElementById('free-reset-btn');

const roundCompleteCard = document.getElementById('round-complete-card');
const rcHeadline = document.getElementById('rc-headline');
const rcPips = document.getElementById('rc-pips');
const rcDetail = document.getElementById('rc-detail');
const rcNextBtn = document.getElementById('rc-next-btn');

// Modals
const summaryModal = document.getElementById('summary-modal');
const summaryEyebrow = document.getElementById('summary-eyebrow');
const summaryTitle = document.getElementById('summary-title');
const summarySubtitle = document.getElementById('summary-subtitle');
const summaryBreakdown = document.getElementById('summary-breakdown');
const summaryStats = document.getElementById('summary-stats');
const shareResultBtn = document.getElementById('share-result-btn');
const replayDailyBtn = document.getElementById('replay-daily-btn');
const closeSummaryBtn = document.getElementById('close-summary-btn');
const nextDailyCountdown = document.getElementById('next-daily-countdown');

const freeWinModal = document.getElementById('free-win-modal');
const freeWinSummary = document.getElementById('free-win-summary');
const freeWinStats = document.getElementById('free-win-stats');
const freePlayAgainBtn = document.getElementById('free-play-again-btn');
const freeDismissBtn = document.getElementById('free-dismiss-btn');

const settingsModal = document.getElementById('settings-modal');
const settingsSubtitle = document.getElementById('settings-subtitle');
const settingsSoundBtn = document.getElementById('settings-sound-btn');
const resetPlaythroughBtn = document.getElementById('reset-playthrough-btn');
const closeSettingsBtn = document.getElementById('close-settings-btn');

// ---- Core Instances & State ----
const store = loadStore();
const activeThemeId = getThemeForDate();
const activeTheme = THEMES[activeThemeId];
const renderer = new DartboardRenderer(canvas, activeThemeId);
const todayKey = getLocalDateKey();
const dailySeries = buildDailySeries(todayKey, activeTheme.propName);

sound.setEnabled(store.soundEnabled);
soundToggleBtn.setAttribute('aria-pressed', String(store.soundEnabled));
editionTag.textContent = `#${dailySeries.edition}`;

const state = {
  playMode: 'daily', // 'daily' | '501'
  themeId: activeThemeId,
  hasThrownOnce: false,
  calloutTimer: null,
  visitClearTimer: null,
  isBoardLocked: false,
  nextHiccupAt: 0,

  daily: {
    practiceReplay: false,
    results: [null, null, null, null, null],
    currentIndex: 0,
    roundComplete: false,
    roundData: null,
  },

  free: {
    score: 501,
    visitStartScore: 501,
    doubleOut: store.doubleOut,
    beerCount: 1,
    visitDarts: [],
    totalDarts: 0,
    totalPoints: 0,
    bestVisit: 0,
    undoStack: [],
    won: false,
    awaitingPull: false,
  },

  input: {
    pointerId: null,
    isTouch: false,
    lastClientX: 0,
    lastClientY: 0,
    baseNx: 0,
    baseNy: 0,
    targetBaseNx: 0,
    targetBaseNy: 0,
    driftedNx: 0,
    driftedNy: 0,
    squinting: false,
    squintStart: 0,
    chargeProgress: 0,
    fatigue: 0,
    swaySeed: Math.random() * 100,
    cancelledOffBoard: false,
    lockHapticFired: false,
  },
};

function getCurrentBeerCount() {
  if (state.playMode === 'daily') {
    return Math.max(1, Math.min(5, state.daily.currentIndex + 1));
  }
  return state.free.beerCount;
}

function getCurrentBeerLevel() {
  return getBeerLevel(getCurrentBeerCount());
}

function gaussianRandom() {
  let u = 0;
  let v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
}

function showCallout(label, sub = '', accent = '') {
  if (state.calloutTimer) clearTimeout(state.calloutTimer);
  calloutLabel.textContent = label;
  calloutSub.textContent = sub;
  hitCallout.className = 'callout visible' + (accent ? ` accent-${accent}` : '');
  state.calloutTimer = setTimeout(() => {
    hitCallout.classList.remove('visible');
  }, 1500);
}

function renderPipsHTML(pips) {
  return [0, 1, 2]
    .map(i => `<span class="medal-pip${i < pips ? ' lit' : ''}"></span>`)
    .join('');
}

function clearPendingTimers() {
  if (state.visitClearTimer) {
    clearTimeout(state.visitClearTimer);
    state.visitClearTimer = null;
  }
}

function scheduleNextHiccup(now) {
  const lvl = getCurrentBeerLevel();
  if (lvl.hiccupInterval > 0) {
    state.nextHiccupAt = now + (lvl.hiccupInterval * 0.72 + Math.random() * lvl.hiccupInterval * 0.65) * 1000;
  } else {
    state.nextHiccupAt = 0;
  }
}

function triggerMissGag(hit) {
  const gags = activeTheme.missGags;
  const gag = gags[Math.floor(Math.random() * gags.length)];
  renderer.spawnBurst(hit.nx, hit.ny, 'brick');
  renderer.triggerImpactShake(5.5, gag.label.includes('LAMP'));
  sound.playWallClink();
  haptics.miss();
  return gag;
}

// ---- Daily Series Engine ----
function initDailyFromStore() {
  const savedDay = store.days[todayKey];
  state.daily.practiceReplay = false;
  if (savedDay && Array.isArray(savedDay.results)) {
    state.daily.results = [...savedDay.results];
    const firstIncomplete = state.daily.results.findIndex(r => !r);
    if (firstIncomplete === -1) {
      initDailyRound(4, true, false);
      openSummaryModal();
      return;
    }
    initDailyRound(firstIncomplete, false, false);
  } else {
    state.daily.results = [null, null, null, null, null];
    initDailyRound(0, false, false);
  }
}

function startDailyPracticeReplay() {
  closeSummaryModal();
  state.playMode = 'daily';
  state.daily.practiceReplay = true;
  state.daily.results = [null, null, null, null, null];
  initDailyRound(0, false, false);
}

function initDailyRound(index, alreadyCompleted = false, playDrinkAnim = false) {
  clearPendingTimers();
  renderer.clearDarts(false);
  renderer.setSquintTarget(false);

  const game = dailySeries.games[index];
  state.daily.currentIndex = index;
  state.daily.roundComplete = alreadyCompleted;

  const rd = {
    gameId: game.id,
    darts: [],
    visitOffset: 0,
    awaitingVisitClear: false,
    totalScore: 0,
    hotHits: 0,
    props: [],
    smashedCount: 0,
    patronsHit: 0,
    coasters: [],
    spills: 0,
  };

  if (game.id === 'props') {
    rd.props = game.props.map(p => {
      const coords = getBedCoords(p.number, p.radius);
      return { ...p, nx: coords.nx, ny: coords.ny, smashed: false };
    });
  } else if (game.id === 'coasters') {
    rd.coasters = game.coasters.map(c => {
      const coords = getBedCoords(c.number, c.radius);
      return { ...c, nx: coords.nx, ny: coords.ny, spilled: false };
    });
  }

  state.daily.roundData = rd;
  state.isBoardLocked = alreadyCompleted;

  // Escalate bar crowd visuals + progressive ambient pub soundscape!
  renderer.setCrowdStage(game.crowdStage);
  sound.setCrowdLevel(game.crowdAudio);

  const newBeerCount = index + 1;
  const lvl = getBeerLevel(newBeerCount);
  sound.setDrunkLevel(lvl.drunkAudio || 0);

  if (playDrinkAnim && !alreadyCompleted && newBeerCount > 1) {
    const isShot = Boolean(lvl.isShot);
    if (isShot) {
      sound.playShotSlam();
      haptics.shotSlam();
    } else {
      sound.playDrink();
      haptics.drink();
    }
    const crowdNote = isShot
      ? 'Shots hit fast — crowd is rowdy!'
      : game.crowdStage === 2
        ? 'Bar is packed — Last Call!'
        : game.crowdStage === 1 && index === 2
          ? 'Bar is filling up…'
          : 'Down the hatch';
    showCallout(lvl.toast, crowdNote, 'brass');
    renderer.triggerDrinkAnimation(
      newBeerCount,
      () => {
        scheduleNextHiccup(performance.now());
        syncBoardVisuals();
        renderAllUI();
      },
      isShot
    );
  } else {
    renderer.setBeerCount(newBeerCount);
    scheduleNextHiccup(performance.now());
  }

  syncBoardVisuals();
  renderAllUI();
}

function syncBoardVisuals() {
  renderer.setHotZone(false);
  renderer.setPinnedProps([]);
  renderer.setCoasters([]);
  renderer.setHighlights([], { showBullRings: false });
  renderer.setCrossingPatrons(false);

  if (state.playMode === 'daily') {
    const game = dailySeries.games[state.daily.currentIndex];
    const rd = state.daily.roundData;
    if (!rd || state.daily.roundComplete) {
      if (game.id === 'lastcall') renderer.setHighlights([], { showBullRings: true });
      return;
    }

    if (game.patronsActive) {
      renderer.setCrossingPatrons(true, game.patronSpeed || 0.38);
    }

    if (game.id === 'hotzone') {
      renderer.setHotZone(true, game.sweepSpeed, game.sweepDir);
    } else if (game.id === 'props') {
      renderer.setPinnedProps(rd.props);
    } else if (game.id === 'coasters') {
      renderer.setCoasters(rd.coasters);
    } else if (game.id === 'lastcall') {
      renderer.setHighlights([{ type: 'bull', innerOnly: false, number: 25 }], { showBullRings: true });
    }
    return;
  }

  // Free Play 501
  const beer = state.free.beerCount;
  const lvl = getBeerLevel(beer);
  renderer.setCrowdStage(beer >= 5 ? 2 : beer >= 3 ? 1 : 0);
  sound.setCrowdLevel(0.16 + (beer - 1) * 0.19);
  sound.setDrunkLevel(lvl.drunkAudio || 0);
  if (!state.free.won) {
    const dartsLeft = 3 - state.free.visitDarts.length;
    const route = getCheckoutRoute(state.free.score, dartsLeft || 3, state.free.doubleOut);
    const nextTarget = route && route.length ? parseBedToken(route[0]) : null;
    renderer.setHighlights(nextTarget ? [nextTarget] : [], { showBullRings: false });
  }
}

function handleDailyDartLanded(hit, patronHit = null) {
  const game = dailySeries.games[state.daily.currentIndex];
  const rd = state.daily.roundData;
  let finishedRound = false;

  // If a strolling animal patron intercepted the dart in mid-air!
  if (patronHit) {
    rd.patronsHit += 1;
    sound.playPatronHit();
    haptics.penalty();
    renderer.spawnBurst(patronHit.nx, patronHit.ny, 'foam');
    renderer.triggerImpactShake(7.5);

    if (game.id === 'lane') {
      rd.totalScore = Math.max(0, rd.totalScore - 10);
      showCallout(patronHit.shout, '-10 pts · Blocked!', 'crimson');
      rd.darts.push({ hit: null, label: 'BONK!', sub: '-10', cls: 'bust' });
    } else {
      showCallout(patronHit.shout, 'Dart blocked!', 'crimson');
      rd.darts.push({ hit: null, label: 'BONK!', sub: '0', cls: 'bust' });
    }

    if (rd.darts.length >= game.maxDarts) finishedRound = true;
  } else if (game.id === 'hotzone') {
    const mult = getHotZoneMultiplier(hit, renderer.getHotZoneAngle());
    const pts = hit.score * mult;
    rd.totalScore += pts;
    if (mult > 1) rd.hotHits += 1;

    if (hit.isMiss) {
      const gag = triggerMissGag(hit);
      showCallout(gag.label, gag.sub);
    } else {
      sound.playImpact(hit, mult >= 2);
      haptics.hit(mult === 3 || hit.mult === 3 || hit.score === 50);
      renderer.triggerImpactShake(mult === 3 ? 6 : 3);
      if (mult === 3) {
        renderer.spawnBurst(hit.nx, hit.ny, 'shatter', '#ffd478');
        showCallout(`${hit.shortLabel} ×3 · ${pts}`, 'NEON HOT-ZONE!', 'brass');
      } else if (mult === 2) {
        showCallout(`${hit.shortLabel} ×2 · ${pts}`, 'Hot-zone edge', 'green');
      } else {
        showCallout(`${hit.shortLabel} · ${pts}`);
      }
    }

    rd.darts.push({
      hit,
      label: hit.isMiss ? 'WALL' : hit.shortLabel,
      sub: mult > 1 ? `×${mult}` : `${pts}`,
      cls: mult === 3 ? 'special' : mult === 2 ? 'hit-good' : '',
    });

    if (rd.darts.length >= game.maxDarts) finishedRound = true;
  } else if (game.id === 'props') {
    let hitProp = null;
    for (const p of rd.props) {
      if (!p.smashed && Math.hypot(hit.nx - p.nx, hit.ny - p.ny) <= p.hitRadius) {
        hitProp = p;
        break;
      }
    }

    if (hitProp) {
      hitProp.smashed = true;
      rd.smashedCount += 1;
      sound.playShatter();
      haptics.hit(true);
      renderer.spawnBurst(hitProp.nx, hitProp.ny, 'shatter', hitProp.color);
      renderer.triggerImpactShake(7);
      showCallout(
        'SHATTERED!',
        rd.smashedCount === 3 ? 'All 3 destroyed!' : `${3 - rd.smashedCount} left on board`,
        'green'
      );
      rd.darts.push({ hit, label: hitProp.label, sub: 'SMASH', cls: 'hit-good' });
    } else if (hit.isMiss) {
      const gag = triggerMissGag(hit);
      showCallout(gag.label, gag.sub);
      rd.darts.push({ hit, label: 'WALL', sub: 'miss', cls: '' });
    } else {
      sound.playImpact(hit, false);
      haptics.hit(false);
      renderer.triggerImpactShake(2.5);
      showCallout(hit.shortLabel, `Aim for the ${activeTheme.propName.toLowerCase()}`);
      rd.darts.push({ hit, label: hit.shortLabel, sub: 'miss', cls: '' });
    }

    if (rd.smashedCount >= 3 || rd.darts.length >= game.maxDarts) finishedRound = true;
  } else if (game.id === 'lane') {
    if (hit.isMiss) {
      const gag = triggerMissGag(hit);
      showCallout(gag.label, gag.sub);
      rd.darts.push({ hit, label: 'WALL', sub: '0', cls: '' });
    } else {
      rd.totalScore += hit.score;
      sound.playImpact(hit, hit.mult === 3 || hit.score === 50);
      haptics.hit(hit.mult === 3 || hit.score === 50);
      renderer.triggerImpactShake(hit.score >= 50 ? 5 : 2.5);
      showCallout(`${hit.shortLabel} · +${hit.score}`, 'Clean lane!', hit.score >= 50 ? 'brass' : '');
      rd.darts.push({
        hit,
        label: hit.shortLabel,
        sub: `+${hit.score}`,
        cls: hit.mult === 3 || hit.score === 50 ? 'special' : '',
      });
    }

    if (rd.darts.length >= game.maxDarts) finishedRound = true;
  } else if (game.id === 'coasters') {
    let hitCoaster = null;
    for (const c of rd.coasters) {
      if (Math.hypot(hit.nx - c.nx, hit.ny - c.ny) <= c.hitRadius) {
        hitCoaster = c;
        break;
      }
    }

    if (hitCoaster) {
      hitCoaster.spilled = true;
      rd.spills += 1;
      rd.totalScore = Math.max(0, rd.totalScore - 15);
      sound.playPenaltyFoam();
      haptics.penalty();
      renderer.spawnBurst(hitCoaster.nx, hitCoaster.ny, 'foam');
      renderer.triggerDrunkSpike();
      showCallout('SPILLED! -15', 'Penalty chug spike!', 'crimson');
      rd.darts.push({ hit, label: 'SIP!', sub: '-15', cls: 'bust' });
    } else if (hit.isMiss) {
      const gag = triggerMissGag(hit);
      showCallout(gag.label, gag.sub);
      rd.darts.push({ hit, label: 'WALL', sub: '0', cls: '' });
    } else {
      rd.totalScore += hit.score;
      sound.playImpact(hit, hit.mult === 3 || hit.score === 50);
      haptics.hit(hit.mult === 3 || hit.score === 50);
      renderer.triggerImpactShake(hit.score >= 50 ? 5 : 2.5);
      showCallout(`${hit.shortLabel} · +${hit.score}`, 'Clean throw', hit.score >= 50 ? 'brass' : '');
      rd.darts.push({
        hit,
        label: hit.shortLabel,
        sub: `+${hit.score}`,
        cls: hit.mult === 3 || hit.score === 50 ? 'special' : '',
      });
    }

    if (rd.darts.length >= game.maxDarts) finishedRound = true;
  } else if (game.id === 'lastcall') {
    const dartPts = scoreBullDart(hit);
    const mmTxt = `${hit.mm.toFixed(1)}mm`;
    if (hit.isMiss) {
      const gag = triggerMissGag(hit);
      showCallout(gag.label, gag.sub);
    } else {
      sound.playImpact(hit, hit.isBull);
      haptics.hit(hit.isBull);
      renderer.triggerImpactShake(hit.isBull ? 6.5 : 3);
      if (hit.number === 25 && hit.mult === 2) {
        renderer.spawnBurst(hit.nx, hit.ny, 'shatter', '#ffe299');
        showCallout('PLASTERED BULL!', mmTxt, 'brass');
      } else if (hit.number === 25) {
        showCallout('OUTER BULL', mmTxt, 'green');
      } else {
        showCallout(mmTxt, `+${dartPts}`);
      }
    }

    const cls = hit.number === 25 && hit.mult === 2 ? 'special' : hit.isBull ? 'hit-good' : '';
    rd.darts.push({
      hit,
      label: hit.isMiss ? 'WALL' : hit.isBull ? hit.shortLabel : mmTxt,
      sub: `+${dartPts}`,
      cls,
    });
    rd.totalScore = Math.min(100, rd.darts.reduce((s, d) => s + (d.hit ? scoreBullDart(d.hit) : 0), 0));

    if (rd.darts.length >= game.maxDarts) finishedRound = true;
  }

  if (finishedRound) {
    finishDailyRound();
  } else {
    if (game.maxDarts === 5 && rd.darts.length === 3) {
      rd.awaitingVisitClear = true;
      state.visitClearTimer = setTimeout(() => {
        if (state.playMode === 'daily' && state.daily.roundData === rd && rd.awaitingVisitClear) {
          renderer.clearDarts(true);
          rd.visitOffset = 3;
          rd.awaitingVisitClear = false;
          renderAllUI();
        }
      }, 520);
    }
    syncBoardVisuals();
    renderAllUI();
  }
}

function finishDailyRound() {
  const game = dailySeries.games[state.daily.currentIndex];
  const rd = state.daily.roundData;

  let result;
  if (game.id === 'hotzone') {
    result = scoreHotZone(rd.totalScore, rd.hotHits);
  } else if (game.id === 'props') {
    result = scorePropSmash(rd.smashedCount, rd.darts.length, game.maxDarts);
  } else if (game.id === 'lane') {
    result = scoreWatchLane(rd.totalScore, rd.patronsHit);
  } else if (game.id === 'coasters') {
    result = scoreCoasters(rd.totalScore, rd.spills);
  } else {
    result = scoreLastCall(rd.darts.filter(d => d.hit).map(d => d.hit));
  }

  state.daily.roundComplete = true;
  state.isBoardLocked = true;
  state.daily.results[game.index] = result;

  if (!state.daily.practiceReplay) {
    recordDailyGameResult(store, todayKey, game.index, result);
  }

  const allComplete = state.daily.results.every(Boolean);
  if (allComplete) sound.playSeriesComplete();
  else sound.playRoundComplete(result.tier === 'gold');

  syncBoardVisuals();
  renderAllUI();

  if (allComplete) {
    setTimeout(() => {
      if (state.playMode === 'daily') openSummaryModal();
    }, 850);
  }
}

function advanceDailyRound() {
  if (state.playMode !== 'daily') return;
  const nextIdx = state.daily.results.findIndex(r => !r);
  if (nextIdx === -1) openSummaryModal();
  else initDailyRound(nextIdx, false, true);
}

// ---- Free Play 501 Engine ----
function init501Mode() {
  clearPendingTimers();
  renderer.clearDarts(false);
  renderer.setSquintTarget(false);
  state.playMode = '501';
  state.isBoardLocked = false;
  state.free = {
    score: 501,
    visitStartScore: 501,
    doubleOut: store.doubleOut,
    beerCount: state.free.beerCount || 1,
    visitDarts: [],
    totalDarts: 0,
    totalPoints: 0,
    bestVisit: 0,
    undoStack: [],
    won: false,
    awaitingPull: false,
  };
  renderer.setBeerCount(state.free.beerCount);
  scheduleNextHiccup(performance.now());
  syncBoardVisuals();
  renderAllUI();
}

function handleFreeDartLanded(hit) {
  const f = state.free;
  f.undoStack.push({
    score: f.score,
    visitStartScore: f.visitStartScore,
    visitDarts: f.visitDarts.map(d => ({ ...d })),
    totalDarts: f.totalDarts,
    totalPoints: f.totalPoints,
    bestVisit: f.bestVisit,
    won: f.won,
    awaitingPull: f.awaitingPull,
  });
  if (f.undoStack.length > 20) f.undoStack.shift();

  f.totalDarts += 1;
  const nextScore = f.score - hit.score;
  const isBust = f.doubleOut
    ? nextScore < 0 || nextScore === 1 || (nextScore === 0 && !hit.isDouble)
    : nextScore < 0;

  if (isBust) {
    sound.playImpact(hit, false);
    sound.playBust();
    haptics.penalty();
    f.score = f.visitStartScore;
    f.visitDarts.push({ hit, label: hit.shortLabel, sub: 'BUST', cls: 'bust' });
    showCallout('BUST', `Stays ${f.score}`, 'crimson');
    scheduleFreeVisitClear();
  } else if (nextScore === 0) {
    sound.playImpact(hit, true);
    sound.playSeriesComplete();
    haptics.hit(true);
    renderer.spawnBurst(hit.nx, hit.ny, 'shatter', '#ffe299');
    f.score = 0;
    f.totalPoints += hit.score;
    f.visitDarts.push({ hit, label: hit.shortLabel, sub: 'OUT', cls: 'hit-good' });
    const visitSum = f.visitDarts.reduce((s, d) => s + d.hit.score, 0);
    f.bestVisit = Math.max(f.bestVisit, visitSum);
    f.won = true;
    state.isBoardLocked = true;
    showCallout('GAME SHOT!', hit.shortLabel, 'green');
    setTimeout(() => {
      if (state.playMode === '501' && state.free.won) openFreeWinModal(hit.shortLabel);
    }, 650);
  } else {
    if (hit.isMiss) {
      const gag = triggerMissGag(hit);
      showCallout(gag.label, gag.sub);
    } else {
      sound.playImpact(hit, hit.score >= 50);
      haptics.hit(hit.score >= 50);
      renderer.triggerImpactShake(hit.score >= 50 ? 5 : 2.5);
      showCallout(`${hit.shortLabel} · ${hit.score}`, `${nextScore} left`);
    }
    f.score = nextScore;
    f.totalPoints += hit.score;
    f.visitDarts.push({
      hit,
      label: hit.isMiss ? 'WALL' : hit.shortLabel,
      sub: `${hit.score}`,
      cls: hit.mult === 3 || hit.score === 50 ? 'special' : '',
    });

    if (f.visitDarts.length === 3) {
      const visitSum = f.visitDarts.reduce((s, d) => s + d.hit.score, 0);
      f.bestVisit = Math.max(f.bestVisit, visitSum);
      if (visitSum === 180) showCallout('180!', '', 'brass');
      f.visitStartScore = f.score;
      scheduleFreeVisitClear();
    }
  }

  syncBoardVisuals();
  renderAllUI();
}

function scheduleFreeVisitClear() {
  state.free.awaitingPull = true;
  clearPendingTimers();
  state.visitClearTimer = setTimeout(pullFreeDarts, 950);
}

function pullFreeDarts() {
  clearPendingTimers();
  if (state.playMode !== '501' || !state.free.awaitingPull) return;
  renderer.clearDarts(true);
  state.free.visitDarts = [];
  state.free.visitStartScore = state.free.score;
  state.free.awaitingPull = false;
  syncBoardVisuals();
  renderAllUI();
}

function undoFreeDart() {
  if (state.playMode !== '501' || state.free.undoStack.length === 0) return;
  clearPendingTimers();
  const prev = state.free.undoStack.pop();
  Object.assign(state.free, prev);
  state.isBoardLocked = prev.won;
  renderer.clearDarts(false);
  for (const d of state.free.visitDarts) {
    if (d.hit) {
      renderer.embeddedDarts.push({
        nx: d.hit.nx,
        ny: d.hit.ny,
        tiltAngle: -0.28,
        landTime: 0,
      });
    }
  }
  syncBoardVisuals();
  renderAllUI();
}

// ---- Squint & Snap Throw Physics ----
function canAcceptThrow() {
  if (state.isBoardLocked || renderer.flyingDart || renderer.isDrinking()) return false;
  if (state.playMode === 'daily') {
    if (state.daily.roundComplete) return false;
    const game = dailySeries.games[state.daily.currentIndex];
    if (state.daily.roundData.darts.length >= game.maxDarts) return false;
  } else if (state.free.won) {
    return false;
  }
  return true;
}

function snapThrow() {
  if (!state.input.squinting) return;
  const cancelled = state.input.cancelledOffBoard;
  state.input.squinting = false;
  state.input.cancelledOffBoard = false;
  renderer.setSquintTarget(false);

  if (cancelled || !canAcceptThrow()) return;

  if (state.playMode === 'daily' && state.daily.roundData.awaitingVisitClear) {
    clearPendingTimers();
    renderer.clearDarts(true);
    state.daily.roundData.visitOffset = 3;
    state.daily.roundData.awaitingVisitClear = false;
  } else if (state.playMode === '501' && state.free.awaitingPull) {
    pullFreeDarts();
  }

  if (!state.hasThrownOnce) state.hasThrownOnce = true;

  const inp = state.input;
  const lvl = getCurrentBeerLevel();
  const holdMs = performance.now() - inp.squintStart;

  const rushPenalty = holdMs < 180 ? 0.065 : holdMs < 280 ? 0.024 : 0;
  const sigma = 0.012 + lvl.spreadBonus + rushPenalty + inp.fatigue * 0.04;
  const landNx = Math.max(-1.42, Math.min(1.42, inp.driftedNx + gaussianRandom() * sigma));
  const landNy = Math.max(-1.42, Math.min(1.42, inp.driftedNy + gaussianRandom() * sigma));

  sound.playThrow(rushPenalty === 0 && inp.fatigue < 0.3);
  haptics.throwSnap();

  renderer.launchDart(
    landNx,
    landNy,
    (tx, ty, tiltAngle, now, patronHit = null) => {
      // Mid-flight pixel-accurate patron interception!
      if (patronHit) {
        handleDailyDartLanded(null, patronHit);
        return;
      }

      // Otherwise embed dart cleanly into the board
      renderer.embeddedDarts.push({ nx: tx, ny: ty, tiltAngle, landTime: now });
      const hit = evaluateHit(tx, ty);
      renderer.triggerHitFlash(hit);
      if (hit.isBull) {
        sound.playMonkeyHowl(hit.mult === 2);
        haptics.bullseye();
        renderer.triggerBullseyeHowl();
      }
      if (state.playMode === 'daily') handleDailyDartLanded(hit, null);
      else handleFreeDartLanded(hit);
    },
    state.playMode === 'daily'
  );
}

// ---- Pointer Events ----
canvas.addEventListener('pointerdown', e => {
  if (e.button === 2) {
    state.input.squinting = false;
    renderer.setSquintTarget(false);
    return;
  }
  if (renderer.isDrinking()) {
    renderer.skipDrinkAnimation();
  }
  if (!canAcceptThrow()) return;

  if (state.playMode === 'daily' && state.daily.roundData.awaitingVisitClear) {
    clearPendingTimers();
    renderer.clearDarts(true);
    state.daily.roundData.visitOffset = 3;
    state.daily.roundData.awaitingVisitClear = false;
    renderAllUI();
  } else if (state.playMode === '501' && state.free.awaitingPull) {
    pullFreeDarts();
  }

  e.preventDefault();
  canvas.setPointerCapture(e.pointerId);

  const isTouch = e.pointerType === 'touch';
  state.input.pointerId = e.pointerId;
  state.input.isTouch = isTouch;
  state.input.lastClientX = e.clientX;
  state.input.lastClientY = e.clientY;
  state.input.cancelledOffBoard = false;

  if (renderer.zoomT > 0.72) {
    const pos = renderer.screenToBoard(e.clientX, e.clientY, isTouch ? -48 : 0);
    state.input.baseNx = Math.max(-1.25, Math.min(1.25, pos.nx));
    state.input.baseNy = Math.max(-1.25, Math.min(1.25, pos.ny));
  } else {
    const rect = canvas.getBoundingClientRect();
    const relX = (e.clientX - (rect.left + rect.width * 0.5)) / (rect.width * 0.5);
    const relY = (e.clientY - (rect.top + rect.height * 0.5)) / (rect.height * 0.5);
    state.input.baseNx = Math.max(-0.55, Math.min(0.55, relX * 0.45));
    state.input.baseNy = Math.max(-0.55, Math.min(0.55, relY * 0.45 - (isTouch ? 0.14 : 0)));
  }
  state.input.targetBaseNx = state.input.baseNx;
  state.input.targetBaseNy = state.input.baseNy;

  state.input.squinting = true;
  state.input.squintStart = performance.now();
  state.input.chargeProgress = 0;
  state.input.fatigue = 0;
  state.input.lockHapticFired = false;

  sound.playSquint();
  haptics.squintStart();
  renderer.setSquintTarget(true);
});

canvas.addEventListener('pointermove', e => {
  if (!state.input.squinting || (state.input.pointerId !== null && state.input.pointerId !== e.pointerId)) {
    return;
  }
  const dx = e.clientX - state.input.lastClientX;
  const dy = e.clientY - state.input.lastClientY;
  state.input.lastClientX = e.clientX;
  state.input.lastClientY = e.clientY;

  const { dnx, dny } = renderer.screenDeltaToBoardDelta(dx, dy);
  const steerGain = state.input.isTouch ? 1.18 : 1.05;
  state.input.targetBaseNx = Math.max(-1.32, Math.min(1.32, state.input.targetBaseNx + dnx * steerGain));
  state.input.targetBaseNy = Math.max(-1.32, Math.min(1.32, state.input.targetBaseNy + dny * steerGain));

  if (state.input.isTouch) {
    const rect = canvas.getBoundingClientRect();
    state.input.cancelledOffBoard = e.clientY > rect.bottom + 36;
  }
});

canvas.addEventListener('pointerup', e => {
  if (state.input.squinting && (state.input.pointerId === null || state.input.pointerId === e.pointerId)) {
    snapThrow();
  }
  state.input.pointerId = null;
});

canvas.addEventListener('pointercancel', () => {
  state.input.squinting = false;
  state.input.cancelledOffBoard = false;
  state.input.pointerId = null;
  renderer.setSquintTarget(false);
});

canvas.addEventListener('contextmenu', e => e.preventDefault());

window.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    if (state.input.squinting) {
      state.input.squinting = false;
      renderer.setSquintTarget(false);
    } else if (!settingsModal.hidden) {
      closeSettingsModal();
    } else if (!summaryModal.hidden) {
      closeSummaryModal();
    } else if (!freeWinModal.hidden) {
      freeWinModal.hidden = true;
    }
  } else if (
    (e.key === 'Enter' || e.key === ' ') &&
    state.playMode === 'daily' &&
    state.daily.roundComplete &&
    summaryModal.hidden &&
    settingsModal.hidden
  ) {
    e.preventDefault();
    advanceDailyRound();
  }
});

// ---- UI Rendering ----
function renderAllUI() {
  const isDaily = state.playMode === 'daily';
  canvas.classList.toggle('locked', !canAcceptThrow());

  modeSwitchBtn.textContent = isDaily ? '501' : 'Daily';
  modeSwitchBtn.classList.toggle('active', !isDaily);

  const lvl = getCurrentBeerLevel();
  beerTagEl.textContent = lvl.badge || `Pint ${lvl.beers} · ${lvl.name}`;
  beerTagEl.classList.toggle('interactive', !isDaily);
  beerTagEl.title = isDaily ? `Drink ${lvl.beers} of 5` : 'Tap to order another round';

  const officialDone = Boolean(store.days[todayKey] && store.days[todayKey].completed);
  const allDone = state.daily.results.every(Boolean);
  summaryOpenBtn.hidden = !isDaily || (!allDone && !officialDone);
  seriesStrip.hidden = !isDaily;

  if (isDaily) renderDailyUI();
  else render501UI();
}

function renderDailyUI() {
  const game = dailySeries.games[state.daily.currentIndex];
  const rd = state.daily.roundData;
  const dartsUsed = rd.darts.length;
  const dartsLeft = Math.max(0, game.maxDarts - dartsUsed);
  const allComplete = state.daily.results.every(Boolean);
  const lvl = getCurrentBeerLevel();

  const total = state.daily.results.reduce((s, r) => s + (r ? r.points : 0), 0);
  dailyTotalScoreEl.textContent = String(total);
  seriesStepsEl.innerHTML = dailySeries.games
    .map((g, i) => {
      const r = state.daily.results[i];
      const active = i === state.daily.currentIndex;
      const cls = ['prog-seg'];
      if (active) cls.push('active');
      if (r) cls.push('done', `tier-${r.tier}`);
      const label = r ? `${r.points}` : g.roman;
      return `<button type="button" class="${cls.join(' ')}" ${!r && !active ? 'disabled' : ''} aria-label="Game ${g.roman}: ${g.shortName}">${label}</button>`;
    })
    .join('');

  gameTitleEl.textContent = `${game.roman}. ${game.title}`;
  const currentRes = state.daily.results[game.index];

  if (state.daily.roundComplete && currentRes && rd.darts.length === 0) {
    metricMainValueEl.textContent = `${currentRes.points}`;
    objectiveLineEl.innerHTML = `<span class="obj-text">${currentRes.detail}</span><span class="obj-right">${currentRes.label}</span>`;
  } else if (game.id === 'hotzone') {
    metricMainValueEl.textContent = String(rd.totalScore);
    objectiveLineEl.innerHTML = `<span class="obj-text">Hit the sweeping neon 3× spotlight</span><span class="obj-right">170+ gold</span>`;
  } else if (game.id === 'props') {
    metricMainValueEl.textContent = `${rd.smashedCount}/3`;
    objectiveLineEl.innerHTML = `
      <div class="obj-chips">
        ${rd.props
          .map(p => `<span class="obj-chip ${p.smashed ? 'hit' : 'current'}">${p.label}${p.smashed ? ' ✓' : ''}</span>`)
          .join('')}
      </div>
      <span class="obj-right">smash all 3</span>`;
  } else if (game.id === 'lane') {
    metricMainValueEl.textContent = String(rd.totalScore);
    objectiveLineEl.innerHTML = `<span class="obj-text">Shots kicked in · dodge passing patrons</span><span class="obj-right">${rd.patronsHit} bonks</span>`;
  } else if (game.id === 'coasters') {
    metricMainValueEl.textContent = String(rd.totalScore);
    objectiveLineEl.innerHTML = `<span class="obj-text">Dodge SIP coasters &amp; passing patrons</span><span class="obj-right">${rd.spills} spills</span>`;
  } else if (game.id === 'lastcall') {
    const validHits = rd.darts.filter(d => d.hit);
    const closest = validHits.length ? Math.min(...validHits.map(d => d.hit.mm)) : null;
    metricMainValueEl.textContent = String(rd.totalScore);
    objectiveLineEl.innerHTML = `<span class="obj-text">Packed bar · plastered bullseye bounty</span><span class="obj-right">${closest !== null ? `best ${closest.toFixed(1)}mm` : '0.0mm ideal'}</span>`;
  }

  if (state.daily.roundComplete && currentRes) {
    dockPlay.hidden = true;
    roundCompleteCard.hidden = false;
    rcHeadline.textContent = `+${currentRes.points} pts`;
    rcPips.innerHTML = renderPipsHTML(currentRes.pips);
    rcDetail.textContent = currentRes.detail;
    const nextIdx = state.daily.results.findIndex(r => !r);
    const nextLvl = nextIdx !== -1 ? getBeerLevel(nextIdx + 1) : null;
    rcNextBtn.textContent = allComplete
      ? 'Summary →'
      : `${nextLvl.nextLabel} · ${dailySeries.games[nextIdx].roman} →`;
  } else {
    dockPlay.hidden = false;
    roundCompleteCard.hidden = true;
    undoBtn.hidden = true;
    freeResetBtn.hidden = true;

    const showingVisit2 = game.maxDarts === 5 && (rd.visitOffset === 3 || rd.darts.length > 3);
    const startIdx = showingVisit2 ? 3 : 0;
    const slotCount = showingVisit2 ? 2 : 3;
    const slice = rd.darts.slice(startIdx, startIdx + slotCount);

    visitSlotsEl.innerHTML = [0, 1, 2]
      .map(i => {
        if (i >= slotCount) return `<div class="dart-slot" style="opacity:0.25"><span class="slot-label">·</span></div>`;
        const d = slice[i];
        if (!d) return `<div class="dart-slot"><span class="slot-label">&mdash;</span></div>`;
        return `<div class="dart-slot filled ${d.cls || ''}">
          <span class="slot-label">${d.label}</span>
          ${d.sub ? `<span class="slot-pts">${d.sub}</span>` : ''}
        </div>`;
      })
      .join('');

    dartsRemainingEl.innerHTML = Array.from({ length: game.maxDarts }, (_, i) => {
      return `<span class="dart-pip${i < dartsLeft ? ' active' : ''}" aria-hidden="true"></span>`;
    }).join('');

    turnStatusEl.textContent = renderer.isDrinking()
      ? lvl.isShot
        ? 'Slamming a shot…'
        : 'Downing another pint…'
      : !state.hasThrownOnce
        ? 'Hold to squint · release to snap'
        : `${dartsLeft} dart${dartsLeft === 1 ? '' : 's'} left`;
  }
}

function render501UI() {
  const f = state.free;
  const dartsLeft = f.awaitingPull ? 0 : Math.max(0, 3 - f.visitDarts.length);
  const avg3 = f.totalDarts > 0 ? ((f.totalPoints / f.totalDarts) * 3).toFixed(1) : '0.0';

  gameTitleEl.textContent = 'Classic 501';
  metricMainValueEl.textContent = String(f.score);

  const route = !f.won ? getCheckoutRoute(f.score, dartsLeft || 3, f.doubleOut) : null;
  const routeHTML = route
    ? `<div class="obj-chips">${route.map((s, idx) => `${idx > 0 ? '<span class="obj-arrow">&rarr;</span>' : ''}<span class="obj-chip${idx === 0 ? ' current' : ''}">${s}</span>`).join('')}</div>`
    : `<span class="obj-text">Avg ${avg3} · ${f.totalDarts} darts</span>`;

  objectiveLineEl.innerHTML = `
    ${routeHTML}
    <button type="button" class="rule-toggle-btn" id="inline-double-toggle">${f.doubleOut ? 'Double Out' : 'Straight Out'}</button>`;

  const toggleEl = document.getElementById('inline-double-toggle');
  if (toggleEl) {
    toggleEl.addEventListener('click', () => {
      store.doubleOut = !store.doubleOut;
      saveStore(store);
      state.free.doubleOut = store.doubleOut;
      syncBoardVisuals();
      renderAllUI();
    });
  }

  dockPlay.hidden = false;
  roundCompleteCard.hidden = true;
  undoBtn.hidden = false;
  undoBtn.disabled = f.undoStack.length === 0;
  freeResetBtn.hidden = false;

  visitSlotsEl.innerHTML = [0, 1, 2]
    .map(i => {
      const d = f.visitDarts[i];
      if (!d) return `<div class="dart-slot"><span class="slot-label">&mdash;</span></div>`;
      return `<div class="dart-slot filled ${d.cls || ''}">
        <span class="slot-label">${d.label}</span>
        ${d.sub ? `<span class="slot-pts">${d.sub}</span>` : ''}
      </div>`;
    })
    .join('');

  dartsRemainingEl.innerHTML = [0, 1, 2]
    .map(i => `<span class="dart-pip${i < dartsLeft && !f.won ? ' active' : ''}" aria-hidden="true"></span>`)
    .join('');

  turnStatusEl.textContent = f.won ? `Out in ${f.totalDarts} darts` : `Best ${f.bestVisit}`;
}

// ---- Modals & Share ----
let countdownInterval = null;

function updateMidnightCountdown() {
  const now = new Date();
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0);
  const diffSec = Math.max(0, Math.floor((next - now) / 1000));
  const hh = String(Math.floor(diffSec / 3600)).padStart(2, '0');
  const mm = String(Math.floor((diffSec % 3600) / 60)).padStart(2, '0');
  const ss = String(diffSec % 60).padStart(2, '0');
  nextDailyCountdown.textContent = `Next in ${hh}:${mm}:${ss}`;
}

function openSummaryModal() {
  const savedDay = store.days[todayKey];
  const results = state.daily.practiceReplay
    ? state.daily.results
    : savedDay && savedDay.results.every(Boolean)
      ? savedDay.results
      : state.daily.results;

  const total = results.reduce((s, r) => s + (r ? r.points : 0), 0);
  const streak = getActiveStreak(store, todayKey);
  const golds = results.filter(r => r && r.tier === 'gold').length;

  summaryEyebrow.textContent = state.daily.practiceReplay
    ? `Practice Replay · #${dailySeries.edition}`
    : `Daily Darts #${dailySeries.edition} · ${dailySeries.readableDate}`;
  summaryTitle.textContent = `${total} / 500`;
  summarySubtitle.textContent =
    total >= 430
      ? 'Four pints & a shot deep — still dead-eyed.'
      : total >= 340
        ? 'Sharp throwing through shots & pints.'
        : total >= 240
          ? 'Solid night at the pub.'
          : 'Those shots hit hard — try again tomorrow.';

  summaryBreakdown.innerHTML = dailySeries.games
    .map((g, i) => {
      const r = results[i];
      return `<div class="summary-row">
        <div class="summary-row-left">
          <span class="summary-row-num">${g.roman}</span>
          <span class="summary-row-name">${g.shortName}</span>
          <span class="summary-row-note">${r ? r.note : '—'}</span>
        </div>
        <div class="summary-row-right">
          <div class="medal-pips">${renderPipsHTML(r ? r.pips : 0)}</div>
          <span class="summary-row-pts">${r ? r.points : 0}</span>
        </div>
      </div>`;
    })
    .join('');

  summaryStats.innerHTML = `
    <span>Streak <strong>${streak}</strong></span>
    <span>Gold <strong>${golds}/5</strong></span>
    <span>Best <strong>${store.bestDailyScore || total}</strong></span>`;

  shareResultBtn.textContent = 'Copy Result';
  summaryModal.hidden = false;
  updateMidnightCountdown();
  if (countdownInterval) clearInterval(countdownInterval);
  countdownInterval = setInterval(updateMidnightCountdown, 1000);
}

function closeSummaryModal() {
  summaryModal.hidden = true;
  if (countdownInterval) {
    clearInterval(countdownInterval);
    countdownInterval = null;
  }
}

function openFreeWinModal(lastDartLabel) {
  const f = state.free;
  const avg3 = f.totalDarts > 0 ? ((f.totalPoints / f.totalDarts) * 3).toFixed(1) : '0.0';
  freeWinSummary.textContent = `Checked out on ${lastDartLabel} in ${f.totalDarts} darts.`;
  freeWinStats.innerHTML = `
    <span>Darts <strong>${f.totalDarts}</strong></span>
    <span>Avg <strong>${avg3}</strong></span>
    <span>Best <strong>${f.bestVisit}</strong></span>`;
  freeWinModal.hidden = false;
}

// ---- Controls ----
modeSwitchBtn.addEventListener('click', () => {
  haptics.tap();
  if (state.playMode === 'daily') init501Mode();
  else {
    state.playMode = 'daily';
    initDailyFromStore();
  }
});

beerTagEl.addEventListener('click', () => {
  if (state.playMode !== '501') return;
  if (renderer.isDrinking()) renderer.skipDrinkAnimation();
  const nextBeer = (state.free.beerCount % 5) + 1;
  state.free.beerCount = nextBeer;
  syncBoardVisuals();
  const lvl = getBeerLevel(nextBeer);
  if (nextBeer > 1) {
    const isShot = Boolean(lvl.isShot);
    if (isShot) {
      sound.playShotSlam();
      haptics.shotSlam();
    } else {
      sound.playDrink();
      haptics.drink();
    }
    showCallout(lvl.toast, isShot ? 'Bottoms up!' : 'Cheers!', 'brass');
    renderer.triggerDrinkAnimation(
      nextBeer,
      () => {
        scheduleNextHiccup(performance.now());
        renderAllUI();
      },
      isShot
    );
  } else {
    haptics.tap();
    renderer.setBeerCount(1);
    scheduleNextHiccup(performance.now());
    showCallout('Pint #1 · Steady', 'Fresh start');
  }
  renderAllUI();
});

function syncSoundButtons() {
  soundToggleBtn.setAttribute('aria-pressed', String(store.soundEnabled));
  if (settingsSoundBtn) {
    settingsSoundBtn.textContent = store.soundEnabled ? 'On' : 'Off';
    settingsSoundBtn.classList.toggle('active', store.soundEnabled);
  }
}

function toggleSoundFromGesture() {
  haptics.tap();
  store.soundEnabled = !store.soundEnabled;
  sound.setEnabled(store.soundEnabled, true);
  syncSoundButtons();
  saveStore(store);
}

function openSettingsModal() {
  syncSoundButtons();
  settingsSubtitle.textContent =
    state.playMode === 'daily'
      ? "Restart today's 5-round playthrough from Pint 1."
      : 'Start a fresh 501 game from Pint 1.';
  settingsModal.hidden = false;
}

function closeSettingsModal() {
  settingsModal.hidden = true;
}

function resetPlaythrough() {
  haptics.tap();
  closeSettingsModal();
  closeSummaryModal();
  freeWinModal.hidden = true;
  if (renderer.isDrinking()) renderer.skipDrinkAnimation();

  if (state.playMode === 'daily') {
    resetTodayDaily(store, todayKey);
    state.daily.practiceReplay = false;
    state.daily.results = [null, null, null, null, null];
    initDailyRound(0, false, false);
    showCallout('Fresh Tab', 'Back to Pint #1');
  } else {
    state.free.beerCount = 1;
    init501Mode();
    showCallout('Fresh 501', 'Back to Pint #1');
  }
}

soundToggleBtn.addEventListener('click', toggleSoundFromGesture);
settingsSoundBtn.addEventListener('click', toggleSoundFromGesture);

settingsBtn.addEventListener('click', () => {
  haptics.tap();
  openSettingsModal();
});
closeSettingsBtn.addEventListener('click', () => {
  haptics.tap();
  closeSettingsModal();
});
resetPlaythroughBtn.addEventListener('click', resetPlaythrough);
settingsModal.addEventListener('click', e => {
  if (e.target === settingsModal) closeSettingsModal();
});

summaryOpenBtn.addEventListener('click', () => {
  haptics.tap();
  openSummaryModal();
});
rcNextBtn.addEventListener('click', () => {
  haptics.tap();
  advanceDailyRound();
});
undoBtn.addEventListener('click', () => {
  haptics.tap();
  undoFreeDart();
});
freeResetBtn.addEventListener('click', () => {
  haptics.tap();
  init501Mode();
});

seriesStepsEl.addEventListener('click', e => {
  const btn = e.target.closest('.prog-seg');
  if (!btn || btn.disabled) return;
  if (state.daily.results.every(Boolean)) openSummaryModal();
});

shareResultBtn.addEventListener('click', async () => {
  haptics.tap();
  const savedDay = store.days[todayKey];
  const results = state.daily.practiceReplay
    ? state.daily.results
    : savedDay && savedDay.results.every(Boolean)
      ? savedDay.results
      : state.daily.results;
  const text = formatShareText(dailySeries, results, getActiveStreak(store, todayKey));
  try {
    await navigator.clipboard.writeText(text);
    shareResultBtn.textContent = 'Copied';
    setTimeout(() => {
      shareResultBtn.textContent = 'Copy Result';
    }, 1600);
  } catch {
    shareResultBtn.textContent = 'Copy Failed';
  }
});

replayDailyBtn.addEventListener('click', startDailyPracticeReplay);
closeSummaryBtn.addEventListener('click', closeSummaryModal);
summaryModal.addEventListener('click', e => {
  if (e.target === summaryModal) closeSummaryModal();
});

freePlayAgainBtn.addEventListener('click', () => {
  freeWinModal.hidden = true;
  init501Mode();
});
freeDismissBtn.addEventListener('click', () => {
  freeWinModal.hidden = true;
});
freeWinModal.addEventListener('click', e => {
  if (e.target === freeWinModal) freeWinModal.hidden = true;
});

const resizeObserver = new ResizeObserver(() => renderer.resize());
resizeObserver.observe(boardFrame);
window.addEventListener('resize', () => renderer.resize());

// ---- Main Animation Loop ----
let lastFrameTime = performance.now();

function tick(now) {
  const dtSec = Math.min(0.05, Math.max(0.001, (now - lastFrameTime) / 1000));
  lastFrameTime = now;

  const inp = state.input;
  const lvl = getCurrentBeerLevel();

  if (
    state.nextHiccupAt > 0 &&
    now >= state.nextHiccupAt &&
    !renderer.isDrinking() &&
    canAcceptThrow()
  ) {
    renderer.triggerHiccup();
    sound.playHiccup();
    haptics.hiccup();
    scheduleNextHiccup(now);
  }

  // Progressive drunken hand inertia: steady 1:1 tracking at Pint 1 -> heavy swimmy drag at Hammered/Plastered!
  const lag = lvl.aimLag || 0;
  if (lag <= 0.01) {
    inp.baseNx = inp.targetBaseNx;
    inp.baseNy = inp.targetBaseNy;
  } else {
    const followSpeed = Math.max(5.5, 24 - lag * 28);
    const alpha = 1 - Math.exp(-dtSec * followSpeed);
    inp.baseNx += (inp.targetBaseNx - inp.baseNx) * alpha;
    inp.baseNy += (inp.targetBaseNy - inp.baseNy) * alpha;
  }

  // Multi-harmonic lurching drunken sway + stronger hiccup jolt!
  const t = now * 0.001 * lvl.swayFreq + inp.swaySeed;
  const fatigueAmp = inp.squinting ? inp.fatigue * 0.095 : 0;
  const swayAmp = lvl.swayAmp + fatigueAmp + renderer.drunkSpike * 0.12;
  const swayX = (Math.sin(t * 1.45) * 0.54 + Math.cos(t * 2.35) * 0.31 + Math.sin(t * 0.62) * 0.24) * swayAmp;
  const swayY = (Math.sin(t * 2.15) * 0.5 + Math.cos(t * 1.18) * 0.34 + Math.cos(t * 0.58) * 0.24) * swayAmp;

  inp.driftedNx = inp.baseNx + swayX;
  inp.driftedNy = inp.baseNy + swayY - renderer.hiccupOffset * 0.19;

  if (inp.squinting) {
    const holdSec = (now - inp.squintStart) / 1000;
    inp.chargeProgress = Math.min(1, holdSec / 0.32);
    inp.fatigue = holdSec > 1.75 ? Math.min(1, (holdSec - 1.75) / 1.8) : 0;
    if (!inp.lockHapticFired && inp.chargeProgress >= 0.85) {
      inp.lockHapticFired = true;
      haptics.focusLock();
    }
  } else {
    inp.chargeProgress = 0;
    inp.fatigue = 0;
    inp.lockHapticFired = false;
  }

  const showAim = inp.squinting && !inp.cancelledOffBoard && canAcceptThrow();
  renderer.setAimState({
    visible: showAim,
    nx: inp.driftedNx,
    ny: inp.driftedNy,
    charging: inp.squinting,
    chargeProgress: inp.chargeProgress,
    fatigue: inp.fatigue,
  });

  renderer.render(now, dtSec);
  requestAnimationFrame(tick);
}

// ---- Boot ----
initDailyFromStore();
requestAnimationFrame(tick);
