// Общие помощники для работы с Django-бэкендом.
// Подключается ПЕРВЫМ, до calendar.js и modal.js.

function getCsrfToken() {
  const row = document.cookie.split('; ').find(r => r.startsWith('csrftoken='));
  return row ? decodeURIComponent(row.split('=')[1]) : '';
}

// Экранирование текста пользователя перед вставкой через innerHTML (защита от XSS)
function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
  ));
}

// POST с JSON и CSRF. Возвращает { ok, status, data }.
async function apiPost(url, payload) {
  try {
    const response = await fetch(url, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-CSRFToken': getCsrfToken() },
      body: JSON.stringify(payload || {}),
    });
    let data = null;
    try { data = await response.json(); } catch (_) { /* пустой ответ */ }
    return { ok: response.ok, status: response.status, data };
  } catch (err) {
    console.error('Network error:', err);
    return { ok: false, status: 0, data: null };
  }
}

function describeApiError(result) {
  if (result.status === 0) return 'Cannot reach the server. Check your connection and try again.';
  const errors = result.data && result.data.errors;
  if (errors) return Object.values(errors).join('\n');
  return (result.data && result.data.error) || ('Request failed (' + result.status + ').');
}

const apiCreateTask   = payload => apiPost('/task/create/', payload);
const apiDeleteTask   = id => apiPost(`/task/${id}/delete/`, {});
const apiCompleteTask = (id, completed) => apiPost(`/task/${id}/complete/`, { completed });

// Сводка пользователя (очки, выполнено задач). Хранится в одном месте и обновляется после каждого запроса.
let userStats = JSON.parse(document.getElementById('django-stats').textContent);
function setUserStats(stats) {
  if (!stats) return;
  userStats = stats;
  if (typeof renderProgress === 'function') renderProgress();
}
