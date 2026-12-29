const express = require('express');
const cors = require('cors');
const path = require('path');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 5001;
const isProd = process.env.NODE_ENV === 'production';

app.disable('x-powered-by');
app.set('trust proxy', 1);

// Security headers (zero extra dependencies)
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader(
    'Permissions-Policy',
    'geolocation=(self), camera=(self), accelerometer=(self), gyroscope=(self), magnetometer=(self)'
  );
  if (isProd) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
});

// CORS: same-origin in production, explicit allowlist when CORS_ORIGIN is configured
const allowedOrigins = (process.env.CORS_ORIGIN || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true); // same-origin / curl / mobile
      if (!isProd && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
        return callback(null, true);
      }
      if (allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      // Allow requests whose Origin matches the deployed Render host
      if (origin.endsWith('.onrender.com') && allowedOrigins.length === 0) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    credentials: true,
  })
);

app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: true, limit: '100kb' }));

// Lightweight in-memory sliding-window rate limiter
function createRateLimiter({ windowMs, max, message }) {
  const hits = new Map();
  return (req, res, next) => {
    if (process.env.NODE_ENV === 'test') return next();
    const now = Date.now();
    const key = `${req.ip}:${req.baseUrl}`;
    const entry = hits.get(key) || [];
    const recent = entry.filter((t) => now - t < windowMs);
    if (recent.length >= max) {
      return res.status(429).json({ success: false, message });
    }
    recent.push(now);
    hits.set(key, recent);
    if (hits.size > 5000) {
      for (const [k, list] of hits.entries()) {
        if (list.every((t) => now - t >= windowMs)) hits.delete(k);
      }
    }
    return next();
  };
}

const authLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 60,
  message: 'Too many authentication requests. Please try again later.',
});
const vitalsLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 120,
  message: 'Rate limit exceeded for vitals API.',
});
const emergencyLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 30,
  message: 'Rate limit exceeded for emergency API.',
});

// API routes
app.use('/api/auth', authLimiter, require('./auth-routes'));
app.use('/api/vitals', vitalsLimiter, require('./vitals-routes'));
app.use('/api/emergency', emergencyLimiter, require('./emergency-routes'));
app.use('/api/patients', require('./patient-routes'));
app.use('/api/messages', require('./message-routes'));

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    app: 'Surakhsa Core - Smart Healthcare Emergency Monitoring System',
    version: '1.1.0',
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  });
});

// JSON 404 for unknown API endpoints
app.use('/api', (req, res) => {
  res.status(404).json({
    success: false,
    message: `API endpoint not found: ${req.method} ${req.originalUrl}`,
  });
});

// Serve React build in production
if (isProd) {
  const buildPath = path.join(__dirname, 'frontend', 'build');
  app.use(express.static(buildPath));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(buildPath, 'index.html'));
  });
}

// Error handling (never leak stack traces in production)
app.use((err, _req, res, _next) => {
  console.error('Server error:', err.message);
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ success: false, message: 'Invalid JSON payload' });
  }
  return res.status(err.status || 500).json({
    success: false,
    message: isProd && !err.status ? 'Internal server error' : err.message || 'Internal server error',
  });
});

if (require.main === module) {
  const server = app.listen(PORT, () => {
    console.log(`\nSurakhsa Core server: http://localhost:${PORT}`);
    console.log(`Health: http://localhost:${PORT}/api/health`);
    if (isProd) console.log('Serving frontend from frontend/build');
  });

  const shutdown = () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 5000).unref();
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

module.exports = app;
