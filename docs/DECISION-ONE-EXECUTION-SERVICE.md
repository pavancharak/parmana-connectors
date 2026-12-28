# Decision: one execution service, connectors as a library

Status: proposed. Owner decision needed before any change to deployments.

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

## Before turning the connectors service off

- Check its logs for real vendor calls. If any calls are live, move them to `parmana-connect` first.
- Confirm no core or other caller sends requests to its `/api/execute` or `/api/refund-payment` routes.

## Not decided here

- The release process for a pinned `parmana-connectors` version.
- Whether `/api/refund-payment` has a caller that must be kept.
