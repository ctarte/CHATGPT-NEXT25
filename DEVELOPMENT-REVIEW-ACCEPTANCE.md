# Development customer-journey acceptance review

**Scope:** `work/checkout-entitlements-blueprint-review` only. Do not modify Production, production data, or customer entitlements.

## Release rule
A Vercel READY build is necessary but **not sufficient**. Do not invite the customer to review until the checks below have evidence (test date, preview commit/URL, viewport, steps, expected/actual results, screenshots where appropriate). Mark untested items **NOT VERIFIED**, never PASS.

## Approved experience direction — Option B (2026-11-21)
**Simplified experience:** At the beginning of Discovery and each section, give a short orientation, one clear next action, and an optional expandable explanation for customers who want more detail. Preserve meaningful approved material in the optional explanation rather than removing it. Keep the tone personal and advisory (some warmth of Option C), without turning the process into a long guided tutorial or job-placement questionnaire.

Acceptance checks:
- [ ] At first entry, explain what Discovery is, what the customer should do now, and what follows in concise language.
- [ ] In Sections 01–07, present one obvious primary next action and an easy way back; avoid competing calls to action.
- [ ] Move secondary instructions and context into clearly labeled, reversible disclosures that open and close with mouse, touch, and keyboard.
- [ ] Keep progress and response instructions visible at the point of action; do not force customers to search elsewhere to understand how to respond.
- [ ] Use readable type and sufficient contrast for instructions, captions, and buttons on mobile and desktop.
- [ ] Preserve reaction changes, corrections, and refinement context; make it clear when a customer is revisiting rather than restarting.

## Customer journey and editorial standards
- [ ] Homepage: value proposition, primary CTA, sign-in, navigation, mobile and desktop text legible.
- [ ] Pricing: $595 Discovery and $995 Discovery + Opportunity Intelligence clearly differentiated; no accidental access grants.
- [ ] Discovery introduction: explain where the visitor is, what to do, and what comes next; one primary CTA.
- [ ] Sections 01–07: all content visible and legible; every section has concise instructions, a clear next step, and usable back navigation.
- [ ] Expandable content: opens and closes, keyboard accessible, no permanently highlighted closed controls; preserves the meaningful long-form copy.
- [ ] Discovery Portrait/Map: editable findings and wild-card corrections; edits persist as intended.
- [ ] Think Tank Reveal: clear response location; reactions can be changed; no mandatory-looking optional research questions.
- [ ] Refinement rounds: three initial rounds and up to two refinements, with clear progress and no confusing loops.
- [ ] Blueprint: preview versus entitled full Blueprint clearly explained; customer can reach the correct destination without unnecessary detours.
- [ ] Dashboard: save/resume, current progress, return navigation, and Blueprint link function correctly.
- [ ] Auth/checkout: sign-in-before-checkout, Stripe test checkout, webhook-based entitlement, no access solely from a checkout return URL.
- [ ] Mobile, tablet, desktop: check clipping, contrast, font size, sticky elements, touch targets, scroll position, and focus visibility.
- [ ] Editorial audit: remove duplicated instructions and repeated claims; move useful explanations into optional disclosures rather than deleting approved copy.

## Test evidence log
| Area | Status | Evidence / issue |
|---|---|---|
| Vercel build | NOT VERIFIED for newest changes | Record current commit and READY deployment |
| Homepage / pricing | NOT VERIFIED | |
| Discovery 01–07 | NOT VERIFIED | |
| Navigation / dropdowns / reactions | NOT VERIFIED | |
| Blueprint / dashboard | NOT VERIFIED | |
| Authentication / checkout / entitlement | NOT VERIFIED | |
| Mobile / tablet / desktop | NOT VERIFIED | |

## Guardrails
Use isolated test identities and Stripe test mode only when the environment is proven safe. The preview may share Production database configuration; do not create, edit, or delete real customer records or perform migrations. If safe end-to-end testing cannot be established, document the blocker and withhold the review-ready announcement.

## Seven-section extended navigation follow-up — 2026-11-29
- **Successful run:** [GitHub Actions run 46259357664](https://github.com/ctarte/CHATGPT-NEXT25/actions/runs/46259357664). Desktop **27/27 PASS**, mobile **27/27 PASS** against pinned READY Development preview `f9d0c54c0ad1b11196c464b9192c431fe8826ba5`.
- **Additional interactions:** Section 05 journal link actually opens the Discovery Profile; “Return to my Discovery Journal” returns to the journal anchor. Section 06 rejected-opportunity reaction toggles on and off; a recommendation is identified by its title rather than its list index after field recalculation.
- **First follow-up failure:** run 46259136227 revealed that a rejected opportunity shifts order, so a positional locator erroneously examined the next card. On mobile, the first anonymous starting response could be overwritten during asynchronous record hydration. Test `6b9753d836b5150dbd7ed72cae50c616a065ca3d` waits for initial hydration and tracks recommendations by title; passing rerun is evidence for the scoped journey tested, not proof every hydration or field-order edge case is resolved.
- **No data mutation:** the anonymous test intercepts/blocks non-read browser requests. This does not verify authenticated save, persistence across reloads, purchasing, entitlement enforcement, advanced refinement entitlement accounting, or PDF/Blueprint delivery. Those remain explicitly **NOT VERIFIED**.
- **Review disposition:** public and anonymous seven-section interaction checks PASSED; overall customer acceptance remains **OPEN** pending safely isolated stateful tests and final visual review.

## Seven-section anonymous interaction audit — 2026-11-29
- **Successful workflow:** [GitHub Actions run 46258967804](https://github.com/ctarte/CHATGPT-NEXT25/actions/runs/46258967804); desktop **27/27 PASS**, mobile **27/27 PASS** against pinned READY preview commit `f9d0c54c0ad1b11196c464b9192c431fe8826ba5`.
- **Test source:** `production-app/tests/preview-smoke.spec.cjs` at `f7e55b35a7566fb9e68045765f9945c14eefd1bf`. All non-GET/HEAD/OPTIONS browser requests are blocked and asserted absent in the extended anonymous walkthrough.
- **Section 01:** Optional orientation disclosure opens and closes.
- **Section 02:** Discovery Profile opens/closes; a finding correction survives closing/reopening its edit disclosure.
- **Section 03:** Raw-material questions open/close; entered answer persists within the anonymous browser session when reopened.
- **Section 04:** Portrait correction survives disclosure toggle; a map response can be selected and reversed.
- **Section 05:** Profile, raw material, portrait, and field return/continuation links are present; **actual navigation and state after clicking those links still need dedicated verification**.
- **Section 06:** Opportunity list opens and closes; Keep In My Field selection toggles on and off; Explore Deeper opens an Opportunity Brief dialog, which closes using its close button.
- **Section 07:** Next-direction choices can be selected and changed; previous selection is cleared.
- **Earlier first-pass failure:** workflow 46258818405 selected both an outer and nested `summary` in Section 01; Playwright strict-selector ambiguity, not a confirmed website defect. Corrected by direct-child selector in `f7e55b35`, followed by green run.
- **Remaining acceptance gaps (NOT VERIFIED):** actual post-Section 05 backward-navigation state, all alternative choice branches and five-round/refinement entitlement limits, authenticated save/resume/persistence, research, Stripe checkout and entitlement issuance, responsive tablet visual review, complete accessibility assessment, and final Blueprint delivery. Do not treat this green test run as final release approval.

## Verified partial Discovery walkthrough — 2026-11-29
- **App deployed:** Development commit `f9d0c54c0ad1b11196c464b9192c431fe8826ba5`, READY preview `https://chatgpt-next-25-7of8xdogm-ct-next-25.vercel.app`.
- **Browser test runner:** workflow commit `5c07cd3e1038e5a84b9aa1cd9d4ac37b4823ef54`; GitHub Actions run [46258266635](https://github.com/ctarte/CHATGPT-NEXT25/actions/runs/46258266635), read-only checks: **desktop 27/27 passed, mobile 27/27 passed**.
- **Actual journey evidence:** Starting anonymous, choose a starting point, mark a desired condition, navigate between clue steps, enter recommendations, confirm practical opportunity explanation, advance an idea, return to the exact previous title, advance again, skip remaining recommendations, answer four quick questions, and confirm Discovery's section destinations and seven-section guide exist. No write requests allowed by journey test.
- **Corrected defect:** initial test run 46257957288 showed “Previous idea” returning to the wrong title because the underlying round re-ranked when ideas were marked seen. Commit `f9d0c54` holds the round sequence stable; retested in runs 46258168837 and 46258266635 (both desktop/mobile PASS).
- **Limits:** This does NOT establish full interactive acceptance of Sections 01–07, reactions and refinements after initial reveal, focus/scroll at every step, actual persistence, dashboard or account-dependent features. Anchors' presence does not establish their functionality. Tablet and authenticated flows remain NOT VERIFIED. Production database and customer records untouched.

## Verification attempt — 2026-11-18
- **Deployment:** `6ead246a4ef52e44686d9282632c714f58aa0463`; Vercel state **READY**; hostname `chatgpt-next-25-k57dqezt2-ct-next-25.vercel.app`.
- **Live-browser blocker:** the available external web fetch could not open a Development preview; the local browser runtime has Chromium and Python Playwright but DNS/network access to Vercel is unavailable. Thus **no live screenshots, clicks, keyboard, mobile, or end-to-end interactions have been verified**.
- **Auth/checkout blocker:** Preview is understood to potentially share Production database configuration. Do not run sign-up, sign-in mutation, Stripe checkout, webhook, or entitlement-write tests until an isolated test database and Stripe test-mode environment are independently confirmed.
- **Status:** Build PASS; all visual/interactive and customer-flow checks remain **NOT VERIFIED**. This is a documented testing blocker, not a release approval.
- **Unblock options:** provide an authorized browser testing environment that can access the Development URL (for example a configured browser runner/CI job), and provision separate test auth/database/payment credentials. Then attach dated screenshots, viewport measurements, interaction outcomes, and test-only entitlement traces to this checklist.
