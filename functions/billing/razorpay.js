'use strict';

const crypto = require('crypto');

function createHmacSha256(secret, value) {
  if (typeof secret !== 'string' || !secret || typeof value !== 'string') {
    throw new Error('A secret and signed value are required.');
  }
  return crypto.createHmac('sha256', secret).update(value, 'utf8').digest('hex');
}

function safeEqualHex(expected, supplied) {
  if (
    typeof expected !== 'string' ||
    typeof supplied !== 'string' ||
    !/^[a-f0-9]{64}$/i.test(expected) ||
    !/^[a-f0-9]{64}$/i.test(supplied)
  ) return false;

  const expectedBuffer = Buffer.from(expected, 'hex');
  const suppliedBuffer = Buffer.from(supplied, 'hex');
  return expectedBuffer.length === suppliedBuffer.length &&
    crypto.timingSafeEqual(expectedBuffer, suppliedBuffer);
}

// Razorpay Subscription Checkout signs payment_id|subscription_id.
// The subscription ID must come from the server's billing operation record.
function verifySubscriptionPaymentSignature({
  subscriptionId,
  paymentId,
  signature,
  secret,
}) {
  if (
    typeof subscriptionId !== 'string' || !/^sub_[A-Za-z0-9]+$/.test(subscriptionId) ||
    typeof paymentId !== 'string' || !/^pay_[A-Za-z0-9]+$/.test(paymentId)
  ) return false;

  return safeEqualHex(
    createHmacSha256(secret, paymentId + '|' + subscriptionId),
    signature
  );
}

// Webhook signatures must be checked against the exact raw request bytes.
function verifyWebhookSignature({ rawBody, signature, secret }) {
  if (!Buffer.isBuffer(rawBody) || rawBody.length === 0) return false;
  if (typeof signature !== 'string' || !/^[a-f0-9]{64}$/i.test(signature)) return false;
  const expected = crypto.createHmac('sha256', secret)
    .update(rawBody)
    .digest();
  const supplied = Buffer.from(signature, 'hex');
  return expected.length === supplied.length && crypto.timingSafeEqual(expected, supplied);
}

function getWebhookEventId(headers) {
  const value = headers && (headers['x-razorpay-event-id'] || headers['X-Razorpay-Event-Id']);
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value) ? value : null;
}

function getWebhookEventSummary(payload) {
  const payment = payload?.payload?.payment?.entity || {};
  const subscription = payload?.payload?.subscription?.entity || {};
  const invoice = payload?.payload?.invoice?.entity || {};

  return {
    event: typeof payload?.event === 'string' ? payload.event.slice(0, 100) : 'unknown',
    paymentId: typeof payment.id === 'string' ? payment.id : null,
    subscriptionId: typeof subscription.id === 'string' ? subscription.id : null,
    invoiceId: typeof invoice.id === 'string' ? invoice.id : null,
    paymentStatus: typeof payment.status === 'string' ? payment.status : null,
    subscriptionStatus: typeof subscription.status === 'string' ? subscription.status : null,
  };
}

module.exports = {
  createHmacSha256,
  getWebhookEventId,
  getWebhookEventSummary,
  safeEqualHex,
  verifySubscriptionPaymentSignature,
  verifyWebhookSignature,
};
