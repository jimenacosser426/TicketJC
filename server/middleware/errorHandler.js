function errorHandler(err, _req, res, _next) {
  const statusCode = Number.isInteger(err.statusCode) ? err.statusCode : 500;
  const message =
    statusCode >= 500
      ? 'Error interno del servidor en TicketJC'
      : err.message || 'Solicitud inválida';

  if (statusCode >= 500) {
    console.error('[TicketJC Error]', err);
  }

  res.status(statusCode).json({
    error: message,
    ...(err.details ? { details: err.details } : {})
  });
}

module.exports = errorHandler;