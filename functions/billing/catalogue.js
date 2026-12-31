'use strict';

const CATALOGUE_VERSION = 1;
const CURRENCY = 'INR';
const TAX_RATE_BPS = 1800;

const PLANS = Object.freeze([
  Object.freeze({
    id: 'free',
    name: 'Free',
    type: 'free',
    legacyIds: Object.freeze(['core-free', 'core']),
    storageBytes: 15 * 1024 ** 3,
    prices: Object.freeze({ monthly: 0 }),
    checkoutEnabled: false,
  }),
  Object.freeze({
    id: 'freelancer',
    name: 'Freelancer',
    type: 'paid',
    legacyIds: Object.freeze([]),
    storageBytes: 100 * 1024 ** 3,
    prices: Object.freeze({
      monthly: 59900,
      quarterly: 159900,
      yearly: 549900,
    }),
    checkoutEnabled: false,
  }),
  Object.freeze({
    id: 'studio',
    name: 'Studio',
    type: 'paid',
    legacyIds: Object.freeze([]),
    storageBytes: 1024 ** 4,
    prices: Object.freeze({
      monthly: 119700,
      quarterly: 299700,
      yearly: 999900,
    }),
    recommended: true,
    checkoutEnabled: false,
  }),
  Object.freeze({
    id: 'enterprise',
    name: 'Enterprise',
    type: 'paid',
    legacyIds: Object.freeze(['company']),
    storageBytes: 3 * 1024 ** 4,
    prices: Object.freeze({
      monthly: 250000,
      quarterly: 650000,
      yearly: 2200000,
    }),
    checkoutEnabled: false,
    requiresCommercialApproval: true,
  }),
]);

const BILLING_CYCLES = Object.freeze({
  monthly: Object.freeze({ months: 1 }),
  quarterly: Object.freeze({ months: 3 }),
  yearly: Object.freeze({ months: 12 }),
});

function findPlan(planId) {
  if (typeof planId !== 'string' || !planId.trim()) return null;
  const normalizedId = planId.trim().toLowerCase();
  return PLANS.find((plan) =>
    plan.id === normalizedId || plan.legacyIds.includes(normalizedId)
  ) || null;
}

function getPublicPricingCatalogue() {
  return {
    version: CATALOGUE_VERSION,
    currency: CURRENCY,
    taxRateBps: TAX_RATE_BPS,
    billingCycles: Object.entries(BILLING_CYCLES).reduce((cycles, [id, value]) => {
      cycles[id] = { ...value };
      return cycles;
    }, {}),
    plans: PLANS.map((plan) => ({
      id: plan.id,
      name: plan.name,
      type: plan.type,
      legacyIds: [...plan.legacyIds],
      storageBytes: plan.storageBytes,
      prices: { ...plan.prices },
      recommended: Boolean(plan.recommended),
      checkoutEnabled: plan.checkoutEnabled,
      requiresCommercialApproval: Boolean(plan.requiresCommercialApproval),
    })),
  };
}

function calculatePriceBreakdown(planId, billingCycle) {
  const plan = findPlan(planId);
  const cycle = BILLING_CYCLES[billingCycle];

  if (!plan) {
    throw new Error('Unknown pricing plan.');
  }
  if (!cycle || !Object.prototype.hasOwnProperty.call(plan.prices, billingCycle)) {
    throw new Error('Billing cycle is not available for this plan.');
  }

  const amountPaise = plan.prices[billingCycle];
  const taxPaise = Math.round((amountPaise * TAX_RATE_BPS) / 10000);

  return {
    planId: plan.id,
    billingCycle,
    currency: CURRENCY,
    amountPaise,
    taxRateBps: TAX_RATE_BPS,
    taxPaise,
    totalPaise: amountPaise + taxPaise,
    intervalMonths: cycle.months,
    checkoutEnabled: plan.checkoutEnabled,
    requiresCommercialApproval: Boolean(plan.requiresCommercialApproval),
    catalogueVersion: CATALOGUE_VERSION,
  };
}

module.exports = {
  BILLING_CYCLES,
  CATALOGUE_VERSION,
  CURRENCY,
  PLANS,
  TAX_RATE_BPS,
  calculatePriceBreakdown,
  findPlan,
  getPublicPricingCatalogue,
};
