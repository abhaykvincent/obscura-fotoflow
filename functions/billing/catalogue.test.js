'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  calculatePriceBreakdown,
  findPlan,
  getPublicPricingCatalogue,
} = require('./catalogue');

test('publishes the existing plan names and stable canonical IDs', () => {
  assert.deepEqual(
    getPublicPricingCatalogue().plans.map(({ id, name }) => ({ id, name })),
    [
      { id: 'free', name: 'Free' },
      { id: 'freelancer', name: 'Freelancer' },
      { id: 'studio', name: 'Studio' },
      { id: 'enterprise', name: 'Enterprise' },
    ]
  );
});

test('retains legacy plan aliases without changing their canonical IDs', () => {
  assert.equal(findPlan('core-free').id, 'free');
  assert.equal(findPlan('company').id, 'enterprise');
});

test('returns the expected Freelancer yearly price and GST in paise', () => {
  assert.deepEqual(calculatePriceBreakdown('freelancer', 'yearly'), {
    planId: 'freelancer',
    billingCycle: 'yearly',
    currency: 'INR',
    amountPaise: 549900,
    taxRateBps: 1800,
    taxPaise: 98982,
    totalPaise: 648882,
    intervalMonths: 12,
    checkoutEnabled: false,
    requiresCommercialApproval: false,
    catalogueVersion: 1,
  });
});

test('supports quarterly and yearly pricing for paid plans', () => {
  assert.equal(calculatePriceBreakdown('studio', 'quarterly').amountPaise, 299700);
  assert.equal(calculatePriceBreakdown('enterprise', 'yearly').amountPaise, 2200000);
});

test('does not offer paid billing cycles for Free', () => {
  assert.throws(
    () => calculatePriceBreakdown('free', 'quarterly'),
    /Billing cycle is not available/
  );
});

test('rejects unknown plan IDs and billing cycles', () => {
  assert.throws(() => calculatePriceBreakdown('unknown', 'monthly'), /Unknown pricing plan/);
  assert.throws(() => calculatePriceBreakdown('studio', 'weekly'), /Billing cycle is not available/);
});

test('keeps checkout disabled until the payment integration PR', () => {
  const catalogue = getPublicPricingCatalogue();
  assert.ok(catalogue.plans.every((plan) => plan.checkoutEnabled === false));
  assert.equal(catalogue.plans.find((plan) => plan.id === 'enterprise').requiresCommercialApproval, true);
});
