# Connector readiness plan

- **Status:** Proposed. Not yet accepted by the owner.
- **Owner:** Pavan Charak
- **Date:** 2026-12-27

## Goal

Every connector in this repository can be registered in Parmana core in **test or staging mode**, and the repository itself enforces that. Live use is a separate decision, recorded per connector, and nothing in this plan turns it on.

"Ready" means run against the vendor's real test or staging system, with the result recorded with its date. A fake does not count.

## What this repository changes

1. **A registration-ready checklist.** Each connector's README and status row must show: an Idempotency section, a Scopes statement (or a known gap), a live-test script wired to `.env.live` and an `ALLOW_LIVE_<VENDOR>` flag, a status row, and a dated test-mode or staging run.
2. **The standards test enforces it.** A connector that claims registration-ready fails the test if any checklist item is missing. The status document is generated from the same data, so the two cannot drift.
3. **One status source.** The root README and other documents link to `docs/CONNECTOR-STATUS.md` and do not repeat status. Already done in PR #114 for the table; the rest is to be checked.

## What this repository does not change

- Live mode, live keys, and `PARMANA_ALLOW_LIVE_KEYS`.
- Any core setup. That is in `parmana-core` (see its plan).
- Any hosted execution. That is in `parmana-connect` (see its plan).

## Order

1. Write the checklist into `docs/ADDING-A-CONNECTOR.md`, section 8, and the standards test.
2. Bring each connector to the checklist. Paytm first, since it needs no core setup.
3. Record each dated run in `docs/CONNECTOR-STATUS.md`.

## Owner decisions needed

- Accept this plan and the checklist.
- Confirm which environment counts as ready for each vendor: test mode or staging.
- Zerodha: confirm it stays paper-only, so it is never registered as live.
