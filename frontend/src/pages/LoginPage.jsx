import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { FiPhone, FiMail, FiArrowRight } from 'react-icons/fi';
import { Link, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import ParticleBackground from '../components/ParticleBackground';
import { apiRequest, APP_NAME, APP_TAGLINE } from '../config';
import '../styles/login.css';

export default function LoginPage() {
  const navigate = useNavigate();
  const isDemo = process.env.REACT_APP_DEMO_MODE === 'true';
  const [activeTab, setActiveTab] = useState('email');
  const [loading, setLoading] = useState(false);
  const [step, setStep] = useState('input');
  const [formData, setFormData] = useState({
    phoneNumber: '',
    email: '',
    password: '',
    otp: '',
  });

  // Admin dispatch prompt (triple-click brand title)
  const [logoClicks, setLogoClicks] = useState(0);
  const [showAdminPrompt, setShowAdminPrompt] = useState(false);
  const [adminCode, setAdminCode] = useState('');
  const [adminLoading, setAdminLoading] = useState(false);

  const [demoOtp, setDemoOtp] = useState('');
  const [otpExpiresMin, setOtpExpiresMin] = useState(10);

  const copyDemoOtp = () => {
    if (!demoOtp) return;
    if (!navigator.clipboard) {
      toast.error('Clipboard unavailable - copy the code manually');
      return;
    }
    navigator.clipboard.writeText(demoOtp).then(
      () => toast.success('Verification code copied'),
      () => toast.error('Could not copy')
    );
  };

  const fillDemoOtp = () => {
    if (!demoOtp) return;
    setFormData((prev) => ({ ...prev, otp: demoOtp }));
    toast.success('Code filled - tap Verify');
  };

  const handleSendOTP = async (e) => {
    e.preventDefault();
    const phoneNumber = formData.phoneNumber.trim();
    if (!phoneNumber) {
      toast.error('Please enter phone number');
      return;
    }

    setLoading(true);
    try {
      const { ok, data } = await apiRequest('/auth/send-otp', {
        method: 'POST',
        body: { phoneNumber },
      });

      if (ok && data?.success) {
        if (data.demoMode && data.otp) {
          setDemoOtp(data.otp);
          setOtpExpiresMin(data.expiresInMinutes || 10);
          toast.success('Demo verification code is ready on screen');
        } else {
          setDemoOtp('');
          toast.success(data.message || 'OTP sent to your phone');
        }
        setStep('otp');
      } else {
        toast.error(data?.message || 'Failed to send OTP');
      }
    } catch (_) {
      toast.error('Unable to reach server. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOTP = async (e) => {
    e.preventDefault();
    const phoneNumber = formData.phoneNumber.trim();
    const otp = formData.otp.trim();
    if (!otp) {
      toast.error('Please enter OTP');
      return;
    }

    setLoading(true);
    try {
      const { ok, data } = await apiRequest('/auth/verify-otp', {
        method: 'POST',
        body: { phoneNumber, otp },
      });

      if (ok && data?.success) {
        localStorage.setItem('token', data.token);
        localStorage.setItem('guardianId', data.guardianId);
        if (data.fullName) {
          localStorage.setItem('guardianName', data.fullName);
        }
        toast.success('Login successful!');
        navigate('/dashboard');
      } else {
        toast.error(data?.message || 'Invalid OTP');
      }
    } catch (_) {
      toast.error('Unable to reach server. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleEmailLogin = async (e) => {
    e.preventDefault();
    const email = formData.email.trim();
    const password = formData.password;
    if (!email || !password) {
      toast.error('Please enter email and password');
      return;
    }

    setLoading(true);
    try {
      const { ok, data } = await apiRequest('/auth/login', {
        method: 'POST',
        body: { email, password },
      });

      if (ok && data?.success) {
        localStorage.setItem('token', data.token);
        localStorage.setItem('guardianId', data.guardianId);
        if (data.fullName) {
          localStorage.setItem('guardianName', data.fullName);
        }
        toast.success('Login successful!');
        navigate('/dashboard');
      } else {
        toast.error(data?.message || 'Login failed');
      }
    } catch (_) {
      toast.error('Unable to reach server. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleLogoClick = () => {
    if (logoClicks >= 2) {
      setShowAdminPrompt(true);
      setLogoClicks(0);
    } else {
      setLogoClicks((prev) => prev + 1);
    }
  };

  const handleAdminOverride = async (e) => {
    e.preventDefault();
    const code = adminCode.trim();
    if (!code) {
      toast.error('Enter the admin access code');
      return;
    }

    setAdminLoading(true);
    try {
      const { ok, data } = await apiRequest('/auth/admin-login', {
        method: 'POST',
        body: { code },
      });

      if (ok && data?.success && data.token) {
        localStorage.setItem('adminToken', data.token);
        setShowAdminPrompt(false);
        setAdminCode('');
        toast.success('Admin session authorized.', {
          icon: '\u{1F6A8}',
          style: { background: '#0a0e27', color: '#ff4d6d', border: '1px solid #ff4d6d' },
        });
        navigate('/admin');
      } else {
        toast.error(data?.message || 'Access denied.');
        setAdminCode('');
      }
    } catch (_) {
      toast.error('Unable to verify admin access code.');
    } finally {
      setAdminLoading(false);
    }
  };

  return (
    <div className="login-container">
      <ParticleBackground />

      <div className="login-content">
        {/* Left Section */}
        <motion.div
          className="login-left"
          initial={{ opacity: 0, x: -50 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.8 }}
        >
          <div className="login-branding">
            <motion.h1
              className="brand-title"
              animate={{ y: [0, -10, 0] }}
              transition={{ duration: 3, repeat: Infinity }}
              onClick={handleLogoClick}
              style={{ cursor: 'pointer', userSelect: 'none' }}
            >
              {'\u2695\uFE0F'} {APP_NAME}
            </motion.h1>
            <p className="brand-subtitle">{APP_TAGLINE}</p>
          </div>

          <div className="features-list">
            <motion.div
              className="feature-item"
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.2 }}
            >
              <span className="feature-icon">{'\u{1F6A8}'}</span>
              <p>Real-time Fall Detection</p>
            </motion.div>
            <motion.div
              className="feature-item"
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.4 }}
            >
              <span className="feature-icon">{'\u2764\uFE0F'}</span>
              <p>Heart Rate Monitoring</p>
            </motion.div>
            <motion.div
              className="feature-item"
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.6 }}
            >
              <span className="feature-icon">{'\u{1F4CD}'}</span>
              <p>Privacy-First GPS Tracking</p>
            </motion.div>
            <motion.div
              className="feature-item"
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.8 }}
            >
              <span className="feature-icon">{'\u26A1'}</span>
              <p>Instant Emergency Alerts</p>
            </motion.div>
          </div>
        </motion.div>

        {/* Right Section - Login Form */}
        <motion.div
          className="login-right"
          initial={{ opacity: 0, x: 50 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.8 }}
        >
          <div className="glass-card">
            {isDemo && (
              <div
                style={{
                  background: 'rgba(246,201,14,0.12)',
                  border: '1px solid rgba(246,201,14,0.4)',
                  borderRadius: 10,
                  padding: '10px 14px',
                  marginBottom: 16,
                  fontSize: '0.85rem',
                  color: '#f6c90e',
                }}
              >
                <strong>Demo mode:</strong> <strong>Phone</strong> tab displays the verification code on screen (no SMS). Or sign in with <strong>Email</strong>.{' '}
                <Link to="/demo" style={{ color: '#00d9ff' }}>
                  Share links
                </Link>
              </div>
            )}
            <div className="login-header">
              <h2>Welcome Back</h2>
              <p>Monitor your loved ones 24/7</p>
            </div>

            {/* Tab Switcher */}
            <div className="auth-tabs">
              <button
                type="button"
                className={`tab ${activeTab === 'phone' ? 'active' : ''}`}
                onClick={() => {
                  setActiveTab('phone');
                  setStep('input');
                  setDemoOtp('');
                  setFormData((prev) => ({ ...prev, otp: '' }));
                }}
              >
                <FiPhone /> Phone OTP
              </button>
              <button
                type="button"
                className={`tab ${activeTab === 'email' ? 'active' : ''}`}
                onClick={() => setActiveTab('email')}
              >
                <FiMail /> Email
              </button>
            </div>

            {/* Phone OTP Login */}
            {activeTab === 'phone' && (
              <motion.form
                onSubmit={step === 'input' ? handleSendOTP : handleVerifyOTP}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
              >
                {step === 'input' && (
                  <>
                    <p className="demo-otp-hint">
                      {isDemo
                        ? 'Demo mode: SMS is not sent. Your 6-digit code will appear on screen.'
                        : 'Enter your phone number to receive a 6-digit verification code.'}
                    </p>
                    <div className="input-group">
                      <label htmlFor="login-phone">Phone Number</label>
                      <input
                        id="login-phone"
                        type="tel"
                        name="phoneNumber"
                        autoComplete="tel"
                        placeholder="+91 9876543210"
                        value={formData.phoneNumber}
                        onChange={handleChange}
                        disabled={loading}
                      />
                    </div>
                    <button type="submit" className="btn-primary" disabled={loading}>
                      {loading ? 'Generating...' : 'Get verification code'}
                      <FiArrowRight />
                    </button>
                  </>
                )}

                {step === 'otp' && (
                  <div className="otp-section">
                    {demoOtp ? (
                      <div className="demo-otp-box">
                        <p className="demo-otp-label">Your verification code</p>
                        <p className="demo-otp-note">
                          SMS is not sent to {formData.phoneNumber}. Use this demo code (valid {otpExpiresMin} min).
                        </p>
                        <div className="demo-otp-code">{demoOtp}</div>
                        <div className="demo-otp-actions">
                          <button type="button" className="btn-demo-fill" onClick={fillDemoOtp}>
                            Use this code
                          </button>
                          <button type="button" className="btn-demo-copy" onClick={copyDemoOtp}>
                            Copy
                          </button>
                        </div>
                      </div>
                    ) : (
                      <p className="otp-text">Enter the code for {formData.phoneNumber}</p>
                    )}
                    <div className="input-group">
                      <label htmlFor="login-otp">Enter verification code (6 digits)</label>
                      <input
                        id="login-otp"
                        type="text"
                        name="otp"
                        autoComplete="one-time-code"
                        placeholder="000000"
                        maxLength="6"
                        inputMode="numeric"
                        value={formData.otp}
                        onChange={handleChange}
                        disabled={loading}
                        className="otp-input"
                      />
                    </div>
                    <button type="submit" className="btn-primary" disabled={loading}>
                      {loading ? 'Verifying...' : 'Verify & sign in'}
                      <FiArrowRight />
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={(e) => handleSendOTP(e)}
                      disabled={loading}
                    >
                      Resend code
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => {
                        setStep('input');
                        setDemoOtp('');
                        setFormData((prev) => ({ ...prev, otp: '' }));
                      }}
                    >
                      Change phone number
                    </button>
                  </div>
                )}
              </motion.form>
            )}

            {/* Email Login */}
            {activeTab === 'email' && (
              <motion.form
                onSubmit={handleEmailLogin}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
              >
                <div className="input-group">
                  <label htmlFor="login-email">Email Address</label>
                  <input
                    id="login-email"
                    type="email"
                    name="email"
                    autoComplete="email"
                    placeholder="guardian@example.com"
                    value={formData.email}
                    onChange={handleChange}
                    disabled={loading}
                  />
                </div>
                <div className="input-group">
                  <label htmlFor="login-password">Password</label>
                  <input
                    id="login-password"
                    type="password"
                    name="password"
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    value={formData.password}
                    onChange={handleChange}
                    disabled={loading}
                  />
                </div>
                <button type="submit" className="btn-primary" disabled={loading}>
                  {loading ? 'Signing in...' : 'Sign In'}
                  <FiArrowRight />
                </button>
              </motion.form>
            )}

            {/* Divider */}
            <div className="divider">
              <span>New to {APP_NAME}?</span>
            </div>

            {/* Register Link */}
            <Link to="/register" className="btn-secondary-link">
              Create Guardian Account
              <FiArrowRight />
            </Link>

            {/* Footer */}
            <div className="login-footer">
              <p>Prototype demo for {APP_NAME} - not for clinical use</p>
              <p style={{ marginTop: 8 }}>
                <Link to="/demo" style={{ color: '#00d9ff' }}>
                  Hackathon: copy share links
                </Link>
              </p>
            </div>
          </div>
        </motion.div>
      </div>

      {/* Admin Dispatch Login Overlay */}
      {showAdminPrompt && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.9)',
            zIndex: 9999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <form
            onSubmit={handleAdminOverride}
            style={{
              background: '#0a0e27',
              padding: '30px',
              borderRadius: '16px',
              border: '2px solid #ff4d6d',
              textAlign: 'center',
              width: '320px',
              maxWidth: '92vw',
            }}
          >
            <h3 style={{ color: '#ff4d6d', margin: '0 0 8px', letterSpacing: '2px' }}>
              RESTRICTED ACCESS
            </h3>
            <p style={{ color: '#a0aec0', fontSize: '0.82rem', margin: '0 0 18px' }}>
              Enter the dispatch admin access code
            </p>
            <input
              type="password"
              autoFocus
              autoComplete="off"
              placeholder="Access Code"
              value={adminCode}
              onChange={(e) => setAdminCode(e.target.value)}
              disabled={adminLoading}
              style={{
                width: '100%',
                padding: '12px',
                background: 'rgba(255,77,109,0.1)',
                border: '1px solid #ff4d6d',
                color: 'white',
                textAlign: 'center',
                borderRadius: '8px',
                marginBottom: '20px',
                letterSpacing: '4px',
                boxSizing: 'border-box',
              }}
            />
            <div style={{ display: 'flex', gap: '10px' }}>
              <button
                type="button"
                onClick={() => {
                  setShowAdminPrompt(false);
                  setAdminCode('');
                }}
                disabled={adminLoading}
                style={{
                  flex: 1,
                  padding: '10px',
                  background: 'transparent',
                  color: 'white',
                  border: '1px solid rgba(255,255,255,0.2)',
                  borderRadius: '8px',
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={adminLoading}
                style={{
                  flex: 1,
                  padding: '10px',
                  background: '#ff4d6d',
                  color: 'white',
                  border: 'none',
                  borderRadius: '8px',
                  cursor: 'pointer',
                  fontWeight: 'bold',
                }}
              >
                {adminLoading ? 'Checking...' : 'Authorize'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
