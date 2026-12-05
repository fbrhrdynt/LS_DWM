export function notFound(req, res) {
  res.status(404).render('errors/404', { title: 'Page not found' });
}

export function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);

  if (error?.type === 'entity.parse.failed' || error?.type === 'entity.too.large') {
    return res.status(error.type === 'entity.too.large' ? 413 : 400)
      .render('errors/400', { title: error.type === 'entity.too.large' ? 'Request too large' : 'Invalid request body' });
  }

  console.error(error);

  if (error?.name === 'MulterError' || String(error?.message || '').startsWith('Unsupported file type:')) {
    return res.status(400).render('errors/400', { title: error.message || 'Upload rejected' });
  }

  res.status(500).render('errors/500', {
    title: 'Server error',
    errorId: Date.now().toString(36)
  });
}
