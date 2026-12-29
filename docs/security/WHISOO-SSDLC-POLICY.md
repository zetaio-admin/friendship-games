# Whisoo — Secure Software Development Lifecycle (SSDLC) Policy

**Document Version:** 1.0  
**Effective Date:** December 29, 2026  
**Scope:** Whisoo Web Application (`whisoo.com`, `play.whisoo.com`), Realtime Game Server, Google Meet Add-on, and Zoom App Integration  
**Security Contact:** `hello@whisoo.com` · `https://whisoo.com/support` (5-business-day triage SLA)

---

## 1. Purpose
This policy defines the security engineering practices applied across the Whisoo software lifecycle — from design and coding through automated verification, deployment, and incident response — to protect users, minimize data exposure, and ensure platform integrity across web and video-meeting integrations.

## 2. Architecture & Privacy-by-Design Principles
- **Zero-Account & Data Minimization:** Guests join games without creating accounts. Whisoo does not request or store Zoom or Google user profiles, OAuth access/refresh tokens, recordings, chat logs, or calendar data. Active Zoom meeting-to-room bindings store only a non-reversible SHA-256 hash of `meetingUUID` with automatic deletion on session close or 6-hour expiration.
- **Transport & Framing Security:** All HTTP and WebSocket (`WSS`) traffic uses TLS 1.2/1.3 via Cloudflare and Caddy with `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and strict `Content-Security-Policy` (`frame-ancestors` restricted to authorized meeting hosts; administrative endpoints strictly `frame-ancestors 'none'`).
- **Cryptographic Verification:** Zoom `x-zoom-app-context` headers are authenticated and decrypted server-side via AES-256-GCM; webhook signatures are validated with constant-time `crypto.timingSafeEqual` HMAC-SHA256.

## 3. Branching, Code Review & Change Control
- **Two-Track Release Workflow:** New features and platform integrations are developed on dedicated feature branches (e.g., `feat/meeting-plugins`) and deployed first to an isolated Staging environment (`staging.whisoo.com`) with separate credentials and databases before promotion to Production (`main`).
- **Tagged Production Releases:** Every production deployment is version-tagged (`0.0.2.<commit>`) from `main` after automated test and security checks pass; major milestones are archived on `release/*` branches for instant rollback.

## 4. Automated Testing, SAST & Dependency Governance
- **Static Analysis (SAST) & SCA:** Every push, pull request, and weekly scheduled run executes GitHub Actions CI (`.github/workflows/security.yml`) running:
  1. `npm audit --audit-level=high` (Software Composition Analysis across all production and development dependencies);
  2. `npm run security:scan` (custom OWASP/CWE static scanner checking dynamic code execution, command injection, hardcoded secrets, SQL interpolation, weak crypto, TLS validation, and security headers);
  3. **Semgrep SAST** (`p/javascript`, `p/owasp-top-ten`, `p/secrets`);
  4. Full automated test suite (`npm test`, 339+ tests covering game engines, auth isolation, CSP/OWASP headers, billing webhooks, and Zoom/Meet protocol handlers).
- **Lean Dependency Surface:** Production runtime is intentionally limited to minimal, actively maintained packages (`express`, `socket.io`, `qrcode`) with lockfile pinning (`npm ci`).

## 5. Secrets Management & Infrastructure Hardening
- **Secret Isolation:** Production and staging secrets (`ZOOM_CLIENT_SECRET`, `ZOOM_WEBHOOK_SECRET_TOKEN`, `RESEND_API_KEY`, admin keys) are stored strictly in root-owned server environment files (`/etc/friendship-games/env`), excluded from version control (`.gitignore`), and never bundled into client assets.
- **Backups & Availability:** Hosted on Hetzner Cloud (EU) using SQLite WAL mode with automated, SigV4-signed, encrypted snapshots backed up to Cloudflare R2 (14-day retention rotation).

## 6. Vulnerability Management & Incident Response
- **Reporting & Triage:** Vulnerability reports and security inquiries sent to `hello@whisoo.com` are acknowledged and triaged within **5 business days**.
- **Remediation Targets:** Critical/High security findings block release gates in CI and are prioritized for immediate patching; compromised credentials, host keys, or Zoom tokens can be rotated immediately without application downtime.
- **Annual Review:** This SSDLC policy and its automated CI security gates are reviewed at least annually or upon major architectural changes.
