// A calendar date in the household's timezone, independent of the device timezone.
const madridDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit'
});
const pointsFormat = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 10 });
const rangeFormat = new Intl.DateTimeFormat('es-ES', {
  timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric'
});

export const PLAYERS = ['Elena', 'Tomás'];
export const formatCompetitionPoints = value => pointsFormat.format(value);
export const pointLabel = value => value === 1 ? 'punto' : 'puntos';

function dayKey(date) {
  const parts = Object.fromEntries(madridDate.formatToParts(date).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function shiftDay(key, amount) {
  const date = new Date(`${key}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + amount);
  return date.toISOString().slice(0, 10);
}

export function competitionWeek(now = new Date()) {
  const today = dayKey(now);
  const day = new Date(`${today}T00:00:00Z`).getUTCDay();
  const start = shiftDay(today, -((day + 6) % 7));
  return { start, previous: shiftDay(start, -7), previousEnd: shiftDay(start, -1) };
}

export function historyDay(value) {
  if (typeof value !== 'string' || !value) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : dayKey(date);
}

export function closedWeekLabel(week) {
  const start = new Date(`${week.previous}T00:00:00Z`);
  const end = new Date(`${week.previousEnd}T00:00:00Z`);
  return rangeFormat.formatRange(start, end);
}
