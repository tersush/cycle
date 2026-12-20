import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { addCalendarDays, calculateSchedule, calendarDayDifference } from '../src/dates.js';
import { template } from './helpers.js';

test('первая занятая ячейка определяет начало, несколько задач получают одну дату', () => {
  const source = template([
    { id: 'mail', title: 'Письмо', dayIndex: 4 },
    { id: 'booking', title: 'Бронь', dayIndex: 2 },
    { id: 'call', title: 'Звонок', dayIndex: 2 },
  ]);
  const before = structuredClone(source);
  const schedule = calculateSchedule(source, '2026-12-10');
  assert.deepEqual(schedule.map(({ title, date }) => [title, date]), [
    ['Бронь', '2026-12-10'], ['Звонок', '2026-12-10'], ['Письмо', '2026-12-12'],
  ]);
  assert.deepEqual(source, before);
});

test('повторное применение сохраняет интервалы и шаблон', () => {
  const source = template();
  for (const date of ['2026-12-31', '2028-02-28', '2027-03-13']) {
    const schedule = calculateSchedule(source, date);
    assert.equal(calendarDayDifference(schedule[0].date, schedule[1].date), 2);
    assert.equal(schedule[0].date, date);
  }
});

test('привязка к любому событию сдвигает весь цикл, включая более ранние ячейки', () => {
  const source = template([
    { id: 'booking', title: 'Бронь', dayIndex: 2 },
    { id: 'module', title: 'Модуль', dayIndex: 4 },
    { id: 'meeting', title: 'Встреча', dayIndex: 4 },
    { id: 'email', title: 'Рассылка', dayIndex: 6 },
  ]);
  const before = structuredClone(source);
  const dates = id => calculateSchedule(source, '2026-12-01', id).map(item => item.date);
  assert.deepEqual(dates('module'), ['2026-11-29', '2026-12-01', '2026-12-01', '2026-12-03']);
  assert.deepEqual(dates('meeting'), dates('module'));
  assert.deepEqual(dates('email'), ['2026-11-27', '2026-11-29', '2026-11-29', '2026-12-01']);
  assert.deepEqual(dates(null), ['2026-12-01', '2026-12-03', '2026-12-03', '2026-12-05']);
  assert.deepEqual(source, before);
});

test('выбранная опора правильно переносит предыдущие события через год и високосный февраль', () => {
  const source = template();
  for (const [chosen, previous] of [
    ['2027-01-01', '2026-12-30'], ['2028-03-01', '2028-02-28'], ['2027-03-01', '2027-02-27'],
  ]) {
    assert.deepEqual(calculateSchedule(source, chosen, 'email').map(item => item.date), [previous, chosen]);
  }
});

test('несуществующая опора и уход ранних событий за границу дат отклоняются', () => {
  assert.throws(() => calculateSchedule(template(), '2026-12-01', 'deleted'), /больше нет/);
  assert.throws(() => calculateSchedule(template(), '0001-01-01', 'email'), /границы дат/);
});

test('месяц, год, високосный февраль и столетия', () => {
  for (const [start, days, expected] of [
    ['2026-01-31', 1, '2026-02-01'], ['2026-12-31', 1, '2027-01-01'],
    ['2028-02-28', 1, '2028-02-29'], ['2028-02-28', 2, '2028-03-01'],
    ['2027-02-28', 1, '2027-03-01'], ['2100-02-28', 1, '2100-03-01'],
    ['2000-02-28', 1, '2000-02-29'], ['0001-01-01', 1, '0001-01-02'],
  ]) assert.equal(addCalendarDays(start, days), expected);
});

test('невалидные даты и пустой шаблон отклоняются', () => {
  for (const value of ['', '2026-02-29', '2026-04-31', '2026-13-01', '0000-01-01', '2026-1-01', '2026-12-10T00:00:00Z', null]) {
    assert.throws(() => addCalendarDays(value, 0));
  }
  assert.throws(() => addCalendarDays('9999-12-31', 1));
  assert.throws(() => addCalendarDays('0001-01-01', -1));
  assert.throws(() => addCalendarDays('2026-01-01', 0.5));
  assert.throws(() => calculateSchedule(template([]), '2026-12-10'), /хотя бы одну/);
});

test('результат одинаков в UTC, Москве и зонах с переходом на летнее время', () => {
  const moduleUrl = new URL('../src/dates.js', import.meta.url).href;
  const script = `import { addCalendarDays } from ${JSON.stringify(moduleUrl)};
    console.log(JSON.stringify(['2027-03-13', '2027-11-06', '2027-10-02'].map(date => addCalendarDays(date, 2))));`;
  const expected = '["2027-03-15","2027-11-08","2027-10-04"]';
  for (const TZ of ['UTC', 'Europe/Moscow', 'America/New_York', 'Australia/Sydney', 'Pacific/Kiritimati']) {
    const output = execFileSync(process.execPath, ['--input-type=module', '-e', script], { env: { ...process.env, TZ }, encoding: 'utf8' });
    assert.equal(output.trim(), expected, TZ);
  }
});
