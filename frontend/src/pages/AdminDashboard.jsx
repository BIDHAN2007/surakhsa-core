import React, { useEffect, useState, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  FiLogOut,
  FiGlobe,
  FiAlertOctagon,
  FiUsers,
  FiMapPin,
  FiCheckCircle,
  FiLock,
} from 'react-icons/fi';
import { Link, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { apiRequest, APP_NAME, clearAdminSession } from '../config';
import '../styles/dashboard.css';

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

const hasCoords = (obj) => typeof obj?.lat === 'number' && typeof obj?.lng === 'number';

export default function AdminDashboard() {
  const navigate = useNavigate();
  const [adminToken, setAdminToken] = useState(() => localStorage.getItem('adminToken') || '');
  const [accessCode, setAccessCode] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);

  const [activeSection, setActiveSection] = useState('dispatch');
  const [allVitals, setAllVitals] = useState([]);
  const [emergencies, setEmergencies] = useState([]);
  const [selectedMapEmergency, setSelectedMapEmergency] = useState(null);

  const seenActiveIdsRef = useRef(new Set());

  const handleAuthFailure = useCallback(() => {
    clearAdminSession();
    setAdminToken('');
    toast.error('Admin session expired. Please re-authenticate.');
  }, []);

  const fetchGlobalData = useCallback(async () => {
    const [vitalsRes, emergenciesRes] = await Promise.all([
      apiRequest('/vitals', { tokenKey: 'adminToken' }),
      apiRequest('/emergency', { tokenKey: 'adminToken' }),
    ]);

    if (
      vitalsRes.status === 401 ||
      vitalsRes.status === 403 ||
      emergenciesRes.status === 401 ||
      emergenciesRes.status === 403
    ) {
      handleAuthFailure();
      return;
    }

    if (vitalsRes.ok && vitalsRes.data?.success) {
      setAllVitals(vitalsRes.data.data || []);
    }

    if (emergenciesRes.ok && emergenciesRes.data?.success) {
      const list = emergenciesRes.data.data || [];
      setEmergencies(list);

      list.forEach((em) => {
        if (em.status === 'active' && !seenActiveIdsRef.current.has(em.id)) {
          seenActiveIdsRef.current.add(em.id);
          toast.error(
            `\u{1F6A8} GLOBAL EMERGENCY: ${em.deviceId} (${em.type})`,
            {
              style: { background: '#ff4d6d', color: 'white', fontWeight: 'bold' },
              duration: 7000,
            }
          );
        }
      });
    }
  }, [handleAuthFailure]);

  useEffect(() => {
    if (!adminToken) return undefined;
    fetchGlobalData().catch(() => {});
    const interval = setInterval(() => {
      fetchGlobalData().catch(() => {});
    }, 3000);
    return () => clearInterval(interval);
  }, [adminToken, fetchGlobalData]);

  const handleAdminLogin = async (e) => {
    e.preventDefault();
    const code = accessCode.trim();
    if (!code) {
      toast.error('Enter the admin access code');
      return;
    }

    setLoggingIn(true);
    try {
      const res = await apiRequest('/auth/admin-login', {
        method: 'POST',
        body: { code },
      });
      if (res.ok && res.data?.success && res.data.token) {
        localStorage.setItem('adminToken', res.data.token);
        setAdminToken(res.data.token);
        setAccessCode('');
        seenActiveIdsRef.current = new Set();
        toast.success('Admin session authorized');
      } else {
        toast.error(res.data?.message || 'Invalid admin access code');
        setAccessCode('');
      }
    } catch (_) {
      toast.error('Unable to reach server.');
    } finally {
      setLoggingIn(false);
    }
  };

  const handleResolveEmergency = async (id) => {
    try {
      const res = await apiRequest(`/emergency/${encodeURIComponent(id)}/resolve`, {
        method: 'POST',
        tokenKey: 'adminToken',
      });
      if (res.status === 401 || res.status === 403) {
        handleAuthFailure();
        return;
      }
      if (res.ok && res.data?.success) {
        setEmergencies((prev) =>
          prev.map((em) => (em.id === id ? res.data.emergency : em))
        );
        if (selectedMapEmergency?.id === id) {
          setSelectedMapEmergency(null);
        }
        toast.success('Emergency marked as resolved');
        fetchGlobalData().catch(() => {});
      } else {
        toast.error(res.data?.message || 'Failed to resolve emergency');
      }
    } catch (_) {
      toast.error('Unable to reach server.');
    }
  };

  const handleLogout = () => {
    clearAdminSession();
    setAdminToken('');
    toast.success('Admin logged out');
    navigate('/');
  };

  if (!adminToken) {
    return (
      <div
        style={{
          minHeight: '100vh',
          background: 'linear-gradient(135deg, #050a1f 0%, #1a0a3e 100%)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '1.5rem',
        }}
      >
        <form
          onSubmit={handleAdminLogin}
          style={{
            width: '100%',
            maxWidth: 400,
            background: 'rgba(10,14,39,0.92)',
            border: '2px solid rgba(255,77,109,0.6)',
            borderRadius: 20,
            padding: '2rem',
            textAlign: 'center',
          }}
        >
          <FiLock size={40} color="#ff4d6d" style={{ marginBottom: 12 }} />
          <h1 style={{ margin: '0 0 8px', color: '#ff4d6d', fontSize: '1.5rem' }}>
            {APP_NAME} Dispatch
          </h1>
          <p style={{ margin: '0 0 20px', color: '#94a3b8', fontSize: '0.9rem' }}>
            Enter the server&apos;s configured admin access code to access the global command center.
          </p>
          <input
            type="password"
            autoFocus
            autoComplete="off"
            value={accessCode}
            onChange={(e) => setAccessCode(e.target.value)}
            placeholder="Access Code"
            disabled={loggingIn}
            style={{
              width: '100%',
              padding: '0.85rem 1rem',
              borderRadius: 10,
              border: '1px solid #ff4d6d',
              background: 'rgba(255,77,109,0.08)',
              color: 'white',
              textAlign: 'center',
              fontSize: '1.05rem',
              letterSpacing: '3px',
              marginBottom: '1rem',
              boxSizing: 'border-box',
            }}
          />
          <button
            type="submit"
            disabled={loggingIn}
            style={{
              width: '100%',
              padding: '0.85rem',
              borderRadius: 10,
              border: 'none',
              background: '#ff4d6d',
              color: 'white',
              fontWeight: 700,
              fontSize: '1rem',
              cursor: 'pointer',
              marginBottom: '1rem',
            }}
          >
            {loggingIn ? 'Verifying...' : 'Authorize Dispatch Access'}
          </button>
          <Link to="/" style={{ color: '#00d9ff', textDecoration: 'none', fontSize: '0.88rem' }}>
            &larr; Back to Guardian Login
          </Link>
        </form>
      </div>
    );
  }

  const activeEmergencies = emergencies.filter((e) => e.status !== 'resolved');
  const mapTarget =
    selectedMapEmergency && hasCoords(selectedMapEmergency)
      ? selectedMapEmergency
      : activeEmergencies.find(hasCoords) || null;

  const navItems = [
    { key: 'dispatch', icon: <FiGlobe />, label: 'Global Dispatch Map' },
    {
      key: 'emergencies',
      icon: <FiAlertOctagon />,
      label: 'Emergencies',
      badge: activeEmergencies.length > 0 ? activeEmergencies.length : null,
    },
    { key: 'devices', icon: <FiUsers />, label: 'All Devices' },
  ];

  return (
    <div
      className="dashboard-container"
      style={{ background: 'linear-gradient(to bottom right, #050a1f, #0a0e27)' }}
    >
      {/* Sidebar */}
      <motion.div
        className="dashboard-sidebar"
        style={{ background: 'rgba(0,0,0,0.4)', borderRight: '1px solid rgba(255,77,109,0.3)' }}
        initial={{ x: -300 }}
        animate={{ x: 0 }}
        transition={{ duration: 0.3 }}
      >
        <div className="sidebar-header">
          <h1 style={{ color: '#ff4d6d' }}>{'\u{1F6A8}'} Dispatch</h1>
          <p style={{ color: '#a0aec0' }}>{APP_NAME} Admin Center</p>
        </div>
        <nav className="sidebar-nav">
          {navItems.map((n) => (
            <button
              key={n.key}
              type="button"
              className={`nav-item ${activeSection === n.key ? 'active' : ''}`}
              onClick={() => setActiveSection(n.key)}
              style={{
                color: activeSection === n.key ? '#ff4d6d' : '#b0a8d4',
                borderLeft: activeSection === n.key ? '4px solid #ff4d6d' : 'none',
              }}
            >
              {n.icon} {n.label}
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
          <button
            type="button"
            className="btn-logout"
            onClick={handleLogout}
            style={{ color: '#ff4d6d', borderColor: '#ff4d6d' }}
          >
            <FiLogOut /> Admin Logout
          </button>
        </div>
      </motion.div>

      {/* Main */}
      <motion.div className="dashboard-main" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
        <div className="dashboard-header" style={{ borderBottom: '1px solid rgba(255,77,109,0.2)' }}>
          <div className="header-content">
            <h2 style={{ color: 'white' }}>Global Emergency Command Center</h2>
            <p style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#00d9ff' }}>
              <PulseRing color={activeEmergencies.length > 0 ? '#ff4d6d' : '#00ff88'} />
              {allVitals.length} Devices Online | {activeEmergencies.length} Active Emergencies
            </p>
          </div>
        </div>

        <AnimatePresence mode="wait">
          <motion.div
            key={activeSection}
            className="dashboard-content"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
          >
            {/* GLOBAL DISPATCH MAP */}
            {activeSection === 'dispatch' && (
              <div>
                <h3 style={{ marginBottom: 16, color: '#ff4d6d', display: 'flex', alignItems: 'center', gap: 8 }}>
                  <FiGlobe /> Live Global Tracking
                </h3>
                {!mapTarget ? (
                  <div
                    style={{
                      padding: '60px 20px',
                      textAlign: 'center',
                      background: 'rgba(30,25,70,0.5)',
                      borderRadius: 16,
                      border: '1px solid rgba(0,217,255,0.2)',
                    }}
                  >
                    <div style={{ fontSize: '3rem', marginBottom: 16 }}>{'\u{1F30D}'}</div>
                    <h3 style={{ margin: 0, color: activeEmergencies.length > 0 ? '#f6c90e' : '#00ff88' }}>
                      {activeEmergencies.length > 0
                        ? `${activeEmergencies.length} Active Alert(s) Without GPS`
                        : 'All Sectors Secure'}
                    </h3>
                    <p style={{ color: '#a0aec0', maxWidth: 420, margin: '10px auto' }}>
                      {activeEmergencies.length > 0
                        ? 'Check the Emergencies tab to review and resolve alerts that did not report GPS coordinates.'
                        : 'Global monitoring is active. No emergency coordinates are currently unlocked.'}
                    </p>
                  </div>
                ) : (
                  <>
                    <div
                      style={{
                        background: 'rgba(30,25,70,0.7)',
                        borderRadius: 16,
                        border: '2px solid #ff4d6d',
                        overflow: 'hidden',
                        boxShadow: '0 0 30px rgba(255,77,109,0.2)',
                      }}
                    >
                      <iframe
                        key={`global-${mapTarget.id}-${mapTarget.lat.toFixed(4)}`}
                        title="Global Dispatch"
                        width="100%"
                        height="480"
                        style={{ border: 'none', display: 'block' }}
                        src={`https://www.openstreetmap.org/export/embed.html?bbox=${mapTarget.lng - 0.01},${mapTarget.lat - 0.01},${mapTarget.lng + 0.01},${mapTarget.lat + 0.01}&layer=mapnik&marker=${mapTarget.lat},${mapTarget.lng}`}
                      />
                    </div>
                    <div
                      style={{
                        marginTop: 14,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 12,
                        flexWrap: 'wrap',
                        background: 'rgba(0,0,0,0.35)',
                        padding: '12px 16px',
                        borderRadius: 12,
                      }}
                    >
                      <div style={{ color: '#e2e8f0', fontSize: '0.9rem' }}>
                        Showing <strong>{mapTarget.deviceId}</strong> ({mapTarget.lat.toFixed(5)},{' '}
                        {mapTarget.lng.toFixed(5)})
                      </div>
                      <div style={{ display: 'flex', gap: 10 }}>
                        <a
                          href={`https://www.openstreetmap.org/?mlat=${mapTarget.lat}&mlon=${mapTarget.lng}#map=16/${mapTarget.lat}/${mapTarget.lng}`}
                          target="_blank"
                          rel="noreferrer"
                          style={{ color: '#00d9ff', fontSize: '0.88rem', alignSelf: 'center' }}
                        >
                          Open in Map &rarr;
                        </a>
                        <button
                          type="button"
                          onClick={() => handleResolveEmergency(mapTarget.id)}
                          style={{
                            background: 'rgba(0,255,136,0.18)',
                            color: '#00ff88',
                            border: '1px solid #00ff88',
                            padding: '6px 14px',
                            borderRadius: 8,
                            cursor: 'pointer',
                            fontWeight: 600,
                          }}
                        >
                          Resolve Alert
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}

            {/* EMERGENCIES */}
            {activeSection === 'emergencies' && (
              <div className="alerts-container">
                <div className="section-header">
                  <h3 style={{ color: '#ff4d6d' }}>{'\u{1F6A8}'} Emergency Log</h3>
                  <span style={{ color: '#94a3b8', fontSize: '0.88rem' }}>
                    {activeEmergencies.length} active / {emergencies.length} total
                  </span>
                </div>
                {emergencies.length === 0 ? (
                  <div className="empty-state">
                    <FiAlertOctagon size={48} color="#00ff88" />
                    <p>No emergencies recorded</p>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                    {emergencies.map((a) => {
                      const isResolved = a.status === 'resolved';
                      return (
                        <div
                          key={a.id}
                          style={{
                            background: isResolved
                              ? 'rgba(0,255,136,0.06)'
                              : 'rgba(255,77,109,0.14)',
                            borderLeft: `5px solid ${isResolved ? '#00ff88' : '#ff4d6d'}`,
                            padding: '18px 20px',
                            borderRadius: '0 12px 12px 0',
                          }}
                        >
                          <div
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              gap: 12,
                              flexWrap: 'wrap',
                              marginBottom: 10,
                            }}
                          >
                            <h4
                              style={{
                                margin: 0,
                                color: isResolved ? '#00ff88' : '#ff4d6d',
                                fontSize: '1.15rem',
                                display: 'flex',
                                alignItems: 'center',
                                gap: 8,
                              }}
                            >
                              {isResolved ? <FiCheckCircle /> : <FiAlertOctagon />}
                              {a.deviceId} - {a.type}
                            </h4>
                            <span
                              style={{
                                fontSize: '0.82rem',
                                color: isResolved ? '#00ff88' : '#ffccd5',
                                fontWeight: 'bold',
                                background: isResolved
                                  ? 'rgba(0,255,136,0.15)'
                                  : 'rgba(255,77,109,0.2)',
                                padding: '4px 10px',
                                borderRadius: 20,
                              }}
                            >
                              {new Date(a.createdAt || a.reportedAt).toLocaleString()}
                            </span>
                          </div>

                          <p style={{ margin: '0 0 8px', color: 'white' }}>{a.reason}</p>
                          <p style={{ margin: '0 0 12px', color: '#94a3b8', fontSize: '0.84rem' }}>
                            {a.confidence !== null && a.confidence !== undefined
                              ? `Confidence: ${a.confidence}%  |  `
                              : ''}
                            {a.accelerationForce !== null && a.accelerationForce !== undefined
                              ? `Accel: ${a.accelerationForce} m/s2  |  `
                              : ''}
                            {a.rotationForce !== null && a.rotationForce !== undefined
                              ? `Rotation: ${a.rotationForce} deg/s`
                              : ''}
                          </p>

                          <div
                            style={{
                              display: 'flex',
                              gap: 12,
                              alignItems: 'center',
                              flexWrap: 'wrap',
                              background: 'rgba(0,0,0,0.3)',
                              padding: 12,
                              borderRadius: 8,
                            }}
                          >
                            {hasCoords(a) ? (
                              <>
                                <FiMapPin color="#00d9ff" size={20} />
                                <div style={{ color: '#a0aec0', fontSize: '0.88rem', fontFamily: 'monospace' }}>
                                  LAT: {a.lat.toFixed(6)} | LNG: {a.lng.toFixed(6)}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedMapEmergency(a);
                                    setActiveSection('dispatch');
                                  }}
                                  style={{
                                    background: '#ff4d6d',
                                    color: 'white',
                                    border: 'none',
                                    padding: '6px 14px',
                                    borderRadius: 6,
                                    cursor: 'pointer',
                                    fontWeight: 'bold',
                                  }}
                                >
                                  View on Map
                                </button>
                              </>
                            ) : (
                              <span style={{ color: '#f6c90e', fontSize: '0.88rem' }}>
                                GPS coordinates unavailable for this alert.
                              </span>
                            )}

                            {!isResolved ? (
                              <button
                                type="button"
                                onClick={() => handleResolveEmergency(a.id)}
                                style={{
                                  marginLeft: 'auto',
                                  background: 'rgba(0,255,136,0.18)',
                                  color: '#00ff88',
                                  border: '1px solid #00ff88',
                                  padding: '6px 14px',
                                  borderRadius: 6,
                                  cursor: 'pointer',
                                  fontWeight: 'bold',
                                }}
                              >
                                Mark Resolved
                              </button>
                            ) : (
                              <span style={{ marginLeft: 'auto', color: '#00ff88', fontWeight: 600, fontSize: '0.88rem' }}>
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

            {/* ALL DEVICES */}
            {activeSection === 'devices' && (
              <div>
                <h3 style={{ marginBottom: 16 }}>All Registered Devices</h3>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))', gap: 16 }}>
                  {allVitals.length === 0 ? (
                    <p style={{ color: '#a0aec0' }}>No devices are currently connected to the network.</p>
                  ) : (
                    allVitals.map((v) => (
                      <div
                        key={v.deviceId}
                        style={{
                          background: 'rgba(30,25,70,0.6)',
                          border: `1px solid ${v.fallDetected ? '#ff4d6d' : 'rgba(0,217,255,0.2)'}`,
                          padding: 16,
                          borderRadius: 12,
                        }}
                      >
                        <h4 style={{ margin: '0 0 12px', color: '#00d9ff', fontSize: '1.1rem' }}>
                          Device: {v.deviceId}
                        </h4>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                          <span style={{ color: '#a0aec0' }}>Heart Rate:</span>
                          <span style={{ color: v.heartRate ? 'white' : '#7a7690' }}>
                            {v.heartRate ?? 'Offline'} BPM
                          </span>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                          <span style={{ color: '#a0aec0' }}>SpO2:</span>
                          <span style={{ color: v.spO2 ? 'white' : '#7a7690' }}>
                            {v.spO2 ?? '--'}%
                          </span>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                          <span style={{ color: '#a0aec0' }}>Battery:</span>
                          <span style={{ color: v.battery !== null && v.battery !== undefined ? '#00ff88' : '#7a7690' }}>
                            {v.battery ?? '?'}%
                          </span>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <span style={{ color: '#a0aec0' }}>Status:</span>
                          <span style={{ color: v.fallDetected ? '#ff4d6d' : '#00ff88', fontWeight: 'bold' }}>
                            {v.fallDetected ? 'EMERGENCY' : 'Safe'}
                          </span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </motion.div>

      <style>{`
        @keyframes ping {
          75%, 100% { transform: scale(2); opacity: 0; }
        }
      `}</style>
    </div>
  );
}
