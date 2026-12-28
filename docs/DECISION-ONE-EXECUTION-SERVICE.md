# Decision: one execution service, connectors as a library

Status: accepted and carried out. The owner confirmed no outside caller uses the connectors service, and its Vercel project was deleted on 2026-12-28.

## Context

Three services are live on Vercel:

| Service | Repository | Role today |
| --- | --- | --- |
| Core API | `parmana-core` | Checks policy, requires approval, signs each release |
| Execution service | `parmana-connect` | Checks the signed release and calls the vendor |
| Connectors service | `parmana-connectors` | A second execution service with its own `execute`, `health` and `refund-payment` routes |

The accepted design (`parmana-connect` `docs/DECISION-VENDOR-MODULES.md`) has `parmana-connect` load vendor modules from a pinned release of `parmana-connectors`. In that design, `parmana-connectors` is a library and is not deployed.

Two execution services mean two places that call vendors. That splits the boundary the release checks are meant to protect.

## Decision

1. `parmana-connectors` is a library. It is not deployed as a service.
2. `parmana-connect` is the only execution service. It loads connectors from a pinned release of `parmana-connectors`.
3. The Vercel project for `parmana-connectors` is turned off once step 2 is in place.

## Outcome

- The connectors Vercel project was deleted on 2026-12-28 (step 3).
- Checks before deletion:
  - Runtime logs on the Vercel Hobby plan cover only the last 30 minutes to 12 hours. They showed no vendor calls in that window. They can't show earlier use.
  - The owner confirmed that no one calls the service. That covers the route check, but not vendor calls made before the logs' window.
- Parmana core and `parmana-connect` were checked after deletion: `parmana-connect` `/health` returns HTTP 200, and core's `/health` returns HTTP 200.

## Before turning the connectors service off (completed)

- Check its logs for real vendor calls. If any calls are live, move them to `parmana-connect` first.
- Confirm no core or other caller sends requests to its `/api/execute` or `/api/refund-payment` routes.

## Not decided here

- The release process for a pinned `parmana-connectors` version.
- Whether `/api/refund-payment` has a caller that must be kept.
