# Surakhsa Core

**Smart Healthcare Emergency Monitoring System** (v1.1.0)

A full-stack prototype for real-time patient vital monitoring, multi-sensor fall detection, privacy-first GPS emergency tracking, guardian-patient messaging, and a centralized dispatch view.

> **Disclaimer:** Surakhsa Core is a prototype/hackathon demonstration project. It is **not** a certified medical device and must not be used for clinical diagnosis, treatment, or real emergency response.

## Features

- **Guardian Authentication**
  - Email + password login (`bcryptjs` password hashing + JWT sessions)
  - Phone OTP login with constant-time verification, TTL, cooldown, and attempt limits (demo mode shows the 6-digit code on screen; optional Twilio SMS when `SHOW_DEMO_OTP=false`)
- **Guardian Dashboard (`/dashboard`)**
  - Protected by JWT bearer authentication
  - Real patient management CRUD persisted on the server (`/api/patients`)
  - Live vitals polling for owned devices (`/api/vitals/:deviceId`) with clear **Demo Preview** fallback when no device is actively streaming
  - Privacy-first GPS map (OpenStreetMap embed unlocked only when an active fall/emergency includes coordinates)
  - Persistent guardian-patient messaging (`/api/messages`)
  - Real-time emergency alerts polling (`/api/emergency`) with one-click resolution (`POST /api/emergency/:id/resolve`)
  - Editable guardian profile persisted via `PUT /api/auth/profile`
- **Patient Sensor Companion (`/patient`)**
  - Uses device accelerometer, gyroscope, and orientation sensors for multi-factor fall detection (with explicit iOS/browser permission request)
  - Manual **SOS Emergency** button for testing without motion sensors
  - Live sensor monitor toggle, optional camera PPG pulse estimator, manual vitals entry, and periodic sync to `/api/vitals`
  - Privacy-first GPS: coordinates are attached only during an active emergency
- **Wearable Band Mode (`/band`)**
  - Lightweight accelerometer-only fall detection page for wearables/phones
- **Admin Dispatch Center (`/admin`)**
  - Protected by server-verified `ADMIN_ACCESS_CODE` (`POST /api/auth/admin-login` returning an admin JWT)
  - Global view of active/resolved emergencies, online devices, live dispatch map, and alert resolution
- **Demo Hub (`/demo`)**
  - Shareable links across laptop & phone plus quick 2-device test instructions

## Tech Stack

- **Backend:** Node.js >= 18, Express 4, JWT (`jsonwebtoken`), `bcryptjs`, optional `twilio`
- **Persistence:** Atomic JSON file store in `data/` (`store.js`) — no external database required
- **Frontend:** React 18, React Router 6, Framer Motion, React Icons, React Hot Toast
- **Testing:** Node built-in test runner (`node --test`)

## Routes

| Route | Purpose |
|-------|---------|
| `/` | Guardian login (Email or Phone OTP) |
| `/register` | Multi-step guardian registration |
| `/dashboard` | Protected guardian dashboard |
| `/patient` | Patient phone sensors, vitals sync, and manual SOS |
| `/band` | Lightweight wearable band fall detector |
| `/admin` | Admin dispatch center (requires `ADMIN_ACCESS_CODE`) |
| `/demo` | Shareable demo links & setup guide |

## Quick Start (Local Development)

1. **Install dependencies** (also installs `frontend/` via `postinstall`):
   ```bash
   npm install
   ```
2. **Configure environment** (optional for local dev; defaults work out of the box):
   ```bash
   cp .env.example .env
   ```
3. **Start backend + frontend**:
   ```bash
   npm run dev
   ```
   - Backend API: `http://localhost:5001` (`http://localhost:5001/api/health`)
   - Frontend: `http://localhost:3000` (proxied to `5001`)

## Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Run backend (`nodemon`) and React dev server concurrently |
| `npm run server` | Run backend only with `nodemon` |
| `npm run client` | Run frontend dev server only |
| `npm run build` | Build React app into `frontend/build` |
| `npm start` | Start Express server (`server.js`) |
| `npm test` | Run backend API integration tests (`tests/api.test.js`) |
| `npm run lint` | Run ESLint on `frontend/src` with `--max-warnings=0` |

## API Endpoints

### Public / Device Endpoints

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/api/health` | Health check and version info |
| `POST` | `/api/auth/register` | Register a guardian account |
| `POST` | `/api/auth/login` | Email + password login (returns JWT) |
| `POST` | `/api/auth/send-otp` | Generate 6-digit phone OTP |
| `POST` | `/api/auth/verify-otp` | Verify phone OTP (returns JWT) |
| `POST` | `/api/auth/admin-login` | Verify `ADMIN_ACCESS_CODE` (returns admin JWT) |
| `POST` | `/api/auth/logout` | Logout acknowledgment |
| `POST` | `/api/vitals` | Device vitals ingestion (validated bounds) |
| `POST` | `/api/emergency` | Log a fall or manual SOS emergency |

### Authenticated Endpoints (`Authorization: Bearer <token>`)

| Method | Path | Role | Description |
|--------|------|------|-------------|
| `GET` | `/api/auth/profile` | Guardian / Admin | Fetch profile |
| `PUT` | `/api/auth/profile` | Guardian | Update `fullName`, `dateOfBirth`, `address` |
| `GET` | `/api/patients` | Guardian | List guardian's registered patients |
| `POST` | `/api/patients` | Guardian | Register a patient + Device ID |
| `PUT` | `/api/patients/:id` | Guardian | Update a patient |
| `DELETE` | `/api/patients/:id` | Guardian | Remove a patient |
| `GET` | `/api/vitals` | Admin | List all online devices globally |
| `GET` | `/api/vitals/:deviceId` | Guardian (owner) / Admin | Get latest vitals for a device |
| `GET` | `/api/emergency` | Guardian (owned) / Admin | List emergencies (`?activeOnly=true` optional) |
| `POST` | `/api/emergency/:id/resolve` | Guardian (owner) / Admin | Resolve an emergency |
| `GET` | `/api/messages` | Guardian | List messages (`?patient=...` optional) |
| `POST` | `/api/messages` | Guardian | Store a message |

## Security Notes

- `JWT_SECRET` is required in production (`NODE_ENV=production`).
- Security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, and `HSTS` in production).
- In-memory sliding-window rate limits on `/api/auth`, `/api/vitals`, and `/api/emergency`.
- Constant-time comparisons (`crypto.timingSafeEqual`) for OTPs and the admin access code.
- Atomic JSON writes (`tmp` file + rename) prevent torn writes in `data/`.
- `data/*.json` is gitignored so runtime/test records are never committed.

## Deployment

See [DEPLOY.md](./DEPLOY.md) for Render Blueprint deployment and production configuration.
