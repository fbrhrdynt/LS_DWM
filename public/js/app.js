const THEME_KEY = 'dwm-theme';

function currentTheme() {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

function applyTheme(theme, persist = true) {
  const next = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.dataset.theme = next;

  if (persist) {
    try { localStorage.setItem(THEME_KEY, next); } catch {}
  }

  const meta = document.getElementById('themeColorMeta');
  if (meta) meta.setAttribute('content', next === 'dark' ? '#101419' : '#f7f9fc');

  document.querySelectorAll('[data-theme-toggle]').forEach(button => {
    const label = button.querySelector('[data-theme-label]');
    if (label) label.textContent = next === 'dark' ? 'Light' : 'Dark';
    button.setAttribute('aria-pressed', String(next === 'dark'));
    button.title = next === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
  });
}

applyTheme(currentTheme(), false);

document.querySelectorAll('[data-theme-toggle]').forEach(button => {
  button.addEventListener('click', () => {
    applyTheme(currentTheme() === 'dark' ? 'light' : 'dark');
  });
});

// Navigation drawer (phones/tablets). The sidebar slides over the page from
// wherever the user is scrolled, so it is always visible when opened.
const menuButton = document.getElementById('menuButton');
const sidebar = document.getElementById('appSidebar');

function setNav(open) {
  if (!menuButton || !sidebar) return;
  document.body.classList.toggle('nav-open', open);
  menuButton.setAttribute('aria-expanded', String(open));
  menuButton.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  if (open) {
    sidebar.querySelector('.nav-link.active, .nav-link')?.focus({ preventScroll: true });
  } else if (sidebar.contains(document.activeElement)) {
    menuButton.focus({ preventScroll: true });
  }
}

menuButton?.addEventListener('click', () => setNav(!document.body.classList.contains('nav-open')));
document.querySelectorAll('[data-nav-close]').forEach(el => el.addEventListener('click', () => setNav(false)));
document.querySelectorAll('[data-nav-open]').forEach(el => el.addEventListener('click', () => setNav(true)));
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && document.body.classList.contains('nav-open')) setNav(false);
});
window.matchMedia('(min-width: 1024px)').addEventListener?.('change', event => { if (event.matches) setNav(false); });

document.addEventListener('click', event => {
  const button = event.target.closest('[data-open-create]');
  if (!button) return;
  const drawer = document.getElementById(button.dataset.openCreate);
  if (!drawer) return;
    drawer.open = !drawer.open;
    button.setAttribute('aria-expanded', String(drawer.open));
    if (drawer.open) {
      drawer.scrollIntoView({ block: 'nearest' });
      drawer.querySelector('input:not([type="hidden"]),select')?.focus({ preventScroll: true });
    }
});

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/static/sw.js').catch(() => {});
  });
}

// Keep destructive confirmations compatible with script-src-attr 'none'.
document.addEventListener('submit', event => {
  const form = event.target;
  if (!(form instanceof HTMLFormElement)) return;
  if (form.dataset.confirm && !window.confirm(form.dataset.confirm)) {
    event.preventDefault();
    return;
  }
  if (form.method.toLowerCase() !== 'post') return;
  if (form.dataset.submitting) { event.preventDefault(); return; }
  form.dataset.submitting = 'true';
  form.setAttribute('aria-busy', 'true');
  const submit = event.submitter;
  if (submit) { submit.setAttribute('aria-disabled', 'true'); submit.textContent = 'Please wait…'; }
});
window.addEventListener('pageshow', event => {
  if (event.persisted) location.reload();
});
document.querySelectorAll('nav a').forEach(link => {
  if (link.pathname === location.pathname || link.classList.contains('active')) link.setAttribute('aria-current', 'page');
});
document.querySelectorAll('.table-wrap, .table-scroll, .retort-scroll-wrapper').forEach(table => {
  table.tabIndex = 0;
  table.setAttribute('role', 'region');
  table.setAttribute('aria-label', 'Scrollable data table');
});
document.querySelectorAll('.alert').forEach(alert => alert.setAttribute('role', alert.classList.contains('error') ? 'alert' : 'status'));
// Keep table semantics when narrow layouts use grid rows, including Safari.
document.querySelectorAll('.record-table').forEach(table => {
  table.setAttribute('role', 'table');
  table.querySelectorAll('thead,tbody').forEach(group => group.setAttribute('role', 'rowgroup'));
  table.querySelectorAll('tr').forEach(row => row.setAttribute('role', 'row'));
  table.querySelectorAll('th').forEach(cell => cell.setAttribute('role', 'columnheader'));
  table.querySelectorAll('td').forEach(cell => cell.setAttribute('role', 'cell'));
});
document.querySelectorAll('label:has([required]) > span').forEach(label => {
  const marker = document.createElement('span');
  marker.className = 'required-marker'; marker.textContent = ' *'; marker.setAttribute('aria-hidden', 'true');
  label.append(marker);
});

// Enhance existing lists without changing server authorization or data relationships.
document.querySelectorAll('[data-filter-list]').forEach((list, index) => {
  if (document.querySelector('[data-instant-filter]')) return;
  const rows = [...list.querySelectorAll('.management-row, tbody > tr')];
  if (!rows.length) return;
  const toolbar = document.createElement('div'); toolbar.className = 'list-toolbar';
  const label = document.createElement('label'); label.textContent = 'Search records';
  const input = document.createElement('input'); input.type = 'search'; input.placeholder = 'Search this list…';
  label.append(input);
  const status = document.createElement('p'); status.className = 'muted'; status.setAttribute('role', 'status');
  const previous = document.createElement('button'); previous.type = 'button'; previous.className = 'secondary-button'; previous.textContent = 'Previous';
  const next = document.createElement('button'); next.type = 'button'; next.className = 'secondary-button'; next.textContent = 'Next';
  const sortLabel = document.createElement('label'); sortLabel.textContent = 'Sort records';
  const sort = document.createElement('select');
  const isReport = list.hasAttribute('data-report-list');
  const sortOptions = isReport ? [['original','Newest first'],['dateAsc','Oldest first']] : [['original', 'Original order'], ['asc', 'A–Z'], ['desc', 'Z–A']];
  for (const [value, text] of sortOptions) { const option = document.createElement('option'); option.value = value; option.textContent = text; sort.append(option); }
  sortLabel.append(sort);
  const statusSelect = document.createElement('select');
  if (isReport) {
    const statusLabel = document.createElement('label'); statusLabel.textContent = 'Status';
    for (const [value,text] of [['','All statuses'],['DRAFT','Draft'],['PENDING','Pending validation'],['VALIDATED','Validated']]) { const option = document.createElement('option'); option.value = value; option.textContent = text; statusSelect.append(option); }
    statusLabel.append(statusSelect); toolbar.append(label,statusLabel,sortLabel,status,previous,next);
  } else toolbar.append(label, sortLabel, status, previous, next);
  list.before(toolbar);
  const url = new URL(location.href); const key = `list${index}`;
  input.value = url.searchParams.get(key) || '';
  sort.value = ['asc','desc','dateAsc'].includes(url.searchParams.get(`sort${index}`)) ? url.searchParams.get(`sort${index}`) : 'original';
  let page = 1;
  const empty = document.createElement('p'); empty.className = 'empty-state'; empty.textContent = 'No matching records. Try another search.'; list.after(empty);
  const searchable = rows.map(row => row.textContent.toLocaleLowerCase());
  function render() {
    const query = input.value.trim().toLocaleLowerCase();
    const matches = rows.filter((row, i) => searchable[i].includes(query) && (!isReport || !statusSelect.value || row.dataset.status === statusSelect.value));
    if (isReport) matches.sort((a,b) => (a.dataset.date || '').localeCompare(b.dataset.date || '') * (sort.value === 'dateAsc' ? 1 : -1));
    else if (sort.value !== 'original') matches.sort((a, b) => a.textContent.localeCompare(b.textContent, undefined, { numeric: true }) * (sort.value === 'desc' ? -1 : 1));
    matches.forEach(row => row.parentElement.append(row));
    const pages = Math.max(1, Math.ceil(matches.length / 20)); page = Math.min(page, pages);
    const visible = new Set(matches.slice((page - 1) * 20, page * 20));
    rows.forEach(row => { row.hidden = !visible.has(row); });
    status.textContent = `${matches.length} records · Page ${page} of ${pages}`;
    previous.disabled = page === 1; next.disabled = page === pages; empty.hidden = matches.length > 0;
  }
  input.addEventListener('input', () => {
    page = 1; render(); const updated = new URL(location.href);
    if (input.value) updated.searchParams.set(key, input.value); else updated.searchParams.delete(key);
    history.replaceState(null, '', updated);
  });
  sort.addEventListener('change', () => { page = 1; render(); const updated = new URL(location.href); if (sort.value === 'original') updated.searchParams.delete(`sort${index}`); else updated.searchParams.set(`sort${index}`, sort.value); history.replaceState(null, '', updated); });
  statusSelect.addEventListener('change', () => { page = 1; render(); });
  previous.addEventListener('click', () => { page--; render(); }); next.addEventListener('click', () => { page++; render(); }); render();
});

document.querySelector('main')?.setAttribute('id', 'mainContent');

// Keep the active report section tab visible on narrow screens.
document.querySelector('.section-tab.active')?.scrollIntoView({ block: 'nearest', inline: 'center' });
