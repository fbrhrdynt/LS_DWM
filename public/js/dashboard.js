document.querySelectorAll('.analytics-range').forEach(form => {
  form.addEventListener('submit', () => {
    form.querySelector('[role="status"]').hidden = false;
    form.setAttribute('aria-busy', 'true');
  });
});
window.addEventListener('pageshow', () => {
  document.querySelectorAll('.analytics-range').forEach(form => {
    form.removeAttribute('aria-busy');
    form.querySelector('[role="status"]').hidden = true;
  });
});
