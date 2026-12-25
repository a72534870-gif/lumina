/* =====================================================================
   LUMINA — Main Application Controller
   Auth, Dashboard, All-Dates Grid, Analytics, Compare, Wrapped & Export
   ===================================================================== */

const state = {
  store: loadStore(),
  username: loadSession(),
  route: 'dashboard',
  year: TODAY_OBJ.getFullYear(),
  monthIdx: TODAY_OBJ.getMonth(),
  analyticsTF: 'yearly',
  compareTF: 'yearly',
  spotlightUser: null,
  expandedGoalId: null,
  filters: { search: '', category: 'All', priority: 'All', sort: 'priority' },
};

const ROUTE_META = {
  dashboard: { title: 'Dashboard', subtitle: 'Your New Year momentum at a glance' },
  goals:     { title: 'My Goals & Daily Grid', subtitle: 'All-dates & days checkbox tracker across Jan–Dec' },
  analytics: { title: 'Analytics Hub', subtitle: 'Weekly, Monthly & All-12-Months visual insights' },
  compare:   { title: 'Compare Users', subtitle: 'Friendly accountability on one color-coded graph' },
  profile:   { title: 'Profile & Settings', subtitle: 'Preferences, smart reminders, Wrapped & exports' },
};

function currentUser() {
  return state.username ? state.store.users[state.username] : null;
}

function escapeHtml(str) {
  return String(str ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

// ---- Theme ----
function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem(THEME_KEY, theme);
  const metaTheme = document.getElementById('meta-theme-color');
  if (metaTheme) metaTheme.setAttribute('content', theme === 'light' ? '#f5f5f7' : '#09090b');
  // Redraw visible charts so axis colors match theme seamlessly
  if (currentUser()) {
    if (state.route === 'dashboard') renderDashboardSparkline();
    if (state.route === 'analytics') renderAnalyticsView();
    if (state.route === 'compare') renderCompareView();
  }
}

function toggleTheme() {
  const cur = document.documentElement.getAttribute('data-theme') || 'dark';
  applyTheme(cur === 'dark' ? 'light' : 'dark');
  showToast(cur === 'dark' ? 'Alabaster Light theme enabled' : 'Obsidian Dark theme enabled');
}

// ---- Toasts & Confetti ----
function showToast(msg) {
  const wrap = document.getElementById('toast-container');
  if (!wrap) return;
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  wrap.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transform = 'translateY(10px)';
    el.style.transition = '220ms ease';
    setTimeout(() => el.remove(), 240);
  }, 2900);
}

function launchConfetti() {
  const u = currentUser();
  if (u && u.prefs && u.prefs.confetti === false) return;
  const canvas = document.getElementById('confetti-canvas');
  if (!canvas) return;
  canvas.classList.add('active');
  const ctx = canvas.getContext('2d');
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  const palette = ['#6366f1', '#22c55e', '#0ea5e9', '#eab308', '#8b5cf6', '#f4f4f5'];
  const pieces = Array.from({ length: 65 }, () => ({
    x: canvas.width / 2 + (Math.random() - 0.5) * 260,
    y: canvas.height * 0.28 + (Math.random() - 0.5) * 80,
    vx: (Math.random() - 0.5) * 11,
    vy: -Math.random() * 9 - 3,
    size: 5 + Math.random() * 6,
    color: palette[Math.floor(Math.random() * palette.length)],
    rot: Math.random() * 360,
    vr: (Math.random() - 0.5) * 14,
    alpha: 1,
  }));

  let frame = 0;
  function tick() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    let alive = false;
    for (let i = 0; i < pieces.length; i++) {
      const p = pieces[i];
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.28;
      p.rot += p.vr;
      p.alpha -= 0.013;
      if (p.alpha > 0 && p.y < canvas.height + 20) {
        alive = true;
        ctx.save();
        ctx.globalAlpha = p.alpha;
        ctx.translate(p.x, p.y);
        ctx.rotate((p.rot * Math.PI) / 180);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.65);
        ctx.restore();
      }
    }
    if (alive && frame++ < 110) requestAnimationFrame(tick);
    else {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      canvas.classList.remove('active');
    }
  }
  requestAnimationFrame(tick);
}

// ---- Auth Flow ----
function initAuthUI() {
  const authTabs = document.querySelectorAll('[data-auth-tab]');
  const loginForm = document.getElementById('login-form');
  const signupForm = document.getElementById('signup-form');

  authTabs.forEach(btn => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.authTab;
      authTabs.forEach(b => b.classList.toggle('active', b === btn));
      loginForm.classList.toggle('hidden', tab !== 'login');
      signupForm.classList.toggle('hidden', tab !== 'signup');
      document.getElementById('login-error').classList.add('hidden');
      document.getElementById('signup-error').classList.add('hidden');
    });
  });

  // Password visibility toggles
  document.querySelectorAll('[data-toggle-pass]').forEach(btn => {
    btn.addEventListener('click', () => {
      const inp = document.getElementById(btn.dataset.togglePass);
      const isPwd = inp.type === 'password';
      inp.type = isPwd ? 'text' : 'password';
      btn.textContent = isPwd ? 'Hide' : 'Show';
    });
  });

  // Live username uniqueness indicator
  const suUser = document.getElementById('signup-username');
  const suHint = document.getElementById('username-status');
  suUser.addEventListener('input', () => {
    const clean = suUser.value.trim().toLowerCase().replace(/^@/, '');
    suHint.classList.remove('ok', 'err');
    if (!clean) {
      suHint.textContent = '3–20 characters: letters, numbers, underscores.';
      return;
    }
    if (!/^[a-z0-9_]{3,20}$/.test(clean)) {
      suHint.textContent = 'Use only letters, numbers, or underscores (3–20 chars).';
      suHint.classList.add('err');
      return;
    }
    if (state.store.users[clean]) {
      suHint.textContent = `@${clean} is already taken. Try another!`;
      suHint.classList.add('err');
    } else {
      suHint.textContent = `@${clean} is available!`;
      suHint.classList.add('ok');
    }
  });

  // Login submit
  loginForm.addEventListener('submit', e => {
    e.preventDefault();
    const id = document.getElementById('login-identifier').value.trim().toLowerCase().replace(/^@/, '');
    const pass = document.getElementById('login-password').value;
    const remember = document.getElementById('login-remember').checked;
    const errEl = document.getElementById('login-error');

    const user = Object.values(state.store.users).find(
      u => u.username.toLowerCase() === id || (u.email && u.email.toLowerCase() === id)
    );
    if (!user || user.password !== btoa(pass)) {
      errEl.textContent = 'Invalid username/email or password. Create an account if you are new here.';
      errEl.classList.remove('hidden');
      return;
    }
    errEl.classList.add('hidden');
    signInUser(user.username, remember);
  });

  // Sign-Up submit
  signupForm.addEventListener('submit', e => {
    e.preventDefault();
    const name = document.getElementById('signup-name').value.trim();
    const username = document.getElementById('signup-username').value.trim().toLowerCase().replace(/^@/, '');
    const email = document.getElementById('signup-email').value.trim().toLowerCase();
    const password = document.getElementById('signup-password').value;
    const errEl = document.getElementById('signup-error');

    if (!/^[a-z0-9_]{3,20}$/.test(username)) {
      errEl.textContent = 'Username must be 3–20 letters, numbers, or underscores.';
      errEl.classList.remove('hidden');
      return;
    }
    if (state.store.users[username]) {
      errEl.textContent = `Username @${username} is already taken.`;
      errEl.classList.remove('hidden');
      return;
    }
    if (Object.values(state.store.users).some(u => u.email.toLowerCase() === email)) {
      errEl.textContent = 'An account with this email already exists.';
      errEl.classList.remove('hidden');
      return;
    }

    const newUser = {
      username,
      name: name || username,
      email,
      password: btoa(password),
      color: USER_PALETTE[Object.keys(state.store.users).length % USER_PALETTE.length],
      prefs: { dailyReminder: true, reminderTime: '21:00', weeklyDigest: true, confetti: true },
      goals: [],
    };

    state.store.users[username] = newUser;
    state.store.comparedByUser[username] = [];
    saveStore(state.store);
    errEl.classList.add('hidden');
    signInUser(username, true);
    launchConfetti();
    showToast(`Welcome to Lumina, @${username}!`);
  });

  // Password Reset modal
  document.getElementById('open-reset-btn').addEventListener('click', () => {
    document.getElementById('reset-error').classList.add('hidden');
    document.getElementById('reset-form').reset();
    openModal('reset-modal');
  });

  document.getElementById('reset-form').addEventListener('submit', e => {
    e.preventDefault();
    const id = document.getElementById('reset-identifier').value.trim().toLowerCase().replace(/^@/, '');
    const newPass = document.getElementById('reset-new-pass').value;
    const errEl = document.getElementById('reset-error');
    const user = Object.values(state.store.users).find(
      u => u.username.toLowerCase() === id || (u.email && u.email.toLowerCase() === id)
    );
    if (!user) {
      errEl.textContent = 'No account found with that email or username.';
      errEl.classList.remove('hidden');
      return;
    }
    user.password = btoa(newPass);
    saveStore(state.store);
    closeModal('reset-modal');
    showToast(`✅ Password updated for @${user.username}. You can sign in now!`);
  });
}

function signInUser(username, remember) {
  state.username = username;
  saveSession(username, remember);
  if (!state.store.comparedByUser[username]) {
    state.store.comparedByUser[username] = [];
    saveStore(state.store);
  }
  showApp();
}

function logout() {
  state.username = null;
  saveSession(null, false);
  document.getElementById('app-shell').classList.add('hidden');
  document.getElementById('auth-view').classList.remove('hidden');
  document.getElementById('notif-popover').classList.add('hidden');
  showToast('Logged out safely. See you tomorrow! ✨');
}

function showApp() {
  document.getElementById('auth-view').classList.add('hidden');
  document.getElementById('app-shell').classList.remove('hidden');
  syncChrome();
  navigate(state.route || 'dashboard');
}

// ---- Navigation & Global Chrome ----
function navigate(route) {
  state.route = route;
  document.querySelectorAll('.route-view').forEach(v => v.classList.toggle('active', v.id === `view-${route}`));
  document.querySelectorAll('[data-route]').forEach(el => {
    if (el.classList.contains('nav-item') || el.classList.contains('mob-item')) {
      el.classList.toggle('active', el.dataset.route === route);
    }
  });
  const meta = ROUTE_META[route] || ROUTE_META.dashboard;
  document.getElementById('page-title').textContent = meta.title;
  document.getElementById('page-subtitle').textContent = meta.subtitle;

  renderCurrentView();
  window.scrollTo(0, 0);
}

function syncChrome() {
  const user = currentUser();
  if (!user) return;
  const summary = getUserSummary(user, state.year);
  const initial = (user.name || user.username || 'U').charAt(0).toUpperCase();

  document.getElementById('sidebar-avatar').textContent = initial;
  document.getElementById('sidebar-display-name').textContent = user.name || user.username;
  document.getElementById('sidebar-username').textContent = `@${user.username}`;
  document.getElementById('sidebar-year-label').textContent = state.year;
  document.querySelectorAll('.js-year').forEach(el => (el.textContent = state.year));
  document.querySelectorAll('.year-btn').forEach(b => b.classList.toggle('active', Number(b.dataset.year) === state.year));

  const pendingToday = Math.max(0, summary.todayTotal - summary.todayChecked);
  const badge = document.getElementById('nav-pending-count');
  badge.textContent = pendingToday;
  badge.style.display = pendingToday > 0 ? 'inline-flex' : 'none';
  document.getElementById('topbar-streak').textContent = `${summary.bestActive}d`;

  // Lazy notifications: only re-render DOM when popover is actually open
  const notifPop = document.getElementById('notif-popover');
  if (notifPop && !notifPop.classList.contains('hidden')) {
    renderNotifications();
  }
}

function renderCurrentView() {
  syncChrome();
  if (state.route === 'dashboard') renderDashboardView();
  else if (state.route === 'goals') renderGoalsView();
  else if (state.route === 'analytics') renderAnalyticsView();
  else if (state.route === 'compare') renderCompareView();
  else if (state.route === 'profile') renderProfileView();
}

// ---- Notifications & Reminders ----
function renderNotifications() {
  const user = currentUser();
  if (!user) return;
  const summary = getUserSummary(user, state.year);
  const pending = summary.todayTotal - summary.todayChecked;
  const list = document.getElementById('notif-list');
  const items = [];

  if (user.prefs?.dailyReminder && pending > 0) {
    items.push({
      title: `⏰ Midnight Reminder (${pending} left)`,
      sub: `Scheduled for ${user.prefs.reminderTime || '21:00'} — keep your ${summary.bestActive}-day streak alive!`,
    });
  } else if (summary.todayTotal > 0 && pending === 0) {
    items.push({
      title: '🎉 All today’s goals completed!',
      sub: 'Incredible discipline — every box is checked.',
    });
  }
  if (user.prefs?.weeklyDigest) {
    const wk = getUserTimeSeries(user, 'weekly', state.year);
    const avg = wk.length ? Math.round(wk.reduce((s, p) => s + (p.pct || 0), 0) / wk.length) : 0;
    items.push({
      title: '📅 Weekly Digest Ready',
      sub: `Your 7-day average completion is ${avg}%. Keep pushing!`,
    });
  }
  const incoming = state.store.kudos.filter(k => k.to === user.username).slice(0, 3);
  incoming.forEach(k => {
    items.push({ title: `From @${k.from}`, sub: `${k.msg} (${k.time})` });
  });

  list.innerHTML = items.length
    ? items.map(it => `<div class="notif-item"><strong>${escapeHtml(it.title)}</strong><span>${escapeHtml(it.sub)}</span></div>`).join('')
    : `<p class="muted">You're all caught up!</p>`;
}

// ---- Toggle Daily Checkbox (Instant Surgical DOM Update — Zero Lag!) ----
function toggleGoalDate(goalId, isoDate, fromBtn = null) {
  const user = currentUser();
  if (!user) return;
  const goal = user.goals.find(g => g.id === goalId);
  if (!goal) return;
  if (!goal.checks) goal.checks = {};

  const wasChecked = !!goal.checks[isoDate];
  const prevBestStreak = getUserSummary(user, state.year).bestActive;

  if (wasChecked) delete goal.checks[isoDate];
  else goal.checks[isoDate] = true;

  saveStore(state.store); // debounced + invalidates memo cache immediately
  const st = computeGoalStreaks(goal);

  // Instant visual toggle on the clicked button itself
  if (fromBtn && fromBtn.classList.contains('day-box')) {
    fromBtn.classList.toggle('checked', !wasChecked);
  } else if (fromBtn && fromBtn.classList.contains('check-circle')) {
    fromBtn.classList.toggle('checked', !wasChecked);
    fromBtn.textContent = !wasChecked ? '✓' : '';
    const row = fromBtn.closest('.today-row');
    if (row) {
      row.classList.toggle('done', !wasChecked);
      const sp = row.querySelector('.streak-pill');
      if (sp) sp.textContent = `🔥 ${st.active}d`;
    }
  }

  // Celebrations
  if (!wasChecked) {
    if (MILESTONES.some(m => m.days === st.active)) {
      launchConfetti();
      showToast(`🏆 Milestone Unlocked! ${st.active}-day streak on "${goal.title}"!`);
    } else if (isoDate === TODAY_ISO) {
      const doneAll = user.goals.every(g => g.checks && g.checks[TODAY_ISO]);
      if (doneAll && user.goals.length > 0) {
        launchConfetti();
        showToast('🎉 100% Complete Today! You crushed every single goal!');
      } else {
        showToast(`✅ Checked off "${goal.title}" (${st.active}d streak)`);
      }
    } else if (st.active > prevBestStreak && st.active >= 3) {
      showToast(`🔥 New active streak high: ${st.active} days!`);
    }
  }

  // Fast surgical update for the calendar grid (no full 186-box HTML rebuild!)
  if (state.route === 'goals' && fromBtn && fromBtn.classList.contains('day-box')) {
    const row = fromBtn.closest('.grid-goal-row');
    if (row) {
      const bestBadge = [...MILESTONES].reverse().find(m => st.longest >= m.days);
      const streakEl = row.querySelector('.streak-pill');
      if (streakEl) streakEl.textContent = `🔥 ${st.active}d${bestBadge ? ` ${bestBadge.icon}` : ''}`;
      const pctEl = row.querySelector('.goal-pct-tag');
      if (pctEl) pctEl.textContent = `${getGoalStatsForMonth(goal, state.year, state.monthIdx).pct}%`;
    }
    let monthChecks = 0, monthPossible = 0;
    user.goals.forEach(g => {
      const ms = getGoalStatsForMonth(g, state.year, state.monthIdx);
      monthChecks += ms.checked;
      monthPossible += ms.elapsed > 0 ? ms.elapsed : ms.dim;
    });
    const monthRate = monthPossible > 0 ? Math.min(100, Math.round((monthChecks / monthPossible) * 100)) : 0;
    document.getElementById('grid-month-checks').textContent = `${monthChecks} / ${monthPossible}`;
    document.getElementById('grid-month-rate').textContent = `${monthRate}%`;
    syncChrome();
    return;
  }

  // Fast surgical update for Dashboard Today's Check-In (no full list rebuild!)
  if (state.route === 'dashboard' && fromBtn && fromBtn.classList.contains('check-circle')) {
    const s = getUserSummary(user, state.year);
    const circ = 2 * Math.PI * 64;
    document.getElementById('dash-today-ring').style.strokeDashoffset = circ * (1 - s.todayPct / 100);
    document.getElementById('dash-today-pct').textContent = `${s.todayPct}%`;
    document.getElementById('dash-today-fraction').textContent = `${s.todayChecked} / ${s.todayTotal}`;
    document.getElementById('kpi-completion').textContent = `${s.overallPct}%`;
    document.getElementById('kpi-total-checks').textContent = s.totalChecked.toLocaleString();
    document.getElementById('kpi-month-checks').textContent = `${s.monthChecked} checked in ${MONTHS[TODAY_OBJ.getMonth()]}`;
    document.getElementById('kpi-active-streak').textContent = `${s.bestActive}d`;
    document.getElementById('kpi-longest-streak').textContent = `Longest ever: ${s.bestLongest}d`;
    const left = s.todayTotal - s.todayChecked;
    document.getElementById('dash-reminder-line').textContent = left > 0
      ? `${left} goal${left > 1 ? 's' : ''} remaining today — check them off before midnight to protect your ${s.bestActive}-day streak.`
      : `All ${s.todayTotal} goals checked off today! Your ${s.bestActive}-day streak is shining bright.`;
    renderBadgesGrid(document.getElementById('dash-badges'), s.bestLongest);
    syncChrome();
    requestAnimationFrame(renderDashboardSparkline);
    return;
  }

  renderCurrentView();
}

// ---- 1. DASHBOARD VIEW ----
function renderDashboardView() {
  const user = currentUser();
  if (!user) return;
  const s = getUserSummary(user, state.year);

  document.getElementById('dash-date-pill').textContent = formatReadableDate(TODAY_ISO);
  const firstName = (user.name || user.username).split(' ')[0];
  document.getElementById('dash-greeting').textContent = `Welcome back, ${firstName}! ✨`;

  const left = s.todayTotal - s.todayChecked;
  document.getElementById('dash-reminder-line').textContent = left > 0
    ? `${left} goal${left > 1 ? 's' : ''} remaining today — check them off before midnight to protect your ${s.bestActive}-day streak.`
    : s.todayTotal > 0
      ? `All ${s.todayTotal} goals checked off today! Your ${s.bestActive}-day streak is shining bright.`
      : 'Add your first New Year goal below to launch your daily tracker.';

  // Animated progress ring
  const circ = 2 * Math.PI * 64;
  document.getElementById('dash-today-ring').style.strokeDashoffset = circ * (1 - s.todayPct / 100);
  document.getElementById('dash-today-pct').textContent = `${s.todayPct}%`;

  // KPI cards
  document.getElementById('kpi-completion').textContent = `${s.overallPct}%`;
  document.getElementById('kpi-completion-sub').textContent = `Across ${user.goals.length} active goal${user.goals.length === 1 ? '' : 's'}`;
  document.getElementById('kpi-total-checks').textContent = s.totalChecked.toLocaleString();
  document.getElementById('kpi-month-checks').textContent = `${s.monthChecked} checked in ${MONTHS[TODAY_OBJ.getMonth()]}`;
  document.getElementById('kpi-active-streak').textContent = `${s.bestActive}d`;
  document.getElementById('kpi-longest-streak').textContent = `Longest ever: ${s.bestLongest}d`;
  document.getElementById('kpi-top-goal').textContent = s.topGoal ? s.topGoal.title : '—';
  document.getElementById('kpi-top-goal-sub').textContent = s.topGoal ? `${s.topGoalPct}% completion rate` : 'Add goals to track';

  // Today's Quick Check-Ins
  document.getElementById('dash-today-fraction').textContent = `${s.todayChecked} / ${s.todayTotal}`;
  const todayList = document.getElementById('dash-today-list');
  if (!user.goals.length) {
    todayList.innerHTML = `
      <div class="empty-state">
        <span class="empty-icon">🎯</span>
        <strong>Your workspace is ready</strong>
        <p class="muted">Create your first goal using Quick Goal above or the button below.</p>
        <button type="button" class="btn btn-primary btn-sm" data-action="open-goal-modal">+ Create First Goal</button>
      </div>
    `;
  } else {
    todayList.innerHTML = user.goals.map(g => {
      const done = !!(g.checks && g.checks[TODAY_ISO]);
      const st = computeGoalStreaks(g);
      const cm = CATEGORY_META[g.category] || CATEGORY_META.Health;
      return `
        <div class="today-row ${done ? 'done' : ''}">
          <button type="button" class="check-circle ${done ? 'checked' : ''}" data-toggle-today="${g.id}" aria-label="Toggle ${escapeHtml(g.title)}">${done ? '✓' : ''}</button>
          <div class="today-info">
            <strong>${escapeHtml(g.title)}</strong>
            <div class="today-meta">
              <span class="cat-badge"><i class="cat-dot" style="background:${cm.color}"></i>${cm.icon} ${g.category}</span>
              <span class="prio-pill prio-${g.priority}">${g.priority}</span>
            </div>
          </div>
          <span class="streak-pill" title="Longest: ${st.longest}d">🔥 ${st.active}d</span>
        </div>
      `;
    }).join('');
    todayList.onclick = e => {
      const btn = e.target.closest('[data-toggle-today]');
      if (btn) toggleGoalDate(btn.dataset.toggleToday, TODAY_ISO, btn);
    };
  }

  // 14-Day Sparkline
  renderDashboardSparkline();

  // Milestone Badges
  renderBadgesGrid(document.getElementById('dash-badges'), s.bestLongest);

  // Category Bars
  const catBars = document.getElementById('dash-category-bars');
  const entries = Object.entries(s.catTotals);
  if (!entries.length) {
    catBars.innerHTML = `<p class="muted">Add goals across categories to see your balance.</p>`;
  } else {
    catBars.innerHTML = entries.map(([cat, v]) => {
      const cm = CATEGORY_META[cat] || CATEGORY_META.Health;
      const pct = v.elapsed > 0 ? Math.min(100, Math.round((v.checked / v.elapsed) * 100)) : 0;
      return `
        <div class="cat-bar-row">
          <div class="cat-bar-head">
            <span>${cm.icon} ${cat} <small class="muted">(${v.count})</small></span>
            <span style="color:${cm.color}">${pct}%</span>
          </div>
          <div class="bar-track">
            <div class="bar-fill" style="transform:scaleX(${pct / 100}); background:${cm.grad}"></div>
          </div>
        </div>
      `;
    }).join('');
  }

  // Weekly Digest
  const wk = getUserTimeSeries(user, 'weekly', state.year);
  const wkChecked = wk.reduce((sum, p) => sum + p.checked, 0);
  const wkPossible = wk.reduce((sum, p) => sum + p.total, 0);
  const wkPct = wkPossible > 0 ? Math.round((wkChecked / wkPossible) * 100) : 0;
  const perfectDays = wk.filter(p => p.total > 0 && p.checked === p.total).length;
  document.getElementById('dash-weekly-digest').innerHTML = `
    <div class="digest-grid">
      <div class="digest-stat"><strong class="text-cyan">${wkPct}%</strong><span>7-Day Rate</span></div>
      <div class="digest-stat"><strong class="text-emerald">${wkChecked}</strong><span>Boxes Checked</span></div>
      <div class="digest-stat"><strong class="text-amber">${perfectDays}</strong><span>Perfect Days</span></div>
    </div>
    <div class="digest-note">
      ${wkPct >= 80
        ? '🚀 <strong>Incredible week!</strong> You are operating in the top tier of consistency. Keep this spark rolling!'
        : wkPct >= 50
          ? '⚡ <strong>Solid rhythm!</strong> Just a couple extra check-ins this week will push you above 80%.'
          : '🌱 <strong>Fresh start energy!</strong> Check off one high-priority goal right now to rebuild momentum.'}
    </div>
  `;
}

function renderDashboardSparkline() {
  const user = currentUser();
  if (!user) return;
  const pts = [];
  for (let i = 13; i >= 0; i--) {
    const iso = addDays(TODAY_ISO, -i);
    const dt = parseISO(iso);
    const checked = user.goals.filter(g => g.checks && g.checks[iso]).length;
    const total = user.goals.length;
    pts.push({
      label: i === 0 ? 'Today' : `${dt.getDate()}`,
      fullLabel: dt.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }),
      pct: total > 0 ? Math.round((checked / total) * 100) : 0,
      checked, total,
    });
  }
  renderLineAreaChart(document.getElementById('dash-sparkline'), pts, { compact: true });
}

function renderBadgesGrid(container, longestStreak) {
  if (!container) return;
  container.innerHTML = MILESTONES.map(m => {
    const unlocked = longestStreak >= m.days;
    return `
      <div class="milestone-badge ${unlocked ? 'unlocked' : 'locked'}" title="${m.desc}">
        <span class="m-icon">${m.icon}</span>
        <strong>${m.title}</strong>
        <span>${unlocked ? 'Unlocked!' : `${m.days}d needed`}</span>
      </div>
    `;
  }).join('');
}

// ---- 2. MY GOALS & ALL-DATES CHECKBOX GRID ----
function renderGoalsView() {
  const user = currentUser();
  if (!user) return;

  // Month Tabs (Jan–Dec)
  const tabsWrap = document.getElementById('month-tabs');
  tabsWrap.innerHTML = MONTHS.map((m, idx) => `
    <button type="button" class="month-tab ${idx === state.monthIdx ? 'active' : ''}" data-month="${idx}" role="tab" aria-selected="${idx === state.monthIdx}">
      ${MONTHS_SHORT[idx]}
    </button>
  `).join('');
  tabsWrap.querySelectorAll('.month-tab').forEach(btn => {
    btn.addEventListener('click', () => {
      state.monthIdx = Number(btn.dataset.month);
      renderGoalsView();
    });
  });

  // Filter & Sort goals
  let goals = [...user.goals];
  const f = state.filters;
  if (f.search.trim()) {
    const q = f.search.toLowerCase();
    goals = goals.filter(g => g.title.toLowerCase().includes(q) || (g.description || '').toLowerCase().includes(q));
  }
  if (f.category !== 'All') goals = goals.filter(g => g.category === f.category);
  if (f.priority !== 'All') goals = goals.filter(g => g.priority === f.priority);

  const prioRank = { High: 3, Medium: 2, Low: 1 };
  if (f.sort === 'priority') goals.sort((a, b) => (prioRank[b.priority] || 0) - (prioRank[a.priority] || 0));
  else if (f.sort === 'streak') goals.sort((a, b) => computeGoalStreaks(b).active - computeGoalStreaks(a).active);
  else if (f.sort === 'completion') goals.sort((a, b) => getGoalStatsForMonth(b, state.year, state.monthIdx).pct - getGoalStatsForMonth(a, state.year, state.monthIdx).pct);
  else if (f.sort === 'title') goals.sort((a, b) => a.title.localeCompare(b.title));

  // Month summary strip
  const dim = daysInMonth(state.year, state.monthIdx);
  let monthChecks = 0, monthPossible = 0;
  user.goals.forEach(g => {
    const ms = getGoalStatsForMonth(g, state.year, state.monthIdx);
    monthChecks += ms.checked;
    monthPossible += ms.elapsed > 0 ? ms.elapsed : ms.dim;
  });
  const monthRate = monthPossible > 0 ? Math.min(100, Math.round((monthChecks / monthPossible) * 100)) : 0;
  document.getElementById('grid-month-label').textContent = `${MONTHS[state.monthIdx]} ${state.year}`;
  document.getElementById('grid-month-checks').textContent = `${monthChecks} / ${monthPossible}`;
  document.getElementById('grid-month-rate').textContent = `${monthRate}%`;

  const table = document.getElementById('goals-grid-table');
  if (!goals.length) {
    table.innerHTML = `
      <div class="empty-state">
        <span class="empty-icon">🎯</span>
        <h3>No matching goals</h3>
        <p class="muted">Adjust your filters or create a brand-new New Year goal.</p>
        <button type="button" class="btn btn-primary btn-sm" data-action="open-goal-modal">+ Create Goal</button>
      </div>
    `;
    return;
  }

  // Build All-Dates & Days header (e.g., Mon 1, Tue 2, Wed 3...)
  const dayHeaders = [];
  for (let d = 1; d <= dim; d++) {
    const dow = dayOfWeek(state.year, state.monthIdx, d);
    const iso = toISODate(state.year, state.monthIdx, d);
    const isWeekend = dow === 0 || dow === 6;
    const isToday = iso === TODAY_ISO;
    dayHeaders.push(`
      <div class="day-head-cell ${isWeekend ? 'weekend' : ''} ${isToday ? 'today' : ''}" data-day-col="${d}">
        <span class="dow">${DOW_SHORT[dow]}</span>
        <span class="dom">${d}</span>
      </div>
    `);
  }

  let html = `
    <div class="grid-header-row">
      <div class="grid-sticky-col">
        <span>Goal (${goals.length})</span>
        <span>${MONTHS_SHORT[state.monthIdx]} Rate</span>
      </div>
      <div class="grid-days-track">${dayHeaders.join('')}</div>
    </div>
  `;

  goals.forEach(g => {
    const cm = CATEGORY_META[g.category] || CATEGORY_META.Health;
    const st = computeGoalStreaks(g);
    const ms = getGoalStatsForMonth(g, state.year, state.monthIdx);
    const isExpanded = state.expandedGoalId === g.id;
    const subs = g.milestones || [];
    const subsDone = subs.filter(x => x.done).length;
    const bestBadge = [...MILESTONES].reverse().find(m => st.longest >= m.days);

    const boxes = [];
    for (let d = 1; d <= dim; d++) {
      const dow = dayOfWeek(state.year, state.monthIdx, d);
      const iso = toISODate(state.year, state.monthIdx, d);
      const checked = !!(g.checks && g.checks[iso]);
      const isWeekend = dow === 0 || dow === 6;
      const isToday = iso === TODAY_ISO;
      const isFuture = iso > TODAY_ISO;
      boxes.push(`
        <div class="day-check-cell ${isWeekend ? 'weekend' : ''} ${isToday ? 'today' : ''}">
          <button
            type="button"
            class="day-box ${checked ? 'checked' : ''} ${isFuture ? 'future' : ''}"
            style="--box-color:${cm.grad}; --box-glow:${cm.glow};"
            data-grid-goal="${g.id}"
            data-grid-iso="${iso}"
            title="${escapeHtml(g.title)} · ${DOW_SHORT[dow]} ${MONTHS_SHORT[state.monthIdx]} ${d}"
            aria-label="${escapeHtml(g.title)} ${MONTHS_SHORT[state.monthIdx]} ${d}"
          >✓</button>
        </div>
      `);
    }

    html += `
      <div class="grid-goal-row">
        <div class="grid-sticky-col">
          <div class="goal-head-line">
            <span class="goal-title-text" title="${escapeHtml(g.title)}">${escapeHtml(g.title)}</span>
            <div class="goal-actions-inline">
              <button type="button" class="mini-act" data-expand-goal="${g.id}" title="Sub-tasks / Milestones">${isExpanded ? '▾' : '▸'}</button>
              <button type="button" class="mini-act" data-edit-goal="${g.id}" title="Edit Goal">✎</button>
              <button type="button" class="mini-act del" data-delete-goal="${g.id}" title="Delete Goal">🗑</button>
            </div>
          </div>
          ${g.description ? `<span class="goal-desc-text" title="${escapeHtml(g.description)}">${escapeHtml(g.description)}</span>` : ''}
          <div class="goal-chips-row">
            <span class="cat-badge"><i class="cat-dot" style="background:${cm.color}"></i>${g.category}</span>
            <span class="prio-pill prio-${g.priority}">${g.priority}</span>
            <span class="streak-pill" title="Active / Longest Streak">🔥 ${st.active}d${bestBadge ? ` ${bestBadge.icon}` : ''}</span>
            <span class="goal-pct-tag">${ms.pct}%</span>
          </div>
        </div>
        <div class="grid-days-track">${boxes.join('')}</div>
      </div>
    `;

    if (isExpanded) {
      html += `
        <div class="subtasks-drawer">
          <div class="subtasks-inner">
            <div class="subtask-head">
              <span>🎯 Milestone Sub-Tasks (${subsDone}/${subs.length} completed)</span>
              <span class="muted">Longest unbroken streak: ${st.longest} days</span>
            </div>
            <div class="subtask-list">
              ${subs.length
                ? subs.map(sub => `
                    <label class="subtask-chip ${sub.done ? 'done' : ''}">
                      <input type="checkbox" data-sub-goal="${g.id}" data-sub-id="${sub.id}" ${sub.done ? 'checked' : ''} />
                      <span>${escapeHtml(sub.text)}</span>
                      <button type="button" class="mini-act del" data-del-sub-goal="${g.id}" data-del-sub-id="${sub.id}" title="Remove">×</button>
                    </label>
                  `).join('')
                : `<span class="muted">No milestones yet — break this goal into checkpoints below!</span>`
              }
            </div>
            <form class="subtask-add-row" data-add-sub-form="${g.id}">
              <input type="text" placeholder="Add a sub-task or checkpoint..." required />
              <button type="submit" class="btn btn-glass btn-sm">Add</button>
            </form>
          </div>
        </div>
      `;
    }
  });

  table.innerHTML = html;

  // Use event delegation for checkbox grid (1 listener instead of 200+!)
  table.onclick = e => {
    const box = e.target.closest('[data-grid-goal]');
    if (box) { toggleGoalDate(box.dataset.gridGoal, box.dataset.gridIso, box); return; }
    const exp = e.target.closest('[data-expand-goal]');
    if (exp) {
      const id = exp.dataset.expandGoal;
      state.expandedGoalId = state.expandedGoalId === id ? null : id;
      renderGoalsView();
      return;
    }
    const edt = e.target.closest('[data-edit-goal]');
    if (edt) { openGoalModal(edt.dataset.editGoal); return; }
    const del = e.target.closest('[data-delete-goal]');
    if (del) { deleteGoal(del.dataset.deleteGoal); return; }
    const delSub = e.target.closest('[data-del-sub-id]');
    if (delSub) {
      e.preventDefault();
      const goal = user.goals.find(x => x.id === delSub.dataset.delSubGoal);
      if (goal) {
        goal.milestones = (goal.milestones || []).filter(x => x.id !== delSub.dataset.delSubId);
        saveStore(state.store);
        renderGoalsView();
      }
    }
  };
  table.onchange = e => {
    const chk = e.target.closest('[data-sub-id]');
    if (chk) {
      const goal = user.goals.find(x => x.id === chk.dataset.subGoal);
      const sub = goal?.milestones?.find(x => x.id === chk.dataset.subId);
      if (sub) {
        sub.done = chk.checked;
        saveStore(state.store);
        renderGoalsView();
      }
    }
  };
  table.querySelectorAll('[data-add-sub-form]').forEach(form => {
    form.addEventListener('submit', e => {
      e.preventDefault();
      const inp = form.querySelector('input');
      const txt = inp.value.trim();
      const goal = user.goals.find(x => x.id === form.dataset.addSubForm);
      if (goal && txt) {
        if (!goal.milestones) goal.milestones = [];
        goal.milestones.push({ id: `ms_${Date.now()}`, text: txt, done: false });
        saveStore(state.store);
        renderGoalsView();
      }
    });
  });
}

function jumpToTodayInGrid() {
  state.year = TODAY_OBJ.getFullYear();
  state.monthIdx = TODAY_OBJ.getMonth();
  renderGoalsView();
  setTimeout(() => {
    const scroller = document.getElementById('goals-grid-scroll');
    const col = document.querySelector(`.day-head-cell[data-day-col="${TODAY_OBJ.getDate()}"]`);
    if (scroller && col) {
      scroller.scrollTo({ left: Math.max(0, col.offsetLeft - 420), behavior: 'smooth' });
    }
  }, 60);
}

// ---- Goal CRUD Modal ----
function openGoalModal(goalId = null) {
  const user = currentUser();
  if (!user) return;
  const form = document.getElementById('goal-form');
  form.reset();
  document.getElementById('goal-id').value = goalId || '';
  if (goalId) {
    const g = user.goals.find(x => x.id === goalId);
    if (!g) return;
    document.getElementById('goal-modal-title').textContent = 'Edit Goal';
    document.getElementById('goal-submit-btn').textContent = 'Update Goal';
    document.getElementById('goal-title').value = g.title;
    document.getElementById('goal-desc').value = g.description || '';
    document.getElementById('goal-category').value = g.category;
    document.getElementById('goal-priority').value = g.priority;
    document.getElementById('goal-milestones').value = (g.milestones || []).map(m => m.text).join('\n');
  } else {
    document.getElementById('goal-modal-title').textContent = 'Create New Year Goal';
    document.getElementById('goal-submit-btn').textContent = 'Save Goal';
  }
  openModal('goal-modal');
}

function saveGoalFromModal(e) {
  e.preventDefault();
  const user = currentUser();
  if (!user) return;
  const id = document.getElementById('goal-id').value;
  const title = document.getElementById('goal-title').value.trim();
  const description = document.getElementById('goal-desc').value.trim();
  const category = document.getElementById('goal-category').value;
  const priority = document.getElementById('goal-priority').value;
  const rawSubs = document.getElementById('goal-milestones').value
    .split('\n').map(s => s.trim()).filter(Boolean);

  if (!title) return;
  if (id) {
    const g = user.goals.find(x => x.id === id);
    if (g) {
      g.title = title;
      g.description = description;
      g.category = category;
      g.priority = priority;
      const oldMap = new Map((g.milestones || []).map(m => [m.text, m]));
      g.milestones = rawSubs.map((text, i) => oldMap.get(text) || { id: `ms_${Date.now()}_${i}`, text, done: false });
      showToast(`✅ Updated "${title}"`);
    }
  } else {
    user.goals.push({
      id: `g_${Date.now()}`,
      title, description, category, priority,
      createdAt: TODAY_ISO,
      milestones: rawSubs.map((text, i) => ({ id: `ms_${Date.now()}_${i}`, text, done: false })),
      checks: {},
    });
    showToast(`🚀 Added goal "${title}"`);
  }
  saveStore(state.store);
  closeModal('goal-modal');
  renderCurrentView();
}

function deleteGoal(goalId) {
  const user = currentUser();
  if (!user) return;
  const g = user.goals.find(x => x.id === goalId);
  if (!g) return;
  if (!confirm(`Delete "${g.title}" and all its daily check-ins?`)) return;
  user.goals = user.goals.filter(x => x.id !== goalId);
  if (state.expandedGoalId === goalId) state.expandedGoalId = null;
  saveStore(state.store);
  showToast(`Deleted "${g.title}"`);
  renderCurrentView();
}

// ---- 3. ANALYTICS HUB ----
function renderAnalyticsView() {
  const user = currentUser();
  if (!user) return;
  const tf = state.analyticsTF;

  document.querySelectorAll('#analytics-timeframe .seg-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.tf === tf);
  });

  const series = getUserTimeSeries(user, tf, state.year, state.monthIdx);
  const validPts = series.filter(p => p.pct !== null);
  const totalChecked = validPts.reduce((sum, p) => sum + p.checked, 0);
  const totalPossible = validPts.reduce((sum, p) => sum + p.total, 0);
  const pct = totalPossible > 0 ? Math.min(100, Math.round((totalChecked / totalPossible) * 100)) : 0;
  const summary = getUserSummary(user, state.year);

  const labelMap = {
    weekly: 'Last 7 days rolling',
    monthly: `${MONTHS[state.monthIdx]} ${state.year} daily view`,
    yearly: `All 12 months (Jan–Dec ${state.year})`,
  };
  document.getElementById('an-kpi-pct').textContent = `${pct}%`;
  document.getElementById('an-kpi-period-label').textContent = labelMap[tf];
  document.getElementById('an-kpi-checked').textContent = totalChecked.toLocaleString();
  document.getElementById('an-kpi-possible').textContent = `of ${totalPossible.toLocaleString()} scheduled`;
  document.getElementById('an-kpi-streak').textContent = `${summary.bestLongest}d`;
  document.getElementById('an-kpi-streak-goal').textContent = summary.longestGoalTitle;
  document.getElementById('an-kpi-best').textContent = summary.topGoal ? summary.topGoal.title : '—';
  document.getElementById('an-kpi-best-sub').textContent = summary.topGoal ? `${summary.topGoalPct}% annual completion` : '—';
  document.getElementById('an-main-chart-sub').textContent = `Daily checkbox completion trajectory — ${labelMap[tf]}`;

  renderLineAreaChart(document.getElementById('analytics-main-chart'), series, { showTarget: true });

  // Status Donut Chart
  const st = getUserStatusBreakdown(user, tf, state.year, state.monthIdx);
  renderDonutChart(
    document.getElementById('analytics-status-pie'),
    [
      { label: 'Completed', value: st.completed, color: '#22c55e' },
      { label: 'Missed', value: st.missed, color: '#e11d48' },
      { label: 'Pending / Upcoming', value: st.pending, color: '#52525b' },
    ],
    `${pct}%`,
    'Done Rate'
  );

  // Category Distribution Donut Chart
  const catCounts = {};
  user.goals.forEach(g => { catCounts[g.category] = (catCounts[g.category] || 0) + 1; });
  const catSlices = Object.entries(catCounts).map(([cat, count]) => ({
    label: cat,
    value: count,
    color: (CATEGORY_META[cat] || CATEGORY_META.Health).color,
  }));
  renderDonutChart(
    document.getElementById('analytics-category-pie'),
    catSlices,
    `${user.goals.length}`,
    'Total Goals'
  );

  // Goal-by-Goal Breakdown (compute stats ONCE per goal, not twice in sort+map)
  const perfWrap = document.getElementById('analytics-goal-breakdown');
  if (!user.goals.length) {
    perfWrap.innerHTML = `<p class="muted">Add goals to analyze performance.</p>`;
  } else {
    const withStats = user.goals
      .map(g => ({ g, ys: getGoalStatsForYear(g, state.year), str: computeGoalStreaks(g) }))
      .sort((a, b) => b.ys.pct - a.ys.pct);
    perfWrap.innerHTML = withStats.map(({ g, ys, str }) => {
      const cm = CATEGORY_META[g.category] || CATEGORY_META.Health;
      return `
        <div class="goal-perf-row">
          <div class="goal-perf-name">
            <strong>${cm.icon} ${escapeHtml(g.title)}</strong>
            <span>${g.category} · ${ys.checked} boxes checked</span>
          </div>
          <div class="bar-track"><div class="bar-fill" style="transform:scaleX(${ys.pct / 100}); background:${cm.grad}"></div></div>
          <div class="goal-perf-stats">
            <span class="streak-pill">🔥 ${str.active}d</span>
            <span style="color:${cm.color}; min-width:38px; text-align:right">${ys.pct}%</span>
          </div>
        </div>
      `;
    }).join('');
  }
}

// ---- 4. MULTI-USER COMPARISON VIEW ----
function getComparedList() {
  const me = currentUser();
  if (!me) return [];
  const peers = state.store.comparedByUser[me.username] || [];
  return [me.username, ...peers.filter(u => u !== me.username && state.store.users[u])];
}

function getAssignedColor(username, index) {
  if (username === state.username) return USER_PALETTE[0];
  const u = state.store.users[username];
  if (u && u.color && u.color !== USER_PALETTE[0]) return u.color;
  return USER_PALETTE[(index % (USER_PALETTE.length - 1)) + 1];
}

function renderCompareView() {
  const me = currentUser();
  if (!me) return;
  const tf = state.compareTF;
  document.querySelectorAll('#compare-timeframe .seg-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.tf === tf);
  });

  const activeUsers = getComparedList();
  const seriesList = activeUsers.map((uname, idx) => {
    const u = state.store.users[uname];
    const color = getAssignedColor(uname, idx);
    const pts = getUserTimeSeries(u, tf, state.year, state.monthIdx);
    const valid = pts.filter(p => p.pct !== null);
    const avgPct = valid.length ? Math.round(valid.reduce((s, p) => s + p.pct, 0) / valid.length) : 0;
    const summary = getUserSummary(u, state.year);
    return {
      username: uname,
      name: u.name || uname,
      color,
      isMe: uname === me.username,
      points: pts,
      avgPct,
      summary,
    };
  });

  // Active User Chips
  const chipsWrap = document.getElementById('compare-chips');
  chipsWrap.innerHTML = seriesList.map(s => `
    <span class="user-chip" style="--chip-color:${s.color}">
      <i class="chip-dot"></i>
      <span>@${escapeHtml(s.username)}${s.isMe ? ' (You)' : ''}</span>
      <span class="chip-pct">${s.avgPct}%</span>
      ${s.isMe ? '' : `<button type="button" class="chip-remove" data-remove-peer="${s.username}" title="Remove from graph">×</button>`}
    </span>
  `).join('');
  chipsWrap.onclick = e => {
    const btn = e.target.closest('[data-remove-peer]');
    if (!btn) return;
    const target = btn.dataset.removePeer;
    state.store.comparedByUser[me.username] = (state.store.comparedByUser[me.username] || []).filter(x => x !== target);
    if (state.spotlightUser === target) state.spotlightUser = null;
    saveStore(state.store);
    renderCompareView();
  };

  // Interactive Legend Spotlight (in-place SVG opacity update — 0.2ms, never rebuilds chart!)
  const legWrap = document.getElementById('compare-legend');
  legWrap.innerHTML = seriesList.map(s => {
    const isSpot = state.spotlightUser === s.username;
    const isDim = state.spotlightUser && !isSpot;
    return `
      <button type="button" class="legend-pill ${isSpot ? 'spotlight' : ''} ${isDim ? 'dimmed' : ''}" style="--leg-color:${s.color}" data-spotlight="${s.username}">
        <i></i>
        <span>@${escapeHtml(s.username)}${s.isMe ? ' (You)' : ''}</span>
        <strong style="color:${s.color}">${s.avgPct}%</strong>
      </button>
    `;
  }).join('');
  const chartBox = document.getElementById('compare-main-chart');
  legWrap.onclick = e => {
    const btn = e.target.closest('[data-spotlight]');
    if (!btn) return;
    const uname = btn.dataset.spotlight;
    state.spotlightUser = state.spotlightUser === uname ? null : uname;
    legWrap.querySelectorAll('.legend-pill').forEach(p => {
      const u = p.dataset.spotlight;
      p.classList.toggle('spotlight', state.spotlightUser === u);
      p.classList.toggle('dimmed', Boolean(state.spotlightUser && state.spotlightUser !== u));
    });
    updateMultiUserSpotlight(chartBox, state.spotlightUser);
  };

  // Single Unified Color-Coded Line Graph
  const tfText = tf === 'weekly' ? 'Weekly (last 7 days)' : tf === 'monthly' ? `Monthly (${MONTHS[state.monthIdx]})` : `All 12 Months (Jan–Dec ${state.year})`;
  document.getElementById('compare-chart-sub').textContent = `${tfText} — distinct color lines with @usernames. Click any legend pill to spotlight.`;
  renderMultiUserChart(chartBox, seriesList, state.spotlightUser);

  // Friendly Accountability Standings + Kudos Buttons
  const ranked = [...seriesList].sort((a, b) => b.avgPct - a.avgPct);
  const lb = document.getElementById('compare-leaderboard');
  lb.innerHTML = ranked.map((s, idx) => `
    <div class="lb-row">
      <span class="lb-rank r${idx + 1}">${idx + 1}</span>
      <i class="lb-color-dot" style="background:${s.color}; box-shadow:0 0 8px ${s.color}"></i>
      <div class="lb-user">
        <strong>@${escapeHtml(s.username)}${s.isMe ? ' (You)' : ''}</strong>
        <span>${escapeHtml(s.name)} · 🔥 ${s.summary.bestActive}d streak · ${s.summary.totalChecked} checks</span>
      </div>
      <span class="lb-score" style="color:${s.color}">${s.avgPct}%</span>
      ${s.isMe ? '' : `
        <button type="button" class="kudos-btn" data-kudos-to="${s.username}" data-kudos-type="cheer">🎉 Cheer</button>
        <button type="button" class="kudos-btn" data-kudos-to="${s.username}" data-kudos-type="nudge">⚡ Nudge</button>
      `}
    </div>
  `).join('');
  lb.onclick = e => {
    const btn = e.target.closest('[data-kudos-to]');
    if (btn) sendKudos(btn.dataset.kudosTo, btn.dataset.kudosType);
  };

  // Kudos Feed
  const feed = document.getElementById('kudos-feed');
  feed.innerHTML = state.store.kudos.slice(0, 12).map(k => `
    <div class="kudos-item">
      <strong>@${escapeHtml(k.from)}</strong> → <strong>@${escapeHtml(k.to)}</strong>: ${escapeHtml(k.msg)}
      <time>${escapeHtml(k.time)}</time>
    </div>
  `).join('') || `<p class="muted">No cheers sent yet — encourage a friend!</p>`;
}

function addPeerToComparison(raw) {
  const me = currentUser();
  if (!me) return;
  const clean = raw.trim().toLowerCase().replace(/^@/, '');
  if (!clean) return;
  if (clean === me.username) {
    showToast('You are already plotted on the graph!');
    return;
  }
  const peer = state.store.users[clean];
  if (!peer) {
    showToast(`No registered account found for @${clean}.`);
    return;
  }
  if (!state.store.comparedByUser[me.username]) state.store.comparedByUser[me.username] = [];
  if (state.store.comparedByUser[me.username].includes(peer.username)) {
    showToast(`@${peer.username} is already in your comparison!`);
    return;
  }
  state.store.comparedByUser[me.username].push(peer.username);
  saveStore(state.store);
  document.getElementById('compare-search-input').value = '';
  document.getElementById('compare-suggestions').classList.add('hidden');
  showToast(`📊 Added @${peer.username} to the comparison graph!`);
  renderCompareView();
}

function sendKudos(toUsername, type) {
  const me = currentUser();
  if (!me) return;
  const msg = type === 'cheer'
    ? 'Sent a cheer 🎉 — amazing consistency!'
    : 'Sent a friendly nudge ⚡ — let’s check off today’s goals!';
  state.store.kudos.unshift({
    id: `k_${Date.now()}`,
    from: me.username,
    to: toUsername,
    type,
    msg,
    time: 'Just now',
  });
  saveStore(state.store);
  if (type === 'cheer') launchConfetti();
  showToast(type === 'cheer' ? `🎉 Cheer sent to @${toUsername}!` : `⚡ Friendly nudge sent to @${toUsername}!`);
  renderCompareView();
}

function initCompareSearch() {
  const inp = document.getElementById('compare-search-input');
  const drop = document.getElementById('compare-suggestions');

  const updateDrop = () => {
    const me = currentUser();
    if (!me) return;
    const q = inp.value.trim().toLowerCase().replace(/^@/, '');
    const active = new Set(getComparedList());
    const candidates = Object.values(state.store.users).filter(u =>
      u.username !== me.username &&
      !active.has(u.username) &&
      (!q || u.username.toLowerCase().includes(q) || (u.name || '').toLowerCase().includes(q))
    );
    if (!candidates.length) {
      drop.innerHTML = `<div class="suggestion-item" style="pointer-events:none;opacity:.75;"><span>${q ? `No registered account matches @${escapeHtml(q)}` : 'No other accounts registered on this device yet.'}</span></div>`;
      drop.classList.remove('hidden');
      return;
    }
    const html = candidates.slice(0, 6).map(u => `
      <button type="button" class="suggestion-item" data-pick-peer="${u.username}">
        <span class="sug-left">
          <i class="tt-dot" style="background:${u.color}"></i>
          <span>@${escapeHtml(u.username)}</span>
          <small class="muted">${escapeHtml(u.name || '')}</small>
        </span>
        <span class="text-cyan">+ Add</span>
      </button>
    `).join('');
    drop.innerHTML = html;
    drop.classList.remove('hidden');
  };

  drop.onclick = e => {
    const btn = e.target.closest('[data-pick-peer]');
    if (btn) addPeerToComparison(btn.dataset.pickPeer);
  };

  let cmpTimer;
  inp.addEventListener('input', () => {
    clearTimeout(cmpTimer);
    cmpTimer = setTimeout(updateDrop, 100);
  });
  inp.addEventListener('focus', updateDrop);
  inp.addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addPeerToComparison(inp.value);
    }
  });
  document.addEventListener('click', e => {
    if (!e.target.closest('.autocomplete-wrap')) drop.classList.add('hidden');
  });

  document.getElementById('compare-add-btn').addEventListener('click', () => addPeerToComparison(inp.value));
  document.getElementById('compare-add-all-btn').addEventListener('click', () => {
    const me = currentUser();
    if (!me) return;
    const allPeers = Object.keys(state.store.users).filter(u => u !== me.username);
    if (!allPeers.length) {
      showToast('No other registered accounts on this device yet.');
      return;
    }
    state.store.comparedByUser[me.username] = allPeers;
    saveStore(state.store);
    showToast(`Added ${allPeers.length} peer${allPeers.length === 1 ? '' : 's'} to the graph.`);
    renderCompareView();
  });
}

// ---- 5. PROFILE & SETTINGS ----
function renderProfileView() {
  const user = currentUser();
  if (!user) return;
  const s = getUserSummary(user, state.year);
  document.getElementById('prof-avatar').textContent = (user.name || user.username).charAt(0).toUpperCase();
  document.getElementById('prof-display-name').textContent = user.name || user.username;
  document.getElementById('prof-username').textContent = `@${user.username}`;
  document.getElementById('prof-email').textContent = user.email;
  document.getElementById('prof-goal-count').textContent = user.goals.length;
  document.getElementById('prof-total-checks').textContent = s.totalChecked.toLocaleString();
  document.getElementById('prof-best-streak').textContent = `${s.bestLongest}d`;
  document.getElementById('prof-name-input').value = user.name || '';

  const p = user.prefs || {};
  document.getElementById('pref-daily-reminder').checked = p.dailyReminder !== false;
  document.getElementById('pref-reminder-time').value = p.reminderTime || '21:00';
  document.getElementById('pref-weekly-digest').checked = p.weeklyDigest !== false;
  document.getElementById('pref-confetti').checked = p.confetti !== false;

  const isDark = (document.documentElement.getAttribute('data-theme') || 'dark') === 'dark';
  document.getElementById('prof-theme-btn').textContent = isDark ? 'Switch to Light (Alabaster)' : 'Switch to Dark (Obsidian)';
  renderBadgesGrid(document.getElementById('prof-badges'), s.bestLongest);
}

// ---- Year-End "Wrapped" Modal ----
function openWrappedModal() {
  const user = currentUser();
  if (!user) return;
  const s = getUserSummary(user, state.year);
  const peers = getComparedList().map((un, i) => ({
    username: un,
    pct: getUserSummary(state.store.users[un], state.year).overallPct,
  })).sort((a, b) => b.pct - a.pct);
  const rank = peers.findIndex(p => p.username === user.username) + 1;

  document.getElementById('wrapped-body').innerHTML = `
    <span class="wrapped-eyebrow">✨ ${state.year} Year-End Wrapped</span>
    <h2>@${escapeHtml(user.username)}</h2>
    <p>Every small checkbox added up to something remarkable this year.</p>
    <div class="wrapped-stats-grid">
      <div class="w-stat"><strong>${s.totalChecked.toLocaleString()}</strong><span>Total Boxes Checked</span></div>
      <div class="w-stat"><strong>${s.bestLongest} days</strong><span>Longest Unbroken Streak</span></div>
      <div class="w-stat"><strong>${s.topCategory}</strong><span>Top Category (${s.topCatPct}%)</span></div>
      <div class="w-stat"><strong>${s.bestMonth}</strong><span>Most Consistent Month (${s.bestMonthPct}%)</span></div>
      <div class="w-stat"><strong>${s.overallPct}%</strong><span>Overall Completion</span></div>
      <div class="w-stat"><strong>#${rank} / ${peers.length}</strong><span>Peer Comparison Rank</span></div>
    </div>
  `;
  openModal('wrapped-modal');
  launchConfetti();
}

// ---- CSV Export ----
function exportCSV() {
  const user = currentUser();
  if (!user) return;
  const rows = [['Goal Title', 'Category', 'Priority', 'Date', 'Completed', 'Active Streak', 'Longest Streak']];
  user.goals.forEach(g => {
    const st = computeGoalStreaks(g);
    const dates = Object.keys(g.checks || {}).filter(d => g.checks[d] && d.startsWith(`${state.year}-`)).sort();
    if (!dates.length) {
      rows.push([g.title, g.category, g.priority, '', 'No', st.active, st.longest]);
    } else {
      dates.forEach(d => rows.push([g.title, g.category, g.priority, d, 'Yes', st.active, st.longest]));
    }
  });
  const csv = rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `lumina-goals-${user.username}-${state.year}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
  showToast('📥 Downloaded CSV progress export!');
}

// ---- Modal Helpers ----
function openModal(id) { document.getElementById(id)?.classList.remove('hidden'); }
function closeModal(id) { document.getElementById(id)?.classList.add('hidden'); }

// ---- Global Event Wiring ----
function bindEvents() {
  // Route buttons
  document.body.addEventListener('click', e => {
    const routeBtn = e.target.closest('[data-route]');
    if (routeBtn) {
      navigate(routeBtn.dataset.route);
      return;
    }
    const actionBtn = e.target.closest('[data-action]');
    if (actionBtn) {
      const act = actionBtn.dataset.action;
      if (act === 'toggle-theme') toggleTheme();
      else if (act === 'logout') logout();
      else if (act === 'open-goal-modal') openGoalModal(null);
      else if (act === 'open-wrapped') openWrappedModal();
      else if (act === 'export-csv') exportCSV();
      else if (act === 'print-report') {
        if (state.route !== 'analytics') navigate('analytics');
        setTimeout(() => window.print(), 220);
      }
      return;
    }
    const closeBtn = e.target.closest('[data-close-modal]');
    if (closeBtn) {
      closeModal(closeBtn.dataset.closeModal);
      return;
    }
    if (e.target.classList.contains('modal-backdrop')) {
      e.target.classList.add('hidden');
    }
  });

  // Year switcher
  document.querySelectorAll('.year-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      state.year = Number(btn.dataset.year);
      renderCurrentView();
      showToast(`Switched view to ${state.year}`);
    });
  });

  // Notification popover
  const notifBtn = document.getElementById('notif-btn');
  const notifPop = document.getElementById('notif-popover');
  notifBtn.addEventListener('click', e => {
    e.stopPropagation();
    const opening = notifPop.classList.contains('hidden');
    if (opening) renderNotifications();
    notifPop.classList.toggle('hidden');
  });
  document.getElementById('mark-notifs-read').addEventListener('click', () => {
    document.getElementById('notif-dot').style.display = 'none';
    showToast('Notifications cleared');
  });
  document.addEventListener('click', e => {
    if (!e.target.closest('#notif-popover') && !e.target.closest('#notif-btn')) {
      notifPop.classList.add('hidden');
    }
  });

  // Quick-add goal form on Dashboard
  document.getElementById('quick-add-form').addEventListener('submit', e => {
    e.preventDefault();
    const user = currentUser();
    if (!user) return;
    const title = document.getElementById('quick-goal-title').value.trim();
    const category = document.getElementById('quick-goal-category').value;
    const priority = document.getElementById('quick-goal-priority').value;
    if (!title) return;
    user.goals.push({
      id: `g_${Date.now()}`, title, description: '', category, priority,
      createdAt: TODAY_ISO, milestones: [], checks: {},
    });
    saveStore(state.store);
    e.target.reset();
    showToast(`🚀 Added "${title}"!`);
    renderCurrentView();
  });

  // Goal CRUD Modal Form
  document.getElementById('goal-form').addEventListener('submit', saveGoalFromModal);

  // Goals View Filters (debounced search for buttery typing)
  let searchTimer;
  document.getElementById('goals-search').addEventListener('input', e => {
    state.filters.search = e.target.value;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(renderGoalsView, 110);
  });
  document.getElementById('goals-filter-category').addEventListener('change', e => { state.filters.category = e.target.value; renderGoalsView(); });
  document.getElementById('goals-filter-priority').addEventListener('change', e => { state.filters.priority = e.target.value; renderGoalsView(); });
  document.getElementById('goals-sort').addEventListener('change', e => { state.filters.sort = e.target.value; renderGoalsView(); });
  document.getElementById('jump-today-btn').addEventListener('click', jumpToTodayInGrid);

  // Timeframe toggles
  document.querySelectorAll('#analytics-timeframe .seg-btn').forEach(btn => {
    btn.addEventListener('click', () => { state.analyticsTF = btn.dataset.tf; renderAnalyticsView(); });
  });
  document.querySelectorAll('#compare-timeframe .seg-btn').forEach(btn => {
    btn.addEventListener('click', () => { state.compareTF = btn.dataset.tf; renderCompareView(); });
  });

  // Profile saves
  document.getElementById('prof-save-name-btn').addEventListener('click', () => {
    const user = currentUser();
    const val = document.getElementById('prof-name-input').value.trim();
    if (user && val) {
      user.name = val;
      saveStore(state.store);
      syncChrome();
      renderProfileView();
      showToast('✨ Display name updated!');
    }
  });
  const savePrefs = () => {
    const user = currentUser();
    if (!user) return;
    user.prefs = {
      dailyReminder: document.getElementById('pref-daily-reminder').checked,
      reminderTime: document.getElementById('pref-reminder-time').value,
      weeklyDigest: document.getElementById('pref-weekly-digest').checked,
      confetti: document.getElementById('pref-confetti').checked,
    };
    saveStore(state.store);
    renderNotifications();
    showToast('Preferences saved');
  };
  ['pref-daily-reminder', 'pref-reminder-time', 'pref-weekly-digest', 'pref-confetti'].forEach(id => {
    document.getElementById(id).addEventListener('change', savePrefs);
  });

  initCompareSearch();

  // Smooth chart redraw on resize
  let resizeTimer;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (!currentUser()) return;
      if (state.route === 'dashboard') renderDashboardSparkline();
      if (state.route === 'analytics') renderAnalyticsView();
      if (state.route === 'compare') renderCompareView();
    }, 180);
  }, { passive: true });
}

// ---- PWA Install Prompt & Offline Service Worker ----
let deferredInstallPrompt = null;
window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  deferredInstallPrompt = e;
  const btn = document.getElementById('install-app-btn');
  if (btn) btn.classList.remove('hidden');
});

// ---- Boot ----
document.addEventListener('DOMContentLoaded', () => {
  const savedTheme = localStorage.getItem(THEME_KEY) || 'dark';
  applyTheme(savedTheme);
  initAuthUI();
  bindEvents();

  const installBtn = document.getElementById('install-app-btn');
  if (installBtn) {
    installBtn.addEventListener('click', async () => {
      if (!deferredInstallPrompt) return;
      deferredInstallPrompt.prompt();
      const res = await deferredInstallPrompt.userChoice;
      deferredInstallPrompt = null;
      installBtn.classList.add('hidden');
      if (res && res.outcome === 'accepted') showToast('Lumina installed to your device!');
    });
  }

  // Register offline Service Worker only on HTTP/HTTPS (skip silently on file://)
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.protocol === 'http:')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  if (state.username && state.store.users[state.username]) {
    showApp();
  } else {
    document.getElementById('auth-view').classList.remove('hidden');
    document.getElementById('app-shell').classList.add('hidden');
  }
});
