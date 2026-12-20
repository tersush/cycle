import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTemplate, resizeTemplate, validateTemplate, validatePeriod } from '../src/model.js';
import { template } from './helpers.js';

test('новые шаблоны имеют разные идентификаторы и нужный период', () => {
  const a = createTemplate(3), b = createTemplate(28);
  assert.notEqual(a.id, b.id);
  assert.equal(a.periodDays, 3);
  assert.deepEqual(b.items, []);
});

test('длина цикла — целое число в границах прототипа', () => {
  for (const value of [0, -1, 1.5, 367, NaN, Infinity, '7', null]) assert.throws(() => validatePeriod(value));
  for (const value of [1, 15, 28, 366]) assert.doesNotThrow(() => validatePeriod(value));
});

test('уменьшение цикла не удаляет задачи молча', () => {
  const source = template();
  assert.throws(() => resizeTemplate(source, 4), /перенесите/);
  assert.equal(source.periodDays, 7);
  assert.equal(source.items.length, 2);
  assert.equal(resizeTemplate(source, 5).periodDays, 5);
});

test('отклоняются неверные названия, позиции и повторяющиеся id', () => {
  const item = { id: 'a', title: 'Задача', dayIndex: 0 };
  for (const source of [
    template([], { name: '  ' }), template([], { name: 'я'.repeat(121) }),
    template([{ ...item, title: '' }]), template([{ ...item, title: '\u0000' }]),
    template([{ ...item, title: 'я'.repeat(501) }]), template([{ ...item, dayIndex: 7 }]),
    template([{ ...item, dayIndex: 0.5 }]), template([item, item]), template(null),
    template([], { schemaVersion: 999 }),
  ]) assert.throws(() => validateTemplate(source));
  assert.doesNotThrow(() => validateTemplate(template([])));
});
