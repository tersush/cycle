import { SCHEMA_VERSION } from '../src/model.js';

export const template = (items = [
  { id: 'booking', title: 'Бронь', dayIndex: 2 },
  { id: 'email', title: 'Рассылка', dayIndex: 4 },
], overrides = {}) => ({ schemaVersion: SCHEMA_VERSION, id: 'module', name: 'Учебный модуль', periodDays: 7, items, ...overrides });

export function memoryStorage(initial = null) {
  let value = initial;
  return { getItem: () => value, setItem: (_, next) => { value = next; }, get value() { return value; } };
}
