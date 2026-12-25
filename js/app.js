import { loadHome } from "../pages/home.js";
import { checkWeeklySummary } from "../components/weekly-summary.js";

async function start() {

    try {

        const home = await loadHome();
        void checkWeeklySummary(home);

        document.addEventListener("visibilitychange", () => {
            if (document.visibilityState === "visible") void checkWeeklySummary();
        });
        window.addEventListener("pageshow", event => {
            if (event.persisted) void checkWeeklySummary();
        });
        window.addEventListener("online", () => void checkWeeklySummary());

    } catch (error) {

        console.error(error);

        document.body.innerHTML = `

            <div style="padding:24px">

                <h2>Error al iniciar la aplicación</h2>

                <p>Consulta la consola del navegador para más información.</p>

            </div>

        `;

    }

}

document.addEventListener("DOMContentLoaded", start);