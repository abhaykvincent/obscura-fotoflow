'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  getBillingOperationId,
  isStudioOwner,
  validateBillingPreparationInput,
} = require('./operations');

const validInput = {
  studioId: 'studio_123',
  planId: 'freelancer',
  billingCycle: 'quarterly',
  idempotencyKey: 'client-request-key-001',
};

test('accepts only the minimal billing preparation input', () => {
  assert.deepEqual(validateBillingPreparationInput(validInput), validInput);
});

test('rejects client-supplied amount, tax, entitlement and provider fields', () => {
  for (const field of ['amountPaise', 'taxPaise', 'totalPaise', 'storageBytes', 'razorpayKeySecret']) {
    assert.throws(
      () => validateBillingPreparationInput({ ...validInput, [field]: 1 }),
      /unsupported fields/
    );
  }
});

test('rejects malformed identifiers, cycles and idempotency keys', () => {
  assert.throws(() => validateBillingPreparationInput({ ...validInput, studioId: '../other' }));
  assert.throws(() => validateBillingPreparationInput({ ...validInput, billingCycle: 'weekly' }));
  assert.throws(() => validateBillingPreparationInput({ ...validInput, idempotencyKey: 'short' }));
});

test('scopes idempotency IDs to user, studio and request key', () => {
  const id = getBillingOperationId('uid-1', 'studio-1', validInput.idempotencyKey);
  assert.equal(id, getBillingOperationId('uid-1', 'studio-1', validInput.idempotencyKey));
  assert.notEqual(id, getBillingOperationId('uid-2', 'studio-1', validInput.idempotencyKey));
  assert.notEqual(id, getBillingOperationId('uid-1', 'studio-2', validInput.idempotencyKey));
});

test('authorizes only the recorded studio owner', () => {
  assert.equal(isStudioOwner({ ownerId: 'uid-1' }, 'uid-1'), true);
  assert.equal(isStudioOwner({ ownerId: 'uid-1' }, 'uid-2'), false);
  assert.equal(isStudioOwner({}, 'uid-1'), false);
});
