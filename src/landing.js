import { PLANS, validateWaitlist, emailDomain } from './waitlist.js';
import { formatMoney } from './replyroute.js';
import { track, initDebug } from './track.js';

initDebug();
let currency = localStorage.getItem('rr_currency') || 'INR';

function renderPlans() {
  const el = document.getElementById('plans');
  el.innerHTML = Object.entries(PLANS).map(([id, p]) => `
    <div class="card ${id === 'growth' ? 'featured' : ''}">
      <h3>${p.name}${id === 'growth' ? ' <span class="pill v-Push">Most popular</span>' : ''}</h3>
      <div class="price">${formatMoney(p[currency], currency)}<small>/month</small></div>
      <p class="muted">${p.blurb}</p>
      <a class="btn small" href="#waitlist" data-plan="${id}">Join for ${p.name}</a>
    </div>`).join('');
  document.querySelectorAll('[data-cur]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.cur === currency)));
}

document.querySelectorAll('[data-cur]').forEach((b) => b.addEventListener('click', () => {
  currency = b.dataset.cur;
  localStorage.setItem('rr_currency', currency);
  renderPlans();
  track('currency_toggle', { currency, page: 'landing' });
}));

document.addEventListener('click', (e) => {
  const cta = e.target.closest('[data-cta]');
  if (cta) track('cta_click', { cta_id: cta.dataset.cta });
  const plan = e.target.closest('[data-plan]');
  if (plan) {
    document.getElementById('wl-plan').value = plan.dataset.plan;
    track('select_plan', { plan: plan.dataset.plan, currency, value: PLANS[plan.dataset.plan][currency] });
  }
});

document.querySelectorAll('details').forEach((d) => d.addEventListener('toggle', () => {
  if (d.open) track('faq_open', { question: d.querySelector('summary').textContent });
}));

const form = document.getElementById('waitlist-form');
const field = (n) => form.elements.namedItem(n);
let started = false;
form.addEventListener('input', () => { if (!started) { started = true; track('waitlist_start'); } });
form.addEventListener('submit', (e) => {
  e.preventDefault();
  const data = {
    name: field('name').value, email: field('email').value, company: field('company').value,
    country: field('country').value, listSize: field('listSize').value, consent: field('consent').checked, plan: field('plan').value,
  };
  const { valid, errors } = validateWaitlist(data);
  for (const f of ['name', 'email', 'company', 'country', 'listSize', 'consent']) {
    document.getElementById('err-' + f).textContent = errors[f] || '';
    const input = field(f);
    if (input) input.setAttribute('aria-invalid', String(Boolean(errors[f])));
  }
  const status = document.getElementById('wl-status');
  if (!valid) {
    status.textContent = '';
    track('waitlist_error', { fields: Object.keys(errors).join(',') });
    form.querySelector('[aria-invalid=true]')?.focus();
    return;
  }
  const list = JSON.parse(localStorage.getItem('rr_waitlist') || '[]');
  list.push({ ...data, at: new Date().toISOString() });
  localStorage.setItem('rr_waitlist', JSON.stringify(list));
  // Only non-identifying fields go into analytics.
  track('generate_lead', { plan: data.plan, country: data.country, list_size: data.listSize, email_domain_type: /gmail|yahoo|outlook|hotmail/.test(emailDomain(data.email)) ? 'personal' : 'work', currency });
  status.textContent = "You're on the (demo) list. Saved in this browser only.";
  form.reset();
});

renderPlans();
track('page_view', { page: 'landing', currency });
