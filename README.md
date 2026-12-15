# ReplyRoute: WhatsApp and SMS broadcast lab

**Live demo:** https://yashsarkar1806-creator.github.io/replyroute-whatsapp-broadcast-lab/demo.html  
**Landing page:** https://yashsarkar1806-creator.github.io/replyroute-whatsapp-broadcast-lab/ (add `?debug=1` to see analytics events)  
**Startup brief:** [BRIEF.md](BRIEF.md)

> **Fictional startup concept.** ReplyRoute is a portfolio project, not a real company. All demo data is **synthetic** (a fictional skincare brand, "Haldi Hollow"), and cost-per-message figures are **illustrative, editable inputs**, not real platform prices.

## What it is
ReplyRoute is a concept for Indian and Australian D2C brands that run WhatsApp and SMS broadcast marketing. It answers two questions CRM teams face every week:

1. **How often should we broadcast to each segment?** Sending more brings orders, but it also brings opt-outs, blocks, a shrinking list and a lower sender quality rating.
2. **What do we do with all the replies?** Buy intent, product questions, order issues, complaints and STOP requests all land in one inbox.

## Why it matters for marketers
Broadcast tools report delivered and read rates. Cadence is a **profit decision**: revenue per message falls and list decay rises as frequency goes up. This project turns that trade-off into a per-segment recommendation and turns the reply inbox into a routed queue with owners and SLAs. That's the kind of thinking a growth or CRM marketer brings to a weekly retention review.

## Features
**Broadcast economics lab** (`demo.html`, tab 1)
- Editable segments: list size, current sends/week, conversion per message, fatigue, AOV, margin, **cost per message (illustrative input)**, opt-out and block rate, churn sensitivity and new subscribers per week.
- A 12-week simulation per cadence (0.5–7 sends/week): revenue per message, profit per message, opt-outs/blocks and list decay, compounded per send.
- A **Push / Hold / Throttle / Pause** verdict with plain-English reasons, plus the **profit-maximising cadence** under a list-health guardrail (no recommendation that shrinks the list by more than 15% in 12 weeks).
- Block-rate thresholds for the risk of losing sender quality (Throttle at 0.3% blocks per message, Pause at 0.8%).
- SVG charts: 12-week profit by cadence per segment, and list size over time at the current vs best cadence.
- INR/AUD toggle with an editable ₹-per-A$ rate.

**Reply triage** (tab 2)
- A rule-based classifier into **buy intent, product question, order/delivery issue, complaint, opt-out/STOP, other**, with Hinglish keywords ("band karo", "mat bhejo", "kitne ka", "chahiye", "order kab", "abhi tak nahi aaya", "ghatiya"…).
- STOP is always handled by rules, and in a mixed message it wins over everything else.
- Each intent is routed to an **owner, priority, SLA and next action**, with due times and late flags.
- **Optional in-browser AI:** zero-shot classification with [`Xenova/mobilebert-uncased-mnli`](https://huggingface.co/Xenova/mobilebert-uncased-mnli) (quantized ONNX, about 27 MB) through [transformers.js](https://huggingface.co/docs/transformers.js) 3.7.2 from jsDelivr. It only steps in when the rules return "other" or are unsure and the model's score is ≥ 0.5. It can add an opt-out but never remove one. It is a small general model, so it acts as a fallback, not the main classifier.
- CSV import (needs a `message` column; `text`/`reply`/`body` also work), a template download and a triaged CSV export.

**Readout** (tab 3): a Markdown summary of verdicts, profit difference, subscribers saved and the triage mix, ready to paste into a weekly CRM review.

**Landing page** (`index.html`): positioning, who it's for, INR/AUD concept pricing tiers, FAQ (with FAQPage JSON-LD), and a waitlist form with client-side validation that saves to localStorage only. GA4-style `dataLayer` events (`page_view`, `cta_click`, `select_plan`, `currency_toggle`, `faq_open`, `waitlist_start`, `waitlist_error`, `generate_lead`) can be seen with `?debug=1`. No personal data is pushed to analytics.

## Run locally
```bash
python3 -m http.server 8080   # open http://localhost:8080/ and /demo.html
npm install                   # optional: installs jsdom for the smoke tests
npm test                      # 26 tests (24 unit + 2 jsdom smoke tests)
```
Without jsdom installed, the two smoke tests are skipped and the unit tests still run.

## How the model works (short version)
For each segment and cadence `c` (sends/week):
- conversion per message = `baseConv / (1 + fatigue × (c − 1))`
- opt-out and block per message = `base × (1 + churnSensitivity × (c − 1))`
- weekly list = `list × (1 − optOut − block)^c + new subscribers`
- profit = revenue × margin − messages × cost per message, summed over 12 weeks

These are deliberately simple, transparent assumptions to calibrate with a brand's own data, not a forecast.

## Project structure
```
index.html, demo.html, styles.css
src/replyroute.js   Core logic (Node-importable): simulation, verdicts, classifier, routing, CSV, Markdown
src/demo-data.js    Synthetic segments and replies for the fictional brand
src/waitlist.js     Plans and waitlist validation
src/landing.js      Landing page UI + dataLayer events
src/app.js          Demo UI, charts, optional transformers.js model
src/track.js        dataLayer helper and ?debug=1 panel
data/               Synthetic replies CSV to try the import
test/               node --test unit tests + jsdom smoke tests
BRIEF.md            Startup write-up
```

## Data note
Everything in the demo is **synthetic** and made up for a **fictional** brand. No real customer messages, companies or employers are involved. Cost per message, conversion and churn figures are illustrative inputs that you should replace with your own.

## Skills demonstrated
- CRM / lifecycle marketing: segment-level cadence strategy, list health, opt-out handling
- Unit economics: revenue and profit per message, cost modelling, optimisation under a guardrail
- Marketing analytics: GA4-style event design, funnel instrumentation, debug tooling
- Applied AI: rules-first classification with an on-device Hugging Face zero-shot fallback, with clear limits
- Startup thinking: problem framing, positioning, pricing, go-to-market, north-star metric and risks ([BRIEF.md](BRIEF.md))
- Front-end and testing: vanilla JS modules, SVG charts, CSV handling, Node test runner, jsdom

## License
[MIT](LICENSE) © 2026 Yash Sarkar
