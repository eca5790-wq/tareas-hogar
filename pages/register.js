import { renderNavbar } from "../components/navbar.js";
import { registerTask, getHomeData, getRegisterScreen, deleteHistory } from "../js/api.js";
import { APP } from "../js/config.js";
import { showToast } from "../components/toast.js";
import { CATEGORY_ICONS } from "../js/constants.js";
import { getCurrentPage } from "../js/router.js";
import { ledAfterRegistration, registeredPointsLabel } from "../js/registration-feedback.js";

function categoryColorClass(categoryId) {
  const id = Number(categoryId);
  return Number.isInteger(id) && id >= 1 && id <= 8
    ? `category-color-${id}`
    : "category-color-default";
}

const REGISTER_CACHE_PREFIX = "tareas-hogar-api-v1:registerScreen:";
const QUICK_TASK_LIMIT = 3;
const REGISTER_CACHE_MAX_AGE = 24 * 60 * 60 * 1000;

let screenData = createEmptyScreenData();
let registerLoadRequest = 0;
let isLoading = false;
let currentSearchText = "";
const openCategoryIds = new Set();
const pendingTaskIds = new Set();

function createEmptyScreenData() {
  return {
    frequent: [],
    today: [],
    categories: []
  };
}

function normalizeScreenData(data) {
  if (!data || typeof data !== "object" || data.success === false) {
    throw new Error(data?.error || "Respuesta de Registro no válida");
  }

  return {
    frequent: Array.isArray(data.frequent) ? data.frequent : [],
    today: Array.isArray(data.today) ? data.today : [],
    categories: Array.isArray(data.categories) ? data.categories : []
  };
}

function readRegisterCache(user) {
  const key =
    REGISTER_CACHE_PREFIX + JSON.stringify({ user });

  try {
    const saved = localStorage.getItem(key);
    if (!saved) return null;

    const entry = JSON.parse(saved);

    if (
      !entry ||
      !entry.savedAt ||
      Date.now() - entry.savedAt > REGISTER_CACHE_MAX_AGE
    ) {
      return null;
    }

    return normalizeScreenData(entry.data);
  } catch (error) {
    console.warn("No se pudo leer la caché de Registro:", error);
    return null;
  }
}

export async function loadRegister() {
  const user = APP.currentUser;
  const requestId = ++registerLoadRequest;
  currentSearchText = "";
  openCategoryIds.clear();
  const cachedData = readRegisterCache(user);

  screenData = cachedData || createEmptyScreenData();
  isLoading = !cachedData;

  renderPage();
  renderScreen(getFilteredData());
  renderNavbar("register");
  initEvents();

  try {
    const response = await getRegisterScreen(user);

    if (requestId !== registerLoadRequest || user !== APP.currentUser || getCurrentPage() !== "register") {
      return;
    }

    screenData = normalizeScreenData(response);
    isLoading = false;

    renderScreen(getFilteredData(currentSearchText));
  } catch (error) {
    console.error("No se pudo cargar Registro:", error);

    if (requestId !== registerLoadRequest || user !== APP.currentUser || getCurrentPage() !== "register") {
      return;
    }

    isLoading = false;
    renderScreen(getFilteredData(currentSearchText));

    showToast(
      cachedData
        ? "No se pudieron actualizar las tareas"
        : "No se pudieron cargar las tareas"
    );
  }
}

function renderPage() {
  const profileName = APP.currentUser;
  const profileClass = profileName === "Tomás" ? " register-profile--tomas" : "";
  document.getElementById("header").innerHTML = `
    <h2>Registrar</h2>
    <p class="register-profile${profileClass}">
      <span>Registrando como</span>
      <strong>${escapeHTML(profileName)}</strong>
    </p>
  `;

  document.getElementById("content").innerHTML = `
    <div class="register-date-field">
      <label for="registerDate">¿Qué día hiciste la tarea?</label>
      <input id="registerDate" class="register-date-input" type="date">
      <small>Puedes elegir cualquier día de esta semana hasta hoy.</small>
    </div>

    <div class="search-box register-search-box">
      <span class="material-symbols-rounded" aria-hidden="true">search</span>

      <input
        id="searchTask"
        class="search-input"
        type="text"
        placeholder="Buscar una tarea..."
        aria-label="Buscar una tarea"
      >
    </div>

    <div id="taskContainer"></div>
  `;

  const dateInput = document.getElementById("registerDate");
  const today = new Date();
  const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  dateInput.min = formatLocalDate(monday);
  dateInput.max = formatLocalDate(today);
  dateInput.value = dateInput.max;
}

function formatLocalDate(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function initEvents() {
  document
    .getElementById("searchTask")
    ?.addEventListener("input", search);

  document
    .getElementById("taskContainer")
    ?.addEventListener("click", handleTaskClick);

  document
    .getElementById("taskContainer")
    ?.addEventListener("toggle", handleCategoryToggle, true);
}

function search(event) {
  currentSearchText = event.target.value.trim().toLowerCase();
  renderScreen(getFilteredData(currentSearchText));
}

function handleCategoryToggle(event) {
  const category = event.target;
  if (!category.matches?.("details.register-category")) return;

  const id = String(category.dataset.categoryId || "");
  if (!id) return;

  if (category.open) openCategoryIds.add(id);
  else openCategoryIds.delete(id);
}

function getFilteredData(searchText = "") {
  if (!searchText) return screenData;

  return {
    ...screenData,
    categories: screenData.categories
      .map(category => ({
        ...category,
        tareas: (category.tareas || []).filter(task =>
          String(task.nombre || "").toLowerCase().includes(searchText)
        )
      }))
      .filter(category => category.tareas.length)
  };
}

function getQuickTasks(data) {
  // Do not repeat tasks already listed in "Te toca hoy" on Home.
  const todayIds = new Set(data.today.map(task => String(task?.id)));
  const tasksById = new Map(data.categories.flatMap(category =>
    (category.tareas || []).map(task => [String(task.id), task])
  ));
  const selected = new Map();

  for (const task of data.frequent) {
    if (task?.id == null || task.id === "") continue;
    const id = String(task.id);
    if (todayIds.has(id) || selected.has(id) || !tasksById.has(id)) continue;
    selected.set(id, tasksById.get(id));
    if (selected.size === QUICK_TASK_LIMIT) break;
  }

  return [...selected.values()];
}

function renderQuickTasks(tasks) {
  if (!tasks.length) return "";

  return `
    <section class="register-quick" aria-labelledby="registerQuickTitle">
      <h3 id="registerQuickTitle" class="section-title">Accesos rápidos</h3>
      <div class="register-quick-list">
        ${tasks.map(renderTask).join("")}
      </div>
    </section>
  `;
}

function renderScreen(data) {
  const container = document.getElementById("taskContainer");
  if (!container) return;

  if (!data.categories.length) {
    container.innerHTML = isLoading
      ? `<p>Cargando tareas...</p>`
      : `<p>No hay tareas disponibles.</p>`;
    return;
  }

  const searching = Boolean(currentSearchText);
  const quick = searching ? "" : renderQuickTasks(getQuickTasks(data));
  const categories = data.categories.map(category => renderCategory(category, searching)).join("");
  container.innerHTML = quick + categories;
}

function renderCategory(category, searchActive = false) {
  const icon = CATEGORY_ICONS[category.id] || "category";
  const id = String(category.id ?? category.nombre ?? "");
  const open = searchActive || openCategoryIds.has(id);
  const tasks = category.tareas || [];

  return `
    <details class="card register-category" data-category-id="${escapeHTML(id)}" ${open ? "open" : ""}>
      <summary class="register-category-summary">
        <span class="material-symbols-rounded category-icon ${categoryColorClass(category.id)}" aria-hidden="true">${icon}</span>
        <span class="register-category-name">${escapeHTML(category.nombre || "Categoría")}</span>
        <span class="register-category-count">${tasks.length}</span>
        <span class="material-symbols-rounded register-category-chevron" aria-hidden="true">expand_more</span>
      </summary>

      <div class="card-content">
        ${tasks.map(renderTask).join("")}
      </div>
    </details>
  `;
}

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>\"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;"
  })[character]);
}

function renderTask(task) {
  const id = String(task.id);
  const isPending = pendingTaskIds.has(id);
  const total = Number(task.puntosTotales ?? task.puntos) || 0;
  const bonus = Number(task.bonus) || 0;
  const bonusChip = bonus > 0 ? `<span class="points-bonus">+${bonus} extra</span>` : "";
  const bonusClass = bonus > 0 ? " register-task-button--bonus" : "";

  return `
    <button type="button" class="task-item register-task-button${bonusClass}" data-id="${escapeHTML(id)}" aria-disabled="${isPending}">
      <span class="task-name">${escapeHTML(task.nombre || "Tarea")}</span>
      <span class="task-points">
        <span class="task-points-value" ${isPending ? "hidden" : ""}>+${total}${bonusChip}</span>
        <span class="register-task-status" role="status">${isPending ? "Guardando…" : ""}</span>
      </span>
    </button>
  `;
}

function setTaskPending(id, isPending) {
  if (isPending) pendingTaskIds.add(id);
  else pendingTaskIds.delete(id);

  // A search or a fresh response can replace the original row while saving.
  document.querySelectorAll("#taskContainer .task-item").forEach(row => {
    if (row.dataset.id !== id) return;
    row.setAttribute("aria-disabled", String(isPending));
    row.querySelector(".task-points-value").hidden = isPending;
    row.querySelector(".register-task-status").textContent = isPending ? "Guardando…" : "";
  });
}

async function handleTaskClick(event) {
  const item = event.target.closest(".task-item");
  if (!item || pendingTaskIds.has(item.dataset.id)) return;

  const id = item.dataset.id;
  const user = APP.currentUser;
  setTaskPending(id, true);

  try {
    const date = document.getElementById("registerDate")?.value;
    const result = await registerTask(id, user, date);

    if (!result || result.success === false) {
      throw new Error(result?.error || "No se pudo registrar la tarea");
    }

    const points = result.points == null ? NaN : Number(result.points);
    const feedback = showToast(
      Number.isFinite(points)
        ? `Tarea registrada · ${registeredPointsLabel(points)}`
        : "Tarea registrada",
      {
        points,
        person: user,
        actionLabel: result.historyId ? "Deshacer" : "",
        duration: 5000,
        onAction: result.historyId
          ? () => undoRegistration(result.historyId)
          : null
      }
    );
    if (result.success === true && result.historyId && points > 0 && APP.currentUser === user && getCurrentPage() === "register") {
      void getHomeData(user).then(data => {
        if (APP.currentUser === user && getCurrentPage() === "register" &&
            ledAfterRegistration(data, { user, id: result.historyId, points, date })) feedback.celebrate();
      }).catch(() => { /* The confirmed registration still gets its normal feedback. */ });
    }
  } catch (error) {
    console.error(error);
    showToast("Error al guardar");
  } finally {
    setTaskPending(id, false);
  }
}

async function undoRegistration(historyId) {
  try {
    await deleteHistory(historyId);
    showToast("Registro deshecho");
  } catch (error) {
    console.error("No se pudo deshacer el registro:", error);
    showToast("No se pudo deshacer.");
  }
}
