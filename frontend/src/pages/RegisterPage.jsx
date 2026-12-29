import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  FiUser,
  FiPhone,
  FiMail,
  FiLock,
  FiArrowLeft,
  FiArrowRight,
  FiCalendar,
  FiMapPin,
} from 'react-icons/fi';
import { Link, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import ParticleBackground from '../components/ParticleBackground';
import { apiRequest, APP_NAME, APP_TAGLINE } from '../config';
import '../styles/register.css';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function RegisterPage() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [step, setStep] = useState(1);
  const [agreedToTerms, setAgreedToTerms] = useState(false);
  const [formData, setFormData] = useState({
    fullName: '',
    phoneNumber: '',
    email: '',
    password: '',
    confirmPassword: '',
    dateOfBirth: '',
    address: '',
  });

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleNextStep = () => {
    if (step === 1) {
      const fullName = formData.fullName.trim();
      const phoneDigits = formData.phoneNumber.replace(/\D/g, '');
      if (fullName.length < 2) {
        toast.error('Please enter your full name');
        return;
      }
      if (phoneDigits.length < 10 || phoneDigits.length > 15) {
        toast.error('Please enter a valid phone number (10–15 digits)');
        return;
      }
      setStep(2);
    } else if (step === 2) {
      const email = formData.email.trim();
      if (!email || !formData.password || !formData.confirmPassword) {
        toast.error('Please fill all required fields');
        return;
      }
      if (!EMAIL_RE.test(email)) {
        toast.error('Please enter a valid email address');
        return;
      }
      if (formData.password.length < 6) {
        toast.error('Password must be at least 6 characters');
        return;
      }
      if (formData.password !== formData.confirmPassword) {
        toast.error('Passwords do not match');
        return;
      }
      setStep(3);
    }
  };

  const handlePrevStep = () => {
    setStep((prev) => Math.max(1, prev - 1));
  };

  const handleRegister = async () => {
    const address = formData.address.trim();
    if (!address) {
      toast.error('Please enter your address');
      return;
    }
    if (!agreedToTerms) {
      toast.error('Please agree to the Terms of Service and Privacy Policy');
      return;
    }

    setLoading(true);
    try {
      const { ok, data } = await apiRequest('/auth/register', {
        method: 'POST',
        body: {
          fullName: formData.fullName.trim(),
          phoneNumber: formData.phoneNumber.trim(),
          email: formData.email.trim(),
          password: formData.password,
          dateOfBirth: formData.dateOfBirth || null,
          address,
        },
      });

      if (ok && data?.success) {
        toast.success('Registration successful! Redirecting to login...');
        setTimeout(() => {
          navigate('/');
        }, 1200);
      } else {
        toast.error(data?.message || 'Registration failed');
      }
    } catch (_) {
      toast.error('Unable to reach server. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (step < 3) {
      handleNextStep();
    } else {
      handleRegister();
    }
  };

  return (
    <div className="register-container">
      <ParticleBackground />

      <motion.div
        className="register-card"
        initial={{ opacity: 0, scale: 0.94 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.45 }}
      >
        {/* Header */}
        <div className="register-header">
          <Link to="/" className="back-button">
            <FiArrowLeft /> Back to Login
          </Link>
          <div className="header-content">
            <h1>{APP_NAME}</h1>
            <p>{APP_TAGLINE}</p>
            <p style={{ marginTop: 8, fontSize: '0.9rem', opacity: 0.85 }}>
              Create your guardian account
            </p>
          </div>
        </div>

        {/* Progress Steps */}
        <div className="progress-steps">
          <div className={`step ${step >= 1 ? 'active' : ''}`}>
            <div className="step-number">1</div>
            <span>Basic Info</span>
          </div>
          <div className={`step-line ${step >= 2 ? 'active' : ''}`} />
          <div className={`step ${step >= 2 ? 'active' : ''}`}>
            <div className="step-number">2</div>
            <span>Credentials</span>
          </div>
          <div className={`step-line ${step >= 3 ? 'active' : ''}`} />
          <div className={`step ${step >= 3 ? 'active' : ''}`}>
            <div className="step-number">3</div>
            <span>Address</span>
          </div>
        </div>

        {/* Form */}
        <form className="register-form" onSubmit={handleSubmit} noValidate>
          {/* Step 1: Basic Information */}
          {step === 1 && (
            <motion.div
              className="form-step"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
            >
              <div className="form-group">
                <label htmlFor="reg-fullname">Full Name *</label>
                <div className="input-wrapper">
                  <FiUser className="input-icon" />
                  <input
                    id="reg-fullname"
                    type="text"
                    name="fullName"
                    autoComplete="name"
                    placeholder="John Doe"
                    value={formData.fullName}
                    onChange={handleChange}
                    disabled={loading}
                  />
                </div>
              </div>

              <div className="form-group">
                <label htmlFor="reg-phone">Phone Number *</label>
                <div className="input-wrapper">
                  <FiPhone className="input-icon" />
                  <input
                    id="reg-phone"
                    type="tel"
                    name="phoneNumber"
                    autoComplete="tel"
                    placeholder="+91 9876543210"
                    value={formData.phoneNumber}
                    onChange={handleChange}
                    disabled={loading}
                  />
                </div>
              </div>
            </motion.div>
          )}

          {/* Step 2: Credentials */}
          {step === 2 && (
            <motion.div
              className="form-step"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
            >
              <div className="form-group">
                <label htmlFor="reg-email">Email Address *</label>
                <div className="input-wrapper">
                  <FiMail className="input-icon" />
                  <input
                    id="reg-email"
                    type="email"
                    name="email"
                    autoComplete="email"
                    placeholder="guardian@example.com"
                    value={formData.email}
                    onChange={handleChange}
                    disabled={loading}
                  />
                </div>
              </div>

              <div className="form-group">
                <label htmlFor="reg-password">Password *</label>
                <div className="input-wrapper">
                  <FiLock className="input-icon" />
                  <input
                    id="reg-password"
                    type="password"
                    name="password"
                    autoComplete="new-password"
                    placeholder="At least 6 characters"
                    value={formData.password}
                    onChange={handleChange}
                    disabled={loading}
                  />
                </div>
              </div>

              <div className="form-group">
                <label htmlFor="reg-confirm-password">Confirm Password *</label>
                <div className="input-wrapper">
                  <FiLock className="input-icon" />
                  <input
                    id="reg-confirm-password"
                    type="password"
                    name="confirmPassword"
                    autoComplete="new-password"
                    placeholder="Re-enter your password"
                    value={formData.confirmPassword}
                    onChange={handleChange}
                    disabled={loading}
                  />
                </div>
              </div>
            </motion.div>
          )}

          {/* Step 3: Address */}
          {step === 3 && (
            <motion.div
              className="form-step"
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
            >
              <div className="form-group">
                <label htmlFor="reg-dob">Date of Birth (Optional)</label>
                <div className="input-wrapper">
                  <FiCalendar className="input-icon" />
                  <input
                    id="reg-dob"
                    type="date"
                    name="dateOfBirth"
                    autoComplete="bday"
                    value={formData.dateOfBirth}
                    onChange={handleChange}
                    disabled={loading}
                  />
                </div>
              </div>

              <div className="form-group">
                <label htmlFor="reg-address">Address *</label>
                <div className="input-wrapper input-wrapper--textarea">
                  <FiMapPin className="input-icon" />
                  <textarea
                    id="reg-address"
                    name="address"
                    autoComplete="street-address"
                    placeholder="Enter your full address"
                    value={formData.address}
                    onChange={handleChange}
                    disabled={loading}
                    rows="3"
                  />
                </div>
              </div>

              <div className="privacy-notice">
                <input
                  type="checkbox"
                  id="privacy"
                  checked={agreedToTerms}
                  onChange={(e) => setAgreedToTerms(e.target.checked)}
                  disabled={loading}
                />
                <label htmlFor="privacy">
                  I agree to the Terms of Service and Privacy Policy (prototype demo, not for clinical use)
                </label>
              </div>
            </motion.div>
          )}

          {/* Navigation Buttons */}
          <div className={`form-navigation ${step === 1 ? 'form-navigation--single' : ''}`}>
            {step > 1 && (
              <button
                type="button"
                className="btn-back"
                onClick={handlePrevStep}
                disabled={loading}
              >
                <FiArrowLeft /> Back
              </button>
            )}

            {step < 3 ? (
              <button type="submit" className="btn-next" disabled={loading}>
                Next <FiArrowRight />
              </button>
            ) : (
              <button type="submit" className="btn-register" disabled={loading}>
                {loading ? 'Creating Account...' : 'Create Account'}
                <FiArrowRight />
              </button>
            )}
          </div>
        </form>

        {/* Footer */}
        <div className="register-footer">
          <p>
            Already have an account?{' '}
            <Link to="/" className="link">
              Sign in here
            </Link>
          </p>
        </div>
      </motion.div>
    </div>
  );
}
