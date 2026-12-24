export function getRequestMeta(req) {
  const forwarded = req.headers['x-forwarded-for'];
  const ipAddress = Array.isArray(forwarded)
    ? forwarded[0]
    : typeof forwarded === 'string'
      ? forwarded.split(',')[0].trim()
      : req.ip || req.socket?.remoteAddress || null;

  const userAgent = req.headers['user-agent']
    ? String(req.headers['user-agent']).slice(0, 255)
    : null;

  return {
    ipAddress,
    userAgent,
  };
}
