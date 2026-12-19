const list = document.querySelector('.profile-list');
const dialog = document.querySelector('#profile-dialog');

function profileCard(id, name, role, updatedAt) {
  const card = document.createElement('a');
  card.className = 'profile-card';
  card.href = 'cv.html?profile=' + encodeURIComponent(id);
  const copy = document.createElement('span');
  const title = document.createElement('span');
  title.className = 'profile-name';
  title.textContent = name || 'Untitled CV';
  copy.append(title);
  if (role) {
    const subtitle = document.createElement('span');
    subtitle.className = 'native-name';
    subtitle.textContent = role;
    copy.append(subtitle);
  }
  if (updatedAt) {
    const status = document.createElement('span');
    status.className = 'draft-date';
    status.textContent = 'Edited ' + new Date(updatedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
    copy.append(status);
  }
  const arrow = document.createElement('span');
  arrow.className = 'arrow';
  arrow.textContent = '→';
  arrow.setAttribute('aria-hidden', 'true');
  card.append(copy, arrow);
  list.append(card);
}

function refreshProfiles() {
  const builtIns = { jonathan: 'Backend Developer', bellycia: 'Procurement Specialist' };
  list.replaceChildren();
  for (const [id, role] of Object.entries(builtIns)) {
    let saved;
    try { saved = readCV(id); } catch { /* The original CV is always available. */ }
    const name = saved?.cv?.name;
    const original = builtInLabels[id];
    const label = name && name.toLowerCase() !== original.toLowerCase() ? name : original;
    profileCard(id, label, saved?.cv ? saved.cv.role : role, saved?.updatedAt);
  }
  try {
    const ids = Object.keys(localStorage).filter(key => key.startsWith(draftPrefix + 'custom-'));
    for (const key of ids) {
      const id = key.slice(draftPrefix.length);
      try {
        const saved = readCV(id);
        if (saved.cv) profileCard(id, saved.cv.name, saved.cv.role, saved.updatedAt);
      } catch { /* Skip an unreadable saved profile. */ }
    }
  } catch { /* Browser storage can be unavailable. */ }
}

function openEditor(cv) {
  const id = createCV(cv);
  location.href = 'cv.html?profile=' + id + '&edit';
}

document.querySelector('#create-profile').onclick = () => {
  document.querySelector('#profile-error').textContent = '';
  dialog.showModal();
};
document.querySelector('#profile-form').onsubmit = event => {
  event.preventDefault();
  try {
    openEditor({ version: 2, name: document.querySelector('#new-name').value.trim(), role: '', contact: '',
      sections: [{ title: 'Profile', kind: 'summary' }] });
  } catch {
    document.querySelector('#profile-error').textContent = 'Could not create a profile in this browser.';
  }
};
const upload = document.querySelector('#backup-file');
document.querySelector('#import-backup').onclick = () => upload.click();
upload.onchange = async () => {
  const file = upload.files[0];
  upload.value = '';
  if (!file) return;
  const message = document.querySelector('#import-status');
  let cv;
  try {
    cv = normalizeCV(JSON.parse(await file.text()));
  } catch {
    message.textContent = 'This file is not a valid CV backup.';
    return;
  }
  try {
    openEditor(cv);
  } catch {
    message.textContent = 'Could not save the imported CV in this browser.';
  }
};
window.addEventListener('pageshow', refreshProfiles);
refreshProfiles();

