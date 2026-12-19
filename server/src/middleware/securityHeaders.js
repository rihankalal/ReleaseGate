// The API answers only with JSON, so a browser is told to load nothing from it and never frame it.
const HEADERS = Object.freeze({
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
});

export function securityHeaders(req, res, next) {
  res.set(HEADERS);
  next();
}
