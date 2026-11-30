// -------------------------------------------------------------------------------
// TASK PROGRESS TAB
// Shows how many tasks are done (today / this week), overdue / upcoming counters,
// and a filterable task list grouped into Overdue, Today, This week, Later, Completed.
//
// Uses the shared `events` object from calendartest.js.
// A task counts as finished when its `done` field is true.
// -------------------------------------------------------------------------------

// Current filter choices
const tpFilters = {
  status: 'all',      // all | overdue | today | week | later | completed
  priority: 'all',    // all | low | mid | high
  difficulty: 'all'   // all | easy | medium | hard
};

// Section titles, in the order they are shown
const TP_GROUPS = [
  { id: 'overdue',   label: 'Overdue' },
  { id: 'today',     label: 'Today' },
  { id: 'week',      label: 'This week' },
  { id: 'later',     label: 'Later' },
  { id: 'completed', label: 'Completed' }
];

// -------------------------------------------------------------------------------
// MARK A TASK AS DONE / NOT DONE (also used by the calendar's event list)
// -------------------------------------------------------------------------------
function toggleTaskDone(key, index) {
  const ev = events[key] && events[key][index];
  if (!ev) return;
  ev.done = !ev.done;
  ev.completedAt = ev.done ? Date.now() : null;
  render(); // redraws the calendar, and (see bottom of file) the progress tab
}

// -------------------------------------------------------------------------------
// HELPERS
// -------------------------------------------------------------------------------

// Turn "2026-11-30" into a Date at midnight
function tpKeyToDate(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

// Today at midnight
function tpToday() {
  const n = new Date();
  return new Date(n.getFullYear(), n.getMonth(), n.getDate());
}

// Make text safe to put inside HTML (titles are typed by the user)
function tpEscape(text) {
  const div = document.createElement('div');
  div.textContent = text == null ? '' : String(text);
  return div.innerHTML;
}

function tpCapitalize(s) {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
}

// Collect every task from the calendar into one flat list
function tpAllTasks() {
  const today = tpToday();
  const weekEnd = new Date(today);
  weekEnd.setDate(today.getDate() + (6 - today.getDay())); // Saturday of this week

  const list = [];
  Object.keys(events).forEach(key => {
    const date = tpKeyToDate(key);
    (events[key] || []).forEach((ev, index) => {
      let group;
      if (ev.done)                 group = 'completed';
      else if (date < today)       group = 'overdue';
      else if (+date === +today)   group = 'today';
      else if (date <= weekEnd)    group = 'week';
      else                         group = 'later';

      list.push({ ev, key, index, date, group });
    });
  });

  // Sort by date, then start time
  list.sort((a, b) => a.date - b.date || String(a.ev.timeStart || '').localeCompare(String(b.ev.timeStart || '')));
  return list;
}

// -------------------------------------------------------------------------------
// SUMMARY: progress rings + counters
// -------------------------------------------------------------------------------

// Builds an SVG progress ring
function tpRing(done, total, label) {
  const pct = total ? Math.round(done / total * 100) : 0;
  const r = 34;
  const circ = 2 * Math.PI * r;
  const offset = circ * (1 - pct / 100);
  return `
    <div class="tp-card tp-ring-card">
      <svg class="tp-ring" viewBox="0 0 80 80" aria-hidden="true">
        <circle class="tp-ring-track" cx="40" cy="40" r="${r}"></circle>
        <circle class="tp-ring-fill" cx="40" cy="40" r="${r}"
                stroke-dasharray="${circ.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}"></circle>
        <text x="40" y="45" text-anchor="middle" class="tp-ring-text">${pct}%</text>
      </svg>
      <div>
        <div class="tp-card-label">${label}</div>
        <div class="tp-card-value">${done} / ${total}</div>
        <div class="tp-card-sub">tasks done</div>
      </div>
    </div>`;
}

function tpCounter(value, label, kind) {
  return `
    <div class="tp-card tp-counter ${kind}">
      <div class="tp-counter-value">${value}</div>
      <div class="tp-card-label">${label}</div>
    </div>`;
}

function renderTaskSummary(tasks) {
  const today = tpToday();
  const weekStart = new Date(today);
  weekStart.setDate(today.getDate() - today.getDay());   // Sunday
  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekStart.getDate() + 6);               // Saturday

  const todayTasks = tasks.filter(t => +t.date === +today);
  const weekTasks  = tasks.filter(t => t.date >= weekStart && t.date <= weekEnd);

  const count = g => tasks.filter(t => t.group === g).length;

  document.getElementById('tp-summary').innerHTML =
    tpRing(todayTasks.filter(t => t.ev.done).length, todayTasks.length, 'Today') +
    tpRing(weekTasks.filter(t => t.ev.done).length,  weekTasks.length,  'This week') +
    tpCounter(count('overdue'), 'Overdue', 'overdue') +
    tpCounter(count('today'), 'Due today', 'due') +
    tpCounter(count('week') + count('later'), 'Upcoming', 'upcoming') +
    tpCounter(count('completed'), 'Completed', 'completed');
}

// -------------------------------------------------------------------------------
// TASK LIST: filtered + grouped
// -------------------------------------------------------------------------------

function tpTaskRow(t) {
  const { ev } = t;
  const dateText = t.date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  const timeText = ev.timeStart ? ` · ${ev.timeStart}${ev.timeEnd ? '–' + ev.timeEnd : ''}` : '';
  const prio = ev.priority ? `<span class="tp-pill prio-${ev.priority}">${tpCapitalize(ev.priority)} priority</span>` : '';
  const diff = ev.difficulty ? `<span class="tp-pill diff">${tpCapitalize(ev.difficulty)}</span>` : '';

  return `
    <div class="tp-task ${ev.done ? 'done' : ''} ${t.group === 'overdue' ? 'overdue' : ''} prio-${ev.priority || 'none'}"
         data-key="${t.key}" data-index="${t.index}">
      <input type="checkbox" class="tp-check" ${ev.done ? 'checked' : ''}
             title="${ev.done ? 'Mark as not done' : 'Mark as done'}">
      <div class="tp-task-main">
        <div class="tp-task-title">${tpEscape(ev.title || 'Untitled')}</div>
        <div class="tp-task-meta">${dateText}${timeText}${ev.comments ? ' · ' + tpEscape(ev.comments) : ''}</div>
      </div>
      <div class="tp-task-tags">${diff}${prio}</div>
      <button class="tp-open" title="Show in calendar">📅</button>
    </div>`;
}

function renderTaskList(tasks) {
  const listEl = document.getElementById('tp-list');

  // Apply priority / difficulty / status filters
  const filtered = tasks.filter(t =>
    (tpFilters.priority   === 'all' || t.ev.priority   === tpFilters.priority) &&
    (tpFilters.difficulty === 'all' || t.ev.difficulty === tpFilters.difficulty) &&
    (tpFilters.status     === 'all' || t.group         === tpFilters.status)
  );

  if (tasks.length === 0) {
    listEl.innerHTML = `
      <div class="tp-empty">
        <div class="tp-empty-icon"><img src="icons/tasks-icon.png" alt="No tasks" width="40" height="40"></div>
        <div>Nice no tasks yet. Or you forgot to add one in the <b>Calendar</b>. Do it by double-clicking a day. :D</div>
      </div>`;
    return;
  }
  if (filtered.length === 0) {
    listEl.innerHTML = `<div class="tp-empty">No tasks match these filters.</div>`;
    return;
  }

  listEl.innerHTML = TP_GROUPS.map(g => {
    const items = filtered.filter(t => t.group === g.id);
    if (!items.length) return '';
    // Completed: newest first
    if (g.id === 'completed') items.reverse();
    return `
      <section class="tp-group tp-group-${g.id}">
        <h3 class="tp-group-title">${g.label} <span class="tp-group-count">${items.length}</span></h3>
        ${items.map(tpTaskRow).join('')}
      </section>`;
  }).join('');
}

// -------------------------------------------------------------------------------
// MAIN RENDER
// -------------------------------------------------------------------------------
function renderTaskProgress() {
  if (!document.getElementById('tp-summary')) return;
  const tasks = tpAllTasks();
  renderTaskSummary(tasks);
  renderTaskList(tasks);
}

// -------------------------------------------------------------------------------
// OPEN A TASK'S DAY IN THE CALENDAR TAB
// -------------------------------------------------------------------------------
function tpOpenInCalendar(key) {
  const date = tpKeyToDate(key);
  viewYear = date.getFullYear();
  viewMonth = date.getMonth();
  selectedDate = { y: viewYear, m: viewMonth, d: date.getDate(), key };

  // Same as clicking "Calendar" in the sidebar
  const calNav = document.querySelector('.nav-item[data-tab="calendar"]');
  if (calNav) calNav.click();
  render();
}

// -------------------------------------------------------------------------------
// EVENT LISTENERS
// -------------------------------------------------------------------------------

// Clicks inside the task list: checkbox or "show in calendar"
document.getElementById('tp-list').addEventListener('click', e => {
  const row = e.target.closest('.tp-task');
  if (!row) return;
  const key = row.dataset.key;
  const index = Number(row.dataset.index);

  if (e.target.classList.contains('tp-check')) {
    toggleTaskDone(key, index);
  } else if (e.target.closest('.tp-open')) {
    tpOpenInCalendar(key);
  }
});

// Status chips (All / Overdue / Today / ...)
document.querySelectorAll('.tp-chip').forEach(chip => {
  chip.addEventListener('click', () => {
    document.querySelectorAll('.tp-chip').forEach(c => c.classList.remove('active'));
    chip.classList.add('active');
    tpFilters.status = chip.dataset.status;
    renderTaskProgress();
  });
});

// Priority / difficulty dropdowns
document.getElementById('tp-filter-priority').addEventListener('change', e => {
  tpFilters.priority = e.target.value;
  renderTaskProgress();
});
document.getElementById('tp-filter-difficulty').addEventListener('change', e => {
  tpFilters.difficulty = e.target.value;
  renderTaskProgress();
});

// Refresh whenever the Task Progress tab is opened
document.querySelector('.nav-item[data-tab="task-progress"]')
  .addEventListener('click', renderTaskProgress);

// Refresh whenever the calendar re-renders (task added, deleted or ticked off)
const tpOriginalRender = render;
render = function () {
  tpOriginalRender();
  renderTaskProgress();
};

// First draw
renderTaskProgress();
