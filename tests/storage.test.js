import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTemplateStore, STORAGE_KEY } from '../src/storage.js';
import { memoryStorage, template } from './helpers.js';

test('сохраняются имя, период, содержимое и расположение; другой экземпляр читает их', () => {
  const memory = memoryStorage();
  const first = createTemplateStore(() => memory);
  assert.deepEqual(first.load(), { raw: null, templates: [] });
  const saved = first.save([template()], null);
  assert.deepEqual(createTemplateStore(() => memory).load(), saved);
  assert.equal(JSON.parse(memory.value).schemaVersion, 1);
  assert.equal(STORAGE_KEY, 'cycle-planner.templates.v1');
});

test('ошибка квоты не изменяет ранее сохранённые данные', () => {
  const memory = memoryStorage();
  const store = createTemplateStore(() => memory);
  const saved = store.save([template()], null);
  const broken = createTemplateStore(() => ({ getItem: memory.getItem, setItem() { throw new Error('QuotaExceededError'); } }));
  assert.throws(() => broken.save([template([], { name: 'Правки' })], saved.raw), /Не удалось сохранить/);
  assert.equal(memory.value, saved.raw);
});

test('запрещённое чтение и получение localStorage дают понятную ошибку', () => {
  assert.throws(() => createTemplateStore(() => { throw new Error('SecurityError'); }).load(), /не разрешает читать/);
  assert.throws(() => createTemplateStore(() => ({ getItem() { throw new Error('SecurityError'); } })).load(), /не разрешает читать/);
});

test('повреждённые или неизвестные данные не перезаписываются', () => {
  for (const raw of ['{broken', 'null', '{}', '{"schemaVersion":2,"templates":[]}', JSON.stringify({ schemaVersion: 1, templates: [template(), template()] }), JSON.stringify({ schemaVersion: 1, templates: [template([{ id: 'x', title: '', dayIndex: 1 }])] })]) {
    const memory = memoryStorage(raw);
    const store = createTemplateStore(() => memory);
    assert.throws(() => store.load(), /повреждены/);
    assert.throws(() => store.save([template()], raw), /повреждены/);
    assert.equal(memory.value, raw);
  }
});

test('сохранение со старой версией другой вкладки блокируется', () => {
  const memory = memoryStorage();
  const first = createTemplateStore(() => memory), second = createTemplateStore(() => memory);
  const old = first.load();
  const latest = second.save([template()], null);
  assert.throws(() => first.save([template([], { name: 'Устаревший' })], old.raw), /другой вкладке/);
  assert.equal(memory.value, latest.raw);
});
