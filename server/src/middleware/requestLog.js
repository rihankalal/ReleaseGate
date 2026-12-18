// Logs method, path, status and time only. Never bodies, headers or query values (AC-30).
export function requestLog(enabled = process.env.NODE_ENV !== 'test') {
  return (req, res, next) => {
    if (!enabled) {
      next();
      return;
    }
    // Read now: mounted routers rewrite req.url while they run.
    const { method, path } = req;
    const started = process.hrtime.bigint();
    res.on('finish', () => {
      const ms = Number(process.hrtime.bigint() - started) / 1e6;
      console.log(`${method} ${path} ${res.statusCode} ${ms.toFixed(1)}ms`);
    });
    next();
  };
}
