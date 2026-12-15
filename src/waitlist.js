// Waitlist validation (pure function, tested in Node). Nothing is sent anywhere: the demo form stores locally only.
export const PLANS = {
  starter: { name: 'Starter', INR: 2999, AUD: 79, blurb: 'One brand, up to 25k opted-in contacts, rule-based triage.' },
  growth: { name: 'Growth', INR: 9999, AUD: 249, blurb: 'Up to 150k contacts, cadence lab, routing + SLA alerts, in-browser AI triage.' },
  scale: { name: 'Scale', INR: 24999, AUD: 599, blurb: 'Multi-brand, custom intents, CRM/helpdesk export, quarterly cadence review.' },
};

export function validateWaitlist({ name = '', email = '', company = '', country = '', listSize = '', consent = false }) {
  const errors = {};
  if (name.trim().length < 2) errors.name = 'Please enter your name.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) errors.email = 'Enter a valid work email.';
  if (company.trim().length < 2) errors.company = 'Which brand do you work on?';
  if (!['IN', 'AU', 'OTHER'].includes(country)) errors.country = 'Choose a market.';
  if (!['<10k', '10k-50k', '50k-150k', '150k+'].includes(listSize)) errors.listSize = 'Choose your opted-in list size.';
  if (!consent) errors.consent = 'Please agree to be contacted about the waitlist.';
  return { valid: Object.keys(errors).length === 0, errors };
}

export function emailDomain(email) {
  const m = String(email).trim().toLowerCase().match(/@([^@\s]+)$/);
  return m ? m[1] : '';
}
