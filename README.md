# parmana-connectors

The connectors that carry out actions Parmana has approved.

Parmana checks each action against the approval behind it. Once an action is approved, this service carries it out in the business system, such as a refund on Razorpay, using that system's own login. It then reports the result back. This service never decides whether an action is allowed, and it refuses any request Parmana has not approved.

Part of [Parmana](https://github.com/pavancharak/parmana-core).

Together, Parmana core and this service give two things: pre-execution control, because an action runs only if it was approved first, and post-execution evidence, because core keeps the signed record of what was approved and what ran.

## Why this repository exists

Parmana core decides and keeps the record. It should not hold business systems' passwords or their code. So the connector code lives here, separately, which means:

- core holds no passwords and no vendor code;
- a connector can be updated or replaced without a core release;
- each connector is tested against its own vendor.

## How an approved action runs

1. An AI system or application asks Parmana to do something.
2. Parmana checks it against your rules and any approval. If it is allowed, Parmana issues a signed go-ahead. The go-ahead names the connector, the action, the target and amount, an expiry, and this service.
3. Parmana sends the go-ahead here: `POST /api/execute` on Vercel, or `POST /execute` when run locally.
4. This service checks the go-ahead: the signature, the destination, the action, the expiry, and that it hasn't been used before. Then it carries out the action once.
5. The result goes back to Parmana, which checks it against the go-ahead.

A go-ahead that fails a check is refused with the reasons, and nothing runs. Each running copy of the service handles one connector, chosen by `PARMANA_CONNECTOR`.

## Connectors

| Connector | What it does | Status |
| --- | --- | --- |
| Razorpay | Refunds (`payments:refund`) | Test mode only |
| Paytm | Refunds (`paytm:refund`) | Staging only |
| Slack | Post messages (`slack:post-message`) | Live test passed on 26 December 2026 against a test workspace (Release Test), with the duplicate check. See [the Slack README](src/connectors/slack/README.md#live-test) |
| GitHub | Read pull requests, merge, comment (`github:pr-fetch`, `github:pr-merge`, `github:comment`) | Live tests passed on 24 November 2026 against a test repository (see the [live-run record](src/connectors/github/LIVE-RUN-2026-11-24.md)). The public endpoint serves merge only |
| HubSpot | Read and update deals (`hubspot:deal-fetch`, `hubspot:deal-update`) | Not yet run against a live portal |
| Zerodha | Place orders (`zerodha:place-order`) | Paper only. No live mode in this repository |
| Zoho Books | Read and create invoices (`zoho:invoice-fetch`, `zoho:invoice-create`) | Built for the India data centre. Not yet run against a live organization. See [the Zoho README](src/connectors/zoho/README.md) |

## Where things stand

- **Service:** built and tested, and running on Vercel production. It has no production traffic yet.
- **Razorpay:** passed all 4 checks in Razorpay's test mode on 24 November 2026. Not run with live keys. No go-ahead has yet been run end to end through the deployed service.
- **Zoho Books:** tested against a simulated Zoho Books (17 tests). Not run against a live organization. Parmana core has no rule for it yet.
- **Live money:** off. Live keys are refused unless `PARMANA_ALLOW_LIVE_KEYS=true` is set.
- **Moving connectors out of parmana-core:** five connectors have been removed from core. Razorpay, GitHub, HubSpot and Slack still need their setup in core. Paytm needs none.
- **Open items before any connector goes live:**
  - Slack: two calls for the same release at the same moment can both post. A repeat call is detected. This race window was accepted by the owner.
  - GitHub can repeat an action if it is called twice.
  - No connector has yet run against a live business system.
  - Zoho Books does not yet check the target of an invoice before creating it, and has no duplicate check beyond the go-ahead record and the reference number.

## Documentation

| File | Read it for |
| --- | --- |
| This README | What the repository is, how to run the service, and how it is laid out |
| [docs/API.md](docs/API.md) | The web addresses the service answers on, the go-ahead format, every answer, the limits and the log events |
| [Razorpay README](src/connectors/razorpay/README.md) | Refunds: what is sent, the credential, how it behaves, its answers and errors |
| [Zoho README](src/connectors/zoho/README.md) | Invoices: setup, duplicate handling, the test run and open items |
| [docs/MANIFEST.md](docs/MANIFEST.md) | The manifest format. Tested, not yet used by a connector |
| [SETUP.md](SETUP.md) | The Vercel project and every environment setting |
| [RUNBOOK.md](src/connectors/razorpay/RUNBOOK.md) | Deploying, checking, releasing a change, troubleshooting, and recovering a refund that was recorded but not confirmed |
| [docs/ADDING-A-CONNECTOR.md](docs/ADDING-A-CONNECTOR.md) | How to add a connector, from naming to deployment |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Branches, sign-off, checks and how to contribute |
| [SECURITY.md](SECURITY.md) | How to report a security problem |

## Running the service

```bash
npm ci
npm run build
npm start
```

The service reads its settings from the environment. It refuses to start if a setting is missing or unsafe. The error names the setting, never its value.

To run it locally, copy `.env.example` to `.env` and fill it in. `npm start` reads `.env` when it starts. The file is git-ignored and must never be committed. A hosted service takes the same settings from the host, and does not use a `.env` file.

| Setting | Required | Default | What it is for |
| --- | --- | --- | --- |
| `PARMANA_CONNECTOR` | Yes | none | The connector to run: `github`, `hubspot`, `paytm`, `razorpay`, `slack` or `zoho` |
| `ZOHO_ACCESS_TOKEN` | Yes, for `zoho` | none | A Zoho access token. Sent only in its header, and never shown in an error. See [the Zoho README](src/connectors/zoho/README.md) |
| `ZOHO_ORGANIZATION_ID` | Yes, for `zoho` | none | The Zoho Books organization id, digits only |
| `RAZORPAY_KEY_PAIR` | Yes, for `razorpay` | none | The Razorpay credential, `<key id>:<key secret>`. The key id starts with `rzp_test_` or `rzp_live_` |
| `SLACK_BOT_TOKEN` | Yes, for `slack` | none | The Slack bot token (`xoxb-...`). It needs the `chat:write`, `channels:history` and `groups:history` permissions. Never shown in an error. See [the Slack README](src/connectors/slack/README.md) |
| `GITHUB_APP_CREDENTIAL` | Yes, for `github` | none | `<app id>:<installation id>:<base64 of the app's private key>`. A fresh token is made for each call and never stored. See [the GitHub README](src/connectors/github/README.md) |
| `HUBSPOT_PRIVATE_APP_TOKEN` | Yes, for `hubspot` | none | A HubSpot private app token. Never shown in an error. See [the HubSpot README](src/connectors/hubspot/README.md) |
| `PAYTM_MERCHANT_CREDENTIAL` | Yes, for `paytm` | none | `<merchant id>:<merchant key>`. The key must be exactly 16 bytes. Staging only. See [the Paytm README](src/connectors/paytm/README.md) |
| `PARMANA_ALLOW_LIVE_KEYS` | No | `false` | Allows live Razorpay keys. Leave unset until a live test is approved. Must be `true` or `false` |
| `PARMANA_PUBLIC_KEY` | One of the two | none | Parmana's public key, as PEM text. Go-aheads are refused unless they verify against it |
| `PARMANA_PUBLIC_KEY_FILE` | One of the two | none | The path to Parmana's public key. Set this or `PARMANA_PUBLIC_KEY`, never both |
| `PARMANA_RELEASE_AUDIENCE` | Yes | none | This service's address, exactly as registered in Parmana core. Must start with `https://` |
| `PARMANA_RELEASE_LEDGER` | No | `postgres` | `postgres` shares the used-go-ahead record across copies of the service. `memory` is for one copy and for tests. The older name `PARMANA_NONCE_STORE` still works, with a warning |
| `PARMANA_DATABASE_URL` | With `postgres` | none | The database for the used-go-ahead record. The service creates its table on start |
| `PARMANA_SERVICE_PORT` | No | `8080` | The port to listen on, from 1 to 65535 |
| `PARMANA_SERVICE_HOST` | No | `127.0.0.1` | The address to listen on. A hosted service needs `0.0.0.0` |
| `PARMANA_CONNECTOR_TIMEOUT_MS` | No | `10000` | How long a connector call may take, in milliseconds (100 to 120000). For Razorpay, this covers all its calls for one refund. See [the Razorpay README](src/connectors/razorpay/README.md) |

How secrets get into the environment, through the host's settings or a secret manager, is a deployment choice. This repository doesn't make it.

## What the service checks

Before a connector runs, a go-ahead must pass every check: its shape, its signature, its destination, its action, its expiry (with 30 seconds of clock difference allowed), and that it hasn't been used before. The used-go-ahead record is written only after the other checks pass, and before the connector runs. So a go-ahead refused for another reason can be sent again with a fresh signature, and two copies of the service can never both act on one go-ahead.

A go-ahead that passes runs its connector once. A refused one returns `403` with every reason found, and nothing runs. The full list of checks, answers, status codes and limits is in [docs/API.md](docs/API.md).

**A known limit.** The go-ahead is recorded before the connector runs. If the service stops after recording it and before the connector finishes, that go-ahead is refused on every later attempt, and someone has to check the business system by hand. This is the price of acting at most once. The steps are in [RUNBOOK.md](src/connectors/razorpay/RUNBOOK.md).

`GET /health` returns `{"status":"UP"}`. It shows that the process is running. It doesn't check the database or the business system.

## Logs

The service writes one line of JSON per event to standard output. A log line never contains a password or a request body. A failed connector call is logged with its error code and the connector's own message, which is capped at 300 characters and never contains the credential. The events are listed in [docs/API.md](docs/API.md#logs).

On a stop signal, the service stops taking new connections, lets requests in progress finish for up to 25 seconds, and then exits.

## Deployment on Vercel

The production service is a set of Vercel functions:

- `api/execute.ts` serves `POST /api/execute`.
- `api/health.ts` serves `GET /api/health`.

The Vercel adapter removes the `/api` prefix and passes each request to the same handler the local service uses. It reads its settings on the first request, not at build time. If a setting is missing or invalid, it returns `500` with `{"error":"service is not configured"}`, and the reason is written to the log as `service_not_configured`. Settings come from the Vercel environment, set up as described in [SETUP.md](SETUP.md). The placeholder page in `public/` is what visitors see at the site root.

## Layout

| Path | What it holds |
| --- | --- |
| `src/connector-contract.ts` | The shared format for requests, answers, errors and connectors. Imports nothing |
| `src/connector.ts`, `src/manifest.ts`, `schema/manifest.schema.json` | The generic connector and manifest format. Tested, not yet used by a connector |
| `src/connectors/<vendor>/` | One folder per vendor: its code, its README and any check script. Its tests are in `tests/connectors/<vendor>/` |
| `src/service/` | The service: settings, go-ahead checks, the used-go-ahead record, the web server, logging and the list of connectors |
| `src/signal/` | The Razorpay payment signal service. It answers read-only questions from Parmana core |
| `src/main.ts` | The entry point for running locally |
| `api/execute.ts`, `api/health.ts` | The Vercel functions |
| `public/index.html` | The placeholder page at the site root |
| `src/connectors/razorpay/test-run.mjs` | The Razorpay test-mode check |
| `tests/` | Tests for connectors, the service, the Vercel adapter and the rules below. Tests that need PostgreSQL run only when `PARMANA_TEST_DATABASE_URL` is set |
| `docs/` | The API and manifest references. Each connector's own reference is in its folder |
| `.github/` | Automated checks, security scanning, dependency updates and code owners |

## Release checks

A go-ahead from Parmana core runs only if every check passes:

- Its signature checks out against the trusted key, and it names the default key.
- Its audience is this service.
- Its capability is one this service provides.
- Its issue time is no more than 30 seconds in the future.
- Its expiry has not passed, allowing 30 seconds of clock difference.
- Its expiry is after its issue time, and it lasts at most 60 seconds.

Parmana core issues every go-ahead with a 60-second lifetime and only shortens it, so a longer one was not issued by Parmana. A go-ahead whose `businessTransactionId` has already been used is refused, and the connector doesn't run again.

## Rules for connectors

These rules keep each connector separate from the others and from the shared engine. The boundary test in `tests/boundaries.test.ts` checks them.

- A vendor connector imports only Node.js built-ins, files in its own folder, and the shared contract.
- A vendor connector never imports the manifest engine, another vendor's connector, or code from Parmana core.
- The shared contract imports nothing. Keep it that way.

## Adding a connector

Read [docs/ADDING-A-CONNECTOR.md](docs/ADDING-A-CONNECTOR.md). It covers the two kinds of component (an action connector and a read-only signal source), naming, the list of connectors, settings, tests, the steps in Parmana core, deployment, and the checklist before merging.

## Contributing a connector

Anyone can propose a connector here. Three things are true at all times:

1. **Merging code here does not let it act.** A connector runs only after Parmana core approves its capability. That approval is a separate change, made in Parmana core by one person who proposes it and a different person who approves it with a step-up signature. See [docs/ADDING-A-CONNECTOR.md, section 6](docs/ADDING-A-CONNECTOR.md#6-set-up-parmana-core-a-separate-change-in-parmana-core).
2. **Each connector meets one standard.** It must say how a repeat is prevented, list its scopes, and, if it has a live test, keep that test opt-in. The standards are in [docs/ADDING-A-CONNECTOR.md](docs/ADDING-A-CONNECTOR.md), sections 2a, 4a and 5. The test suite checks the parts that can be checked mechanically.
3. **Each connector has a status.** Its row in [docs/CONNECTOR-STATUS.md](docs/CONNECTOR-STATUS.md) says what it has run against, and what it is stuck on. A connector that has not run against its vendor's real system is listed as not run.

A pull request for a new connector is reviewed as a security change. The code owners in `.github/CODEOWNERS` review it. Report a vulnerability privately, as [SECURITY.md](SECURITY.md) describes.

## Razorpay connector

`src/connectors/razorpay/razorpay-connector.ts` provides refunds. Each refund carries the go-ahead's `businessTransactionId` as its receipt, so a repeat returns the existing refund instead of making another. Requests are refused before anything is sent to Razorpay, live keys are refused unless allowed, and the caller receives only the error code. To check for an earlier refund, the connector reads up to 1,000 past refunds, and it refuses rather than guess beyond that. If a failure happens after a refund may have been sent, the service says to check Razorpay before doing anything else. The full behaviour, limits, answers and error codes are in [its README](src/connectors/razorpay/README.md).

## Razorpay test-mode run

This checks the connector against Razorpay's test system. (For Slack, see the live test in [the Slack README](src/connectors/slack/README.md#live-test). It posts one message to a disposable test channel.) Run it on your own machine, with a test key and a captured test payment.

Put the two values in `.env.live` in the repository root. All live-test settings for every connector go in this one file. It is git-ignored, so the key never reaches the repository:

```bash
RAZORPAY_KEY_PAIR=rzp_test_<KEY_ID>:<KEY_SECRET>
RAZORPAY_TEST_PAYMENT_ID=pay_<PAYMENT_ID>
```

Then run the check. The command loads `.env.live` itself, so no `export` lines are needed:

```bash
npm ci && npm run build
node --env-file-if-exists=.env.live src/connectors/razorpay/test-run.mjs
```

Windows PowerShell uses the same two commands. Run them from the repository root.

The check makes one test refund of `RAZORPAY_TEST_AMOUNT` paise (default 100), confirms that a repeat returns the same refund, and confirms two refusals. Test-mode refunds move no money. The script refuses anything that isn't a test key, and it never prints the key. `.env.example` lists the setting names for every connector, with blank values.

Run it on the branch that holds the current connector. The header change (`X-Refund-Idempotency`) is covered only by a run made after that change. The last recorded pass, on 24 November 2026, came after it.

## Dependencies

`@parmana/crypto` 0.1.0 is used for the standard format that the signature covers. Its dependency `@parmana/shared` 0.1.0 loads `dotenv` at runtime without declaring it, so this repository declares `dotenv` itself. Remove that entry once the upstream package declares it.

## Commands

```bash
npm ci
npm run build
npm run typecheck
npm test
npm start
```

| Command | What it does |
| --- | --- |
| `npm run build` | Builds into `dist/`. Needed before `npm start` and the Razorpay test-mode run |
| `npm run typecheck` | Checks the types, without writing output |
| `npm test` | Runs the test suite. PostgreSQL tests run only when `PARMANA_TEST_DATABASE_URL` is set |
| `npm start` | Runs `dist/main.js`, reading `.env` if it exists |

Requires Node.js 24 or later. Automated checks run on Node 24.

## Automated checks

- **CI** runs on pushes to `main` and on pull requests. It builds and tests on Node 24, with a temporary PostgreSQL 16 database for the used-go-ahead tests.
- **CodeQL** scans the TypeScript code on pushes, on pull requests into `main`, and weekly.
- **DCO** checks that every commit has a `Signed-off-by` line.
- **Dependency review** flags newly added dependencies with known security problems.

The details are in [CONTRIBUTING.md](CONTRIBUTING.md).

## License

Apache-2.0. The licence text is in [LICENSE](LICENSE), and `package.json` declares the same licence.
