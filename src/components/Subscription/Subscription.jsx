import React, { useEffect, useState } from 'react';
import './Subscription.scss';
import { useSelector } from 'react-redux';
import { selectUserStudio } from '../../app/slices/authSlice';
import { Link } from 'react-router-dom';
import { initialPlans, BILLING_CYCLES } from '../../data/plans';
import PlanCard from './PlanCard';
import { trackEvent } from '../../analytics/utils';

function Subscription() {
  const defaultStudio = useSelector(selectUserStudio);
  const [billingCycle, setBillingCycle] = useState('monthly');
  const [showPaidFeatures, setShowPaidFeatures] = useState(false);

  useEffect(() => {
    trackEvent('subscription_viewed', { plan_context: 'pricing_page' });
  }, []);

  return (
    <main className="subscription">
      <div className="billing-history icon icon-only">
        {defaultStudio?.domain && (
          <Link to={`/${defaultStudio.domain}/subscription/history`}>Billing History</Link>
        )}
      </div>

      <div className="welcome-section">
        <div className="welcome-content">
          <div className="welcome-message-top user-name">
            <h1 className="welcome-message">
              Pricing <span className="bold">for</span>{' '}
              <span className="iconic-gradient">Everyone</span>!
            </h1>
            <h2 className="welcome-message">
              <span className="bold">Choose</span> the FotoFlow{' '}
              <span className="bold">plan</span> that's right for you.
            </h2>
          </div>
        </div>
      </div>

      <div className="plans-container">
        <div className="subscriptions-header">
          <div className="left-section" />
          <div className="subscriptions-options">
            <div className="view-control" role="group" aria-label="Billing cycle">
              <div className={`control-wrap ${billingCycle}`}>
                <div className="controls">
                  {Object.entries(BILLING_CYCLES).map(([cycle, config]) => (
                    <button
                      type="button"
                      key={cycle}
                      className={`control ${billingCycle === cycle ? 'selected' : ''}`}
                      aria-pressed={billingCycle === cycle}
                      onClick={() => setBillingCycle(cycle)}
                    >
                      {config.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <span className="tag green">Save more with longer billing</span>
          </div>
          <div className="right-section" />
        </div>

        <div className="plans">
          {initialPlans.map((plan) => (
            <PlanCard
              key={plan.id}
              plan={plan}
              billingCycle={billingCycle}
              showPaidFeatures={showPaidFeatures}
              setShowPaidFeatures={setShowPaidFeatures}
            />
          ))}
        </div>
        <p className="pricing-tax-note">
          Paid plan prices are shown before tax. 18% GST is calculated at checkout.
          Quarterly and yearly plans are charged upfront for the selected period.
        </p>
      </div>
    </main>
  );
}

export default Subscription;
