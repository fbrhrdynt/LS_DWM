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

  function scan() {
    document.querySelectorAll('.record-table tbody tr, .management-row').forEach(enhance);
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
