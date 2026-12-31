'use strict';

const crypto = require('crypto');

const ALLOWED_INPUT_KEYS = new Set([
  'studioId',
  'planId',
  'billingCycle',
  'idempotencyKey',
]);

function validateBillingPreparationInput(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('Invalid billing request.');
  }

  for (const key of Object.keys(data)) {
    if (!ALLOWED_INPUT_KEYS.has(key)) {
      throw new Error('Billing request contains unsupported fields.');
    }
  }

  const { studioId, planId, billingCycle, idempotencyKey } = data;
  if (typeof studioId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(studioId)) {
    throw new Error('A valid studio ID is required.');
  }
  if (typeof planId !== 'string' || !/^[a-z][a-z0-9-]{1,40}$/.test(planId)) {
    throw new Error('A valid plan ID is required.');
  }
  if (!['monthly', 'quarterly', 'yearly'].includes(billingCycle)) {
    throw new Error('A valid billing cycle is required.');
  }
  if (typeof idempotencyKey !== 'string' || idempotencyKey.length < 16 || idempotencyKey.length > 128) {
    throw new Error('A valid idempotency key is required.');
  }

  return { studioId, planId, billingCycle, idempotencyKey };
}

function getBillingOperationId(uid, studioId, idempotencyKey) {
  return crypto
    .createHash('sha256')
    .update([uid, studioId, idempotencyKey].join(':'))
    .digest('hex');
}

function isStudioOwner(studio, uid) {
  return Boolean(studio && typeof uid === 'string' && studio.ownerId === uid);
}

module.exports = {
  getBillingOperationId,
  isStudioOwner,
  validateBillingPreparationInput,
};
