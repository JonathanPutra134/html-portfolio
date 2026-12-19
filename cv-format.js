function mergeBold(ranges) {
  const merged = [];
  for (const range of [...ranges].sort((a, b) => a[0] - b[0])) {
    const last = merged.at(-1);
    if (last && last[1] >= range[0]) last[1] = Math.max(last[1], range[1]);
    else merged.push([...range]);
  }
  return merged;
}

function paintBold(field, text, ranges) {
  const fragment = document.createDocumentFragment();
  let offset = 0;
  for (const [start, end] of mergeBold(ranges)) {
    if (start > offset) fragment.append(text.slice(offset, start));
    const strong = document.createElement('strong');
    strong.textContent = text.slice(start, end);
    fragment.append(strong);
    offset = end;
  }
  if (offset < text.length) fragment.append(text.slice(offset));
  field.replaceChildren(fragment);
}

function selectedOffsets(field) {
  const selection = window.getSelection();
  if (!selection?.rangeCount || !field.contains(selection.anchorNode) || !field.contains(selection.focusNode)) return null;
  const range = selection.getRangeAt(0);
  const prefix = document.createRange();
  prefix.selectNodeContents(field);
  prefix.setEnd(range.startContainer, range.startOffset);
  const start = prefix.toString().length;
  return [start, start + range.toString().length];
}

function restoreSelection(field, start, end) {
  const range = document.createRange();
  const nodes = document.createTreeWalker(field, NodeFilter.SHOW_TEXT);
  let offset = 0;
  let hasStart = false;
  for (let node = nodes.nextNode(); node; node = nodes.nextNode()) {
    const next = offset + node.length;
    if (!hasStart && start <= next) {
      range.setStart(node, start - offset);
      hasStart = true;
    }
    if (end <= next) {
      range.setEnd(node, end - offset);
      break;
    }
    offset = next;
  }
  if (!hasStart) range.selectNodeContents(field);
  field.focus({ preventScroll: true });
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
}

function readBold(field) {
  const ranges = [];
  const nodes = document.createTreeWalker(field, NodeFilter.SHOW_TEXT);
  let offset = 0;
  for (let node = nodes.nextNode(); node; node = nodes.nextNode()) {
    const end = offset + node.length;
    if (end > offset && node.parentElement.closest('strong')) ranges.push([offset, end]);
    offset = end;
  }
  return mergeBold(ranges);
}

function sliceBold(ranges, start, end) {
  return ranges.filter(([from, to]) => from < end && to > start)
    .map(([from, to]) => [Math.max(from, start) - start, Math.min(to, end) - start]);
}

function insertPlainText(field, text) {
  if (!selectedOffsets(field)) return;
  const selection = window.getSelection();
  const range = selection.getRangeAt(0);
  range.deleteContents();
  const node = document.createTextNode(text);
  range.insertNode(node);
  selection.collapse(node, text.length);
  field.dispatchEvent(new InputEvent('input', { bubbles: true }));
}

