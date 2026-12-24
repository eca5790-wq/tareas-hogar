import { APP } from "../js/config.js";
import { getHomeData, getRegisterScreen, registerTask, deleteHistory, clearCache } from "../js/api.js";
import { renderNavbar } from "../components/navbar.js";
import { navigate, getCurrentPage } from "../js/router.js";
import { showToast } from "../components/toast.js";
import { openConfirmDialog } from "../components/dialog.js";
import { CATEGORY_ICONS } from "../js/constants.js";


const HOME_CACHE_PREFIX = "tareas-hogar-home-v1:";
const HOME_CACHE_MAX_AGE = 24 * 60 * 60 * 1000;

let home = createEmptyHome();
let homeLoadRequest = 0;
let pendingTodayId = null;

function createEmptyHome() {
  return {
    today: [],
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
  }

  prefetchRegisterScreen(user);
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

  const recentList = document.querySelector(".recent-list");
  if (recentList) recentList.innerHTML = renderRecentItems();
}

function updateCompetitionDOM() {
  const people = [
    { name: "Elena", key: "Elena", personClass: "elena", other: "Tomás" },
    { name: "Tomás", key: "Tomás", personClass: "tomas", other: "Elena" }
  ];

  people.forEach(person => {
    const row = document.querySelector(`.competition-row--${person.personClass}`);
    if (!row) return;

    const points = Number(home.week[person.key]) || 0;
    const winner = points > (Number(home.week[person.other]) || 0);
    row.classList.toggle("winner", winner);

    const score = row.querySelector(".competition-score");
    if (score) score.textContent = `${points} pts`;

    const fill = row.querySelector(".competition-fill");
    if (fill) {
      const width = Math.max(8, Math.min(100, Math.round((points / 100) * 100)));
      fill.dataset.width = String(width);
      fill.style.width = `${width}%`;
    }

    const name = row.querySelector(".competition-name");
    const icon = name?.querySelector(".winner-icon");
    if (winner && name && !icon) {
      name.insertAdjacentHTML(
        "beforeend",
        '<span class="material-symbols-rounded winner-icon">workspace_premium</span>'
      );
    } else if (!winner && icon) {
      icon.remove();
    }

    const scoreBlock = row.querySelector(".competition-score-block");
    let carryover = row.querySelector(".competition-breakdown");
    const carryoverPoints = Number(home.weekDetails.carryover[person.key]) || 0;

    if (carryoverPoints > 0 && scoreBlock) {
      if (!carryover) {
        carryover = document.createElement("div");
        carryover.className = "task-points-sub competition-breakdown";
        scoreBlock.appendChild(carryover);
      }
      carryover.innerHTML = `<span class="competition-carryover">${carryoverPoints} de la semana pasada</span>`;
    } else if (carryover) {
      carryover.remove();
    }
  });

  const box = document.querySelector(".competition-box");
  const oldRecord = box?.querySelector(".competition-record");
  if (box) {
    if (home.record && oldRecord) {
      oldRecord.textContent = `Récord semanal más reciente · ${home.record.points} pts · ${home.record.user}`;
    } else if (home.record && !oldRecord) {
      box.insertAdjacentHTML("beforeend", recordMini());
    } else if (!home.record && oldRecord) {
      oldRecord.remove();
    }
  }
}

function competitionSection() {
  const elenaPoints = home.week.Elena;
  const tomasPoints = home.week["Tomás"];
  const details = home.weekDetails;

  return `
    <section class="home-section">
      <div class="section-title">Competición semanal</div>

      <div class="competition-box">
        ${competitionRow("Elena", elenaPoints, tomasPoints, details.carryover.Elena, details.earned.Elena)}
        ${competitionRow("Tomás", tomasPoints, elenaPoints, details.carryover["Tomás"], details.earned["Tomás"])}
        ${recordMini()}
      </div>
    </section>
  `;
}

function competitionRow(name, points, otherPoints, carryover = 0, earned = 0) {
  const MAX_POINTS = 100;
  const width = Math.max(
    8,
    Math.min(100, Math.round((points / MAX_POINTS) * 100))
  );
  const winner = points > otherPoints;
  const personClass = name === "Elena" ? "elena" : "tomas";

  return `
    <div class="competition-row competition-row--${personClass}${winner ? " winner" : ""}">
      <div class="competition-top">
        <div class="competition-name">
          ${name}
          ${
            winner
              ? `<span class="material-symbols-rounded winner-icon">
                   workspace_premium
                 </span>`
              : ""
          }
        </div>

        <div class="competition-score-block">
          <div class="competition-score">${points} pts</div>
          ${
            carryover > 0
              ? `<div class="task-points-sub competition-breakdown">
                   <span class="competition-carryover">
                     ${carryover} de la semana pasada
                   </span>
                 </div>`
              : ""
          }
        </div>
      </div>

      <div class="competition-bar">
        <div class="competition-fill" data-width="${width}"></div>
      </div>
    </div>
  `;
}

function recordMini() {
  if (!home.record) return "";

  return `
    <div class="competition-record">
      <span>
        Récord semanal más reciente · ${home.record.points} pts ·
        ${home.record.user}
      </span>
    </div>
  `;
}

function initEvents() {
  document
    .querySelector(".today-list")
    ?.addEventListener("click", handleTodayClick);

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

  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      document.querySelectorAll(".competition-fill").forEach(element => {
        element.style.width = element.dataset.width + "%";
      });
    });
  });
}

function showTodayPending() {
  document.querySelectorAll(".today-task").forEach(card => {
    const saving = card.dataset.id === pendingTodayId;
    card.setAttribute("aria-disabled", String(pendingTodayId !== null));
    card.toggleAttribute("data-saving", saving);
    card.querySelector(".today-points").hidden = saving;
    card.querySelector(".today-task-status").textContent = saving ? "Guardando…" : "";
  });

  const status = document.querySelector(".today-announcement");
  const announcement = pendingTodayId === null ? "" : "Guardando tarea…";
  if (status && status.textContent !== announcement) status.textContent = announcement;
}

async function handleTodayClick(event) {
  const card = event.target.closest(".today-task");
  // En Inicio solo se envía un registro a la vez, aunque se vuelva a pintar la lista.
  if (!card || pendingTodayId !== null) return;

  const id = card.dataset.id;
  const task = home.today.find(item => String(item.id) === id);
  if (!task) return;

  const user = APP.currentUser;
  const now = new Date();
  pendingTodayId = id;
  showTodayPending();

  try {
    const result = await registerTask(id, user, formatLocalDate(now));
    if (result?.success !== true) {
      throw new Error(result?.error || "No se confirmó el registro");
    }

    pendingTodayId = null;
    const points = result.points == null ? NaN : Number(result.points);
    const historyId = result.historyId;

    if (getCurrentPage() === "home") {
      home.today = home.today.filter(item => String(item.id) !== id);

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
        home.week[user] += points;
        home.weekDetails.earned[user] += points;
      }

      updateRenderedHome();
    }

    showToast(
      Number.isFinite(points) ? `Tarea registrada · +${points} pts` : "Tarea registrada",
      {
        actionLabel: historyId ? "Deshacer" : "",
        duration: 5000,
        onAction: historyId ? () => undoRegistration(historyId) : null
      }
    );
    refreshHomeAfterHistoryChange({ saveRendered: Boolean(historyId) && Number.isFinite(points) });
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
    void loadHome({ keepRendered: true });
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
        <span class="today-points">${Number(task.puntos) || 0} pts</span>
        <span class="today-task-status"></span>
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