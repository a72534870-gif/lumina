/* =====================================================================
   LUMINA — Data Store, Realistic Seed Accounts & Streak Engine
   ===================================================================== */

const STORE_KEY = 'lumina_goals_v2_clean';
const SESSION_KEY = 'lumina_goals_v2_session';
const THEME_KEY = 'lumina_goals_v2_theme';

// One-time cleanup of legacy demo storage keys so users always start clean
try {
  localStorage.removeItem('lumina_goals_v1_store');
  localStorage.removeItem('lumina_goals_v1_session');
  sessionStorage.removeItem('lumina_goals_v1_session');
} catch (e) {}

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DOW_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const CATEGORY_META = {
  Health:      { color: '#22c55e', grad: '#22c55e', glow: 'rgba(34,197,94,0.28)',  icon: '🏃' },
  Career:      { color: '#6366f1', grad: '#6366f1', glow: 'rgba(99,102,241,0.28)', icon: '🚀' },
  Finance:     { color: '#eab308', grad: '#eab308', glow: 'rgba(234,179,8,0.28)',  icon: '💎' },
  Learning:    { color: '#8b5cf6', grad: '#8b5cf6', glow: 'rgba(139,92,246,0.28)', icon: '📚' },
  Mindfulness: { color: '#0ea5e9', grad: '#0ea5e9', glow: 'rgba(14,165,233,0.28)', icon: '🧘' },
  Creative:    { color: '#e11d48', grad: '#e11d48', glow: 'rgba(225,29,72,0.28)',  icon: '🎨' },
};

const USER_PALETTE = [
  '#6366f1', // Indigo (Primary active user)
  '#0ea5e9', // Sky Blue
  '#22c55e', // Emerald
  '#eab308', // Warm Amber
  '#8b5cf6', // Soft Violet
  '#e11d48', // Crisp Rose
  '#14b8a6', // Teal
  '#f97316', // Rust Orange
  '#64748b', // Slate
];

const MILESTONES = [
  { days: 3,   title: '3-Day Spark',   icon: '✨', desc: 'Started moving' },
  { days: 7,   title: '7-Day Flame',   icon: '🔥', desc: 'Full week streak' },
  { days: 14,  title: '14-Day Surge',  icon: '⚡', desc: 'Two weeks strong' },
  { days: 30,  title: '30-Day Titan',  icon: '👑', desc: 'Month mastery' },
  { days: 100, title: '100-Day Legend', icon: '💎', desc: 'Unstoppable habit' },
];

// ---- High-Performance Cached Date Helpers ----
const _dimCache = new Map();
const _dowCache = new Map();
const _isoCache = new Map();
const _dayNumCache = new Map();

function pad2(n) { return n < 10 ? '0' + n : '' + n; }
function toISODate(year, monthIdx, day) {
  const key = (year << 10) | (monthIdx << 5) | day;
  let v = _isoCache.get(key);
  if (v === undefined) {
    v = `${year}-${pad2(monthIdx + 1)}-${pad2(day)}`;
    _isoCache.set(key, v);
  }
  return v;
}
function daysInMonth(year, monthIdx) {
  const key = (year << 4) | monthIdx;
  let v = _dimCache.get(key);
  if (v === undefined) {
    v = new Date(year, monthIdx + 1, 0).getDate();
    _dimCache.set(key, v);
  }
  return v;
}
function dayOfWeek(year, monthIdx, day) {
  const key = (year << 10) | (monthIdx << 5) | day;
  let v = _dowCache.get(key);
  if (v === undefined) {
    v = new Date(year, monthIdx, day).getDay();
    _dowCache.set(key, v);
  }
  return v;
}
function parseISO(iso) {
  return new Date(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
}
function isoToDayNum(iso) {
  let v = _dayNumCache.get(iso);
  if (v === undefined) {
    v = Math.floor(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 86400000);
    _dayNumCache.set(iso, v);
  }
  return v;
}
function addDays(iso, delta) {
  const dt = parseISO(iso);
  dt.setDate(dt.getDate() + delta);
  return toISODate(dt.getFullYear(), dt.getMonth(), dt.getDate());
}
function formatReadableDate(iso) {
  const dt = parseISO(iso);
  return dt.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' });
}

const TODAY_OBJ = new Date();
const TODAY_ISO = toISODate(TODAY_OBJ.getFullYear(), TODAY_OBJ.getMonth(), TODAY_OBJ.getDate());

function createInitialStore() {
  return {
    users: {},
    kudos: [],
    comparedByUser: {},
  };
}

function loadStore() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.users && typeof parsed.users === 'object' && !Array.isArray(parsed.users)) {
        if (!Array.isArray(parsed.kudos)) parsed.kudos = [];
        if (!parsed.comparedByUser || typeof parsed.comparedByUser !== 'object') parsed.comparedByUser = {};
        return parsed;
      }
    }
  } catch (e) { /* fallback to clean empty store */ }
  const fresh = createInitialStore();
  saveStore(fresh);
  return fresh;
}

// ---- Debounced Non-Blocking Storage + Memo Cache ----
let _saveTimer = null;
let _pendingStore = null;
let _dataVersion = 1;
const _summaryCache = new Map();
const _seriesCache = new Map();

function invalidateDataCache() {
  _dataVersion++;
  _summaryCache.clear();
  _seriesCache.clear();
}

function flushStoreSync() {
  if (_pendingStore) {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(_pendingStore)); } catch (e) {}
    _pendingStore = null;
  }
  if (_saveTimer) { clearTimeout(_saveTimer); _saveTimer = null; }
}

function saveStore(store) {
  invalidateDataCache();
  _pendingStore = store;
  if (_saveTimer) clearTimeout(_saveTimer);
  _saveTimer = setTimeout(flushStoreSync, 140);
}

window.addEventListener('beforeunload', flushStoreSync);

function loadSession() {
  return localStorage.getItem(SESSION_KEY) || sessionStorage.getItem(SESSION_KEY) || null;
}

function saveSession(username, remember) {
  localStorage.removeItem(SESSION_KEY);
  sessionStorage.removeItem(SESSION_KEY);
  if (username) {
    (remember ? localStorage : sessionStorage).setItem(SESSION_KEY, username);
  }
}

// ---- Fast Integer-Based Streak & Analytics Engine ----
function computeGoalStreaks(goal, referenceISO = TODAY_ISO) {
  const checks = goal.checks;
  if (!checks) return { active: 0, longest: 0 };
  const nums = [];
  for (const k in checks) {
    if (checks[k]) nums.push(isoToDayNum(k));
  }
  const len = nums.length;
  if (len === 0) return { active: 0, longest: 0 };
  nums.sort((a, b) => a - b);

  let longest = 1;
  let run = 1;
  for (let i = 1; i < len; i++) {
    const diff = nums[i] - nums[i - 1];
    if (diff === 1) {
      if (++run > longest) longest = run;
    } else if (diff > 1) {
      run = 1;
    }
  }

  // Active streak from referenceISO (or yesterday if today isn't checked yet)
  const refNum = isoToDayNum(referenceISO);
  let active = 0;
  let expected = checks[referenceISO] ? refNum : refNum - 1;
  for (let i = len - 1; i >= 0; i--) {
    const n = nums[i];
    if (n > expected) continue;
    if (n === expected) {
      active++;
      expected--;
    } else {
      break;
    }
  }

  return { active, longest };
}

function getGoalStatsForMonth(goal, year, monthIdx) {
  const dim = daysInMonth(year, monthIdx);
  const checks = goal.checks || {};
  let checked = 0;
  let elapsed = 0;
  for (let d = 1; d <= dim; d++) {
    const iso = toISODate(year, monthIdx, d);
    if (checks[iso]) checked++;
    if (iso <= TODAY_ISO) elapsed++;
  }
  const denom = elapsed > 0 ? elapsed : dim;
  const pct = denom > 0 ? Math.round((checked / denom) * 100) : 0;
  return { checked, elapsed, dim, pct: pct > 100 ? 100 : pct };
}

function getGoalStatsForYear(goal, year) {
  const checks = goal.checks || {};
  let checked = 0;
  let elapsed = 0;
  for (let m = 0; m < 12; m++) {
    const dim = daysInMonth(year, m);
    for (let d = 1; d <= dim; d++) {
      const iso = toISODate(year, m, d);
      if (checks[iso]) checked++;
      if (iso <= TODAY_ISO) elapsed++;
    }
  }
  const denom = elapsed > 0 ? elapsed : 1;
  const pct = Math.round((checked / denom) * 100);
  return { checked, elapsed, pct: pct > 100 ? 100 : pct };
}

function getUserSummary(user, year) {
  const cacheKey = `${user.username}|${year}|${_dataVersion}`;
  const cached = _summaryCache.get(cacheKey);
  if (cached) return cached;

  const goals = user.goals || [];
  let totalChecked = 0;
  let totalElapsed = 0;
  let bestActive = 0;
  let bestLongest = 0;
  let longestGoalTitle = '—';
  let topGoal = null;
  let topGoalPct = -1;
  const catTotals = {};

  // Single-pass accumulation per month & category
  const monthCheckedArr = new Int32Array(12);
  const monthElapsedArr = new Int32Array(12);
  const curMonthIdx = TODAY_OBJ.getMonth();

  for (let gi = 0; gi < goals.length; gi++) {
    const g = goals[gi];
    const checks = g.checks || {};
    let gChecked = 0;
    let gElapsed = 0;

    for (let m = 0; m < 12; m++) {
      const dim = daysInMonth(year, m);
      let mc = 0;
      let me = 0;
      for (let d = 1; d <= dim; d++) {
        const iso = toISODate(year, m, d);
        if (checks[iso]) mc++;
        if (iso <= TODAY_ISO) me++;
      }
      gChecked += mc;
      gElapsed += me;
      monthCheckedArr[m] += mc;
      monthElapsedArr[m] += me;
    }

    totalChecked += gChecked;
    totalElapsed += gElapsed;
    const gPct = gElapsed > 0 ? Math.min(100, Math.round((gChecked / gElapsed) * 100)) : 0;

    const st = computeGoalStreaks(g);
    if (st.active > bestActive) bestActive = st.active;
    if (st.longest > bestLongest) {
      bestLongest = st.longest;
      longestGoalTitle = g.title;
    }
    if (gPct > topGoalPct) {
      topGoalPct = gPct;
      topGoal = g;
    }

    let ct = catTotals[g.category];
    if (!ct) { ct = { checked: 0, elapsed: 0, count: 0 }; catTotals[g.category] = ct; }
    ct.checked += gChecked;
    ct.elapsed += gElapsed;
    ct.count += 1;
  }

  const overallPct = totalElapsed > 0 ? Math.min(100, Math.round((totalChecked / totalElapsed) * 100)) : 0;
  let todayChecked = 0;
  for (let gi = 0; gi < goals.length; gi++) {
    if (goals[gi].checks && goals[gi].checks[TODAY_ISO]) todayChecked++;
  }
  const todayTotal = goals.length;
  const todayPct = todayTotal > 0 ? Math.round((todayChecked / todayTotal) * 100) : 0;

  let topCategory = '—';
  let topCatPct = -1;
  for (const cat in catTotals) {
    const v = catTotals[cat];
    const p = v.elapsed > 0 ? Math.round((v.checked / v.elapsed) * 100) : 0;
    if (p > topCatPct) { topCatPct = p; topCategory = cat; }
  }

  let bestMonth = '—';
  let bestMonthPct = -1;
  for (let m = 0; m < 12; m++) {
    if (monthElapsedArr[m] > 0) {
      const p = Math.round((monthCheckedArr[m] / monthElapsedArr[m]) * 100);
      if (p > bestMonthPct) { bestMonthPct = p; bestMonth = MONTHS[m]; }
    }
  }

  const result = {
    overallPct, totalChecked, totalElapsed,
    bestActive, bestLongest, longestGoalTitle,
    topGoal, topGoalPct: Math.max(0, topGoalPct),
    todayChecked, todayTotal, todayPct,
    monthChecked: monthCheckedArr[curMonthIdx],
    monthElapsed: monthElapsedArr[curMonthIdx],
    catTotals, topCategory, topCatPct: Math.max(0, topCatPct),
    bestMonth, bestMonthPct: Math.max(0, bestMonthPct),
  };
  _summaryCache.set(cacheKey, result);
  return result;
}

// Compute time-series data for Weekly / Monthly / All 12 Months
function getUserTimeSeries(user, timeframe, year, activeMonthIdx = TODAY_OBJ.getMonth()) {
  const cacheKey = `${user.username}|${timeframe}|${year}|${activeMonthIdx}|${_dataVersion}`;
  const cached = _seriesCache.get(cacheKey);
  if (cached) return cached;

  const goals = user.goals || [];
  const points = [];

  if (timeframe === 'weekly') {
    // Last 7 days ending today
    for (let i = 6; i >= 0; i--) {
      const iso = addDays(TODAY_ISO, -i);
      const dt = parseISO(iso);
      const checked = goals.filter(g => g.checks && g.checks[iso]).length;
      const total = goals.length;
      const pct = total > 0 ? Math.round((checked / total) * 100) : 0;
      points.push({
        label: i === 0 ? 'Today' : `${DOW_SHORT[dt.getDay()]} ${dt.getDate()}`,
        fullLabel: dt.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }),
        pct,
        checked,
        total,
        isFuture: false,
      });
    }
  } else if (timeframe === 'monthly') {
    const dim = daysInMonth(year, activeMonthIdx);
    for (let d = 1; d <= dim; d++) {
      const iso = toISODate(year, activeMonthIdx, d);
      const isFuture = iso > TODAY_ISO;
      const checked = goals.filter(g => g.checks && g.checks[iso]).length;
      const total = goals.length;
      const pct = total > 0 ? Math.round((checked / total) * 100) : 0;
      points.push({
        label: `${d}`,
        fullLabel: `${DOW_SHORT[dayOfWeek(year, activeMonthIdx, d)]}, ${MONTHS_SHORT[activeMonthIdx]} ${d}`,
        pct: isFuture ? null : pct,
        checked,
        total,
        isFuture,
      });
    }
  } else {
    // All 12 Months (Jan - Dec)
    for (let m = 0; m < 12; m++) {
      const dim = daysInMonth(year, m);
      let checked = 0;
      let elapsed = 0;
      goals.forEach(g => {
        for (let d = 1; d <= dim; d++) {
          const iso = toISODate(year, m, d);
          if (g.checks && g.checks[iso]) checked++;
          if (iso <= TODAY_ISO) elapsed++;
        }
      });
      const isFuture = elapsed === 0;
      const pct = !isFuture ? Math.min(100, Math.round((checked / elapsed) * 100)) : null;
      points.push({
        label: MONTHS_SHORT[m],
        fullLabel: `${MONTHS[m]} ${year}`,
        pct,
        checked,
        total: elapsed,
        isFuture,
      });
    }
  }

  _seriesCache.set(cacheKey, points);
  return points;
}

function getUserStatusBreakdown(user, timeframe, year, activeMonthIdx = TODAY_OBJ.getMonth()) {
  const goals = user.goals || [];
  let completed = 0;
  let missed = 0;
  let pending = 0;

  if (timeframe === 'weekly') {
    for (let i = 6; i >= 0; i--) {
      const iso = addDays(TODAY_ISO, -i);
      goals.forEach(g => {
        if (g.checks && g.checks[iso]) completed++;
        else if (iso === TODAY_ISO) pending++;
        else missed++;
      });
    }
  } else if (timeframe === 'monthly') {
    const dim = daysInMonth(year, activeMonthIdx);
    for (let d = 1; d <= dim; d++) {
      const iso = toISODate(year, activeMonthIdx, d);
      goals.forEach(g => {
        if (g.checks && g.checks[iso]) completed++;
        else if (iso >= TODAY_ISO) pending++;
        else missed++;
      });
    }
  } else {
    for (let m = 0; m < 12; m++) {
      const dim = daysInMonth(year, m);
      for (let d = 1; d <= dim; d++) {
        const iso = toISODate(year, m, d);
        goals.forEach(g => {
          if (g.checks && g.checks[iso]) completed++;
          else if (iso >= TODAY_ISO) pending++;
          else missed++;
        });
      }
    }
  }
  return { completed, missed, pending };
}
