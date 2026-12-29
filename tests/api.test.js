'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'surakhsa-test-jwt-secret';
process.env.ADMIN_ACCESS_CODE = 'test-admin-789';
process.env.SHOW_DEMO_OTP = 'true';

const DATA_DIR = path.join(__dirname, '..', 'data');
const DATA_FILES = [
  'guardians.json',
  'vitals.json',
  'emergencies.json',
  'patients.json',
  'messages.json',
];

const backups = new Map();
let server;
let baseUrl;

async function req(urlPath, { method = 'GET', token, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let json = null;
  try {
    json = await res.json();
  } catch (_) {
    json = null;
  }
  return { status: res.status, headers: res.headers, json };
}

test.before(async () => {
  for (const name of DATA_FILES) {
    const file = path.join(DATA_DIR, name);
    if (fs.existsSync(file)) {
      backups.set(file, fs.readFileSync(file));
      fs.unlinkSync(file);
    }
  }
  const app = require('../server');
  await new Promise((resolve) => {
    server = app.listen(0, () => {
      baseUrl = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });
});

test.after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  for (const name of DATA_FILES) {
    const file = path.join(DATA_DIR, name);
    if (backups.has(file)) {
      fs.writeFileSync(file, backups.get(file));
    } else if (fs.existsSync(file)) {
      fs.unlinkSync(file);
    }
  }
});

test('health endpoint returns ok and security headers', async () => {
  const res = await req('/api/health');
  assert.equal(res.status, 200);
  assert.equal(res.json.status, 'ok');
  assert.equal(res.json.version, '1.1.0');
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('x-frame-options'), 'SAMEORIGIN');
  assert.equal(res.headers.get('x-powered-by'), null);
});

test('unknown API route returns JSON 404', async () => {
  const res = await req('/api/does-not-exist');
  assert.equal(res.status, 404);
  assert.equal(res.json.success, false);
});

test('guardian auth: register, duplicate rejection, login, profile update', async () => {
  const bad = await req('/api/auth/register', {
    method: 'POST',
    body: { fullName: 'A', phoneNumber: '123', email: 'bad' },
  });
  assert.equal(bad.status, 400);

  const reg = await req('/api/auth/register', {
    method: 'POST',
    body: {
      fullName: 'Alice Guardian',
      phoneNumber: '+91 9000011111',
      email: 'alice@example.com',
      password: 'password123',
      address: '123 Health St',
    },
  });
  assert.equal(reg.status, 201);
  assert.equal(reg.json.success, true);

  const dup = await req('/api/auth/register', {
    method: 'POST',
    body: {
      fullName: 'Alice Copy',
      phoneNumber: '+91 9000011111',
      email: 'alice2@example.com',
      password: 'password123',
    },
  });
  assert.equal(dup.status, 409);

  const wrongPw = await req('/api/auth/login', {
    method: 'POST',
    body: { email: 'alice@example.com', password: 'wrong' },
  });
  assert.equal(wrongPw.status, 401);

  const login = await req('/api/auth/login', {
    method: 'POST',
    body: { email: 'alice@example.com', password: 'password123' },
  });
  assert.equal(login.status, 200);
  assert.ok(login.json.token);

  const unauthProfile = await req('/api/auth/profile');
  assert.equal(unauthProfile.status, 401);

  const profile = await req('/api/auth/profile', { token: login.json.token });
  assert.equal(profile.status, 200);
  assert.equal(profile.json.data.fullName, 'Alice Guardian');
  assert.equal(profile.json.data.passwordHash, undefined);

  const updated = await req('/api/auth/profile', {
    method: 'PUT',
    token: login.json.token,
    body: { fullName: 'Alice Updated', address: '456 Care Ave' },
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.json.data.fullName, 'Alice Updated');
  assert.equal(updated.json.data.address, '456 Care Ave');
});

test('phone OTP flow issues demo code, rejects wrong code, verifies valid code', async () => {
  const send = await req('/api/auth/send-otp', {
    method: 'POST',
    body: { phoneNumber: '+91 9111122222' },
  });
  assert.equal(send.status, 200);
  assert.equal(send.json.demoMode, true);
  assert.match(send.json.otp, /^\d{6}$/);

  const wrong = await req('/api/auth/verify-otp', {
    method: 'POST',
    body: { phoneNumber: '+91 9111122222', otp: '000000' === send.json.otp ? '111111' : '000000' },
  });
  assert.equal(wrong.status, 400);

  const ok = await req('/api/auth/verify-otp', {
    method: 'POST',
    body: { phoneNumber: '+91 9111122222', otp: send.json.otp },
  });
  assert.equal(ok.status, 200);
  assert.ok(ok.json.token);
});

test('patients, vitals authorization, emergencies, messages, and admin dispatch', async () => {
  const aliceLogin = await req('/api/auth/login', {
    method: 'POST',
    body: { email: 'alice@example.com', password: 'password123' },
  });
  const aliceToken = aliceLogin.json.token;

  // Create second guardian to test cross-tenant isolation
  const bobSend = await req('/api/auth/send-otp', {
    method: 'POST',
    body: { phoneNumber: '+91 9222233333' },
  });
  const bobVerify = await req('/api/auth/verify-otp', {
    method: 'POST',
    body: { phoneNumber: '+91 9222233333', otp: bobSend.json.otp },
  });
  const bobToken = bobVerify.json.token;

  // Admin auth
  const badAdmin = await req('/api/auth/admin-login', {
    method: 'POST',
    body: { code: 'nope' },
  });
  assert.equal(badAdmin.status, 401);

  const adminLogin = await req('/api/auth/admin-login', {
    method: 'POST',
    body: { code: 'test-admin-789' },
  });
  assert.equal(adminLogin.status, 200);
  const adminToken = adminLogin.json.token;

  // Patient CRUD
  const addPatient = await req('/api/patients', {
    method: 'POST',
    token: aliceToken,
    body: { name: 'Ravi', age: 68, deviceId: 'TEST-DEV-1', conditions: 'Hypertension' },
  });
  assert.equal(addPatient.status, 201);
  const patientId = addPatient.json.data.id;

  const dupDevice = await req('/api/patients', {
    method: 'POST',
    token: aliceToken,
    body: { name: 'Dup', deviceId: 'TEST-DEV-1' },
  });
  assert.equal(dupDevice.status, 409);

  const listPatients = await req('/api/patients', { token: aliceToken });
  assert.equal(listPatients.status, 200);
  assert.equal(listPatients.json.data.length, 1);

  const adminPatients = await req('/api/patients', { token: adminToken });
  assert.equal(adminPatients.status, 403);

  // Vitals validation & authorization
  const badVital = await req('/api/vitals', {
    method: 'POST',
    body: { deviceId: 'TEST-DEV-1', heartRate: 999 },
  });
  assert.equal(badVital.status, 400);

  const postVital = await req('/api/vitals', {
    method: 'POST',
    body: {
      deviceId: 'TEST-DEV-1',
      heartRate: 78,
      spO2: 97,
      temperature: 36.9,
      battery: 88,
      fallDetected: false,
    },
  });
  assert.equal(postVital.status, 200);
  assert.equal(postVital.json.data.heartRate, 78);

  const guardianAllVitals = await req('/api/vitals', { token: aliceToken });
  assert.equal(guardianAllVitals.status, 403);

  const adminAllVitals = await req('/api/vitals', { token: adminToken });
  assert.equal(adminAllVitals.status, 200);
  assert.ok(adminAllVitals.json.data.some((v) => v.deviceId === 'TEST-DEV-1'));

  const bobReadAlice = await req('/api/vitals/TEST-DEV-1', { token: bobToken });
  assert.equal(bobReadAlice.status, 403);

  const aliceReadOwn = await req('/api/vitals/TEST-DEV-1', { token: aliceToken });
  assert.equal(aliceReadOwn.status, 200);
  assert.equal(aliceReadOwn.json.data.spO2, 97);

  // Emergency creation, isolation, resolution
  const createEm = await req('/api/emergency', {
    method: 'POST',
    body: {
      deviceId: 'TEST-DEV-1',
      type: 'fall_detected',
      lat: 28.6139,
      lng: 77.209,
      reason: 'High impact detected',
      confidence: 85,
      accelerationForce: 39.2,
    },
  });
  assert.equal(createEm.status, 201);
  const emId = createEm.json.emergency.id;

  const vitalAfterFall = await req('/api/vitals/TEST-DEV-1', { token: aliceToken });
  assert.equal(vitalAfterFall.json.data.fallDetected, true);
  assert.equal(vitalAfterFall.json.data.lat, 28.6139);

  const bobEmergencies = await req('/api/emergency', { token: bobToken });
  assert.equal(bobEmergencies.json.data.length, 0);

  const bobResolve = await req(`/api/emergency/${emId}/resolve`, {
    method: 'POST',
    token: bobToken,
  });
  assert.equal(bobResolve.status, 403);

  const aliceResolve = await req(`/api/emergency/${emId}/resolve`, {
    method: 'POST',
    token: aliceToken,
  });
  assert.equal(aliceResolve.status, 200);
  assert.equal(aliceResolve.json.emergency.status, 'resolved');

  const vitalAfterResolve = await req('/api/vitals/TEST-DEV-1', { token: aliceToken });
  assert.equal(vitalAfterResolve.json.data.fallDetected, false);

  // Messages
  const sendMsg = await req('/api/messages', {
    method: 'POST',
    token: aliceToken,
    body: { patient: 'Ravi', sender: 'Alice', text: 'Are you okay?' },
  });
  assert.equal(sendMsg.status, 201);

  const listMsgs = await req('/api/messages?patient=Ravi', { token: aliceToken });
  assert.equal(listMsgs.status, 200);
  assert.equal(listMsgs.json.data.length, 1);
  assert.equal(listMsgs.json.data[0].text, 'Are you okay?');

  // Update & delete patient
  const updatePatient = await req(`/api/patients/${patientId}`, {
    method: 'PUT',
    token: aliceToken,
    body: { age: 69 },
  });
  assert.equal(updatePatient.status, 200);
  assert.equal(updatePatient.json.data.age, 69);

  const delPatient = await req(`/api/patients/${patientId}`, {
    method: 'DELETE',
    token: aliceToken,
  });
  assert.equal(delPatient.status, 200);
});
