// Persistent daily progress, streaks, personal bests, and preferences

const STORAGE_KEY = 'fweb_daily_darts_v1';

function defaultStore() {
  return {
    soundEnabled: true,
    doubleOut: true,
    theme: 'christmas',
    streak: 0,
    bestStreak: 0,
    bestDailyScore: 0,
    lastCompletedDate: null,
    days: {},
  };
}

export function loadStore() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultStore();
    const parsed = JSON.parse(raw);
    return { ...defaultStore(), ...parsed, days: parsed.days || {} };
  } catch {
    return defaultStore();
  }
}

export function saveStore(store) {
  try {
    // Keep only the last 45 days in storage so it never bloats
    const keys = Object.keys(store.days).sort();
    if (keys.length > 45) {
      for (const k of keys.slice(0, keys.length - 45)) {
        delete store.days[k];
      }
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore quota/private-mode storage errors gracefully
  }
}

function getPreviousDateKey(dateKey) {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() - 1);
  const py = dt.getFullYear();
  const pm = String(dt.getMonth() + 1).padStart(2, '0');
  const pd = String(dt.getDate()).padStart(2, '0');
  return `${py}-${pm}-${pd}`;
}

/**
 * Compute live display streak (resets to 0 if user missed yesterday AND hasn't finished today).
 */
export function getActiveStreak(store, todayKey) {
  if (!store.lastCompletedDate) return 0;
  if (store.lastCompletedDate === todayKey) return store.streak;
  if (store.lastCompletedDate === getPreviousDateKey(todayKey)) return store.streak;
  return 0;
}

/**
 * Save a single completed game result for today (official run only, not practice replay).
 */
export function recordDailyGameResult(store, dateKey, gameIndex, resultObj) {
  if (!store.days[dateKey]) {
    store.days[dateKey] = {
      results: [null, null, null, null, null],
      completed: false,
      totalScore: 0,
    };
  }
  const day = store.days[dateKey];
  if (!day.completed) {
    day.results[gameIndex] = resultObj;
    const allDone = day.results.every(Boolean);
    day.totalScore = day.results.reduce((sum, r) => sum + (r ? r.points : 0), 0);

    if (allDone) {
      day.completed = true;
      const yesterday = getPreviousDateKey(dateKey);
      if (store.lastCompletedDate === yesterday) {
        store.streak = (store.streak || 0) + 1;
      } else if (store.lastCompletedDate !== dateKey) {
        store.streak = 1;
      }
      store.lastCompletedDate = dateKey;
      store.bestStreak = Math.max(store.bestStreak || 0, store.streak);
      store.bestDailyScore = Math.max(store.bestDailyScore || 0, day.totalScore);
    }
  }
  saveStore(store);
  return day;
}

/**
 * Reset today's saved daily playthrough so the player can restart cleanly from Round I.
 */
export function resetTodayDaily(store, dateKey) {
  if (store.days && store.days[dateKey]) {
    delete store.days[dateKey];
  }
  if (store.lastCompletedDate === dateKey) {
    store.lastCompletedDate = null;
    store.streak = Math.max(0, (store.streak || 1) - 1);
  }
  saveStore(store);
}
