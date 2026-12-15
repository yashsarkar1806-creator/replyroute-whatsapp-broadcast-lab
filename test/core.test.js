import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  simulateSegment, ratesAt, normaliseSegment, optimalCadence, cadenceVerdict, portfolioSummary, convert, formatMoney,
  classifyReply, mergeWithModel, routeReply, triageReplies, parseCSV, parseRepliesCSV, toCSV, markdownReadout,
  EXPORT_COLUMNS, INTENTS, ROUTING, THRESHOLDS,
} from '../src/replyroute.js';
import { DEMO_SEGMENTS, DEMO_REPLIES, DEMO_NOW } from '../src/demo-data.js';
import { validateWaitlist, PLANS } from '../src/waitlist.js';

const seg = { name: 'Test', listSize: 10000, currentCadence: 1, baseConv: 0.01, fatigue: 0, aov: 1000, marginPct: 0.5, costPerMsg: 1, baseOptOut: 0, baseBlock: 0, churnSensitivity: 0, weeklyGrowth: 0 };
const close = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

test('simulation with no churn: hand-checked weekly economics', () => {
  const r = simulateSegment(seg, 1, 12);
  close(r.messages, 120000);
  close(r.revenue, 120000 * 0.01 * 1000);
  close(r.profit, r.revenue * 0.5 - 120000);
  close(r.revenuePerMsg, 10);
  close(r.endList, 10000);
  assert.equal(r.series.length, 12);
});

test('list decays by compounding opt-outs and blocks per send', () => {
  const r = simulateSegment({ ...seg, baseOptOut: 0.01, baseBlock: 0.01 }, 2, 1);
  close(r.endList, 10000 * Math.pow(0.98, 2));
  close(r.optOuts, r.blocks); // equal rates split losses evenly
  close(r.optOuts + r.blocks, 10000 - r.endList);
});

test('weekly growth adds subscribers each week', () => {
  const r = simulateSegment({ ...seg, weeklyGrowth: 100 }, 1, 12);
  close(r.endList, 11200);
});

test('fatigue lowers conversion per message and churn sensitivity raises opt-outs as cadence rises', () => {
  const s = normaliseSegment({ ...seg, fatigue: 0.5, baseOptOut: 0.002, churnSensitivity: 1 });
  const r1 = ratesAt(s, 1), r3 = ratesAt(s, 3);
  close(r3.conv, 0.01 / 2);
  close(r3.optOut, 0.006);
  assert.ok(r3.conv < r1.conv && r3.optOut > r1.optOut);
});

test('invalid cadence throws', () => {
  assert.throws(() => simulateSegment(seg, 0));
  assert.throws(() => normaliseSegment({ ...seg, currentCadence: -1 }));
});

test('optimal cadence has an interior optimum when fatigue and churn bite', () => {
  const s = { ...seg, fatigue: 0.5, baseOptOut: 0.003, baseBlock: 0.001, churnSensitivity: 0.6 };
  const { best, runs } = optimalCadence(s, [0.5, 1, 2, 3, 4, 5, 7], 12, 1); // guardrail off
  assert.ok(best.cadence > 0.5 && best.cadence < 7, `best ${best.cadence}`);
  for (const r of runs) assert.ok(best.profit >= r.profit);
});

test('list-health guardrail excludes cadences that burn the list', () => {
  const s = { ...seg, baseConv: 0.05, baseOptOut: 0.01, churnSensitivity: 0.2 };
  const free = optimalCadence(s, undefined, 12, 1);
  const guarded = optimalCadence(s, undefined, 12, 0.15);
  assert.ok(guarded.best.listChangePct >= -0.15 || guarded.runs.every((r) => r.listChangePct < -0.15));
  assert.ok(guarded.best.cadence <= free.best.cadence);
});

test('verdict: Pause when messages lose money', () => {
  const v = cadenceVerdict({ ...seg, baseConv: 0.0005 });
  assert.equal(v.verdict, 'Pause');
  assert.equal(v.recommendedCadence, 0);
});

test('verdict: Pause when block rate passes the pause line even if profitable', () => {
  const v = cadenceVerdict({ ...seg, baseBlock: THRESHOLDS.blockPause + 0.001 });
  assert.equal(v.verdict, 'Pause');
});

test('verdict: Throttle when sending less earns more', () => {
  const v = cadenceVerdict({ ...seg, currentCadence: 7, fatigue: 0.6, baseOptOut: 0.002, churnSensitivity: 0.3 });
  assert.equal(v.verdict, 'Throttle');
  assert.ok(v.recommendedCadence < 7);
});

test('verdict: Push when there is headroom and Hold when already near optimum', () => {
  const s = { ...seg, currentCadence: 0.5, fatigue: 0.2, baseOptOut: 0.0005, baseBlock: 0.0002, churnSensitivity: 0.2 };
  const push = cadenceVerdict(s);
  assert.equal(push.verdict, 'Push');
  assert.ok(push.recommendedCadence > 0.5);
  const hold = cadenceVerdict({ ...s, currentCadence: push.best.cadence });
  assert.equal(hold.verdict, 'Hold');
});

test('synthetic demo produces all four verdicts', () => {
  const verdicts = new Set(portfolioSummary(DEMO_SEGMENTS).verdicts.map((v) => v.verdict));
  assert.deepEqual([...verdicts].sort(), ['Hold', 'Pause', 'Push', 'Throttle']);
});

test('currency conversion and formatting', () => {
  close(convert(5500, 'INR', 'AUD', 55), 100);
  close(convert(2, 'AUD', 'INR', 55), 110);
  assert.equal(formatMoney(150000, 'INR'), '₹1,50,000');
  assert.equal(formatMoney(1234.5, 'AUD', 2), 'A$1,234.50');
  assert.throws(() => convert(1, 'INR', 'AUD', 0));
});

test('classifier: English intents', () => {
  const cases = {
    'STOP': 'opt_out', 'unsubscribe me please': 'opt_out', 'How much is the night cream?': 'buy_intent',
    'Where is my order? It is delayed': 'order_issue', 'Worst product, total fraud': 'complaint',
    'Is it suitable for sensitive skin?': 'product_question', 'thanks': 'other', '': 'other',
  };
  for (const [t, want] of Object.entries(cases)) assert.equal(classifyReply(t).intent, want, t);
});

test('classifier: Hinglish keywords', () => {
  const cases = {
    'band karo ye msgs': 'opt_out', 'mat bhejo please': 'opt_out', 'kitne ka hai?': 'buy_intent',
    'mujhe 2 chahiye': 'buy_intent', 'order kab aayega bhai': 'order_issue', 'abhi tak nahi aaya': 'order_issue',
    'ekdum ghatiya product': 'complaint', 'kaise use karna hai?': 'product_question',
  };
  for (const [t, want] of Object.entries(cases)) assert.equal(classifyReply(t).intent, want, t);
});

test('opt-out wins over other signals in the same message', () => {
  const c = classifyReply('Stop messaging me, worst brand, where is my order 12345');
  assert.equal(c.intent, 'opt_out');
});

test('model merge: rules keep authority over STOP; model fills gaps only when confident', () => {
  const stop = classifyReply('STOP');
  const m1 = mergeWithModel(stop, { labels: ['wants to buy a product'], scores: [0.99] });
  assert.equal(m1.intent, 'opt_out');
  const other = classifyReply('hmm not sure about this');
  assert.equal(mergeWithModel(other, { labels: ['an angry complaint'], scores: [0.8] }).intent, 'complaint');
  assert.equal(mergeWithModel(other, { labels: ['an angry complaint'], scores: [0.3] }).intent, 'other');
  const buy = classifyReply('kitne ka hai? link bhejo');
  assert.equal(mergeWithModel(buy, { labels: ['casual chat or thanks'], scores: [0.9] }).intent, 'buy_intent');
  assert.equal(mergeWithModel(other, { labels: ['wants to stop receiving messages'], scores: [0.7] }).intent, 'opt_out');
});

test('routing assigns owner, SLA, due time and breach flag', () => {
  const r = routeReply({ id: 'x', message: 'kitne ka', received_at: '2026-12-14T10:00:00Z' }, { intent: 'buy_intent', confidence: 0.9, method: 'rules' }, '2026-12-14T10:30:00Z');
  assert.equal(r.owner, ROUTING.buy_intent.owner);
  assert.equal(r.dueAt, '2026-12-14T10:15:00.000Z');
  assert.equal(r.breached, true);
  for (const i of INTENTS) assert.ok(ROUTING[i].action.length > 10);
});

test('triage of synthetic replies covers every intent and sorts P0 first', () => {
  const t = triageReplies(DEMO_REPLIES, { now: DEMO_NOW });
  assert.equal(t.total, DEMO_REPLIES.length);
  for (const i of INTENTS) assert.ok(t.counts[i] > 0, i);
  assert.equal(t.rows[0].priority, 'P0');
  assert.equal(Object.values(t.counts).reduce((a, b) => a + b, 0), t.total);
});

test('CSV parser handles quotes, commas, newlines, CRLF and BOM', () => {
  const rows = parseCSV('\uFEFFid,message\r\n1,"Hello, ""friend"""\r\n2,"line1\nline2"\r\n\r\n');
  assert.deepEqual(rows, [['id', 'message'], ['1', 'Hello, "friend"'], ['2', 'line1\nline2']]);
  assert.throws(() => parseCSV('a,"b'));
});

test('replies CSV: aliases, auto IDs, skipped empties, missing column error', () => {
  const { replies, errors } = parseRepliesCSV('Text,segment\nkitne ka hai,VIP\n,VIP\nSTOP,Lapsed\n');
  assert.equal(replies.length, 2);
  assert.equal(replies[0].message, 'kitne ka hai');
  assert.equal(replies[0].id, 'R001');
  assert.equal(errors.length, 1);
  assert.throws(() => parseRepliesCSV('id,foo\n1,2'), /message/);
});

test('CSV export round-trips through the parser', () => {
  const t = triageReplies(DEMO_REPLIES.slice(0, 5), { now: DEMO_NOW });
  const csv = toCSV(t.rows, EXPORT_COLUMNS);
  const back = parseRepliesCSV(csv).replies;
  assert.equal(back.length, 5);
  assert.deepEqual(back.map((r) => r.message).sort(), t.rows.map((r) => r.message).sort());
});

test('Markdown readout contains verdicts, triage and the synthetic/illustrative disclaimer', () => {
  const md = markdownReadout({ brand: 'B', currency: 'AUD', segments: DEMO_SEGMENTS, triage: triageReplies(DEMO_REPLIES, { now: DEMO_NOW }) });
  assert.match(md, /Synthetic demo data/);
  assert.match(md, /illustrative/);
  for (const v of ['Push', 'Hold', 'Throttle', 'Pause']) assert.match(md, new RegExp(`\\*\\*${v}\\*\\*`));
  assert.match(md, /A\$/);
  assert.match(md, /Opt-out \/ STOP/);
});

test('waitlist validation', () => {
  const ok = validateWaitlist({ name: 'Asha', email: 'asha@brand.in', company: 'Brand', country: 'IN', listSize: '10k-50k', consent: true });
  assert.equal(ok.valid, true);
  const bad = validateWaitlist({ name: 'A', email: 'nope', company: '', country: 'US', listSize: '', consent: false });
  assert.deepEqual(Object.keys(bad.errors).sort(), ['company', 'consent', 'country', 'email', 'listSize', 'name']);
  for (const p of Object.values(PLANS)) assert.ok(p.INR > 0 && p.AUD > 0);
});
