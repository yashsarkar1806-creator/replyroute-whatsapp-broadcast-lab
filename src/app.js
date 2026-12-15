import {
  CADENCE_OPTIONS, INTENTS, INTENT_LABELS, ZERO_SHOT_LABELS, EXPORT_COLUMNS,
  formatMoney, convert, cadenceVerdict, portfolioSummary, simulateSegment, classifyReply, mergeWithModel,
  triageReplies, parseRepliesCSV, toCSV, markdownReadout, THRESHOLDS,
} from './replyroute.js';
import { DEMO_BRAND, DEMO_SEGMENTS, DEMO_REPLIES, DEMO_NOW } from './demo-data.js';
import { track, initDebug } from './track.js';

const TRANSFORMERS_URL = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.2';
const MODEL_ID = 'Xenova/mobilebert-uncased-mnli';

initDebug();
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const state = {
  currency: 'INR',
  fx: 55,
  segments: structuredClone(DEMO_SEGMENTS),
  replies: structuredClone(DEMO_REPLIES),
  now: DEMO_NOW,
  synthetic: true,
  modelResults: null, // Map id -> model output
  filter: '',
};

const FIELDS = [
  ['name', 'Segment', 'text'], ['listSize', 'List', 'int'], ['currentCadence', 'Sends/wk', 'num'],
  ['baseConv', 'Conv %/msg', 'pct'], ['fatigue', 'Fatigue', 'num'], ['aov', 'AOV', 'money'], ['marginPct', 'Margin %', 'pct'],
  ['costPerMsg', 'Cost/msg (illustr.)', 'money'], ['baseOptOut', 'Opt-out %/msg', 'pct'], ['baseBlock', 'Block %/msg', 'pct'],
  ['churnSensitivity', 'Churn sens.', 'num'], ['weeklyGrowth', 'New subs/wk', 'int'],
];
const m = (v, d = 0) => formatMoney(v, state.currency, d);

/* ---------- Economics lab ---------- */
function renderSegTable() {
  const head = '<tr>' + FIELDS.map(([, l]) => `<th>${l}</th>`).join('') + '<th></th></tr>';
  const rows = state.segments.map((s, i) => '<tr>' + FIELDS.map(([k, , t]) => {
    const v = t === 'pct' ? +(s[k] * 100).toFixed(3) : t === 'money' ? +(+s[k]).toFixed(2) : s[k];
    return `<td><input aria-label="${k} for segment ${i + 1}" data-i="${i}" data-k="${k}" data-t="${t}" ${t === 'text' ? 'type="text" style="min-width:170px"' : 'type="number" step="any" min="0"'} value="${esc(v)}"></td>`;
  }).join('') + `<td><button class="btn small ghost" data-del="${i}" aria-label="Remove segment">✕</button></td></tr>`).join('');
  $('seg-table').innerHTML = head + rows;
}

$('seg-table').addEventListener('change', (e) => {
  const el = e.target;
  if (!el.dataset.k) return;
  const s = state.segments[+el.dataset.i];
  const t = el.dataset.t;
  if (t === 'text') s[el.dataset.k] = el.value;
  else {
    let v = parseFloat(el.value);
    if (!Number.isFinite(v) || v < 0) { el.setAttribute('aria-invalid', 'true'); return; }
    if (el.dataset.k === 'currentCadence' && v === 0) { el.setAttribute('aria-invalid', 'true'); return; }
    el.removeAttribute('aria-invalid');
    s[el.dataset.k] = t === 'pct' ? v / 100 : v;
  }
  state.synthetic = false;
  track('assumption_edit', { field: el.dataset.k, segment_index: +el.dataset.i });
  renderLab();
});
$('seg-table').addEventListener('click', (e) => {
  const b = e.target.closest('[data-del]');
  if (!b || state.segments.length <= 1) return;
  state.segments.splice(+b.dataset.del, 1);
  renderSegTable(); renderLab();
});
$('add-seg').addEventListener('click', () => {
  const k = state.currency === 'AUD' ? 1 / state.fx : 1;
  state.segments.push({ name: 'New segment', listSize: 5000, currentCadence: 1, baseConv: 0.005, fatigue: 0.3, aov: 1000 * k, marginPct: 0.5, costPerMsg: 0.8 * k, baseOptOut: 0.003, baseBlock: 0.001, churnSensitivity: 0.5, weeklyGrowth: 50 });
  renderSegTable(); renderLab();
  track('segment_add');
});
$('reset-demo').addEventListener('click', () => {
  state.segments = structuredClone(DEMO_SEGMENTS);
  if (state.currency === 'AUD') convertSegments('INR', 'AUD');
  state.synthetic = true;
  renderSegTable(); renderLab();
});

function renderLab() {
  let p;
  try { p = portfolioSummary(state.segments); } catch (err) { $('verdict-table').innerHTML = `<tr><td class="err">${esc(err.message)}</td></tr>`; return; }
  const counts = p.verdicts.reduce((a, v) => ((a[v.verdict] = (a[v.verdict] || 0) + 1), a), {});
  $('lab-kpis').innerHTML = [
    ['12-wk profit now', m(p.currentProfit)],
    ['At recommended cadence', m(p.bestProfit)],
    ['Profit uplift', m(p.bestProfit - p.currentProfit)],
    ['Subscribers lost now → best', `${Math.round(p.currentOptOuts).toLocaleString('en')} → ${Math.round(p.bestOptOuts).toLocaleString('en')}`],
    ['Verdicts', ['Push', 'Hold', 'Throttle', 'Pause'].map((v) => `${counts[v] || 0} ${v}`).join(' · ')],
  ].map(([l, v]) => `<div class="kpi"><span class="muted">${l}</span><b>${v}</b></div>`).join('');
  $('verdict-table').innerHTML = '<tr><th>Segment</th><th>Now</th><th>Verdict</th><th>Recommended</th><th>Rev/msg</th><th>Profit/msg</th><th>Cost/msg</th><th>Opt-out+block/msg</th><th>List after 12 wk</th><th>12-wk profit now → best</th><th>Why</th></tr>' +
    p.verdicts.map((v) => `<tr><td>${esc(v.segment)}</td><td>${v.current.cadence}/wk</td><td><span class="pill v-${v.verdict}">${v.verdict}</span></td><td>${v.recommendedCadence ? v.recommendedCadence + '/wk' : 'Stop sending'}</td>
      <td>${m(v.current.revenuePerMsg, 2)}</td><td>${m(v.current.profitPerMsg, 2)}</td><td>${m(v.current.costPerMsg, 2)}</td>
      <td>${((v.current.rates.optOut + v.current.rates.block) * 100).toFixed(2)}%</td><td>${(v.current.listChangePct * 100).toFixed(1)}%</td>
      <td>${m(v.current.profit)} → ${m(v.best.profit)}</td><td class="muted">${esc(v.reasons.join(' '))}</td></tr>`).join('');
  renderCadenceChart(p.verdicts);
  const sel = $('decay-seg');
  const prev = sel.value;
  sel.innerHTML = state.segments.map((s, i) => `<option value="${i}">${esc(s.name)}</option>`).join('');
  if (prev && +prev < state.segments.length) sel.value = prev;
  renderDecayChart(p.verdicts);
  renderReadout();
}

const COLORS = ['#25d07a', '#5aa9ff', '#f2b33d', '#ef5b5b', '#c084fc', '#2dd4bf', '#f472b6'];
function renderCadenceChart(verdicts) {
  const W = 520, H = 260, L = 64, B = 30, T = 12, R = 12;
  const all = verdicts.flatMap((v) => v.runs.map((r) => r.profit));
  const lo = Math.min(0, ...all), hi = Math.max(...all, 1);
  const x = (i) => L + (i / (CADENCE_OPTIONS.length - 1)) * (W - L - R);
  const y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="12-week profit by cadence per segment">`;
  s += `<line x1="${L}" x2="${W - R}" y1="${y(0)}" y2="${y(0)}" stroke="#3a4f45" stroke-dasharray="4"/>`;
  CADENCE_OPTIONS.forEach((c, i) => { s += `<text x="${x(i)}" y="${H - 10}" fill="#9db3a8" font-size="11" text-anchor="middle">${c}/wk</text>`; });
  [lo, (lo + hi) / 2, hi].forEach((v) => { s += `<text x="${L - 6}" y="${y(v) + 4}" fill="#9db3a8" font-size="10" text-anchor="end">${esc(compact(v))}</text>`; });
  verdicts.forEach((v, k) => {
    const col = COLORS[k % COLORS.length];
    s += `<polyline fill="none" stroke="${col}" stroke-width="2" points="${v.runs.map((r, i) => `${x(i)},${y(r.profit)}`).join(' ')}"/>`;
    const bi = CADENCE_OPTIONS.indexOf(v.best.cadence);
    s += `<circle cx="${x(bi)}" cy="${y(v.best.profit)}" r="5" fill="${col}"><title>${esc(v.segment)}: best ${v.best.cadence}/wk</title></circle>`;
    s += `<text x="${L + 6}" y="${T + 12 + k * 13}" fill="${col}" font-size="10">${esc(v.segment)}</text>`;
  });
  $('chart-cadence').innerHTML = s + '</svg>';
}
function compact(v) {
  const sym = state.currency === 'INR' ? '₹' : 'A$';
  const a = Math.abs(v);
  const str = state.currency === 'INR'
    ? (a >= 1e7 ? (a / 1e7).toFixed(1) + 'Cr' : a >= 1e5 ? (a / 1e5).toFixed(1) + 'L' : a >= 1e3 ? (a / 1e3).toFixed(0) + 'k' : a.toFixed(0))
    : (a >= 1e6 ? (a / 1e6).toFixed(1) + 'M' : a >= 1e3 ? (a / 1e3).toFixed(0) + 'k' : a.toFixed(0));
  return (v < 0 ? '-' : '') + sym + str;
}
function renderDecayChart(verdicts) {
  const i = +($('decay-seg').value || 0);
  const v = verdicts[i];
  if (!v) return;
  const W = 520, H = 240, L = 56, B = 28, T = 12, R = 12;
  const a = [state.segments[i].listSize, ...v.current.series.map((s) => s.listEnd)];
  const b = [state.segments[i].listSize, ...v.best.series.map((s) => s.listEnd)];
  const hi = Math.max(...a, ...b), lo = 0;
  const x = (w) => L + (w / 12) * (W - L - R);
  const y = (n) => T + (1 - (n - lo) / (hi - lo || 1)) * (H - T - B);
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="List size over 12 weeks">`;
  for (let w = 0; w <= 12; w += 2) s += `<text x="${x(w)}" y="${H - 8}" fill="#9db3a8" font-size="10" text-anchor="middle">wk ${w}</text>`;
  [0, hi / 2, hi].forEach((n) => { s += `<text x="${L - 6}" y="${y(n) + 4}" fill="#9db3a8" font-size="10" text-anchor="end">${Math.round(n).toLocaleString('en')}</text>`; });
  s += `<polyline fill="none" stroke="#ef5b5b" stroke-width="2" points="${a.map((n, w) => `${x(w)},${y(n)}`).join(' ')}"/>`;
  s += `<polyline fill="none" stroke="#25d07a" stroke-width="2" stroke-dasharray="6 3" points="${b.map((n, w) => `${x(w)},${y(n)}`).join(' ')}"/>`;
  s += `<text x="${L + 6}" y="${T + 12}" fill="#ef5b5b" font-size="11">Now: ${v.current.cadence}/wk</text><text x="${L + 6}" y="${T + 26}" fill="#25d07a" font-size="11">Best: ${v.best.cadence}/wk</text>`;
  $('chart-decay').innerHTML = s + '</svg>';
}
$('decay-seg').addEventListener('change', () => renderDecayChart(portfolioSummary(state.segments).verdicts));

/* ---------- Currency ---------- */
function convertSegments(from, to) {
  for (const s of state.segments) {
    s.aov = convert(s.aov, from, to, state.fx);
    s.costPerMsg = convert(s.costPerMsg, from, to, state.fx);
  }
}
document.querySelectorAll('[data-cur]').forEach((btn) => btn.addEventListener('click', () => {
  const to = btn.dataset.cur;
  if (to === state.currency) return;
  convertSegments(state.currency, to);
  state.currency = to;
  document.querySelectorAll('[data-cur]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.cur === to)));
  renderSegTable(); renderLab();
  track('currency_toggle', { currency: to, page: 'demo' });
}));
$('fx').addEventListener('change', (e) => {
  const v = parseFloat(e.target.value);
  if (!(v > 0)) { e.target.setAttribute('aria-invalid', 'true'); return; }
  e.target.removeAttribute('aria-invalid');
  if (state.currency === 'AUD') { convertSegments('AUD', 'INR'); state.fx = v; convertSegments('INR', 'AUD'); } else state.fx = v;
  renderSegTable(); renderLab();
});

/* ---------- Triage ---------- */
function classifyWithModel(rep) {
  const rule = classifyReply(rep.message);
  const mo = state.modelResults?.get(rep.id);
  return mergeWithModel(rule, mo);
}
function currentTriage() {
  return triageReplies(state.replies, { now: state.now, classify: (msg) => {
    const rep = state.replies.find((r) => r.message === msg);
    return rep ? classifyWithModel(rep) : classifyReply(msg);
  } });
}
function renderTriage() {
  const t = currentTriage();
  $('triage-kpis').innerHTML = [
    ['Replies', t.total],
    ['Buy intent', `${t.counts.buy_intent} (${(t.buyShare * 100).toFixed(0)}%)`],
    ['Opt-outs to suppress', `${t.counts.opt_out} (${(t.optOutShare * 100).toFixed(0)}%)`],
    ['Complaints + order issues', t.counts.complaint + t.counts.order_issue],
    ['Past SLA' + (state.synthetic ? ' (demo clock)' : ''), state.now ? t.breached : 'n/a'],
  ].map(([l, v]) => `<div class="kpi"><span class="muted">${l}</span><b>${v}</b></div>`).join('');
  const rows = state.filter ? t.rows.filter((r) => r.intent === state.filter) : t.rows;
  $('reply-table').innerHTML = '<tr><th>ID</th><th>Message</th><th>Segment</th><th>Intent</th><th>Conf.</th><th>Owner</th><th>Priority / SLA</th><th>Next action</th></tr>' +
    rows.map((r) => `<tr><td>${esc(r.id)}</td><td>${esc(r.message)}</td><td class="muted">${esc(r.segment || '')}</td>
      <td><span class="pill i-${r.intent}">${esc(r.intentLabel)}</span><br><small class="muted">${r.method}</small></td><td>${r.confidence}</td>
      <td>${esc(r.owner)}</td><td>${r.priority} · ${r.slaMinutes ? r.slaMinutes + ' min' : 'immediate'}${r.breached ? ' <span class="pill v-Pause">late</span>' : ''}</td><td class="muted">${esc(r.nextAction)}</td></tr>`).join('');
  renderReadout();
  return t;
}
$('intent-filter').innerHTML += INTENTS.map((i) => `<option value="${i}">${INTENT_LABELS[i]}</option>`).join('');
$('intent-filter').addEventListener('change', (e) => { state.filter = e.target.value; renderTriage(); track('intent_filter', { intent: state.filter || 'all' }); });

$('try-btn').addEventListener('click', async () => {
  const text = $('try-text').value.trim();
  if (!text) { $('try-out').innerHTML = '<p class="err">Type or paste a reply first.</p>'; return; }
  let c = classifyReply(text);
  if (classifier) {
    const out = await classifier(text, Object.keys(ZERO_SHOT_LABELS), { hypothesis_template: 'This message is {}.' });
    c = mergeWithModel(c, out);
  }
  const r = (await import('./replyroute.js')).ROUTING[c.intent];
  $('try-out').innerHTML = `<p><span class="pill i-${c.intent}">${INTENT_LABELS[c.intent]}</span> confidence ${c.confidence} (${c.method})</p>
    <p class="muted" style="font-size:.85rem">Matched: ${esc(c.matched.join(', ') || 'none')}${c.modelIntent ? ` · model said ${INTENT_LABELS[c.modelIntent]} (${c.modelScore.toFixed(2)})` : ''}</p>
    <p><b>${esc(r.owner)}</b> · ${r.priority} · ${r.slaMinutes ? r.slaMinutes + ' min SLA' : 'immediate'}<br>${esc(r.action)}</p>`;
  track('reply_classify', { intent: c.intent, method: c.method });
});

$('csv-file').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  try {
    const { replies, errors } = parseRepliesCSV(await f.text());
    if (!replies.length) throw new Error('No replies with a message found.');
    state.replies = replies; state.now = new Date().toISOString(); state.synthetic = false; state.modelResults = null;
    $('csv-msg').textContent = `Imported ${replies.length} replies from ${f.name}.${errors.length ? ' ' + errors.slice(0, 3).join('; ') : ''}`;
    track('csv_import', { rows: replies.length, skipped: errors.length });
    renderTriage();
  } catch (err) {
    $('csv-msg').innerHTML = `<span class="err">${esc(err.message)}</span>`;
    track('csv_import_error', { message: err.message });
  }
  e.target.value = '';
});
function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
$('csv-template').addEventListener('click', () => download('replyroute-replies-template.csv', toCSV([{ id: 'R001', received_at: '2026-12-14T09:00:00+05:30', segment: 'VIP repeat buyers', message: 'Kitne ka hai? Link bhejo' }], ['id', 'received_at', 'segment', 'message']), 'text/csv'));
$('csv-export').addEventListener('click', () => {
  const t = currentTriage();
  download('replyroute-triaged-replies.csv', toCSV(t.rows, EXPORT_COLUMNS), 'text/csv');
  track('export', { format: 'csv', rows: t.total });
});
$('load-demo-replies').addEventListener('click', () => {
  state.replies = structuredClone(DEMO_REPLIES); state.now = DEMO_NOW; state.modelResults = null;
  $('csv-msg').textContent = 'Loaded synthetic replies.';
  renderTriage();
});

/* ---------- Optional HF model ---------- */
let classifier = null;
$('ai-btn').addEventListener('click', async () => {
  const st = $('ai-status');
  const btn = $('ai-btn');
  btn.disabled = true;
  try {
    if (!classifier) {
      st.textContent = 'Downloading model (about 27 MB, cached after first load)…';
      track('ai_model_load_start', { model: MODEL_ID });
      const { pipeline } = await import(/* @vite-ignore */ TRANSFORMERS_URL);
      classifier = await pipeline('zero-shot-classification', MODEL_ID, { dtype: 'q8' });
      track('ai_model_loaded', { model: MODEL_ID });
    }
    st.textContent = 'Classifying replies in your browser…';
    const labels = Object.keys(ZERO_SHOT_LABELS);
    state.modelResults = new Map();
    for (const [n, rep] of state.replies.entries()) {
      const out = await classifier(rep.message, labels, { hypothesis_template: 'This message is {}.' });
      state.modelResults.set(rep.id, out);
      if (n % 5 === 0) st.textContent = `Classifying ${n + 1}/${state.replies.length}…`;
    }
    const t = renderTriage();
    const byModel = t.rows.filter((r) => r.method === 'model').length;
    st.textContent = `Done. The model changed ${byModel} of ${t.total} labels; rules kept the rest.`;
    track('ai_triage_complete', { model: MODEL_ID, changed: byModel });
  } catch (err) {
    st.textContent = 'Could not load the model (' + err.message + '). The rule-based classifier still works.';
    track('ai_model_error', { message: String(err.message).slice(0, 100) });
  }
  btn.disabled = false;
});

/* ---------- Readout ---------- */
let md = '';
function renderReadout() {
  try {
    md = markdownReadout({ brand: state.synthetic ? DEMO_BRAND : 'Your brand', currency: state.currency, segments: state.segments, triage: currentTriage(), synthetic: state.synthetic });
  } catch (err) { md = 'Fix the inputs first: ' + err.message; }
  $('md-out').textContent = md;
}
$('md-download').addEventListener('click', () => { download('replyroute-readout.md', md, 'text/markdown'); track('export', { format: 'markdown' }); });
$('md-copy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(md); $('md-status').textContent = 'Copied.'; } catch { $('md-status').textContent = 'Copy failed: select the text manually.'; }
});

/* ---------- Tabs ---------- */
document.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('[data-tab]').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
  document.querySelectorAll('.tabpanel').forEach((p) => p.classList.toggle('hidden', p.id !== 'tab-' + b.dataset.tab));
  track('tab_view', { tab: b.dataset.tab });
}));

renderSegTable();
renderLab();
renderTriage();
track('page_view', { page: 'demo', currency: state.currency, guardrail_max_list_decay: THRESHOLDS.maxListDecay });
window.__replyroute = { state, simulateSegment, cadenceVerdict };
