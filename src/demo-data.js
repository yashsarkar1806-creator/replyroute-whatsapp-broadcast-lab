// SYNTHETIC demo data for a FICTIONAL brand ("Haldi Hollow", Indian D2C skincare).
// Every number and message below is invented for demonstration. Message costs are illustrative inputs only.

export const DEMO_BRAND = 'Haldi Hollow (fictional D2C skincare)';

// Money values are in INR. The app converts them with the user-editable INR-per-AUD rate.
export const DEMO_SEGMENTS = [
  { name: 'VIP repeat buyers', listSize: 4000, currentCadence: 1, baseConv: 0.022, fatigue: 0.35, aov: 1800, marginPct: 0.6, costPerMsg: 0.8, baseOptOut: 0.0015, baseBlock: 0.0005, churnSensitivity: 0.4, weeklyGrowth: 40 },
  { name: 'One-time buyers (last 90 days)', listSize: 18000, currentCadence: 4, baseConv: 0.006, fatigue: 0.5, aov: 1100, marginPct: 0.55, costPerMsg: 0.8, baseOptOut: 0.003, baseBlock: 0.0012, churnSensitivity: 0.6, weeklyGrowth: 300 },
  { name: 'Lapsed buyers (180+ days)', listSize: 30000, currentCadence: 3, baseConv: 0.0009, fatigue: 0.6, aov: 900, marginPct: 0.5, costPerMsg: 0.8, baseOptOut: 0.006, baseBlock: 0.004, churnSensitivity: 0.7, weeklyGrowth: 0 },
  { name: 'Skin-quiz leads (no purchase yet)', listSize: 12000, currentCadence: 1, baseConv: 0.006, fatigue: 0.2, aov: 950, marginPct: 0.55, costPerMsg: 0.8, baseOptOut: 0.002, baseBlock: 0.0008, churnSensitivity: 0.3, weeklyGrowth: 250 },
  { name: 'Festive-sale subscribers', listSize: 9000, currentCadence: 2, baseConv: 0.004, fatigue: 0.35, aov: 1300, marginPct: 0.5, costPerMsg: 0.8, baseOptOut: 0.0025, baseBlock: 0.0011, churnSensitivity: 0.5, weeklyGrowth: 60 },
];

const base = Date.parse('2026-12-14T09:00:00+05:30');
const at = (mins) => new Date(base + mins * 60000).toISOString();

const MESSAGES = [
  ['One-time buyers (last 90 days)', 'STOP'],
  ['Lapsed buyers (180+ days)', 'Band karo ye messages roz roz'],
  ['VIP repeat buyers', 'Kitne ka hai the saffron night cream? Link bhejo'],
  ['Skin-quiz leads (no purchase yet)', 'Is the vitamin C serum suitable for sensitive skin?'],
  ['One-time buyers (last 90 days)', 'Order kab aayega? Order no 48213 placed 6 days ago'],
  ['Lapsed buyers (180+ days)', 'Worst product, got a rash after 2 days. Very disappointed'],
  ['Festive-sale subscribers', 'Is the 30% off code valid on the gift box? I want to buy 2'],
  ['VIP repeat buyers', 'Thank you!'],
  ['One-time buyers (last 90 days)', 'Please remove me from this list'],
  ['Skin-quiz leads (no purchase yet)', 'Kaise use karna hai ubtan mask? Daily ya weekly?'],
  ['Festive-sale subscribers', 'Mujhe kumkumadi oil chahiye, COD available?'],
  ['One-time buyers (last 90 days)', 'Received wrong item, I ordered the 50ml but got 15ml'],
  ['Lapsed buyers (180+ days)', 'Msg mat karo please, spam lag raha hai'],
  ['VIP repeat buyers', 'Does the sunscreen contain parabens?'],
  ['Skin-quiz leads (no purchase yet)', 'How much for the starter kit?'],
  ['One-time buyers (last 90 days)', 'Abhi tak nahi aaya parcel, tracking bhi update nahi ho raha'],
  ['Festive-sale subscribers', 'ghatiya packaging, bottle leaked and customer care was rude'],
  ['Lapsed buyers (180+ days)', 'unsubscribe'],
  ['VIP repeat buyers', 'Add the lip balm to my order please, interested in the combo too'],
  ['Skin-quiz leads (no purchase yet)', 'Which one is better for oily skin, gel or cream?'],
  ['One-time buyers (last 90 days)', 'Need a refund, the jar arrived damaged'],
  ['Festive-sale subscribers', 'ok'],
  ['Lapsed buyers (180+ days)', "Don't message me again"],
  ['VIP repeat buyers', 'Le lungi 2 face wash, kitna hai total with shipping?'],
  ['Skin-quiz leads (no purchase yet)', 'Shelf life kitni hai is serum ki?'],
  ['One-time buyers (last 90 days)', 'Where is my order? It has been delayed twice'],
  ['Festive-sale subscribers', 'Fake discount, price was increased before the sale. Cheated'],
  ['Skin-quiz leads (no purchase yet)', 'Send the catalogue please'],
  ['Lapsed buyers (180+ days)', 'Who is this?'],
  ['VIP repeat buyers', 'Kya ye cruelty free hai?'],
  ['One-time buyers (last 90 days)', 'mat bhejo yaar itne msgs, din me 2 baar'],
  ['Festive-sale subscribers', 'Is the gift box in stock? Want to order one for Diwali gifting'],
  ['Skin-quiz leads (no purchase yet)', 'Good morning'],
  ['Lapsed buyers (180+ days)', 'Paisa barbaad, koi result nahi mila'],
  ['VIP repeat buyers', 'Difference between the night cream and the night gel?'],
  ['One-time buyers (last 90 days)', 'Courier says delivered but I never received it'],
  ['Festive-sale subscribers', 'stop.'],
  ['Skin-quiz leads (no purchase yet)', 'interested, how much for 3 months supply?'],
];

export const DEMO_REPLIES = MESSAGES.map(([segment, message], i) => ({
  id: `R${String(i + 1).padStart(3, '0')}`,
  received_at: at(i * 17),
  segment,
  message,
}));

// "Now" for SLA checks in the demo, so breaches are reproducible.
export const DEMO_NOW = at(MESSAGES.length * 17 + 30);
