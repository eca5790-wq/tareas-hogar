import { APP } from "../js/config.js";
import { getHomeData, getRegisterScreen, registerTask, deleteHistory, clearCache } from "../js/api.js";
import { renderNavbar } from "../components/navbar.js";
import { navigate, getCurrentPage } from "../js/router.js";
import { showToast } from "../components/toast.js";
import { openConfirmDialog } from "../components/dialog.js";
import { CATEGORY_ICONS } from "../js/constants.js";
import { countPoints, ledAfterRegistration, registeredPointsLabel } from "../js/registration-feedback.js";
import { competitionWeek } from "../js/week.js";


const HOME_CACHE_PREFIX = "tareas-hogar-home-v1:";
const RISING_HIDDEN_KEY = "tareas-hogar-rising-hidden-v1";
const HOME_CACHE_MAX_AGE = 24 * 60 * 60 * 1000;

let home = createEmptyHome();
let homeLoadRequest = 0;
let pendingTodayId = null;

function createEmptyHome() {
  return {
    today: [],
    rising: [],
    week: { Elena: 0, "Tomás": 0 },
    weekDetails: {
      carryover: { Elena: 0, "Tomás": 0 },
      earned: { Elena: 0, "Tomás": 0 },
      weekStart: "",
      weekEnd: ""
    },
    record: null,
    recent: [],
    stats: {
      weeklyWinners: { Elena: 0, "Tomás": 0 },
      topTasks: [],
      weeklyHistory: []
    }
  };
}

function normalizeHomeData(data) {
  const empty = createEmptyHome();

  if (!data || typeof data !== "object" || data.success === false) {
    throw new Error(data?.error || "Respuesta de Inicio no válida");
  }

  return {
    today: Array.isArray(data.today) ? data.today : empty.today,
    rising: Array.isArray(data.rising) ? data.rising : empty.rising,
    week: {
      Elena: Number(data.week?.Elena) || 0,
      "Tomás": Number(data.week?.["Tomás"]) || 0
    },
    weekDetails: {
      carryover: {
        Elena: Number(data.weekDetails?.carryover?.Elena) || 0,
        "Tomás": Number(data.weekDetails?.carryover?.["Tomás"]) || 0
      },
      earned: {
        Elena: Number(data.weekDetails?.earned?.Elena) || 0,
        "Tomás": Number(data.weekDetails?.earned?.["Tomás"]) || 0
      },
      weekStart: data.weekDetails?.weekStart || "",
      weekEnd: data.weekDetails?.weekEnd || ""
    },
    record: data.record || null,
    recent: Array.isArray(data.recent) ? data.recent : empty.recent,
    stats: {
      weeklyWinners: data.stats?.weeklyWinners || empty.stats.weeklyWinners,
      topTasks: Array.isArray(data.stats?.topTasks)
        ? data.stats.topTasks
        : empty.stats.topTasks,
      weeklyHistory: Array.isArray(data.stats?.weeklyHistory)
        ? data.stats.weeklyHistory
        : empty.stats.weeklyHistory
    }
  };
}

function homeCacheKey(user) {
  return HOME_CACHE_PREFIX + encodeURIComponent(user);
}

function readHomeCache(user) {
  try {
    const saved = localStorage.getItem(homeCacheKey(user));
    if (!saved) return null;

    const entry = JSON.parse(saved);

    if (!entry || Date.now() - entry.savedAt > HOME_CACHE_MAX_AGE) {
      localStorage.removeItem(homeCacheKey(user));
      return null;
    }

    return normalizeHomeData(entry.data);
  } catch (error) {
    console.warn("No se pudo leer la caché de Inicio:", error);
    return null;
  }
}

function saveHomeCache(user, data) {
  try {
    localStorage.setItem(
      homeCacheKey(user),
      JSON.stringify({
        savedAt: Date.now(),
        data
      })
    );
  } catch (error) {
    console.warn("No se pudo guardar la caché de Inicio:", error);
  }
}

export async function loadHome({ keepRendered = false } = {}) {
  const user = APP.currentUser;
  const requestId = ++homeLoadRequest;
  // Mantén la tarjeta y el marcador tal como estaban hasta recibir la respuesta
  // del registro, incluso si se cambia de perfil o se vuelve a Inicio.
  if (pendingTodayId !== null) {
    render();
    initEvents();
    return;
  }

  const cachedHome = keepRendered ? null : readHomeCache(user);

  if (cachedHome) {
    home = cachedHome;
    render();
    initEvents();
  }

  try {
    const freshData = await getHomeData(user);

    if (pendingTodayId !== null || requestId !== homeLoadRequest ||
        user !== APP.currentUser || getCurrentPage() !== "home") {
      return;
    }

    const freshHome = normalizeHomeData(freshData);
    const dataChanged =
      (!cachedHome && !keepRendered) || JSON.stringify(home) !== JSON.stringify(freshHome);

    home = freshHome;
    saveHomeCache(user, home);

    if (dataChanged) {
      if ((cachedHome || keepRendered) && document.querySelector(".competition-box")) {
        // Actualiza solo las zonas que cambian; evita reconstruir toda la Home.
        updateRenderedHome();
      } else {
        render();
        initEvents();
      }
    }
    return freshData;
  } catch (error) {
    console.error("No se pudo cargar Inicio:", error);

    if (pendingTodayId !== null || requestId !== homeLoadRequest ||
        user !== APP.currentUser || getCurrentPage() !== "home") {
      return;
    }

    if (!cachedHome && !keepRendered) {
      home = createEmptyHome();
      render();
      initEvents();
      showToast("No se pudo cargar Inicio");
    }
  } finally {
    if (requestId === homeLoadRequest && user === APP.currentUser && getCurrentPage() === "home") {
      prefetchRegisterScreen(user);
    }
  }
}

// Registrar es la acción más frecuente: adelantamos su carga para que, al
// pulsar el botón, los datos ya estén en caché en vez de esperar al backend.
function prefetchRegisterScreen(user) {
  const run = () => {
    getRegisterScreen(user).catch(() => {});
  };

  if ("requestIdleCallback" in window) {
    window.requestIdleCallback(run, { timeout: 2000 });
  } else {
    setTimeout(run, 300);
  }
}

function render() {
  document.getElementById("header").innerHTML = `
    <div class="home-header">
      <div class="home-title">Tareas del hogar</div>

      <button id="profileButton" class="profile-selector">
        ${APP.currentUser}
        <span class="material-symbols-rounded">expand_more</span>
      </button>
    </div>
  `;

  document.getElementById("content").innerHTML = `
    ${competitionSection()}
    ${todaySection()}
    ${risingSection()}
    ${recentSection()}
  `;

  renderNavbar("home");
  showTodayPending();
}

function updateRenderedHome() {
  updateCompetitionDOM();

  const todayList = document.querySelector(".today-list");
  if (todayList) {
    todayList.innerHTML = renderTodayItems();
    showTodayPending();
  }

  // El bloque puede no existir todavía si los datos llegaron después del primer pintado.
  if (risingSection()) {
    const risingHost = document.querySelector(".rising-section");
    if (risingHost) {
      if (risingHiddenThisWeek()) {
        risingHost.outerHTML = risingSection();
      } else {
        const risingList = risingHost.querySelector(".rising-list");
        if (risingList) risingList.innerHTML = risingItems();
      }
      bindRisingEvents();
    } else {
      const todayBox = document.querySelector(".today-section");
      const recentBox = document.querySelector(".recent-section");
      if (todayBox) {
        todayBox.insertAdjacentHTML("afterend", risingSection());
        bindRisingEvents();
      } else if (recentBox) {
        recentBox.insertAdjacentHTML("beforebegin", risingSection());
        bindRisingEvents();
      }
    }
  }

  const recentList = document.querySelector(".recent-list");
  if (recentList) recentList.innerHTML = renderRecentItems();
}

function updateCompetitionDOM() {
  const box = document.querySelector(".competition-box");
  if (!box) return;

  const signature = competitionSignature();
  if (box.dataset.scoreboard === signature) return;

  const priorWidths = new Map([...box.querySelectorAll(".competition-row")].map(row => {
    const fill = row.querySelector(".competition-fill");
    return [row.dataset.person, parseFloat(getComputedStyle(fill).width) / fill.parentElement.clientWidth * 100];
  }));
  box.innerHTML = competitionContents();
  box.dataset.scoreboard = signature;

  if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    box.querySelectorAll(".competition-row").forEach(row => {
      const fill = row.querySelector(".competition-fill");
      const priorWidth = priorWidths.get(row.dataset.person);
      if (Number.isFinite(priorWidth) &&
          Math.abs(priorWidth - parseFloat(fill.style.width)) > 0.5) {
        fill.animate([{ width: `${priorWidth}%` }, { width: fill.style.width }],
          { duration: 240, easing: "ease-out" });
      }
    });
  }
}

function competitionSignature() {
  const { week, weekDetails, record } = home;
  return JSON.stringify([week, weekDetails.carryover, record]);
}

function competitionSection() {
  const signature = competitionSignature();
  return `
    <section class="home-section competition-section" aria-labelledby="competition-title">
      <div class="competition-box" data-scoreboard="${escapeHTML(signature)}">
        ${competitionContents()}
      </div>
      ${competitionExtras()}
    </section>
  `;
}

function competitionContents() {
  const people = [
    { name: "Elena", personClass: "elena" },
    { name: "Tomás", personClass: "tomas" }
  ];
  const [first, second] = people;
  const a = home.week[first.name];
  const b = home.week[second.name];
  const leader = a === b ? null : a > b ? first.name : second.name;
  const rankedPeople = leader === second.name ? [second, first] : people;
  const margin = Math.abs(a - b);
  const hasPoints = a !== 0 || b !== 0;
  const title = leader ? `${leader} va por delante` : hasPoints ? "Empate" : "Semana por estrenar";
  const summary = leader
    ? `${formatPoints(margin)} ${margin === 1 ? "punto" : "puntos"} de ventaja`
    : hasPoints ? `${formatPoints(a)} pts cada uno` : "Aún no hay puntos en el marcador";
  const scale = Math.max(a, b, 1);
  const withCarryover = people.filter(({ name }) => home.weekDetails.carryover[name] > 0);

  return `
    <div class="competition-hero">
      <div class="competition-heading">
        <h2 class="competition-eyebrow" id="competition-title">Competición semanal</h2>
        <p class="competition-lead">${title}</p>
        <p class="competition-margin">${summary}</p>
      </div>
      <span class="competition-trophy" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" width="26" height="26">
          <path d="M7 4h10v6a5 5 0 0 1-10 0V4Zm0 2H3v1.5A4.5 4.5 0 0 0 7.8 12M17 6h4v1.5a4.5 4.5 0 0 1-4.8 4.5M12 15v5m-4 0h8"/>
          <path d="m12 7.1.55 1.15 1.27.18-.92.89.22 1.25-1.12-.59-1.12.59.22-1.25-.92-.89 1.27-.18L12 7.1Z" fill="currentColor" stroke="none"/>
        </svg>
      </span>
    </div>
    <div class="competition-scores">
      ${rankedPeople.map(person => competitionRow(person, scale, leader)).join("")}
    </div>
  `;
}

// Modulo suplementario: semana pasada y record, por debajo y sin quitar protagonismo.
function competitionExtras() {
  const people = [
    { name: "Elena", personClass: "elena" },
    { name: "Tomás", personClass: "tomas" }
  ];
  const withCarryover = people.filter(({ name }) => home.weekDetails.carryover[name] > 0);

  if (!withCarryover.length && !home.record) return "";

  return `
    <div class="competition-extras">
      ${withCarryover.length ? `
        <div class="competition-previous">
          <h3 class="competition-support-title">Semana pasada</h3>
          <dl class="competition-carryover-scores">
            ${withCarryover.map(({ name, personClass }) => `
              <div class="competition-carryover--${personClass}">
                <dt>${name}</dt>
                <dd>+${formatPoints(home.weekDetails.carryover[name])} <span>pts</span></dd>
              </div>
            `).join("")}
          </dl>
        </div>
      ` : ""}
      ${recordMini()}
    </div>
  `;
}

function competitionRow({ name, personClass }, scale, leader) {
  const points = home.week[name];
  const width = Math.max(0, Math.min(100, points / scale * 100));
  const winner = name === leader;
  return `
    <div class="competition-row competition-row--${personClass}${winner ? " winner" : ""}" data-person="${personClass}">
      <div class="competition-person">
        <span class="competition-avatar" aria-hidden="true">${name[0]}</span>
        <div class="competition-name">${name}${winner ? '<span class="competition-badge">Líder</span>' : ''}</div>
      </div>
      <div class="competition-score">${formatPoints(points)} <span>pts</span></div>
      <div class="competition-bar" aria-hidden="true">
        <div class="competition-fill" style="width:${width}%"></div>
      </div>
    </div>
  `;
}

function recordMini() {
  if (!home.record) return "";
  return `
    <div class="competition-record" title="Récord de los últimos 3 meses">
      <span class="competition-record-mark" aria-hidden="true">✦</span>
      <h3 class="competition-support-title">Récord</h3>
      <dl class="competition-carryover-scores">
        <div>
          <dt>${escapeHTML(home.record.user)}</dt>
          <dd>${escapeHTML(formatPoints(home.record.points))}</dd>
        </div>
      </dl>
    </div>
  `;
}

function formatPoints(value) {
  return new Intl.NumberFormat("es-ES", { maximumFractionDigits: 10 }).format(value);
}

function initEvents() {
  document
    .querySelector(".today-list")
    ?.addEventListener("click", handleTodayClick);

  bindRisingEvents();

  document
    .querySelector(".recent-list")
    ?.addEventListener("click", handleRecentClick);

  document.getElementById("openHistoryButton")?.addEventListener("click", () => {
    navigate("history");
  });

  const profileButton = document.getElementById("profileButton");

  if (profileButton) {
    profileButton.onclick = () => {
      const newUser = APP.currentUser === "Tomás" ? "Elena" : "Tomás";
      APP.setCurrentUser(newUser);
      loadHome();
    };
  }
}

function showTodayPending() {
  document.querySelectorAll(".today-task, .rising-task").forEach(card => {
    const saving = card.dataset.id === pendingTodayId;
    card.setAttribute("aria-disabled", String(pendingTodayId !== null));
    card.toggleAttribute("data-saving", saving);
    const points = card.querySelector("[data-points]");
    if (points) points.hidden = saving;
    const status = card.querySelector("[data-status]");
    if (status) status.textContent = saving ? "Guardando…" : "";
  });

  const status = document.querySelector(".today-announcement");
  const announcement = pendingTodayId === null ? "" : "Guardando tarea…";
  if (status && status.textContent !== announcement) status.textContent = announcement;
}

async function handleTodayClick(event) {
  const card = event.target.closest(".today-task");
  // En Inicio solo se envía un registro a la vez, aunque se vuelva a pintar la lista.
  if (!card || pendingTodayId !== null) return;

  await registerFromCard(card);
}

async function handleRisingClick(event) {
  const card = event.target.closest(".rising-task");
  if (!card || pendingTodayId !== null) return;

  await registerFromCard(card);
}

async function registerFromCard(card) {
  const id = card.dataset.id;
  const task = home.today.find(item => String(item.id) === id) ||
    home.rising.find(item => String(item.id) === id);
  if (!task) return;

  const user = APP.currentUser;
  const now = new Date();
  const date = formatLocalDate(now);
  pendingTodayId = id;
  showTodayPending();

  try {
    const result = await registerTask(id, user, date);
    if (result?.success !== true) {
      throw new Error(result?.error || "No se confirmó el registro");
    }

    pendingTodayId = null;
    const points = result.points == null ? NaN : Number(result.points);
    const historyId = result.historyId;
    let scoreBefore;

    if (getCurrentPage() === "home") {
      home.today = home.today.filter(item => String(item.id) !== id);
      home.rising = home.rising.filter(item => String(item.id) !== id);

      // Una carga de Inicio puede haber incluido el registro mientras se guardaba.
      // Si ya está en pantalla, no se vuelve a contar.
      if (historyId && Number.isFinite(points) &&
          !home.recent.some(item => String(item.id) === String(historyId))) {
        home.recent = [{
          id: historyId,
          nombre: task.nombre || "",
          usuario: user,
          fecha: now.toISOString(),
          puntos: points,
          categoriaId: task.categoriaId
        }, ...home.recent].slice(0, 5);
        scoreBefore = home.week[user];
        home.week[user] += points;
        home.weekDetails.earned[user] += points;
      }

      updateRenderedHome();
      if (Number.isFinite(scoreBefore) && home.weekDetails.weekStart === competitionWeek().start) {
        const row = user === "Elena" ? "elena" : "tomas";
        const score = document.querySelector(`.competition-row--${row} .competition-score`)?.firstChild;
        if (score?.nodeType === Node.TEXT_NODE) countPoints(score, scoreBefore, home.week[user]);
      }
    }

    const feedback = showToast(
      Number.isFinite(points) ? `Tarea registrada · ${registeredPointsLabel(points)}` : "Tarea registrada",
      {
        points,
        person: user,
        actionLabel: historyId ? "Deshacer" : "",
        duration: 5000,
        onAction: historyId ? () => undoRegistration(historyId) : null
      }
    );
    const freshHome = refreshHomeAfterHistoryChange({ saveRendered: Boolean(historyId) && Number.isFinite(points) });
    if (freshHome && historyId && points > 0) {
      void freshHome.then(data => {
        if (APP.currentUser === user && getCurrentPage() === "home" &&
            ledAfterRegistration(data, { user, id: historyId, points, date })) feedback.celebrate();
      });
    }
  } catch (error) {
    console.error("No se pudo confirmar el registro:", error);
    pendingTodayId = null;
    if (getCurrentPage() === "home") showTodayPending();
    showToast("No se pudo confirmar el guardado");
    // La petición pudo llegar al servidor aunque no llegara la respuesta.
    clearCache();
    refreshHomeAfterHistoryChange();
  }
}

function refreshHomeAfterHistoryChange({ saveRendered = false } = {}) {
  try {
    for (const user of Object.keys(home.week)) localStorage.removeItem(homeCacheKey(user));
  } catch (error) {
    console.warn("No se pudo borrar la caché de Inicio:", error);
  }

  if (getCurrentPage() === "home") {
    if (saveRendered) saveHomeCache(APP.currentUser, home);
    return loadHome({ keepRendered: true });
  }
}

async function undoRegistration(historyId) {
  try {
    const result = await deleteHistory(historyId);
    if (result?.success !== true) {
      throw new Error(result?.error || "No se pudo deshacer el registro");
    }
    showToast("Registro deshecho");
    refreshHomeAfterHistoryChange();
  } catch (error) {
    console.error("No se pudo deshacer el registro:", error);
    showToast("No se pudo deshacer.");
  }
}

function formatLocalDate(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

// Una tarea con bonus vale más que su ficha: se enseña el total con el extra.
function pointsBadge(task) {
  const total = Number(task.puntosTotales ?? task.puntos) || 0;
  const bonus = Number(task.bonus) || 0;
  const extra = bonus > 0 ? `<span class="points-bonus">+${formatPoints(bonus)}</span>` : "";

  return `<span class="today-points" data-points>${formatPoints(total)} pts${extra}</span>`;
}

function risingSection() {
  const items = risingItems();
  if (!items) return "";

  if (risingHiddenThisWeek()) {
    const total = Array.isArray(home.rising) ? home.rising.length : 0;
    const shown = Math.min(total, 3);
    const label = shown === 1
      ? "1 tarea con puntos extra"
      : `${shown} tareas con puntos extra`;

    return `
      <section class="home-section rising-section rising-section--collapsed">
        <button type="button" class="rising-expand" id="showRising">
          <span class="material-symbols-rounded rising-expand-icon" aria-hidden="true">trending_up</span>
          <span class="rising-expand-text">${label}</span>
          <span class="material-symbols-rounded rising-expand-caret" aria-hidden="true">expand_more</span>
        </button>
      </section>
    `;
  }

  return `
    <section class="home-section rising-section" aria-labelledby="risingTitle">
      <div class="rising-heading">
        <div class="section-title" id="risingTitle">
          <span class="material-symbols-rounded" aria-hidden="true">trending_up</span>
          Suben de puntos
        </div>
        <button type="button" class="rising-hide" id="hideRising">Ocultar</button>
      </div>
      <div class="rising-list">
        ${items}
      </div>
    </section>
  `;
}

// Ocultar el bloque vale solo para la semana en curso y solo en este móvil.
function risingHiddenThisWeek() {
  try {
    return localStorage.getItem(RISING_HIDDEN_KEY) === competitionWeek().start;
  } catch (error) {
    return false;
  }
}

function setRisingCollapsed(collapsed) {
  try {
    if (collapsed) {
      localStorage.setItem(RISING_HIDDEN_KEY, competitionWeek().start);
    } else {
      localStorage.removeItem(RISING_HIDDEN_KEY);
    }
  } catch (error) {
    console.warn("No se pudo guardar el estado del bloque:", error);
  }
}

function refreshRising() {
  const host = document.querySelector(".rising-section");
  if (!host) return;

  host.outerHTML = risingSection();
  bindRisingEvents();
}

function hideRising() {
  setRisingCollapsed(true);
  refreshRising();
}

function showRising() {
  setRisingCollapsed(false);
  refreshRising();
}

function bindRisingEvents() {
  document
    .querySelector(".rising-list")
    ?.addEventListener("click", handleRisingClick);

  document
    .getElementById("hideRising")
    ?.addEventListener("click", hideRising);

  document
    .getElementById("showRising")
    ?.addEventListener("click", showRising);
}

function risingItems() {
  if (!Array.isArray(home.rising) || !home.rising.length) return "";

  return home.rising.slice(0, 3).map(task => {
    const icon = CATEGORY_ICONS[task.categoriaId] || "category";
    const total = Number(task.puntosTotales ?? task.puntos) || 0;
    const bonus = Number(task.bonus) || 0;
    const when = risingWhen(task);

    return `
      <button type="button" class="rising-task" data-id="${escapeHTML(task.id)}">
        <span class="rising-task-text">
          <span class="task-name">
            <span class="material-symbols-rounded task-icon rising-task-icon" aria-hidden="true">${icon}</span>
            <span class="rising-task-name">${escapeHTML(task.nombre)}</span>
          </span>
          <span class="rising-task-when">${escapeHTML(when)}</span>
        </span>
        <span class="rising-points" data-points>
          <strong>${formatPoints(total)}</strong>
          <span>pts</span>
          ${bonus > 0 ? `<span class="rising-extra">+${formatPoints(bonus)} extra</span>` : ""}
        </span>
        <span class="rising-status" data-status></span>
      </button>
    `;
  }).join("");
}

function risingWhen(task) {
  if (task.tope) return "valor máximo alcanzado";

  const subido = Number(task.bonusSubidoHace);
  const subeEn = Number(task.bonusSubeEn);

  if (subido === 0) return "subió hoy";
  if (subido === 1) return "subió ayer";
  if (!Number.isFinite(subeEn)) return "";
  if (subeEn === 1) return "sube otro punto mañana";

  return `sube otro punto en ${subeEn} días`;
}

function todaySection() {
  return `
    <section class="home-section today-section">
      <div class="today-section-heading">
        <div class="section-title">
          <span class="material-symbols-rounded" aria-hidden="true">event_available</span>
          Te toca hoy
        </div>
      </div>

      <div class="today-announcement" role="status"></div>
      <div class="today-list">
        ${renderTodayItems()}
      </div>
    </section>
  `;
}

function renderTodayItems() {
  if (!home.today.length) return `<p>No hay tareas para hoy.</p>`;

  return home.today.map(task => {
    const icon = CATEGORY_ICONS[task.categoriaId] || "category";
    return `
      <button type="button" class="today-task" data-id="${escapeHTML(task.id)}">
        <span class="task-name">
          <span class="material-symbols-rounded task-icon today-task-icon" aria-hidden="true">${icon}</span>
          <span>${escapeHTML(task.nombre)}</span>
        </span>
        ${pointsBadge(task)}
        <span class="today-task-status" data-status></span>
      </button>
    `;
  }).join("");
}

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

function handleRecentClick(event) {
  const button = event.target.closest(".delete-btn");
  if (!button) return;

  const item = event.target.closest(".recent-item");
  if (!item) return;

  const id = item.dataset.id;

  openConfirmDialog({
    title: "¿Eliminar este registro?",
    message: "Se quitará del histórico y se actualizarán los puntos de la semana.",
    confirmText: "Eliminar registro",
    onConfirm: () => deleteRecentRecord(id, item)
  });
}

function deleteRecentRecord(id, item) {
  item.style.transition = "all .25s ease";
  item.style.transform = "translateX(20px)";
  item.style.opacity = "0";

  showToast("Registro eliminado");

  setTimeout(() => {
    home.recent = home.recent.filter(record => String(record.id) !== id);

    render();
    initEvents();
  }, 250);

  deleteHistory(id)
    .then(result => {
      if (!result || result.success === false) {
        throw new Error(result?.error || "No se pudo eliminar el registro");
      }
      loadHome();
    })
    .catch(error => {
      console.error(error);
      showToast("Error al eliminar");
      loadHome();
    });
}

function recentSection() {
  return `
    <section class="home-section">
      <div class="section-title">Últimas tareas añadidas</div>

      <div class="recent-list">
        ${renderRecentItems()}
      </div>

      <button class="history-link" id="openHistoryButton" type="button">
        Ver todo el historial
        <span class="material-symbols-rounded" aria-hidden="true">arrow_forward</span>
      </button>
    </section>
  `;
}

function renderRecentItems() {
  if (!home.recent.length) return `<p>No hay actividad reciente.</p>`;

  return home.recent.map(item => {
    const icon = CATEGORY_ICONS[item.categoriaId] || "category";
    const personClass = item.usuario === "Elena" ? "elena" : "tomas";
    return `
      <div class="recent-item" data-id="${escapeHTML(item.id)}">
        <span class="material-symbols-rounded recent-person-icon recent-person-icon--${personClass}" aria-hidden="true">${icon}</span>
        <div class="recent-info">
          <div class="task-name">${escapeHTML(item.nombre)}</div>
          <div class="task-subtitle"><span class="recent-person recent-person--${personClass}">${item.usuario}</span> · ${relativeDate(item.fecha)}</div>
        </div>
        <div class="task-points">${item.puntos} pts</div>
        <div class="recent-actions">
          <button class="delete-btn" type="button" aria-label="Eliminar registro">
            <span class="material-symbols-rounded" aria-hidden="true">close</span>
          </button>
        </div>
      </div>
    `;
  }).join("");
}

function relativeDate(value) {
  const date = new Date(value);
  const today = new Date();
  if (Number.isNaN(date.getTime())) return "";

  const dateDay = Date.UTC(
    date.getFullYear(),
    date.getMonth(),
    date.getDate()
  ) / 86400000;

  const todayDay = Date.UTC(
    today.getFullYear(),
    today.getMonth(),
    today.getDate()
  ) / 86400000;

  const diff = todayDay - dateDay;

  if (diff === 0) return "Hoy";
  if (diff === 1) return "Ayer";

  if (diff >= 2 && diff < 7) {
    return ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"][
      date.getDay()
    ];
  }

  return date.toLocaleDateString("es-ES", {
    day: "numeric",
    month: "short"
  });
}
