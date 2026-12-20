import { createTemplate, newId, validateTemplate } from './model.js';

export function safeFilenameStem(name) {
  return name.replace(/[<>:"/\\|?*\u0000-\u001f\u007f]/gu, '-').replace(/[. ]+$/u, '').trim().slice(0, 80) || 'цикл';
}

export function serializeTemplate(template) {
  validateTemplate(template);
  const { schemaVersion, id, name, periodDays, items } = template;
  return JSON.stringify({
    schemaVersion,
    id,
    name,
    periodDays,
    items: items.map(({ id, title, dayIndex }) => ({ id, title, dayIndex })),
  }, null, 2) + '\n';
}

export function importTemplate(text) {
  let source;
  try {
    source = JSON.parse(text);
  } catch {
    throw new Error('В файле некорректный JSON. Выберите файл шаблона, экспортированный из приложения.');
  }
  validateTemplate(source);
  return {
    ...createTemplate(source.periodDays),
    name: source.name,
    items: source.items.map(({ title, dayIndex }) => ({ id: newId(), title, dayIndex })),
  };
}

export function downloadFile(content, filename, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  try {
    link.click();
  } finally {
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
}
