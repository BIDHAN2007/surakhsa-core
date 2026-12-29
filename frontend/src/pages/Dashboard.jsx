import React, { useEffect, useState, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  FiLogOut,
  FiHome,
  FiUsers,
  FiAlertTriangle,
  FiMap,
  FiSettings,
  FiHeart,
  FiWind,
  FiThermometer,
  FiBattery,
  FiMessageSquare,
  FiSend,
  FiPlus,
  FiActivity,
  FiTrash2,
  FiCheckCircle,
} from 'react-icons/fi';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { apiRequest, APP_NAME, clearGuardianSession } from '../config';
import '../styles/dashboard.css';

// Simulated vitals preview (numeric state; avoids string concatenation bugs)
function useSimulatedVitals() {
  const [vitals, setVitals] = useState({ heartRate: 72, spO2: 98, temp: 37.2, battery: 85 });
  useEffect(() => {
    const id = setInterval(() => {
      setVitals((v) => ({
        heartRate: Math.round(Math.max(55, Math.min(120, v.heartRate + (Math.random() * 4 - 2)))),
        spO2: Number(Math.max(90, Math.min(100, v.spO2 + (Math.random() * 0.6 - 0.3))).toFixed(1)),
        temp: Number(Math.max(36, Math.min(38.5, v.temp + (Math.random() * 0.1 - 0.05))).toFixed(1)),
        battery: Math.round(Math.max(10, Math.min(100, v.battery - 0.01))),
      }));
    }, 1500);
    return () => clearInterval(id);
  }, []);
  return vitals;
}

function PulseRing({ color = '#00d9ff' }) {
  return (
    <span style={{ position: 'relative', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
      <span
        style={{
          position: 'absolute',
          width: 14,
          height: 14,
          borderRadius: '50%',
          background: color,
          opacity: 0.4,
          animation: 'ping 1.2s cubic-bezier(0,0,0.2,1) infinite',
        }}
      />
      <span style={{ width: 8, height: 8, borderRadius: '50%', background: color, display: 'block' }} />
    </span>
  );
}

function HeartBeat({ bpm }) {
  const durationSec = Math.max(0.7, Math.min(3, 60 / Math.max(40, Number(bpm) || 72)));
  const points = [];
  for (let i = 0; i < 200; i += 1) {
    const spike = i > 80 && i < 90;
    const y = spike ? 10 + (i === 85 ? -40 : Math.abs(i - 85) * 6) : 30 + Math.sin(i * 0.3) * 3;
    points.push(`${i},${Math.max(0, Math.min(60, y))}`);
  }
  return (
    <svg viewBox="0 0 200 60" style={{ width: '100%', height: 60, opacity: 0.85 }}>
      <polyline
        points={points.join(' ')}
        fill="none"
        stroke="#ff4d6d"
        strokeWidth="2"
        style={{ animation: `dash ${durationSec.toFixed(2)}s linear infinite` }}
      />
    </svg>
  );
}

const hasCoords = (obj) => typeof obj?.lat === 'number' && typeof obj?.lng === 'number';

export default function Dashboard() {
  const navigate = useNavigate();
  const simVitals = useSimulatedVitals();

  const [guardian, setGuardian] = useState({
    fullName: localStorage.getItem('guardianName') || 'Guardian',
    email: '',
    phoneNumber: '',
    dateOfBirth: '',
    address: '',
  });
  const [savingProfile, setSavingProfile] = useState(false);

  const [activeSection, setActiveSection] = useState('overview');
  const [patients, setPatients] = useState([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState(null);
  const [realData, setRealData] = useState(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [submittingPatient, setSubmittingPatient] = useState(false);
  const [newPatient, setNewPatient] = useState({ name: '', age: '', deviceId: '', conditions: '' });

  const [messages, setMessages] = useState([]);
  const [newMsg, setNewMsg] = useState('');
  const [selectedPatientMsg, setSelectedPatientMsg] = useState('');
  const [alerts, setAlerts] = useState([]);

  const seenAlertIdsRef = useRef(new Set());
  const msgEndRef = useRef(null);

  const handleUnauthorized = useCallback(() => {
    clearGuardianSession();
    toast.error('Session expired. Please sign in again.');
    navigate('/', { replace: true });
  }, [navigate]);

  const loadPatients = useCallback(async () => {
    const res = await apiRequest('/patients');
    if (res.status === 401) {
      handleUnauthorized();
      return;
    }
    if (res.ok && res.data?.success) {
      const list = res.data.data || [];
      setPatients(list);
      setSelectedPatientMsg((prev) => prev || (list[0]?.name || ''));
    }
  }, [handleUnauthorized]);

  const loadMessages = useCallback(async () => {
    const res = await apiRequest('/messages');
    if (res.status === 401) {
      handleUnauthorized();
      return;
    }
    if (res.ok && res.data?.success) {
      setMessages(res.data.data || []);
    }
  }, [handleUnauthorized]);

  const loadEmergencies = useCallback(async () => {
    const res = await apiRequest('/emergency');
    if (res.status === 401) {
      handleUnauthorized();
      return;
    }
    if (res.ok && res.data?.success) {
      const list = res.data.data || [];
      setAlerts(list);

      let foundNewActive = false;
      list.forEach((em) => {
        if (em.status === 'active' && !seenAlertIdsRef.current.has(em.id)) {
          seenAlertIdsRef.current.add(em.id);
          if (seenAlertIdsRef.current.size > 0) {
            foundNewActive = true;
            toast.error(
              `\u{1F6A8} EMERGENCY: ${em.deviceId} - ${em.reason || em.type}`,
              {
                duration: 7000,
                style: { background: '#ff4d6d', color: '#fff', fontWeight: 'bold' },
              }
            );
          }
        }
      });
      if (foundNewActive) {
        setActiveSection('alerts');
      }
    }
  }, [handleUnauthorized]);

  // Initial authenticated load
  useEffect(() => {
    const token = localStorage.getItem('token');
    if (!token) {
      navigate('/', { replace: true });
      return;
    }

    (async () => {
      try {
        const profileRes = await apiRequest('/auth/profile');
        if (profileRes.status === 401) {
          handleUnauthorized();
          return;
        }
        if (profileRes.ok && profileRes.data?.success && profileRes.data.data) {
          const d = profileRes.data.data;
          setGuardian({
            fullName: d.fullName || 'Guardian',
            email: d.email || '',
            phoneNumber: d.phoneNumber || '',
            dateOfBirth: d.dateOfBirth || '',
            address: d.address || '',
          });
          if (d.fullName) localStorage.setItem('guardianName', d.fullName);
        }
        await Promise.all([loadPatients(), loadMessages(), loadEmergencies()]);
      } catch (_) {
        toast.error('Unable to reach server.');
      }
    })();
  }, [navigate, handleUnauthorized, loadPatients, loadMessages, loadEmergencies]);

  // Poll emergencies every 5s
  useEffect(() => {
    const id = setInterval(() => {
      loadEmergencies().catch(() => {});
    }, 5000);
    return () => clearInterval(id);
  }, [loadEmergencies]);

  // Poll vitals for selected patient device
  useEffect(() => {
    if (!selectedDeviceId) {
      setRealData(null);
      return undefined;
    }

    let cancelled = false;
    const poll = async () => {
      try {
        const res = await apiRequest(`/vitals/${encodeURIComponent(selectedDeviceId)}`);
        if (cancelled) return;
        if (res.status === 401) {
          handleUnauthorized();
          return;
        }
        if (res.ok && res.data?.success) {
          setRealData(res.data.data);
        } else if (res.status === 404) {
          setRealData(null);
        }
      } catch (_) {
        // Keep last reading
      }
    };

    poll();
    const id = setInterval(poll, 5000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [selectedDeviceId, handleUnauthorized]);

  useEffect(() => {
    msgEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const activeAlerts = alerts.filter((a) => a.status !== 'resolved');
  const activeAlertWithCoords = activeAlerts.find(hasCoords);
  const gps = hasCoords(realData)
    ? { lat: realData.lat, lng: realData.lng, deviceId: realData.deviceId }
    : activeAlertWithCoords
      ? {
          lat: activeAlertWithCoords.lat,
          lng: activeAlertWithCoords.lng,
          deviceId: activeAlertWithCoords.deviceId,
        }
      : null;

  const isLiveData = Boolean(realData);
  const vitals = realData
    ? {
        heartRate: realData.heartRate ?? simVitals.heartRate,
        spO2: realData.spO2 ?? simVitals.spO2,
        temp: realData.temperature ?? simVitals.temp,
        battery: realData.battery ?? simVitals.battery,
      }
    : simVitals;

  const handleLogout = async () => {
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
    } catch (_) {
      // ignore
    }
    clearGuardianSession();
    toast.success('Logged out');
    navigate('/');
  };

  const handleAddPatient = async (e) => {
    e.preventDefault();
    const name = newPatient.name.trim();
    const deviceId = newPatient.deviceId.trim();
    if (!name || !deviceId) {
      toast.error('Name & Device ID are required');
      return;
    }

    setSubmittingPatient(true);
    try {
      const res = await apiRequest('/patients', {
        method: 'POST',
        body: {
          name,
          age: newPatient.age === '' ? null : Number(newPatient.age),
          deviceId,
          conditions: newPatient.conditions.trim(),
        },
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      if (res.ok && res.data?.success) {
        const added = res.data.data;
        setPatients((prev) => [...prev, added]);
        setSelectedPatientMsg((prev) => prev || added.name);
        setSelectedDeviceId((prev) => prev || added.deviceId);
        setNewPatient({ name: '', age: '', deviceId: '', conditions: '' });
        setShowAddModal(false);
        toast.success('Patient added!');
      } else {
        toast.error(res.data?.message || 'Failed to add patient');
      }
    } catch (_) {
      toast.error('Unable to reach server.');
    } finally {
      setSubmittingPatient(false);
    }
  };

  const handleDeletePatient = async (patient) => {
    try {
      const res = await apiRequest(`/patients/${encodeURIComponent(patient.id)}`, {
        method: 'DELETE',
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      if (res.ok && res.data?.success) {
        setPatients((prev) => prev.filter((p) => p.id !== patient.id));
        if (selectedDeviceId === patient.deviceId) {
          setSelectedDeviceId(null);
          setRealData(null);
        }
        toast.success('Patient removed');
      } else {
        toast.error(res.data?.message || 'Could not remove patient');
      }
    } catch (_) {
      toast.error('Unable to reach server.');
    }
  };

  const handleResolveAlert = async (alertId) => {
    try {
      const res = await apiRequest(`/emergency/${encodeURIComponent(alertId)}/resolve`, {
        method: 'POST',
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      if (res.ok && res.data?.success) {
        setAlerts((prev) =>
          prev.map((a) => (a.id === alertId ? res.data.emergency : a))
        );
        toast.success('Emergency marked as resolved');
      } else {
        toast.error(res.data?.message || 'Could not resolve alert');
      }
    } catch (_) {
      toast.error('Unable to reach server.');
    }
  };

  const handleTriggerManualAlert = async () => {
    const targetDevice = selectedDeviceId || patients[0]?.deviceId;
    if (!targetDevice) {
      toast.error('Add a patient with a Device ID first');
      setShowAddModal(true);
      return;
    }

    try {
      const res = await apiRequest('/emergency', {
        method: 'POST',
        body: {
          deviceId: targetDevice,
          type: 'guardian_alert',
          reason: `Emergency alert triggered by guardian (${guardian.fullName})`,
          timestamp: new Date().toISOString(),
        },
      });
      if (res.ok && res.data?.success) {
        if (res.data.emergency?.id) seenAlertIdsRef.current.add(res.data.emergency.id);
        await loadEmergencies();
        setActiveSection('alerts');
        toast.error(`Emergency alert logged for ${targetDevice}`);
      } else {
        toast.error(res.data?.message || 'Failed to trigger emergency alert');
      }
    } catch (_) {
      toast.error('Unable to reach server.');
    }
  };

  const sendMessage = async (e) => {
    e.preventDefault();
    const text = newMsg.trim();
    if (!selectedPatientMsg) {
      toast.error('Select or add a patient first');
      return;
    }
    if (!text) return;

    try {
      const res = await apiRequest('/messages', {
        method: 'POST',
        body: {
          patient: selectedPatientMsg,
          sender: guardian.fullName || 'Guardian',
          text,
          outgoing: true,
        },
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      if (res.ok && res.data?.success && res.data.data) {
        setMessages((m) => [...m, res.data.data]);
        setNewMsg('');
      } else {
        toast.error(res.data?.message || 'Failed to send message');
      }
    } catch (_) {
      toast.error('Unable to reach server.');
    }
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const res = await apiRequest('/auth/profile', {
        method: 'PUT',
        body: {
          fullName: guardian.fullName.trim(),
          dateOfBirth: guardian.dateOfBirth || null,
          address: guardian.address.trim() || null,
        },
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      if (res.ok && res.data?.success && res.data.data) {
        const updated = res.data.data;
        setGuardian((prev) => ({
          ...prev,
          fullName: updated.fullName || prev.fullName,
          dateOfBirth: updated.dateOfBirth || '',
          address: updated.address || '',
        }));
        localStorage.setItem('guardianName', updated.fullName || guardian.fullName);
        toast.success('Profile updated!');
      } else {
        toast.error(res.data?.message || 'Failed to save settings');
      }
    } catch (_) {
      toast.error('Unable to reach server.');
    } finally {
      setSavingProfile(false);
    }
  };

  const getHeartStatus = (hr) => {
    if (hr < 60 || hr > 100) return { label: 'Warning', cls: 'warning' };
    return { label: 'Normal', cls: 'safe' };
  };
  const getSpo2Status = (s) => (s < 95 ? { label: 'Low', cls: 'critical' } : { label: 'Normal', cls: 'safe' });
  const clampPct = (val, min, max) => Math.max(0, Math.min(100, ((Number(val) - min) / (max - min)) * 100));

  const navItems = [
    { key: 'overview', icon: <FiHome />, label: 'Overview' },
    { key: 'vitals', icon: <FiActivity />, label: 'Live Vitals' },
    { key: 'patients', icon: <FiUsers />, label: 'Patients' },
    { key: 'tracking', icon: <FiMap />, label: 'Live GPS' },
    { key: 'messages', icon: <FiMessageSquare />, label: 'Messages' },
    {
      key: 'alerts',
      icon: <FiAlertTriangle />,
      label: 'Alerts',
      badge: activeAlerts.length > 0 ? activeAlerts.length : null,
    },
    { key: 'settings', icon: <FiSettings />, label: 'Settings' },
  ];

  const filteredMessages = messages.filter((m) => m.patient === selectedPatientMsg);

  return (
    <div className="dashboard-container">
      {/* Sidebar */}
      <motion.div className="dashboard-sidebar" initial={{ x: -300 }} animate={{ x: 0 }} transition={{ duration: 0.3 }}>
        <div className="sidebar-header">
          <h1>{'\u2695\uFE0F'} {APP_NAME}</h1>
          <p>Guardian Dashboard</p>
        </div>
        <nav className="sidebar-nav">
          {navItems.map((n) => (
            <button
              key={n.key}
              type="button"
              className={`nav-item ${activeSection === n.key ? 'active' : ''}`}
              onClick={() => setActiveSection(n.key)}
            >
              {n.icon} {n.label}
              {n.key === 'vitals' && <PulseRing color={isLiveData ? '#00ff88' : '#ff4d6d'} />}
              {n.badge && (
                <span
                  style={{
                    marginLeft: 'auto',
                    background: '#ff4d6d',
                    color: 'white',
                    fontSize: '0.75rem',
                    padding: '2px 8px',
                    borderRadius: 20,
                  }}
                >
                  {n.badge}
                </span>
              )}
            </button>
          ))}
        </nav>
        <div className="sidebar-footer">
          <button type="button" className="btn-logout" onClick={handleLogout}>
            <FiLogOut /> Logout
          </button>
        </div>
      </motion.div>

      {/* Main */}
      <motion.div className="dashboard-main" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
        <div className="dashboard-header">
          <div className="header-content">
            <h2>Welcome, {guardian.fullName}!</h2>
            <p style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <PulseRing color={isLiveData ? '#00ff88' : '#f6c90e'} />
              {isLiveData
                ? `Live device: ${selectedDeviceId}`
                : 'Monitoring active (demo preview vitals)'}
            </p>
          </div>
          <button type="button" className="btn-emergency" onClick={handleTriggerManualAlert}>
            {'\u{1F6A8}'} Emergency Alert
          </button>
        </div>

        <AnimatePresence mode="wait">
          <motion.div
            key={activeSection}
            className="dashboard-content"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
          >
            {/* OVERVIEW */}
            {activeSection === 'overview' && (
              <div>
                <div className="vitals-grid">
                  {[
                    {
                      icon: <FiHeart />,
                      label: 'Heart Rate',
                      value: vitals.heartRate,
                      unit: 'BPM',
                      color: '#ff4d6d',
                      status: getHeartStatus(vitals.heartRate),
                    },
                    {
                      icon: <FiWind />,
                      label: 'Oxygen (SpO2)',
                      value: vitals.spO2,
                      unit: '%',
                      color: '#00d9ff',
                      status: getSpo2Status(vitals.spO2),
                    },
                    {
                      icon: <FiThermometer />,
                      label: 'Temperature',
                      value: vitals.temp,
                      unit: 'C',
                      color: '#f6c90e',
                      status: { label: 'Normal', cls: 'safe' },
                    },
                    {
                      icon: <FiBattery />,
                      label: 'Band Battery',
                      value: vitals.battery,
                      unit: '%',
                      color: '#00ff88',
                      status: { label: 'Good', cls: 'safe' },
                    },
                  ].map((c) => (
                    <motion.div key={c.label} className="vital-card" whileHover={{ y: -5 }} transition={{ duration: 0.2 }}>
                      <div className="vital-icon" style={{ color: c.color }}>
                        {c.icon}
                      </div>
                      <div className="vital-info">
                        <p className="vital-label">{c.label}</p>
                        <motion.p
                          className="vital-value"
                          key={String(c.value)}
                          animate={{ scale: [1.06, 1] }}
                          transition={{ duration: 0.25 }}
                        >
                          {c.value}
                        </motion.p>
                        <p className="vital-unit">{c.unit}</p>
                      </div>
                      <div className={`vital-status ${c.status.cls}`}>{c.status.label}</div>
                    </motion.div>
                  ))}
                </div>
                <div className="welcome-card">
                  <div className="welcome-content">
                    <h3>{isLiveData ? `Tracking ${selectedDeviceId}` : 'System Ready'}</h3>
                    <p>
                      {isLiveData
                        ? 'Streaming real-time readings from the connected patient device.'
                        : 'Add a patient with a Device ID and open /patient or /band on their device to stream live vitals.'}
                    </p>
                    <div className="welcome-stats">
                      <div className="stat">
                        <span className="stat-number">{patients.length}</span>
                        <span className="stat-label">Patients</span>
                      </div>
                      <div className="stat">
                        <span className="stat-number">{messages.length}</span>
                        <span className="stat-label">Messages</span>
                      </div>
                      <div className="stat">
                        <span
                          className="stat-number"
                          style={{ color: activeAlerts.length > 0 ? '#ff4d6d' : '#00ff88' }}
                        >
                          {activeAlerts.length}
                        </span>
                        <span className="stat-label">Active Alerts</span>
                      </div>
                    </div>
                    <button type="button" className="btn-add-patient" onClick={() => setShowAddModal(true)}>
                      <FiPlus /> Add Patient
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* LIVE VITALS */}
            {activeSection === 'vitals' && (
              <div>
                <h3 style={{ marginBottom: 20, fontSize: '1.4rem' }}>
                  {'\u2764\uFE0F'} Real-Time Vital Monitoring{' '}
                  <span style={{ fontSize: '0.85rem', color: isLiveData ? '#00ff88' : '#f6c90e', fontWeight: 500 }}>
                    ({isLiveData ? `Live: ${selectedDeviceId}` : 'Demo Preview'})
                  </span>
                </h3>
                <div className="vitals-grid">
                  <div className="vital-card" style={{ gridColumn: 'span 2', border: '1px solid #ff4d6d44' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div>
                        <p className="vital-label">Heart Rate</p>
                        <motion.p
                          className="vital-value"
                          key={String(vitals.heartRate)}
                          animate={{ scale: [1.1, 1] }}
                          transition={{ duration: 0.25 }}
                          style={{ color: '#ff4d6d', fontSize: '3.5rem' }}
                        >
                          {vitals.heartRate}
                        </motion.p>
                        <p className="vital-unit">BPM</p>
                      </div>
                      <div className={`vital-status ${getHeartStatus(vitals.heartRate).cls}`}>
                        {getHeartStatus(vitals.heartRate).label}
                      </div>
                    </div>
                    <HeartBeat bpm={vitals.heartRate} />
                  </div>

                  {[
                    { label: 'Oxygen Saturation', value: vitals.spO2, unit: '%', color: '#00d9ff', min: 90, max: 100 },
                    { label: 'Body Temperature', value: vitals.temp, unit: 'C', color: '#f6c90e', min: 35, max: 40 },
                    { label: 'Device Battery', value: vitals.battery, unit: '%', color: '#00ff88', min: 0, max: 100 },
                  ].map((c) => {
                    const pct = clampPct(c.value, c.min, c.max);
                    return (
                      <div key={c.label} className="vital-card">
                        <p className="vital-label">{c.label}</p>
                        <motion.p
                          key={String(c.value)}
                          className="vital-value"
                          animate={{ scale: [1.06, 1] }}
                          transition={{ duration: 0.25 }}
                          style={{ color: c.color, fontSize: '3rem' }}
                        >
                          {c.value}
                        </motion.p>
                        <p className="vital-unit">{c.unit}</p>
                        <div style={{ marginTop: 8, background: 'rgba(255,255,255,0.07)', borderRadius: 6, overflow: 'hidden', height: 8 }}>
                          <motion.div
                            style={{ height: '100%', borderRadius: 6, background: c.color }}
                            animate={{ width: `${pct}%` }}
                            transition={{ duration: 0.3 }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
                <p style={{ color: '#94a3b8', marginTop: 16, fontSize: '0.85rem', textAlign: 'center' }}>
                  {isLiveData
                    ? `Polling ${selectedDeviceId} every 5 seconds${realData?.updatedAt ? ` (last update: ${new Date(realData.updatedAt).toLocaleTimeString()})` : ''}`
                    : 'No live device selected or reporting yet - showing simulated preview stream.'}
                </p>
              </div>
            )}

            {/* PATIENTS */}
            {activeSection === 'patients' && (
              <div className="patients-container">
                <div className="section-header">
                  <h3>My Patients</h3>
                  <button type="button" className="btn-add-patient" onClick={() => setShowAddModal(true)}>
                    <FiPlus /> Add Patient
                  </button>
                </div>
                {patients.length === 0 ? (
                  <div className="empty-state">
                    <FiUsers size={48} />
                    <p>No patients added yet</p>
                    <small>Click &quot;Add Patient&quot; to register a device ID</small>
                  </div>
                ) : (
                  <div style={{ display: 'grid', gap: '1rem', gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))' }}>
                    {patients.map((p) => (
                      <motion.div key={p.id} className="vital-card" whileHover={{ y: -4 }} transition={{ duration: 0.2 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                          <div
                            style={{
                              width: 46,
                              height: 46,
                              borderRadius: '50%',
                              background: 'linear-gradient(135deg,#00d9ff,#00ff88)',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontWeight: 700,
                              color: '#0a0e27',
                              fontSize: '1.2rem',
                              flexShrink: 0,
                            }}
                          >
                            {p.name[0]?.toUpperCase()}
                          </div>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <p style={{ fontWeight: 700, color: 'white', margin: 0 }}>{p.name}</p>
                            <p style={{ color: '#a0aec0', fontSize: '0.8rem', margin: 0 }}>
                              Age: {p.age ?? 'N/A'} | ID: {p.deviceId}
                            </p>
                          </div>
                          <button
                            type="button"
                            title="Remove patient"
                            onClick={() => handleDeletePatient(p)}
                            style={{
                              background: 'rgba(255,77,109,0.12)',
                              border: '1px solid rgba(255,77,109,0.35)',
                              color: '#ff4d6d',
                              borderRadius: 8,
                              padding: 6,
                              cursor: 'pointer',
                              display: 'inline-flex',
                            }}
                          >
                            <FiTrash2 />
                          </button>
                        </div>
                        <p style={{ color: '#a0aec0', fontSize: '0.9rem', margin: '10px 0' }}>
                          Conditions: {p.conditions || 'None'}
                        </p>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            className="btn-add-patient"
                            style={{ flex: 1, fontSize: '0.8rem', padding: '8px' }}
                            onClick={() => {
                              setSelectedDeviceId(p.deviceId);
                              setActiveSection('vitals');
                            }}
                          >
                            {'\u2764\uFE0F'} Vitals
                          </button>
                          <button
                            type="button"
                            className="btn-add-patient"
                            style={{
                              flex: 1,
                              fontSize: '0.8rem',
                              padding: '8px',
                              background:
                                selectedDeviceId === p.deviceId ? '#00ff88' : 'rgba(0,217,255,0.15)',
                              color: selectedDeviceId === p.deviceId ? '#0a0e27' : '#00d9ff',
                              border: '1px solid #00d9ff',
                            }}
                            onClick={() => {
                              const next = selectedDeviceId === p.deviceId ? null : p.deviceId;
                              setSelectedDeviceId(next);
                              toast.success(next ? `Tracking ${p.name} live` : 'Disconnected');
                            }}
                          >
                            {selectedDeviceId === p.deviceId ? 'Live' : 'Track'}
                          </button>
                          <button
                            type="button"
                            className="btn-add-patient"
                            style={{
                              flex: 0.6,
                              fontSize: '0.8rem',
                              padding: '8px',
                              background: 'rgba(255,255,255,0.06)',
                              color: '#e2e8f0',
                              border: '1px solid rgba(255,255,255,0.14)',
                            }}
                            onClick={() => {
                              setSelectedPatientMsg(p.name);
                              setActiveSection('messages');
                            }}
                          >
                            Chat
                          </button>
                        </div>
                      </motion.div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* LIVE GPS TRACKING */}
            {activeSection === 'tracking' && (
              <div className="tracking-container">
                <div className="section-header">
                  <h3>{'\u{1F4CD}'} Live GPS Tracking</h3>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: gps ? '#00ff88' : '#a0aec0', fontSize: '0.9rem' }}>
                    {gps ? (
                      <>
                        <PulseRing color="#00ff88" /> Emergency coordinates unlocked ({gps.deviceId})
                      </>
                    ) : (
                      'Location hidden for privacy'
                    )}
                  </div>
                </div>
                {!gps ? (
                  <div style={{ padding: '60px 20px', textAlign: 'center', background: 'rgba(30,25,70,0.7)', borderRadius: 16, border: '1px dashed rgba(255,255,255,0.2)' }}>
                    <div style={{ fontSize: '3rem', marginBottom: 16 }}>{'\u{1F512}'}</div>
                    <h3 style={{ margin: 0, color: '#e2e8f0' }}>Location Protected</h3>
                    <p style={{ color: '#a0aec0', maxWidth: 420, margin: '10px auto' }}>
                      The patient&apos;s location stays hidden to respect daily privacy. Exact GPS coordinates are revealed here only when an emergency or fall is triggered.
                    </p>
                  </div>
                ) : (
                  <>
                    <div style={{ background: 'rgba(30,25,70,0.7)', borderRadius: 16, border: '1px solid rgba(0,217,255,0.2)', overflow: 'hidden', marginBottom: 16 }}>
                      <iframe
                        key={`${gps.lat.toFixed(4)}-${gps.lng.toFixed(4)}`}
                        title="Live Patient Location"
                        width="100%"
                        height="420"
                        style={{ border: 'none', display: 'block' }}
                        src={`https://www.openstreetmap.org/export/embed.html?bbox=${gps.lng - 0.005},${gps.lat - 0.005},${gps.lng + 0.005},${gps.lat + 0.005}&layer=mapnik&marker=${gps.lat},${gps.lng}`}
                      />
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 16 }}>
                      {[
                        { label: 'Latitude', value: gps.lat.toFixed(6) },
                        { label: 'Longitude', value: gps.lng.toFixed(6) },
                        { label: 'Device', value: gps.deviceId },
                      ].map((s) => (
                        <div key={s.label} className="vital-card">
                          <p className="vital-label">{s.label}</p>
                          <p style={{ color: '#00d9ff', fontWeight: 700, fontSize: '1.05rem', margin: 0 }}>
                            {s.value}
                          </p>
                        </div>
                      ))}
                    </div>
                    <p style={{ marginTop: 12, textAlign: 'right' }}>
                      <a
                        href={`https://www.openstreetmap.org/?mlat=${gps.lat}&mlon=${gps.lng}#map=16/${gps.lat}/${gps.lng}`}
                        target="_blank"
                        rel="noreferrer"
                        style={{ color: '#00d9ff', fontSize: '0.9rem' }}
                      >
                        Open in OpenStreetMap &rarr;
                      </a>
                    </p>
                  </>
                )}
              </div>
            )}

            {/* MESSAGES */}
            {activeSection === 'messages' && (
              <div className="patients-container">
                <div className="section-header">
                  <h3>{'\u{1F4AC}'} Guardian-Patient Messages</h3>
                </div>
                {patients.length === 0 ? (
                  <div className="empty-state">
                    <FiMessageSquare size={48} />
                    <p>No patients to message yet</p>
                    <small>Add a patient first to start a conversation</small>
                  </div>
                ) : (
                  <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
                    <div style={{ width: 210, flexShrink: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {patients.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => setSelectedPatientMsg(p.name)}
                          style={{
                            padding: '10px 14px',
                            borderRadius: 10,
                            border: '1px solid',
                            textAlign: 'left',
                            cursor: 'pointer',
                            fontWeight: 600,
                            fontSize: '0.9rem',
                            background:
                              selectedPatientMsg === p.name ? 'rgba(0,217,255,0.2)' : 'rgba(30,25,70,0.6)',
                            borderColor:
                              selectedPatientMsg === p.name ? '#00d9ff' : 'rgba(255,255,255,0.1)',
                            color: selectedPatientMsg === p.name ? '#00d9ff' : '#b0a8d4',
                          }}
                        >
                          {p.name}
                        </button>
                      ))}
                    </div>

                    <div
                      style={{
                        flex: 1,
                        minWidth: 260,
                        display: 'flex',
                        flexDirection: 'column',
                        background: 'rgba(30,25,70,0.6)',
                        borderRadius: 16,
                        border: '1px solid rgba(0,217,255,0.15)',
                        overflow: 'hidden',
                      }}
                    >
                      <div style={{ padding: '12px 16px', borderBottom: '1px solid rgba(0,217,255,0.1)', fontWeight: 700, color: '#00d9ff' }}>
                        Chat with {selectedPatientMsg || 'Patient'}
                      </div>
                      <div style={{ flex: 1, overflowY: 'auto', padding: 16, display: 'flex', flexDirection: 'column', gap: 10, minHeight: 280, maxHeight: 400 }}>
                        {filteredMessages.map((m) => (
                          <div key={m.id} style={{ display: 'flex', justifyContent: m.outgoing ? 'flex-end' : 'flex-start' }}>
                            <div
                              style={{
                                maxWidth: '72%',
                                padding: '10px 14px',
                                borderRadius: m.outgoing ? '16px 16px 4px 16px' : '16px 16px 16px 4px',
                                background: m.outgoing
                                  ? 'linear-gradient(135deg,#00d9ff,#00ff88)'
                                  : 'rgba(255,255,255,0.08)',
                                color: m.outgoing ? '#0a0e27' : 'white',
                                fontSize: '0.9rem',
                              }}
                            >
                              <p style={{ margin: 0 }}>{m.text}</p>
                              <p style={{ margin: '4px 0 0', fontSize: '0.72rem', opacity: 0.72, textAlign: 'right' }}>
                                {m.time}
                              </p>
                            </div>
                          </div>
                        ))}
                        {filteredMessages.length === 0 && (
                          <div style={{ textAlign: 'center', color: '#94a3b8', marginTop: 40 }}>
                            No messages yet. Say hello!
                          </div>
                        )}
                        <div ref={msgEndRef} />
                      </div>
                      <form onSubmit={sendMessage} style={{ display: 'flex', gap: 8, padding: 12, borderTop: '1px solid rgba(0,217,255,0.1)' }}>
                        <input
                          value={newMsg}
                          onChange={(e) => setNewMsg(e.target.value)}
                          placeholder={`Message ${selectedPatientMsg}...`}
                          style={{
                            flex: 1,
                            padding: '10px 14px',
                            borderRadius: 10,
                            border: '1px solid rgba(0,217,255,0.3)',
                            background: 'rgba(0,0,0,0.3)',
                            color: 'white',
                            fontSize: '0.9rem',
                          }}
                        />
                        <button type="submit" className="btn-add-patient" style={{ padding: '10px 18px' }}>
                          <FiSend />
                        </button>
                      </form>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ALERTS */}
            {activeSection === 'alerts' && (
              <div className="alerts-container">
                <div className="section-header">
                  <h3>{'\u{1F6A8}'} Emergency Alerts</h3>
                  <span style={{ color: '#94a3b8', fontSize: '0.88rem' }}>
                    {activeAlerts.length} active / {alerts.length} total
                  </span>
                </div>
                {alerts.length === 0 ? (
                  <div className="empty-state">
                    <FiAlertTriangle size={48} />
                    <p>No emergencies</p>
                    <small>All registered devices are safe</small>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                    {alerts.map((a) => {
                      const isResolved = a.status === 'resolved';
                      return (
                        <div
                          key={a.id}
                          style={{
                            background: isResolved ? 'rgba(0,255,136,0.06)' : 'rgba(255,77,109,0.12)',
                            borderLeft: `4px solid ${isResolved ? '#00ff88' : '#ff4d6d'}`,
                            padding: '16px',
                            borderRadius: '0 12px 12px 0',
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 8 }}>
                            <h4
                              style={{
                                margin: 0,
                                color: isResolved ? '#00ff88' : '#ff4d6d',
                                fontSize: '1.05rem',
                                display: 'flex',
                                alignItems: 'center',
                                gap: 8,
                              }}
                            >
                              {isResolved ? <FiCheckCircle /> : <FiAlertTriangle />}
                              {a.deviceId} - {a.type}
                            </h4>
                            <span style={{ fontSize: '0.8rem', color: '#94a3b8' }}>
                              {new Date(a.createdAt || a.reportedAt).toLocaleString()}
                            </span>
                          </div>
                          <p style={{ margin: '0 0 8px', color: '#e2e8f0' }}>{a.reason}</p>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', fontSize: '0.82rem', color: '#94a3b8' }}>
                            {a.confidence !== null && a.confidence !== undefined && (
                              <span>Confidence: {a.confidence}%</span>
                            )}
                            {hasCoords(a) && (
                              <span>
                                GPS: {a.lat.toFixed(5)}, {a.lng.toFixed(5)}
                              </span>
                            )}
                            {!isResolved ? (
                              <button
                                type="button"
                                onClick={() => handleResolveAlert(a.id)}
                                style={{
                                  marginLeft: 'auto',
                                  background: 'rgba(0,255,136,0.18)',
                                  color: '#00ff88',
                                  border: '1px solid #00ff88',
                                  padding: '6px 14px',
                                  borderRadius: 8,
                                  cursor: 'pointer',
                                  fontWeight: 600,
                                }}
                              >
                                Mark Resolved
                              </button>
                            ) : (
                              <span style={{ marginLeft: 'auto', color: '#00ff88', fontWeight: 600 }}>
                                Resolved
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* SETTINGS */}
            {activeSection === 'settings' && (
              <div className="settings-container">
                <div className="section-header">
                  <h3>Settings</h3>
                </div>
                <form
                  onSubmit={handleSaveSettings}
                  className="settings-form"
                  style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 500 }}
                >
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <label htmlFor="set-name" style={{ fontSize: '0.82rem', color: '#b0a8d4', fontWeight: 600, textTransform: 'uppercase' }}>
                      Full Name
                    </label>
                    <input
                      id="set-name"
                      type="text"
                      value={guardian.fullName}
                      onChange={(e) => setGuardian((prev) => ({ ...prev, fullName: e.target.value }))}
                      style={{
                        background: 'rgba(30,25,70,0.6)',
                        border: '1px solid #00d9ff',
                        borderRadius: 10,
                        padding: '12px 15px',
                        color: 'white',
                        fontSize: '1rem',
                      }}
                    />
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <label htmlFor="set-dob" style={{ fontSize: '0.82rem', color: '#b0a8d4', fontWeight: 600, textTransform: 'uppercase' }}>
                      Date of Birth
                    </label>
                    <input
                      id="set-dob"
                      type="date"
                      value={guardian.dateOfBirth}
                      onChange={(e) => setGuardian((prev) => ({ ...prev, dateOfBirth: e.target.value }))}
                      style={{
                        background: 'rgba(30,25,70,0.6)',
                        border: '1px solid rgba(0,217,255,0.45)',
                        borderRadius: 10,
                        padding: '12px 15px',
                        color: 'white',
                        fontSize: '1rem',
                        colorScheme: 'dark',
                      }}
                    />
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <label htmlFor="set-address" style={{ fontSize: '0.82rem', color: '#b0a8d4', fontWeight: 600, textTransform: 'uppercase' }}>
                      Address
                    </label>
                    <textarea
                      id="set-address"
                      rows={3}
                      value={guardian.address}
                      onChange={(e) => setGuardian((prev) => ({ ...prev, address: e.target.value }))}
                      style={{
                        background: 'rgba(30,25,70,0.6)',
                        border: '1px solid rgba(0,217,255,0.45)',
                        borderRadius: 10,
                        padding: '12px 15px',
                        color: 'white',
                        fontSize: '1rem',
                        fontFamily: 'inherit',
                      }}
                    />
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <label htmlFor="set-email" style={{ fontSize: '0.82rem', color: '#b0a8d4', fontWeight: 600, textTransform: 'uppercase' }}>
                      Email
                    </label>
                    <input
                      id="set-email"
                      type="text"
                      value={guardian.email || 'Not set'}
                      disabled
                      style={{
                        background: 'rgba(0,0,0,0.3)',
                        border: '1px solid rgba(255,255,255,0.1)',
                        borderRadius: 10,
                        padding: '12px 15px',
                        color: '#94a3b8',
                        fontSize: '1rem',
                      }}
                    />
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <label htmlFor="set-phone" style={{ fontSize: '0.82rem', color: '#b0a8d4', fontWeight: 600, textTransform: 'uppercase' }}>
                      Phone Number
                    </label>
                    <input
                      id="set-phone"
                      type="text"
                      value={guardian.phoneNumber || 'Not set'}
                      disabled
                      style={{
                        background: 'rgba(0,0,0,0.3)',
                        border: '1px solid rgba(255,255,255,0.1)',
                        borderRadius: 10,
                        padding: '12px 15px',
                        color: '#94a3b8',
                        fontSize: '1rem',
                      }}
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={savingProfile}
                    style={{
                      background: 'linear-gradient(135deg, #00d9ff, #00ff88)',
                      color: '#0a0e27',
                      border: 'none',
                      padding: '14px',
                      borderRadius: 10,
                      fontWeight: 'bold',
                      cursor: 'pointer',
                      marginTop: 6,
                      fontSize: '1rem',
                    }}
                  >
                    {savingProfile ? 'Saving...' : 'Save Settings'}
                  </button>
                </form>
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </motion.div>

      {/* Add Patient Modal */}
      <AnimatePresence>
        {showAddModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(0,0,0,0.75)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 1000,
              padding: '1rem',
            }}
          >
            <motion.div
              initial={{ scale: 0.9 }}
              animate={{ scale: 1 }}
              exit={{ scale: 0.9 }}
              style={{
                background: '#1a202c',
                padding: '2rem',
                borderRadius: 20,
                border: '1px solid #2d3748',
                width: '100%',
                maxWidth: 420,
              }}
            >
              <h3 style={{ marginTop: 0, color: 'white', marginBottom: '1.25rem' }}>
                Add New Patient
              </h3>
              <form onSubmit={handleAddPatient} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                {[
                  { label: 'Patient Name *', key: 'name', type: 'text', ph: 'Jane Doe' },
                  { label: 'Age', key: 'age', type: 'number', ph: '65' },
                  { label: 'Smart Band Device ID *', key: 'deviceId', type: 'text', ph: 'HACK-2026' },
                ].map((f) => (
                  <div key={f.key}>
                    <label
                      htmlFor={`add-${f.key}`}
                      style={{ display: 'block', marginBottom: '0.4rem', color: '#a0aec0', fontSize: '0.85rem' }}
                    >
                      {f.label}
                    </label>
                    <input
                      id={`add-${f.key}`}
                      type={f.type}
                      placeholder={f.ph}
                      value={newPatient[f.key]}
                      onChange={(e) => setNewPatient((prev) => ({ ...prev, [f.key]: e.target.value }))}
                      style={{
                        width: '100%',
                        padding: '0.75rem',
                        borderRadius: 8,
                        border: '1px solid #4a5568',
                        background: 'rgba(0,0,0,0.3)',
                        color: 'white',
                        boxSizing: 'border-box',
                      }}
                    />
                  </div>
                ))}
                <div>
                  <label
                    htmlFor="add-conditions"
                    style={{ display: 'block', marginBottom: '0.4rem', color: '#a0aec0', fontSize: '0.85rem' }}
                  >
                    Medical Conditions
                  </label>
                  <textarea
                    id="add-conditions"
                    value={newPatient.conditions}
                    onChange={(e) => setNewPatient((prev) => ({ ...prev, conditions: e.target.value }))}
                    placeholder="Hypertension, Diabetes..."
                    rows={3}
                    style={{
                      width: '100%',
                      padding: '0.75rem',
                      borderRadius: 8,
                      border: '1px solid #4a5568',
                      background: 'rgba(0,0,0,0.3)',
                      color: 'white',
                      resize: 'vertical',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>
                <div style={{ display: 'flex', gap: 12 }}>
                  <button
                    type="button"
                    onClick={() => setShowAddModal(false)}
                    style={{
                      flex: 1,
                      padding: '0.75rem',
                      borderRadius: 10,
                      border: '1px solid #4a5568',
                      background: 'transparent',
                      color: '#a0aec0',
                      cursor: 'pointer',
                    }}
                  >
                    Cancel
                  </button>
                  <button type="submit" disabled={submittingPatient} className="btn-add-patient" style={{ flex: 1 }}>
                    {submittingPatient ? 'Adding...' : 'Add Patient'}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <style>{`
        @keyframes ping {
          75%, 100% { transform: scale(2); opacity: 0; }
        }
        @keyframes dash {
          from { stroke-dashoffset: 400; }
          to   { stroke-dashoffset: 0; }
        }
      `}</style>
    </div>
  );
}
