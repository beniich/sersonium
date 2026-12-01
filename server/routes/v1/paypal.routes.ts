import { Router } from "express";
import { 
  getPayPalPublicConfig, 
  createSubscriptionOrder, 
  captureSubscriptionOrder, 
  handlePayPalWebhook 
} from "../../controllers/paypal.controller.js";
import { authenticateToken } from "../../middlewares/auth.middleware.js";
import { requireTenant } from "../../middlewares/tenant.middleware.js";
import { csrfProtection } from "../../middlewares/csrf.middleware.js";

const router = Router();

// Configuration publique (Client ID, mode, devise pour init SDK)
router.get("/config", getPayPalPublicConfig);

// Création d'un ordre de paiement PayPal (authentifié + tenant)
router.post("/create-order", authenticateToken, requireTenant, csrfProtection, createSubscriptionOrder);

// Capture et confirmation de paiement (authentifié + tenant)
router.post("/capture-order", authenticateToken, requireTenant, csrfProtection, captureSubscriptionOrder);

// Réception du Webhook PayPal (asynchrone, validé par signature PayPal)
// Délègue automatiquement vers Orbit si le tenant/abonnement appartient à Orbit
router.post("/webhook", async (req, res, next) => {
  try {
    const resData = req.body?.resource ?? {};
    const customId = typeof resData.custom_id === "string" ? resData.custom_id.trim() : "";
    const subId =
      typeof resData.id === "string"
        ? resData.id.trim()
        : typeof resData.billing_agreement_id === "string"
          ? resData.billing_agreement_id.trim()
          : "";

    if (customId.startsWith("org-") || subId) {
      const { loadStore } = await import("../../orbit/store.js");
      const orbitStore = await loadStore();
      const isOrbitTenant =
        (customId && orbitStore.organizations.some((o) => o.id === customId)) ||
        (subId && orbitStore.organizations.some((o) => o.paypalSubscriptionId === subId));
      if (isOrbitTenant || customId.startsWith("org-")) {
        const { unifiedPayPalWebhookHandler } = await import("../../orbit/routes/paypal.js");
        return unifiedPayPalWebhookHandler(req, res, next);
      }
    }
    return handlePayPalWebhook(req, res);
  } catch (err) {
    return next(err);
  }
});

export default router;
