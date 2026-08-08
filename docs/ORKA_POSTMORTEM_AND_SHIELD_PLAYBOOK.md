# Orka Post-Mortem & Shield Playbook

**Compiled:** 6 August 2026
**Subject:** Orka Technology Group Ltd — the only well-funded company to attempt this exact market in the UK
**Status:** Orka figures are sourced and verifiable. Shield figures are a model, not a forecast. Not a valuation, and not investment advice.

How the Shield valuation was built and what its assumptions actually rest on, set against the verified record of Orka. Orka figures come from the founder's own interviews and Companies House filings.

---

## The finding that matters most

> Orka reached roughly **£8m turnover but only about £1m ARR**, and carried **37 staff** against it. The company did not die because the market was too small or the product was wrong — it died because **its cost base was sized to the turnover figure while its actual business was the ARR figure.** Every recommendation below follows from that single gap.

---

## 1. Orka at peak — the two numbers


| Measure                                    | Value |
| ------------------------------------------ | ----- |
| Turnover (mostly pass-through guard wages) | ~£8m  |
| ARR (the software business)                | ~£1m  |


Peak trading position, 2021/22. Source: former CEO Tom Pickersgill, BusinessCloud interview following administration. The gap is pass-through wage cost at thin margin, **not profit**.

### Three numbers that explain the outcome

**Recurring revenue per head — ~£27k at Orka**
£1m ARR across 37 staff, against a UK fully-loaded cost of roughly £65k per employee. The arithmetic could not close.

**Capital actually at risk — ~£7–10m equity**
Not the £29m widely reported. The founder confirms the bulk of that was a Sonovate debt facility, which is secured and behaves very differently.

**What survived — the vetting product**
Orka Check was bought out of administration and became Deploi. The marketplace and the payments product did not come back.

---

## 2. How the Shield valuation was built

Two models. The UK model stacks four revenue layers on the same shift — own-agency services, per-guard subscription, marketplace take rate, and payments — and applies a different multiple to each, because markets price services revenue at 0.5–1× and recurring platform revenue at 8–20×.

The international model is bottom-up: for each region, licensed guards × serviceable share × penetration × revenue per guard, where revenue per guard is the subscription plus take rate on the share of shifts that actually transact. Nothing is derived top-down from headline industry size, because industry size is not the binding constraint — **platform-transacted shifts are.**

### What each input rests on


| Input                                  | Value used                                                                            | Where it came from                                                                | Confidence   |
| -------------------------------------- | ------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ------------ |
| Licensed guards per region             | UK 250k · Core EU 800k · North America 1.2m · IE/BNL/Nordics 250k · ANZ/Gulf/SEA 600k | SIA licence register, CoESS European industry figures, US BLS occupational counts | **Sourced**  |
| Annual wage GMV per guard              | £18k–£30k depending on region                                                         | Local hourly rates × roughly 1,400 billable hours a year                          | Reasonable   |
| Take rate on filled shifts             | 10–12%                                                                                | Staffing-marketplace norms; Orka operated in this band                            | Reasonable   |
| Payment rail margin                    | 1% of transacted GMV                                                                  | Embedded-payments comparables (Toast, ServiceTitan)                               | Reasonable   |
| ARR multiple                           | 10–12×                                                                                | Vertical SaaS with payments, dependent on growth rate at the time                 | Reasonable   |
| Serviceable share of guards            | 45% (the SME long tail)                                                               | My judgement that nationals build in-house. No published figure supports it       | *Judgement*  |
| Platform penetration                   | 2% / 8% / 20% of serviceable guards                                                   | Scenario dial I chose. Orka's real penetration never approached the low end       | *Judgement*  |
| Subscription price                     | £180 per guard per year (£15/month)                                                   | Inferred from adjacent workforce tools. Nobody has paid this yet                  | **Untested** |
| Share of shifts transacted on platform | 3% / 10% / 25%                                                                        | The single most sensitive input in the whole model, and the least evidenced       | **Untested** |


### The honest limitation of my own model

> Both models price **the destination** and say nothing about **the journey**. There is no time axis, no cost base, no working capital and no funding assumption in them — so they can be entirely right about a £50m ceiling and still tell you nothing about whether you survive to reach it.
>
> Orka is the proof: its ceiling was never the problem. It ran out of cash on the way. Treat the ceiling model as a reason to start, and the playbook below as the thing that decides the outcome.

---

## 3. The verified Orka record


| When         | What happened                                                                           |
| ------------ | --------------------------------------------------------------------------------------- |
| Sep 2016     | Incorporated as Broadstone Engage Ltd by Tom Pickersgill, James Doyle and Nick Groves   |
| May 2020     | Renamed Orka Technology Group Ltd                                                       |
| Mar 2021     | Sonovate receivables debt facility secured (registered charge, never satisfied)         |
| 2021         | ~£7m equity raised, alongside the debt facility later reported publicly as "£29m"       |
| 2022         | £3m Series A from Praetura Ventures; moved into ABC Building, Quay Street, Manchester   |
| 2021/22 peak | ~£8m turnover, approaching £1m ARR, 37 staff, 6,000 workers a month across 2,000+ sites |
| Jul 2022     | CTO Andrew Tutt appointed — departs within a year                                       |
| Nov 2023     | Co-founder Nick Groves resigns as director                                              |
| Feb 2024     | Investor talks collapse after a slow January; board decides on administration           |
| 15 Mar 2024  | Administrators appointed (Dow Schofield Watts); 24 staff affected                       |
| Apr 2024     | Pickersgill buys Orka Check back out of administration, rebrands it Deploi              |
| 20 Jun 2026  | Orka Technology Group Ltd and Orka Works Ltd formally dissolved                         |


**Sources:** Companies House filings for Orka Technology Group Ltd (10396842) and Orka Works Ltd (11790747); The Gazette insolvency notice CR-2024-000355; BusinessCloud reporting and interviews, 2024.

---

## 4. What Orka got right

Worth taking seriously — most of these are advantages Shield has not yet earned.


| What they got right            | Evidence                                                                                   | What it means for Shield                                                                                           |
| ------------------------------ | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| Picked a real problem          | 6,000 workers a month sourcing shifts across 2,000+ sites                                  | Demand for this category is proven. You are not testing whether guards will use an app — that question is settled  |
| Built the compliance layer     | Orka Check handled BS7858 vetting; it was the only unit with a buyer at the end            | Hard evidence that compliance is the durable asset in this industry, not the marketplace. Yours already exists     |
| Read the worker need correctly | Orka Pay let workers draw 50% of earned wages early                                        | Earned wage access is genuinely wanted by hourly guards. Keep it on the roadmap — just not as product number three |
| Earned enterprise credibility  | Over half the UK's top 30 security firms; ex-Adecco UK CEO Peter Searle among investors    | Credibility is achievable in this market. It is also insufficient — see the failure table                          |
| Failed with integrity          | All 23 remaining staff paid, all but one re-employed; founder apologised to every investor | Reputation survived the insolvency, which is why he could raise again for Deploi. Conduct is an asset              |
| Applied the lesson immediately | Deploi relaunched as a single-product vetting business                                     | The corrected strategy is the one worth copying, and it is narrower than what you are currently building           |


---

## 5. What went wrong


| Failure                                   | Evidence                                                                                                              | Root cause                                                                                                                           |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| **Three products, one team**              | "We should have stuck with one product. Orka Works, Orka Pay and Orka Check could have been three separate companies" | Attention split three ways meant none became indispensable                                                                           |
| **Turnover masked the real business**     | £8m turnover against ~£1m ARR — the rest was pass-through guard wages                                                 | Looked like an £8m company internally and externally; the software business was a tenth of that                                      |
| Headcount ran ahead of revenue            | 14 staff (2019) → 28 → 30 → 37 (2022), while ARR crawled towards £1m                                                  | ~£27k of recurring revenue per employee against a UK cost of roughly £65k+ per head                                                  |
| Fixed costs committed at the peak         | Prestige Quay Street office taken in 2022, immediately before the funding market turned                               | Costs that cannot be unwound in a downturn convert a slowdown into an insolvency                                                     |
| Receivables debt to fund wages            | Sonovate charge outstanding from March 2021 to the end                                                                | Guards are paid weekly, clients settle in 30–60 days. The facility bridging that gap is secured and does not shrink when volume does |
| **Growth depended on partnerships**       | "We were reliant on partnerships that didn't happen"                                                                  | Logos were won but volume was not. Enterprise pilots consumed the runway without replacing it                                        |
| Priced above what ARR could later justify | ~£10m equity in against a business worth £10–15m at £1m ARR                                                           | The next round had to be a down round, in the frozen market of 2023. Talks collapsed                                                 |
| Key people left before the end            | CTO gone within a year; co-founder resigned as director four months before administration                             | Senior departures are the earliest reliable distress signal, ahead of any financial statement                                        |


### Headcount by financial year end


| Year | Employees |
| ---- | --------- |
| 2019 | 14        |
| 2020 | 28        |
| 2021 | 30        |
| 2022 | 37        |


Source: Orka Technology Group Ltd accounts filed at Companies House. ARR reached roughly £1m across this entire period, so the gap between the two lines is the failure in one picture.

---

## 6. Shield against Orka, on the variables that decided it


| Variable                 | Orka at peak                               | Shield today                                    |          |
| ------------------------ | ------------------------------------------ | ----------------------------------------------- | -------- |
| Recurring revenue        | ~£1m ARR at peak                           | £0 — nothing validated yet                      | Weaker   |
| Turnover                 | ~£8m (mostly pass-through wages)           | £0                                              |          |
| Headcount                | 37 at peak, 24 at the end                  | 1                                               | Stronger |
| Annual cost base         | ~£2.5m fully loaded                        | Effectively hosting costs                       | Stronger |
| Equity raised            | ~£7–10m                                    | £0 — no dilution, no investor clock             | Stronger |
| Secured debt             | Sonovate facility, outstanding at collapse | None                                            | Stronger |
| Distribution             | 6,000 workers/month, 2,000+ sites          | None                                            | Weaker   |
| Products running at once | 3                                          | Marketplace, live ops, compliance, payments, AI | Weaker   |
| Compliance depth         | BS7858 vetting (the surviving asset)       | BS7858 portal built (migration 0071)            | Stronger |
| Live operations depth    | None — it was a labour-supply app          | GPS, geofencing, live map, SOS, mission control | Stronger |


**The pattern:** you are stronger on everything *structural* (no burn, no debt, no dilution, deeper operational product) and weaker on everything *proven* (revenue, users, focus). Structural advantages buy time; they do not buy traction. The playbook converts one into the other.

---

## 7. The playbook — eight rules drawn from their failure


| Rule                                                           | Why, from the Orka record                                                                                                             | Tripwire                                                                                                          |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| **Name the one product an agency would refuse to give up**     | Orka's own post-mortem puts product sprawl first. You currently ship more surface area than they did, with 1/37th of the people       | If you cannot say it in one sentence without using "and", you are repeating their mistake                         |
| **Lead with live operations, not the marketplace**             | GPS, geofence and attendance evidence get opened every shift and are the thing Orka never had. Daily use is what retention is made of | A week where no agency opens the live map is a week with no product-market fit                                    |
| **Report ARR and turnover as separate lines, permanently**     | Running your own agency will produce £750k–1.2m of billings at 20–30% margin. That is the exact illusion Orka lived inside at £8m     | Any time you quote a single revenue number, you have merged them                                                  |
| **Keep recurring revenue per head above £100k before hiring**  | Orka peaked near £27k per head. £1m ARR across 37 people is administration; across 1–3 people it is a strong business                 | A hire that pushes you below the line has to be funded by revenue, not optimism                                   |
| **Do not finance guard wages off your own balance sheet**      | The Sonovate charge is what turned Orka's slowdown into an insolvency. Secured facilities do not shrink when volume does              | Any conversation involving invoice finance, payroll advance or factoring before the platform can service it alone |
| **Delete any plan containing "once X partners with us"**       | Their exact stated cause of death. Half the UK's top 30 signed up and volume still never arrived                                      | A roadmap item whose start date depends on somebody else's decision                                               |
| **One city to genuine density before a second**                | Cover and instant fill only work with local supply. Orka spread nationally and was thin everywhere                                    | Onboarding an agency outside your launch city before the launch city is self-sustaining                           |
| **Stay unfunded until ARR justifies the price you would want** | Orka's £10m in against a £10–15m business made the next round a down round in a closed market                                         | Raising to extend a runway rather than to accelerate something already working                                    |


---

## 8. Milestones that would beat them

Deliberately unambitious at the start. Each one is a fact you either have or do not, rather than a projection.


| Milestone                                              | Why it is the right measure                                                    | Status  |
| ------------------------------------------------------ | ------------------------------------------------------------------------------ | ------- |
| One agency paying, unprompted, for 3 consecutive weeks | First evidence of a business at all                                            | Not yet |
| 100 shifts a week completed through the platform       | Volume, as distinct from signups. Orka's failure mode was logos without volume | Not yet |
| £2k MRR                                                | Covers infrastructure and tooling — the platform becomes self-funding          | Not yet |
| £250k ARR with 1–2 people                              | Roughly £125k+ recurring per head, versus Orka's £27k                          | Not yet |
| £1m ARR with 3 people or fewer                         | Matches Orka's peak recurring revenue on a twelfth of the cost base            | Not yet |


### The target that reframes everything

> **£1m ARR with three people or fewer** matches the peak recurring revenue of a company that raised £7–10m and hired 37 — on roughly a twelfth of the cost base. Same revenue line, opposite outcome. That is the whole opportunity Orka left behind, and it is reachable without raising a penny.

---

*Compiled 6 August 2026. Orka figures are sourced and verifiable; Shield figures are a model whose weakest assumptions are labelled in section 2. Not a valuation, and not investment advice.*