// ReplyRoute core logic: broadcast economics, cadence verdicts, reply triage, CSV and readout.
// Plain ES module with no DOM access, so Node tests and the browser share the same code.
// All money is handled in the currency the user enters; prices are ILLUSTRATIVE user inputs, not real platform rates.

export const HORIZON_WEEKS = 12;
export const CADENCE_OPTIONS = [0.5, 1, 2, 3, 4, 5, 7];

export const CURRENCIES = {
  INR: { code: 'INR', symbol: '₹', locale: 'en-IN' },
  AUD: { code: 'AUD', symbol: 'A$', locale: 'en-AU' },
};

export function formatMoney(value, currency = 'INR', digits = 0) {
  const c = CURRENCIES[currency] || CURRENCIES.INR;
  const n = Number.isFinite(value) ? value : 0;
  const sign = n < 0 ? '-' : '';
  return sign + c.symbol + Math.abs(n).toLocaleString(c.locale, { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

/** Convert a money amount between currencies using a user-editable rate (INR per 1 AUD). */
export function convert(value, from, to, inrPerAud) {
  if (from === to) return value;
  if (!(inrPerAud > 0)) throw new Error('inrPerAud must be positive');
  return from === 'INR' ? value / inrPerAud : value * inrPerAud;
}

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

/**
 * Validate and normalise a segment. Rates are fractions (0.012 = 1.2%).
 * baseConv: purchases per delivered message at 1 send/week.
 * fatigue: how quickly conversion per message falls as cadence rises.
 * baseOptOut / baseBlock: opt-outs and blocks per message at 1 send/week.
 * churnSensitivity: how fast opt-out/block per message rises with cadence.
 * weeklyGrowth: new opted-in subscribers per week.
 */
export function normaliseSegment(s) {
  const seg = {
    name: String(s.name || 'Segment'),
    listSize: Math.max(0, Number(s.listSize) || 0),
    currentCadence: Number(s.currentCadence) || 1,
    baseConv: clamp(Number(s.baseConv) || 0, 0, 1),
    fatigue: Math.max(0, Number(s.fatigue) || 0),
    aov: Math.max(0, Number(s.aov) || 0),
    marginPct: clamp(Number(s.marginPct) || 0, 0, 1),
    costPerMsg: Math.max(0, Number(s.costPerMsg) || 0),
    baseOptOut: clamp(Number(s.baseOptOut) || 0, 0, 1),
    baseBlock: clamp(Number(s.baseBlock) || 0, 0, 1),
    churnSensitivity: Math.max(0, Number(s.churnSensitivity) || 0),
    weeklyGrowth: Math.max(0, Number(s.weeklyGrowth) || 0),
  };
  if (seg.currentCadence <= 0) throw new Error(`Cadence must be positive for ${seg.name}`);
  return seg;
}

/** Per-message rates at a given weekly cadence. */
export function ratesAt(seg, cadence) {
  const extra = Math.max(0, cadence - 1);
  const conv = seg.baseConv / (1 + seg.fatigue * extra);
  const lift = 1 + seg.churnSensitivity * extra;
  const optOut = clamp(seg.baseOptOut * lift, 0, 1);
  const block = clamp(seg.baseBlock * lift, 0, 1);
  return { conv, optOut, block };
}

/** Simulate a segment for `weeks` at a fixed cadence (sends per week, may be fractional). */
export function simulateSegment(input, cadence, weeks = HORIZON_WEEKS) {
  const seg = normaliseSegment(input);
  if (!(cadence > 0)) throw new Error('cadence must be positive');
  const r = ratesAt(seg, cadence);
  let list = seg.listSize;
  const series = [];
  const t = { messages: 0, orders: 0, revenue: 0, grossMargin: 0, msgCost: 0, optOuts: 0, blocks: 0 };
  for (let w = 1; w <= weeks; w++) {
    const messages = list * cadence;
    const orders = messages * r.conv;
    const revenue = orders * seg.aov;
    const grossMargin = revenue * seg.marginPct;
    const msgCost = messages * seg.costPerMsg;
    // Each send removes a share of the remaining list; compound across the week's sends.
    const keep = Math.pow(1 - r.optOut - r.block, cadence);
    const lost = list * (1 - keep);
    const share = r.optOut + r.block > 0 ? r.optOut / (r.optOut + r.block) : 0;
    const optOuts = lost * share;
    const blocks = lost - optOuts;
    t.messages += messages; t.orders += orders; t.revenue += revenue; t.grossMargin += grossMargin;
    t.msgCost += msgCost; t.optOuts += optOuts; t.blocks += blocks;
    list = list - lost + seg.weeklyGrowth;
    series.push({ week: w, listStart: list + lost - seg.weeklyGrowth, listEnd: list, messages, revenue, profit: grossMargin - msgCost });
  }
  const profit = t.grossMargin - t.msgCost;
  return {
    segment: seg.name,
    cadence,
    rates: r,
    ...t,
    profit,
    revenuePerMsg: t.messages ? t.revenue / t.messages : 0,
    profitPerMsg: t.messages ? profit / t.messages : 0,
    costPerMsg: seg.costPerMsg,
    endList: list,
    listChangePct: seg.listSize ? (list - seg.listSize) / seg.listSize : 0,
    series,
  };
}

export const THRESHOLDS = {
  blockWarn: 0.003,   // 0.3% blocks per message: quality-rating risk, throttle
  blockPause: 0.008,  // 0.8% blocks per message: pause and fix the content/targeting
  minGain: 0.05,      // need a 5% profit improvement to recommend a change
  maxListDecay: 0.15, // never recommend a cadence that shrinks the list more than 15% in 12 weeks
};

/**
 * Profit-maximising cadence over the horizon among the candidate cadences.
 * List-health guardrail: cadences that shrink the list by more than maxListDecay over the horizon
 * are excluded (unless every option breaks it), so the lab never "wins" by burning the audience.
 */
export function optimalCadence(input, options = CADENCE_OPTIONS, weeks = HORIZON_WEEKS, maxListDecay = THRESHOLDS.maxListDecay) {
  const runs = options.map((c) => simulateSegment(input, c, weeks));
  const eligible = runs.filter((r) => r.listChangePct >= -maxListDecay);
  const pool = eligible.length ? eligible : runs;
  let best = pool[0];
  for (const r of pool) if (r.profit > best.profit + 1e-9) best = r;
  return { best, runs, guardrailApplied: eligible.length < runs.length };
}


/**
 * Verdict for a segment at its current cadence.
 * Pause: losing money per message, or block rate past the pause line.
 * Throttle: sending less earns more, or block rate past the warning line.
 * Push: sending more earns meaningfully more and blocks are under control.
 * Hold: current cadence is within reach of the optimum.
 */
export function cadenceVerdict(input, thresholds = THRESHOLDS, options = CADENCE_OPTIONS, weeks = HORIZON_WEEKS) {
  const seg = normaliseSegment(input);
  const current = simulateSegment(seg, seg.currentCadence, weeks);
  const { best, runs } = optimalCadence(seg, options, weeks, thresholds.maxListDecay ?? THRESHOLDS.maxListDecay);
  const gain = current.profit !== 0 ? (best.profit - current.profit) / Math.abs(current.profit) : (best.profit > 0 ? Infinity : 0);
  const reasons = [];
  let verdict = 'Hold';
  const block = current.rates.block;
  if (current.profitPerMsg <= 0 || block >= thresholds.blockPause) {
    verdict = 'Pause';
    if (current.profitPerMsg <= 0) reasons.push('Each message costs more than the margin it brings back.');
    if (block >= thresholds.blockPause) reasons.push(`Block rate ${(block * 100).toFixed(2)}% per message is past the ${(thresholds.blockPause * 100).toFixed(1)}% pause line.`);
    if (best.profit <= 0) reasons.push('No tested cadence is profitable: fix offer, targeting or creative before sending again.');
    else reasons.push(`Restart at ${best.cadence}/week once fixed.`);
  } else if ((best.cadence < seg.currentCadence && gain >= thresholds.minGain) || block >= thresholds.blockWarn) {
    verdict = 'Throttle';
    if (best.cadence < seg.currentCadence) reasons.push(`${best.cadence}/week earns ${pct(gain)} more 12-week profit than ${seg.currentCadence}/week.`);
    if (block >= thresholds.blockWarn) reasons.push(`Block rate ${(block * 100).toFixed(2)}% per message risks the sender quality rating.`);
  } else if (best.cadence > seg.currentCadence && gain >= thresholds.minGain) {
    verdict = 'Push';
    reasons.push(`${best.cadence}/week earns ${pct(gain)} more 12-week profit; list ends ${pct(best.listChangePct, true)} vs today.`);
  } else {
    reasons.push(`Current ${seg.currentCadence}/week is within ${pct(thresholds.minGain)} of the best tested cadence.`);
  }
  const recommended = verdict === 'Throttle' && best.cadence >= seg.currentCadence
    ? Math.max(...options.filter((c) => c < seg.currentCadence), options[0])
    : best.cadence;
  return { segment: seg.name, verdict, reasons, current, best, recommendedCadence: verdict === 'Hold' ? seg.currentCadence : (verdict === 'Pause' && best.profit <= 0 ? 0 : recommended), gain, runs };
}

function pct(x, signed = false) {
  if (!Number.isFinite(x)) return 'n/a';
  const s = (x * 100).toFixed(1) + '%';
  return signed && x > 0 ? '+' + s : s;
}

export function portfolioSummary(segments, thresholds = THRESHOLDS) {
  const verdicts = segments.map((s) => cadenceVerdict(s, thresholds));
  const sum = (k, pick) => verdicts.reduce((a, v) => a + v[pick][k], 0);
  return {
    verdicts,
    currentProfit: sum('profit', 'current'),
    bestProfit: sum('profit', 'best'),
    currentMessages: sum('messages', 'current'),
    currentOptOuts: sum('optOuts', 'current') + sum('blocks', 'current'),
    bestOptOuts: sum('optOuts', 'best') + sum('blocks', 'best'),
  };
}

/* ---------------- Reply triage ---------------- */

export const INTENTS = ['opt_out', 'order_issue', 'complaint', 'buy_intent', 'product_question', 'other'];

export const INTENT_LABELS = {
  buy_intent: 'Buy intent',
  product_question: 'Product question',
  order_issue: 'Order / delivery issue',
  complaint: 'Complaint',
  opt_out: 'Opt-out / STOP',
  other: 'Other',
};

export const ROUTING = {
  opt_out: { owner: 'Automation (compliance)', slaMinutes: 0, priority: 'P0', action: 'Suppress the number from all broadcasts now and send a single confirmation. Do not market to it again.' },
  complaint: { owner: 'CX lead', slaMinutes: 60, priority: 'P1', action: 'Apologise, take it to a 1:1 chat, log the root cause and offer a fix before any further broadcast.' },
  order_issue: { owner: 'CX / logistics', slaMinutes: 120, priority: 'P1', action: 'Pull the order ID, share tracking or a delivery ETA and set a follow-up reminder.' },
  buy_intent: { owner: 'Sales / chat commerce', slaMinutes: 15, priority: 'P1', action: 'Reply with price, stock and a direct checkout or catalogue link while intent is hot.' },
  product_question: { owner: 'Product specialist', slaMinutes: 240, priority: 'P2', action: 'Answer with the relevant product detail and one helpful link; tag the question for FAQ content.' },
  other: { owner: 'Marketing inbox', slaMinutes: 1440, priority: 'P3', action: 'Review in the daily sweep; add new patterns to the rules if they repeat.' },
};

// Keyword rules: [pattern, weight]. Patterns run on lower-cased, de-accented text with word boundaries where useful.
export const RULES = {
  opt_out: [
    [/^\s*(stop|unsubscribe|unsub|cancel|end|quit|optout|opt out)\s*[.!]*\s*$/, 10],
    [/\bstop\b/, 4], [/\bstop (messaging|sending|texting|msging|these|this)\b/, 6], [/\bunsubscribe\b/, 6], [/\bopt ?out\b/, 6], [/\bremove me\b/, 6],
    [/\b(don'?t|do not|dont) (message|msg|text|send)\b/, 6], [/\bno more (messages|msgs|texts)\b/, 6],
    [/\bband karo\b/, 6], [/\bband kar(o|do|dijiye)?\b/, 4], [/\bmat bhej(o|na|iye)?\b/, 6],
    [/\b(msg|message|messages) (mat|na) (karo|bhejo)\b/, 6], [/\bspam\b/, 3], [/\bblock (kar|kardunga|karunga)/, 4],
  ],
  order_issue: [
    [/\border kab\b/, 6], [/\bkab (aayega|aaega|milega|ayega)\b/, 5], [/\babhi tak nahi (aaya|aya|mila)\b/, 6],
    [/\bwhere is my (order|parcel|package)\b/, 6], [/\b(not|never) (received|delivered|arrived)\b/, 5],
    [/\b(tracking|track|awb|shipment|courier|dispatch(ed)?)\b/, 3], [/\bdeliver(y|ed)?\b/, 2],
    [/\border( id| no| number)?\b.*\d{3,}/, 3], [/\b(wrong|missing) (item|product|size|order)\b/, 5],
    [/\b(damaged|leak(ed|ing)?|broken seal)\b/, 4], [/\b(refund|return|exchange|replace(ment)?)\b/, 3], [/\bdelay(ed)?\b/, 3],
  ],
  complaint: [
    [/\b(worst|terrible|horrible|pathetic|disgusting|useless)\b/, 5], [/\b(fraud|scam|cheat(ed|ing)?|fake)\b/, 5],
    [/\b(bekar|bekaar|ghatiya|bakwas|faltu)\b/, 5], [/\b(disappointed|unhappy|angry|frustrated)\b/, 4],
    [/\b(rash|allergic|irritation|reaction|burning)\b/, 4], [/\brude\b/, 4], [/\bcomplain(t)?\b/, 4],
    [/\bconsumer (court|forum)\b/, 6], [/\bnot happy\b/, 4], [/\bpaisa barbaad\b/, 5], [/\bwaste of money\b/, 5],
  ],
  buy_intent: [
    [/\bkitne ka\b/, 6], [/\bkitna (hai|h|ka)\b/, 5], [/\b(price|cost|rate|mrp)\b/, 3], [/\bhow much\b/, 5],
    [/\b(buy|purchase|order karna|order karni|book)\b/, 4], [/\bi want\b/, 3], [/\bchahiye\b/, 4], [/\b(want|need) (to )?(buy|order|one|two|2|3)\b/, 5],
    [/\b(send|share|bhejo) (the )?(link|catalogue|catalog)\b/, 5], [/\blink (bhejo|do|please|pls|send)\b/, 5],
    [/\bcod\b/, 3], [/\bin stock\b/, 3], [/\b(discount|offer|coupon|code) (milega|available|valid|chalega)\b/, 4],
    [/\badd to (cart|my order)\b/, 4], [/\b(lena hai|le lunga|le lungi)\b/, 5], [/\binterested\b/, 3],
  ],
  product_question: [
    [/\?/, 1], [/\bhow (to|do i|should i) (use|apply)\b/, 5], [/\b(ingredients?|contains?|paraben|sulphate|sulfate|vegan|cruelty)\b/, 4],
    [/\b(suitable|safe) for\b/, 4], [/\b(which|kaunsa|konsa) (one|shade|size|variant)\b/, 4], [/\b(shelf life|expiry|expire)\b/, 4],
    [/\bkya (ye|yeh|isme|is me)\b/, 4], [/\b(difference between|vs)\b/, 3], [/\bsize (chart|guide)\b/, 4], [/\b(oily|dry|sensitive) skin\b/, 3],
    [/\bkaise (use|lagaye|lagana)\b/, 5],
  ],
};

function normaliseText(text) {
  return String(text || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim();
}

/**
 * Rule-based intent classifier. Returns the top intent, a 0-1 confidence and matched patterns.
 * Opt-out always wins when matched with enough weight: honouring STOP is a compliance rule, not a guess.
 */
export function classifyReply(text) {
  const t = normaliseText(text);
  const scores = Object.fromEntries(INTENTS.map((i) => [i, 0]));
  const matched = [];
  if (!t) return { intent: 'other', confidence: 0, scores, matched, method: 'rules' };
  for (const intent of INTENTS) {
    if (intent === 'other') continue;
    for (const [re, w] of RULES[intent]) {
      const m = t.match(re);
      if (m) { scores[intent] += w; matched.push(`${intent}:${m[0].trim()}`); }
    }
  }
  if (scores.opt_out >= 6) {
    return { intent: 'opt_out', confidence: Math.min(1, scores.opt_out / 10), scores, matched, method: 'rules' };
  }
  let intent = 'other';
  let top = 0;
  for (const i of INTENTS) { // INTENTS is priority-ordered, so ties go to the more urgent intent
    if (i !== 'other' && scores[i] > top) { top = scores[i]; intent = i; }
  }
  if (top < 2) return { intent: 'other', confidence: top ? 0.2 : 0, scores, matched, method: 'rules' };
  const total = Object.values(scores).reduce((a, b) => a + b, 0);
  const confidence = Math.min(1, (top / total) * Math.min(1, top / 6));
  return { intent, confidence: Math.round(confidence * 100) / 100, scores, matched, method: 'rules' };
}

/** Zero-shot labels used by the optional in-browser model, mapped back to intents. */
export const ZERO_SHOT_LABELS = {
  'wants to buy a product': 'buy_intent',
  'asking a question about a product': 'product_question',
  'a problem with an order or delivery': 'order_issue',
  'an angry complaint': 'complaint',
  'wants to stop receiving messages': 'opt_out',
  'casual chat or thanks': 'other',
};

/** Merge a rule result with an optional model result ({labels, scores}). Rules keep authority over opt-outs. */
export function mergeWithModel(ruleResult, modelOutput, minModelScore = 0.5) {
  if (!modelOutput || !modelOutput.labels?.length) return ruleResult;
  const intent = ZERO_SHOT_LABELS[modelOutput.labels[0]] || 'other';
  const score = modelOutput.scores[0];
  if (ruleResult.intent === 'opt_out') return { ...ruleResult, modelIntent: intent, modelScore: score };
  if (intent === 'opt_out' && score >= minModelScore) {
    return { ...ruleResult, intent: 'opt_out', confidence: score, method: 'model', modelIntent: intent, modelScore: score };
  }
  const useModel = (ruleResult.intent === 'other' || ruleResult.confidence < 0.5) && score >= minModelScore;
  return useModel
    ? { ...ruleResult, intent, confidence: Math.round(score * 100) / 100, method: 'model', modelIntent: intent, modelScore: score }
    : { ...ruleResult, modelIntent: intent, modelScore: score };
}

/** Route a classified reply: owner, SLA, priority, next action and due time. */
export function routeReply(reply, classification, now = null) {
  const r = ROUTING[classification.intent] || ROUTING.other;
  let dueAt = null;
  let breached = null;
  const received = reply.received_at ? Date.parse(reply.received_at) : NaN;
  if (Number.isFinite(received)) {
    dueAt = new Date(received + r.slaMinutes * 60000).toISOString();
    if (now != null) breached = Date.parse(now) > received + r.slaMinutes * 60000;
  }
  return { ...reply, intent: classification.intent, intentLabel: INTENT_LABELS[classification.intent], confidence: classification.confidence, method: classification.method, owner: r.owner, priority: r.priority, slaMinutes: r.slaMinutes, nextAction: r.action, dueAt, breached };
}

export function triageReplies(replies, { now = null, classify = classifyReply } = {}) {
  const rows = replies.map((rep) => routeReply(rep, classify(rep.message), now));
  const counts = Object.fromEntries(INTENTS.map((i) => [i, 0]));
  for (const r of rows) counts[r.intent]++;
  const priorityOrder = { P0: 0, P1: 1, P2: 2, P3: 3 };
  rows.sort((a, b) => priorityOrder[a.priority] - priorityOrder[b.priority] || (a.dueAt || '').localeCompare(b.dueAt || ''));
  const breached = rows.filter((r) => r.breached).length;
  return { rows, counts, total: rows.length, breached, optOutShare: rows.length ? counts.opt_out / rows.length : 0, buyShare: rows.length ? counts.buy_intent / rows.length : 0 };
}

/* ---------------- CSV ---------------- */

export function parseCSV(text) {
  const rows = [];
  let row = [], field = '', q = false;
  const s = String(text).replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) {
      if (ch === '"') { if (s[i + 1] === '"') { field += '"'; i++; } else q = false; }
      else field += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
    } else field += ch;
  }
  if (q) throw new Error('CSV has an unclosed quote');
  row.push(field);
  if (row.some((c) => c !== '')) rows.push(row);
  return rows;
}

const MESSAGE_ALIASES = ['message', 'text', 'reply', 'body', 'content'];

/** Parse replies CSV into objects. Requires a message column (or alias); other columns pass through. */
export function parseRepliesCSV(text) {
  const rows = parseCSV(text);
  if (!rows.length) throw new Error('CSV is empty');
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const msgIdx = header.findIndex((h) => MESSAGE_ALIASES.includes(h));
  if (msgIdx < 0) throw new Error('CSV needs a "message" column (or text/reply/body)');
  const errors = [];
  const out = [];
  rows.slice(1).forEach((r, i) => {
    const obj = {};
    header.forEach((h, j) => { obj[h === header[msgIdx] ? 'message' : h] = (r[j] ?? '').trim(); });
    if (!obj.message) errors.push(`Row ${i + 2}: empty message skipped`);
    else { if (!obj.id) obj.id = `R${String(i + 1).padStart(3, '0')}`; out.push(obj); }
  });
  return { replies: out, errors };
}

export function toCSV(rows, columns) {
  const esc = (v) => {
    const s = v == null ? '' : String(v);
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  return [columns.join(','), ...rows.map((r) => columns.map((c) => esc(r[c])).join(','))].join('\n') + '\n';
}

export const EXPORT_COLUMNS = ['id', 'received_at', 'segment', 'message', 'intent', 'confidence', 'method', 'owner', 'priority', 'slaMinutes', 'dueAt', 'nextAction'];

/* ---------------- Markdown readout ---------------- */

export function markdownReadout({ brand = 'Demo brand', currency = 'INR', segments = [], triage = null, synthetic = true }) {
  const p = portfolioSummary(segments);
  const m = (v) => formatMoney(v, currency);
  const lines = [];
  lines.push(`# ReplyRoute readout: ${brand}`, '');
  if (synthetic) lines.push('> Synthetic demo data for a fictional brand. Message costs are illustrative inputs, not real platform prices.', '');
  lines.push('## Broadcast cadence (12-week simulation)', '');
  lines.push(`- Profit at current cadence: **${m(p.currentProfit)}**; at recommended cadences: **${m(p.bestProfit)}** (${m(p.bestProfit - p.currentProfit)} difference)`);
  lines.push(`- Subscribers lost to opt-outs and blocks: ${Math.round(p.currentOptOuts).toLocaleString('en')} now vs ${Math.round(p.bestOptOuts).toLocaleString('en')} at the best cadences`, '');
  lines.push('| Segment | Now /wk | Verdict | Best /wk | Rev/msg | Cost/msg | Block/msg | List change | Why |');
  lines.push('| --- | --- | --- | --- | --- | --- | --- | --- | --- |');
  for (const v of p.verdicts) {
    lines.push(`| ${v.segment} | ${v.current.cadence} | **${v.verdict}** | ${v.recommendedCadence} | ${formatMoney(v.current.revenuePerMsg, currency, 2)} | ${formatMoney(v.current.costPerMsg, currency, 2)} | ${(v.current.rates.block * 100).toFixed(2)}% | ${(v.current.listChangePct * 100).toFixed(1)}% | ${v.reasons.join(' ')} |`);
  }
  if (triage) {
    lines.push('', '## Reply triage', '', `- ${triage.total} replies; ${(triage.buyShare * 100).toFixed(0)}% buy intent, ${(triage.optOutShare * 100).toFixed(0)}% opt-outs${triage.breached ? `; ${triage.breached} past SLA` : ''}`, '');
    lines.push('| Intent | Count | Owner | SLA | Next action |', '| --- | --- | --- | --- | --- |');
    for (const i of INTENTS) {
      const r = ROUTING[i];
      lines.push(`| ${INTENT_LABELS[i]} | ${triage.counts[i]} | ${r.owner} | ${r.slaMinutes ? r.slaMinutes + ' min' : 'Immediate'} | ${r.action} |`);
    }
  }
  lines.push('', '## Next steps', '', '1. Apply the cadence changes for one fortnight and re-check block rate and revenue per message.', '2. Clear P0/P1 replies first; feed repeated product questions into FAQ and broadcast content.', '3. Re-run with real costs and conversion rates from your own messaging and order data.', '');
  return lines.join('\n');
}
