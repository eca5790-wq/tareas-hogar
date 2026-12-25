import { countPoints, registeredPointsLabel } from "../js/registration-feedback.js";

let timer = null;

export function showToast(message, options = {}) {

    const config = typeof options === "number"
        ? { duration: options }
        : options;

    const {
        duration = 2500,
        actionLabel = "",
        onAction = null,
        points = NaN,
        person = ""
    } = config;

    let toast = document.getElementById("toast");

    if (!toast) {

        toast = document.createElement("div");

        toast.id = "toast";

        toast.className = "toast";

        document.body.appendChild(toast);

    }

    const hasPoints = Number.isFinite(points);
    toast.classList.toggle("toast--registration", hasPoints);
    toast.classList.toggle("toast--registration-tomas", hasPoints && person === "Tomás");
    toast.classList.remove("toast--lead");
    toast.innerHTML = hasPoints ? `
        <span class="registration-medal" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 4 4L19 6"/></svg>
            <span class="registration-spark spark-one">✦</span><span class="registration-spark spark-two">✧</span><span class="registration-spark spark-three">✦</span>
        </span>
        <span class="toast-message">
            <span>Tarea registrada</span>
            <span class="registration-earned"><span class="registration-amount" aria-hidden="true"></span> <span aria-hidden="true">pts</span><span class="feedback-sr-only"></span></span>
            <span class="registration-lead" hidden></span>
        </span>` : `<span class="toast-message"></span>`;

    const messageNode = toast.querySelector(".toast-message");
    const announce = text => {
        const region = document.getElementById("toast-announcement");
        if (!region) return;
        region.textContent = "";
        window.requestAnimationFrame(() => {
            if (messageNode.isConnected) region.textContent = text;
        });
    };
    if (hasPoints) {
        toast.querySelector(".registration-earned .feedback-sr-only").textContent = registeredPointsLabel(points);
    } else {
        messageNode.textContent = message;
    }
    announce(message);

    if (actionLabel && onAction) {

        const action = document.createElement("button");

        action.type = "button";
        action.className = "toast-action";
        action.textContent = actionLabel;

        action.onclick = () => {

            clearTimeout(timer);

            toast.classList.remove("show");

            onAction();

        };

        toast.appendChild(action);

    }

    toast.classList.add("show");
    if (hasPoints) countPoints(toast.querySelector(".registration-amount"), 0, points, true);

    clearTimeout(timer);

    timer = setTimeout(() => {

        toast.classList.remove("show");

    }, duration);

    return {
        celebrate() {
            if (!hasPoints || !messageNode.isConnected || !toast.classList.contains("show") ||
                toast.classList.contains("toast--lead")) return;
            const lead = messageNode.querySelector(".registration-lead");
            lead.textContent = `${person} se pone por delante`;
            lead.hidden = false;
            toast.classList.add("toast--lead");
            announce(lead.textContent);
        }
    };

}