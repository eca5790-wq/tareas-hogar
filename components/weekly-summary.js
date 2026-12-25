import { getHistoryPage, getHomeData, hasPendingHistoryChange } from '../js/api.js';
import { APP } from '../js/config.js';
import { closedWeekLabel, competitionWeek, formatCompetitionPoints, historyDay, PLAYERS, pointLabel } from '../js/week.js';

// The first recap is for 21–27 December, not a retroactive alert on rollout.
const firstSummaryMonday = '2026-12-28';
const seenKey = 'tareas-hogar-weekly-summary-last-seen-v1';
let seenInThisOpen = '';
let checking = false;

function alreadySeen(weekStart) {
  if (seenInThisOpen >= weekStart) return true;
  try { return localStorage.getItem(seenKey) >= weekStart; } catch { return false; }
}

async function getClosedScores(week) {
  const points = Object.fromEntries(PLAYERS.map(person => [person, 0]));
  const ids = new Set();
  let offset = 0;
  for (let page = 0; page < 100; page++) {
    const result = await getHistoryPage(offset, 50);
    if (!Array.isArray(result?.items) || typeof result.hasMore !== 'boolean') return null;
    for (const row of result.items) {
      if (!PLAYERS.includes(row?.usuario)) continue;
      const date = historyDay(row.fecha);
      const id = String(row.id ?? '');
      if (!date || !id || row.puntos == null || !Number.isFinite(Number(row.puntos))) return null;
      if (ids.has(id) || date < week.previous || date > week.previousEnd) continue;
      ids.add(id);
      points[row.usuario] += Number(row.puntos);
    }
    if (!result.hasMore) return points;
    if (!Number.isInteger(result.nextOffset) || result.nextOffset <= offset) return null;
    offset = result.nextOffset;
  }
  return null;
}

const cup = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <path d="M7 4h10v6a5 5 0 0 1-10 0V4Zm0 2H3v1.5A4.5 4.5 0 0 0 7.8 12M17 6h4v1.5a4.5 4.5 0 0 1-4.8 4.5M12 15v5m-4 0h8"/>
  <path d="m12 7.1.55 1.15 1.27.18-.92.89.22 1.25-1.12-.59-1.12.59.22-1.25-.92-.89 1.27-.18Z" fill="currentColor" stroke="none"/>
</svg>`;

function showSummary(week, winner, points, carryover) {
  if (document.querySelector('dialog[open], #confirmDialogOverlay, #dialogOverlay')) return false;
  const dialog = document.createElement('dialog');
  if (typeof dialog.showModal !== 'function') return false;
  dialog.className = 'weekly-summary';
  dialog.setAttribute('aria-labelledby', 'weekly-summary-title');
  dialog.setAttribute('aria-describedby', 'weekly-summary-date');
  const carry = PLAYERS.filter(person => carryover[person] > 0);
  dialog.innerHTML = `
    <section class="weekly-summary-hero">
      <form method="dialog"><button class="weekly-summary-close" type="submit" aria-label="Cerrar resumen">×</button></form>
      <span class="weekly-summary-trophy" aria-hidden="true">${cup}</span>
      <p class="weekly-summary-kicker">Cierre semanal</p>
      <h2 id="weekly-summary-title">${winner ? `${winner} ganó la semana` : 'Semana en empate'}</h2>
      <p class="weekly-summary-date" id="weekly-summary-date">${closedWeekLabel(week)}</p>
    </section>
    <div class="weekly-summary-body">
      <h3>Puntos ganados esa semana</h3>
      <dl class="weekly-summary-scores">${PLAYERS.map((person, i) => `
        <div class="weekly-summary-score weekly-summary-score--${i ? 'tomas' : 'elena'}">
          <dt>${person}</dt>
          <dd>${formatCompetitionPoints(points[person])} <span>pts</span></dd>
        </div>`).join('')}</dl>
      <div class="weekly-summary-carry">
        <span class="weekly-summary-arrow" aria-hidden="true">↗</span>
        <div>
          <h3>Arrastre para la nueva semana</h3>
          <p>${carry.length ? carry.map(person => `${person} empieza con <strong>${formatCompetitionPoints(carryover[person])} ${pointLabel(carryover[person])}</strong> de arrastre.`).join(' ') : 'Los dos empezáis sin puntos de arrastre.'}</p>
        </div>
      </div>
      <form method="dialog"><button class="weekly-summary-continue" type="submit" autofocus>¡A por la semana!</button></form>
    </div>`;
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  document.body.append(dialog);
  try { dialog.showModal(); } catch { dialog.remove(); return false; }
  return true;
}

export async function checkWeeklySummary(initialHome) {
  const week = competitionWeek();
  if (week.start < firstSummaryMonday || checking || document.visibilityState !== 'visible' ||
      alreadySeen(week.start) || hasPendingHistoryChange()) return;
  checking = true;
  try {
    const home = initialHome ?? await getHomeData(APP.currentUser);
    const carryover = home?.weekDetails?.carryover;
    if (home?.weekDetails?.weekStart !== week.start || !carryover ||
        !PLAYERS.every(person => Number.isFinite(carryover[person]) && carryover[person] >= 0)) return;
    const points = await getClosedScores(week);
    if (!points || document.visibilityState !== 'visible' || alreadySeen(week.start) ||
        hasPendingHistoryChange() || competitionWeek().start !== week.start) return;
    const [a, b] = PLAYERS;
    const winner = points[a] === points[b] ? null : points[a] > points[b] ? a : b;
    const known = home.stats?.weeklyHistory?.find(item => item.week === week.previous);
    if (known && known.winner !== winner) return;
    const showOnce = () => {
      if (alreadySeen(week.start) || document.visibilityState !== 'visible' ||
          competitionWeek().start !== week.start || hasPendingHistoryChange()) return;
      if (!showSummary(week, winner, points, carryover)) return;
      seenInThisOpen = week.start;
      try { localStorage.setItem(seenKey, week.start); } catch { /* Keep the in-memory marker. */ }
    };
    // Serialize the final check and marker when two tabs open at the same time.
    if (navigator.locks?.request) await navigator.locks.request(seenKey, showOnce);
    else showOnce();
  } catch (error) {
    // The app remains usable offline. Retry on the next foreground or online event.
    console.warn('No se pudo cargar el resumen semanal:', error);
  } finally {
    checking = false;
  }
}
