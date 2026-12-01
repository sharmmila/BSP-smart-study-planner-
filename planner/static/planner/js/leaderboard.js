// Вкладка "Leaderboard": рейтинг пользователей по очкам за выполненные задачи.
// Данные приходят с сервера: GET /leaderboard/data/?period=week|all

let lbPeriod = 'week';
let lbRequestId = 0;   // защита от «гонки» ответов при быстром переключении периода

function lbRoot() { return document.getElementById('leaderboard-root'); }

function lbMessage(text, withRetry) {
  const root = lbRoot();
  root.replaceChildren();
  const box = el('div', 'lb-empty');
  box.appendChild(el('p', null, text));
  if (withRetry) {
    const btn = el('button', 'lb-retry', 'Try again');
    btn.addEventListener('click', loadLeaderboard);
    box.appendChild(btn);
  }
  root.appendChild(box);
}

async function loadLeaderboard() {
  const requestId = ++lbRequestId;
  lbMessage('Loading the leaderboard…', false);
  try {
    const response = await fetch(`/leaderboard/data/?period=${lbPeriod}`, { credentials: 'same-origin' });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const data = await response.json();
    if (requestId === lbRequestId) renderLeaderboard(data);
  } catch (err) {
    console.error('Leaderboard error:', err);
    if (requestId === lbRequestId) lbMessage('The leaderboard could not be loaded.', true);
  }
}

function standingText(data) {
  const { me, entries } = data;
  if (me.rank === null) {
    return lbPeriod === 'week'
      ? 'You have no points this week yet. Mark a task as done to get on the board.'
      : 'You have no points yet. Mark a task as done to get on the board.';
  }
  if (me.rank === 1) return 'You are in first place.';
  const above = [...entries].reverse().find(e => e.rank < me.rank);
  if (above) return `${above.points - me.points} points behind ${above.username}.`;
  return `You are ranked ${me.rank} of ${data.participants}.`;
}

function renderLeaderboard(data) {
  const root = lbRoot();
  root.replaceChildren();

  // --- ваша позиция ---
  const me = el('div', 'lb-me');
  me.appendChild(el('div', 'lb-me-rank', data.me.rank === null ? '–' : `#${data.me.rank}`));
  const meText = el('div', 'lb-me-text');
  meText.appendChild(el('div', 'lb-me-points', `${data.me.points} points, ${data.me.completed_count} tasks done`));
  meText.appendChild(el('div', 'lb-me-sub', standingText(data)));
  me.appendChild(meText);
  root.appendChild(me);

  // --- список ---
  if (data.entries.length === 0) {
    const empty = el('div', 'lb-empty');
    empty.appendChild(el('p', null, lbPeriod === 'week'
      ? 'Nobody has earned points this week yet. Be the first: mark a task as done.'
      : 'Nobody has earned points yet. Be the first: mark a task as done.'));
    root.appendChild(empty);
  } else {
    const top = data.entries[0].points;
    const list = el('ol', 'lb-list');
    data.entries.forEach(entry => {
      const row = el('li', 'lb-row' + (entry.is_me ? ' me' : ''));
      const fill = el('div', 'lb-fill');
      fill.style.width = `${Math.max(4, Math.round((entry.points / top) * 100))}%`;
      row.appendChild(fill);

      row.appendChild(el('div', 'lb-rank', String(entry.rank)));
      const who = el('div', 'lb-who');
      who.appendChild(el('div', 'lb-name', entry.is_me ? `${entry.username} (you)` : entry.username));
      who.appendChild(el('div', 'lb-sub', `${entry.completed_count} ${entry.completed_count === 1 ? 'task' : 'tasks'} done`));
      row.appendChild(who);
      row.appendChild(el('div', 'lb-points', String(entry.points)));
      list.appendChild(row);
    });
    root.appendChild(list);

    if (!data.me.in_top && data.me.rank !== null) {
      root.appendChild(el('p', 'lb-note', `You are ranked ${data.me.rank} of ${data.participants}.`));
    }
  }
}

// --- переключатель периода ---
document.querySelectorAll('#lb-period .view-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    lbPeriod = btn.dataset.period;
    document.querySelectorAll('#lb-period .view-btn').forEach(b => b.classList.toggle('active', b === btn));
    loadLeaderboard();
  });
});

// --- загрузка при открытии вкладки ---
document.querySelectorAll('.nav-item[data-tab="leaderboard"]').forEach(item => {
  item.addEventListener('click', loadLeaderboard);
});
