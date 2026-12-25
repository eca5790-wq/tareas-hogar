import { competitionWeek, formatCompetitionPoints, historyDay, pointLabel, PLAYERS } from './week.js';

export function countPoints(element, from, to, signed = false) {
  const write = value => {
    const number = `${signed && value >= 0 ? '+' : ''}${formatCompetitionPoints(value)}`;
    element.textContent = element.nodeType === Node.TEXT_NODE ? `${number} ` : number;
  };
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  if (motion.matches || from === to) return write(to);

  let started;
  const integer = Number.isInteger(from) && Number.isInteger(to);
  function frame(now) {
    const parent = element.nodeType === Node.TEXT_NODE ? element.parentElement : element;
    if (!element.isConnected || !parent?.closest('.toast.show, .competition-box')) return;
    started ??= now;
    const progress = motion.matches ? 1 : Math.min(1, (now - started) / 520);
    const value = from + (to - from) * (1 - (1 - progress) ** 2);
    write(progress === 1 ? to : integer ? Math.round(value) : Math.round(value * 100) / 100);
    if (progress < 1) window.requestAnimationFrame(frame);
  }
  write(from);
  window.requestAnimationFrame(frame);
}

export function ledAfterRegistration(data, { user, id, points, date }) {
  const other = PLAYERS.find(name => name !== user);
  if (!PLAYERS.includes(user) || !id || !Number.isFinite(points) || points <= 0) return false;
  const latest = data?.recent?.[0];
  const week = competitionWeek();
  const start = data?.weekDetails?.weekStart;
  const end = data?.weekDetails?.weekEnd;
  // Only credit the latest confirmed entry and use the actual scoreboard, including carryover.
  if (start !== week.start || !end || !date || date < start || date > end ||
      !latest || String(latest.id) !== String(id) || latest.usuario !== user ||
      latest.puntos == null || Number(latest.puntos) !== points || historyDay(latest.fecha) !== date) return false;
  const total = data.week?.[user];
  const rival = data.week?.[other];
  return Number.isFinite(total) && Number.isFinite(rival) && total > rival && total - points <= rival;
}

export function registeredPointsLabel(points) {
  const sign = points >= 0 ? '+' : '';
  return `${sign}${formatCompetitionPoints(points)} ${pointLabel(points)}`;
}
