// Configuration Data: bottom sheet for editing/adding dropdown options.
(() => {
  const optionSheet = document.getElementById('optionSheet');
  const addSheet = document.getElementById('addSheet');
  if (!optionSheet || !addSheet) return;

  const base = list => `/settings/configuration/${encodeURIComponent(list)}/options`;
  const ICON_SHOW = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12s3.5-7 9-7 9 7 9 7-3.5 7-9 7-9-7-9-7z"/><circle cx="12" cy="12" r="3"/></svg>';
  const ICON_HIDE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18"/><path d="M10.6 5.1A10 10 0 0 1 12 5c5.5 0 9 7 9 7a16 16 0 0 1-3.2 4.1M6.6 6.6C4.3 8.1 3 12 3 12s3.5 7 9 7a9.6 9.6 0 0 0 4.4-1.1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';
  let lastTrigger = null;

  function open(sheet, trigger) {
    lastTrigger = trigger;
    if (typeof sheet.showModal === 'function') sheet.showModal(); else sheet.setAttribute('open', '');
    document.body.classList.add('sheet-open');
    requestAnimationFrame(() => sheet.classList.add('is-visible'));
  }

  function close(sheet) {
    sheet.classList.remove('is-visible');
    document.body.classList.remove('sheet-open');
    setTimeout(() => {
      if (sheet.open) {
        if (typeof sheet.close === 'function') sheet.close(); else sheet.removeAttribute('open');
      }
      lastTrigger?.focus({ preventScroll: true });
    }, 180);
  }

  function fillOptionSheet(row) {
    const d = row.dataset;
    const url = `${base(d.list)}/${encodeURIComponent(d.id)}`;
    const usage = Number(d.usage || 0);

    optionSheet.querySelector('[data-sheet-list]').textContent = d.listTitle;
    optionSheet.querySelector('[data-sheet-title]').textContent = d.label;
    optionSheet.querySelector('[data-sheet-code]').textContent = d.value;
    optionSheet.querySelector('[data-sheet-usage]').textContent = usage
      ? `Used in ${usage} report${usage === 1 ? '' : 's'}${d.active === '1' ? '' : ' · hidden from new choices'}`
      : `Not used in any report yet${d.active === '1' ? '' : ' · hidden from new choices'}`;

    // Name / group / code
    const update = optionSheet.querySelector('[data-form="update"]');
    update.action = `${url}/update`;
    update.elements.label.value = d.label;
    update.elements.value.value = d.value;
    update.querySelector('.sheet-advanced').open = false;
    const groupEditable = d.hasGroup === '1' && d.system !== '1';
    update.querySelector('[data-group-field]').hidden = !groupEditable;
    update.elements.group.disabled = !groupEditable;
    if (groupEditable) update.elements.group.value = d.group || 'water';
    update.querySelector('[data-group-locked]').hidden = !(d.hasGroup === '1' && d.system === '1');
    const warning = update.querySelector('[data-code-warning]');
    const showWarning = () => {
      const changed = update.elements.value.value.trim().toUpperCase() !== d.value;
      warning.hidden = !changed;
      warning.textContent = usage
        ? `The ${usage} report${usage === 1 ? '' : 's'} using ${d.value} will be updated to the new code.`
        : 'No report uses this option yet, so only the code changes.';
    };
    update.elements.value.oninput = showWarning;
    showWarning();

    // Order + show/hide
    const up = optionSheet.querySelector('[data-form="move-up"]');
    const down = optionSheet.querySelector('[data-form="move-down"]');
    up.action = down.action = `${url}/move`;
    up.querySelector('button').disabled = d.first === '1';
    down.querySelector('button').disabled = d.last === '1';
    const active = optionSheet.querySelector('[data-form="active"]');
    active.action = `${url}/active`;
    const isActive = d.active === '1';
    active.elements.active.value = isActive ? '0' : '1';
    active.querySelector('[data-active-button]').innerHTML = `${isActive ? ICON_HIDE : ICON_SHOW}<span>${isActive ? 'Hide' : 'Show'}</span>`;

    // Remove: delete when unused, otherwise replace with another option
    const del = optionSheet.querySelector('[data-form="delete"]');
    del.action = `${url}/delete`;
    del.dataset.confirm = `Delete "${d.label}"?`;
    del.hidden = usage > 0;

    const replace = optionSheet.querySelector('[data-form="replace"]');
    replace.action = `${url}/replace`;
    const select = replace.querySelector('[data-replace-select]');
    const others = [...document.querySelectorAll(`[data-option-sheet][data-list="${CSS.escape(d.list)}"]`)]
      .filter(el => el.dataset.id !== d.id);
    select.replaceChildren(new Option('Choose an option…', ''),
      ...others.map(el => new Option(`${el.dataset.label} (${el.dataset.value})${el.dataset.active === '1' ? '' : ' · hidden'}`, el.dataset.id)));
    replace.hidden = usage === 0 || !others.length;
    replace.dataset.confirm = `Replace "${d.label}"? ${usage} report${usage === 1 ? '' : 's'} will switch to the option you picked, then "${d.label}" is removed.`;
    optionSheet.querySelector('.sheet-remove').hidden = del.hidden && replace.hidden;
  }

  document.addEventListener('click', event => {
    const row = event.target.closest('[data-option-sheet]');
    if (row) {
      fillOptionSheet(row);
      open(optionSheet, row);
      return;
    }

    const add = event.target.closest('[data-add-sheet]');
    if (add) {
      const d = add.dataset;
      const form = addSheet.querySelector('[data-form="add"]');
      addSheet.querySelector('[data-sheet-list]').textContent = d.listTitle;
      form.action = base(d.list);
      form.reset();
      form.querySelector('.sheet-advanced').open = false;
      const hasGroup = d.hasGroup === '1';
      form.querySelector('[data-group-field]').hidden = !hasGroup;
      form.elements.group.disabled = !hasGroup;
      open(addSheet, add);
      setTimeout(() => form.elements.label.focus(), 60);
      return;
    }

    if (event.target.closest('[data-sheet-close]')) {
      close(event.target.closest('dialog'));
      return;
    }

    // Tap on the dimmed backdrop (outside the sheet box) closes it.
    if (event.target instanceof HTMLDialogElement && event.target.classList.contains('sheet')) {
      const r = event.target.getBoundingClientRect();
      const inside = event.clientX >= r.left && event.clientX <= r.right && event.clientY >= r.top && event.clientY <= r.bottom;
      if (!inside) close(event.target);
    }
  });

  [optionSheet, addSheet].forEach(sheet => sheet.addEventListener('cancel', event => {
    event.preventDefault();
    close(sheet);
  }));

  // After a save the server redirects to #list-<key>: open and reveal that list.
  const target = location.hash && document.querySelector(location.hash);
  if (target instanceof HTMLDetailsElement) {
    target.open = true;
    target.scrollIntoView({ block: 'start' });
  }
})();
