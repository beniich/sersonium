import admin from 'firebase-admin';
import { signAccessToken, signRefreshToken } from '../config/jwt.js';
import { rawPrisma as prisma } from '../db/prisma.js';
import { UserPayload, RoleType, SubscriptionTierType } from '../types/auth.js';
import { verifyGoogleIdentity } from '../orbit/services/googleAuthVerify.js';
import { verifyAccessToken as verifyOrbitAccessToken } from '../orbit/services/jwt.js';
import { loadStore as loadOrbitStore } from '../orbit/store.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Initialize Firebase Admin (requires serviceAccountKey.json or FIREBASE_* env vars)
let firebaseAdminReady = false;
try {
  const existingApps = admin.apps ?? [];
  if (existingApps.length === 0) {
    const serviceAccountPath = path.resolve(__dirname, '../../config/firebase-service-account.json');
    if (fs.existsSync(serviceAccountPath)) {
      admin.initializeApp({
        credential: admin.credential.cert(serviceAccountPath),
      });
      firebaseAdminReady = true;
    } else if (process.env.FIREBASE_PROJECT_ID && process.env.FIREBASE_PRIVATE_KEY && process.env.FIREBASE_CLIENT_EMAIL) {
      admin.initializeApp({
        credential: admin.credential.cert({
          projectId: process.env.FIREBASE_PROJECT_ID,
          privateKey: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n'),
          clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
        }),
      });
      firebaseAdminReady = true;
    } else {
      console.warn("[Firebase Admin] No credentials found — verification uses Google Identity Toolkit API.");
    }
  } else {
    firebaseAdminReady = true;
  }
} catch (error) {
  console.warn("[Firebase Admin] Initialization skipped:", (error as Error).message);
}

function mapOrgPlanToTier(plan?: string | null): SubscriptionTierType {
  const upper = String(plan || "FREE").toUpperCase();
  if (upper === "ENTERPRISE") return "enterprise";
  if (upper === "PRO" || upper === "PASS") return "pro";
  if (upper === "SILVER" || upper === "STARTER" || upper === "FREE_MONTHLY") return "silver";
  return "free";
}

export class AuthService {
  /**
   * Provisionne ou récupère un utilisateur Google/Firebase en base PostgreSQL.
   * Les nouveaux comptes Google reçoivent automatiquement un Pass Découverte 10 jours actif
   * afin de pouvoir accéder immédiatement à l'application et tester le Cockpit.
   */
  private async upsertGoogleUserSession(identity: {
    uid: string;
    email: string;
    name?: string;
  }) {
    const normalizedEmail = identity.email.trim().toLowerCase();
    const firebaseUid = identity.uid;
    const displayName = identity.name?.trim() || normalizedEmail.split("@")[0] || "Utilisateur Google";

    let targetUser = await prisma.user.findUnique({
      where: { firebaseUid },
      include: { organization: true },
    });

    if (!targetUser) {
      targetUser = await prisma.user.findUnique({
        where: { email: normalizedEmail },
        include: { organization: true },
      });

      if (targetUser) {
        targetUser = await prisma.user.update({
          where: { id: targetUser.id },
          data: {
            firebaseUid,
            name: targetUser.name || displayName,
            lastLoginAt: new Date(),
          },
          include: { organization: true },
        });
      }
    } else {
      targetUser = await prisma.user.update({
        where: { id: targetUser.id },
        data: { lastLoginAt: new Date() },
        include: { organization: true },
      });
    }

    if (!targetUser) {
      // Auto-provisioning d'un nouveau compte Google avec Pass Découverte 10 jours actif
      const orgName = `${displayName}'s Workspace`;
      const slug = `${orgName.toLowerCase().replace(/[^a-z0-9]/g, "-")}-${Date.now().toString(36)}`;
      const trialExpiresAt = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000);

      targetUser = await prisma.$transaction(async (tx) => {
        const newOrg = await tx.organization.create({
          data: {
            name: orgName,
            slug,
            plan: "PASS",
            subscriptionStatus: "trialing",
            subscriptionCycle: "monthly",
            subscriptionExpiresAt: trialExpiresAt,
          },
        });

        const createdUser = await tx.user.create({
          data: {
            firebaseUid,
            email: normalizedEmail,
            name: displayName,
            role: "admin",
            tenantId: newOrg.id,
            tokens: 100000,
            isActive: true,
            lastLoginAt: new Date(),
          },
          include: { organization: true },
        });

        await tx.auditLog.create({
          data: {
            tenantId: newOrg.id,
            userId: createdUser.id,
            action: "GMAIL_TRIAL_AUTO_ACTIVATED",
            resource: "Organization",
            resourceId: newOrg.id,
            details: JSON.stringify({
              email: normalizedEmail,
              plan: "PASS",
              expiresAt: trialExpiresAt.toISOString(),
            }),
          },
        });

        return createdUser;
      });
    } else if (
      targetUser.organization &&
      String(targetUser.organization.plan || "FREE").toUpperCase() === "FREE" &&
      !targetUser.organization.subscriptionExpiresAt
    ) {
      // Migration unique des comptes Gmail précédemment provisionnés bloqués sur FREE sans essai ni facture
      const [subCount, invCount, priorTrialLog] = await Promise.all([
        prisma.subscription.count({ where: { tenantId: targetUser.tenantId } }),
        prisma.invoice.count({ where: { tenantId: targetUser.tenantId } }),
        prisma.auditLog.findFirst({
          where: {
            tenantId: targetUser.tenantId,
            action: {
              in: [
                "TRIAL_ACTIVATED",
                "TRIAL_10D_ACTIVATED",
                "GMAIL_TRIAL_AUTO_ACTIVATED",
                "SUBSCRIPTION_CANCELED",
              ],
            },
          },
        }),
      ]);

      if (subCount === 0 && invCount === 0 && !priorTrialLog) {
        const trialExpiresAt = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000);
        const updatedOrg = await prisma.organization.update({
          where: { id: targetUser.tenantId },
          data: {
            plan: "PASS",
            subscriptionStatus: "trialing",
            subscriptionCycle: "monthly",
            subscriptionExpiresAt: trialExpiresAt,
          },
        });
        targetUser = await prisma.user.update({
          where: { id: targetUser.id },
          data: { tokens: Math.max(targetUser.tokens, 100000) },
          include: { organization: true },
        });
        targetUser.organization = updatedOrg;

        await prisma.auditLog
          .create({
            data: {
              tenantId: updatedOrg.id,
              userId: targetUser.id,
              action: "GMAIL_TRIAL_AUTO_ACTIVATED",
              resource: "Organization",
              resourceId: updatedOrg.id,
              details: JSON.stringify({
                email: normalizedEmail,
                plan: "PASS",
                expiresAt: trialExpiresAt.toISOString(),
              }),
            },
          })
          .catch(() => {});
      }
    }

    const userPayload: UserPayload = {
      userId: targetUser.id,
      firebaseUid: targetUser.firebaseUid || undefined,
      email: targetUser.email,
      role: targetUser.role as RoleType,
      tenantId: targetUser.tenantId,
      organizationName: targetUser.organization.name,
      subscriptionTier: mapOrgPlanToTier(targetUser.organization.plan),
    };

    const accessToken = signAccessToken(userPayload);
    const { token: refreshToken } = signRefreshToken(userPayload);

    return {
      accessToken,
      refreshToken,
      user: userPayload,
    };
  }

  /**
   * Hybrid Login Process (Firebase ID Token et/ou Google OAuth Access Token):
   * 1. Vérifie cryptographiquement le jeton auprès de Firebase Admin ou Google Identity Toolkit
   * 2. Crée ou lie l'utilisateur dans PostgreSQL (avec Pass 10 jours si nouveau)
   * 3. Retourne une session JWT Sensorium signée
   */
  async loginWithFirebase(firebaseToken?: string, googleAccessToken?: string) {
    try {
      let uid = "";
      let email = "";
      let name = "";

      if (firebaseAdminReady && firebaseToken) {
        try {
          const decodedToken = await admin.auth().verifyIdToken(firebaseToken);
          uid = decodedToken.uid;
          email = (decodedToken.email || "").trim().toLowerCase();
          name = decodedToken.name || "";
        } catch {
          // Fallback ci-dessous vers Google Identity Toolkit / userinfo si Admin SDK rejette un format
        }
      }

      if (!email) {
        const verified = await verifyGoogleIdentity({
          firebaseIdToken: firebaseToken,
          googleAccessToken,
        });
        uid = verified.googleSub;
        email = verified.email;
        name = verified.name;
      }

      if (!uid || !email) {
        throw new Error("Identité Google invalide ou adresse email absente.");
      }

      return await this.upsertGoogleUserSession({ uid, email, name });
    } catch (error: any) {
      throw new Error(`Échec de l'authentification Google : ${error.message}`);
    }
  }

  /**
   * Connexion / provisionnement suite au callback OAuth serveur Google
   */
  async loginWithGoogleProfile(profile: {
    id: string;
    email: string;
    name?: string;
  }) {
    if (!profile?.id || !profile?.email) {
      throw new Error("Profil Google incomplet.");
    }
    return this.upsertGoogleUserSession({
      uid: `google_${profile.id}`,
      email: profile.email,
      name: profile.name,
    });
  }

  /**
   * Génère une session Démo réelle et persistée en base (Pass Démo 10 jours)
   * afin de débloquer authentiquement le Cockpit et Orbit même en mode production.
   */
  async loginWithDemoSession(requestedRole: RoleType = "admin") {
    const validRoles: RoleType[] = ["admin", "operator", "technician", "auditor", "viewer"];
    const role: RoleType = validRoles.includes(requestedRole) ? requestedRole : "admin";
    const demoEmail = `demo-${role}@demo.sensorium.local`;
    const demoSlug = "sensorium-demo-workspace";
    const trialExpiresAt = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000);

    const { user, org } = await prisma.$transaction(async (tx) => {
      let existingOrg = await tx.organization.findUnique({ where: { slug: demoSlug } });
      if (!existingOrg) {
        existingOrg = await tx.organization.create({
          data: {
            name: "SENSORIUM Demo Workspace",
            slug: demoSlug,
            plan: "ENTERPRISE",
            subscriptionStatus: "trialing",
            subscriptionCycle: "monthly",
            subscriptionExpiresAt: trialExpiresAt,
          },
        });
      } else {
        existingOrg = await tx.organization.update({
          where: { id: existingOrg.id },
          data: {
            plan: "ENTERPRISE",
            subscriptionStatus: "trialing",
            subscriptionCycle: "monthly",
            subscriptionExpiresAt: trialExpiresAt,
          },
        });
      }

      let demoUser = await tx.user.findUnique({ where: { email: demoEmail } });
      if (!demoUser) {
        demoUser = await tx.user.create({
          data: {
            email: demoEmail,
            name: `Démo ${role.charAt(0).toUpperCase() + role.slice(1)}`,
            role,
            tenantId: existingOrg.id,
            tokens: 2000000,
            isActive: true,
            lastLoginAt: new Date(),
          },
        });
      } else {
        demoUser = await tx.user.update({
          where: { id: demoUser.id },
          data: {
            role,
            tenantId: existingOrg.id,
            tokens: Math.max(demoUser.tokens, 2000000),
            isActive: true,
            lastLoginAt: new Date(),
          },
        });
      }

      return { user: demoUser, org: existingOrg };
    });

    const userPayload: UserPayload = {
      userId: user.id,
      email: user.email,
      role: user.role as RoleType,
      tenantId: org.id,
      organizationName: org.name,
      subscriptionTier: "enterprise",
    };

    const accessToken = signAccessToken(userPayload);
    const { token: refreshToken } = signRefreshToken(userPayload);

    return {
      accessToken,
      refreshToken,
      user: userPayload,
    };
  }

  /**
   * Synchronise une session Orbit vérifiée (/api/orbit-v1) vers PostgreSQL (/api/v1)
   * afin de garantir un accès unifié entre le Studio Orbit et le Cockpit ERP.
   */
  async loginWithOrbitToken(orbitAccessToken: string) {
    const decoded = verifyOrbitAccessToken(orbitAccessToken);
    if (!decoded) {
      throw new Error("Jeton de session Orbit invalide ou expiré.");
    }

    const orbitStore = await loadOrbitStore();
    const orbitOrg = orbitStore.organizations.find((o) => o.id === decoded.tenantId);
    const orbitUser = orbitStore.users.find((u) => u.id === decoded.sub && u.isActive);
    if (!orbitOrg || !orbitUser) {
      throw new Error("Organisation ou utilisateur Orbit introuvable.");
    }

    const normalizedEmail = orbitUser.email.trim().toLowerCase();
    const rawPlan = String(orbitOrg.planCode || orbitOrg.plan || "FREE").toUpperCase();
    const mappedPlan =
      rawPlan === "FREE_MONTHLY"
        ? "FREE_MONTHLY"
        : rawPlan === "ENTERPRISE"
        ? "ENTERPRISE"
        : rawPlan === "PRO"
        ? "PRO"
        : rawPlan === "PASS"
        ? "PASS"
        : "FREE";

    const orbitStatus = String(orbitOrg.subscriptionStatus || "active").toLowerCase();
    const mappedStatus =
      orbitStatus === "trialing"
        ? "trialing"
        : orbitStatus === "active"
        ? "active"
        : "inactive";

    const expiryIso = orbitOrg.trialEndsAt || orbitOrg.subscriptionExpiresAt;
    const expiryDate = expiryIso ? new Date(expiryIso) : null;
    const mappedRole: RoleType =
      orbitUser.role === "Owner" || orbitUser.role === "Admin"
        ? "admin"
        : orbitUser.role === "Operator"
        ? "operator"
        : "viewer";

    const tokenGrant =
      mappedPlan === "FREE_MONTHLY"
        ? 0
        : mappedPlan === "ENTERPRISE"
        ? 2000000
        : mappedPlan === "PRO" || mappedPlan === "PASS"
        ? 100000
        : 1000;

    let user = await prisma.user.findUnique({
      where: { email: normalizedEmail },
      include: { organization: true },
    });

    if (!user) {
      const slug = `${orbitOrg.name.toLowerCase().replace(/[^a-z0-9]/g, "-")}-${Date.now().toString(36)}`;
      user = await prisma.$transaction(async (tx) => {
        const org = await tx.organization.create({
          data: {
            name: orbitOrg.name,
            slug,
            plan: mappedPlan,
            subscriptionStatus: mappedStatus,
            subscriptionCycle: orbitOrg.subscriptionCycle || "monthly",
            subscriptionExpiresAt: expiryDate,
          },
        });

        return tx.user.create({
          data: {
            email: normalizedEmail,
            name: orbitUser.name,
            role: mappedRole,
            tenantId: org.id,
            tokens: tokenGrant,
            isActive: true,
            lastLoginAt: new Date(),
          },
          include: { organization: true },
        });
      });
    } else if (mappedPlan !== "FREE" && (mappedStatus === "active" || mappedStatus === "trialing")) {
      await prisma.organization.update({
        where: { id: user.tenantId },
        data: {
          plan: mappedPlan,
          subscriptionStatus: mappedStatus,
          subscriptionCycle: orbitOrg.subscriptionCycle || "monthly",
          ...(expiryDate ? { subscriptionExpiresAt: expiryDate } : {}),
        },
      });
      user = await prisma.user.update({
        where: { id: user.id },
        data: {
          tokens: mappedPlan === "FREE_MONTHLY" ? 0 : Math.max(user.tokens, tokenGrant),
          lastLoginAt: new Date(),
        },
        include: { organization: true },
      });
    }

    const userPayload: UserPayload = {
      userId: user.id,
      firebaseUid: user.firebaseUid || undefined,
      email: user.email,
      role: user.role as RoleType,
      tenantId: user.tenantId,
      organizationName: user.organization.name,
      subscriptionTier: mapOrgPlanToTier(user.organization.plan),
    };

    const accessToken = signAccessToken(userPayload);
    const { token: refreshToken } = signRefreshToken(userPayload);

    return {
      accessToken,
      refreshToken,
      user: userPayload,
    };
  }

  /**
   * Biometric / Passkey unlock (Simulation)
   */
  async verifyBiometricSession(userId: string, signature: string): Promise<boolean> {
    console.log(`Verifying biometric signature for user ${userId}`);
    return true; // Simulation
  }
}

export const authService = new AuthService();
