import { addCalendarDays } from './dates.js';
import { newId } from './model.js';

export function escapeText(value) {
  return value.replace(/\\/g, '\\\\').replace(/\r\n|\r|\n/g, '\\n').replace(/;/g, '\\;').replace(/,/g, '\\,');
}

// RFC 5545 §3.1: максимум 75 октетов, включая пробел продолжения.
export function foldLine(value) {
  const encoder = new TextEncoder();
  let line = '';
  let size = 0;
  const lines = [];
  for (const character of value) {
    const bytes = encoder.encode(character).length;
    if (size + bytes > 75) {
      lines.push(line);
      line = ' ';
      size = 1;
    }
    line += character;
    size += bytes;
  }
  lines.push(line);
  return lines.join('\r\n');
}

export function createCalendar(events, { applicationId = newId(), now = new Date() } = {}) {
  if (!Array.isArray(events) || !events.length) throw new Error('Нельзя выгрузить пустое расписание.');
  if (!/^[\w-]+$/u.test(applicationId)) throw new Error('Некорректный идентификатор выгрузки.');
  if (!(now instanceof Date) || !Number.isFinite(now.getTime()) || now.getUTCFullYear() < 1 || now.getUTCFullYear() > 9999) {
    throw new Error('Не удалось определить время создания файла.');
  }
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Cycle Planner//P1 RU//EN', 'CALSCALE:GREGORIAN'];
  const ids = new Set();
  for (const event of events) {
    if (typeof event.id !== 'string' || !event.id || ids.has(event.id)) throw new Error('Некорректный идентификатор события.');
    ids.add(event.id);
    if (typeof event.title !== 'string' || !event.title.trim() || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(event.title)) {
      throw new Error('Некорректное название события.');
    }
    const start = addCalendarDays(event.date, 0).replace(/-/g, '');
    const end = addCalendarDays(event.date, 1).replace(/-/g, '');
    lines.push('BEGIN:VEVENT',
      `UID:${applicationId}-${encodeURIComponent(event.id)}@cycle-planner.local`,
      `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${start}`, `DTEND;VALUE=DATE:${end}`,
      `SUMMARY:${escapeText(event.title)}`, 'TRANSP:TRANSPARENT', 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(foldLine).join('\r\n') + '\r\n';
}

export function calendarFilename(name, startDate) {
  const safeName = name.replace(/[<>:"/\\|?*\u0000-\u001f\u007f]/gu, '-').replace(/[. ]+$/u, '').trim().slice(0, 80) || 'цикл';
  return `${safeName}-${startDate}.ics`;
}
