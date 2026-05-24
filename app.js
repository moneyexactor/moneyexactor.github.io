/* ==========================================================================
   Cadence — Habit Tracker
   Vanilla JS app, persistent via localStorage
   ========================================================================== */

(() => {
  'use strict';

  // -------------------- Constants --------------------
  const STORAGE_KEY = 'cadence.v1';
  const COLORS = [
    '#6366f1', '#8b5cf6', '#ec4899', '#ef4444',
    '#f59e0b', '#10b981', '#14b8a6', '#06b6d4',
    '#3b82f6', '#a855f7', '#f43f5e', '#84cc16',
    '#22c55e', '#0ea5e9', '#eab308', '#f97316',
  ];
  const DEFAULT_ICONS = ['✅','📖','🏃','💧','🧘','💪','🍎','✍️','🎯','🌱','😴','🎨'];
  const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const MONTH_NAMES = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

  // -------------------- State --------------------
  /**
   * @typedef {Object} Habit
   * @property {string} id
   * @property {string} name
   * @property {string} icon
   * @property {string} color
   * @property {'daily' | 'weekly'} frequency
   * @property {number} target  // for weekly: days per week (1-7); for daily: 7
   * @property {string} notes
   * @property {string} createdAt  // ISO date
   * @property {Object<string, boolean>} log  // { 'YYYY-MM-DD': true }
   */
  const state = {
    habits: [],
    settings: { theme: 'dark', weekStart: 1, themeMode: 'dark' },
  };

  // -------------------- Persistence --------------------
  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.habits)) state.habits = parsed.habits;
      if (parsed && parsed.settings) state.settings = { ...state.settings, ...parsed.settings };
    } catch (err) {
      console.warn('Failed to load state:', err);
    }
  }
  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ habits: state.habits, settings: state.settings }));
    } catch (err) {
      console.warn('Failed to save state:', err);
    }
  }

  // -------------------- Date helpers --------------------
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function ymd(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
  function fromYmd(s) {
    const [y, m, d] = s.split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  function today() {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  }
  function addDays(d, n) {
    const r = new Date(d);
    r.setDate(r.getDate() + n);
    return r;
  }
  function startOfWeek(d, weekStart = 1) {
    const r = new Date(d);
    r.setHours(0, 0, 0, 0);
    const diff = (r.getDay() - weekStart + 7) % 7;
    r.setDate(r.getDate() - diff);
    return r;
  }
  function daysBetween(a, b) {
    return Math.round((b - a) / (1000 * 60 * 60 * 24));
  }

  // -------------------- Habit logic --------------------
  function newId() {
    return 'h_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  }

  function getHabit(id) {
    return state.habits.find(h => h.id === id);
  }

  function isDoneOn(habit, dateKey) {
    return !!habit.log[dateKey];
  }

  function toggleHabit(id, dateKey) {
    const h = getHabit(id);
    if (!h) return;
    if (h.log[dateKey]) delete h.log[dateKey];
    else h.log[dateKey] = true;
    save();
  }

  /**
   * Current daily streak — number of consecutive days ending today (or yesterday)
   * where the habit was completed. For 'weekly' habits, current streak counts
   * consecutive weeks meeting the target (counting back from current week).
   */
  function currentStreak(h) {
    if (h.frequency === 'weekly') {
      const ws = state.settings.weekStart;
      let cursor = startOfWeek(today(), ws);
      let streak = 0;
      // current week counts only if target met
      while (true) {
        let count = 0;
        for (let i = 0; i < 7; i++) {
          if (h.log[ymd(addDays(cursor, i))]) count++;
        }
        if (count >= h.target) {
          streak++;
          cursor = addDays(cursor, -7);
        } else {
          // current week not yet met -> still count past streak; if streak===0 try previous
          if (streak === 0) {
            cursor = addDays(cursor, -7);
            // check previous; if not met, streak remains 0
            let count2 = 0;
            for (let i = 0; i < 7; i++) {
              if (h.log[ymd(addDays(cursor, i))]) count2++;
            }
            if (count2 >= h.target) {
              // start counting from the previous week
              streak = 1;
              cursor = addDays(cursor, -7);
              continue;
            }
          }
          break;
        }
      }
      return streak;
    }

    // daily
    let cursor = today();
    let streak = 0;
    if (!h.log[ymd(cursor)]) cursor = addDays(cursor, -1); // grace for today
    while (h.log[ymd(cursor)]) {
      streak++;
      cursor = addDays(cursor, -1);
    }
    return streak;
  }

  function longestStreak(h) {
    const dates = Object.keys(h.log).filter(k => h.log[k]).sort();
    if (!dates.length) return 0;
    let best = 1, run = 1;
    for (let i = 1; i < dates.length; i++) {
      const prev = fromYmd(dates[i - 1]);
      const curr = fromYmd(dates[i]);
      if (daysBetween(prev, curr) === 1) {
        run++;
        if (run > best) best = run;
      } else {
        run = 1;
      }
    }
    return best;
  }

  function completionsCount(h) {
    return Object.values(h.log).filter(Boolean).length;
  }

  function completionRate(h, days = 30) {
    const start = addDays(today(), -(days - 1));
    let done = 0;
    for (let i = 0; i < days; i++) {
      if (h.log[ymd(addDays(start, i))]) done++;
    }
    return Math.round((done / days) * 100);
  }

  function weekDoneCount(h, weekStartDate) {
    let count = 0;
    for (let i = 0; i < 7; i++) {
      if (h.log[ymd(addDays(weekStartDate, i))]) count++;
    }
    return count;
  }

  // -------------------- Rendering --------------------
  const $ = sel => document.querySelector(sel);
  const $$ = sel => Array.from(document.querySelectorAll(sel));

  function setView(name) {
    $$('.view').forEach(v => v.classList.toggle('active', v.dataset.view === name));
    $$('.nav-item').forEach(n => {
      const active = n.dataset.view === name;
      n.classList.toggle('active', active);
      n.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    const titles = {
      today: { t: 'Today', s: formatDate(new Date()) },
      habits: { t: 'Habits', s: `${state.habits.length} ${state.habits.length === 1 ? 'habit' : 'habits'} tracked` },
      stats: { t: 'Statistics', s: 'Visualize your consistency' },
      settings: { t: 'Settings', s: 'Preferences and data' },
    };
    $('#pageTitle').textContent = titles[name].t;
    $('#pageSub').textContent = titles[name].s;
    closeSidebar();
    if (name === 'stats') renderStats();
    if (name === 'habits') renderHabitsView();
    if (name === 'today') renderToday();
  }

  function formatDate(d) {
    return d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  }

  // ----- Today -----
  function renderToday() {
    renderSummary();
    renderWeekStrip();
    renderTodayList();
  }

  function renderSummary() {
    const todayKey = ymd(today());
    const totalDue = state.habits.length;
    const doneToday = state.habits.filter(h => h.log[todayKey]).length;

    $('#todayProgressLabel').textContent = `${doneToday} / ${totalDue}`;
    const pct = totalDue ? (doneToday / totalDue) * 100 : 0;
    $('#todayProgressBar').style.width = pct + '%';

    const streaks = state.habits.map(h => currentStreak(h));
    const activeStreaks = streaks.filter(s => s > 0).length;
    $('#activeStreaks').textContent = activeStreaks;
    const longestActive = Math.max(0, ...streaks);
    $('#activeStreaksFoot').textContent = longestActive
      ? `Longest active: ${longestActive} ${longestActive === 1 ? 'day' : 'days'}`
      : 'No streaks yet';

    // week rate (last 7 days, average across habits)
    let weekRate = 0;
    if (state.habits.length) {
      let total = 0;
      for (const h of state.habits) {
        let done = 0;
        for (let i = 0; i < 7; i++) {
          if (h.log[ymd(addDays(today(), -i))]) done++;
        }
        total += done / 7;
      }
      weekRate = Math.round((total / state.habits.length) * 100);
    }
    $('#weekRate').textContent = weekRate + '%';

    const best = Math.max(0, ...state.habits.map(longestStreak));
    $('#bestStreak').textContent = best;
    $('#bestStreakFoot').textContent = best === 1 ? 'day' : 'days';
  }

  function renderWeekStrip() {
    const ws = state.settings.weekStart;
    const start = startOfWeek(today(), ws);
    const todayKey = ymd(today());
    const strip = $('#weekStrip');
    strip.innerHTML = '';
    for (let i = 0; i < 7; i++) {
      const d = addDays(start, i);
      const k = ymd(d);
      const isToday = k === todayKey;
      const totalDue = state.habits.length;
      const done = state.habits.filter(h => h.log[k]).length;
      const allDone = totalDue > 0 && done === totalDue;
      const cell = document.createElement('div');
      cell.className = 'weekstrip-day' + (isToday ? ' today' : '') + (allDone ? ' done' : '');
      cell.innerHTML = `
        <span>${DAY_NAMES[d.getDay()]}</span>
        <span class="d-num">${d.getDate()}</span>
        <span class="dot" title="${done}/${totalDue} completed"></span>
      `;
      strip.appendChild(cell);
    }
  }

  function renderTodayList() {
    const list = $('#todayList');
    const empty = $('#todayEmpty');
    list.innerHTML = '';
    if (!state.habits.length) {
      empty.hidden = false;
      list.hidden = true;
      return;
    }
    empty.hidden = true;
    list.hidden = false;

    const todayKey = ymd(today());
    const ws = state.settings.weekStart;
    const wsDate = startOfWeek(today(), ws);

    for (const h of state.habits) {
      const done = !!h.log[todayKey];
      const streak = currentStreak(h);
      const weekDone = weekDoneCount(h, wsDate);
      const target = h.frequency === 'weekly' ? h.target : 7;

      const row = document.createElement('div');
      row.className = 'habit-row' + (done ? ' done' : '');
      row.style.setProperty('--habit-color', h.color);
      row.innerHTML = `
        <div class="habit-icon">${escapeHTML(h.icon || '✅')}</div>
        <div class="habit-meta">
          <div class="habit-name">${escapeHTML(h.name)}</div>
          <div class="habit-sub">
            <span class="pill">${h.frequency === 'weekly' ? `${weekDone}/${h.target} this week` : 'Daily'}</span>
            ${streak > 0 ? `<span class="streak">🔥 ${streak} ${streak === 1 ? 'day' : 'days'}</span>` : ''}
          </div>
        </div>
        <div class="habit-week"></div>
        <button class="check-btn" aria-label="Mark complete" aria-pressed="${done}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5L20 7"/></svg>
        </button>
      `;
      // mini week
      const weekEl = row.querySelector('.habit-week');
      for (let i = 0; i < 7; i++) {
        const dd = addDays(wsDate, i);
        const dk = ymd(dd);
        const cell = document.createElement('span');
        cell.className = 'd' + (h.log[dk] ? ' done' : '') + (dk === todayKey ? ' today' : '');
        cell.title = `${dd.toLocaleDateString()}${h.log[dk] ? ' ✓' : ''}`;
        weekEl.appendChild(cell);
      }
      // check toggle
      row.querySelector('.check-btn').addEventListener('click', (e) => {
        e.stopPropagation();
        toggleHabit(h.id, todayKey);
        renderToday();
      });
      // open editor on row click
      row.addEventListener('click', () => openHabitModal(h.id));
      list.appendChild(row);

      // touch target hint - but use silently
      void target;
    }
  }

  // ----- Habits view -----
  function renderHabitsView() {
    const grid = $('#habitGrid');
    const empty = $('#habitsEmpty');
    grid.innerHTML = '';
    if (!state.habits.length) {
      empty.hidden = false;
      grid.hidden = true;
      return;
    }
    empty.hidden = true;
    grid.hidden = false;
    for (const h of state.habits) {
      const card = document.createElement('div');
      card.className = 'habit-card';
      card.style.setProperty('--habit-color', h.color);
      const total = completionsCount(h);
      const cur = currentStreak(h);
      const best = longestStreak(h);
      card.innerHTML = `
        <div class="habit-card-head">
          <div class="habit-icon">${escapeHTML(h.icon || '✅')}</div>
          <div class="habit-meta">
            <div class="habit-name">${escapeHTML(h.name)}</div>
            <div class="habit-sub"><span class="pill">${h.frequency === 'weekly' ? `${h.target}× / week` : 'Daily'}</span></div>
          </div>
        </div>
        ${h.notes ? `<div class="muted" style="font-size:13px">${escapeHTML(h.notes)}</div>` : ''}
        <div class="habit-card-stats">
          <div class="stat-pill"><div class="v">${cur}</div><div class="l">Current</div></div>
          <div class="stat-pill"><div class="v">${best}</div><div class="l">Longest</div></div>
          <div class="stat-pill"><div class="v">${total}</div><div class="l">Total</div></div>
        </div>
      `;
      card.addEventListener('click', () => openHabitModal(h.id));
      grid.appendChild(card);
    }
  }

  // ----- Stats -----
  function renderStats() {
    const select = $('#heatmapSelect');
    const prev = select.value;
    select.innerHTML = '<option value="__all__">All habits</option>' +
      state.habits.map(h => `<option value="${h.id}">${escapeHTML(h.icon || '')} ${escapeHTML(h.name)}</option>`).join('');
    if (state.habits.find(h => h.id === prev)) select.value = prev;
    select.onchange = () => renderHeatmapAndCards(select.value);
    renderHeatmapAndCards(select.value || '__all__');
  }

  function renderHeatmapAndCards(filter) {
    renderHeatmap(filter);
    renderStatsGrid();
    const titleEl = $('#heatmapTitle');
    if (filter === '__all__') {
      titleEl.textContent = 'All habits';
    } else {
      const h = getHabit(filter);
      titleEl.textContent = h ? `${h.icon || ''} ${h.name}` : 'All habits';
    }
  }

  function renderHeatmap(filter) {
    const heatmap = $('#heatmap');
    const monthsEl = $('#heatmapMonths');
    heatmap.innerHTML = '';
    monthsEl.innerHTML = '';

    const ws = state.settings.weekStart;
    const end = today();
    // start: 52 weeks back, aligned to weekStart
    const start = startOfWeek(addDays(end, -7 * 52 + 1), ws);

    // For each day from start to end, place into grid (column-major, 7 rows)
    const totalDays = daysBetween(start, end) + 1;

    const habits = filter === '__all__' ? state.habits : state.habits.filter(h => h.id === filter);
    // max value for scaling
    let max = 1;
    if (filter !== '__all__') max = 1;
    else max = Math.max(1, habits.length);

    let lastMonth = -1;
    const monthCols = []; // store first column index per month label

    // Compute column count
    const firstCol = 0;
    let week = 0;

    for (let i = 0; i < totalDays; i++) {
      const d = addDays(start, i);
      const col = Math.floor(i / 7);
      const row = i % 7;
      const k = ymd(d);

      // Track month labels: when month changes at row 0
      if (row === 0) {
        const m = d.getMonth();
        if (m !== lastMonth) {
          monthCols.push({ col, label: MONTH_NAMES[m] });
          lastMonth = m;
        }
      }

      const cell = document.createElement('div');
      cell.className = 'cell';
      let count = 0;
      for (const h of habits) if (h.log[k]) count++;
      let level = 0;
      if (count > 0) {
        const ratio = count / max;
        if (ratio <= 0.25) level = 1;
        else if (ratio <= 0.5) level = 2;
        else if (ratio <= 0.75) level = 3;
        else level = 4;
      }
      cell.classList.add('l' + level);
      const dayName = d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
      cell.title = filter === '__all__'
        ? `${dayName} — ${count}/${habits.length} completed`
        : `${dayName} — ${count ? '✓ Done' : 'Not done'}`;
      cell.style.gridRow = (row + 1) + ' / span 1';
      cell.style.gridColumn = (col + 1) + ' / span 1';
      heatmap.appendChild(cell);
      week = col;
    }

    // Build month-labels row over heatmap columns
    const totalCols = week + 1;
    monthsEl.style.gridTemplateColumns = `repeat(${totalCols}, 14px)`;
    monthsEl.style.columnGap = '3px';
    monthsEl.style.display = 'grid';
    monthsEl.style.paddingLeft = '32px';

    // Place month labels at their column
    for (let c = 0; c < totalCols; c++) {
      const span = document.createElement('span');
      const m = monthCols.find(x => x.col === c);
      if (m) span.textContent = m.label;
      span.style.gridColumn = `${c + 1} / span 3`;
      monthsEl.appendChild(span);
    }

    // Set heatmap grid columns explicitly
    heatmap.style.gridTemplateColumns = `repeat(${totalCols}, 14px)`;

    // Subtitle
    let total = 0;
    for (const h of habits) total += Object.values(h.log).filter(Boolean).length;
    $('#heatmapSubtitle').textContent = `${total} completion${total === 1 ? '' : 's'} in the last year`;
    void firstCol;
  }

  function renderStatsGrid() {
    const grid = $('#statsGrid');
    grid.innerHTML = '';
    if (!state.habits.length) {
      grid.innerHTML = `<p class="muted" style="padding:24px;text-align:center">No habits to summarize. Create one to begin tracking.</p>`;
      return;
    }
    for (const h of state.habits) {
      const card = document.createElement('div');
      card.className = 'stats-card';
      card.style.setProperty('--habit-color', h.color);
      const cur = currentStreak(h);
      const best = longestStreak(h);
      const rate30 = completionRate(h, 30);

      card.innerHTML = `
        <div class="stats-card-head">
          <div class="habit-icon">${escapeHTML(h.icon || '✅')}</div>
          <div>
            <div class="habit-name" style="font-weight:600">${escapeHTML(h.name)}</div>
            <div class="muted" style="font-size:12px">${h.frequency === 'weekly' ? `${h.target}× / week` : 'Daily'}</div>
          </div>
        </div>
        <div class="grid3">
          <div class="stat-pill"><div class="v">${cur}</div><div class="l">Current</div></div>
          <div class="stat-pill"><div class="v">${best}</div><div class="l">Longest</div></div>
          <div class="stat-pill"><div class="v">${rate30}%</div><div class="l">30-day rate</div></div>
        </div>
        <div class="bars" aria-label="Last 30 days"></div>
        <div class="bars-foot"><span>30 days ago</span><span>Today</span></div>
      `;
      const bars = card.querySelector('.bars');
      for (let i = 29; i >= 0; i--) {
        const k = ymd(addDays(today(), -i));
        const bar = document.createElement('div');
        bar.className = 'bar' + (h.log[k] ? ' done' : '');
        bar.style.height = h.log[k] ? '100%' : '20%';
        bar.title = `${k}${h.log[k] ? ' ✓' : ''}`;
        bars.appendChild(bar);
      }
      grid.appendChild(card);
    }
  }

  // -------------------- Modal --------------------
  let editingId = null;
  let pendingColor = COLORS[0];
  let pendingFreq = 'daily';

  function openHabitModal(id = null) {
    editingId = id;
    const m = $('#habitModal');
    m.classList.add('open');
    m.setAttribute('aria-hidden', 'false');

    if (id) {
      const h = getHabit(id);
      $('#modalTitle').textContent = 'Edit habit';
      $('#habitId').value = id;
      $('#habitName').value = h.name;
      $('#habitIcon').value = h.icon || '';
      $('#habitNotes').value = h.notes || '';
      $('#habitTarget').value = h.target || 5;
      pendingColor = h.color || COLORS[0];
      pendingFreq = h.frequency || 'daily';
      $('#deleteHabitBtn').hidden = false;
    } else {
      $('#modalTitle').textContent = 'New habit';
      $('#habitId').value = '';
      $('#habitName').value = '';
      $('#habitIcon').value = DEFAULT_ICONS[Math.floor(Math.random() * DEFAULT_ICONS.length)];
      $('#habitNotes').value = '';
      $('#habitTarget').value = 5;
      pendingColor = COLORS[Math.floor(Math.random() * COLORS.length)];
      pendingFreq = 'daily';
      $('#deleteHabitBtn').hidden = true;
    }
    renderColorGrid();
    renderFreqButtons();
    setTimeout(() => $('#habitName').focus(), 50);
  }

  function closeModal(modal) {
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden', 'true');
  }

  function renderColorGrid() {
    const grid = $('#colorGrid');
    grid.innerHTML = '';
    for (const c of COLORS) {
      const sw = document.createElement('button');
      sw.type = 'button';
      sw.className = 'color-swatch' + (c === pendingColor ? ' active' : '');
      sw.style.background = c;
      sw.setAttribute('role', 'radio');
      sw.setAttribute('aria-label', c);
      sw.addEventListener('click', () => {
        pendingColor = c;
        renderColorGrid();
      });
      grid.appendChild(sw);
    }
  }

  function renderFreqButtons() {
    $$('.seg-block button').forEach(b => {
      const active = b.dataset.freq === pendingFreq;
      b.classList.toggle('active', active);
      b.setAttribute('aria-checked', active ? 'true' : 'false');
    });
    $('#freqDetail').classList.toggle('hidden', pendingFreq !== 'weekly');
  }

  function saveHabitFromForm() {
    const id = $('#habitId').value || newId();
    const name = $('#habitName').value.trim();
    if (!name) {
      $('#habitName').focus();
      return false;
    }
    const icon = $('#habitIcon').value.trim() || '✅';
    const notes = $('#habitNotes').value.trim();
    const target = pendingFreq === 'weekly' ? clamp(parseInt($('#habitTarget').value, 10) || 5, 1, 7) : 7;

    let h = getHabit(id);
    if (h) {
      h.name = name;
      h.icon = icon;
      h.notes = notes;
      h.color = pendingColor;
      h.frequency = pendingFreq;
      h.target = target;
    } else {
      h = {
        id,
        name,
        icon,
        color: pendingColor,
        frequency: pendingFreq,
        target,
        notes,
        createdAt: new Date().toISOString(),
        log: {},
      };
      state.habits.push(h);
    }
    save();
    refreshAll();
    return true;
  }

  function deleteHabit(id) {
    state.habits = state.habits.filter(h => h.id !== id);
    save();
    refreshAll();
  }

  function refreshAll() {
    const active = $$('.view').find(v => v.classList.contains('active'));
    const view = active ? active.dataset.view : 'today';
    setView(view);
  }

  // -------------------- Confirm dialog --------------------
  function confirmAction(message, title = 'Are you sure?') {
    return new Promise(resolve => {
      const m = $('#confirmModal');
      $('#confirmTitle').textContent = title;
      $('#confirmMessage').textContent = message;
      m.classList.add('open');
      m.setAttribute('aria-hidden', 'false');
      const ok = $('#confirmOk');
      const onOk = () => { cleanup(); resolve(true); };
      const onClose = () => { cleanup(); resolve(false); };
      function cleanup() {
        ok.removeEventListener('click', onOk);
        m.removeEventListener('click', onBack);
        closeModal(m);
      }
      function onBack(e) {
        if (e.target.matches('[data-close], .modal-backdrop')) onClose();
      }
      ok.addEventListener('click', onOk);
      m.addEventListener('click', onBack);
    });
  }

  // -------------------- Helpers --------------------
  function escapeHTML(s) {
    return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function clamp(n, lo, hi) { return Math.min(Math.max(n, lo), hi); }

  function showToast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => t.classList.remove('show'), 2200);
  }

  // -------------------- Theme --------------------
  function applyTheme() {
    const mode = state.settings.themeMode || 'dark';
    let theme = mode;
    if (mode === 'system') {
      theme = window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
    }
    document.documentElement.dataset.theme = theme;
    state.settings.theme = theme;
    $$('[data-theme-set]').forEach(b => b.classList.toggle('active', b.dataset.themeSet === mode));
    $$('[data-week-start]').forEach(b => b.classList.toggle('active', String(state.settings.weekStart) === b.dataset.weekStart));
  }

  function toggleTheme() {
    state.settings.themeMode = state.settings.themeMode === 'dark' ? 'light' : 'dark';
    applyTheme();
    save();
  }

  // -------------------- Sidebar (mobile) --------------------
  let sidebarOverlay = null;
  function openSidebar() {
    $('.sidebar').classList.add('open');
    if (!sidebarOverlay) {
      sidebarOverlay = document.createElement('div');
      sidebarOverlay.className = 'sidebar-overlay';
      sidebarOverlay.addEventListener('click', closeSidebar);
      document.body.appendChild(sidebarOverlay);
    }
    sidebarOverlay.classList.add('open');
  }
  function closeSidebar() {
    $('.sidebar').classList.remove('open');
    if (sidebarOverlay) sidebarOverlay.classList.remove('open');
  }

  // -------------------- Import / Export --------------------
  function exportData() {
    const data = JSON.stringify({ habits: state.habits, settings: state.settings, exportedAt: new Date().toISOString() }, null, 2);
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cadence-${ymd(today())}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('Exported');
  }

  function importData(file) {
    const reader = new FileReader();
    reader.onload = async e => {
      try {
        const parsed = JSON.parse(e.target.result);
        if (!parsed || !Array.isArray(parsed.habits)) throw new Error('Invalid file');
        const ok = await confirmAction(`Replace your current data with ${parsed.habits.length} imported habits?`, 'Import data');
        if (!ok) return;
        state.habits = parsed.habits;
        if (parsed.settings) state.settings = { ...state.settings, ...parsed.settings };
        save();
        applyTheme();
        refreshAll();
        showToast('Imported successfully');
      } catch (err) {
        showToast('Import failed: ' + err.message);
      }
    };
    reader.readAsText(file);
  }

  // -------------------- Wiring --------------------
  function bind() {
    // Nav
    $$('.nav-item').forEach(n => n.addEventListener('click', () => setView(n.dataset.view)));

    // New habit
    $('#newHabitBtn').addEventListener('click', () => openHabitModal(null));
    document.addEventListener('click', e => {
      if (e.target.closest('[data-action="new-habit"]')) openHabitModal(null);
    });

    // Modal close
    $$('#habitModal [data-close], #habitModal .modal-backdrop').forEach(el => {
      el.addEventListener('click', () => closeModal($('#habitModal')));
    });

    // Form submit
    $('#habitForm').addEventListener('submit', e => {
      e.preventDefault();
      if (saveHabitFromForm()) {
        closeModal($('#habitModal'));
        showToast(editingId ? 'Habit updated' : 'Habit created');
      }
    });

    // Delete
    $('#deleteHabitBtn').addEventListener('click', async () => {
      const id = $('#habitId').value;
      if (!id) return;
      const ok = await confirmAction('This will permanently remove the habit and its history.', 'Delete habit?');
      if (ok) {
        deleteHabit(id);
        closeModal($('#habitModal'));
        showToast('Habit deleted');
      }
    });

    // Frequency seg
    $$('.seg-block button').forEach(b => {
      b.addEventListener('click', () => {
        pendingFreq = b.dataset.freq;
        renderFreqButtons();
      });
    });

    // Theme toggle (sidebar)
    $('#themeToggle').addEventListener('click', toggleTheme);

    // Theme seg buttons (settings)
    $$('[data-theme-set]').forEach(b => {
      b.addEventListener('click', () => {
        state.settings.themeMode = b.dataset.themeSet;
        applyTheme();
        save();
      });
    });

    // Week start
    $$('[data-week-start]').forEach(b => {
      b.addEventListener('click', () => {
        state.settings.weekStart = parseInt(b.dataset.weekStart, 10);
        applyTheme();
        save();
        refreshAll();
      });
    });

    // Export / Import / Reset
    $('#exportBtn').addEventListener('click', exportData);
    $('#importBtn').addEventListener('click', () => $('#importFile').click());
    $('#importFile').addEventListener('change', e => {
      const f = e.target.files[0];
      if (f) importData(f);
      e.target.value = '';
    });
    $('#resetBtn').addEventListener('click', async () => {
      const ok = await confirmAction('Erase all habits and history? This cannot be undone.', 'Erase all data?');
      if (ok) {
        state.habits = [];
        save();
        refreshAll();
        showToast('All data erased');
      }
    });

    // Sidebar mobile
    $('#menuBtn').addEventListener('click', openSidebar);

    // Keyboard shortcuts
    document.addEventListener('keydown', e => {
      if (e.target.matches('input, textarea, select')) return;
      if (e.key === 'Escape') {
        $$('.modal.open').forEach(m => closeModal(m));
        closeSidebar();
      }
      if (e.key === 'n' || e.key === 'N') { e.preventDefault(); openHabitModal(null); }
      if (e.key === 't' || e.key === 'T') { e.preventDefault(); toggleTheme(); save(); }
      if (e.key >= '1' && e.key <= '4') {
        const order = ['today', 'habits', 'stats', 'settings'];
        setView(order[parseInt(e.key, 10) - 1]);
      }
    });

    // Confirm modal close handlers (backdrop)
    const cm = $('#confirmModal');
    cm.querySelectorAll('[data-close], .modal-backdrop').forEach(el => {
      el.addEventListener('click', () => closeModal(cm));
    });

    // System theme listener
    if (window.matchMedia) {
      window.matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => {
        if (state.settings.themeMode === 'system') applyTheme();
      });
    }
  }

  // -------------------- Onboarding --------------------
  function seedIfFirstRun() {
    const seeded = localStorage.getItem(STORAGE_KEY + '.seeded');
    if (seeded) return;
    if (state.habits.length === 0) {
      // Add a sample habit so the UI isn't empty on first visit
      state.habits.push({
        id: newId(),
        name: 'Move for 30 minutes',
        icon: '🏃',
        color: '#10b981',
        frequency: 'weekly',
        target: 5,
        notes: 'Walk, run, or workout — anything that gets the blood flowing.',
        createdAt: new Date().toISOString(),
        log: {},
      });
      state.habits.push({
        id: newId(),
        name: 'Read',
        icon: '📖',
        color: '#6366f1',
        frequency: 'daily',
        target: 7,
        notes: '',
        createdAt: new Date().toISOString(),
        log: {},
      });
      save();
    }
    localStorage.setItem(STORAGE_KEY + '.seeded', '1');
  }

  // -------------------- Init --------------------
  function init() {
    load();
    seedIfFirstRun();
    applyTheme();
    bind();
    setView('today');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
