# Early-user interview script

Audience: marketing/growth work only; agents can skip unless the task is growth.

GROWTH-006: learn why activated users did or did not come back.

Use this after someone has created at least one process (ideally after they had
a chance to run it again). Keep interviews short: about 15–20 minutes. Prefer
voice or video notes you summarize afterward over recording raw transcripts with
identifying detail.

Related: [`marketing-plan.md`](./marketing-plan.md) (beta learning goals),
[`growth-beads.md`](./growth-beads.md#growth-006-add-an-early-user-interview-script).

## Who to talk to

Prioritize users who:

- Created a process, or
- Opened a run, or
- Came back after the first session

Also talk to people who signed up and stalled before first process creation —
their friction is onboarding signal.

## Privacy rules

Do **not** collect or store:

- Full legal name beyond first name / nickname they volunteer
- Exact home address, workplace, or school
- Phone numbers, government IDs, payment details
- Checklist body text, personal notes, media, or URLs from their library
- Health, finance, politics, or other sensitive personal topics

Do store (minimally):

- Interview date
- Contact handle already used for beta outreach (email or Discord/Slack handle)
- Hobby wedge tag (see below)
- Paraphrased answers and one concrete action slot

If they quote a process title, paraphrase the category ("camera bag pack-out")
rather than copying unique personal titles into shared notes.

## Hobby wedge tags

Tag every interview with exactly one primary wedge so findings roll up:

| Tag | Use when |
| --- | --- |
| `photography` | Camera / video pack-outs, shoot prep, gear checks |
| `cycling` | Pre-ride, tune-up, bike maintenance |
| `3d-printing` | Printer maintenance, calibration, print setup |
| `camping` | Pack-outs, trip prep, camp setup |
| `makers` | Workshop / maker-space routines |
| `other` | Anything else — write a short free-text hobby label |

These match the wedges in the marketing plan. Group notes and actions by tag
when reviewing weekly.

## Opening (1 minute)

> Thanks for trying Reckoner. I want to learn what you actually did with it —
> not pitch features. There are no right answers. I will not copy your checklist
> content into our notes.

Confirm they are okay with paraphrased notes used for product decisions.

## Questions (core script)

Ask in order. Follow up only to clarify; do not sell.

1. **Hobby used**  
   Which hobby did you use Reckoner for first?  
   → Record `hobby_wedge` from the table above.

2. **What they created first**  
   What process did you create first? Describe it in a sentence (type of routine,
   not the full step list).  
   → Note: pack-out / tune-up / setup / maintenance / other.

3. **Ran more than once?**  
   Did you run that process (or another) more than once?  
   → Yes / no / tried once / never opened a run. If no: what got in the way?

4. **Nesting sense?**  
   Reckoner lets one checklist include another. Did you try that? Did it make
   sense?  
   → Used and clear / used and confusing / saw it but skipped / never noticed.

5. **Confusing or missing?**  
   What felt confusing, slow, or missing when you tried to save or rerun a
   routine?  
   → Capture the friction in their words, paraphrased.

6. **Disappointed if Reckoner disappeared?**  
   If Reckoner disappeared tomorrow, how would you feel?  
   → Very disappointed / somewhat / not really. One sentence why.

Optional if time (keep short):

- Where did you hear about Reckoner?
- Would a ready-made template for your hobby have helped on day one?

## Note template

Copy one block per interview. Fill every field. The **Action slot** is required.

```text
Interview ID:     eu-YYYYMMDD-<n>
Date:             YYYY-MM-DD
Outreach channel: (email / discord / other — no extra PII)
Hobby wedge:      photography | cycling | 3d-printing | camping | makers | other:
First process:    (category paraphrase)
Ran > once:       yes | no | tried once | never ran
Nesting:          used-clear | used-confusing | skipped | never-noticed
Confusion/gap:    (paraphrase)
Disappointment:   very | somewhat | not-really — (why, one line)

Action slot (required — pick one type and write a concrete next step):
  Type:    product | onboarding | messaging
  Action:  (e.g. "Add first-run tip that explains include/nest with camera-bag example")
  Bead?:   create later | link existing id | none yet
```

### Action slot examples

Use these as shape, not defaults:

- **Product:** "Show include/nest affordance on empty process with one hobby example."
- **Onboarding:** "After first process save, prompt to run it once before leaving."
- **Messaging:** "Lead photography posts with 'pack-out you rerun' not 'nestable workflows'."

Every interview must leave at least one filled Action slot, even if the action is
"No change — confirm wedge X already understands reuse."

## After the call

1. Strip any sensitive detail before saving notes to a shared place.
2. File the note under the hobby wedge tag.
3. If the Action slot is net-new work, create a bead (or append to an existing
   growth/product bead) with the wedge tag in the description.
4. Weekly: skim notes by wedge; double down on wedges where disappointment is
   "very" and reruns are common.

## Success check

This script is doing its job when:

- Notes never need checklist body text or sensitive personal data to be useful.
- You can sort findings by hobby wedge in one pass.
- Each interview yields at least one concrete product, onboarding, or messaging
  action (or an explicit "no change" confirmation).
