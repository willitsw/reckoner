# Reckoner monetization

Product decisions for how Reckoner makes money: model, what to gate, payment
stack, and starting price. Keep one paid tier until conversion data says
otherwise. Schema already has `Plan = 'free' | 'paid'` and an `EntitlementPort`.

## Model

**Freemium subscription** for a hobby-first consumer app (not B2B SOP software).

- Free should feel complete for a single-device hobbyist who creates and runs
  simple processes.
- Paid unlocks ongoing value: sync across devices, media storage/upload, higher
  library or nesting limits, export/share, or future collaboration.
- Gate value after habit forms — not at signup. Do not charge to unlock the
  basic create-and-run loop.

Stay on **`free` | `paid`**. Extra tiers add billing and support cost without
helping v1.

## What paid should cover

Prefer gates that match infra cost:

| Prefer gating | Avoid gating early |
|---------------|--------------------|
| Multi-device sync | Creating a first process |
| Media storage / upload | Running a simple process |
| Process / library size | Basic nesting that demos the product |
| Higher nesting / export / share | Ads or paywalls on core checklist UX |

Charge for **ongoing value** (sync, storage, limits), not for “unlocking
checklists.”

## Payment stack

| Surface | Checkout |
|---------|----------|
| **iOS** | Apple IAP (StoreKit) via **RevenueCat** |
| **Web** | **Stripe** Checkout / Customer Portal |
| **Source of truth** | Server-written `profiles.plan` (and later a purchases/subscriptions table), updated by RevenueCat + Stripe webhooks |

### Why this shape

- Digital unlocks inside the iOS app need Apple IAP.
- Web should not force Apple’s cut; Stripe is the right web path.
- Two checkouts, **one entitlement**: feature code only asks `EntitlementPort`
  (`getPlan()`); DI wires RevenueCat/Stripe adapters.
- Clients must never set `plan` (already enforced in Postgres). Cache the last
  known plan for offline use; never let the client “upgrade” itself.

### Skip for now

AdMob, PayPal-as-primary, custom card forms on iOS, or informal payment for Pro.

Also factor Apple/Google’s ~15–30% cut into price, plus refunds, grace periods,
account delete, and “paid on web / free on iOS” edge cases.

## Starting price

Hobby / consumer band — under typical productivity ~$10/mo floors, above
$1–2/mo where store fees erase margin.

| Plan | Price | Role |
|------|--------|------|
| **Yearly (default)** | **$39.99/year** (~$3.33/mo) | Lead with this |
| **Monthly** | **$4.99/month** | Available; priced so yearly wins (~20–30% premium) |
| Lifetime | ~$80–120 later | Only after churn is known |

Round App Store numbers are intentional; easy to A/B later.

### When to change price

- Conversion healthy and low cancel rate → consider **$6.99/mo** / **$59.99/year**.
- Bounce at paywall → improve the free→paid cliff before cutting price.

## Architecture notes (implementation)

- `src/ports/entitlement.ts` — freemium checks stay behind this port.
- `profiles.plan` — `'free' | 'paid'`; not writable by authenticated clients.
- Account UI already surfaces Free / Paid; add Manage / Upgrade when billing is
  wired.
- v1 may keep “always allow” entitlements until gates and webhooks are real;
  the port is the right seam.

## Related

- Positioning and launch: [`marketing-plan.md`](./marketing-plan.md)
- Private collection model (no public processes): [`README.md`](../README.md);
  URL import meters: [`import-from-url.md`](./import-from-url.md) (D8)
- Domain `Plan` type and account profile: `src/domain/types.ts`,
  `supabase/migrations/`
