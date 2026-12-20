import { test } from 'node:test';
import assert from 'node:assert/strict';
import ICAL from 'ical.js';
import { calculateSchedule } from '../src/dates.js';
import { calendarFilename, createCalendar, escapeText, foldLine } from '../src/ical.js';
import { template } from './helpers.js';

const options = { applicationId: 'run-1', now: new Date('2026-12-08T12:34:56Z') };
const parse = data => new ICAL.Component(ICAL.parse(data)).getAllSubcomponents('vevent').map(component => new ICAL.Event(component));

test('независимый парсер читает кириллицу, даты и отдельные однодневные события', () => {
  const source = template([
    { id: 'a', title: 'Бронь: Москва, отель; номер \\ 5', dayIndex: 2 },
    { id: 'b', title: 'Написать\nучастникам', dayIndex: 2 },
    { id: 'c', title: 'Рассылка', dayIndex: 4 },
  ]);
  const result = createCalendar(calculateSchedule(source, '2026-12-31'), options);
  const events = parse(result);
  assert.deepEqual(events.map(event => event.summary), source.items.map(item => item.title));
  assert.deepEqual(events.map(event => event.startDate.toString()), ['2026-12-31', '2026-12-31', '2027-01-02']);
  assert.deepEqual(events.map(event => event.endDate.toString()), ['2027-01-01', '2027-01-01', '2027-01-03']);
  for (const event of events) {
    assert.equal(event.startDate.isDate, true);
    assert.equal(event.component.getFirstPropertyValue('transp'), 'TRANSPARENT');
    assert.equal(event.component.getFirstPropertyValue('dtstamp').toString(), '2026-12-08T12:34:56Z');
  }
  assert.equal(new Set(events.map(event => event.uid)).size, 3);
  assert.ok(result.endsWith('\r\n'));
  assert.equal(result.replaceAll('\r\n', '').includes('\n'), false);
});

test('длинные строки учитывают UTF-8 и не разрывают кириллицу и emoji', () => {
  const title = 'Длинная задача: 🧩📅 '.repeat(22);
  const result = createCalendar([{ id: 'a', title, date: '2028-02-29' }], options);
  for (const line of result.split('\r\n')) assert.ok(Buffer.byteLength(line, 'utf8') <= 75, line);
  assert.equal(parse(result)[0].summary, title);
  assert.equal(foldLine('я'.repeat(80)).replaceAll('\r\n ', ''), 'я'.repeat(80));
});

test('переводы строки в названии не создают свойства или события', () => {
  const title = 'Тест\r\nEND:VEVENT\nBEGIN:VEVENT\rSUMMARY:подмена';
  const events = parse(createCalendar([{ id: 'a\r\nSUMMARY:x', title, date: '2026-12-10' }], options));
  assert.equal(events.length, 1);
  assert.equal(events[0].summary, title.replace(/\r\n|\r/g, '\n'));
  assert.equal(escapeText('а,б;в\\г\nд'), 'а\\,б\\;в\\\\г\\nд');
});

test('UID стабилен для одного результата и отличается для нового применения', () => {
  const schedule = calculateSchedule(template(), '2026-12-10');
  const first = parse(createCalendar(schedule, options)).map(event => event.uid);
  assert.deepEqual(parse(createCalendar(schedule, options)).map(event => event.uid), first);
  assert.notDeepEqual(parse(createCalendar(schedule)).map(event => event.uid), first);
  assert.throws(() => createCalendar([]));
  assert.throws(() => createCalendar([{ id: 'a', title: 'x', date: '9999-12-31' }], options));
});

test('имя скачиваемого файла сохраняет кириллицу и убирает символы пути', () => {
  assert.equal(calendarFilename('Учебный модуль', '2026-12-10'), 'Учебный модуль-2026-12-10.ics');
  assert.equal(calendarFilename('../a:b\\c', '2026-12-10'), '..-a-b-c-2026-12-10.ics');
});
