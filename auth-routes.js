const express = require('express');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { generateOTP, verifyOTP, sendOTP } = require('./otp-service');
const {
  normalizePhone,
  normalizeEmail,
  findGuardians,
  getGuardianById,
  addGuardian,
  updateGuardian,
} = require('./store');

const router = express.Router();

const isProd = process.env.NODE_ENV === 'production';
const JWT_SECRET =
  process.env.JWT_SECRET ||
  (isProd ? null : 'surakhsa-dev-jwt-secret-change-in-production');

if (!JWT_SECRET) {
  console.error('FATAL: Set JWT_SECRET in production');
  process.exit(1);
}

const OTP_TTL_MS = 10 * 60 * 1000;
const OTP_RESEND_COOLDOWN_MS = 30 * 1000;
const OTP_MAX_ATTEMPTS = 5;
const otpStore = new Map();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function cleanupExpiredOtps() {
  const now = Date.now();
  for (const [key, entry] of otpStore.entries()) {
    if (now > entry.expiresAt) otpStore.delete(key);
  }
}

function safeEqualString(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function signToken(payload, expiresIn = '7d') {
  return jwt.sign(payload, JWT_SECRET, { expiresIn });
}

function extractBearerToken(req) {
  const auth = req.headers.authorization || '';
  if (auth.startsWith('Bearer ')) {
    return auth.slice(7).trim();
  }
  return null;
}

function requireAuth(req, res, next) {
  const token = extractBearerToken(req);
  if (!token) {
    return res.status(401).json({ success: false, message: 'Authentication required' });
  }
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded;
    return next();
  } catch (_) {
    return res.status(401).json({ success: false, message: 'Invalid or expired session' });
  }
}

function requireAdmin(req, res, next) {
  return requireAuth(req, res, () => {
    if (req.user?.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Admin access required' });
    }
    return next();
  });
}

function sanitizeGuardian(guardian) {
  const { password, passwordHash, ...safe } = guardian;
  return safe;
}

function guardianResponse(guardian) {
  return {
    guardianId: guardian.id,
    phoneNumber: guardian.phoneNumber,
    email: guardian.email,
    fullName: guardian.fullName || 'Guardian',
    dateOfBirth: guardian.dateOfBirth || null,
    address: guardian.address || null,
  };
}

// ── Send OTP ─────────────────────────────────────────────────────────────────
router.post('/send-otp', async (req, res) => {
  try {
    cleanupExpiredOtps();
    const rawPhone = String(req.body?.phoneNumber || '').trim();
    const phoneKey = normalizePhone(rawPhone);

    if (phoneKey.length < 10 || phoneKey.length > 15) {
      return res.status(400).json({ success: false, message: 'Please enter a valid phone number (10-15 digits)' });
    }

    const existing = otpStore.get(phoneKey);
    const now = Date.now();
    if (existing && now - existing.lastSentAt < OTP_RESEND_COOLDOWN_MS && !isTestBypass()) {
      const waitSec = Math.ceil((OTP_RESEND_COOLDOWN_MS - (now - existing.lastSentAt)) / 1000);
      return res.status(429).json({
        success: false,
        message: `Please wait ${waitSec}s before requesting another code`,
      });
    }

    const otp = generateOTP();
    otpStore.set(phoneKey, {
      otp,
      rawPhone,
      expiresAt: now + OTP_TTL_MS,
      lastSentAt: now,
      attempts: 0,
    });

    const demoOtpEnabled = process.env.SHOW_DEMO_OTP !== 'false';
    let smsSent = false;
    if (!demoOtpEnabled) {
      smsSent = await sendOTP(rawPhone, otp);
    }

    if (!isProd) {
      console.log(`[DEV] OTP issued for ***${phoneKey.slice(-4)}`);
    }

    const body = {
      success: true,
      demoMode: demoOtpEnabled,
      smsSent,
      expiresInMinutes: 10,
      message: demoOtpEnabled
        ? 'Demo verification code ready (SMS not sent — use code on screen)'
        : smsSent
          ? 'Verification code sent via SMS'
          : 'Verification code generated (SMS delivery unavailable)',
    };
    if (demoOtpEnabled) {
      body.otp = otp;
    }
    return res.json(body);
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to generate verification code' });
  }
});

function isTestBypass() {
  return process.env.NODE_ENV === 'test';
}

// ── Verify OTP ───────────────────────────────────────────────────────────────
router.post('/verify-otp', async (req, res) => {
  try {
    cleanupExpiredOtps();
    const rawPhone = String(req.body?.phoneNumber || '').trim();
    const phoneKey = normalizePhone(rawPhone);
    const otp = String(req.body?.otp || '').trim();

    if (!phoneKey || !otp) {
      return res.status(400).json({ success: false, message: 'Phone number and verification code are required' });
    }

    const entry = otpStore.get(phoneKey);
    if (!entry) {
      return res.status(400).json({ success: false, message: 'Verification code expired or not requested' });
    }

    if (Date.now() > entry.expiresAt) {
      otpStore.delete(phoneKey);
      return res.status(400).json({ success: false, message: 'Verification code expired' });
    }

    if (entry.attempts >= OTP_MAX_ATTEMPTS) {
      otpStore.delete(phoneKey);
      return res.status(429).json({
        success: false,
        message: 'Too many invalid attempts. Please request a new code.',
      });
    }

    if (!verifyOTP(entry.otp, otp)) {
      entry.attempts += 1;
      return res.status(400).json({ success: false, message: 'Invalid verification code' });
    }

    otpStore.delete(phoneKey);

    let guardian = findGuardians({ phoneNumber: phoneKey })[0];
    if (!guardian) {
      const created = addGuardian({
        phoneNumber: entry.rawPhone || rawPhone,
        createdAt: new Date().toISOString(),
        verified: true,
        fullName: 'Guardian',
        dateOfBirth: null,
        address: null,
      });
      guardian = getGuardianById(created.id);
    } else {
      updateGuardian(guardian.id, { verified: true });
      guardian = getGuardianById(guardian.id);
    }

    const info = guardianResponse(guardian);
    return res.json({
      success: true,
      message: 'Login successful',
      token: signToken({ guardianId: info.guardianId, role: 'guardian', phoneNumber: info.phoneNumber }),
      ...info,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Verification failed' });
  }
});

// ── Email + Password Login ───────────────────────────────────────────────────
router.post('/login', async (req, res) => {
  try {
    const email = normalizeEmail(req.body?.email);
    const password = String(req.body?.password || '');

    if (!email || !password) {
      return res.status(400).json({ success: false, message: 'Email and password are required' });
    }

    const guardian = findGuardians({ email })[0];
    if (!guardian || !guardian.passwordHash) {
      return res.status(401).json({ success: false, message: 'Invalid email or password' });
    }

    const valid = await bcrypt.compare(password, guardian.passwordHash);
    if (!valid) {
      return res.status(401).json({ success: false, message: 'Invalid email or password' });
    }

    const info = guardianResponse(guardian);
    return res.json({
      success: true,
      message: 'Login successful',
      token: signToken({ guardianId: info.guardianId, role: 'guardian', email: info.email }),
      ...info,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Login failed' });
  }
});

// ── Register Guardian ────────────────────────────────────────────────────────
router.post('/register', async (req, res) => {
  try {
    const fullName = String(req.body?.fullName || '').trim();
    const phoneNumber = String(req.body?.phoneNumber || '').trim();
    const email = req.body?.email ? normalizeEmail(req.body.email) : '';
    const password = req.body?.password ? String(req.body.password) : '';
    const dateOfBirth = req.body?.dateOfBirth ? String(req.body.dateOfBirth).trim() : null;
    const address = req.body?.address ? String(req.body.address).trim() : null;

    if (!fullName || fullName.length < 2) {
      return res.status(400).json({ success: false, message: 'Please enter your full name' });
    }

    const phoneDigits = normalizePhone(phoneNumber);
    if (phoneDigits.length < 10 || phoneDigits.length > 15) {
      return res.status(400).json({ success: false, message: 'Please enter a valid phone number (10-15 digits)' });
    }

    if (email && !EMAIL_RE.test(email)) {
      return res.status(400).json({ success: false, message: 'Please enter a valid email address' });
    }

    if (password && password.length < 6) {
      return res.status(400).json({ success: false, message: 'Password must be at least 6 characters' });
    }

    if (findGuardians({ phoneNumber: phoneDigits }).length > 0) {
      return res.status(409).json({ success: false, message: 'A guardian with this phone number is already registered' });
    }

    if (email && findGuardians({ email }).length > 0) {
      return res.status(409).json({ success: false, message: 'This email address is already registered' });
    }

    const created = addGuardian({
      fullName: fullName.slice(0, 100),
      phoneNumber,
      email: email || null,
      passwordHash: password ? await bcrypt.hash(password, 10) : null,
      dateOfBirth,
      address: address ? address.slice(0, 300) : null,
      createdAt: new Date().toISOString(),
      verified: false,
    });

    return res.status(201).json({
      success: true,
      message: 'Registration successful. Sign in with email or phone OTP.',
      guardianId: created.id,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Registration failed' });
  }
});

// ── Admin Dispatch Auth ──────────────────────────────────────────────────────
router.post('/admin-login', (req, res) => {
  const code = String(req.body?.code || '').trim();
  const configuredCode =
    process.env.ADMIN_ACCESS_CODE ||
    (process.env.SHOW_DEMO_OTP !== 'false' ? '911' : '');

  if (!configuredCode) {
    return res.status(503).json({
      success: false,
      message: 'Admin login is disabled (set ADMIN_ACCESS_CODE on the server)',
    });
  }

  if (!code || !safeEqualString(code, configuredCode)) {
    return res.status(401).json({ success: false, message: 'Invalid admin access code' });
  }

  return res.json({
    success: true,
    message: 'Admin session authorized',
    token: signToken({ role: 'admin', guardianId: null }, '12h'),
  });
});

// ── Protected Guardian Profile ───────────────────────────────────────────────
router.get('/profile', requireAuth, (req, res) => {
  if (req.user?.role === 'admin') {
    return res.json({ success: true, data: { role: 'admin', fullName: 'Dispatch Admin' } });
  }
  const guardian = getGuardianById(req.user.guardianId);
  if (!guardian) {
    return res.status(404).json({ success: false, message: 'Guardian not found' });
  }
  return res.json({ success: true, data: sanitizeGuardian(guardian) });
});

router.put('/profile', requireAuth, (req, res) => {
  if (req.user?.role === 'admin') {
    return res.status(403).json({ success: false, message: 'Admin profile cannot be edited here' });
  }
  const guardian = getGuardianById(req.user.guardianId);
  if (!guardian) {
    return res.status(404).json({ success: false, message: 'Guardian not found' });
  }

  const patch = {};
  if (req.body?.fullName !== undefined) {
    const fullName = String(req.body.fullName).trim();
    if (fullName.length < 2) {
      return res.status(400).json({ success: false, message: 'Full name must be at least 2 characters' });
    }
    patch.fullName = fullName.slice(0, 100);
  }
  if (req.body?.address !== undefined) {
    patch.address = String(req.body.address || '').trim().slice(0, 300) || null;
  }
  if (req.body?.dateOfBirth !== undefined) {
    patch.dateOfBirth = String(req.body.dateOfBirth || '').trim() || null;
  }

  updateGuardian(guardian.id, patch);
  const updated = getGuardianById(guardian.id);
  return res.json({ success: true, message: 'Profile updated', data: sanitizeGuardian(updated) });
});

router.post('/logout', (_req, res) => {
  return res.json({ success: true, message: 'Logged out' });
});

module.exports = router;
module.exports.requireAuth = requireAuth;
module.exports.requireAdmin = requireAdmin;
