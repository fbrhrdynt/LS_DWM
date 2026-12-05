// Compact record lists on phones.
// Each list row becomes tappable (opens its main link) and every other row
// action is collected into one "⋯" menu. Desktop keeps the original buttons;
// CSS decides which version is visible.
(() => {
  const MORE_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/></svg>';
  const INTERACTIVE = 'a,button,summary,input,select,textarea,label,form,.action-menu-content';

  function actionItems(container) {
    const items = [];
    [...container.children].forEach(el => {
      if (el.classList.contains('row-more')) return;
      if (el.matches('details.action-menu')) {
        const content = el.querySelector('.action-menu-content');
        if (content) items.push(...content.children);
      } else if (el.matches('a,form,button')) {
        items.push(el);
      }
    });
    return items;
  }

  function enhance(row) {
    if (row.dataset.compact) return;
    row.dataset.compact = '1';

    const isManagement = row.classList.contains('management-row');
    const container = isManagement
      ? (row.querySelector(':scope > .row-actions') || row)
      : (row.querySelector('.record-actions .row-actions') || row.querySelector('.record-actions'));
    if (!container) return;

    const items = isManagement && container === row
      ? [...row.querySelectorAll(':scope > a.secondary-button, :scope > form')]
      : actionItems(container);

    const primaryLink = row.querySelector('.record-primary a[href], a.project-link[href]')
      || items.find(el => el.matches('a[href]'));
    const href = primaryLink?.getAttribute('href');
    if (href) {
      row.dataset.rowHref = href;
      row.classList.add('row-tappable');
    }

    const menuItems = items.filter(el => !(el.matches('a[href]') && el.getAttribute('href') === href));
    if (!menuItems.length) return;

    const details = document.createElement('details');
    details.className = 'action-menu row-more';
    const summary = document.createElement('summary');
    summary.setAttribute('aria-label', 'More actions');
    summary.innerHTML = MORE_ICON;
    const panel = document.createElement('div');
    panel.className = 'action-menu-content';
    menuItems.forEach(item => {
      const clone = item.cloneNode(true);
      clone.removeAttribute('id');
      clone.querySelectorAll('[id]').forEach(el => el.removeAttribute('id'));
      clone.querySelectorAll('a,button').forEach(el => el.classList.add('menu-item'));
      if (clone.matches('a,button')) clone.classList.add('menu-item');
      panel.append(clone);
    });
    details.append(summary, panel);
    container.append(details);
    row.classList.add('has-row-more');
  }

  // Filters: on phones only the search box stays visible; the other fields
  // fold into a "Filters" panel. Desktop layout is untouched (display: contents).
  const FILTER_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/></svg>';
  const openFilters = new Set();

  function activeFilterCount(form) {
    return [...form.querySelectorAll('.filter-more select')].filter(sel => {
      const first = sel.options[0];
      return first && first.value === '' && sel.value !== '';
    }).length;
  }

  function enhanceFilters(form) {
    if (form.dataset.compactFilters) return;
    const search = form.querySelector('input[type="search"]')?.closest('label');
    const rest = [...form.children].filter(el => el !== search && !el.matches('input[type="hidden"], noscript'));
    if (!search || !rest.length) return;
    form.dataset.compactFilters = '1';
    const key = `${location.pathname}#${[...document.querySelectorAll('form.list-toolbar')].indexOf(form)}`;

    const head = document.createElement('div');
    head.className = 'filter-head';
    search.before(head);
    head.append(search);
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'filter-toggle';
    toggle.setAttribute('aria-label', 'Show filters');
    toggle.innerHTML = `${FILTER_ICON}<span class="filter-count" hidden></span>`;
    head.append(toggle);

    const more = document.createElement('div');
    more.className = 'filter-more';
    more.id = `filters-${Math.random().toString(36).slice(2, 8)}`;
    toggle.setAttribute('aria-controls', more.id);
    rest.forEach(el => more.append(el));
    head.after(more);

    const sync = () => {
      const open = openFilters.has(key);
      form.classList.toggle('filters-open', open);
      toggle.setAttribute('aria-expanded', String(open));
      const count = activeFilterCount(form);
      const badge = toggle.querySelector('.filter-count');
      badge.hidden = !count;
      badge.textContent = count;
    };
    toggle.addEventListener('click', () => {
      openFilters.has(key) ? openFilters.delete(key) : openFilters.add(key);
      sync();
    });
    form.addEventListener('change', sync);
    sync();
  }

  function scan() {
    document.querySelectorAll('.record-table tbody tr, .management-row').forEach(enhance);
    document.querySelectorAll('form.list-toolbar').forEach(enhanceFilters);
  }

  document.addEventListener('click', event => {
    const row = event.target.closest('.row-tappable');
    if (!row || event.defaultPrevented || event.target.closest(INTERACTIVE)) return;
    if (!window.matchMedia('(max-width: 760px)').matches) return;
    location.assign(row.dataset.rowHref);
  });

  let queued = false;
  new MutationObserver(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; scan(); });
  }).observe(document.body, { childList: true, subtree: true });

  scan();
})();
