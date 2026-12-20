import { test, expect } from '@playwright/test';
import { readFile, writeFile } from 'node:fs/promises';
import ICAL from 'ical.js';

const key = 'cycle-planner.templates.v1';
const parse = data => new ICAL.Component(ICAL.parse(data)).getAllSubcomponents('vevent').map(component => new ICAL.Event(component));

async function addItem(page, day, title) {
  await page.getByRole('button', { name: `Добавить задачу в день ${day}`, exact: true }).click();
  await page.getByLabel('Что нужно сделать?').fill(title);
  await page.getByRole('button', { name: 'Готово', exact: true }).click();
}

async function saveTemplate(page, title = 'Учебный модуль') {
  await page.getByLabel('Название шаблона').fill(title);
  await page.getByRole('button', { name: 'Сохранить шаблон' }).click();
  await expect(page.locator('#message')).toContainText('сохранён');
}

async function downloadCalendar(page, date) {
  await page.getByLabel('Дата выбранного события').fill(date);
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Скачать расписание' }).click();
  const download = await pending;
  return { data: await readFile(await download.path(), 'utf8'), filename: download.suggestedFilename() };
}

test('создание, исправление, перенос, сохранение, повторное открытие и два применения', async ({ page, context }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Скачать расписание' })).toBeDisabled();
  await page.getByLabel('Дней в цикле').fill('7');
  await page.getByRole('button', { name: 'Изменить', exact: true }).click();
  await addItem(page, 3, 'Бронь отеля');
  await addItem(page, 5, 'Отправить программу');
  await addItem(page, 6, 'Проверить список');
  await page.getByRole('button', { name: 'Изменить задачу: Проверить список', exact: true }).click();
  await page.getByLabel('Что нужно сделать?').fill('Проверить список участников');
  await page.getByLabel('День в шаблоне', { exact: true }).selectOption('4');
  await page.getByRole('button', { name: 'Готово', exact: true }).click();
  await expect(page.locator('[data-day="5"] .item-button')).toHaveCount(2);
  await saveTemplate(page);
  const first = await downloadCalendar(page, '2026-12-10');
  await writeFile('artifacts/example-cycle.ics', first.data, 'utf8');
  await page.screenshot({ path: 'artifacts/desktop.png', fullPage: true });
  const events = parse(first.data);
  expect(events.map(event => event.startDate.toString())).toEqual(['2026-12-10', '2026-12-12', '2026-12-12']);
  expect(events.map(event => event.summary)).toEqual(['Бронь отеля', 'Отправить программу', 'Проверить список участников']);
  expect(first.filename).toBe('Учебный модуль-2026-12-10.ics');
  const repeated = await downloadCalendar(page, '2026-12-10');
  expect(repeated.data).toBe(first.data);
  const original = await page.evaluate(key => localStorage.getItem(key), key);
  const later = await downloadCalendar(page, '2028-02-28');
  expect(parse(later.data).map(event => event.startDate.toString())).toEqual(['2028-02-28', '2028-03-01', '2028-03-01']);
  expect(await page.evaluate(key => localStorage.getItem(key), key)).toBe(original);
  expect(errors).toEqual([]);
  await page.close();
  const reopened = await context.newPage();
  await reopened.goto('/');
  await expect(reopened.getByLabel('Сохранённый шаблон')).toHaveText('Учебный модуль');
  await reopened.getByRole('button', { name: 'Редактировать', exact: true }).click();
  await expect(reopened.getByLabel('Название шаблона')).toHaveValue('Учебный модуль');
  await expect(reopened.getByLabel('Дней в цикле')).toHaveValue('7');
  await expect(reopened.locator('[data-day="5"] .item-button')).toHaveCount(2);
});

test('пустой шаблон, неверный ввод и сокращение цикла не приводят к потере данных', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Сохранить шаблон' }).click();
  await expect(page.locator('#message')).toContainText('введите название');
  await saveTemplate(page, 'Пустой');
  await expect(page.getByRole('button', { name: 'Скачать расписание' })).toBeDisabled();
  await page.getByLabel('Дней в цикле').fill('1.5');
  await page.getByRole('button', { name: 'Изменить', exact: true }).click();
  await expect(page.locator('#message')).toContainText('целое число');
  await page.getByLabel('Дней в цикле').fill('14');
  await addItem(page, 5, 'Оставить задачу');
  await page.getByLabel('Дней в цикле').fill('3');
  await page.getByRole('button', { name: 'Изменить', exact: true }).click();
  await expect(page.locator('#message')).toContainText('перенесите');
  await expect(page.locator('.day-cell')).toHaveCount(14);
  await expect(page.getByRole('button', { name: 'Изменить задачу: Оставить задачу', exact: true })).toBeVisible();
});

test('ошибка записи видна; черновик остаётся, успеха нет', async ({ page }) => {
  await page.addInitScript(key => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function(name, value) { if (name === key) throw new DOMException('Full', 'QuotaExceededError'); return original.call(this, name, value); };
  }, key);
  await page.goto('/');
  await addItem(page, 1, 'Не потерять правки');
  await page.getByLabel('Название шаблона').fill('Не сохранён');
  await page.getByRole('button', { name: 'Сохранить шаблон' }).click();
  await expect(page.locator('#message')).toContainText('Не удалось сохранить');
  await expect(page.locator('#draft-status')).toContainText('несохранённые');
  await expect(page.getByRole('button', { name: 'Изменить задачу: Не потерять правки', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Скачать расписание' })).toBeDisabled();
  expect(await page.evaluate(key => localStorage.getItem(key), key)).toBeNull();
});

test('повреждение хранилища не маскируется пустым успешным состоянием', async ({ page }) => {
  await page.addInitScript(key => localStorage.setItem(key, '{broken'), key);
  await page.goto('/');
  await expect(page.locator('#storage-error')).toContainText('повреждены');
  await expect(page.getByRole('button', { name: 'Сохранить шаблон' })).toBeDisabled();
  expect(await page.evaluate(key => localStorage.getItem(key), key)).toBe('{broken');
});

test('запрет чтения localStorage сообщает об ошибке и блокирует сохранение', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('Blocked', 'SecurityError'); } }));
  await page.goto('/');
  await expect(page.locator('#storage-error')).toContainText('не разрешает читать');
  await expect(page.getByRole('button', { name: 'Сохранить шаблон' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Добавить задачу в день 1', exact: true })).toBeVisible();
});

test('несохранённые изменения и пустая дата блокируют экспорт с понятным сообщением', async ({ page }) => {
  await page.goto('/');
  await addItem(page, 1, 'Задача');
  await saveTemplate(page);
  await page.getByRole('button', { name: 'Скачать расписание' }).click();
  await expect(page.locator('#export-status')).toContainText('Выберите дату');
  await page.getByLabel('Название шаблона').fill('Изменённый шаблон');
  await page.getByLabel('Дата выбранного события').fill('2026-12-10');
  await page.getByRole('button', { name: 'Скачать расписание' }).click();
  await expect(page.locator('#export-status')).toContainText('несохранённые изменения');
});

test('другой шаблон сохраняется отдельно; правка перезаписывает выбранный', async ({ page }) => {
  await page.goto('/');
  await addItem(page, 1, 'Первая задача');
  await saveTemplate(page, 'Первый');
  await page.getByRole('button', { name: 'Новый', exact: false }).click();
  await addItem(page, 2, 'Вторая задача');
  await saveTemplate(page, 'Второй');
  await expect(page.locator('#saved-templates option')).toHaveCount(2);
  await page.getByRole('button', { name: 'Изменить задачу: Вторая задача', exact: true }).click();
  await page.getByRole('button', { name: 'Удалить задачу' }).click();
  await saveTemplate(page, 'Второй исправленный');
  await expect(page.locator('#saved-templates option')).toHaveCount(2);
  const data = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
  expect(data.templates[0].items[0].title).toBe('Первая задача');
  expect(data.templates[1].items).toEqual([]);
});

test('изменение в другой вкладке блокирует устаревшие данные', async ({ page, context }) => {
  await page.goto('/');
  await saveTemplate(page, 'Общий');
  const other = await context.newPage();
  await other.goto('/');
  await saveTemplate(other, 'Другой');
  await expect(page.locator('#storage-error')).toContainText('другой вкладке');
  await expect(page.getByRole('button', { name: 'Сохранить шаблон' })).toBeDisabled();
});

test('удаление выбранного шаблона сохраняется после перезагрузки и не затрагивает остальные', async ({ page }) => {
  await page.goto('/');
  await addItem(page, 1, 'Первая задача');
  await saveTemplate(page, 'Первый');
  await page.getByRole('button', { name: 'Новый', exact: false }).click();
  await addItem(page, 2, 'Вторая задача');
  await saveTemplate(page, 'Второй');
  const remove = page.getByRole('button', { name: 'Удалить шаблон', exact: true });
  const original = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);

  page.once('dialog', async dialog => {
    expect(dialog.message()).toContain('Второй');
    await dialog.dismiss();
  });
  await remove.click();
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)), key)).toEqual(original);

  await page.getByLabel('Название шаблона').fill('Изменённый второй');
  page.once('dialog', async dialog => {
    expect(dialog.message()).toContain('Несохранённые изменения');
    await dialog.accept();
  });
  await remove.click();
  await expect(page.locator('#message')).toContainText('Шаблон «Второй» удалён');
  await expect(page.getByLabel('Название шаблона')).toHaveValue('');
  await expect(page.locator('.item-button')).toHaveCount(0);
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)).templates, key)).toEqual([original.templates[0]]);

  await page.reload();
  await expect(page.locator('#saved-templates option')).toHaveCount(1);
  await expect(page.getByLabel('Сохранённый шаблон')).toHaveText('Первый');
  await addItem(page, 3, 'Независимый черновик');
  page.once('dialog', dialog => dialog.accept());
  await remove.click();
  await expect(page.locator('.item-button')).toHaveText('Независимый черновик');
  await expect(remove).toBeHidden();
  await expect(page.getByRole('button', { name: 'Скачать расписание' })).toBeDisabled();
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)).templates, key)).toEqual([]);
});

test('ошибка записи при удалении сохраняет шаблон и его открытый черновик', async ({ page }) => {
  await page.goto('/');
  await addItem(page, 1, 'Сохранённая задача');
  await saveTemplate(page, 'Шаблон для проверки');
  const original = await page.evaluate(key => localStorage.getItem(key), key);
  await page.evaluate(key => {
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function(name, value) {
      if (name === key) throw new DOMException('Blocked', 'QuotaExceededError');
      return setItem.call(this, name, value);
    };
  }, key);
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Удалить шаблон', exact: true }).click();
  await expect(page.locator('#message')).toContainText('Не удалось удалить шаблон');
  await expect(page.getByLabel('Название шаблона')).toHaveValue('Шаблон для проверки');
  await expect(page.getByLabel('Сохранённый шаблон')).toHaveText('Шаблон для проверки');
  expect(await page.evaluate(key => localStorage.getItem(key), key)).toBe(original);
});

test('JSON переносит шаблон в чистый браузер, повторный импорт создаёт отдельную копию', async ({ page, browser }) => {
  await page.goto('/');
  await page.getByLabel('Дней в цикле').fill('7');
  await page.getByRole('button', { name: 'Изменить', exact: true }).click();
  await addItem(page, 3, 'Бронь отеля');
  await addItem(page, 5, 'Рассылка участников');
  await addItem(page, 5, 'Проверить список');
  await saveTemplate(page, 'Учебный модуль');
  await page.getByLabel('Дата выбранного события').fill('2026-12-01');
  const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key)).templates[0], key);

  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Экспорт шаблона', exact: true }).click();
  const download = await pending;
  const buffer = await readFile(await download.path());
  expect(download.suggestedFilename()).toBe('Учебный модуль.json');
  expect(JSON.parse(buffer.toString('utf8'))).toEqual(saved);
  expect(buffer.toString('utf8')).not.toContain('2026-12-01');

  const otherContext = await browser.newContext();
  try {
    const other = await otherContext.newPage();
    await other.goto('http://127.0.0.1:4173/');
    await expect(other.getByRole('button', { name: 'Экспорт шаблона', exact: true })).toBeDisabled();
    await expect(other.getByRole('button', { name: 'Импорт шаблона', exact: true })).toBeEnabled();
    const chooserPromise = other.waitForEvent('filechooser');
    await other.getByRole('button', { name: 'Импорт шаблона', exact: true }).click();
    const chooser = await chooserPromise;
    const file = { name: download.suggestedFilename(), mimeType: 'application/json', buffer };
    await chooser.setFiles(file);
    await expect(other.locator('#message')).toContainText('импортирован');
    await expect(other.getByLabel('Название шаблона')).toHaveValue('Учебный модуль');
    await expect(other.getByLabel('Дней в цикле')).toHaveValue('7');
    await expect(other.locator('[data-day="3"] .item-button')).toHaveText('Бронь отеля');
    await expect(other.locator('[data-day="5"] .item-button')).toHaveCount(2);
    const imported = await other.evaluate(key => JSON.parse(localStorage.getItem(key)).templates[0], key);
    expect(imported.id).not.toBe(saved.id);
    expect(imported.items.map(item => item.id)).not.toEqual(saved.items.map(item => item.id));
    expect(imported.items.map(({ title, dayIndex }) => ({ title, dayIndex }))).toEqual(saved.items.map(({ title, dayIndex }) => ({ title, dayIndex })));
    const calendar = await downloadCalendar(other, '2028-02-28');
    expect(parse(calendar.data).map(event => event.startDate.toString())).toEqual(['2028-02-28', '2028-03-01', '2028-03-01']);

    await other.locator('#template-file').setInputFiles(file);
    await expect(other.locator('#saved-templates option')).toHaveCount(2);
    const templates = await other.evaluate(key => JSON.parse(localStorage.getItem(key)).templates, key);
    expect(templates[0]).toEqual(imported);
    expect(templates[1].id).not.toBe(imported.id);
    await other.reload();
    await expect(other.locator('#saved-templates option')).toHaveCount(2);
    await other.setViewportSize({ width: 390, height: 844 });
    expect(await other.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  } finally {
    await otherContext.close();
  }
});

test('JSON проверяет файл, сохраняет черновик и сообщает об ошибке записи', async ({ page }) => {
  await page.goto('/');
  await saveTemplate(page, 'Существующий');
  await page.getByRole('button', { name: 'Новый', exact: false }).click();
  await addItem(page, 1, 'Незавершённый черновик');
  const stored = await page.evaluate(key => localStorage.getItem(key), key);
  const valid = { schemaVersion: 1, id: 'foreign', name: 'Привезённый шаблон', periodDays: 3,
    items: [{ id: 'event', title: 'Событие', dayIndex: 2 }] };
  const upload = content => page.locator('#template-file').setInputFiles({
    name: 'template.json', mimeType: 'application/json', buffer: Buffer.from(content),
  });
  for (const [invalid, message] of [
    ['{broken', 'некорректный JSON'],
    [JSON.stringify({ ...valid, schemaVersion: 99 }), 'Неизвестный формат'],
    [JSON.stringify({ ...valid, items: [{ ...valid.items[0], dayIndex: 3 }] }), 'внутри цикла'],
  ]) {
    await upload(invalid);
    await expect(page.locator('#message')).toContainText(message);
    expect(await page.evaluate(key => localStorage.getItem(key), key)).toBe(stored);
    await expect(page.locator('.item-button')).toHaveText('Незавершённый черновик');
  }

  await page.evaluate(key => {
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function(name, value) {
      if (name === key) throw new DOMException('Blocked', 'QuotaExceededError');
      return setItem.call(this, name, value);
    };
    window.restoreSetItem = () => { Storage.prototype.setItem = setItem; };
  }, key);
  await upload(JSON.stringify(valid));
  await expect(page.locator('#message')).toContainText('Не удалось сохранить шаблон');
  expect(await page.evaluate(key => localStorage.getItem(key), key)).toBe(stored);
  await page.evaluate(() => window.restoreSetItem());
  await upload(JSON.stringify(valid));
  await expect(page.locator('#message')).toContainText('импортирован');
  await expect(page.locator('#saved-templates option')).toHaveCount(2);
  await expect(page.locator('.item-button')).toHaveText('Незавершённый черновик');
  await expect(page.locator('#draft-status')).toContainText('несохранённые');
});

test('мобильная сетка помещается в экран, текст безопасен, диалог работает с клавиатуры', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await addItem(page, 1, '<img src=x onerror=alert(1)>');
  await expect(page.locator('.item-button')).toHaveText('<img src=x onerror=alert(1)>');
  await expect(page.locator('.item-button img')).toHaveCount(0);
  await page.locator('.item-button').click();
  await page.getByLabel('Что нужно сделать?').fill('Отправить участникам программу');
  await page.getByRole('button', { name: 'Готово', exact: true }).click();
  await page.getByLabel('Дней в цикле').fill('7');
  await page.getByRole('button', { name: 'Изменить', exact: true }).click();
  await saveTemplate(page, 'Новый цикл');
  await page.getByLabel('Дата выбранного события').fill('2026-12-10');
  await page.screenshot({ path: 'artifacts/mobile.png', fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'Добавить задачу в день 2', exact: true }).click();
  await expect(page.getByLabel('Что нужно сделать?')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await expect(page.getByRole('button', { name: 'Добавить задачу в день 2', exact: true })).toBeFocused();
});

test('пустая задача отклоняется, отмена перехода сохраняет черновик', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Добавить задачу в день 1', exact: true }).click();
  await page.getByRole('button', { name: 'Готово', exact: true }).click();
  await expect(page.locator('#item-error')).toContainText('введите название');
  await page.getByRole('button', { name: 'Отмена', exact: true }).click();
  await expect(page.locator('.item-button')).toHaveCount(0);
  await addItem(page, 2, 'Черновик');
  page.once('dialog', dialog => dialog.dismiss());
  await page.getByRole('button', { name: 'Новый', exact: false }).click();
  await expect(page.locator('.item-button')).toHaveText('Черновик');
});

test('выбранное событие привязывается к дате, более ранние и соседние события сдвигаются вместе', async ({ page }) => {
  await page.goto('/');
  await addItem(page, 3, 'Бронь отеля');
  await addItem(page, 5, 'Начало модуля');
  await addItem(page, 5, 'Встреча участников');
  await addItem(page, 7, 'Рассылка материалов');
  await saveTemplate(page);
  const original = await page.evaluate(key => localStorage.getItem(key), key);
  await page.getByLabel('К какому событию привязать дату?').selectOption({ label: 'День 5 · Начало модуля' });
  const first = await downloadCalendar(page, '2026-12-01');
  expect(parse(first.data).map(event => event.startDate.toString())).toEqual(['2026-11-29', '2026-12-01', '2026-12-01', '2026-12-03']);
  expect((await downloadCalendar(page, '2026-12-01')).data).toBe(first.data);
  await writeFile('artifacts/example-anchored-cycle.ics', first.data, 'utf8');
  await page.screenshot({ path: 'artifacts/anchor-desktop.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: 'artifacts/anchor-mobile.png', fullPage: true });
  await page.getByLabel('К какому событию привязать дату?').selectOption({ label: 'День 7 · Рассылка материалов' });
  const changed = await downloadCalendar(page, '2026-12-01');
  expect(parse(changed.data).map(event => event.startDate.toString())).toEqual(['2026-11-27', '2026-11-29', '2026-11-29', '2026-12-01']);
  expect(changed.data).not.toBe(first.data);
  await page.getByLabel('К какому событию привязать дату?').selectOption('');
  const defaultAnchor = await downloadCalendar(page, '2026-12-01');
  expect(parse(defaultAnchor.data).map(event => event.startDate.toString())).toEqual(['2026-12-01', '2026-12-03', '2026-12-03', '2026-12-05']);
  expect(await page.evaluate(key => localStorage.getItem(key), key)).toBe(original);
});

test('после удаления выбранного события привязка сбрасывается, старые шаблоны остаются совместимы', async ({ page }) => {
  await page.addInitScript(key => {
    localStorage.setItem(key, JSON.stringify({ schemaVersion: 1, templates: [{
      schemaVersion: 1, id: 'legacy', name: 'Старый шаблон', periodDays: 7,
      items: [{ id: 'first', title: 'Первое', dayIndex: 2 }, { id: 'later', title: 'Позднее', dayIndex: 4 }],
    }] }));
  }, key);
  await page.goto('/');
  await page.getByRole('button', { name: 'Редактировать', exact: true }).click();
  await page.getByLabel('К какому событию привязать дату?').selectOption('later');
  expect(parse((await downloadCalendar(page, '2026-12-01')).data).map(event => event.startDate.toString())).toEqual(['2026-11-29', '2026-12-01']);
  await page.getByRole('button', { name: 'Изменить задачу: Позднее', exact: true }).click();
  await page.getByRole('button', { name: 'Удалить задачу' }).click();
  await page.getByRole('button', { name: 'Сохранить шаблон' }).click();
  await expect(page.getByLabel('К какому событию привязать дату?')).toHaveValue('');
  expect(parse((await downloadCalendar(page, '2026-12-01')).data).map(event => event.startDate.toString())).toEqual(['2026-12-01']);
});
