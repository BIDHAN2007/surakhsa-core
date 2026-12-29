const express = require('express');
const {
  getPatientsByGuardian,
  addPatient,
  updatePatient,
  deletePatient,
} = require('./store');
const { requireAuth } = require('./auth-routes');

const router = express.Router();
const DEVICE_ID_RE = /^[A-Za-z0-9._-]{2,64}$/;

router.use(requireAuth);

router.get('/', (req, res) => {
  if (req.user?.role === 'admin') {
    return res.status(403).json({ success: false, message: 'Use guardian account to view personal patients' });
  }
  return res.json({ success: true, data: getPatientsByGuardian(req.user.guardianId) });
});

router.post('/', (req, res) => {
  if (req.user?.role === 'admin') {
    return res.status(403).json({ success: false, message: 'Admin cannot add personal patients' });
  }
  const name = String(req.body?.name || '').trim();
  const deviceId = String(req.body?.deviceId || '').trim();
  const conditions = String(req.body?.conditions || '').trim().slice(0, 300);
  const ageRaw = req.body?.age;
  let age = null;

  if (!name || name.length < 2) {
    return res.status(400).json({ success: false, message: 'Patient name is required' });
  }
  if (!DEVICE_ID_RE.test(deviceId)) {
    return res.status(400).json({
      success: false,
      message: 'Valid Device ID required (2-64 letters, numbers, -, _, .)',
    });
  }
  if (ageRaw !== null && ageRaw !== undefined && ageRaw !== '') {
    const parsedAge = Number(ageRaw);
    if (!Number.isFinite(parsedAge) || parsedAge < 0 || parsedAge > 130) {
      return res.status(400).json({ success: false, message: 'Age must be between 0 and 130' });
    }
    age = Math.round(parsedAge);
  }

  const existing = getPatientsByGuardian(req.user.guardianId);
  if (existing.some((p) => p.deviceId === deviceId)) {
    return res.status(409).json({ success: false, message: 'A patient with this Device ID is already added' });
  }

  const patient = addPatient({
    guardianId: req.user.guardianId,
    name: name.slice(0, 100),
    age,
    deviceId,
    conditions,
  });

  return res.status(201).json({ success: true, message: 'Patient added', data: patient });
});

router.put('/:id', (req, res) => {
  if (req.user?.role === 'admin') {
    return res.status(403).json({ success: false, message: 'Forbidden' });
  }
  const patch = {};
  if (req.body?.name !== undefined) {
    const name = String(req.body.name).trim();
    if (name.length < 2) {
      return res.status(400).json({ success: false, message: 'Patient name must be at least 2 characters' });
    }
    patch.name = name.slice(0, 100);
  }
  if (req.body?.conditions !== undefined) {
    patch.conditions = String(req.body.conditions || '').trim().slice(0, 300);
  }
  if (req.body?.age !== undefined) {
    if (req.body.age === '' || req.body.age === null) {
      patch.age = null;
    } else {
      const parsedAge = Number(req.body.age);
      if (!Number.isFinite(parsedAge) || parsedAge < 0 || parsedAge > 130) {
        return res.status(400).json({ success: false, message: 'Age must be between 0 and 130' });
      }
      patch.age = Math.round(parsedAge);
    }
  }

  const updated = updatePatient(req.params.id, req.user.guardianId, patch);
  if (!updated) {
    return res.status(404).json({ success: false, message: 'Patient not found' });
  }
  return res.json({ success: true, message: 'Patient updated', data: updated });
});

router.delete('/:id', (req, res) => {
  if (req.user?.role === 'admin') {
    return res.status(403).json({ success: false, message: 'Forbidden' });
  }
  const deleted = deletePatient(req.params.id, req.user.guardianId);
  if (!deleted) {
    return res.status(404).json({ success: false, message: 'Patient not found' });
  }
  return res.json({ success: true, message: 'Patient removed' });
});

module.exports = router;
