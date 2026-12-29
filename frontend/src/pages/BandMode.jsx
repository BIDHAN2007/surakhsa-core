import React, { useEffect, useRef, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { API_BASE, APP_NAME } from '../config';

const FALL_THRESHOLD = 38;
const COOLDOWN_MS = 6000;

export default function BandMode() {
  const [deviceId, setDeviceId] = useState(() => localStorage.getItem('p_deviceId') || '');
  const [active, setActive] = useState(false);
  const [status, setStatus] = useState('Ready — tap Enable Band Sensors to start');
  const [fallDetected, setFallDetected] = useState(false);
  const [lastMagnitude, setLastMagnitude] = useState(0);
  const lastFallRef = useRef(0);
  const deviceIdRef = useRef(deviceId);

  useEffect(() => {
    deviceIdRef.current = deviceId;
  }, [deviceId]);

  const sendBandEmergency = useCallback(async (magnitude) => {
    const id = deviceIdRef.current.trim();
    if (!id) return;
    try {
      const res = await fetch(`${API_BASE}/emergency`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deviceId: id,
          type: 'band_fall_detected',
          accelerationForce: magnitude,
          reason: `Wearable band impact (${magnitude.toFixed(1)} m/s²)`,
          timestamp: new Date().toISOString(),
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      toast.error('Fall alert sent to guardian & dispatch');
    } catch (err) {
      toast.error('Could not reach server to send fall alert');
    }
  }, []);

  useEffect(() => {
    if (!active) return;

    function handleMotion(event) {
      const acc = event.accelerationIncludingGravity;
      if (!acc) return;
      const x = acc.x || 0;
      const y = acc.y || 0;
      const z = acc.z || 0;
      const magnitude = Math.sqrt(x * x + y * y + z * z);
      setLastMagnitude(magnitude);

      if (magnitude > FALL_THRESHOLD && Date.now() - lastFallRef.current > COOLDOWN_MS) {
        lastFallRef.current = Date.now();
        setFallDetected(true);
        setStatus('🚨 Fall Detected! Alerting...');
        if (navigator.vibrate) navigator.vibrate([300, 100, 300]);
        sendBandEmergency(magnitude);
      }
    }

    window.addEventListener('devicemotion', handleMotion);
    return () => window.removeEventListener('devicemotion', handleMotion);
  }, [active, sendBandEmergency]);

  const handleEnable = async () => {
    const trimmed = deviceId.trim();
    if (trimmed.length < 2) {
      toast.error('Enter a valid Device ID first (min 2 chars)');
      return;
    }
    localStorage.setItem('p_deviceId', trimmed);

    if (typeof DeviceMotionEvent === 'undefined') {
      setStatus('Motion sensors are not supported on this device/browser.');
      return;
    }

    if (typeof DeviceMotionEvent.requestPermission === 'function') {
      try {
        const permission = await DeviceMotionEvent.requestPermission();
        if (permission !== 'granted') {
          setStatus('Motion sensor permission denied.');
          return;
        }
      } catch (err) {
        setStatus('Failed to request motion sensor permission.');
        return;
      }
    }

    setFallDetected(false);
    setActive(true);
    setStatus('Monitoring motion sensors...');
    toast.success('Band Mode active');
  };

  const handleReset = () => {
    setFallDetected(false);
    setStatus(active ? 'Monitoring motion sensors...' : 'Ready — tap Enable Band Sensors to start');
  };

  return (
    <div style={styles.page}>
      <div style={{ ...styles.card, borderColor: fallDetected ? '#ff4d6d' : 'rgba(0,217,255,0.25)' }}>
        <div style={{ fontSize: '2.5rem', marginBottom: 8 }}>{fallDetected ? '🚨' : '⌚'}</div>
        <h1 style={styles.title}>{APP_NAME} Band Mode</h1>
        <p style={{ ...styles.status, color: fallDetected ? '#ff4d6d' : active ? '#00ff88' : '#b0a8d4' }}>
          {status}
        </p>

        {!active ? (
          <>
            <input
              value={deviceId}
              onChange={(e) => setDeviceId(e.target.value)}
              placeholder="Device ID (e.g. HACK-2026)"
              style={styles.input}
            />
            <button type="button" onClick={handleEnable} style={styles.btnPrimary}>
              Enable Band Sensors
            </button>
          </>
        ) : (
          <>
            <p style={styles.meta}>
              Device: <strong style={{ color: '#00d9ff' }}>{deviceId}</strong> • Force:{' '}
              <strong>{lastMagnitude.toFixed(1)}</strong> m/s²
            </p>
            <div style={styles.row}>
              {fallDetected && (
                <button type="button" onClick={handleReset} style={styles.btnSecondary}>
                  I&apos;m OK (Reset)
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setActive(false);
                  setFallDetected(false);
                  setStatus('Paused');
                }}
                style={styles.btnStop}
              >
                Stop Band Mode
              </button>
            </div>
          </>
        )}

        <div style={styles.links}>
          <Link to="/patient" style={styles.link}>Full Patient Sensors</Link>
          <Link to="/" style={styles.link}>Guardian Login</Link>
        </div>
      </div>
    </div>
  );
}

const styles = {
  page: {
    minHeight: '100vh',
    background: 'linear-gradient(135deg, #0a0e27 0%, #1a0a3e 100%)',
    color: 'white',
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'center',
    padding: '1.5rem',
  },
  card: {
    width: '100%',
    maxWidth: 420,
    background: 'rgba(26,32,44,0.92)',
    border: '1px solid rgba(0,217,255,0.25)',
    borderRadius: 20,
    padding: '2rem',
    textAlign: 'center',
  },
  title: { margin: '0 0 10px', fontSize: '1.5rem', color: '#00d9ff' },
  status: { fontSize: '1.05rem', fontWeight: 600, marginBottom: '1.5rem' },
  meta: { color: '#a0aec0', fontSize: '0.9rem', marginBottom: '1.25rem' },
  input: {
    width: '100%',
    padding: '0.75rem 1rem',
    borderRadius: 10,
    border: '1px solid rgba(0,217,255,0.35)',
    background: 'rgba(0,0,0,0.35)',
    color: 'white',
    fontSize: '1rem',
    marginBottom: '1rem',
  },
  btnPrimary: {
    width: '100%',
    padding: '0.85rem',
    borderRadius: 12,
    border: 'none',
    background: 'linear-gradient(135deg, #00d9ff, #00ff88)',
    color: '#0a0e27',
    fontWeight: 700,
    fontSize: '1rem',
    cursor: 'pointer',
  },
  row: { display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' },
  btnSecondary: {
    flex: 1,
    padding: '0.75rem',
    borderRadius: 10,
    border: '1px solid #00ff88',
    background: 'rgba(0,255,136,0.15)',
    color: '#00ff88',
    fontWeight: 700,
    cursor: 'pointer',
  },
  btnStop: {
    flex: 1,
    padding: '0.75rem',
    borderRadius: 10,
    border: '1px solid #ff4d6d',
    background: 'rgba(255,77,109,0.15)',
    color: '#ff4d6d',
    fontWeight: 700,
    cursor: 'pointer',
  },
  links: { marginTop: '1.5rem', display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' },
  link: { color: '#00d9ff', textDecoration: 'none' },
};
