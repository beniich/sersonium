# Security Policy

## Reporting a Vulnerability

If you discover a security vulnerability in **SENSORIUM**, please **do not open a public issue**.

Report it privately via GitHub Security Advisories (`Security` -> `Advisories` -> `Report a vulnerability`) or directly to the repository maintainers (`beniichadam@gmail.com`).

## Secret Management

- Never commit `.env`, `.env.local`, `.env.production`, private keys (`*.pem`, `id_rsa`), or service account credentials (`*service-account*.json`).
- All runtime secrets (`JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `CSRF_SECRET`, `ENCRYPTION_KEY`, `PAYPAL_CLIENT_SECRET`, `GEMINI_API_KEY`) must be injected via server `.env` or GitHub Actions Secrets.
- Restrict `VITE_GOOGLE_MAPS_API_KEY` by HTTP referrer in Google Cloud Console.
