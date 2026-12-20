export const SCHEMA_VERSION = 1;
// Ограничение прототипа: достаточно для годового цикла, без огромного DOM.
export const MAX_PERIOD_DAYS = 366;
export const MAX_TITLE_LENGTH = 500;
export const MAX_NAME_LENGTH = 120;

export function newId() {
  return crypto.randomUUID();
}

export function validatePeriod(periodDays) {
  if (!Number.isInteger(periodDays) || periodDays < 1 || periodDays > MAX_PERIOD_DAYS) {
    throw new Error(`Укажите целое число дней от 1 до ${MAX_PERIOD_DAYS}.`);
  }
}

function validateText(value, label, max) {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`${label}: введите название.`);
  if (value.length > max) throw new Error(`${label}: не больше ${max} символов.`);
  // Перевод строки и табуляция разрешены; другие управляющие символы — нет.
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(value)) {
    throw new Error(`${label}: уберите невидимые управляющие символы.`);
  }
}

export function validateItem(item, periodDays) {
  if (!item || typeof item.id !== 'string' || !item.id) throw new Error('Не удалось прочитать задачу: нет идентификатора.');
  validateText(item.title, 'Задача', MAX_TITLE_LENGTH);
  if (!Number.isInteger(item.dayIndex) || item.dayIndex < 0 || item.dayIndex >= periodDays) {
    throw new Error('День задачи должен находиться внутри цикла.');
  }
}

export function validateTemplate(template, { requireItems = false } = {}) {
  if (!template || template.schemaVersion !== SCHEMA_VERSION) throw new Error('Неизвестный формат шаблона.');
  if (typeof template.id !== 'string' || !template.id) throw new Error('У шаблона нет идентификатора.');
  validateText(template.name, 'Шаблон', MAX_NAME_LENGTH);
  validatePeriod(template.periodDays);
  if (!Array.isArray(template.items)) throw new Error('Не удалось прочитать список задач.');
  const ids = new Set();
  for (const item of template.items) {
    validateItem(item, template.periodDays);
    if (ids.has(item.id)) throw new Error('В шаблоне повторяется идентификатор задачи.');
    ids.add(item.id);
  }
  if (requireItems && !template.items.length) throw new Error('Добавьте хотя бы одну задачу в шаблон.');
}

export function createTemplate(periodDays = 14) {
  validatePeriod(periodDays);
  return { schemaVersion: SCHEMA_VERSION, id: newId(), name: '', periodDays, items: [] };
}

export function resizeTemplate(template, periodDays) {
  validatePeriod(periodDays);
  if (template.items.some(item => item.dayIndex >= periodDays)) {
    throw new Error(`Сначала перенесите или удалите задачи после дня ${periodDays}. Они не будут удалены автоматически.`);
  }
  return { ...template, periodDays };
}
