const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_DIR = path.join(__dirname, 'data');
const GUARDIANS_FILE = path.join(DATA_DIR, 'guardians.json');
const VITALS_FILE = path.join(DATA_DIR, 'vitals.json');
const EMERGENCIES_FILE = path.join(DATA_DIR, 'emergencies.json');
const PATIENTS_FILE = path.join(DATA_DIR, 'patients.json');
const MESSAGES_FILE = path.join(DATA_DIR, 'messages.json');

const MAX_EMERGENCIES = 200;
const MAX_MESSAGES_PER_GUARDIAN = 500;

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function readJson(file, fallback) {
  ensureDataDir();
  try {
    if (fs.existsSync(file)) {
      return JSON.parse(fs.readFileSync(file, 'utf8'));
    }
  } catch (err) {
    console.error(`Failed to read ${path.basename(file)}:`, err.message);
  }
  return fallback;
}

function writeJsonAtomic(file, data) {
  ensureDataDir();
  const tmpFile = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpFile, file);
}

function makeId() {
  return crypto.randomUUID();
}

function normalizePhone(phone) {
  return String(phone || '').replace(/\D/g, '');
}

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

// ── Guardians ────────────────────────────────────────────────────────────────
let guardians = readJson(GUARDIANS_FILE, []);

function saveGuardians() {
  writeJsonAtomic(GUARDIANS_FILE, guardians);
}

function findGuardians(criteria) {
  return guardians.filter((g) =>
    Object.entries(criteria).every(([field, value]) => {
      if (field === 'phoneNumber') {
        return normalizePhone(g.phoneNumber) === normalizePhone(value);
      }
      if (field === 'email') {
        return normalizeEmail(g.email) === normalizeEmail(value);
      }
      return g[field] === value;
    })
  );
}

function getGuardianById(id) {
  return guardians.find((g) => g.id === id) || null;
}

function addGuardian(data) {
  const doc = {
    id: makeId(),
    ...data,
    email: data.email ? normalizeEmail(data.email) : null,
  };
  guardians.push(doc);
  saveGuardians();
  return { id: doc.id, data: doc };
}

function updateGuardian(id, patch) {
  const idx = guardians.findIndex((g) => g.id === id);
  if (idx === -1) return false;
  const next = { ...guardians[idx], ...patch };
  if (patch.email !== undefined) {
    next.email = patch.email ? normalizeEmail(patch.email) : null;
  }
  guardians[idx] = next;
  saveGuardians();
  return true;
}

// ── Vitals ───────────────────────────────────────────────────────────────────
let latestVitals = readJson(VITALS_FILE, {});

function saveVitals() {
  writeJsonAtomic(VITALS_FILE, latestVitals);
}

function getVital(deviceId) {
  return latestVitals[deviceId] || null;
}

function setVital(deviceId, data) {
  latestVitals[deviceId] = data;
  saveVitals();
  return data;
}

function patchVital(deviceId, patch) {
  const prev = latestVitals[deviceId] || { deviceId };
  const next = { ...prev, ...patch, deviceId, updatedAt: new Date().toISOString() };
  latestVitals[deviceId] = next;
  saveVitals();
  return next;
}

function getAllVitals() {
  return Object.values(latestVitals);
}

// ── Emergencies ──────────────────────────────────────────────────────────────
let emergencies = readJson(EMERGENCIES_FILE, []);

function saveEmergencies() {
  writeJsonAtomic(EMERGENCIES_FILE, emergencies);
}

function addEmergency(data) {
  const doc = {
    id: makeId(),
    status: 'active',
    createdAt: new Date().toISOString(),
    resolvedAt: null,
    resolvedBy: null,
    ...data,
  };
  emergencies.unshift(doc);
  if (emergencies.length > MAX_EMERGENCIES) {
    emergencies = emergencies.slice(0, MAX_EMERGENCIES);
  }
  saveEmergencies();
  return doc;
}

function getEmergencies({ deviceIds = null, includeResolved = true } = {}) {
  return emergencies.filter((e) => {
    if (!includeResolved && e.status === 'resolved') return false;
    if (deviceIds && !deviceIds.has(e.deviceId)) return false;
    return true;
  });
}

function getEmergencyById(id) {
  return emergencies.find((e) => e.id === id) || null;
}

function resolveEmergency(id, resolvedBy = 'system') {
  const idx = emergencies.findIndex((e) => e.id === id);
  if (idx === -1) return null;
  emergencies[idx] = {
    ...emergencies[idx],
    status: 'resolved',
    resolvedAt: new Date().toISOString(),
    resolvedBy,
  };
  saveEmergencies();
  return emergencies[idx];
}

// ── Patients ─────────────────────────────────────────────────────────────────
let patients = readJson(PATIENTS_FILE, []);

function savePatients() {
  writeJsonAtomic(PATIENTS_FILE, patients);
}

function getPatientsByGuardian(guardianId) {
  return patients.filter((p) => p.guardianId === guardianId);
}

function getPatientById(id) {
  return patients.find((p) => p.id === id) || null;
}

function addPatient(data) {
  const doc = {
    id: makeId(),
    createdAt: new Date().toISOString(),
    ...data,
  };
  patients.push(doc);
  savePatients();
  return doc;
}

function updatePatient(id, guardianId, patch) {
  const idx = patients.findIndex((p) => p.id === id && p.guardianId === guardianId);
  if (idx === -1) return null;
  patients[idx] = { ...patients[idx], ...patch, updatedAt: new Date().toISOString() };
  savePatients();
  return patients[idx];
}

function deletePatient(id, guardianId) {
  const idx = patients.findIndex((p) => p.id === id && p.guardianId === guardianId);
  if (idx === -1) return false;
  patients.splice(idx, 1);
  savePatients();
  return true;
}

function guardianOwnsDevice(guardianId, deviceId) {
  return patients.some((p) => p.guardianId === guardianId && p.deviceId === deviceId);
}

// ── Messages ─────────────────────────────────────────────────────────────────
let messages = readJson(MESSAGES_FILE, []);

function saveMessages() {
  writeJsonAtomic(MESSAGES_FILE, messages);
}

function getMessagesByGuardian(guardianId, patientName = null) {
  return messages.filter((m) => {
    if (m.guardianId !== guardianId) return false;
    if (patientName && m.patient !== patientName) return false;
    return true;
  });
}

function addMessage(data) {
  const doc = {
    id: makeId(),
    createdAt: new Date().toISOString(),
    ...data,
  };
  messages.push(doc);
  const guardianMsgs = messages.filter((m) => m.guardianId === doc.guardianId);
  if (guardianMsgs.length > MAX_MESSAGES_PER_GUARDIAN) {
    const dropIds = new Set(
      guardianMsgs.slice(0, guardianMsgs.length - MAX_MESSAGES_PER_GUARDIAN).map((m) => m.id)
    );
    messages = messages.filter((m) => !dropIds.has(m.id));
  }
  saveMessages();
  return doc;
}

module.exports = {
  normalizePhone,
  normalizeEmail,
  findGuardians,
  getGuardianById,
  addGuardian,
  updateGuardian,
  getVital,
  setVital,
  patchVital,
  getAllVitals,
  addEmergency,
  getEmergencies,
  getEmergencyById,
  resolveEmergency,
  getPatientsByGuardian,
  getPatientById,
  addPatient,
  updatePatient,
  deletePatient,
  guardianOwnsDevice,
  getMessagesByGuardian,
  addMessage,
};
