import { createTemplate, newId, resizeTemplate, validateItem, validateTemplate } from './model.js';
import { calculateSchedule } from './dates.js';
import { calendarFilename, createCalendar } from './ical.js';
import { createTemplateStore, STORAGE_KEY } from './storage.js';
import { downloadFile, importTemplate, safeFilenameStem, serializeTemplate } from './files.js';

const $ = id => document.getElementById(id);
const store = createTemplateStore();
let snapshot = { raw: null, templates: [] };
let storageReady = false;
let draft = createTemplate();
let dirty = false;
let editingItemId = null;
let lastExport = null;
let dialogTrigger = null;

function showMessage(message, error = false) {
  $('message').textContent = message;
  $('message').className = error ? 'notice error' : 'notice';
  $('message').hidden = false;
}

function showStorageError(message) {
  storageReady = false;
  $('storage-error').textContent = message;
  $('storage-error').hidden = false;
  $('save-template').disabled = true;
  $('saved-templates').disabled = true;
  $('delete-template').disabled = true;
  $('import-template').disabled = true;
  $('export-template').disabled = true;
  $('anchor-item').disabled = true;
  $('start-date').disabled = true;
  $('download').disabled = true;
}

function countLabel(number, forms = ['задача', 'задачи', 'задач']) {
  const mod = number % 100;
  const word = mod >= 11 && mod <= 14 ? forms[2] : number % 10 === 1 ? forms[0] : number % 10 >= 2 && number % 10 <= 4 ? forms[1] : forms[2];
  return `${number} ${word}`;
}

function updateDraftStatus() {
  $('draft-status').textContent = dirty ? 'Есть несохранённые изменения' : snapshot.templates.some(template => template.id === draft.id) ? 'Все изменения сохранены' : 'Новый шаблон';
  $('draft-status').className = dirty ? 'draft-status dirty' : 'draft-status';
}

function markDirty() {
  dirty = true;
  lastExport = null;
  $('export-status').hidden = true;
  $('message').hidden = true;
  updateDraftStatus();
}

function renderGrid() {
  const fragment = document.createDocumentFragment();
  for (let dayIndex = 0; dayIndex < draft.periodDays; dayIndex++) {
    const items = draft.items.filter(item => item.dayIndex === dayIndex);
    const cell = document.createElement('section');
    cell.className = `day-cell${items.length ? ' has-items' : ''}`;
    cell.dataset.day = String(dayIndex + 1);
    const heading = document.createElement('div');
    heading.className = 'day-heading';
    const title = document.createElement('h3');
    title.textContent = `ДЕНЬ ${String(dayIndex + 1).padStart(2, '0')}`;
    const add = document.createElement('button');
    add.type = 'button';
    add.className = 'add-item';
    add.textContent = '＋';
    add.setAttribute('aria-label', `Добавить задачу в день ${dayIndex + 1}`);
    add.addEventListener('click', () => openItemDialog(dayIndex, null, add));
    heading.append(title, add);
    cell.append(heading);
    if (items.length) {
      const list = document.createElement('div');
      list.className = 'items-list';
      for (const item of items) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'item-button';
        button.textContent = item.title;
        button.setAttribute('aria-label', `Изменить задачу: ${item.title}`);
        button.addEventListener('click', () => openItemDialog(dayIndex, item, button));
        list.append(button);
      }
      cell.append(list);
    } else {
      const empty = document.createElement('span');
      empty.className = 'empty-day';
      empty.textContent = '·';
      empty.setAttribute('aria-hidden', 'true');
      cell.append(empty);
    }
    fragment.append(cell);
  }
  $('day-grid').replaceChildren(fragment);
  $('item-count').textContent = countLabel(draft.items.length);
}

function renderEditor() {
  $('template-name').value = draft.name;
  $('period-days').value = draft.periodDays;
  renderGrid();
  updateDraftStatus();
}

function selectedTemplate() {
  return snapshot.templates.find(template => template.id === $('saved-templates').value);
}

function updateSelection() {
  lastExport = null;
  $('export-status').hidden = true;
  const template = selectedTemplate();
  const previousAnchor = $('anchor-item').dataset.templateId === template?.id ? $('anchor-item').value : '';
  const anchorOptions = [new Option('Первое событие шаблона', '')];
  if (template) {
    for (const item of [...template.items].sort((a, b) => a.dayIndex - b.dayIndex)) {
      anchorOptions.push(new Option(`День ${item.dayIndex + 1} · ${item.title.replace(/\s+/gu, ' ')}`, item.id));
    }
  }
  $('anchor-item').replaceChildren(...anchorOptions);
  $('anchor-item').dataset.templateId = template?.id ?? '';
  if (template?.items.some(item => item.id === previousAnchor)) $('anchor-item').value = previousAnchor;
  $('anchor-item').disabled = !storageReady || !template?.items.length;
  $('saved-details').hidden = !template;
  $('delete-template').disabled = !storageReady || !template;
  $('export-template').disabled = !storageReady || !template;
  if (template) {
    $('saved-summary').textContent = `${countLabel(template.periodDays, ['день', 'дня', 'дней'])} · ${countLabel(template.items.length)}`;
  }
  $('start-date').disabled = !storageReady || !template;
  $('download').disabled = !storageReady || !template || !template.items.length;
}

function renderSaved(selectedId) {
  const previous = selectedId ?? $('saved-templates').value;
  const options = snapshot.templates.map(template => new Option(template.name, template.id));
  if (!options.length) options.push(new Option('Пока нет шаблонов', ''));
  $('saved-templates').replaceChildren(...options);
  if (snapshot.templates.some(template => template.id === previous)) $('saved-templates').value = previous;
  $('saved-templates').disabled = !storageReady || !snapshot.templates.length;
  $('import-template').disabled = !storageReady;
  $('saved-empty').hidden = snapshot.templates.length > 0;
  updateSelection();
}

function openItemDialog(dayIndex, item, trigger) {
  editingItemId = item?.id ?? null;
  dialogTrigger = trigger;
  $('item-dialog-title').textContent = item ? 'Изменить задачу' : 'Новая задача';
  $('item-title').value = item?.title ?? '';
  $('item-day').replaceChildren(...Array.from({ length: draft.periodDays }, (_, index) => new Option(`День ${index + 1}`, String(index))));
  $('item-day').value = String(dayIndex);
  $('delete-item').hidden = !item;
  $('item-error').hidden = true;
  $('item-dialog').showModal();
  $('item-title').focus();
}

function closeItemDialog() {
  $('item-dialog').close();
}

function canLeaveDraft() {
  return !dirty || window.confirm('В редакторе есть несохранённые изменения. Продолжить без их сохранения?');
}

function commitPeriod() {
  const periodDays = Number($('period-days').value);
  const updated = resizeTemplate(draft, periodDays);
  if (updated.periodDays !== draft.periodDays) {
    draft = updated;
    markDirty();
    renderGrid();
  }
}

$('template-name').addEventListener('input', () => { draft.name = $('template-name').value; markDirty(); });
$('period-days').addEventListener('input', markDirty);
$('resize').addEventListener('click', () => {
  try { commitPeriod(); }
  catch (error) { showMessage(error.message, true); $('period-days').focus(); }
});

$('item-form').addEventListener('submit', event => {
  event.preventDefault();
  try {
    const item = { id: editingItemId ?? newId(), title: $('item-title').value.trim(), dayIndex: Number($('item-day').value) };
    validateItem(item, draft.periodDays);
    if (editingItemId) draft.items = draft.items.map(previous => previous.id === editingItemId ? item : previous);
    else draft.items.push(item);
    markDirty();
    renderGrid();
    closeItemDialog();
  } catch (error) {
    $('item-error').textContent = error.message;
    $('item-error').hidden = false;
    $('item-title').focus();
  }
});

$('delete-item').addEventListener('click', () => {
  draft.items = draft.items.filter(item => item.id !== editingItemId);
  markDirty(); renderGrid(); closeItemDialog();
});
for (const id of ['close-dialog', 'cancel-item']) $(id).addEventListener('click', closeItemDialog);
$('item-dialog').addEventListener('close', () => {
  // После перерисовки исходная кнопка может уже отсутствовать в DOM.
  if (dialogTrigger?.isConnected) dialogTrigger.focus();
  else $('day-grid').querySelector(`[data-day="${Number($('item-day').value) + 1}"] .add-item`)?.focus();
});

$('template-form').addEventListener('submit', event => {
  event.preventDefault();
  try {
    if (!storageReady) throw new Error('Сохранение недоступно. Проверьте сообщение о хранилище.');
    commitPeriod();
    const template = { ...draft, name: $('template-name').value.trim() };
    validateTemplate(template);
    const existing = snapshot.templates.some(previous => previous.id === template.id);
    const templates = existing ? snapshot.templates.map(previous => previous.id === template.id ? template : previous) : [...snapshot.templates, template];
    // Успех отображается только после успешной записи в localStorage.
    snapshot = store.save(templates, snapshot.raw);
    draft = structuredClone(template);
    dirty = false;
    renderEditor(); renderSaved(template.id);
    showMessage(template.items.length ? `Шаблон «${template.name}» сохранён. Теперь выберите событие, его дату и скачайте расписание.` : 'Пустой шаблон сохранён. Добавьте и сохраните хотя бы одну задачу, чтобы скачать расписание.');
  } catch (error) { showMessage(error.message, true); }
});

$('new-template').addEventListener('click', () => {
  if (!canLeaveDraft()) return;
  draft = createTemplate(); dirty = false;
  $('message').hidden = true;
  renderEditor(); $('template-name').focus();
});

$('edit-template').addEventListener('click', () => {
  if (!canLeaveDraft()) return;
  const template = selectedTemplate();
  if (!template) return;
  draft = structuredClone(template); dirty = false;
  $('message').hidden = true;
  renderEditor(); $('template-name').focus();
});

$('delete-template').addEventListener('click', () => {
  const template = selectedTemplate();
  if (!storageReady || !template) return;

  const deletingDraft = draft.id === template.id;
  let prompt = `Удалить шаблон «${template.name}» из этого браузера? При необходимости сначала экспортируйте его в JSON.`;
  if (deletingDraft && dirty) {
    prompt += '\nНесохранённые изменения этого шаблона тоже будут удалены.';
  }
  if (!window.confirm(prompt)) return;

  try {
    const remaining = snapshot.templates.filter(previous => previous.id !== template.id);
    snapshot = store.save(remaining, snapshot.raw);
  } catch (error) {
    showMessage(`Не удалось удалить шаблон. ${error.message}`, true);
    return;
  }

  if (deletingDraft) {
    draft = createTemplate();
    dirty = false;
    renderEditor();
  }
  renderSaved();
  if (snapshot.templates.length) {
    $('saved-templates').focus();
  } else {
    $('start-date').value = '';
    $('template-name').focus();
  }
  showMessage(`Шаблон «${template.name}» удалён.`);
});

$('export-template').addEventListener('click', () => {
  const template = selectedTemplate();
  if (!storageReady || !template) return;
  try {
    if (dirty && draft.id === template.id) {
      throw new Error('Сначала сохраните изменения шаблона, чтобы они попали в файл.');
    }
    downloadFile(serializeTemplate(template), `${safeFilenameStem(template.name)}.json`, 'application/json;charset=utf-8');
    showMessage(`Файл шаблона «${template.name}» подготовлен.`);
  } catch (error) {
    showMessage(`Не удалось экспортировать шаблон. ${error.message}`, true);
  }
});

$('import-template').addEventListener('click', () => {
  if (storageReady) $('template-file').click();
});

$('template-file').addEventListener('change', async () => {
  const file = $('template-file').files[0];
  $('template-file').value = '';
  if (!file || !storageReady) return;

  $('import-template').disabled = true;
  try {
    const template = importTemplate(await file.text());
    if (!storageReady) throw new Error('Хранилище недоступно. Обновите страницу.');
    snapshot = store.save([...snapshot.templates, template], snapshot.raw);
    if (!dirty) {
      draft = structuredClone(template);
      renderEditor();
    }
    renderSaved(template.id);
    const draftNote = dirty ? ' Текущий несохранённый черновик остался в редакторе. Чтобы открыть импортированный шаблон, нажмите «Редактировать».' : '';
    showMessage(`Шаблон «${template.name}» импортирован.${draftNote}`);
    $('saved-templates').focus();
  } catch (error) {
    showMessage(`Не удалось импортировать шаблон. ${error.message}`, true);
  } finally {
    $('import-template').disabled = !storageReady;
  }
});

$('saved-templates').addEventListener('change', updateSelection);
$('anchor-item').addEventListener('change', () => {
  if (lastExport && lastExport.anchorItemId !== ($('anchor-item').value || null)) lastExport = null;
  $('export-status').hidden = true;
});
$('start-date').addEventListener('input', () => {
  if (lastExport && lastExport.date !== $('start-date').value) lastExport = null;
  $('export-status').hidden = true;
});

$('apply-form').addEventListener('submit', event => {
  event.preventDefault();
  try {
    if (!storageReady) throw new Error('Не удалось прочитать сохранённые шаблоны. Обновите страницу после проверки настроек хранения.');
    const template = selectedTemplate();
    if (!template) throw new Error('Сначала сохраните и выберите шаблон.');
    if (dirty && draft.id === template.id) throw new Error('В этом шаблоне есть несохранённые изменения. Сначала сохраните их, чтобы они попали в расписание.');
    const date = $('start-date').value;
    const anchorItemId = $('anchor-item').value || null;
    if (!lastExport || lastExport.templateId !== template.id || lastExport.date !== date || lastExport.anchorItemId !== anchorItemId) {
      const schedule = calculateSchedule(template, date, anchorItemId);
      lastExport = { templateId: template.id, date, anchorItemId, content: createCalendar(schedule), count: schedule.length };
    }
    downloadFile(lastExport.content, calendarFilename(template.name, date), 'text/calendar;charset=utf-8');
    $('export-status').className = 'export-status';
    $('export-status').textContent = `Файл подготовлен: ${countLabel(lastExport.count)}. Импортируйте его в своём календаре.`;
    $('export-status').hidden = false;
  } catch (error) {
    $('export-status').className = 'export-status error';
    $('export-status').textContent = error.message;
    $('export-status').hidden = false;
  }
});

window.addEventListener('beforeunload', event => { if (dirty) { event.preventDefault(); event.returnValue = ''; } });
window.addEventListener('storage', event => {
  if (event.key === STORAGE_KEY || event.key === null) {
    showStorageError('Данные изменились в другой вкладке. Скопируйте несохранённые правки и обновите страницу, чтобы загрузить актуальные шаблоны.');
  }
});

try {
  snapshot = store.load();
  storageReady = true;
} catch (error) { showStorageError(error.message); }
renderEditor();
renderSaved();
