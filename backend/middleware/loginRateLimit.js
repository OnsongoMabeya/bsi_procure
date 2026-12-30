const MAX_ATTEMPTS = 10;
const WINDOW_MS = 15 * 60 * 1000;
const attemptsByIp = new Map();

const cleanupTimer = setInterval(() => {
  const now = Date.now();
  for (const [ip, entry] of attemptsByIp) {
    if (entry.expiresAt <= now) attemptsByIp.delete(ip);
  }
}, WINDOW_MS);
cleanupTimer.unref();

export function loginRateLimit(req, res, next) {
  const now = Date.now();
  const key = req.ip;
  const current = attemptsByIp.get(key);
  const entry = current && current.expiresAt > now
    ? current
    : { count: 0, expiresAt: now + WINDOW_MS };

  if (entry.count >= MAX_ATTEMPTS) {
    res.setHeader('Retry-After', Math.ceil((entry.expiresAt - now) / 1000));
    return res.status(429).json({ error: 'Too many login attempts. Try again later.' });
  }

  entry.count += 1;
  attemptsByIp.set(key, entry);
  next();
}

export function clearLoginAttempts(req) {
  attemptsByIp.delete(req.ip);
}
