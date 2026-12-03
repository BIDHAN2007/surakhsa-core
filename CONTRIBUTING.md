# Contributing to Surakhsa Core

Thanks for your interest in improving Surakhsa Core. This project monitors
real people's health, so correctness and safety come first.

## Getting started

1. Fork the repository and clone your fork.
2. `npm install` (installs backend and frontend dependencies).
3. Copy `.env.example` to `.env` and set a local `JWT_SECRET`.
4. `npm run dev` to run the API (5001) and dashboard (3000).
5. Run `npm run lint` before pushing - it must pass, as does CI.

## How to contribute

1. Open an issue describing the bug or feature before you start work.
2. Create a branch: `git checkout -b feat/my-change`.
3. Make your change with tests or manual verification steps described in the PR.
4. Run `npm run lint` and make sure the app still boots (`node server.js`).
5. Open a pull request against `main` using the PR template.

## Guidelines

- Keep pull requests small and focused on one concern.
- Do not commit `.env` files, data files, secrets, or build output.
- Follow the existing code style (CommonJS on the backend, plain JS in `frontend/src`).
- Any change touching authentication, OTP, or vitals ingestion must describe the
  security implications in the PR description.
- Breaking API changes need a note in the PR and an update to the README API table.

## Reporting bugs or security issues

Use GitHub issues for bugs. For security vulnerabilities, follow
[SECURITY.md](SECURITY.md) instead of opening a public issue.
