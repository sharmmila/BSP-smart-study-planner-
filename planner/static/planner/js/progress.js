// Вкладка "Task Progress": список задач с отметкой «выполнено» и сводка очков.
// Подключается после calendar.js (использует глобальный объект events).

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

const capitalize = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : '';

function allTasks() {
  const list = [];
  Object.entries(events).forEach(([key, dayEvents]) => {
    dayEvents.forEach(ev => { if (ev.id) list.push({ key, ev }); });
  });
  list.sort((a, b) => a.key.localeCompare(b.key) || (a.ev.timeEnd || '').localeCompare(b.ev.timeEnd || ''));
  return list;
}

function formatDue(key, ev) {
  const [y, m, d] = key.split('-').map(Number);
  const day = new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  return ev.timeEnd ? `${day}, ${ev.timeEnd}` : day;
}

function statCard(value, label) {
  const card = el('div', 'pg-stat');
  card.appendChild(el('div', 'pg-stat-value', String(value)));
  card.appendChild(el('div', 'pg-stat-label', label));
  return card;
}

function renderProgress() {
  const root = document.getElementById('progress-root');
  if (!root) return;
  root.replaceChildren();

  const tasks = allTasks();
  const doneCount = tasks.filter(t => t.ev.completed).length;

  // --- сводка ---
  const stats = el('div', 'pg-stats');
  stats.appendChild(statCard(`${doneCount} / ${tasks.length}`, 'tasks done'));
  stats.appendChild(statCard(userStats.points_week, 'points this week'));
  stats.appendChild(statCard(userStats.points_total, 'points in total'));
  root.appendChild(stats);

  if (tasks.length > 0) {
    const bar = el('div', 'pg-bar');
    const fill = el('div', 'pg-bar-fill');
    fill.style.width = `${Math.round((doneCount / tasks.length) * 100)}%`;
    bar.appendChild(fill);
    root.appendChild(bar);
  }

  // --- пустое состояние ---
  if (tasks.length === 0) {
    const empty = el('div', 'pg-empty');
    empty.appendChild(el('p', null, 'No tasks yet. Open the Calendar, double-click a day and add your first task.'));
    root.appendChild(empty);
    return;
  }

  // --- список: сначала невыполненные ---
  const ordered = [...tasks.filter(t => !t.ev.completed), ...tasks.filter(t => t.ev.completed)];
  const list = el('ul', 'pg-list');
  ordered.forEach(({ key, ev }) => {
    const row = el('li', 'pg-row' + (ev.completed ? ' done' : ''));

    const check = el('input', 'task-check');
    check.type = 'checkbox';
    check.checked = !!ev.completed;
    check.setAttribute('aria-label', `Mark "${ev.title}" as done`);
    check.addEventListener('change', () => toggleTaskComplete(ev, check));
    row.appendChild(check);

    const body = el('div', 'pg-body');
    body.appendChild(el('div', 'pg-title', ev.title));
    const meta = [formatDue(key, ev), capitalize(ev.difficulty), capitalize(ev.priority) + ' priority']
      .filter(Boolean).join(', ');
    body.appendChild(el('div', 'pg-meta', meta));
    row.appendChild(body);

    row.appendChild(el('div', 'pg-points', ev.completed ? `+${ev.points}` : `${ev.potentialPoints} pts`));
    list.appendChild(row);
  });
  root.appendChild(list);
}

// Отметить / снять отметку «выполнено». Вызывается из календаря и из списка прогресса.
async function toggleTaskComplete(ev, checkbox) {
  const wanted = checkbox.checked;
  checkbox.disabled = true;
  const result = await apiCompleteTask(ev.id, wanted);
  checkbox.disabled = false;

  if (!result.ok) {
    checkbox.checked = !wanted;
    alert(describeApiError(result));
    return;
  }
  const t = result.data.task;
  ev.completed = t.completed;
  ev.points = t.points;
  ev.potentialPoints = t.potential_points;
  setUserStats(result.data.stats);
  render();   // calendar.js: перерисовать календарь, список дня и эту вкладку
}

renderProgress();
