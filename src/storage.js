import { SCHEMA_VERSION, validateTemplate } from './model.js';

export const STORAGE_KEY = 'cycle-planner.templates.v1';

export class StorageError extends Error {}

export function createTemplateStore(getStorage = () => window.localStorage) {
  function readSnapshot() {
    let raw;
    try { raw = getStorage().getItem(STORAGE_KEY); }
    catch { throw new StorageError('Браузер не разрешает читать шаблоны. Проверьте настройки хранения данных сайта и откройте страницу снова.'); }
    if (raw === null) return { raw, templates: [] };
    try {
      const data = JSON.parse(raw);
      if (data.schemaVersion !== SCHEMA_VERSION || !Array.isArray(data.templates)) throw new Error();
      const ids = new Set();
      for (const template of data.templates) {
        validateTemplate(template);
        if (ids.has(template.id)) throw new Error();
        ids.add(template.id);
      }
      return { raw, templates: data.templates };
    } catch {
      throw new StorageError('Сохранённые шаблоны повреждены или имеют неизвестный формат. Данные не перезаписаны. Сохраните копию данных сайта и обратитесь за помощью.');
    }
  }

  return {
    load: readSnapshot,
    save(templates, expectedRaw) {
      for (const template of templates) validateTemplate(template);
      const ids = templates.map(template => template.id);
      if (new Set(ids).size !== ids.length) throw new StorageError('Нельзя сохранить шаблоны с одинаковыми идентификаторами.');
      const current = readSnapshot();
      if (current.raw !== expectedRaw) {
        throw new StorageError('Шаблоны изменились в другой вкладке. Скопируйте несохранённые правки и обновите страницу перед сохранением.');
      }
      const raw = JSON.stringify({ schemaVersion: SCHEMA_VERSION, templates });
      try { getStorage().setItem(STORAGE_KEY, raw); }
      catch { throw new StorageError('Не удалось сохранить шаблон. Возможно, хранилище заполнено или отключено. Правки остались в редакторе; не закрывайте страницу.'); }
      return { raw, templates: structuredClone(templates) };
    },
  };
}
