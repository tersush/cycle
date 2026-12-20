import { validateTemplate } from './model.js';

const DAY_MS = 86_400_000;

function parseDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error('Выберите дату события.');
  }
  const [year, month, day] = value.split('-').map(Number);
  // setUTCFullYear корректно работает и для 0001–0099 в отличие от Date.UTC.
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  date.setUTCHours(0, 0, 0, 0);
  if (year < 1 || date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    throw new Error('Укажите существующую календарную дату.');
  }
  return date;
}

export function addCalendarDays(value, offset) {
  if (!Number.isInteger(offset)) throw new Error('Смещение даты должно быть целым числом дней.');
  const date = parseDate(value);
  date.setUTCDate(date.getUTCDate() + offset);
  if (!Number.isFinite(date.getTime()) || date.getUTCFullYear() < 1 || date.getUTCFullYear() > 9999) {
    throw new Error('Расписание выходит за допустимые границы дат (0001–9999).');
  }
  return date.toISOString().slice(0, 10);
}

export function calculateSchedule(template, startDate, anchorItemId = null) {
  validateTemplate(template, { requireItems: true });
  parseDate(startDate);
  const anchor = anchorItemId === null ? null : template.items.find(item => item.id === anchorItemId);
  if (anchorItemId !== null && !anchor) {
    throw new Error('Выбранного события больше нет в шаблоне. Выберите другое событие.');
  }
  const anchorIndex = anchor?.dayIndex ?? Math.min(...template.items.map(item => item.dayIndex));
  return [...template.items]
    .sort((a, b) => a.dayIndex - b.dayIndex)
    .map(item => ({
      id: item.id,
      title: item.title,
      date: addCalendarDays(startDate, item.dayIndex - anchorIndex),
    }));
}

export function calendarDayDifference(a, b) {
  return (parseDate(b).getTime() - parseDate(a).getTime()) / DAY_MS;
}
