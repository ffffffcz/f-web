import { DartboardRenderer, evaluateHit, hitMatchesTarget, RADII } from '/darts/board.js';
import { getCheckoutRoute, parseBedToken } from '/darts/checkout.js';
import {
  buildDailySeries,
  formatShareText,
  getLocalDateKey,
  scoreBullDart,
  scoreBullseyeRound,
  scoreCheckout,
  scoreCricket,
  scoreHighThree,
  scoreSniper,
} from '/darts/daily.js';
import { sound } from '/darts/audio.js';
import { getActiveStreak, loadStore, recordDailyGameResult, saveStore } from '/darts/storage.js';
import { getBeerLevel, getThemeForDate } from '/darts/themes.js';

// ---- DOM References ----
const boardFrame = document.getElementById('board-frame');
const canvas = document.getElementById('dartboard-canvas');
const editionTag = document.getElementById('edition-tag');
const modeSwitchBtn = document.getElementById('mode-switch-btn');
const summaryOpenBtn = document.getElementById('summary-open-btn');
const soundToggleBtn = document.getElementById('sound-toggle');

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

// ---- Core Instances & State ----
const store = loadStore();
const activeTheme = getThemeForDate();
const renderer = new DartboardRenderer(canvas, activeTheme);
const todayKey = getLocalDateKey();
const dailySeries = buildDailySeries(todayKey);

sound.setEnabled(store.soundEnabled);
soundToggleBtn.setAttribute('aria-pressed', String(store.soundEnabled));
editionTag.textContent = `#${dailySeries.edition}`;

const state = {
  playMode: 'daily', // 'daily' | '501'
  themeId: activeTheme,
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
    pointerInside: false,
    pointerId: null,
    isTouch: false,
    baseNx: 0,
    baseNy: 0,
    driftedNx: 0,
    driftedNy: 0,
    charging: false,
    chargeStart: 0,
    ringRatio: 1,
    sweetSpot: false,
    fatigue: 0,
    swaySeed: Math.random() * 100,
    cancelledOffBoard: false,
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

// ---- Helpers ----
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

function renderCricketMarkSVG(marks) {
  const m = Math.min(3, Math.max(0, marks));
  if (m === 0) {
    return `<svg class="cricket-mark-svg" width="14" height="14" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="2.2" fill="currentColor" opacity="0.24"/></svg>`;
  }
  if (m === 1) {
    return `<svg class="cricket-mark-svg" width="14" height="14" viewBox="0 0 20 20" aria-hidden="true"><line x1="5" y1="15" x2="15" y2="5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>`;
  }
  if (m === 2) {
    return `<svg class="cricket-mark-svg" width="14" height="14" viewBox="0 0 20 20" aria-hidden="true"><line x1="5" y1="15" x2="15" y2="5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><line x1="5" y1="5" x2="15" y2="15" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>`;
  }
  return `<svg class="cricket-mark-svg" width="14" height="14" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="7.5" fill="none" stroke="currentColor" stroke-width="1.9"/><line x1="6" y1="14" x2="14" y2="6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><line x1="6" y1="6" x2="14" y2="14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`;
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
    state.nextHiccupAt = now + (lvl.hiccupInterval * 0.75 + Math.random() * lvl.hiccupInterval * 0.6) * 1000;
  } else {
    state.nextHiccupAt = 0;
  }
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

function initDailyRound(index, alreadyCompleted = false, playDrinkIntermission = false) {
  clearPendingTimers();
  renderer.clearDarts(false);

  const game = dailySeries.games[index];
  state.daily.currentIndex = index;
  state.daily.roundComplete = alreadyCompleted;

  const rd = {
    gameId: game.id,
    darts: [],
    visitOffset: 0,
    awaitingVisitClear: false,
    totalScore: 0,
    sniperIdx: 0,
    cricketMarks: {},
    checkoutRemaining: game.targetScore || 0,
    checkoutVisitStart: game.targetScore || 0,
    checkoutDone: false,
  };

  if (game.id === 'cricket') {
    for (const n of game.numbers) rd.cricketMarks[n] = 0;
  }

  state.daily.roundData = rd;
  state.isBoardLocked = alreadyCompleted;

  const newBeerCount = index + 1;
  const lvl = getBeerLevel(newBeerCount);

  if (playDrinkIntermission && !alreadyCompleted && newBeerCount > 1) {
    // Keep prior beer level during lift, then transition to new buzz as monkey finishes gulp!
    renderer.setBeerCount(Math.max(1, newBeerCount - 1));
    renderer.setHasDartInHand(false);
    sound.playDrink();
    showCallout(lvl.toast, 'Another round at the bar', 'brass');
    renderer.triggerDrinkAnimation(newBeerCount, () => {
      renderer.setHasDartInHand(true);
      scheduleNextHiccup(performance.now());
      updateBoardHighlights();
      renderAllUI();
    });
  } else {
    renderer.setBeerCount(newBeerCount);
    renderer.setHasDartInHand(!alreadyCompleted);
    scheduleNextHiccup(performance.now());
  }

  updateBoardHighlights();
  renderAllUI();
}

function updateBoardHighlights() {
  if (state.playMode === 'daily') {
    const game = dailySeries.games[state.daily.currentIndex];
    const rd = state.daily.roundData;

    if (state.daily.roundComplete) {
      renderer.setHighlights([], { showBullRings: game.id === 'bullseye' });
      return;
    }

    if (game.id === 'sniper') {
      const target = game.targets[rd.sniperIdx];
      renderer.setHighlights(target ? [target] : [], { showBullRings: false });
      return;
    }

    if (game.id === 'cricket') {
      const openTargets = game.numbers
        .filter(n => (rd.cricketMarks[n] || 0) < 3)
        .map(n => (n === 25 ? { type: 'bull', innerOnly: false, number: 25 } : { type: 'number', number: n }));
      renderer.setHighlights(openTargets, { showBullRings: false });
      return;
    }

    if (game.id === 'checkout') {
      const dartsLeftInVisit = 3 - (rd.darts.length % 3);
      const route =
        getCheckoutRoute(rd.checkoutRemaining, dartsLeftInVisit, true) ||
        getCheckoutRoute(rd.checkoutRemaining, 3, true);
      const nextTarget = route && route.length ? parseBedToken(route[0]) : null;
      renderer.setHighlights(nextTarget ? [nextTarget] : [], { showBullRings: false });
      return;
    }

    if (game.id === 'bullseye') {
      renderer.setHighlights([{ type: 'bull', innerOnly: false, number: 25 }], { showBullRings: true });
      return;
    }

    renderer.setHighlights([], { showBullRings: false });
    return;
  }

  if (!state.free.won) {
    const dartsLeftInVisit = 3 - state.free.visitDarts.length;
    const route = getCheckoutRoute(state.free.score, dartsLeftInVisit || 3, state.free.doubleOut);
    const nextTarget = route && route.length ? parseBedToken(route[0]) : null;
    renderer.setHighlights(nextTarget ? [nextTarget] : [], { showBullRings: false });
  } else {
    renderer.setHighlights([], { showBullRings: false });
  }
}

function handleDailyDartLanded(hit) {
  const game = dailySeries.games[state.daily.currentIndex];
  const rd = state.daily.roundData;
  let isObjectiveHit = false;
  let finishedRound = false;

  if (game.id === 'high3') {
    rd.totalScore += hit.score;
    rd.darts.push({
      hit,
      label: hit.shortLabel,
      sub: `${hit.score}`,
      cls: hit.mult === 3 || hit.score === 50 ? 'special' : '',
    });
    if (hit.score === 60) showCallout('T20 · 60', '', 'brass');
    else if (hit.score === 50) showCallout('BULL · 50', '', 'brass');
    else showCallout(hit.isMiss ? 'MISS' : `${hit.shortLabel} · ${hit.score}`);

    if (rd.darts.length >= game.maxDarts) {
      if (rd.totalScore === 180) showCallout('180!', 'Maximum', 'brass');
      finishedRound = true;
    }
  } else if (game.id === 'sniper') {
    const target = game.targets[rd.sniperIdx];
    const matched = hitMatchesTarget(hit, target);
    isObjectiveHit = matched;
    if (matched) {
      rd.sniperIdx += 1;
      showCallout(`HIT ${target.label}`, rd.sniperIdx < 3 ? `→ ${game.targets[rd.sniperIdx].label}` : 'Cleared', 'green');
    } else {
      showCallout(hit.isMiss ? 'MISS' : hit.shortLabel, `Aim ${target.label}`);
    }
    rd.darts.push({
      hit,
      label: hit.shortLabel,
      sub: matched ? 'HIT' : '',
      cls: matched ? 'hit-good' : '',
    });
    if (rd.sniperIdx >= 3 || rd.darts.length >= game.maxDarts) {
      finishedRound = true;
    }
  } else if (game.id === 'cricket') {
    const num = hit.number;
    let added = 0;
    if (game.numbers.includes(num)) {
      const current = rd.cricketMarks[num] || 0;
      added = Math.min(Math.max(0, 3 - current), hit.mult);
      rd.cricketMarks[num] = current + added;
    }
    if (added > 0) {
      isObjectiveHit = true;
      const closedNow = rd.cricketMarks[num] >= 3;
      showCallout(
        `${hit.shortLabel} +${added}`,
        closedNow ? `${num === 25 ? 'Bull' : num} closed` : '',
        'green'
      );
    } else {
      showCallout(hit.isMiss ? 'MISS' : hit.shortLabel);
    }
    rd.darts.push({
      hit,
      label: hit.shortLabel,
      sub: added > 0 ? `+${added}` : '',
      cls: added > 0 ? 'hit-good' : '',
    });
    const totalMarks = game.numbers.reduce((s, n) => s + (rd.cricketMarks[n] || 0), 0);
    if (totalMarks >= 9 || rd.darts.length >= game.maxDarts) {
      finishedRound = true;
    }
  } else if (game.id === 'checkout') {
    const nextRem = rd.checkoutRemaining - hit.score;
    const isBust = nextRem < 0 || nextRem === 1 || (nextRem === 0 && !hit.isDouble);

    if (isBust) {
      sound.playBust();
      rd.checkoutRemaining = rd.checkoutVisitStart;
      rd.darts.push({ hit, label: hit.shortLabel, sub: 'BUST', cls: 'bust' });
      showCallout('BUST', `Back to ${rd.checkoutRemaining}`, 'crimson');

      if (rd.darts.length <= 3) {
        while (rd.darts.length < 3) {
          rd.darts.push({ hit: null, label: '—', sub: '', cls: 'bust', skipped: true });
        }
      } else {
        finishedRound = true;
      }
    } else if (nextRem === 0 && hit.isDouble) {
      isObjectiveHit = true;
      rd.checkoutRemaining = 0;
      rd.checkoutDone = true;
      rd.darts.push({ hit, label: hit.shortLabel, sub: 'OUT', cls: 'hit-good' });
      showCallout('CHECKOUT!', `${game.targetScore} out`, 'green');
      finishedRound = true;
    } else {
      rd.checkoutRemaining = nextRem;
      rd.darts.push({
        hit,
        label: hit.shortLabel,
        sub: `${hit.score}`,
        cls: hit.mult === 3 ? 'special' : '',
      });
      showCallout(hit.isMiss ? 'MISS' : `${hit.shortLabel} · ${hit.score}`, `${nextRem} left`);
      if (rd.darts.length >= game.maxDarts) {
        finishedRound = true;
      }
    }

    if (!finishedRound && rd.darts.length === 3) {
      rd.checkoutVisitStart = rd.checkoutRemaining;
    }
  } else if (game.id === 'bullseye') {
    const dartPts = scoreBullDart(hit);
    isObjectiveHit = hit.isBull;
    const mmTxt = `${hit.mm.toFixed(1)}mm`;
    const cls = hit.number === 25 && hit.mult === 2 ? 'special' : hit.isBull ? 'hit-good' : '';
    rd.darts.push({ hit, label: hit.isBull ? hit.shortLabel : mmTxt, sub: `+${dartPts}`, cls });
    rd.totalScore = Math.min(100, rd.darts.reduce((s, d) => s + scoreBullDart(d.hit), 0));

    if (hit.number === 25 && hit.mult === 2) {
      showCallout('INNER BULL', mmTxt, 'brass');
    } else if (hit.number === 25) {
      showCallout('OUTER BULL', mmTxt, 'green');
    } else {
      showCallout(mmTxt, `+${dartPts}`);
    }

    if (rd.darts.length >= game.maxDarts) {
      finishedRound = true;
    }
  }

  sound.playImpact(hit, isObjectiveHit);

  if (finishedRound) {
    finishDailyRound();
  } else {
    renderer.setHasDartInHand(true);
    if (game.maxDarts === 6 && rd.darts.length === 3) {
      rd.awaitingVisitClear = true;
      state.visitClearTimer = setTimeout(() => {
        if (state.playMode === 'daily' && state.daily.roundData === rd && rd.awaitingVisitClear) {
          renderer.clearDarts(true);
          rd.visitOffset = 3;
          rd.awaitingVisitClear = false;
          renderAllUI();
        }
      }, 900);
    }
    updateBoardHighlights();
    renderAllUI();
  }
}

function finishDailyRound() {
  const game = dailySeries.games[state.daily.currentIndex];
  const rd = state.daily.roundData;
  const actualDartsUsed = rd.darts.filter(d => !d.skipped).length;

  let result;
  if (game.id === 'high3') {
    result = scoreHighThree(rd.totalScore);
  } else if (game.id === 'sniper') {
    result = scoreSniper(rd.sniperIdx, actualDartsUsed, game.maxDarts);
  } else if (game.id === 'cricket') {
    const totalMarks = game.numbers.reduce((s, n) => s + (rd.cricketMarks[n] || 0), 0);
    result = scoreCricket(totalMarks, actualDartsUsed, game.maxDarts);
  } else if (game.id === 'checkout') {
    result = scoreCheckout(rd.checkoutDone, game.targetScore, rd.checkoutRemaining, actualDartsUsed);
  } else {
    result = scoreBullseyeRound(rd.darts.map(d => d.hit));
  }

  state.daily.roundComplete = true;
  state.isBoardLocked = true;
  renderer.setHasDartInHand(false);
  state.daily.results[game.index] = result;

  if (!state.daily.practiceReplay) {
    recordDailyGameResult(store, todayKey, game.index, result);
  }

  const allComplete = state.daily.results.every(Boolean);
  if (allComplete) sound.playSeriesComplete();
  else sound.playRoundComplete(result.tier === 'gold');

  updateBoardHighlights();
  renderAllUI();

  if (allComplete) {
    setTimeout(() => {
      if (state.playMode === 'daily') openSummaryModal();
    }, 650);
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
  renderer.setHasDartInHand(true);
  scheduleNextHiccup(performance.now());
  updateBoardHighlights();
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
    f.score = f.visitStartScore;
    f.visitDarts.push({ hit, label: hit.shortLabel, sub: 'BUST', cls: 'bust' });
    showCallout('BUST', `Stays ${f.score}`, 'crimson');
    scheduleFreeVisitClear();
  } else if (nextScore === 0) {
    sound.playImpact(hit, true);
    sound.playSeriesComplete();
    f.score = 0;
    f.totalPoints += hit.score;
    f.visitDarts.push({ hit, label: hit.shortLabel, sub: 'OUT', cls: 'hit-good' });
    const visitSum = f.visitDarts.reduce((s, d) => s + d.hit.score, 0);
    f.bestVisit = Math.max(f.bestVisit, visitSum);
    f.won = true;
    state.isBoardLocked = true;
    renderer.setHasDartInHand(false);
    showCallout('GAME SHOT!', hit.shortLabel, 'green');
    setTimeout(() => {
      if (state.playMode === '501' && state.free.won) openFreeWinModal(hit.shortLabel);
    }, 550);
  } else {
    sound.playImpact(hit, hit.score >= 50);
    f.score = nextScore;
    f.totalPoints += hit.score;
    f.visitDarts.push({
      hit,
      label: hit.shortLabel,
      sub: `${hit.score}`,
      cls: hit.mult === 3 || hit.score === 50 ? 'special' : '',
    });
    showCallout(hit.isMiss ? 'MISS' : `${hit.shortLabel} · ${hit.score}`, `${nextScore} left`);

    if (f.visitDarts.length === 3) {
      const visitSum = f.visitDarts.reduce((s, d) => s + d.hit.score, 0);
      f.bestVisit = Math.max(f.bestVisit, visitSum);
      if (visitSum === 180) showCallout('180!', '', 'brass');
      f.visitStartScore = f.score;
      scheduleFreeVisitClear();
    }
  }

  updateBoardHighlights();
  renderAllUI();
}

function scheduleFreeVisitClear() {
  state.free.awaitingPull = true;
  clearPendingTimers();
  state.visitClearTimer = setTimeout(pullFreeDarts, 900);
}

function pullFreeDarts() {
  clearPendingTimers();
  if (state.playMode !== '501' || !state.free.awaitingPull) return;
  renderer.clearDarts(true);
  state.free.visitDarts = [];
  state.free.visitStartScore = state.free.score;
  state.free.awaitingPull = false;
  updateBoardHighlights();
  renderAllUI();
}

function undoFreeDart() {
  if (state.playMode !== '501' || state.free.undoStack.length === 0) return;
  clearPendingTimers();
  const prev = state.free.undoStack.pop();
  Object.assign(state.free, prev);
  state.isBoardLocked = prev.won;
  renderer.setHasDartInHand(!prev.won);
  renderer.clearDarts(false);
  for (const d of state.free.visitDarts) {
    if (d.hit) {
      renderer.embeddedDarts.push({
        nx: d.hit.nx,
        ny: d.hit.ny,
        tiltX: 0,
        tiltY: -0.055,
        landTime: 0,
      });
    }
  }
  updateBoardHighlights();
  renderAllUI();
}

// ---- Aiming, Drunk Sway & Touch-First Throw Physics ----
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

function computeThrowLanding() {
  const inp = state.input;
  const lvl = getCurrentBeerLevel();
  const elapsedMs = performance.now() - inp.chargeStart;
  const ringError = Math.abs(inp.ringRatio - 1.0);
  const quickTap = elapsedMs < 85;

  // Slightly looser natural grouping as pints climb, still rewards clean sweet-spot timing
  const beerSpreadBonus = (lvl.beers - 1) * 0.0045;
  let sigma;
  let dropY = 0;

  if (quickTap) {
    sigma = 0.09 + beerSpreadBonus;
    dropY = 0.045;
  } else if (inp.sweetSpot) {
    sigma = 0.0115 + beerSpreadBonus + inp.fatigue * 0.015;
  } else {
    sigma = 0.02 + beerSpreadBonus + Math.min(1.6, ringError) * 0.046 + inp.fatigue * 0.025;
    if (inp.ringRatio > 1.35) {
      dropY = (inp.ringRatio - 1.35) * 0.022;
    }
  }

  const landNx = inp.driftedNx + gaussianRandom() * sigma;
  const landNy = inp.driftedNy + dropY + gaussianRandom() * sigma;
  return {
    nx: Math.max(-RADII.SURROUND * 0.96, Math.min(RADII.SURROUND * 0.96, landNx)),
    ny: Math.max(-RADII.SURROUND * 0.96, Math.min(RADII.SURROUND * 0.96, landNy)),
    sweet: inp.sweetSpot && !quickTap,
  };
}

function releaseThrow() {
  if (!state.input.charging) return;
  const cancelled = state.input.cancelledOffBoard;
  state.input.charging = false;
  state.input.cancelledOffBoard = false;

  if (cancelled || !canAcceptThrow()) return;

  if (state.playMode === 'daily' && state.daily.roundData.awaitingVisitClear) {
    clearPendingTimers();
    renderer.clearDarts(true);
    state.daily.roundData.visitOffset = 3;
    state.daily.roundData.awaitingVisitClear = false;
  } else if (state.playMode === '501' && state.free.awaitingPull) {
    pullFreeDarts();
  }

  if (!state.hasThrownOnce) {
    state.hasThrownOnce = true;
  }

  const { nx, ny, sweet } = computeThrowLanding();
  sound.playThrow(sweet);

  renderer.launchDart(nx, ny, () => {
    const hit = evaluateHit(nx, ny);
    renderer.triggerHitFlash(hit);
    if (state.playMode === 'daily') handleDailyDartLanded(hit);
    else handleFreeDartLanded(hit);
  });
}

// ---- Pointer & Mobile Touch Events ----
function updatePointerCoords(e) {
  const isTouch = e.pointerType === 'touch';
  state.input.isTouch = isTouch;
  const yOffset = isTouch ? -52 : 0;
  const pos = renderer.screenToBoard(e.clientX, e.clientY, yOffset);

  if (isTouch && state.input.charging) {
    const rect = canvas.getBoundingClientRect();
    state.input.cancelledOffBoard = e.clientY > rect.bottom + 36;
  } else {
    state.input.cancelledOffBoard = false;
  }

  state.input.baseNx = Math.max(-RADII.SURROUND, Math.min(RADII.SURROUND, pos.nx));
  state.input.baseNy = Math.max(-RADII.SURROUND, Math.min(RADII.SURROUND, pos.ny));
}

canvas.addEventListener('pointerenter', e => {
  if (e.pointerType !== 'touch') {
    state.input.pointerInside = true;
    updatePointerCoords(e);
  }
});

canvas.addEventListener('pointerleave', () => {
  if (!state.input.charging) {
    state.input.pointerInside = false;
  }
});

canvas.addEventListener('pointerdown', e => {
  if (e.button === 2) {
    state.input.charging = false;
    return;
  }
  // Allow tapping during beer gulp animation to finish sip cleanly
  if (renderer.isDrinking()) {
    renderer.skipDrinkAnimation();
    return;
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
  state.input.pointerId = e.pointerId;
  state.input.pointerInside = true;
  state.input.cancelledOffBoard = false;
  updatePointerCoords(e);

  state.input.charging = true;
  state.input.chargeStart = performance.now();
  state.input.ringRatio = 2.85;
  state.input.sweetSpot = false;
  state.input.fatigue = 0;
});

canvas.addEventListener('pointermove', e => {
  if (e.pointerType === 'touch' && !state.input.charging) return;
  state.input.pointerInside = true;
  updatePointerCoords(e);
});

canvas.addEventListener('pointerup', e => {
  if (state.input.charging && (state.input.pointerId === null || state.input.pointerId === e.pointerId)) {
    updatePointerCoords(e);
    releaseThrow();
    if (e.pointerType === 'touch') {
      state.input.pointerInside = false;
    }
  }
  state.input.pointerId = null;
});

canvas.addEventListener('pointercancel', () => {
  state.input.charging = false;
  state.input.pointerInside = false;
  state.input.cancelledOffBoard = false;
  state.input.pointerId = null;
});

canvas.addEventListener('contextmenu', e => e.preventDefault());

window.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    if (state.input.charging) state.input.charging = false;
    else if (!summaryModal.hidden) closeSummaryModal();
    else if (!freeWinModal.hidden) freeWinModal.hidden = true;
  } else if (
    (e.key === 'Enter' || e.key === ' ') &&
    state.playMode === 'daily' &&
    state.daily.roundComplete &&
    summaryModal.hidden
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
  beerTagEl.textContent = `Pint ${lvl.beers} · ${lvl.name}`;
  beerTagEl.classList.toggle('interactive', !isDaily);
  beerTagEl.title = isDaily ? `Beer ${lvl.beers} of 5` : 'Tap to order another pint';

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
  } else if (game.id === 'high3') {
    metricMainValueEl.textContent = String(rd.totalScore);
    objectiveLineEl.innerHTML = `<span class="obj-text">3 darts · score as high as you can</span><span class="obj-right">120+ gold</span>`;
  } else if (game.id === 'sniper') {
    metricMainValueEl.textContent = `${rd.sniperIdx}/3`;
    objectiveLineEl.innerHTML = `
      <div class="obj-chips">
        ${game.targets
          .map((t, idx) => {
            const cls = idx < rd.sniperIdx ? 'hit' : idx === rd.sniperIdx && !state.daily.roundComplete ? 'current' : '';
            return `${idx > 0 ? '<span class="obj-arrow">&rarr;</span>' : ''}<span class="obj-chip ${cls}">${t.label}</span>`;
          })
          .join('')}
      </div>
      <span class="obj-right">hit in order</span>`;
  } else if (game.id === 'cricket') {
    const marks = game.numbers.reduce((s, n) => s + (rd.cricketMarks[n] || 0), 0);
    metricMainValueEl.textContent = `${marks}/9`;
    objectiveLineEl.innerHTML = `
      <div class="cricket-inline">
        ${game.numbers
          .map(n => {
            const m = rd.cricketMarks[n] || 0;
            const closed = m >= 3;
            return `<span class="cricket-item${closed ? ' closed' : ''}">${n === 25 ? 'Bull' : n}${renderCricketMarkSVG(m)}</span>`;
          })
          .join('')}
      </div>
      <span class="obj-right">close all 3</span>`;
  } else if (game.id === 'checkout') {
    metricMainValueEl.textContent = String(rd.checkoutRemaining);
    const dartsInVisit = 3 - (rd.darts.length % 3);
    const route =
      getCheckoutRoute(rd.checkoutRemaining, dartsInVisit, true) ||
      getCheckoutRoute(rd.checkoutRemaining, 3, true);
    if (rd.checkoutDone) {
      objectiveLineEl.innerHTML = `<span class="obj-text">Clean checkout on ${rd.darts[rd.darts.length - 1]?.label || 'double'}</span>`;
    } else if (route) {
      objectiveLineEl.innerHTML = `
        <div class="obj-chips">
          ${route.map((s, idx) => `${idx > 0 ? '<span class="obj-arrow">&rarr;</span>' : ''}<span class="obj-chip${idx === 0 ? ' current' : ''}">${s}</span>`).join('')}
        </div>
        <span class="obj-right">double out</span>`;
    } else {
      objectiveLineEl.innerHTML = `<span class="obj-text">Finish on a double</span><span class="obj-right">double out</span>`;
    }
  } else if (game.id === 'bullseye') {
    const closest = rd.darts.length ? Math.min(...rd.darts.map(d => d.hit.mm)) : null;
    metricMainValueEl.textContent = String(rd.totalScore);
    objectiveLineEl.innerHTML = `<span class="obj-text">3 darts at center cork</span><span class="obj-right">${closest !== null ? `best ${closest.toFixed(1)}mm` : '0.0mm ideal'}</span>`;
  }

  if (state.daily.roundComplete && currentRes) {
    dockPlay.hidden = true;
    roundCompleteCard.hidden = false;
    rcHeadline.textContent = `+${currentRes.points} pts`;
    rcPips.innerHTML = renderPipsHTML(currentRes.pips);
    rcDetail.textContent = currentRes.detail;
    const nextIdx = state.daily.results.findIndex(r => !r);
    rcNextBtn.textContent = allComplete
      ? 'Summary →'
      : `Pint ${nextIdx + 1} · ${dailySeries.games[nextIdx].roman} →`;
  } else {
    dockPlay.hidden = false;
    roundCompleteCard.hidden = true;
    undoBtn.hidden = true;
    freeResetBtn.hidden = true;

    const showingVisit2 = game.maxDarts === 6 && (rd.visitOffset === 3 || rd.darts.length > 3);
    const startIdx = showingVisit2 ? 3 : 0;
    const slice = rd.darts.slice(startIdx, startIdx + 3);

    visitSlotsEl.innerHTML = [0, 1, 2]
      .map(i => {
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
      ? 'Having another pint…'
      : !state.hasThrownOnce
        ? 'Hold & release on brass ring'
        : game.maxDarts === 6
          ? showingVisit2
            ? 'Visit 2 of 2'
            : 'Visit 1 of 2'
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
      updateBoardHighlights();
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
      ? 'Five pints deep and still dead-eyed.'
      : total >= 340
        ? 'Sharp throwing across five pints.'
        : total >= 240
          ? 'Solid night at the pub.'
          : 'Too many pints — try again tomorrow.';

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
  if (state.playMode === 'daily') {
    init501Mode();
  } else {
    state.playMode = 'daily';
    initDailyFromStore();
  }
});

beerTagEl.addEventListener('click', () => {
  // In Free Play 501, tapping the Pint tag lets you order another beer (1 -> 5 -> 1)!
  if (state.playMode !== '501') return;
  if (renderer.isDrinking()) renderer.skipDrinkAnimation();
  const nextBeer = (state.free.beerCount % 5) + 1;
  state.free.beerCount = nextBeer;
  if (nextBeer > 1) {
    sound.playDrink();
    const lvl = getBeerLevel(nextBeer);
    showCallout(lvl.toast, 'Cheers!', 'brass');
    renderer.triggerDrinkAnimation(nextBeer, () => {
      scheduleNextHiccup(performance.now());
      renderAllUI();
    });
  } else {
    renderer.setBeerCount(1);
    scheduleNextHiccup(performance.now());
    showCallout('Pint #1 · Steady', 'Fresh start');
  }
  renderAllUI();
});

soundToggleBtn.addEventListener('click', () => {
  store.soundEnabled = !store.soundEnabled;
  sound.setEnabled(store.soundEnabled);
  soundToggleBtn.setAttribute('aria-pressed', String(store.soundEnabled));
  saveStore(store);
});

summaryOpenBtn.addEventListener('click', openSummaryModal);
rcNextBtn.addEventListener('click', advanceDailyRound);
undoBtn.addEventListener('click', undoFreeDart);
freeResetBtn.addEventListener('click', init501Mode);

seriesStepsEl.addEventListener('click', e => {
  const btn = e.target.closest('.prog-seg');
  if (!btn || btn.disabled) return;
  if (state.daily.results.every(Boolean)) openSummaryModal();
});

shareResultBtn.addEventListener('click', async () => {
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
function tick(now) {
  const inp = state.input;
  const lvl = getCurrentBeerLevel();

  // Occasional drunken hiccup jolt at Beer 3–5
  if (
    state.nextHiccupAt > 0 &&
    now >= state.nextHiccupAt &&
    !renderer.isDrinking() &&
    canAcceptThrow()
  ) {
    renderer.triggerHiccup();
    sound.playHiccup();
    scheduleNextHiccup(now);
  }

  // Organic figure-8 drunk hand sway scaling with beers consumed!
  const t = now * 0.001 * lvl.swayFreq + inp.swaySeed;
  const fatigueAmp = inp.charging ? inp.fatigue * 0.025 : 0;
  const swayAmp = (inp.charging ? lvl.swayAmp * 0.85 : lvl.swayAmp) + fatigueAmp;
  const swayX = (Math.sin(t * 1.45) * 0.62 + Math.cos(t * 2.35) * 0.38) * swayAmp;
  const swayY = (Math.sin(t * 2.1) * 0.55 + Math.cos(t * 1.2) * 0.45) * swayAmp;

  inp.driftedNx = inp.baseNx + swayX;
  inp.driftedNy = inp.baseNy + swayY - renderer.hiccupOffset * 0.065;

  // Focus timing ring speed & sweet-spot window tighten progressively with beers!
  if (inp.charging) {
    const holdSec = (now - inp.chargeStart) / 1000;
    const cycle = (Math.cos(holdSec * lvl.ringSpeed) + 1) * 0.5;
    inp.ringRatio = 0.55 + cycle * 2.3;
    inp.sweetSpot = Math.abs(inp.ringRatio - 1.0) <= lvl.sweetWindow;
    inp.fatigue = holdSec > 2.0 ? Math.min(1, (holdSec - 2.0) / 2.2) : 0;
  } else {
    inp.ringRatio = 1;
    inp.sweetSpot = false;
    inp.fatigue = 0;
  }

  const showAim = inp.pointerInside && !inp.cancelledOffBoard && canAcceptThrow();
  renderer.setAimState({
    visible: showAim,
    nx: inp.driftedNx,
    ny: inp.driftedNy,
    charging: inp.charging,
    ringRatio: inp.ringRatio,
    sweetSpot: inp.sweetSpot,
    fatigue: inp.fatigue,
  });

  renderer.render(now);
  requestAnimationFrame(tick);
}

// ---- Boot ----
initDailyFromStore();
requestAnimationFrame(tick);
