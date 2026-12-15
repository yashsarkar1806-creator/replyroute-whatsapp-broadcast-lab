# ReplyRoute: startup brief

> **Fictional startup concept** written as a portfolio exercise. There is no real company, customer, revenue or funding behind it. Demo numbers are synthetic, and message costs are illustrative inputs, not real platform prices.

## One-liner
ReplyRoute helps D2C brands in India and Australia find the most profitable WhatsApp and SMS broadcast cadence for each segment, and makes sure every reply (buy intent, questions, order issues, complaints, STOP) reaches the right owner within an SLA.

## Problem
1. **Over-sending looks like growth.** Every extra broadcast brings in some orders, so the send calendar keeps filling up. The costs come later and are easy to miss: opt-outs, blocks, a shrinking reachable list and falling revenue per message.
2. **One tired segment can hurt the whole sender.** Blocks and reports can lower a business number's quality rating and limit how much it can send, so over-messaging lapsed buyers can hold back VIP campaigns too.
3. **Replies are a revenue and risk queue that nobody owns.** After a broadcast, the inbox fills with "kitne ka hai?", "order kab aayega?", complaints and "band karo". Buy intent goes cold, complaints turn into public reviews, and opt-outs that aren't honoured quickly create compliance and trust risk.
4. **Tools report sends, not economics.** Broadcast tools show delivered and read rates. CRM teams still have to work out profit per message, list decay and the right cadence in spreadsheets, if at all.

## Target customer
- **Primary:** CRM, retention and lifecycle leads at D2C brands (beauty, personal care, food, fashion, home) with 10k–150k opted-in WhatsApp/SMS contacts, where broadcasts are a meaningful revenue channel.
- **Secondary:** founders of smaller D2C brands who run broadcasts themselves, and CX / chat-commerce teams who handle the replies.
- **Markets:** India (WhatsApp-first, lots of Hinglish replies, COD questions) and Australia (SMS plus growing WhatsApp use, stricter expectations about consent and unsubscribing).

## Product
1. **Broadcast economics lab:** a 12-week simulation per segment and cadence, covering revenue per message, profit per message, cost per message (an editable input), opt-out and block rate, and list decay. It gives a Push / Hold / Throttle / Pause verdict and the profit-maximising cadence under a list-health guardrail, so it never "wins" by burning more than 15% of the list.
2. **Reply triage:** a fast, auditable rule-based classifier (English and Hinglish), plus an optional on-device zero-shot model for replies the rules miss. Each intent maps to an owner, a priority, an SLA and a suggested next action. Opt-outs are always rule-led: the model can add one but never remove one.
3. **Readouts:** a triaged CSV for the helpdesk and a Markdown readout for the weekly CRM review, in INR or AUD.

## Positioning
For D2C CRM teams who send WhatsApp and SMS broadcasts, ReplyRoute is the **cadence and reply-ops layer** that sits next to the broadcast tool you already use. Broadcast platforms help you send. ReplyRoute tells you **how often to send, to whom, and what to do with the replies**, in profit terms, while protecting list health and sender quality.

## Go-to-market
1. **Founder-led content:** "broadcast teardown" posts on LinkedIn and X that model cadence economics with public-style synthetic examples; a free cadence calculator (the demo) as the lead magnet.
2. **Partnerships:** agencies and freelancers who run WhatsApp marketing for D2C brands. They get a white-label readout to use in client reviews.
3. **Integrations as distribution:** listings on broadcast-platform and helpdesk app marketplaces once CSV import/export is replaced with API connectors.
4. **Land and expand:** start with a free audit of one segment, convert to Starter, and grow into Growth as the brand adds AI triage and SLA alerts.
5. **Sequencing:** India first (larger WhatsApp-commerce base, Hinglish handling as a wedge), then Australia through agencies.

## Pricing (concept, monthly, excl. GST)
| Tier | INR | AUD | For |
| --- | --- | --- | --- |
| Starter | ₹2,999 | A$79 | One brand, up to 25k contacts, rule-based triage |
| Growth | ₹9,999 | A$249 | Up to 150k contacts, cadence lab, routing + SLA alerts, in-browser AI triage |
| Scale | ₹24,999 | A$599 | Multi-brand, custom intents, CRM/helpdesk export, quarterly cadence review |

Reasoning: price against the value of a few recovered orders a month and the cost of a CRM analyst's time, not per message. Messaging costs stay with the customer's provider, so ReplyRoute never marks up sends.

## Key metrics
- **North star:** *profit per 1,000 broadcast messages sent* across customer accounts. It goes up when brands send smarter, not just more.
- Supporting: list-health index (12-week list change at the recommended cadence), opt-out + block rate per message, median first-response time for buy-intent replies, share of replies resolved within SLA, opt-out suppression time (target: immediate).
- Business: audit → paid conversion, net revenue retention, agency-sourced share of new accounts.

## Risks and mitigations
| Risk | Mitigation |
| --- | --- |
| Model assumptions (fatigue, churn sensitivity) are wrong for a brand | Calibrate from the brand's own send and order history; show sensitivity; recommend changes as two-week tests, not permanent rules |
| Platform policy or pricing changes | Keep costs as user inputs; no claims about platform prices; design around consent and quality signals, not workarounds |
| Misclassified replies (especially STOP) | STOP is deterministic and auditable; the model can only add opt-outs; low-confidence replies go to a human |
| Broadcast platforms build this themselves | Stay neutral across tools, go deep on economics and Hinglish reply ops, and win distribution through agencies |
| Data privacy (phone numbers, message content) | On-device processing in the demo; in production, data minimisation, regional hosting and retention limits |

## Competitive landscape (described generically)
- **WhatsApp/SMS broadcast platforms and business solution providers:** strong at sending, templates and inbox, lighter on per-segment profit economics and cadence recommendations.
- **Customer engagement / CRM suites:** offer frequency capping and journeys, but they are built for large teams and are often more than smaller D2C brands need.
- **Helpdesks and shared inboxes:** route conversations but don't connect replies back to broadcast cadence or list health.
- **Spreadsheets and agency analysis:** flexible but manual, inconsistent and rarely refreshed.

ReplyRoute's wedge: **cadence economics plus reply operations in one loop**, with Hinglish-aware triage and a list-health guardrail.

## What the demo proves (and doesn't)
It shows the decision logic and the user experience on synthetic data. It does **not** prove real-world lift. That would need a controlled cadence test with a real brand's data.
