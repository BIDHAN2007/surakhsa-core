const express = require('express');
const {
  addEmergency,
  getEmergencies,
  getEmergencyById,
  resolveEmergency,
  getPatientsByGuardian,
  guardianOwnsDevice,
  patchVital,
} = require('./store');
const { requireAuth } = require('./auth-routes');

const router = express.Router();

const DEVICE_ID_RE = /^[A-Za-z0-9._-]{2,64}$/;

function parseCoord(value, min, max) {
  if (value === null || value === undefined || value === '') return null;
  const num = Number(value);
  if (!Number.isFinite(num) || num < min || num > max) return null;
  return num;
}

// Create emergency alert (from patient fall detection, band mode, or manual SOS)
router.post('/', (req, res) => {
  const deviceId = String(req.body?.deviceId || '').trim();
  if (!DEVICE_ID_RE.test(deviceId)) {
    return res.status(400).json({
      success: false,
      message: 'Valid deviceId is required to log an emergency',
    });
  }

  const lat = parseCoord(req.body?.latitude ?? req.body?.lat, -90, 90);
  const lng = parseCoord(req.body?.longitude ?? req.body?.lng, -180, 180);
  const type = String(req.body?.type || 'fall_detected').trim().slice(0, 64);
  const reason = String(req.body?.reason || '').trim().slice(0, 240);
  const confidenceRaw = Number(req.body?.confidence);
  const confidence = Number.isFinite(confidenceRaw)
    ? Math.max(0, Math.min(100, Math.round(confidenceRaw)))
    : null;
  const accelerationForceRaw = Number(req.body?.accelerationForce);
  const accelerationForce = Number.isFinite(accelerationForceRaw)
    ? Number(accelerationForceRaw.toFixed(2))
    : null;
  const rotationForceRaw = Number(req.body?.rotationForce);
  const rotationForce = Number.isFinite(rotationForceRaw)
    ? Number(rotationForceRaw.toFixed(2))
    : null;

  const emergency = addEmergency({
    deviceId,
    type,
    lat,
    lng,
    reason: reason || 'Emergency alert triggered',
    confidence,
    accelerationForce,
    rotationForce,
    reportedAt: req.body?.timestamp || new Date().toISOString(),
  });

  // Immediately flag the device vital state so polling dashboards react
  patchVital(deviceId, {
    fallDetected: true,
    ...(lat !== null && lng !== null ? { lat, lng } : {}),
  });

  return res.status(201).json({
    success: true,
    message: 'Emergency alert recorded',
    emergency,
  });
});

// List emergencies (Admin sees all; Guardian sees their registered devices)
router.get('/', requireAuth, (req, res) => {
  const includeResolved = req.query.activeOnly !== 'true';
  if (req.user?.role === 'admin') {
    return res.json({ success: true, data: getEmergencies({ includeResolved }) });
  }
  const owned = new Set(getPatientsByGuardian(req.user.guardianId).map((p) => p.deviceId));
  return res.json({
    success: true,
    data: getEmergencies({ deviceIds: owned, includeResolved }),
  });
});

// Resolve an emergency and clear fallDetected flag on the device if no other active alerts remain
router.post('/:id/resolve', requireAuth, (req, res) => {
  const existing = getEmergencyById(req.params.id);
  if (!existing) {
    return res.status(404).json({ success: false, message: 'Emergency not found' });
  }

  const isAdmin = req.user?.role === 'admin';
  if (!isAdmin && !guardianOwnsDevice(req.user.guardianId, existing.deviceId)) {
    return res.status(403).json({ success: false, message: 'Not authorized to resolve this emergency' });
  }

  const resolvedBy = isAdmin ? 'admin' : req.user.guardianId;
  const resolved = resolveEmergency(existing.id, resolvedBy);

  const remainingForDevice = getEmergencies({
    deviceIds: new Set([existing.deviceId]),
    includeResolved: false,
  });
  if (remainingForDevice.length === 0) {
    patchVital(existing.deviceId, { fallDetected: false });
  }

  return res.json({ success: true, message: 'Emergency resolved', emergency: resolved });
});

module.exports = router;
