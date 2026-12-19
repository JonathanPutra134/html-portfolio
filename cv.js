const requested = new URLSearchParams(location.search).get('profile');
const id = Object.hasOwn(profiles, requested) || /^custom-[a-f0-9-]{36}$/.test(requested || '')
  ? requested : 'jonathan';
const original = Object.hasOwn(profiles, id) ? normalizeCV(profiles[id]) : null;
const key = draftPrefix + id;
const paper = document.querySelector('main');
const statusText = document.querySelector('#save-status');
const edit = document.querySelector('#edit');
const cancelEdit = document.querySelector('#cancel-edit');
const undo = document.querySelector('#undo');
const redo = document.querySelector('#redo');
const bold = document.querySelector('#bold');
const dialog = document.querySelector('#dialog');
const notice = document.querySelector('#notice');
const photoFile = document.querySelector('#photo-file');
const past = [];
const future = [];
const formatFields = new WeakMap();
let editing = !original || new URLSearchParams(location.search).has('edit');
let cv = original ? structuredClone(original) : { name: '', role: '', contact: '', sections: [], version: 2 };
let raw = null;
let dirty = false;
let saveTimer;
let lastField;
let lastInput = 0;
let storageMessage = '';
let editSession;

try {
  raw = localStorage.getItem(key);
  const stored = readCV(id);
  if (stored.cv) cv = stored.cv;
  else if (!original) location.replace('index.html');
} catch {
  storageMessage = 'Draft could not be loaded';
}

const templates = [
  ['Professional summary', 'summary'],
  ['Work experience', 'work', 'company'],
  ['Education', 'education', 'education'],
  ['Skills', 'skills'],
  ['Projects', 'projects', 'project'],
  ['Certifications', 'certificates', 'certificate'],
  ['Languages', 'languages'],
  ['Volunteering', 'volunteering', 'volunteer role'],
  ['Awards & achievements', 'awards', 'award']
];

function sectionTemplate(section) {
  const title = (section.title || '').trim().toLowerCase();
  return templates.find(([label, kind]) => section.kind === kind || title === label.toLowerCase())
    || templates.find(([label, kind]) => (title === 'profile' && kind === 'summary')
      || (title.includes('certificat') && kind === 'certificates') || (title.startsWith('awards') && kind === 'awards'));
}

function add(parent, tag, className = '', text = '') {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  parent.append(element);
  return element;
}

function button(parent, label, action, className = '') {
  const control = add(parent, 'button', className, label);
  control.type = 'button';
  control.onclick = action;
  return control;
}

function refreshToolbar() {
  document.querySelector('#profile-title').textContent = cv.name.trim() || 'Untitled CV';
  statusText.textContent = storageMessage || (dirty ? 'Saving…' : raw ? 'Saved locally' : 'Original CV');
  undo.disabled = !past.length;
  redo.disabled = !future.length;
  document.querySelector('#reset').hidden = !original || !raw;
}

function save() {
  clearTimeout(saveTimer);
  if (!dirty) return;
  try {
    if (localStorage.getItem(key) !== raw) {
      storageMessage = 'Draft changed in another tab. Download this version to keep your edits.';
      refreshToolbar();
      return;
    }
    raw = storeCV(id, cv);
    dirty = false;
    storageMessage = '';
  } catch {
    storageMessage = 'Could not save locally. Download a backup to keep your edits.';
  }
  refreshToolbar();
}

function markChanged() {
  dirty = true;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(save, 500);
  refreshToolbar();
}

function checkpoint() {
  notice.hidden = true;
  past.push(structuredClone(cv));
  if (past.length > 40) past.shift();
  future.length = 0;
}

function change(action, { focus, highlight, message } = {}) {
  checkpoint();
  lastField = null;
  action();
  markChanged();
  render();
  focusTarget(focus, highlight);
  if (message) {
    notice.querySelector('span').textContent = message;
    notice.hidden = false;
  }
}

function focusTarget(selector, highlight) {
  const target = selector && document.querySelector(selector);
  if (!target) return;
  target.focus();
  if (!highlight) return;
  const added = target.closest('.block');
  added?.classList.add('added');
  if (added) setTimeout(() => added.classList.remove('added'), 3000);
}

function stepHistory(from, to, control) {
  if (!from.length) return;
  const focus = document.activeElement.id;
  to.push(cv);
  cv = from.pop();
  lastField = null;
  markChanged();
  render();
  const restored = focus && document.getElementById(focus);
  (restored && !restored.disabled ? restored : control.disabled ? edit : control).focus({ preventScroll: true });
}

function field(parent, tag, record, property, label, {
  style = '', empty = false, multiline = false, format = !['h1', 'h2'].includes(tag), defaultBold = []
} = {}) {
  const value = record[property] || '';
  if (!value.trim() && !(editing && empty)) return;
  const element = add(parent, tag, 'field ' + style, value);
  const ranges = record.bold?.[property] ?? defaultBold;
  if (ranges.length) paintBold(element, value, ranges);
  if (!editing) return element;
  element.id = parent.id + '-field-' + property;
  element.contentEditable = 'plaintext-only';
  element.setAttribute('aria-label', label);
  element.setAttribute('role', 'textbox');
  element.setAttribute('aria-multiline', multiline);
  element.oninput = () => {
    const now = performance.now();
    if (element !== lastField || now - lastInput > 1200) checkpoint();
    lastField = element;
    lastInput = now;
    const text = format ? element.textContent : element.innerText;
    record[property] = multiline ? text : text.replace(/\s*\n\s*/g, ' ');
    if (format && (ranges.length || record.bold?.[property])) {
      record.bold ??= {};
      record.bold[property] = readBold(element);
    }
    if (!record[property]) element.replaceChildren();
    if (tag === 'h2') {
      document.querySelector('#outline a[href="#' + parent.id + '"]').textContent = record[property] || 'Untitled section';
    }
    markChanged();
  };
  if (format) {
    formatFields.set(element, { record, property });
    element.onbeforeinput = event => {
      if (event.inputType === 'insertParagraph' || event.inputType === 'insertLineBreak') {
        event.preventDefault();
        if (multiline) insertPlainText(element, '\n');
      }
    };
    element.onpaste = event => {
      event.preventDefault();
      const text = event.clipboardData.getData('text/plain').replace(/\r\n?/g, '\n');
      insertPlainText(element, multiline ? text : text.replace(/\s*\n\s*/g, ' '));
    };
    element.ondrop = event => event.preventDefault();
  }
  if (!multiline) element.onkeydown = event => {
    if (event.key === 'Enter' && !event.isComposing) {
      event.preventDefault();
      element.blur();
    }
  };
  return element;
}

function boldSelection() {
  const selection = window.getSelection();
  if (!editing || !selection || selection.isCollapsed) return null;
  const node = selection.anchorNode;
  const element = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
  const field = element.closest('[contenteditable]');
  const metadata = formatFields.get(field);
  const offsets = metadata && selectedOffsets(field);
  if (!offsets || offsets[0] === offsets[1]) return null;
  const [start, end] = offsets;
  const ranges = readBold(field);
  const pressed = ranges.some(([from, to]) => from <= start && to >= end);
  return { field, ...metadata, start, end, ranges, pressed };
}

function refreshBold() {
  const selected = boldSelection();
  bold.disabled = !selected;
  bold.setAttribute('aria-pressed', String(selected?.pressed ?? false));
}

function toggleBold() {
  const selected = boldSelection();
  if (!selected) return;
  const { field, record, property, start, end, ranges, pressed } = selected;
  checkpoint();
  lastField = null;
  const text = record[property];
  record.bold ??= {};
  record.bold[property] = pressed
    ? [...sliceBold(ranges, 0, start), ...ranges.filter(([, to]) => to > end).map(([from, to]) => [Math.max(from, end), to])]
    : mergeBold([...ranges, [start, end]]);
  paintBold(field, text, record.bold[property]);
  restoreSelection(field, start, end);
  markChanged();
  refreshBold();
}

function menuFor(block, label) {
  const details = add(block, 'details', 'block-menu');
  const trigger = add(details, 'summary', 'icon', '⋯');
  trigger.setAttribute('aria-label', label);
  if (block.tagName === 'LI') trigger.draggable = true;
  details.addEventListener('toggle', () => {
    if (!details.open) return;
    closeMenus(details);
    const box = details.getBoundingClientRect();
    details.classList.toggle('above', innerHeight - box.bottom < 290 && box.top > 300);
  });
  return add(details, 'div', 'menu');
}

function closeMenus(except) {
  document.querySelectorAll('details[open]:is(.block-menu, .file-menu)').forEach(details => {
    if (details !== except) details.open = false;
  });
}

function action(menu, label, handler, style) {
  return button(menu, label, () => {
    const details = menu.parentElement;
    details.querySelector('summary').focus({ preventScroll: true });
    details.open = false;
    handler();
  }, style);
}

function copy(item) {
  return structuredClone(item);
}

function confirmRemoval(block, label, remove, fallback) {
  paper.querySelector('.keep')?.click();
  block.classList.remove('added');
  block.classList.add('pending-removal');
  const prompt = add(block, 'div', 'removal-prompt');
  const title = block.querySelector(':scope > h2, :scope > .line > .field')?.textContent.trim();
  add(prompt, 'span', '', title ? 'Delete “' + title + '” and its contents?' : 'Delete ' + label + '?');
  const keep = button(prompt, 'Keep', () => {
    prompt.remove();
    block.classList.remove('pending-removal');
    block.querySelector(':scope > .block-menu > summary')?.focus();
  }, 'keep');
  button(prompt, 'Delete', () => change(remove, {
    focus: fallback, message: label[0].toUpperCase() + label.slice(1) + ' deleted.'
  }), 'danger');
  keep.focus();
}

function itemActions(menu, block, items, index, label, selector, fallback) {
  const item = items[index];
  action(menu, 'Duplicate', () => change(() => items.splice(index + 1, 0, copy(item)), {
    focus: selector(index + 1), highlight: true
  }));
  for (const [direction, offset] of [['up', -1], ['down', 1]]) {
    const next = index + offset;
    if (next < 0 || next >= items.length) continue;
    action(menu, 'Move ' + direction, () => change(() => {
      items.splice(index, 1);
      items.splice(next, 0, item);
    }, { focus: selector(next) }));
  }
  action(menu, 'Delete ' + label, () => {
    confirmRemoval(block, label, () => items.splice(index, 1), fallback);
  }, 'danger-text');
}

function appendBullet(block, item, index = item.bullets?.length || 0) {
  change(() => {
    item.bullets ??= [];
    item.bullets.splice(index, 0, { text: '' });
  }, { focus: '#' + block.id + '-bullet-' + index + ' > .field', highlight: true });
}

function renderBullet(list, block, item, bullet, index) {
  const { text } = bullet;
  if (!editing && !text.trim()) return;
  const line = add(list, 'li', 'block');
  line.id = block.id + '-bullet-' + index;
  const label = item.boldLabels && text.split(/(?<=:) |\n/)[0];
  const point = field(line, 'span', bullet, 'text', 'Bullet point', {
    empty: true, multiline: true, defaultBold: label ? [[0, label.length]] : []
  });
  if (!editing) return;

  point.onkeydown = event => {
    if (event.isComposing || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      const offsets = selectedOffsets(point);
      if (!offsets) {
        appendBullet(block, item, index + 1);
        return;
      }
      const [start, end] = offsets;
      const ranges = readBold(point);
      function segment(from, to) {
        return { text: bullet.text.slice(from, to), bold: { text: sliceBold(ranges, from, to) } };
      }
      change(() => item.bullets.splice(index, 1, segment(0, start), segment(end, bullet.text.length)), {
        focus: '#' + block.id + '-bullet-' + (index + 1) + ' > .field', highlight: true
      });
    } else if (event.key === 'Backspace' && !bullet.text) {
      event.preventDefault();
      change(() => item.bullets.splice(index, 1), {
        focus: index ? '#' + block.id + '-bullet-' + (index - 1) + ' > .field' : '#' + block.id + ' > .block-menu > summary'
      });
    }
  };

  const menu = menuFor(line, 'Bullet options');
  action(menu, 'Add bullet below', () => appendBullet(block, item, index + 1));
  itemActions(menu, line, item.bullets, index, 'bullet', i => '#' + block.id + '-bullet-' + i + ' > .field',
    '#' + block.id + ' > .block-menu > summary');
  const trigger = menu.parentElement.querySelector('summary');
  trigger.ondragstart = event => event.dataTransfer.setData('text/plain', line.id);
  line.ondragover = event => event.preventDefault();
  line.ondrop = event => {
    event.preventDefault();
    const source = event.dataTransfer.getData('text/plain');
    const prefix = block.id + '-bullet-';
    const from = Number(source.slice(prefix.length));
    if (!source.startsWith(prefix) || !Number.isInteger(from) || from === index || from < 0 || from >= item.bullets.length) return;
    change(() => {
      const [bullet] = item.bullets.splice(from, 1);
      item.bullets.splice(index, 0, bullet);
    }, { focus: '#' + line.id + ' > .field' });
  };
}

function content(block, item) {
  field(block, 'p', item, 'description', 'Description', { empty: editing && item.description === '', multiline: true });
  if (item.bullets?.some(bullet => editing || bullet.text.trim())) {
    const list = add(block, 'ul');
    item.bullets.forEach((bullet, index) => renderBullet(list, block, item, bullet, index));
  }
  field(block, 'p', item, 'notes', 'Notes', { style: 'notes', multiline: true });
}

function contentActions(menu, block, item, dateLabel) {
  if (item.description === undefined || item.description === '') {
    action(menu, 'Add description', () => {
      const selector = '#' + block.id + ' > .field[aria-label="Description"]';
      if (item.description === '') focusTarget(selector);
      else change(() => { item.description = ''; }, { focus: selector, highlight: true });
    });
  }
  action(menu, 'Add bullet', () => appendBullet(block, item));
  if (dateLabel) action(menu, item.date ? 'Edit date' : 'Add date', () => editDate(item, block.id));
}

function rowView(parent, row, index, rows, label) {
  const company = Array.isArray(row.positions);
  const block = add(parent, 'article', 'block entry' + (company ? ' company' : '') + (row.listed ? ' listed' : ''));
  block.id = parent.id + '-entry-' + index;
  const heading = add(block, company || label !== 'position' ? 'h3' : 'h4', 'line');
  heading.id = block.id + '-heading';
  field(heading, 'span', row, 'title', label === 'company' ? 'Company name' : 'Entry title', {
    empty: true, format: Boolean(row.listed)
  });
  field(heading, 'span', row, 'date', 'Date', { style: 'date' });
  if (editing) {
    const menu = menuFor(block, (row.title || label) + ' options');
    if (company) action(menu, 'Add position', () => insertEntry(block, row.positions, 'position'));
    contentActions(menu, block, row, label);
    itemActions(menu, block, rows, index, company ? 'company and its positions' : label,
      next => '#' + parent.id + '-entry-' + next + ' > .line > .field',
      '#' + parent.id + ' > .block-menu > summary');
  }
  content(block, row);
  if (company) row.positions.forEach((position, i) => rowView(block, position, i, row.positions, 'position'));
}

function insertEntry(block, rows, label, section) {
  const row = label === 'company' ? { title: '', positions: [{ title: '' }] } : { title: '' };
  const index = rows.length;
  change(() => {
    if (section) section.rows = rows;
    rows.push(row);
  }, {
    focus: '#' + block.id + '-entry-' + index + ' > .line > .field', highlight: true
  });
}

function sectionView(section, index) {
  const template = sectionTemplate(section);
  const block = add(paper, 'section', template?.[1] === 'summary' ? 'block summary-section' : 'block');
  block.id = 'section-' + index;
  field(block, 'h2', section, 'title', 'Section title', { empty: true });
  const label = template?.[2] || 'entry';
  const rows = section.rows || [];
  function addEntry() {
    insertEntry(block, rows, label, section);
  }
  if (editing) {
    const menu = menuFor(block, (section.title || 'Section') + ' options');
    action(menu, 'Add ' + label, addEntry);
    contentActions(menu, block, section);
    itemActions(menu, block, cv.sections, index, 'section and its contents', i => '#section-' + i + ' > h2',
      index > 0 ? '#section-' + (index - 1) + ' > .block-menu > summary' : '#add-section');
  }
  content(block, section);
  rows.forEach((row, i) => rowView(block, row, i, rows,
    label === 'company' && !Array.isArray(row.positions) ? 'experience' : label));
  if (editing && template?.[2]) button(block, '+ Add ' + label, addEntry, 'add-entry');
  if (editing && !section.description?.trim() && !rows.length && !section.bullets?.length && !template?.[2]) {
    const useBullets = ['skills', 'languages'].includes(template?.[1]);
    if (useBullets) button(block, '+ Add bullet', () => appendBullet(block, section), 'add-entry');
    else if (section.description !== '') button(block, '+ Add description', () => change(() => {
      section.description = '';
    }, { focus: '#' + block.id + ' > p.field', highlight: true }), 'add-entry');
  }
}


function showDialog(title) {
  document.querySelector('#dialog-title').textContent = title;
  const body = document.querySelector('#dialog-body');
  body.replaceChildren();
  dialog.showModal();
  return body;
}

function reorderSections() {
  const body = showDialog('Reorder sections');
  add(body, 'p', '', 'Drag a section or use the arrows to change its position.');
  const list = add(body, 'ol', 'reorder-list');
  const status = add(body, 'p', 'reorder-status');
  status.setAttribute('role', 'status');
  const order = [...cv.sections];
  button(body, 'Cancel', () => dialog.close());
  const apply = button(body, 'Apply order', () => {
    dialog.close();
    change(() => { cv.sections = order; }, { focus: '#reorder-sections', message: 'Section order updated.' });
  }, 'primary');
  let draggedIndex = null;

  function move(from, to, direction) {
    if (from === to) return;
    const [section] = order.splice(from, 1);
    order.splice(to, 0, section);
    renderList();
    if (direction) {
      const buttons = [...list.children[to].querySelectorAll('button')];
      const preferred = buttons[direction < 0 ? 0 : 1];
      (preferred.disabled ? buttons.find(control => !control.disabled) : preferred).focus();
    }
    status.textContent = (section.title || 'Untitled section') + ' moved to position ' + (to + 1) + ' of ' + order.length + '.';
  }

  function renderList() {
    list.replaceChildren();
    order.forEach((section, index) => {
      const label = section.title || 'Untitled section';
      const row = add(list, 'li', 'reorder-row');
      const handle = add(row, 'span', 'drag-handle', '⠿');
      handle.draggable = true;
      handle.setAttribute('aria-hidden', 'true');
      add(row, 'span', 'reorder-label', label);
      for (const [direction, symbol, offset] of [['up', '↑', -1], ['down', '↓', 1]]) {
        const control = button(row, symbol, () => move(index, index + offset, offset));
        control.setAttribute('aria-label', 'Move ' + label + ' ' + direction);
        control.disabled = index + offset < 0 || index + offset >= order.length;
      }
      handle.ondragstart = event => {
        draggedIndex = index;
        event.dataTransfer.setData('text/plain', label);
        event.dataTransfer.effectAllowed = 'move';
      };
      handle.ondragend = () => {
        draggedIndex = null;
        list.querySelector('.drag-target')?.classList.remove('drag-target');
      };
      row.ondragover = event => {
        if (draggedIndex === null || draggedIndex === index) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        row.classList.add('drag-target');
      };
      row.ondragleave = event => {
        if (!row.contains(event.relatedTarget)) row.classList.remove('drag-target');
      };
      row.ondrop = event => {
        if (draggedIndex === null) return;
        event.preventDefault();
        const from = draggedIndex;
        draggedIndex = null;
        move(from, index);
      };
    });
    apply.disabled = order.every((section, index) => section === cv.sections[index]);
  }

  renderList();
}

function chooseSection() {
  const body = showDialog('Add a section');
  const options = add(body, 'div', 'section-options');
  function insert(title, kind) {
    dialog.close();
    const index = cv.sections.length;
    change(() => cv.sections.push({ title, kind }), { focus: '#section-' + index + ' > h2', highlight: true });
  }
  for (const [name, kind] of templates) button(options, name, () => insert(name, kind));
  button(options, 'Custom section', () => insert('', 'custom'));
}

function labeledInput(parent, label, type, value) {
  const wrapper = add(parent, 'label', 'input-label', label);
  const input = add(wrapper, 'input');
  input.type = type;
  if (value !== undefined) input.value = value;
  return input;
}

const months = ['January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'];

function editDate(item, blockId) {
  const body = showDialog('Edit date');
  const manual = labeledInput(body, 'Date as displayed', 'text', item.date || '');
  manual.placeholder = 'e.g. January 2025 – Present';
  const range = add(body, 'div', 'date-inputs');
  const start = labeledInput(range, 'Start month', 'month');
  const end = labeledInput(range, 'End month', 'month');
  const current = labeledInput(body, 'Ongoing', 'checkbox');
  const existing = (item.date || '').split(/\s[–—-]\s/);
  function monthValue(text) {
    const [month, year] = (text || '').split(' ');
    const index = months.indexOf(month);
    return index >= 0 && /^\d{4}$/.test(year) ? year + '-' + String(index + 1).padStart(2, '0') : '';
  }
  start.value = monthValue(existing[0]);
  end.value = monthValue(existing[1]);
  current.checked = /^present$/i.test(existing[1] || '');
  end.disabled = current.checked;

  function updateDate() {
    function format(value) {
      if (!value) return '';
      const [year, month] = value.split('-');
      return months[Number(month) - 1] + ' ' + year;
    }
    end.disabled = current.checked;
    manual.value = [format(start.value), current.checked ? 'Present' : format(end.value)].filter(Boolean).join(' – ');
  }
  start.onchange = end.onchange = current.onchange = updateDate;
  button(body, 'Apply date', () => {
    dialog.close();
    change(() => { item.date = manual.value.trim(); }, {
      focus: '#' + blockId + ' > .line > .field', highlight: !item.date
    });
  }, 'primary');
}

function showPhoto() {
  const body = showDialog(cv.photo ? 'Edit photo' : 'Add photo');
  if (cv.photo) {
    const sample = add(body, 'img', 'photo-sample');
    sample.src = cv.photo;
    sample.alt = 'Profile photo preview';
    const square = labeledInput(body, 'Square crop', 'checkbox');
    const small = labeledInput(body, 'Small photo', 'checkbox');
    const printed = labeledInput(body, 'Include in PDF', 'checkbox');
    const horizontal = labeledInput(body, 'Crop left to right', 'range', cv.photoX ?? 50);
    const vertical = labeledInput(body, 'Crop top to bottom', 'range', cv.photoY ?? 50);
    square.checked = Boolean(cv.photoCrop);
    small.checked = cv.photoSize === 'small';
    printed.checked = cv.photoInPDF !== false;
    function sampleStyle() {
      sample.classList.toggle('crop', square.checked);
      sample.classList.toggle('small', small.checked);
      sample.style.objectPosition = horizontal.value + '% ' + vertical.value + '%';
      horizontal.disabled = vertical.disabled = !square.checked;
    }
    square.onchange = small.onchange = horizontal.oninput = vertical.oninput = sampleStyle;
    sampleStyle();
    button(body, 'Apply photo settings', () => {
      dialog.close();
      change(() => {
        cv.photoCrop = square.checked;
        cv.photoSize = small.checked ? 'small' : 'regular';
        cv.photoInPDF = printed.checked;
        cv.photoX = Number(horizontal.value);
        cv.photoY = Number(vertical.value);
      }, { focus: '.photo-edit' });
    }, 'primary');
    button(body, 'Remove photo', () => {
      dialog.close();
      change(() => { delete cv.photo; }, { focus: '.photo-edit', message: 'Photo removed.' });
    }, 'danger-text');
  }
  button(body, cv.photo ? 'Replace photo' : 'Choose image', () => photoFile.click());
}

photoFile.onchange = async () => {
  const file = photoFile.files[0];
  if (!file) return;
  photoFile.value = '';
  const current = cv;
  try {
    const bitmap = await createImageBitmap(file);
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 640 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    if (current !== cv || !editing || !dialog.open) return;
    dialog.close();
    change(() => { cv.photo = canvas.toDataURL('image/webp', 0.9); }, { focus: '.photo-edit' });
  } catch {
    if (current === cv && dialog.open) add(document.querySelector('#dialog-body'), 'p', 'danger-text', 'Could not open the image. Try a JPEG, PNG or WebP file.');
  }
};

function renderOutline() {
  const outline = document.querySelector('#outline');
  outline.replaceChildren();
  cv.sections.forEach((section, i) => {
    const link = add(outline, 'a', '', section.title || 'Untitled section');
    link.href = '#section-' + i;
    link.onclick = () => {
      const heading = paper.querySelector(link.hash + ' > h2');
      if (heading) {
        heading.tabIndex = editing ? 0 : -1;
        heading.focus({ preventScroll: true });
      }
    };
  });
}

function render() {
  paper.replaceChildren();
  notice.hidden = true;
  document.body.classList.toggle('editing', editing);
  document.title = (cv.name.trim() || 'Untitled CV') + ' — CV';
  edit.textContent = editing ? 'Finalize CV' : 'Edit CV';
  cancelEdit.hidden = !editing;
  bold.hidden = !editing;
  refreshBold();
  document.querySelector('#add-section').hidden = !editing;
  document.querySelector('#reorder-sections').hidden = !editing || cv.sections.length < 2;
  document.querySelector('.preview-note').hidden = editing;
  refreshToolbar();
  renderOutline();

  const header = add(paper, 'header', cv.photo ? 'identity with-portrait' : 'identity');
  header.id = 'identity';
  const portrait = add(header, 'div', 'portrait' + (cv.photoInPDF === false ? ' omit-photo' : ''));
  const photoHost = editing ? button(portrait, cv.photo ? '' : '+ Add photo', showPhoto, 'photo-edit') : portrait;
  if (editing && cv.photo) photoHost.setAttribute('aria-label', 'Edit photo');
  if (cv.photo) {
    const image = add(photoHost, 'img', (cv.photoCrop ? 'crop ' : '') + (cv.photoSize === 'small' ? 'small' : ''));
    image.alt = editing ? '' : 'Profile photo';
    image.src = cv.photo;
    image.style.objectPosition = (cv.photoX ?? 50) + '% ' + (cv.photoY ?? 50) + '%';
  } else if (!editing) portrait.remove();
  const identity = add(header, 'div', 'identity-text');
  identity.id = 'personal';
  field(identity, 'h1', cv, 'name', 'Full name', { empty: true });
  field(identity, 'p', cv, 'role', 'Professional title', { style: 'role', empty: true });
  paper.id = 'cv';
  field(cv.photo ? identity : paper, 'p', cv, 'contact', 'Contact details', { style: 'contact', empty: true });
  cv.sections.forEach(sectionView);
  if (editing) button(paper, '+ Add section', chooseSection, 'add-section-end');
}

function switchMode() {
  closeMenus();
  lastField = null;
  editing = !editing;
  render();
}

function startEditSession() {
  editSession = { cv: structuredClone(cv), raw, past: structuredClone(past),
    future: structuredClone(future), storageMessage };
}

function finishEditSession() {
  editSession = undefined;
  const url = new URL(location.href);
  if (url.searchParams.has('edit')) {
    url.searchParams.delete('edit');
    history.replaceState(null, '', url);
  }
  switchMode();
  edit.focus({ preventScroll: true });
}

edit.onclick = () => {
  if (editing) {
    save();
    if (dirty) return;
    finishEditSession();
  } else {
    startEditSession();
    switchMode();
  }
};

function discardEdits() {
  const previous = editSession;
  if (raw !== previous.raw) {
    try {
      if (localStorage.getItem(key) !== raw) {
        return 'The saved draft changed in another tab. Close this dialog and reload to open the latest version.';
      }
      if (previous.raw === null) localStorage.removeItem(key);
      else localStorage.setItem(key, previous.raw);
    } catch {
      return 'Could not restore the saved draft. Close this dialog to keep editing.';
    }
  }
  clearTimeout(saveTimer);
  cv = previous.cv;
  raw = previous.raw;
  storageMessage = previous.storageMessage;
  dirty = false;
  past.splice(0, past.length, ...previous.past);
  future.splice(0, future.length, ...previous.future);
  if (dialog.open) dialog.close();
  finishEditSession();
}

cancelEdit.onclick = () => {
  if (raw === editSession.raw && JSON.stringify(cv) === JSON.stringify(editSession.cv)) {
    discardEdits();
    return;
  }
  const body = showDialog('Discard changes?');
  add(body, 'p', '', 'This restores the CV you had when you started editing. Changes from this session will be discarded, including autosaved changes.');
  const feedback = add(body, 'p', 'danger-text');
  feedback.setAttribute('role', 'alert');
  button(body, 'Keep editing', () => dialog.close()).focus();
  button(body, 'Discard changes', () => {
    feedback.textContent = discardEdits() || '';
  }, 'danger');
};
undo.onclick = () => stepHistory(past, future, undo);
redo.onclick = () => stepHistory(future, past, redo);
bold.onpointerdown = event => event.preventDefault();
bold.onclick = toggleBold;
document.addEventListener('selectionchange', refreshBold);
notice.querySelector('button').onclick = undo.onclick;
document.querySelector('#add-section').onclick = chooseSection;
document.querySelector('#reorder-sections').onclick = reorderSections;
let returnToEditing = false;
window.addEventListener('beforeprint', () => {
  save();
  returnToEditing = editing;
  if (returnToEditing) switchMode();
});
window.addEventListener('afterprint', () => {
  if (returnToEditing) switchMode();
  returnToEditing = false;
});
document.querySelector('#print').onclick = () => window.print();

function closeFileMenu() {
  document.querySelector('.file-menu').open = false;
}

document.querySelector('#backup').onclick = () => {
  const blob = new Blob([JSON.stringify(cv, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = (cv.name.trim().replace(/[^a-z0-9]+/gi, '-').toLowerCase() || 'cv') + '-backup.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  closeFileMenu();
};

document.querySelector('#duplicate').onclick = () => {
  const body = showDialog('Duplicate CV');
  closeFileMenu();
  const name = labeledInput(body, 'Name for this copy', 'text', (cv.name || 'Untitled CV') + ' (copy)');
  name.select();
  button(body, 'Create copy', () => {
    try {
      save();
      const next = createCV({ ...cv, name: name.value.trim() || 'Untitled CV' });
      location.href = 'cv.html?profile=' + next + '&edit';
    } catch {
      add(body, 'p', 'danger-text', 'Could not create a copy in this browser.');
    }
  }, 'primary');
};

document.querySelector('#reset').onclick = () => {
  const body = showDialog('Restore original CV?');
  closeFileMenu();
  add(body, 'p', '', 'Replace the current draft with the original. You can undo this change while this page is open.');
  button(body, 'Restore original', () => {
    dialog.close();
    change(() => { cv = structuredClone(original); }, { message: 'Original CV restored.' });
  }, 'danger');
};

document.addEventListener('click', event => {
  closeMenus(event.target.closest('.block-menu, .file-menu'));
});
document.addEventListener('focusout', event => {
  if (event.target === lastField) lastField = null;
});
document.addEventListener('keydown', event => {
  if (dialog.open || event.isComposing) return;
  if (event.key === 'Escape') {
    const open = document.querySelector('details[open]:is(.block-menu, .file-menu)');
    closeMenus();
    if (open) open.querySelector('summary').focus();
    else paper.querySelector('.keep')?.click();
  }
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
  const key = event.key.toLowerCase();
  if (key === 's') {
    event.preventDefault();
    save();
  } else if (editing && key === 'b' && paper.contains(document.activeElement)) {
    event.preventDefault();
    toggleBold();
  } else if (editing && ['z', 'y'].includes(key)) {
    event.preventDefault();
    if (key === 'y' || event.shiftKey) redo.click();
    else undo.click();
  }
});

window.addEventListener('pagehide', save);
window.addEventListener('beforeunload', event => {
  save();
  if (dirty) {
    event.preventDefault();
    event.returnValue = true;
  }
});
if (matchMedia('(max-width: 900px)').matches) document.querySelector('.outline-panel').open = false;
if (editing) startEditSession();
render();

