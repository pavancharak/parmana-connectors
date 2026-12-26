# Connector status

- **Last updated:** 2026-12-26
- **Owner:** Pavan Charak
- **Rule:** when a connector's status changes, update its row and the date above in the same change. The standards test fails if a connector folder has no row here. Section 8 of `docs/ADDING-A-CONNECTOR.md` requires the update.

"Ready" below means run against the vendor's real system, not against a fake. A test-mode or staging run is recorded as that, never as live.

| Connector | Live use | Last real run | Stuck on |
| --- | --- | --- | --- |
| Slack | Test workspace only (Release Test) | Live test passed, 2026-12-26 | Not ready for business use. Needs a core registration: an endpoint decision and a named second approver. Race window accepted: two simultaneous calls can both post. |
| GitHub | Test repository only | Live tests passed, 2026-11-24 | Request shapes not checked against a production repository. Public endpoint serves merge only. Needs core setup. |
| Razorpay | Test mode only | Four checks passed in test mode, 2026-11-24 | No live keys used. No end-to-end run through the deployed service. Needs core setup. |
| Paytm | Staging only | None against a live account | Request and response shapes not checked against a live account. Production refused unless explicitly allowed. No core setup needed. |
| HubSpot | Not run | None | Not run against a live portal. Needs core setup. |
| Zoho Books | Simulated only | None against a live organization | Not run against a live organization. Core has no rule for it. No target check before creating an invoice. |
| Zerodha | Paper only | None | No live mode in this repository. |

## Across all connectors

- No connector has run against a live business system.
- Live money is off. Live keys are refused unless `PARMANA_ALLOW_LIVE_KEYS=true`.
- The connectors' unit tests pass (394 tests, 15 skipped) on the date above.
