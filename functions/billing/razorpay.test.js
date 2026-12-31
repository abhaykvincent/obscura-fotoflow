'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const {
  createHmacSha256,
  getWebhookEventId,
  getWebhookEventSummary,
  safeEqualHex,
  verifySubscriptionPaymentSignature,
  verifyWebhookSignature,
} = require('./razorpay');

const secret = 'test-webhook-secret';

test('verifies Razorpay subscription checkout signature using payment_id|subscription_id', () => {
  const subscriptionId = 'sub_123abc';
  const paymentId = 'pay_456def';
  const signature = createHmacSha256(secret, paymentId + '|' + subscriptionId);

  assert.equal(verifySubscriptionPaymentSignature({
    subscriptionId, paymentId, signature, secret,
  }), true);
  assert.equal(verifySubscriptionPaymentSignature({
    subscriptionId, paymentId, signature: '0'.repeat(64), secret,
  }), false);
  assert.equal(verifySubscriptionPaymentSignature({
    subscriptionId: 'sub_123abc', paymentId: 'pay_456def',
    signature: createHmacSha256(secret, subscriptionId + '|' + paymentId), secret,
  }), false);
});

test('rejects malformed IDs and signatures', () => {
  assert.equal(verifySubscriptionPaymentSignature({
    subscriptionId: 'order_123', paymentId: 'pay_456def',
    signature: '0'.repeat(64), secret,
  }), false);
  assert.equal(safeEqualHex('not-hex', 'not-hex'), false);
  assert.equal(safeEqualHex('a'.repeat(64), 'A'.repeat(64)), true);
});

test('verifies webhook signature against exact raw bytes', () => {
  const rawBody = Buffer.from('{"event":"subscription.activated"}');
  const signature = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');

  assert.equal(verifyWebhookSignature({ rawBody, signature, secret }), true);
  assert.equal(verifyWebhookSignature({
    rawBody: Buffer.from('{"event":"subscription.cancelled"}'), signature, secret,
  }), false);
  assert.equal(verifyWebhookSignature({ rawBody, signature: 'bad', secret }), false);
  assert.equal(verifyWebhookSignature({ rawBody: 'not-buffer', signature, secret }), false);
});

test('accepts only bounded Razorpay event IDs', () => {
  assert.equal(getWebhookEventId({ 'x-razorpay-event-id': 'evt_123' }), 'evt_123');
  assert.equal(getWebhookEventId({ 'x-razorpay-event-id': '../evt' }), null);
  assert.equal(getWebhookEventId({}), null);
});

test('extracts minimal provider event metadata without persisting raw payload', () => {
  assert.deepEqual(getWebhookEventSummary({
    event: 'subscription.activated',
    payload: {
      payment: { entity: { id: 'pay_1', status: 'captured' } },
      subscription: { entity: { id: 'sub_1', status: 'active' } },
    },
  }), {
    event: 'subscription.activated',
    paymentId: 'pay_1',
    subscriptionId: 'sub_1',
    invoiceId: null,
    paymentStatus: 'captured',
    subscriptionStatus: 'active',
  });
});
