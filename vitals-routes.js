const express = require('express');
const { getVital, setVital, getAllVitals, guardianOwnsDevice } = require('./store');
const { requireAuth, requireAdmin } = require('./auth-routes');

const router = express.Router();

const DEVICE_ID_RE = /^[A-Za-z0-9._-]{2,64}$/;

function toBoundedNumber(value, min, max) {
  if (value === null || value === undefined || value === '') return null;
  const num = Number(value);
  if (!Number.isFinite(num) || num < min || num > max) return undefined;
  return num;
}

// Public device ingestion (patient phone / wearable band) with strict validation
router.post('/', (req, res) => {
  const deviceId = String(req.body?.deviceId || '').trim();
  if (!DEVICE_ID_RE.test(deviceId)) {
    return res.status(400).json({
      success: false,
      message: 'Valid deviceId required (2-64 letters, numbers, -, _, .)',
    });
  }

  const heartRate = toBoundedNumber(req.body?.heartRate, 20, 260);
  const spO2 = toBoundedNumber(req.body?.spO2, 50, 100);
  const temperature = toBoundedNumber(req.body?.temperature, 30, 45);
  const battery = toBoundedNumber(req.body?.battery, 0, 100);
  const lat = toBoundedNumber(req.body?.lat, -90, 90);
  const lng = toBoundedNumber(req.body?.lng, -180, 180);

  if (
    heartRate === undefined ||
    spO2 === undefined ||
    temperature === undefined ||
    battery === undefined ||
    lat === undefined ||
    lng === undefined
  ) {
    return res.status(400).json({
      success: false,
      message: 'One or more vital readings or coordinates are out of valid range',
    });
  }

  const prev = getVital(deviceId);
  const fallDetected = Boolean(req.body?.fallDetected);
  const data = {
    deviceId,
    heartRate: heartRate ?? (prev ? prev.heartRate : null),
    spO2: spO2 ?? (prev ? prev.spO2 : null),
    temperature: temperature ?? (prev ? prev.temperature : null),
    battery: battery ?? (prev ? prev.battery : null),
    // Preserve emergency coordinates while a fall is active; clear when explicitly resolved
    lat: fallDetected ? (lat ?? (prev ? prev.lat : null)) : (lat ?? null),
    lng: fallDetected ? (lng ?? (prev ? prev.lng : null)) : (lng ?? null),
    fallDetected,
    updatedAt: new Date().toISOString(),
  };

  setVital(deviceId, data);
  return res.json({ success: true, message: 'Vitals stored', data });
});

// Admin only: list all online devices globally
router.get('/', requireAdmin, (_req, res) => {
  return res.json({ success: true, data: getAllVitals() });
});

// Guardian (own registered device) or Admin: get vitals for a single device
router.get('/:deviceId', requireAuth, (req, res) => {
  const deviceId = String(req.params.deviceId || '').trim();
  if (!DEVICE_ID_RE.test(deviceId)) {
    return res.status(400).json({ success: false, message: 'Invalid deviceId' });
  }

  if (req.user?.role !== 'admin' && !guardianOwnsDevice(req.user.guardianId, deviceId)) {
    return res.status(403).json({
      success: false,
      message: 'Not authorized to view this device. Add it to your patients first.',
    });
  }

  const data = getVital(deviceId);
  if (!data) {
    return res.status(404).json({ success: false, message: 'No data for this device yet' });
  }
  return res.json({ success: true, data });
});

module.exports = router;
