import {
  CONFIG_LISTS,
  ConfigInputError,
  createOption,
  deleteOption,
  listsForAdmin,
  mergeOption,
  moveOption,
  setOptionActive,
  updateOption
} from '../services/config-options.service.js';

function clean(value, max = 300) {
  return String(value ?? '').trim().slice(0, max);
}

function back(res, listKey, kind, message) {
  const anchor = Object.hasOwn(CONFIG_LISTS, listKey) ? `#list-${listKey}` : '';
  res.redirect(`/settings/configuration?${kind}=${encodeURIComponent(message)}${anchor}`);
}

function handle(action) {
  return (req, res, next) => {
    const listKey = String(req.params.listKey || '');
    try {
      const message = action(req, listKey);
      back(res, listKey, 'notice', message);
    } catch (error) {
      if (error instanceof ConfigInputError) return back(res, listKey, 'error', error.message);
      next(error);
    }
  };
}

export function configurationPage(req, res) {
  res.render('settings/configuration', {
    title: 'Configuration Data',
    lists: listsForAdmin(),
    notice: clean(req.query.notice),
    error: clean(req.query.error)
  });
}

export const addOption = handle((req, listKey) => {
  const created = createOption(listKey, req.body);
  return `Added "${created.label}" to ${CONFIG_LISTS[listKey].title}.`;
});

export const editOption = handle((req, listKey) => {
  const result = updateOption(listKey, req.params.optionId, req.body);
  if (!result.codeChanged) return 'Option updated.';
  return `Option updated. Code changed from ${result.oldValue} to ${result.newValue}` +
    (result.recordsUpdated ? ` in ${result.recordsUpdated} report field(s).` : '.');
});

export const toggleOption = handle((req, listKey) => {
  const active = String(req.body.active) === '1';
  setOptionActive(listKey, req.params.optionId, active);
  return active ? 'Option activated.' : 'Option deactivated. Existing reports keep their value.';
});

export const removeOption = handle((req, listKey) => {
  const label = deleteOption(listKey, req.params.optionId);
  return `Deleted "${label}".`;
});

export const reorderOption = handle((req, listKey) => {
  moveOption(listKey, req.params.optionId, req.body.direction === 'up' ? 'up' : 'down');
  return 'Order updated.';
});

export const replaceOption = handle((req, listKey) => {
  const result = mergeOption(listKey, req.params.optionId, req.body.target_id);
  return `"${result.from}" replaced by "${result.to}"` + (result.moved ? ` in ${result.moved} report field(s).` : '.');
});
