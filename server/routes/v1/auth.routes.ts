import { Router } from "express";
import { 
  register,
  login, 
  demoLogin,
  syncOrbitSession,
  refreshSession, 
  logout, 
  getProfile, 
  getCsrfToken,
  getGoogleAuthUrl,
  handleGoogleCallback,
  deleteUserAccountGdpr
} from "../../controllers/auth.controller.js";
import { authenticateToken } from "../../middlewares/auth.middleware.js";
import { requireTenant } from "../../middlewares/tenant.middleware.js";
import { validateRequest } from "../../middlewares/validate.middleware.js";
import { strictRateLimiter } from "../../middlewares/rateLimit.middleware.js";
import { demoLoginSchema, loginSchema, registerSchema } from "../../schemas/auth.schema.js";

const router = Router();

// Endpoint pour obtenir un token CSRF initial
router.get("/csrf-token", getCsrfToken);

// Google OAuth 2.0 & API Gmail authentication flows
router.get("/google/url", getGoogleAuthUrl);
router.get("/google/callback", handleGoogleCallback);

// Inscription souveraine directe
router.post("/register", strictRateLimiter, validateRequest({ body: registerSchema }), register);

// Session Démo sandboxée persistée (débloque Cockpit + Orbit)
router.post("/demo", strictRateLimiter, validateRequest({ body: demoLoginSchema }), demoLogin);

// Synchronisation vérifiée Orbit -> ERP v1
router.post("/sync-orbit", strictRateLimiter, syncOrbitSession);

// Routes publiques d'authentification blindées par Rate-Limiter strict (anti-brute force) et validation Zod
router.post("/login", strictRateLimiter, validateRequest({ body: loginSchema }), login);
router.post("/refresh", strictRateLimiter, refreshSession);
router.post("/logout", logout);

// Route protégée : chaîne complète auth -> tenant
router.get("/me", authenticateToken, requireTenant, getProfile);

// RGPD Article 17 : Droit à l'effacement / Droit à l'oubli
router.delete("/me", authenticateToken, requireTenant, deleteUserAccountGdpr);
router.delete("/users/:id", authenticateToken, requireTenant, deleteUserAccountGdpr);

export default router;
