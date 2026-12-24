import { renderNavbar } from "../components/navbar.js";
import { showToast } from "../components/toast.js";
import { navigate, getCurrentPage } from "../js/router.js";
import {
    getPointsConfiguration,
    hasPendingHistoryChange,
    updatePointsConfiguration
} from "../js/api.js";

const SETTINGS_CACHE_KEY = "tareas-hogar-settings-points-v1";
let settingsLoadRequest = 0;
let pointsSaveInProgress = false;

const SETTINGS_ICONS = {
    tasks: `<path d="m3 6 1.5 1.5L7 5M10 6h10M3 12l1.5 1.5L7 11M10 12h10M3 18l1.5 1.5L7 17M10 18h10"/>`,
    bonus: `<path d="M12 2.8 14.4 9l6.6 3-6.6 2.9-2.4 6.3-2.4-6.3L3 12l6.6-3L12 2.8Z"/>`,
    app: `<path d="M20 10a8 8 0 1 0-2 7.7M20 5v5h-5"/>`
};

function settingsHeading(id, icon, title) {
    return `<div class="settings-card-header">
        <span class="settings-card-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"
                stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${SETTINGS_ICONS[icon]}</svg>
        </span>
        <h3 id="${id}" class="settings-heading">${title}</h3>
    </div>`;
}

export async function loadSettings() {
    const requestId = ++settingsLoadRequest;
    const cachedPoints = readCachedPoints();

    document.getElementById("header").innerHTML = `<h2 class="settings-page-title">Ajustes</h2>`;
    document.getElementById("content").innerHTML = `
        <div class="settings-overview">
            <div id="pointsSettings"></div>
            <section class="settings-group settings-export" aria-labelledby="appUpdateHeading">
                ${settingsHeading("appUpdateHeading", "app", "Aplicación")}
                <p id="appUpdateHelp">Vuelve a cargar los archivos de la app sin borrar tus tareas, historial ni preferencias.</p>
                <output class="settings-help" id="appUpdateStatus" role="status"></output>
                <button id="appUpdateButton" class="secondary-button" type="button" aria-describedby="appUpdateHelp">
                    Restablecer caché
                </button>
            </section>
        </div>
    `;
    document.getElementById("appUpdateButton").addEventListener("click", updateApp);
    const pointsSettings = document.getElementById("pointsSettings");
    if (cachedPoints) {
        renderSettings(cachedPoints);
    } else {
        pointsSettings.innerHTML = `
            <p class="settings-loading">Cargando ajustes…</p>
        `;
    }
    renderNavbar("settings");

    try {
        const points = await getPointsConfiguration();
        if (
            requestId !== settingsLoadRequest ||
            getCurrentPage() !== "settings"
        ) return;

        writeCachedPoints(points);

        const form = document.getElementById("pointsForm");
        if (!form) {
            renderSettings(points);
        } else if (form.dataset.dirty !== "true") {
            updateSettingsFields(form, points);
        }
        document.querySelector(".settings-stale-note")?.remove();
    } catch (error) {
        console.error("No se pudieron cargar los ajustes:", error);
        if (
            requestId !== settingsLoadRequest ||
            getCurrentPage() !== "settings"
        ) return;

        if (document.getElementById("pointsForm")) {
            pointsSettings.insertAdjacentHTML(
                "afterbegin",
                `<p class="settings-help settings-stale-note">No se pudieron actualizar los ajustes. Se muestran los últimos valores cargados.</p>`
            );
        } else {
            pointsSettings.innerHTML = `
                <section class="settings-group settings-feedback">
                    <p>No se pudieron cargar los ajustes. Comprueba la conexión y vuelve a intentarlo.</p>
                </section>
            `;
        }
    }
}

function canUpdateApp(status) {
    if (hasPendingHistoryChange()) {
        status.textContent = "Espera a que termine el cambio del historial.";
        return false;
    }
    if (pointsSaveInProgress) {
        status.textContent = "Espera a que terminen de guardarse las reglas.";
        return false;
    }
    if (document.getElementById("pointsForm")?.dataset.dirty === "true") {
        status.textContent = "Guarda los cambios de las reglas antes de actualizar.";
        return false;
    }
    return true;
}

async function updateApp(event) {
    const button = event.currentTarget;
    const status = document.getElementById("appUpdateStatus");
    if (!canUpdateApp(status)) return;
    if (!HTMLScriptElement.supports?.("importmap")) {
        status.textContent = "Para usar esta opción, actualiza tu navegador.";
        return;
    }

    const url = new URL(window.location.href);
    url.searchParams.set("actualizar", String(Date.now()));
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 10000);
    let reopening = false;
    button.disabled = true;
    status.textContent = "Cargando los archivos de la app…";
    try {
        // Keep the current app open if the network or the deployment is unavailable.
        const response = await fetch(url, { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const page = new DOMParser().parseFromString(await response.text(), "text/html");
        if (!page.querySelector('meta[name="tareas-hogar-release"]')) {
            throw new Error("No se encontró la app en la respuesta");
        }
        if (!button.isConnected || !canUpdateApp(status)) return;

        status.textContent = "Abriendo la app de nuevo…";
        window.location.replace(url.href);
        reopening = true;
    } catch (error) {
        status.textContent = "No se pudo restablecer la caché. Comprueba la conexión y vuelve a intentarlo.";
    } finally {
        window.clearTimeout(timeout);
        if (!reopening) button.disabled = false;
    }
}

function readCachedPoints() {
    try {
        const saved = localStorage.getItem(SETTINGS_CACHE_KEY);
        if (!saved) return null;

        const points = JSON.parse(saved);
        if (
            !Number.isFinite(Number(points?.bonusDays)) ||
            !Number.isFinite(Number(points?.bonusPoints)) ||
            !Number.isFinite(Number(points?.maxBonus))
        ) return null;

        return points;
    } catch (error) {
        console.warn("No se pudo leer la caché de Ajustes:", error);
        return null;
    }
}

function writeCachedPoints(points) {
    if (
        !Number.isFinite(Number(points?.bonusDays)) ||
        !Number.isFinite(Number(points?.bonusPoints)) ||
        !Number.isFinite(Number(points?.maxBonus))
    ) return;

    try {
        localStorage.setItem(SETTINGS_CACHE_KEY, JSON.stringify({
            bonusDays: Number(points.bonusDays),
            bonusPoints: Number(points.bonusPoints),
            maxBonus: Number(points.maxBonus)
        }));
    } catch (error) {
        console.warn("No se pudo guardar la caché de Ajustes:", error);
    }
}

function updateSettingsFields(form, points) {
    form.elements.bonusDays.value = points.bonusDays;
    form.elements.bonusPoints.value = points.bonusPoints;
    form.elements.maxBonus.value = points.maxBonus;
}

function renderSettings(points) {
    document.getElementById("pointsSettings").innerHTML = `
        <section class="settings-group settings-export settings-management" aria-labelledby="manageTasksHeading">
            <div class="settings-management-inner">
                ${settingsHeading("manageTasksHeading", "tasks", "Gestión")}
                <p>Administra las tareas disponibles, sus puntos y el bonus de cada una.</p>
                <button id="manageTasksButton" class="secondary-button" type="button">
                    Gestionar tareas
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
                        stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="m9 6 6 6-6 6"/></svg>
                </button>
            </div>
        </section>

        <section class="settings-group settings-bonus" aria-labelledby="pointsHeading">
            ${settingsHeading("pointsHeading", "bonus", "Bonus por repetición")}
            <form id="pointsForm" class="category-form">
                <p class="settings-help">
                    Estas reglas se aplican solo a las tareas con el bonus activado en su ficha.
                </p>

                <div class="settings-fields">
                    <label class="settings-field">
                        <span>Días desde la última vez que se hizo la tarea</span>
                        <input
                            name="bonusDays"
                            type="number"
                            min="1"
                            step="1"
                            required
                            value="${escapeHtml(points.bonusDays)}"
                        >
                    </label>

                    <label class="settings-field">
                        <span>Puntos extra por cada periodo</span>
                        <input
                            name="bonusPoints"
                            type="number"
                            min="0"
                            step="1"
                            required
                            value="${escapeHtml(points.bonusPoints)}"
                        >
                    </label>

                    <label class="settings-field">
                        <span>Máximo de puntos extra por tarea</span>
                        <input
                            name="maxBonus"
                            type="number"
                            min="0"
                            step="1"
                            required
                            value="${escapeHtml(points.maxBonus)}"
                        >
                    </label>
                </div>

                <button class="primary-button" type="submit">
                    Guardar reglas
                </button>

                <p class="settings-help settings-example">
                    <strong>Ejemplo:</strong> con 7 días y 5 puntos, al hacer una tarea que lleva 7 días
                    sin registrarse suma 5 puntos extra. Cada periodo añade otros 5,
                    hasta el máximo indicado.
                </p>
            </form>
        </section>
    `;

    document
        .getElementById("manageTasksButton")
        .addEventListener("click", () => navigate("tasks"));

    document
        .getElementById("pointsForm")
        .addEventListener("submit", savePoints);

    document
        .getElementById("pointsForm")
        .addEventListener("input", event => {
            event.currentTarget.dataset.dirty = "true";
        });
}

async function savePoints(event) {
    event.preventDefault();

    if (pointsSaveInProgress) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    const fields = Array.from(form.elements);
    pointsSaveInProgress = true;
    fields.forEach(field => { field.disabled = true; });
    try {
        const savedPoints = {
            bonusDays: values.get("bonusDays"),
            bonusPoints: values.get("bonusPoints"),
            maxBonus: values.get("maxBonus")
        };
        const result = await runRequest(() => updatePointsConfiguration(savedPoints));
        if (result) {
            writeCachedPoints(savedPoints);
            form.dataset.dirty = "false";
            showToast("Reglas de puntos guardadas");
        }
    } finally {
        pointsSaveInProgress = false;
        fields.forEach(field => { field.disabled = false; });
    }
}

async function runRequest(action) {
    try {
        const result = await action();

        if (result?.success === false) {
            showToast(result.error || "No se pudo guardar");
            return null;
        }

        return result;
    } catch (error) {
        console.error("Error al guardar ajustes:", error);
        showToast("Error al guardar. Comprueba la conexión.");
        return null;
    }
}

function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[character]);
}