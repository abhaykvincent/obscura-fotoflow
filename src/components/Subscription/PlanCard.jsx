import React, { useState } from 'react';
import { useSelector } from 'react-redux';
import { selectStudio } from '../../app/slices/studioSlice';
import { formatStorage } from '../../utils/stringUtils';
import {
  formatINR,
  getBillingPriceDetails,
} from '../../data/plans';

const LEGACY_PLAN_ALIASES = {
  free: ['free', 'core'],
  freelancer: ['freelancer'],
  studio: ['studio'],
  enterprise: ['enterprise', 'company'],
};

export default function PlanCard({
  plan,
  billingCycle = 'monthly',
  showPaidFeatures,
  setShowPaidFeatures,
}) {
  const studio = useSelector(selectStudio);
  const [localShowAllFeatures, setLocalShowAllFeatures] = useState(false);
  const showAllFeatures = plan.type === 'paid' && showPaidFeatures !== undefined
    ? showPaidFeatures
    : localShowAllFeatures;

  const aliases = LEGACY_PLAN_ALIASES[plan.id] || [plan.id];
  const subscriptionId = (studio?.subscriptionId || '').toLowerCase();
  const currentPlanName = (studio?.planName || '').toLowerCase();
  const isActive = aliases.some((alias) => subscriptionId.includes(alias)) || aliases.includes(currentPlanName);
  const details = getBillingPriceDetails(plan, billingCycle);
  const visibleFeatures = showAllFeatures ? plan.features : plan.features.slice(0, 3);

  const toggleFeatures = () => {
    if (plan.type === 'paid' && setShowPaidFeatures) {
      setShowPaidFeatures(!showPaidFeatures);
    } else {
      setLocalShowAllFeatures(!localShowAllFeatures);
    }
  };

  return (
    <article className={`plan ${plan.id} ${isActive ? 'active' : ''} ${plan.recommended ? 'recommended' : ''}`}>
      {plan.extraFeatures?.badge && <div className="badge">{plan.extraFeatures.badge}</div>}
      {plan.recommended && <div className="pricing-recommended-label">Recommended</div>}
      <h3 className="plan-name">{plan.name}</h3>
      <div className="cover" />
      <p className="storage-counter">{formatStorage(plan.storageGb, 'GB')}</p>

      <div className={`plan-pricing monthly pricing-cycle-${billingCycle}`}>
        <h1>
          <span className="priceNow">
            {plan.type === 'free' ? 'Free' : formatINR(details.baseAmountPaise)}
          </span>
        </h1>
        {plan.type === 'paid' && (
          <div className="unit">/{billingCycle === 'yearly' ? 'yr' : billingCycle === 'quarterly' ? '3 mo' : 'mo'}</div>
        )}
      </div>

      {details && plan.type === 'paid' && (
        <div className="pricing-breakdown">
          <span>{formatINR(details.effectiveMonthlyPaise)} / month equivalent</span>
          {details.savingsPercent > 0 && (
            <span className="pricing-saving">Save {details.savingsPercent}%</span>
          )}
          <span>+18% GST ({formatINR(details.taxPaise)})</span>
          <strong>Total {formatINR(details.totalPaise)} per {billingCycle === 'yearly' ? 'year' : billingCycle === 'quarterly' ? 'quarter' : 'month'}</strong>
        </div>
      )}

      <div className="plan-features">
        {visibleFeatures.map((feature, index) => <p key={index}>{feature}</p>)}
        {plan.features.length > 3 && (
          <button type="button" className="see-more-features" onClick={toggleFeatures}>
            {showAllFeatures ? 'Show less' : 'See full features'}
          </button>
        )}
      </div>

      <div className="validity">
        <p className="label">
          {plan.id === 'free' ? 'Forever free' : plan.id === 'freelancer' ? 'Everything on Free' : plan.id === 'studio' ? 'Everything on Freelancer' : 'Everything on Studio'}
        </p>
      </div>

      {isActive ? (
        <div className="current-plan button secondary">Current Plan</div>
      ) : (
        <div className="button primary pricing-checkout-disabled" aria-disabled="true">
          {plan.id === 'free' ? 'Included free' : plan.requiresCommercialApproval ? 'Pricing proposal · checkout not enabled' : 'Checkout coming in next release'}
        </div>
      )}
      {plan.type === 'paid' && (
        <p className="waitlist-label">
          {plan.requiresCommercialApproval
            ? 'Enterprise pricing and sales terms require confirmation.'
            : 'No payment is taken from this pricing preview.'}
        </p>
      )}
    </article>
  );
}
