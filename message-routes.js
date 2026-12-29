const express = require('express');
const { getMessagesByGuardian, addMessage } = require('./store');
const { requireAuth } = require('./auth-routes');

const router = express.Router();

router.use(requireAuth);

router.get('/', (req, res) => {
  if (req.user?.role === 'admin') {
    return res.json({ success: true, data: [] });
  }
  const patient = req.query.patient ? String(req.query.patient).trim() : null;
  return res.json({
    success: true,
    data: getMessagesByGuardian(req.user.guardianId, patient),
  });
});

router.post('/', (req, res) => {
  if (req.user?.role === 'admin') {
    return res.status(403).json({ success: false, message: 'Forbidden' });
  }
  const patient = String(req.body?.patient || '').trim().slice(0, 100);
  const text = String(req.body?.text || '').trim().slice(0, 1000);
  const sender = String(req.body?.sender || 'Guardian').trim().slice(0, 100);
  const outgoing = req.body?.outgoing !== false;

  if (!patient || !text) {
    return res.status(400).json({ success: false, message: 'Patient and message text are required' });
  }

  const message = addMessage({
    guardianId: req.user.guardianId,
    patient,
    sender,
    text,
    outgoing,
    time: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
  });

  return res.status(201).json({ success: true, data: message });
});

module.exports = router;
