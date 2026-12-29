import React, { useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import Dashboard from './pages/Dashboard';
import PatientPage from './pages/PatientPage';
import AdminDashboard from './pages/AdminDashboard';
import DemoPage from './pages/DemoPage';
import BandMode from './pages/BandMode';
import { APP_TITLE } from './config';
import './styles/globals.css';

function RequireGuardian({ children }) {
  const token = typeof window !== 'undefined' ? localStorage.getItem('token') : null;
  if (!token) {
    return <Navigate to="/" replace />;
  }
  return children;
}

function App() {
  useEffect(() => {
    document.title = APP_TITLE;
  }, []);

  return (
    <Router>
      <Toaster
        position="top-right"
        toastOptions={{
          style: {
            background: '#161b33',
            color: '#f1f5f9',
            border: '1px solid rgba(0, 217, 255, 0.25)',
          },
        }}
      />
      <Routes>
        <Route path="/" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route
          path="/dashboard"
          element={
            <RequireGuardian>
              <Dashboard />
            </RequireGuardian>
          }
        />
        <Route path="/admin" element={<AdminDashboard />} />
        <Route path="/patient" element={<PatientPage />} />
        <Route path="/demo" element={<DemoPage />} />
        <Route path="/band" element={<BandMode />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Router>
  );
}

export default App;
