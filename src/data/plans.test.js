import {
  initialPlans,
  getBillingPriceDetails,
} from './plans';

describe('FotoFlow pricing catalogue', () => {
  it('preserves the existing Free plan identity and zero-price behaviour', () => {
    const free = initialPlans.find((plan) => plan.id === 'free');
    expect(free.name).toBe('Free');
    expect(free.storageGb).toBe(15);
    expect(free.prices.monthly).toBe(0);
    expect(free.features).toContain('3 Projects / month');
  });

  it('contains all three paid billing cycles for each paid plan', () => {
    initialPlans.filter((plan) => plan.type === 'paid').forEach((plan) => {
      expect(plan.prices.monthly).toEqual(expect.any(Number));
      expect(plan.prices.quarterly).toEqual(expect.any(Number));
      expect(plan.prices.yearly).toEqual(expect.any(Number));
    });
  });

  it('calculates GST and total payable in paise', () => {
    const freelancer = initialPlans.find((plan) => plan.id === 'freelancer');
    const details = getBillingPriceDetails(freelancer, 'yearly');

    expect(details.baseAmountPaise).toBe(549900);
    expect(details.taxPaise).toBe(98982);
    expect(details.totalPaise).toBe(648882);
  });

  it('calculates the effective monthly amount and cycle savings', () => {
    const freelancer = initialPlans.find((plan) => plan.id === 'freelancer');
    const details = getBillingPriceDetails(freelancer, 'quarterly');

    expect(details.effectiveMonthlyPaise).toBe(53300);
    expect(details.savingsPercent).toBe(11);
  });
});
