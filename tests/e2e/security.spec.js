import { test, expect } from '@playwright/test';

const storageKey = 'cycle-planner.templates.v1';

test('вредный HTML в названии задачи сохраняется и отображается как текст', async ({ page }) => {
  const payload = '<script>window.__cycleSecurityTest=1</script><img src=x onerror="window.__cycleSecurityTest=2">';
  await page.goto('/');
  await page.getByRole('button', { name: 'Добавить задачу в день 1', exact: true }).click();
  await page.getByLabel('Что нужно сделать?').fill(payload);
  await page.getByRole('button', { name: 'Готово', exact: true }).click();
  await page.getByLabel('Название шаблона').fill('Проверка безопасности');
  await page.getByRole('button', { name: 'Сохранить шаблон' }).click();
  await expect(page.locator('.item-button')).toHaveText(payload);
  await expect(page.locator('.item-button script, .item-button img')).toHaveCount(0);
  expect(await page.evaluate(() => window.__cycleSecurityTest)).toBeUndefined();

  await page.reload();
  await page.getByRole('button', { name: 'Редактировать', exact: true }).click();
  await expect(page.locator('.item-button')).toHaveText(payload);
  await expect(page.locator('.item-button script, .item-button img')).toHaveCount(0);
  expect(await page.evaluate(() => window.__cycleSecurityTest)).toBeUndefined();
});

test('пользователь с отдельным хранилищем не получает шаблон другого пользователя по id', async ({ page, browser, baseURL }) => {
  await page.goto('/');
  await page.getByLabel('Название шаблона').fill('Локальные данные пользователя А');
  await page.getByRole('button', { name: 'Сохранить шаблон' }).click();
  await expect(page.locator('#message')).toContainText('сохранён');
  const id = await page.evaluate(key => JSON.parse(localStorage.getItem(key)).templates[0].id, storageKey);

  const otherContext = await browser.newContext({ baseURL });
  try {
    const other = await otherContext.newPage();
    await other.goto(`/?id=${encodeURIComponent(id)}`);
    await expect(other.getByLabel('Сохранённый шаблон')).toHaveText('Пока нет шаблонов');
    expect(await other.evaluate(key => localStorage.getItem(key), storageKey)).toBeNull();
    const response = await other.request.get(`/api/templates/${encodeURIComponent(id)}`);
    expect(response.status()).toBe(404);
    const write = await other.request.post(`/api/templates/${encodeURIComponent(id)}`, {
      data: { name: 'Попытка изменить чужой шаблон' },
    });
    expect(write.status()).toBe(404);
    const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key)).templates[0].name, storageKey);
    expect(saved).toBe('Локальные данные пользователя А');
  } finally {
    await otherContext.close();
  }
});

test('локальный сервер не отдаёт служебные файлы или файлы проекта вне приложения', async ({ request }) => {
  for (const resource of ['/.env', '/.env.local', '/.git/config', '/package.json', '/README.md', '/src/%2e%2e/.git/config']) {
    const response = await request.get(resource);
    expect(response.status(), resource).toBe(404);
  }
  expect((await request.get('/src/app.js')).status()).toBe(200);
  expect((await request.get('/')).status()).toBe(200);
});
