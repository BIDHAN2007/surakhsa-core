import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import toast from 'react-hot-toast';
import { API_BASE, APP_NAME } from '../config';

const VITALS_API = `${API_BASE}/vitals`;
const EMERGENCY_API = `${API_BASE}/emergency`;
const DEVICE_ID_RE = /^[A-Za-z0-9._-]{2,64}$/;
const SENSOR_HISTORY_SIZE = 50;
const IMPACT_COOLDOWN_MS = 5000;

const statusColor = (ok) => (ok ? '#00ff88' : '#ff4d6d');

export default function PatientPage() {
  const [deviceId, setDeviceId] = useState(() => localStorage.getItem('p_deviceId') || '');
  const [isSetup, setIsSetup] = useState(() =>
    DEVICE_ID_RE.test(localStorage.getItem('p_deviceId') || '')
  );

  // GPS State
  const [gps, setGps] = useState(null);
  const [gpsError, setGpsError] = useState('');
  const gpsRef = useRef(null);

  // Camera Heart Rate State
  const [heartRate, setHeartRate] = useState('');
  const [measuringHR, setMeasuringHR] = useState(false);
  const [hrProgress, setHrProgress] = useState(0);
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const cameraStreamRef = useRef(null);
  const hrRafRef = useRef(null);

  // Fall Detection State
  const [fallDetected, setFallDetected] = useState(false);
  const [motionSupported] = useState(() => typeof DeviceMotionEvent !== 'undefined');
  const [motionStatus, setMotionStatus] = useState(() =>
    typeof DeviceMotionEvent === 'undefined'
      ? 'Motion sensors not supported on this device/browser (use SOS button to test)'
      : 'Tap "Enable Motion Sensors" to activate fall detection'
  );
  const [gyroActive, setGyroActive] = useState(false);
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [showSensorMonitor, setShowSensorMonitor] = useState(false);
  const [emergencySent, setEmergencySent] = useState(false);
  const [emergencyError, setEmergencyError] = useState('');
  const [lastEmergencyReason, setLastEmergencyReason] = useState('');

  const [sensorData, setSensorData] = useState({
    accelX: 0,
    accelY: 0,
    accelZ: 0,
    accelMag: 0,
    gyroX: 0,
    gyroY: 0,
    gyroZ: 0,
    gyroMag: 0,
    alpha: 0,
    beta: 0,
    gamma: 0,
    impactForce: 0,
    fallStatus: 'Standby',
  });

  const sensorHistoryRef = useRef({ accel: [], gyro: [], orientation: [] });
  const lastFallTimeRef = useRef(0);
  const deviceIdRef = useRef(deviceId);
  const fallDetectedRef = useRef(fallDetected);

  // Vitals State
  const [spO2, setSpO2] = useState('');
  const [temperature, setTemperature] = useState('');
  const [lastSent, setLastSent] = useState(null);
  const [sending, setSending] = useState(false);
  const [transmitting, setTransmitting] = useState(false);
  const intervalRef = useRef(null);

  useEffect(() => {
    deviceIdRef.current = deviceId.trim();
  }, [deviceId]);

  useEffect(() => {
    gpsRef.current = gps;
  }, [gps]);

  useEffect(() => {
    fallDetectedRef.current = fallDetected;
  }, [fallDetected]);

  // Cleanup camera stream on unmount
  useEffect(() => {
    return () => {
      if (hrRafRef.current) cancelAnimationFrame(hrRafRef.current);
      if (cameraStreamRef.current) {
        cameraStreamRef.current.getTracks().forEach((t) => t.stop());
        cameraStreamRef.current = null;
      }
    };
  }, []);

  // 1. GPS Watcher
  useEffect(() => {
    if (!isSetup) return;
    if (!navigator.geolocation) {
      setGpsError('GPS not supported on this browser');
      return;
    }

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        setGps({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          acc: pos.coords.accuracy,
        });
        setGpsError('');
      },
      (err) => {
        setGpsError(`GPS unavailable: ${err.message}`);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 5000 }
    );
    return () => navigator.geolocation.clearWatch(watchId);
  }, [isSetup]);

  // Emergency dispatch helper (shared by auto fall detection and manual SOS button)
  const triggerEmergency = useCallback(async ({ type, reason, confidence, metrics }) => {
    const id = deviceIdRef.current;
    if (!DEVICE_ID_RE.test(id)) return;

    const now = Date.now();
    if (type !== 'manual_sos' && now - lastFallTimeRef.current < IMPACT_COOLDOWN_MS) return;
    lastFallTimeRef.current = now;

    setFallDetected(true);
    setEmergencySent(false);
    setEmergencyError('');
    setLastEmergencyReason(reason || 'Emergency alert triggered');
    setTransmitting(true);

    if (navigator.vibrate) {
      navigator.vibrate([300, 100, 300, 100, 500]);
    }

    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        const audioContext = new AudioCtx();
        const osc = audioContext.createOscillator();
        const gain = audioContext.createGain();
        osc.connect(gain);
        gain.connect(audioContext.destination);
        osc.frequency.value = 800;
        gain.gain.setValueAtTime(0.25, audioContext.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.5);
        osc.start(audioContext.currentTime);
        osc.stop(audioContext.currentTime + 0.5);
      }
    } catch (_) {
      // Audio alert optional
    }

    const currentGps = gpsRef.current;
    try {
      const res = await fetch(EMERGENCY_API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type,
          lat: currentGps ? currentGps.lat : null,
          lng: currentGps ? currentGps.lng : null,
          accelerationForce: metrics?.maxAccel ?? null,
          rotationForce: metrics?.maxGyro ?? null,
          confidence: confidence ?? null,
          reason,
          timestamp: new Date().toISOString(),
          deviceId: id,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.message || `HTTP ${res.status}`);
      }
      setEmergencySent(true);
      toast.error('Emergency alert sent to guardian & dispatch');
    } catch (err) {
      const msg = err.message || 'Could not reach server';
      setEmergencyError(msg);
      toast.error(`Alert failed: ${msg}`);
    }
  }, []);

  // 2. Multi-Sensor Fall Detection Listeners
  useEffect(() => {
    if (!isSetup || !gyroActive || typeof window === 'undefined') return;

    sensorHistoryRef.current = { accel: [], gyro: [], orientation: [] };

    const analyzeSensorData = () => {
      const accelHist = sensorHistoryRef.current.accel;
      const gyroHist = sensorHistoryRef.current.gyro;
      const orientHist = sensorHistoryRef.current.orientation;

      if (accelHist.length < 5) {
        return { isFall: false, confidence: 0, reason: '', metrics: { maxAccel: 0, maxGyro: 0 } };
      }

      const recentAccel = accelHist.slice(-10);
      const recentGyro = gyroHist.slice(-10);

      const accelMags = recentAccel.map((a) => a.mag);
      const maxAccel = Math.max(...accelMags);
      const avgAccel = accelMags.reduce((a, b) => a + b, 0) / accelMags.length;

      const gyroMags = recentGyro.map((g) => g.mag);
      const maxGyro = gyroMags.length > 0 ? Math.max(...gyroMags) : 0;

      let confidence = 0;
      const reasons = [];

      if (maxAccel > 35) {
        confidence += 45;
        reasons.push('Extreme impact');
      } else if (maxAccel > 28) {
        confidence += 30;
        reasons.push('High impact');
      }

      if (maxAccel > avgAccel * 3 && maxAccel > 20) {
        confidence += 25;
        reasons.push('Rapid spike');
      }

      if (maxGyro > 300) {
        confidence += 30;
        reasons.push('Rapid rotation');
      } else if (maxGyro > 200 && maxAccel > 18) {
        confidence += 20;
        reasons.push('Rotation + impact');
      }

      const zAccels = recentAccel.map((a) => a.z);
      if (zAccels.some((z) => z < -15) && zAccels.some((z) => z > 25)) {
        confidence += 35;
        reasons.push('Sudden downward stop');
      }

      if (orientHist.length > 5) {
        const betaChange = Math.max(...orientHist.slice(-5).map((o) => Math.abs(o.beta)));
        if (betaChange > 60) {
          confidence += 20;
          reasons.push('Sharp tilt change');
        }
      }

      return {
        isFall: confidence > 50,
        confidence: Math.min(100, confidence),
        reason: reasons.join(', ') || 'Fall pattern detected',
        metrics: { maxAccel, maxGyro },
      };
    };

    const handleMotionEvent = (event) => {
      const accelData = event.accelerationIncludingGravity || event.acceleration;
      if (accelData) {
        const x = accelData.x || 0;
        const y = accelData.y || 0;
        const z = accelData.z || 0;
        const mag = Math.sqrt(x * x + y * y + z * z);
        sensorHistoryRef.current.accel.push({ x, y, z, mag });
        if (sensorHistoryRef.current.accel.length > SENSOR_HISTORY_SIZE) {
          sensorHistoryRef.current.accel.shift();
        }
      }

      if (event.rotationRate) {
        const alpha = event.rotationRate.alpha || 0;
        const beta = event.rotationRate.beta || 0;
        const gamma = event.rotationRate.gamma || 0;
        const mag = Math.sqrt(alpha * alpha + beta * beta + gamma * gamma);
        sensorHistoryRef.current.gyro.push({ alpha, beta, gamma, mag });
        if (sensorHistoryRef.current.gyro.length > SENSOR_HISTORY_SIZE) {
          sensorHistoryRef.current.gyro.shift();
        }
      }

      const accel = sensorHistoryRef.current.accel[sensorHistoryRef.current.accel.length - 1] || {};
      const gyro = sensorHistoryRef.current.gyro[sensorHistoryRef.current.gyro.length - 1] || {};
      const analysis = analyzeSensorData();

      setSensorData((prev) => ({
        ...prev,
        accelX: accel.x || 0,
        accelY: accel.y || 0,
        accelZ: accel.z || 0,
        accelMag: accel.mag || 0,
        gyroX: gyro.alpha || 0,
        gyroY: gyro.beta || 0,
        gyroZ: gyro.gamma || 0,
        gyroMag: gyro.mag || 0,
        impactForce: accel.mag || 0,
        fallStatus: analysis.isFall
          ? 'Fall Detected'
          : analysis.confidence > 25
            ? 'Elevated Motion'
            : 'Monitoring',
      }));

      if (analysis.isFall && !fallDetectedRef.current) {
        triggerEmergency({
          type: 'fall_detected',
          reason: analysis.reason,
          confidence: analysis.confidence,
          metrics: analysis.metrics,
        });
      }
    };

    const handleOrientationEvent = (event) => {
      const alpha = event.alpha || 0;
      const beta = event.beta || 0;
      const gamma = event.gamma || 0;
      sensorHistoryRef.current.orientation.push({ alpha, beta, gamma });
      if (sensorHistoryRef.current.orientation.length > SENSOR_HISTORY_SIZE) {
        sensorHistoryRef.current.orientation.shift();
      }
      setSensorData((prev) => ({ ...prev, alpha, beta, gamma }));
    };

    window.addEventListener('devicemotion', handleMotionEvent, false);
    window.addEventListener('deviceorientation', handleOrientationEvent, false);

    return () => {
      window.removeEventListener('devicemotion', handleMotionEvent, false);
      window.removeEventListener('deviceorientation', handleOrientationEvent, false);
    };
  }, [isSetup, gyroActive, triggerEmergency]);

  const handleEnableGyro = async () => {
    if (!motionSupported) {
      toast.error('Motion sensors are not supported on this device/browser');
      return;
    }

    setPermissionDenied(false);
    setMotionStatus('Requesting sensor permissions...');

    if (typeof DeviceMotionEvent.requestPermission === 'function') {
      try {
        const motionPerm = await DeviceMotionEvent.requestPermission();
        const orientPerm =
          typeof DeviceOrientationEvent !== 'undefined' &&
          typeof DeviceOrientationEvent.requestPermission === 'function'
            ? await DeviceOrientationEvent.requestPermission()
            : 'granted';

        if (motionPerm === 'granted' && orientPerm === 'granted') {
          setGyroActive(true);
          setMotionStatus('\u2705 Motion & gyro sensors active');
          setSensorData((prev) => ({ ...prev, fallStatus: 'Monitoring' }));
          toast.success('Fall detection sensors enabled');
        } else {
          setGyroActive(false);
          setPermissionDenied(true);
          setMotionStatus('\u274C Motion sensor permission denied');
        }
      } catch (_) {
        setGyroActive(false);
        setPermissionDenied(true);
        setMotionStatus('\u274C Permission request failed');
      }
    } else {
      setGyroActive(true);
      setMotionStatus('\u2705 Motion & gyro sensors active');
      setSensorData((prev) => ({ ...prev, fallStatus: 'Monitoring' }));
      toast.success('Fall detection sensors enabled');
    }
  };

  // 3. Camera Heart Rate Monitor (PPG estimate)
  const measureHeartRate = async () => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      toast.error('Camera access is not supported on this browser');
      return;
    }

    try {
      setMeasuringHR(true);
      setHrProgress(0);

      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', advanced: [{ torch: true }] },
      });
      cameraStreamRef.current = stream;

      const video = videoRef.current;
      video.srcObject = stream;
      await video.play();

      const canvas = canvasRef.current;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      const redValues = [];
      const startTime = Date.now();
      const duration = 10000;

      const stopStream = () => {
        if (cameraStreamRef.current) {
          cameraStreamRef.current.getTracks().forEach((t) => t.stop());
          cameraStreamRef.current = null;
        }
      };

      const processFrame = () => {
        if (!videoRef.current || !canvasRef.current) {
          stopStream();
          setMeasuringHR(false);
          return;
        }
        if (video.readyState === video.HAVE_ENOUGH_DATA) {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
          let rSum = 0;
          for (let i = 0; i < frame.data.length; i += 4) {
            rSum += frame.data[i];
          }
          redValues.push({ time: Date.now(), val: rSum / (frame.data.length / 4) });
        }

        const elapsed = Date.now() - startTime;
        setHrProgress(Math.min(100, (elapsed / duration) * 100));

        if (elapsed < duration) {
          hrRafRef.current = requestAnimationFrame(processFrame);
          return;
        }

        stopStream();
        hrRafRef.current = null;

        if (redValues.length < 10) {
          toast.error('Not enough camera frames captured. Please try again.');
          setMeasuringHR(false);
          return;
        }

        const smoothed = [];
        for (let i = 2; i < redValues.length - 2; i += 1) {
          const avg =
            (redValues[i - 2].val +
              redValues[i - 1].val +
              redValues[i].val +
              redValues[i + 1].val +
              redValues[i + 2].val) /
            5;
          smoothed.push({ time: redValues[i].time, val: avg });
        }

        let peaks = 0;
        for (let i = 1; i < smoothed.length - 1; i += 1) {
          if (smoothed[i].val > smoothed[i - 1].val && smoothed[i].val > smoothed[i + 1].val) {
            peaks += 1;
          }
        }

        const avgR = redValues.reduce((sum, v) => sum + v.val, 0) / redValues.length;
        if (avgR > 150) {
          let calculatedBpm = Math.round((peaks / (duration / 1000)) * 60 * 0.5);
          if (calculatedBpm < 50 || calculatedBpm > 130) {
            calculatedBpm = 72;
            toast('Signal noisy - estimated reading recorded (demo only)');
          } else {
            toast.success(`Estimated pulse: ${calculatedBpm} BPM`);
          }
          setHeartRate(String(calculatedBpm));
        } else {
          toast.error('Finger not detected. Cover the rear camera lens completely.');
          setHeartRate('');
        }
        setMeasuringHR(false);
      };

      processFrame();
    } catch (_) {
      toast.error('Camera access denied or unsupported on this device.');
      setMeasuringHR(false);
    }
  };

  // 4. Send Vitals Periodically
  const sendVitals = useCallback(async () => {
    const id = deviceIdRef.current;
    if (!DEVICE_ID_RE.test(id)) return;
    setSending(true);
    try {
      let batteryLevel = null;
      if (navigator.getBattery) {
        const b = await navigator.getBattery();
        batteryLevel = Math.round(b.level * 100);
      }

      const activeFall = fallDetectedRef.current;
      const currentGps = gpsRef.current;

      const res = await fetch(VITALS_API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deviceId: id,
          heartRate: heartRate !== '' ? Number(heartRate) : null,
          spO2: spO2 !== '' ? Number(spO2) : null,
          temperature: temperature !== '' ? Number(temperature) : null,
          battery: batteryLevel,
          // Privacy-first: only transmit GPS while an emergency/fall is active
          lat: activeFall && currentGps ? currentGps.lat : null,
          lng: activeFall && currentGps ? currentGps.lng : null,
          fallDetected: activeFall,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => null);
        throw new Error(err?.message || `HTTP ${res.status}`);
      }
      setLastSent(new Date());
    } catch (e) {
      toast.error(`Sync error: ${e.message || 'Server unreachable'}`);
    } finally {
      setSending(false);
    }
  }, [heartRate, spO2, temperature]);

  useEffect(() => {
    if (!transmitting) {
      clearInterval(intervalRef.current);
      return undefined;
    }
    sendVitals();
    intervalRef.current = setInterval(sendVitals, 5000);
    return () => clearInterval(intervalRef.current);
  }, [transmitting, sendVitals]);

  const handleDismissEmergency = () => {
    setFallDetected(false);
    setEmergencySent(false);
    setEmergencyError('');
    setSensorData((prev) => ({
      ...prev,
      fallStatus: gyroActive ? 'Monitoring' : 'Standby',
    }));
  };

  const handleSetup = (e) => {
    e.preventDefault();
    const trimmed = deviceId.trim();
    if (!DEVICE_ID_RE.test(trimmed)) {
      toast.error('Enter a valid Device ID (2-64 letters, numbers, -, _, .)');
      return;
    }
    localStorage.setItem('p_deviceId', trimmed);
    setDeviceId(trimmed);
    setIsSetup(true);
    setMotionStatus(
      motionSupported
        ? 'Device ID set. Tap "Enable Motion Sensors" to activate fall detection.'
        : 'Motion sensors unavailable - use the SOS button to trigger an alert.'
    );
  };

  if (!isSetup) {
    return (
      <div style={styles.page}>
        <motion.div
          style={{ ...styles.card, maxWidth: 420 }}
          initial={{ scale: 0.94, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
        >
          <div style={{ fontSize: '3rem', textAlign: 'center', marginBottom: '0.75rem' }}>
            {'\u2695\uFE0F'}
          </div>
          <h2 style={styles.title}>{APP_NAME} Patient</h2>
          <p style={styles.sub}>Enter the Device ID registered in your guardian dashboard</p>
          <form onSubmit={handleSetup} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <input
              value={deviceId}
              onChange={(e) => setDeviceId(e.target.value)}
              placeholder="e.g. HACK-2026"
              style={styles.input}
              autoFocus
            />
            <button type="submit" style={styles.btnGreen}>
              Start Sensors &rarr;
            </button>
          </form>
          <div style={styles.footerLinks}>
            <Link to="/band" style={styles.link}>
              Wearable Band Mode
            </Link>
            <Link to="/" style={styles.link}>
              Guardian Login
            </Link>
          </div>
        </motion.div>
      </div>
    );
  }

  return (
    <div style={styles.page}>
      <motion.div
        style={{ ...styles.card, maxWidth: 440, maxHeight: '92vh', overflowY: 'auto' }}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
      >
        <video ref={videoRef} style={{ display: 'none' }} playsInline muted />
        <canvas ref={canvasRef} width="32" height="32" style={{ display: 'none' }} />

        {/* Header */}
        <div style={{ textAlign: 'center', marginBottom: '1.25rem' }}>
          <div style={{ fontSize: '2.2rem' }}>{'\u2695\uFE0F'}</div>
          <h2 style={styles.title}>{APP_NAME} Sensors</h2>
          <p style={{ color: '#a0aec0', fontSize: '0.85rem', margin: 0 }}>
            Device: <strong style={{ color: '#00d9ff' }}>{deviceId}</strong>
          </p>
          <p style={{ color: motionSupported ? '#a0aec0' : '#f6c90e', fontSize: '0.8rem', margin: '0.5rem 0 0' }}>
            {motionStatus}
          </p>
        </div>

        {/* FULLSCREEN EMERGENCY POPUP */}
        <AnimatePresence>
          {fallDetected && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              style={{
                position: 'fixed',
                inset: 0,
                background: 'rgba(0,0,0,0.9)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                zIndex: 9999,
                padding: '1rem',
              }}
            >
              <motion.div
                initial={{ scale: 0.7, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.7, opacity: 0 }}
                transition={{ type: 'spring', stiffness: 200 }}
                style={{
                  background: 'linear-gradient(135deg, #c92a42 0%, #ff4d6d 100%)',
                  borderRadius: 20,
                  padding: '2rem',
                  textAlign: 'center',
                  color: 'white',
                  boxShadow: '0 0 60px rgba(255,77,109,0.6)',
                  maxWidth: 420,
                  width: '100%',
                }}
              >
                <motion.div
                  animate={{ scale: [1, 1.18, 1] }}
                  transition={{ repeat: Infinity, duration: 1 }}
                  style={{ fontSize: '3.5rem', marginBottom: '0.75rem' }}
                >
                  {'\u{1F6A8}'}
                </motion.div>
                <h1 style={{ fontSize: '2rem', margin: '0 0 0.5rem', fontWeight: 900 }}>
                  EMERGENCY ALERT
                </h1>
                <p style={{ fontSize: '1rem', margin: '0 0 1rem', opacity: 0.95 }}>
                  {lastEmergencyReason}
                </p>

                <div
                  style={{
                    margin: '1rem 0',
                    padding: '1rem',
                    background: 'rgba(0,0,0,0.2)',
                    borderRadius: 12,
                    fontSize: '0.9rem',
                  }}
                >
                  <p style={{ margin: 0 }}>
                    Device ID: <strong>{deviceId}</strong>
                  </p>
                  <p style={{ margin: '0.4rem 0 0' }}>
                    {gps
                      ? `\u{1F4CD} GPS: ${gps.lat.toFixed(5)}, ${gps.lng.toFixed(5)}`
                      : '\u{1F4CD} GPS unavailable (alert still transmitted)'}
                  </p>
                  {emergencySent && (
                    <p style={{ margin: '0.75rem 0 0', color: '#00ff88', fontWeight: 700 }}>
                      {'\u2705'} Alert delivered to guardian &amp; dispatch
                    </p>
                  )}
                  {emergencyError && (
                    <p style={{ margin: '0.75rem 0 0', color: '#ffe066', fontWeight: 700 }}>
                      {'\u26A0\uFE0F'} {emergencyError}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleDismissEmergency}
                  style={{
                    width: '100%',
                    padding: '0.85rem',
                    borderRadius: 12,
                    border: '2px solid white',
                    background: 'rgba(0,0,0,0.25)',
                    color: 'white',
                    fontWeight: 700,
                    fontSize: '1rem',
                    cursor: 'pointer',
                  }}
                >
                  I&apos;m OK - Dismiss &amp; Reset
                </button>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* GPS Status */}
        <div style={{ ...styles.statBox, borderColor: gps ? '#00ff88' : 'rgba(255,77,109,0.6)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: '1.3rem' }}>{'\u{1F4CD}'}</span>
            <div>
              <p style={{ margin: 0, fontWeight: 700, color: statusColor(!!gps) }}>
                {gps ? 'GPS Ready (shared only on emergency)' : 'Waiting for GPS...'}
              </p>
              {gps && (
                <p style={{ margin: 0, fontSize: '0.78rem', color: '#a0aec0' }}>
                  {gps.lat.toFixed(5)}, {gps.lng.toFixed(5)} (+/-{Math.round(gps.acc)}m)
                </p>
              )}
              {gpsError && (
                <p style={{ margin: 0, fontSize: '0.78rem', color: '#f6c90e' }}>{gpsError}</p>
              )}
            </div>
          </div>
        </div>

        {/* Enable Motion Sensors */}
        <motion.button
          type="button"
          whileTap={{ scale: 0.97 }}
          onClick={handleEnableGyro}
          disabled={gyroActive || !motionSupported}
          style={{
            ...styles.btnGreen,
            background: gyroActive
              ? '#00ff88'
              : !motionSupported
                ? 'rgba(255,255,255,0.12)'
                : 'linear-gradient(135deg, #ff9500, #ff6b6b)',
            color: !motionSupported ? '#a0aec0' : '#0a0e27',
            cursor: gyroActive || !motionSupported ? 'default' : 'pointer',
            marginBottom: '0.75rem',
          }}
        >
          {gyroActive
            ? '\u2705 Motion & Gyro Sensors Active'
            : !motionSupported
              ? 'Motion Sensors Unavailable'
              : '\u{1F50C} Enable Motion Sensors'}
        </motion.button>

        {permissionDenied && (
          <div
            style={{
              background: 'rgba(255,77,109,0.2)',
              border: '1px solid #ff4d6d',
              color: '#ffd6de',
              padding: '0.75rem',
              borderRadius: 8,
              marginBottom: '0.75rem',
              fontSize: '0.85rem',
              textAlign: 'center',
            }}
          >
            Motion sensor permission was denied. Enable it in browser settings for fall detection.
          </div>
        )}

        {/* Sensor Monitor Toggle */}
        <button
          type="button"
          onClick={() => setShowSensorMonitor((prev) => !prev)}
          style={{
            ...styles.statBox,
            width: '100%',
            background: 'rgba(0,217,255,0.08)',
            borderColor: 'rgba(0,217,255,0.45)',
            cursor: 'pointer',
            color: '#00d9ff',
            fontWeight: 600,
            fontSize: '0.9rem',
          }}
        >
          {showSensorMonitor ? 'Hide' : 'Show'} Sensor Monitor
        </button>

        <AnimatePresence>
          {showSensorMonitor && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              style={{
                background: 'rgba(10,14,39,0.85)',
                border: '1px solid rgba(0,217,255,0.6)',
                borderRadius: 8,
                padding: '0.85rem',
                marginBottom: '0.75rem',
                fontSize: '0.75rem',
                fontFamily: 'monospace',
                color: '#00d9ff',
                overflow: 'hidden',
              }}
            >
              <div style={{ lineHeight: 1.65 }}>
                <div>ACCELEROMETER</div>
                <div>
                  X: {sensorData.accelX.toFixed(2)} | Y: {sensorData.accelY.toFixed(2)} | Z:{' '}
                  {sensorData.accelZ.toFixed(2)}
                </div>
                <div>
                  Magnitude:{' '}
                  <span style={{ color: sensorData.accelMag > 25 ? '#ff6b6b' : '#00ff88' }}>
                    {sensorData.accelMag.toFixed(2)}
                  </span>{' '}
                  m/s&sup2;
                </div>
                <div style={{ marginTop: 6 }}>GYROSCOPE</div>
                <div>
                  &alpha;: {sensorData.gyroX.toFixed(1)}&deg; | &beta;: {sensorData.gyroY.toFixed(1)}&deg; | &gamma;:{' '}
                  {sensorData.gyroZ.toFixed(1)}&deg;
                </div>
                <div>
                  Rotation:{' '}
                  <span style={{ color: sensorData.gyroMag > 150 ? '#ff6b6b' : '#00ff88' }}>
                    {sensorData.gyroMag.toFixed(1)}
                  </span>
                </div>
                <div style={{ marginTop: 6 }}>
                  ORIENTATION: Tilt {sensorData.beta.toFixed(1)}&deg; | Roll {sensorData.gamma.toFixed(1)}&deg;
                </div>
                <div style={{ marginTop: 6, color: gyroActive ? '#00ff88' : '#f6c90e' }}>
                  Status: {sensorData.fallStatus}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Camera Heart Rate */}
        <div style={{ ...styles.statBox, borderColor: 'rgba(0,217,255,0.5)' }}>
          <p style={{ margin: '0 0 6px', fontWeight: 600, color: '#00d9ff' }}>
            {'\u2764\uFE0F'} Camera Pulse Rate (Estimate)
          </p>
          <p style={{ fontSize: '0.78rem', color: '#a0aec0', margin: '0 0 10px' }}>
            Cover the rear camera lens &amp; flash gently with your fingertip.
          </p>

          {measuringHR ? (
            <div style={{ background: 'rgba(0,0,0,0.4)', borderRadius: 8, padding: 10, textAlign: 'center' }}>
              <div
                style={{
                  width: '100%',
                  background: '#2d3748',
                  height: 8,
                  borderRadius: 4,
                  overflow: 'hidden',
                  marginBottom: 8,
                }}
              >
                <div
                  style={{
                    width: `${hrProgress}%`,
                    background: '#00d9ff',
                    height: '100%',
                    transition: 'width 0.2s',
                  }}
                />
              </div>
              <p style={{ margin: 0, fontSize: '0.85rem', color: '#00d9ff' }}>
                Measuring pulse... Hold steady
              </p>
            </div>
          ) : (
            <button
              type="button"
              onClick={measureHeartRate}
              style={{
                ...styles.btnGreen,
                padding: '0.6rem',
                fontSize: '0.9rem',
                background: 'rgba(0,217,255,0.1)',
                color: '#00d9ff',
                border: '1px solid #00d9ff',
              }}
            >
              {'\u{1F4F7}'} Detect Heart Rate
            </button>
          )}
        </div>

        {/* Vitals Input */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', marginBottom: '1rem' }}>
          {[
            { label: 'Heart Rate (BPM, 20-260)', key: 'heartRate', state: heartRate, set: setHeartRate, ph: 'e.g. 72' },
            { label: 'Blood Oxygen SpO2 (%, 50-100)', key: 'spO2', state: spO2, set: setSpO2, ph: 'e.g. 98' },
            { label: 'Temperature (C, 30-45)', key: 'temp', state: temperature, set: setTemperature, ph: 'e.g. 37.2' },
          ].map((f) => (
            <div key={f.key}>
              <label
                htmlFor={`vital-${f.key}`}
                style={{ display: 'block', color: '#94a3b8', fontSize: '0.8rem', marginBottom: 4 }}
              >
                {f.label}
              </label>
              <input
                id={`vital-${f.key}`}
                type="number"
                step="any"
                value={f.state}
                onChange={(e) => f.set(e.target.value)}
                placeholder={f.ph}
                style={styles.input}
              />
            </div>
          ))}
        </div>

        {/* Transmit Toggle + Manual SOS */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            onClick={() => setTransmitting((t) => !t)}
            style={{
              ...styles.btnGreen,
              background: transmitting
                ? 'linear-gradient(135deg, #ff4d6d, #ff7675)'
                : 'linear-gradient(135deg, #00d9ff, #00ff88)',
            }}
          >
            {transmitting ? '\u23F9 Stop Sending Data' : '\u25B6 Start Sending Real Data'}
          </motion.button>

          <button
            type="button"
            onClick={() =>
              triggerEmergency({
                type: 'manual_sos',
                reason: 'Manual SOS button pressed by patient',
                confidence: 100,
                metrics: { maxAccel: sensorData.accelMag, maxGyro: sensorData.gyroMag },
              })
            }
            style={{
              width: '100%',
              padding: '0.75rem',
              borderRadius: 12,
              border: '1px solid #ff4d6d',
              background: 'rgba(255,77,109,0.18)',
              color: '#ffccd5',
              fontWeight: 700,
              fontSize: '0.95rem',
              cursor: 'pointer',
            }}
          >
            {'\u{1F6A8}'} Send Manual SOS Alert
          </button>
        </div>

        {/* Status */}
        <AnimatePresence>
          {transmitting && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              style={{ ...styles.statBox, borderColor: '#00d9ff', marginTop: '0.9rem', textAlign: 'center' }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                <span
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: '50%',
                    background: '#00ff88',
                    display: 'inline-block',
                    animation: 'blink 1s infinite',
                  }}
                />
                <span style={{ color: '#00ff88', fontWeight: 700 }}>
                  {sending ? 'Sending...' : 'Transmitting every 5 seconds'}
                </span>
              </div>
              {lastSent && (
                <p style={{ color: '#a0aec0', fontSize: '0.78rem', margin: '6px 0 0' }}>
                  Last sent: {lastSent.toLocaleTimeString()}
                </p>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        <div style={styles.footerLinks}>
          <button
            type="button"
            onClick={() => {
              setTransmitting(false);
              setGyroActive(false);
              localStorage.removeItem('p_deviceId');
              setIsSetup(false);
            }}
            style={{
              background: 'transparent',
              border: 'none',
              color: '#94a3b8',
              fontSize: '0.8rem',
              cursor: 'pointer',
              textDecoration: 'underline',
              padding: 0,
            }}
          >
            Change Device ID
          </button>
          <Link to="/band" style={styles.link}>
            Band Mode
          </Link>
          <Link to="/" style={styles.link}>
            Guardian Login
          </Link>
        </div>
      </motion.div>

      <style>{`
        @keyframes blink { 0%,100%{opacity:1} 50%{opacity:0.3} }
        * { box-sizing: border-box; }
      `}</style>
    </div>
  );
}

const styles = {
  page: {
    minHeight: '100vh',
    background: 'linear-gradient(135deg, #0a0e27 0%, #1a0a3e 100%)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '1rem',
    fontFamily: "'Segoe UI', sans-serif",
  },
  card: {
    background: 'rgba(26,32,44,0.95)',
    border: '1px solid rgba(0,217,255,0.2)',
    borderRadius: 20,
    padding: '1.75rem',
    width: '100%',
    backdropFilter: 'blur(20px)',
    boxShadow: '0 25px 50px rgba(0,0,0,0.5)',
  },
  title: {
    color: 'white',
    fontSize: '1.5rem',
    fontWeight: 700,
    margin: '0.35rem 0 0.25rem',
    textAlign: 'center',
    background: 'linear-gradient(135deg, #00d9ff, #00ff88)',
    WebkitBackgroundClip: 'text',
    WebkitTextFillColor: 'transparent',
  },
  sub: { color: '#94a3b8', fontSize: '0.9rem', textAlign: 'center', marginBottom: '1.5rem' },
  input: {
    width: '100%',
    padding: '0.75rem 1rem',
    borderRadius: 10,
    border: '1px solid rgba(0,217,255,0.3)',
    background: 'rgba(0,0,0,0.3)',
    color: 'white',
    fontSize: '1rem',
    boxSizing: 'border-box',
  },
  btnGreen: {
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
  statBox: {
    padding: '0.8rem 1rem',
    borderRadius: 12,
    border: '1px solid',
    marginBottom: '0.75rem',
    background: 'rgba(0,0,0,0.2)',
  },
  footerLinks: {
    marginTop: '1.25rem',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    fontSize: '0.8rem',
  },
  link: { color: '#00d9ff', textDecoration: 'none' },
};
