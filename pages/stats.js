import { APP } from "../js/config.js";
import { getHomeData } from "../js/api.js";
import { renderNavbar } from "../components/navbar.js";
import { showToast } from "../components/toast.js";

let stats = {};

export async function loadStats() {
  try {
    stats = await getHomeData(APP.currentUser);
  } catch (error) {
    console.error("No se pudieron cargar las estadísticas:", error);
    showToast("No se pudieron cargar las estadísticas");
  }
  render();
}

function render() {
  document.getElementById("header").innerHTML = `
    <h2 class="stats-page-title">Estadísticas</h2>
  `;

  document.getElementById("content").innerHTML = `
    <div class="stats-overview">
      ${weeklyWinners()}
      ${weeklyHistory()}
      ${topTasks()}
      ${topTasksByPerson()}
    </div>
  `;

  renderNavbar("stats");
}

function weeklyWinners() {
  const wins = stats.stats?.weeklyWinners;
  if (!wins) return "";

  const elena = Number(wins.Elena) || 0;
  const tomas = Number(wins["Tomás"]) || 0;
  const maxWins = Math.max(elena, tomas, 1);

  return `
    <section class="stats-card stats-card--wins" aria-labelledby="stats-wins-title">
      <div class="competition-hero stats-wins-hero">
        <div>
          <p class="competition-eyebrow">Marcador histórico</p>
          <h3 id="stats-wins-title" class="competition-lead">Semanas ganadas</h3>
        </div>
        <span class="stats-hero-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">
            <path d="M4 19.5h16M5.5 15.5v-3m4.3 3V9m4.4 6.5V5.5m4.3 10v-5" />
          </svg>
        </span>
      </div>
      <div class="stats-wins-card">
        ${winnerBar("Elena", elena, maxWins, "elena")}
        ${winnerBar("Tomás", tomas, maxWins, "tomas")}
      </div>
    </section>
  `;
}

function winnerBar(name, count, max, person) {
  const width = count ? Math.max(4, Math.round((count / max) * 100)) : 0;

  return `
    <div class="stats-winner-row stats-tone--${person}">
      <div class="stats-winner-label">
        <span class="stats-identity">
          <span class="stats-avatar" aria-hidden="true">${name[0]}</span>
          ${name}
        </span>
        <strong class="stats-winner-count">${count}</strong>
      </div>

      <div class="stats-winner-track">
        <div
          class="stats-winner-fill"
          style="width:${width}%"
          role="progressbar"
          aria-label="Semanas ganadas por ${name}"
          aria-valuemin="0"
          aria-valuemax="${max}"
          aria-valuenow="${count}"
        ></div>
      </div>
    </div>
  `;
}

function weeklyHistory() {
  const weeks = stats.stats?.weeklyHistory;
  if (!Array.isArray(weeks) || !weeks.length) return "";

  return `
    <section class="stats-card stats-card--details" aria-labelledby="stats-history-title">
      <h3 id="stats-history-title" class="stats-heading">Últimas semanas</h3>
      <ul class="stats-list" role="list">
        ${weeks.map(week => `
          <li class="stats-row">
            <span>${escapeHTML(formatWeekRange(week.week))}</span>
            ${winnerBadge(week.winner)}
          </li>
        `).join("")}
      </ul>
    </section>
  `;
}

function winnerBadge(winner) {
  if (!winner) {
    return `<span class="stats-winner-badge stats-winner-badge--tie">Empate</span>`;
  }

  const person = winner === "Elena" ? "elena" : "tomas";

  return `<span class="stats-winner-badge stats-tone--${person}">${escapeHTML(winner)}</span>`;
}

function formatWeekRange(value) {
  const match = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);

  if (!match) {
    const legacy = String(value || "").match(/^(\d{4})-W(\d{1,2})$/i);
    return legacy
      ? `Sem. ${Number(legacy[2])} · ${legacy[1]}`
      : String(value || "");
  }

  const start = new Date(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
    12
  );

  const end = new Date(start);
  end.setDate(end.getDate() + 6);

  const months = [
    "ene", "feb", "mar", "abr", "may", "jun",
    "jul", "ago", "sep", "oct", "nov", "dic"
  ];

  if (start.getFullYear() !== end.getFullYear()) {
    return `${start.getDate()} ${months[start.getMonth()]} ${start.getFullYear()}–${end.getDate()} ${months[end.getMonth()]} ${end.getFullYear()}`;
  }

  if (start.getMonth() !== end.getMonth()) {
    return `${start.getDate()} ${months[start.getMonth()]}–${end.getDate()} ${months[end.getMonth()]}`;
  }

  return `${start.getDate()}–${end.getDate()} ${months[end.getMonth()]}`;
}

function topTasks() {
  const tasks = stats.stats?.topTasks;
  if (!Array.isArray(tasks) || !tasks.length) return "";

  return `
    <section class="stats-card stats-card--details" aria-labelledby="stats-task-title">
      <h3 id="stats-task-title" class="stats-heading">Tareas más realizadas</h3>
      <p class="stats-subtitle">Entre los dos</p>
      ${taskList(tasks)}
    </section>
  `;
}

function topTasksByPerson() {
  const byPerson = stats.stats?.topTasksByUser;
  if (!byPerson) return "";

  return `
    <section class="stats-by-person" aria-labelledby="stats-person-title">
      <h3 id="stats-person-title" class="stats-heading">Lo que más hace cada uno</h3>

      <div class="stats-person-grid">
        ${personTasks("Elena", byPerson.Elena, "elena")}
        ${personTasks("Tomás", byPerson["Tomás"], "tomas")}
      </div>
    </section>
  `;
}

function personTasks(name, tasks, person) {
  const safeTasks = Array.isArray(tasks) ? tasks : [];

  return `
    <div class="stats-card stats-person-card stats-tone--${person}">
      <h4 class="stats-identity stats-person-title">
        <span class="stats-avatar" aria-hidden="true">${name[0]}</span>
        ${name}
      </h4>
      ${safeTasks.length
        ? taskList(safeTasks)
        : `<p class="stats-empty">Aún no hay tareas registradas.</p>`}
    </div>
  `;
}

function taskList(tasks) {
  return `
    <ol class="stats-list stats-task-list" role="list">
      ${tasks.map((task, index) => `
        <li class="stats-row">
          <span class="stats-task-rank" aria-hidden="true">${index + 1}</span>
          <span class="stats-task-name">${escapeHTML(task.nombre)}</span>
          <strong class="stats-task-count">${Number(task.count) || 0}</strong>
        </li>
      `).join("")}
    </ol>
  `;
}

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}
