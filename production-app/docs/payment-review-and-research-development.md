# Development payment review and research integrity

Scope: NEXT25-DEVELOPMENT, branch work/checkout-entitlements-blueprint-review, Stripe test mode only. No Production migrations, role assignments or credential changes.

## Payment review

- Checkout cancellation does not grant access. Verified full refund or dispute creates an account review hold while preserving purchase history, Discovery and private PDFs. Signed Stripe events are appended idempotently and cannot be edited by customers or the application service role.
- Payment staff access is separately authorized through trusted Supabase app_metadata `dbd_payment_role: admin`. Do not assign it through editable user metadata. The private page is `/internal/payment-review`.
- The administrator reviews the case, records a note and confirms the hold. A held account cannot obtain paid services or a future PDF download. Existing downloaded copies cannot be recalled.
- Only a verified won dispute with no linked full refund can be restored through this UI. All linked dispute identifiers and charge states are checked against Stripe sandbox; stale decisions are rejected transactionally. Full-refund cases remain held pending separately approved customer-service and repurchase policy. No money moves in the review UI.
- The internal staff role must be provisioned for an authorized real operator before commercial launch. Fictional test roles are cleaned after tests.

## Research

- The Development deployment requires a branch-scoped `DBD_DEVELOPMENT_BRAVE_SEARCH_API_KEY`. Never reuse a Production key or place the token in GitHub, public configuration, test output or chat. Configure as a sensitive Preview variable for this branch; then redeploy and test a real fictional customer.
- Only authenticated paying premium customers can research a retained direction. The server chooses/validates the pathway, verifies origin, reserves one active request and caps abuse at 12 attempts per 24-hour window. The lease expires automatically after two minutes; no fixture account calls the paid provider.
- Actual provider outputs are immutable private results with integrity checks. A journal can contain customer notes, but only the server-owned research results are overlaid on read and compiled into a premium Blueprint. Development fixtures are expressly marked, accessible for delivery tests only to trusted fictional accounts, and never treated as verified market findings for an ordinary customer.
- Source retrieval and cautious automated synthesis require independent reviewer evaluation of relevance, accuracy, freshness, counterevidence and appropriate limitations before release. A website-specific market research run is still required using a dedicated credential. Test results and fixture PDFs do not establish research quality.

## Test gates

Run the pinned public desktop/mobile, authenticated browser, Stripe sandbox checkout/dispute, and private PDF delivery suites. A successful real full-refund webhook run requires sandbox refund permissions and a unique fictional test transaction; do not use live payments. Document any remaining failed or pending gates before final review.
