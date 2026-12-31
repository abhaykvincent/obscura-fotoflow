// Public pricing presentation catalogue.
// Monetary values are integer paise. This catalogue is for display only;
// checkout must resolve prices and entitlements from trusted server data.

export const BILLING_CYCLES = {
  monthly: { label: 'Monthly', months: 1 },
  quarterly: { label: 'Quarterly', months: 3 },
  yearly: { label: 'Yearly', months: 12 },
};

export const PRICING_TAX_RATE = 0.18;

export const initialPlans = [
  {
    id: 'free',
    name: 'Free',
    type: 'free',
    isCurrentPlan: true,
    storageGb: 15,
    prices: { monthly: 0 },
    features: [
      'Gallery',
      'Selection',
      '3 Projects / month',
      '3 Collections / project',
      '500 Photos / gallery',
      'Whatsapp Support',
    ],
    defaultPlan: 0,
    expiry: 'Forever',
  },
  {
    id: 'freelancer',
    name: 'Freelancer',
    type: 'paid',
    storageGb: 100,
    prices: { monthly: 59900, quarterly: 159900, yearly: 549900 },
    features: [
      'Unlimited Gallery',
      'Unlimited Selection',
      '30 Projects / month',
      'High Resolution',
      'Financials',
      'Archive',
      'Client proofing galleries',
      'Chat Support + Whatsapp',
    ],
  },
  {
    id: 'studio',
    name: 'Studio',
    type: 'paid',
    storageGb: 1024,
    prices: { monthly: 119700, quarterly: 299700, yearly: 999900 },
    recommended: true,
    features: [
      'Website',
      'Unlimited projects and collections',
      'Desktop Studio App',
      'Custom gallery access',
      'Wedding / Event Invitation',
      'Priority + Whatsapp + Chat Support',
      'Original file resolution',
      'Client proofing galleries',
      'Team seats (existing limit to be confirmed)',
      'White-label',
    ],
    extraFeatures: { badge: 'Most Popular' },
  },
  {
    id: 'enterprise',
    name: 'Enterprise',
    type: 'paid',
    storageGb: 3072,
    prices: { monthly: 250000, quarterly: 650000, yearly: 2200000 },
    features: [
      'AI Face search',
      'Advanced AI Workflow',
      'Original + RAW backup resolution',
      'Everything on Studio',
      'For established photography companies and agencies',
    ],
    // The public price is a proposal. Confirm fixed-price vs contact-sales
    // policy before enabling checkout.
    requiresCommercialApproval: true,
  },
];

export const formatINR = (amountPaise) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amountPaise / 100);

export const getPlanPrice = (plan, billingCycle) =>
  plan.prices?.[billingCycle] ?? null;

export const getBillingPriceDetails = (plan, billingCycle) => {
  const baseAmountPaise = getPlanPrice(plan, billingCycle);
  if (baseAmountPaise === null) return null;

  const taxPaise = Math.round(baseAmountPaise * PRICING_TAX_RATE);
  const totalPaise = baseAmountPaise + taxPaise;
  const months = BILLING_CYCLES[billingCycle]?.months || 1;

  return {
    baseAmountPaise,
    taxPaise,
    totalPaise,
    effectiveMonthlyPaise: Math.round(baseAmountPaise / months),
    savingsPercent: billingCycle === 'monthly'
      ? 0
      : Math.round((1 - baseAmountPaise / (plan.prices.monthly * months)) * 100),
  };
};
