/**
 * @file subscriptionBridge.service.ts
 * @description Service backend centralisant la vérification d'abonnement,
 * l'attribution des droits (Entitlements) et la validation des clés de licence.
 */

import { rawPrisma } from "../db/prisma.js";

export interface AccessCheckResult {
  hasAccess: boolean;
  reason?: string;
  tier: string;
  status: string;
  planName: string;
  tokenBalance: number;
  has3dDigitalTwin: boolean;
  hasRealtimeKafka: boolean;
  hasZtnaHardware: boolean;
  expiresAt: Date | null;
}

export class SubscriptionBridgeService {
  /**
   * Vérifie le statut d'abonnement pour un utilisateur ou une organisation donnée.
   */
  static async checkAccessByUid(firebaseUid: string): Promise<AccessCheckResult> {
    try {
      const user = await rawPrisma.user.findFirst({
        where: {
          OR: [
            { firebaseUid },
            { id: firebaseUid },
            { email: firebaseUid }
          ]
        },
        include: {
          organization: {
            include: {
              subscriptions: {
                where: { status: { in: ["active", "trialing"] } },
                include: { plan: true },
                orderBy: { createdAt: "desc" },
                take: 1,
              },
            },
          },
        },
      });

      if (!user || !user.organization) {
        return {
          hasAccess: false,
          reason: "Utilisateur ou organisation introuvable",
          tier: "FREE",
          status: "none",
          planName: "Découverte",
          tokenBalance: 0,
          has3dDigitalTwin: false,
          hasRealtimeKafka: false,
          hasZtnaHardware: false,
          expiresAt: null,
        };
      }

      const org = user.organization;
      const activeSub = org.subscriptions?.[0];

      const tier = (activeSub?.plan?.code || org.plan || "FREE").toUpperCase();
      const isFreeMonthly = tier === "FREE_MONTHLY";
      const isPass = tier === "PASS";
      const isPaidTier = tier !== "FREE" && !isFreeMonthly && !isPass;
      const effectiveExpiry = activeSub?.trialEndsAt || activeSub?.currentPeriodEnd || org.subscriptionExpiresAt;
      const isNotExpired = effectiveExpiry ? effectiveExpiry.getTime() > Date.now() : true;

      // Vérification double : via la relation Subscription ou via les champs rétrocompatibles de l'Organization
      const isLegacyActive =
        (org.subscriptionStatus === "active" || org.subscriptionStatus === "trialing") &&
        (isPaidTier || ((isFreeMonthly || isPass) && isNotExpired));
      const isModernActive =
        activeSub != null &&
        (activeSub.status === "active" || activeSub.status === "trialing") &&
        (isPaidTier || ((isFreeMonthly || isPass) && isNotExpired));

      const hasAccess = isModernActive || isLegacyActive;
      const planName =
        activeSub?.plan?.name ||
        (isFreeMonthly
          ? "Free 1 Mois (Sans Quota IA)"
          : isPass
          ? "Pass Découverte 10 Jours"
          : tier === "PRO"
          ? "Hypervision Twin"
          : tier === "ENTERPRISE"
          ? "Sovereign Fleet"
          : tier === "SILVER" || tier === "STARTER"
          ? "BIM Foundation"
          : "Découverte");

      return {
        hasAccess,
        reason: !hasAccess && !isNotExpired ? "Votre période d'essai ou abonnement a expiré." : undefined,
        tier,
        status: hasAccess
          ? org.subscriptionStatus === "trialing" || activeSub?.status === "trialing"
            ? "trialing"
            : "active"
          : !isNotExpired
          ? "expired"
          : org.subscriptionStatus || "none",
        planName,
        tokenBalance: isFreeMonthly ? 0 : user.tokens,
        has3dDigitalTwin:
          activeSub?.plan?.has3dDigitalTwin ?? (tier === "PRO" || tier === "ENTERPRISE" || isPass),
        hasRealtimeKafka:
          activeSub?.plan?.hasRealtimeKafka ?? (tier === "PRO" || tier === "ENTERPRISE" || isPass),
        hasZtnaHardware: activeSub?.plan?.hasZtnaHardware ?? tier === "ENTERPRISE",
        expiresAt: effectiveExpiry || null,
      };
    } catch (err: any) {
      console.error("[SubscriptionBridgeService] Error:", err);
      if (process.env.NODE_ENV === "production") {
        return {
          hasAccess: false,
          tier: "FREE",
          status: "unavailable",
          planName: "Service Non Disponible",
          tokenBalance: 0,
          has3dDigitalTwin: false,
          hasRealtimeKafka: false,
          hasZtnaHardware: false,
          expiresAt: null,
        };
      }
      // En cas d'erreur de base de données, mode secours réservé au développement local
      return {
        hasAccess: true,
        tier: "PRO",
        status: "active",
        planName: "Mode Secours Hypervision",
        tokenBalance: 1000,
        has3dDigitalTwin: true,
        hasRealtimeKafka: true,
        hasZtnaHardware: false,
        expiresAt: null,
      };
    }
  }

  /**
   * Valide une clé de licence offline/souveraine et active l'organisation.
   */
  static async activateLicenseKey(licenseKey: string, firebaseUid?: string): Promise<{ success: boolean; message: string; tier?: string }> {
    try {
      const keyRecord = await rawPrisma.licenseKey.findUnique({
        where: { licenseKey },
        include: { organization: true },
      });

      if (!keyRecord) {
        return { success: false, message: "Clé de licence inconnue." };
      }

      if (keyRecord.status !== "ACTIVE" || keyRecord.validUntil < new Date()) {
        return { success: false, message: "Cette licence est expirée ou a été révoquée." };
      }

      // Activer l'organisation
      await rawPrisma.organization.update({
        where: { id: keyRecord.tenantId },
        data: {
          plan: keyRecord.tier,
          subscriptionStatus: "active",
          subscriptionExpiresAt: keyRecord.validUntil,
        },
      });

      // Journaliser l'accès
      await rawPrisma.accessGateLog.create({
        data: {
          tenantId: keyRecord.tenantId,
          requestedUri: "/bridge/verify-license",
          action: "GRANTED",
          reason: `Licence activée avec succès: ${keyRecord.tier}`,
        },
      });

      return {
        success: true,
        message: `Licence ${keyRecord.tier} activée avec succès jusqu'au ${keyRecord.validUntil.toLocaleDateString()}.`,
        tier: keyRecord.tier,
      };
    } catch (err: any) {
      console.error("[SubscriptionBridgeService] Activate License Error:", err);
      return { success: false, message: err.message || "Erreur interne lors de la validation." };
    }
  }

  /**
   * Active le plan Free 1 Mois (30 jours) sans quota IA (0 jeton IA).
   */
  static async activateFreeMonthlyPlan(uid: string): Promise<{
    success: boolean;
    message: string;
    expiresAt?: string;
    access?: AccessCheckResult;
  }> {
    try {
      const user = await rawPrisma.user.findFirst({
        where: {
          OR: [{ firebaseUid: uid }, { id: uid }, { email: uid }],
        },
        include: { organization: true },
      });

      if (!user || !user.organization) {
        return { success: false, message: "Utilisateur ou organisation introuvable." };
      }

      const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
      await rawPrisma.organization.update({
        where: { id: user.organization.id },
        data: {
          plan: "FREE_MONTHLY",
          subscriptionStatus: "trialing",
          subscriptionCycle: "monthly",
          subscriptionExpiresAt: expiresAt,
        },
      });

      await rawPrisma.user.update({
        where: { id: user.id },
        data: { tokens: 0 },
      });

      await rawPrisma.auditLog.create({
        data: {
          tenantId: user.organization.id,
          userId: user.id,
          action: "FREE_MONTHLY_ACTIVATED",
          resource: "Organization",
          resourceId: user.organization.id,
          details: JSON.stringify({ expiresAt: expiresAt.toISOString() }),
        },
      }).catch(() => {});

      const access = await this.checkAccessByUid(user.id);

      return {
        success: true,
        message: "Plan Free 1 Mois (sans quota IA) activé pour 30 jours.",
        expiresAt: expiresAt.toISOString(),
        access,
      };
    } catch (err: any) {
      console.error("[SubscriptionBridgeService] Activate Free Monthly Error:", err);
      return { success: false, message: err.message || "Erreur interne lors de l'activation." };
    }
  }

  /**
   * Active un Pass Découverte de 10 jours (avec quota IA) pour un utilisateur authentifié.
   */
  static async activateTrialPass(uid: string, durationDays = 10): Promise<{
    success: boolean;
    message: string;
    expiresAt?: string;
    access?: AccessCheckResult;
  }> {
    try {
      const user = await rawPrisma.user.findFirst({
        where: {
          OR: [{ firebaseUid: uid }, { id: uid }, { email: uid }],
        },
        include: { organization: true },
      });

      if (!user || !user.organization) {
        return { success: false, message: "Utilisateur ou organisation introuvable." };
      }

      const expiresAt = new Date(Date.now() + durationDays * 24 * 60 * 60 * 1000);
      await rawPrisma.$transaction(async (tx) => {
        await tx.organization.update({
          where: { id: user.organization!.id },
          data: {
            plan: "PASS",
            subscriptionStatus: "trialing",
            subscriptionCycle: "monthly",
            subscriptionExpiresAt: expiresAt,
          },
        });

        await tx.user.update({
          where: { id: user.id },
          data: { tokens: Math.max(user.tokens, 100000) },
        });

        await tx.auditLog.create({
          data: {
            tenantId: user.organization!.id,
            userId: user.id,
            action: "TRIAL_10D_ACTIVATED",
            resource: "Organization",
            resourceId: user.organization!.id,
            details: JSON.stringify({
              plan: "PASS",
              durationDays,
              expiresAt: expiresAt.toISOString(),
            }),
          },
        });
      });

      const access = await this.checkAccessByUid(user.id);
      return {
        success: true,
        message: `Pass Découverte ${durationDays} jours activé jusqu'au ${expiresAt.toLocaleDateString()}.`,
        expiresAt: expiresAt.toISOString(),
        access,
      };
    } catch (err: any) {
      console.error("[SubscriptionBridgeService] Activate Trial Error:", err);
      return { success: false, message: err.message || "Erreur lors de l'activation de l'essai." };
    }
  }

  /**
   * Active un forfait (STARTER, SILVER, PRO, ENTERPRISE, PASS ou FREE_MONTHLY) en base.
   */
  static async activatePlan(
    uid: string,
    params: { planCode: string; cycle?: string; paymentRef?: string }
  ): Promise<{
    success: boolean;
    message: string;
    tier?: string;
    expiresAt?: string;
    access?: AccessCheckResult;
  }> {
    try {
      const normalized = String(params.planCode || "").trim().toUpperCase();
      if (normalized === "FREE_MONTHLY") {
        const res = await this.activateFreeMonthlyPlan(uid);
        return { ...res, tier: "FREE_MONTHLY" };
      }

      const allowedPlans = new Set(["STARTER", "SILVER", "PRO", "ENTERPRISE", "PASS"]);
      if (!allowedPlans.has(normalized)) {
        return { success: false, message: `Forfait inconnu : ${params.planCode}` };
      }

      const user = await rawPrisma.user.findFirst({
        where: {
          OR: [{ firebaseUid: uid }, { id: uid }, { email: uid }],
        },
        include: { organization: true },
      });

      if (!user || !user.organization) {
        return { success: false, message: "Utilisateur ou organisation introuvable." };
      }

      const cycle = String(params.cycle || "monthly").toLowerCase().startsWith("y") ||
        String(params.cycle || "").toLowerCase() === "annual"
        ? "yearly"
        : "monthly";
      const durationDays = cycle === "yearly" ? 365 : 30;
      const expiresAt = new Date(Date.now() + durationDays * 24 * 60 * 60 * 1000);

      const tokenGrants: Record<string, number> = {
        STARTER: 100000,
        SILVER: 100000,
        PASS: 1000000,
        PRO: 1000000,
        ENTERPRISE: 10000000,
      };
      const monthlyPrices: Record<string, number> = {
        STARTER: 49,
        SILVER: 49,
        PASS: 99,
        PRO: 99,
        ENTERPRISE: 299,
      };
      const tokenCredit = tokenGrants[normalized] ?? 100000;
      const amount = (monthlyPrices[normalized] ?? 99) * (cycle === "yearly" ? 10 : 1);
      const subRef =
        params.paymentRef && params.paymentRef.trim()
          ? params.paymentRef.trim()
          : `SENS-ACT-${Date.now().toString(36).toUpperCase()}`;

      await rawPrisma.$transaction(async (tx) => {
        await tx.organization.update({
          where: { id: user.organization!.id },
          data: {
            plan: normalized,
            subscriptionStatus: "active",
            subscriptionCycle: cycle,
            subscriptionExpiresAt: expiresAt,
            paypalSubscriptionId: subRef,
          },
        });

        await tx.user.update({
          where: { id: user.id },
          data: { tokens: Math.max(user.tokens, tokenCredit) },
        });

        const dbPlan = await tx.plan.findFirst({
          where: {
            OR: [{ code: normalized }, { code: normalized === "SILVER" ? "STARTER" : normalized }],
          },
        });

        if (dbPlan) {
          await tx.subscription.upsert({
            where: { providerSubId: subRef },
            update: {
              planId: dbPlan.id,
              status: "active",
              billingCycle: cycle,
              currentPeriodStart: new Date(),
              currentPeriodEnd: expiresAt,
            },
            create: {
              tenantId: user.organization!.id,
              planId: dbPlan.id,
              status: "active",
              billingCycle: cycle,
              provider: params.paymentRef ? "paypal" : "manual",
              providerSubId: subRef,
              currentPeriodStart: new Date(),
              currentPeriodEnd: expiresAt,
            },
          });
        }

        await tx.invoice.create({
          data: {
            tenantId: user.organization!.id,
            amount,
            currency: "EUR",
            status: "paid",
            description: `Activation SENSORIUM ${normalized} (${cycle})`,
            tokenCredits: tokenCredit,
            paypalOrderId: subRef,
            payerEmail: user.email,
            paymentMethod: params.paymentRef ? "paypal" : "card",
          },
        });

        await tx.auditLog.create({
          data: {
            tenantId: user.organization!.id,
            userId: user.id,
            action: "PLAN_ACTIVATED",
            resource: "Organization",
            resourceId: user.organization!.id,
            details: JSON.stringify({
              plan: normalized,
              cycle,
              subRef,
              expiresAt: expiresAt.toISOString(),
            }),
          },
        });
      });

      const access = await this.checkAccessByUid(user.id);
      return {
        success: true,
        message: `Abonnement ${normalized} activé avec succès jusqu'au ${expiresAt.toLocaleDateString()}.`,
        tier: normalized,
        expiresAt: expiresAt.toISOString(),
        access,
      };
    } catch (err: any) {
      console.error("[SubscriptionBridgeService] Activate Plan Error:", err);
      return { success: false, message: err.message || "Erreur lors de l'activation du forfait." };
    }
  }
}
