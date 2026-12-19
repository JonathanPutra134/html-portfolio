const draftPrefix = 'cv-draft-v1-';
const builtInLabels = { jonathan: 'Jonathan Putra', bellycia: 'Bellycia Angel V' };
const companyRoles = new Map([
  ['PT BANK RAKYAT INDONESIA (Persero) Tbk', ['Golang Backend Developer (Contract)']],
  ['KOMPAS GRAMEDIA', ['Backend Developer (Contract)', 'Backend Developer (Internship & Freelance)']],
  ['PT PELITA INTI SEJAHTERA | Tangerang, Indonesia', ['Procurement Transaction Management']],
  ['PT GAJAH TUNGGAL TBK | Tangerang, Indonesia', ['Talent Acquisition & Recruitment Operations Intern']]
]);

function copyBold(source, destination, fields) {
  for (const field of fields) {
    if (typeof destination[field] !== 'string' || !Array.isArray(source.bold?.[field])) continue;
    const ranges = source.bold[field].filter(range => Array.isArray(range) && range.length === 2
      && range.every(Number.isInteger) && range[0] >= 0 && range[0] < range[1] && range[1] <= destination[field].length);
    destination.bold ??= {};
    destination.bold[field] = ranges;
  }
}

function normalizeCV(data) {
  function entry(value, depth) {
    if (!value || typeof value !== 'object' || Array.isArray(value) || depth > 4) {
      throw new Error('Invalid CV entry');
    }
    const result = {};
    for (const field of ['title', 'description', 'date', 'notes', 'kind']) {
      if (typeof value[field] === 'string') result[field] = value[field];
    }
    for (const flag of ['listed', 'boldLabels']) {
      if (value[flag] === true) result[flag] = true;
    }
    copyBold(value, result, ['title', 'description', 'date', 'notes']);
    if (Array.isArray(value.bullets)) {
      result.bullets = value.bullets.flatMap(bullet => {
        if (typeof bullet === 'string') return [{ text: bullet }];
        if (typeof bullet?.text !== 'string') return [];
        const point = { text: bullet.text };
        copyBold(bullet, point, ['text']);
        return [point];
      });
    }
    for (const list of ['rows', 'positions']) {
      if (Array.isArray(value[list])) result[list] = value[list].map(row => entry(row, depth + 1));
    }
    return result;
  }

  if (!data || typeof data.name !== 'string' || !Array.isArray(data.sections)) {
    throw new Error('Invalid CV');
  }

  const cv = {
    name: data.name,
    role: typeof data.role === 'string' ? data.role : '',
    contact: typeof data.contact === 'string' ? data.contact : '',
    sections: data.sections.map(section => entry(section, 0)),
    version: 2
  };
  copyBold(data, cv, ['name', 'role', 'contact']);
  if (data.photo === 'images/bellycia.png' || /^data:image\/(?:png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(data.photo || '')) {
    cv.photo = data.photo;
    if (data.photoInPDF === false) cv.photoInPDF = false;
    if (data.photoSize === 'small') cv.photoSize = 'small';
    if (data.photoCrop === true) cv.photoCrop = true;
    for (const axis of ['photoX', 'photoY']) {
      if (Number.isFinite(data[axis])) cv[axis] = Math.max(0, Math.min(100, data[axis]));
    }
  }

  if (data.version !== 2) {
    for (const section of cv.sections) {
      if (!section.rows) continue;
      const rows = [];
      let company;
      for (const row of section.rows) {
        if (companyRoles.has(row.title)) {
          company = { ...row, positions: [] };
          rows.push(company);
        } else if (company && companyRoles.get(company.title).includes(row.title)) {
          company.positions.push(row);
        } else {
          company = undefined;
          rows.push(row);
        }
      }
      section.rows = rows;
    }
  }
  return cv;
}

function readCV(id) {
  const raw = localStorage.getItem(draftPrefix + id);
  if (raw === null) return { raw, cv: null };
  const data = JSON.parse(raw);
  return { raw, cv: normalizeCV(data), updatedAt: data.updatedAt };
}

function storeCV(id, cv) {
  const raw = JSON.stringify({ ...cv, updatedAt: Date.now() });
  localStorage.setItem(draftPrefix + id, raw);
  return raw;
}

function createCV(cv) {
  const id = 'custom-' + crypto.randomUUID();
  storeCV(id, cv);
  return id;
}

