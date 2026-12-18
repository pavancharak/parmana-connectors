# Vercel setup for parmana-connectors

This file records how the Vercel project is set up. It holds no secret values. Where a value is secret, the table gives a placeholder and the place to get it.

## Project

| Item | Value |
| --- | --- |
| Vercel team | pavan-dev-singh-charaks-projects |
| Vercel project | parmana-connectors |
| Git repository | pavancharak/parmana-connectors |
| Production branch | main |
| Preview | every other branch |
| Production URL | https://parmana-connectors.vercel.app |
| Framework preset | Other |
| Build command | override set to `echo "no static build"`; the TypeScript build is not run on Vercel |
| Output directory | `public` (contains a placeholder page) |
| Install command | `npm ci` |
| Node.js | 24.x |

The functions are `api/execute.ts` (served at `/api/execute`) and `api/health.ts` (served at `/api/health`). Vercel compiles them from `api/`.

## Environment variables (Production)

| Name | Type | Value | Where the value comes from |
| --- | --- | --- | --- |
| `PARMANA_CONNECTOR` | Secret | `razorpay` | Fixed |
| `PARMANA_ALLOW_LIVE_KEYS` | Secret | `false` | Fixed. Stays `false` until live use is approved |
| `PARMANA_RELEASE_LEDGER` | Secret | `postgres` | Fixed |
| `PARMANA_PUBLIC_KEY` | Config | One line, PEM text, with `\n` for line breaks: `-----BEGIN PUBLIC KEY-----\n<base64 key>\n-----END PUBLIC KEY-----` | The `pem` field of `https://parmana-api-real.vercel.app/keys/default`. The key is public. Config type, so it can be revealed in the dashboard |
| `PARMANA_RELEASE_AUDIENCE` | Secret | `https://parmana-connectors.vercel.app/api/execute` | Must match the URL registered for this endpoint in parmana-core |
| `PARMANA_DATABASE_URL` | Secret | `postgresql://<user>:<PASSWORD>@<host>:6543/postgres` (placeholder) | Supabase project `parmana-connectors`, Connect page, Transaction pooler string, with the database password filled in. Do not use the `parmana-sandbox` project, which is production's database |
| `SLACK_BOT_TOKEN` | Secret | `xoxb-<TOKEN>` (placeholder). Needed only when `PARMANA_CONNECTOR=slack` | Slack app settings, OAuth and Permissions, bot token. Use a test workspace until live use is approved |
| `GITHUB_APP_CREDENTIAL` | Secret | `<APP_ID>:<INSTALLATION_ID>:<BASE64_PEM>` (placeholder). Needed only when `PARMANA_CONNECTOR=github` | GitHub App settings: its id, a generated private key, and the installation id. Use a test repository until live use is approved |
| `HUBSPOT_PRIVATE_APP_TOKEN` | Secret | `<PRIVATE_APP_TOKEN>` (placeholder). Needed only when `PARMANA_CONNECTOR=hubspot` | HubSpot, Settings, Integrations, Private Apps. Use a test portal until live use is approved |
| `ZOHO_ACCESS_TOKEN` | Secret | `<OAUTH_ACCESS_TOKEN>` (placeholder). Needed only when `PARMANA_CONNECTOR=zoho`. No spaces | Zoho API Console, an OAuth access token with only the Zoho Books invoice scopes the connector needs. Use a test organization until live use is approved. See [the Zoho README](src/connectors/zoho/README.md) |
| `ZOHO_ORGANIZATION_ID` | Secret | `<DIGITS>` (placeholder). Needed only when `PARMANA_CONNECTOR=zoho`. Digits only | Zoho Books, the organization's settings. The service refuses to start without it |
| `PAYTM_MERCHANT_CREDENTIAL` | Secret | `<MERCHANT_ID>:<MERCHANT_KEY>` (placeholder). Needed only when `PARMANA_CONNECTOR=paytm`. Staging credentials only | Paytm Dashboard, staging. Use staging only until production use is approved |
| `PARMANA_SIGNAL_AUDIENCE` | Secret | `https://parmana-connectors.vercel.app/api/refund-payment` (placeholder). Needed by `/api/refund-payment` | The URL that parmana-core registers for this signal source. A query for any other audience is refused |
| `PARMANA_SIGNAL_PARMANA_PUBLIC_KEY_PEM` | Secret | `-----BEGIN PUBLIC KEY-----` PEM (placeholder). Needed by `/api/refund-payment` | Parmana's signing public key, confirmed through a second channel. Used to verify each query |
| `PARMANA_SIGNAL_PARMANA_KEY_ID` | Optional | `default` (the default when unset) | The key id of Parmana's signing key, if it is not `default` |
| `PARMANA_SIGNAL_SIGNING_KEY_PEM` | Secret | `-----BEGIN PRIVATE KEY-----` PEM (placeholder). Needed by `/api/refund-payment` | This service's Ed25519 private key, which signs each answer. Generate it locally and never commit it |
| `PARMANA_SIGNAL_SIGNING_KEY_ID` | Optional | `signal-1` (the default when unset) | The key id of this service's signing key, if it is not `signal-1` |
| `PARMANA_SIGNAL_SOURCE_NAME` | Optional | `eligibility-source` (the default when unset) | The source name the service answers as. Must match what parmana-core expects for this signal source |
| `RAZORPAY_CORE_READ_KEY` | Secret | `rzp_test_<KEY_ID>:<KEY_SECRET>` (placeholder). Needed by `/api/refund-payment` | Razorpay Dashboard, test mode, a key with read access to payments. A live key (`rzp_live_`) is refused unless `PARMANA_ALLOW_LIVE_KEYS=true` |
| `RAZORPAY_KEY_PAIR` | Secret | `rzp_test_<KEY_ID>:<KEY_SECRET>` (placeholder) | Razorpay Dashboard, test mode, API Keys. Use a test key only until live use is approved |

Leave these unset:

- `PARMANA_PUBLIC_KEY_FILE`. It must not be set together with `PARMANA_PUBLIC_KEY`.
- `PARMANA_CONNECTOR_TIMEOUT_MS`. The default of 10000 ms applies.
- `PARMANA_SERVICE_PORT` and `PARMANA_SERVICE_HOST`. Vercel does not use them.

## GitHub signal service (a separate process, not Vercel)

The GitHub signal source answers parmana-core's questions about pull requests. It runs as its own Node process, started with `npm run start:github-signal`, and listens on `PORT` (default `8080`). It accepts any path, but only `POST` with `content-type: application/json`.

It reads the same `PARMANA_SIGNAL_*` names as the Razorpay signal, and it runs in its own deployment with its own values. Its own settings are:

| Variable | Kind | What it is |
| --- | --- | --- |
| `GITHUB_APP_CREDENTIAL` | Secret | `<APP_ID>:<INSTALLATION_ID>:<BASE64_PEM>`, the GitHub App's id, installation id and private key. The service refuses to start without it |
| `GITHUB_SIGNAL_ALLOWED_REPOSITORIES` | Required | Comma-separated `owner/repo` list. Only these repositories can be queried. The service refuses to start without it |
| `GITHUB_SIGNAL_SOURCE_NAME` | Optional | `github-pull-requests` (the default when unset). The source name it answers as |
| `PORT` | Optional | `8080` (the default when unset) |

The `PARMANA_SIGNAL_*` variables in the table above apply to it too. Its `PARMANA_SIGNAL_AUDIENCE` must be an `https://` URL.

## Check the configuration before deploying

The function returns a generic `500 {"error":"service is not configured"}` when its settings fail to load. The reason is only in the Vercel function logs, as `service_not_configured`. To find the problem before a deploy, run the same loader locally with the values you plan to use:

```bash
npm run check:config
```

It prints `Configuration OK` and a summary with no secret values, or the first setting that is missing or invalid. It reads the environment of the shell it runs in, so load the values first, for example from a local `.env` file (not committed). The check does not contact Razorpay or the database.

## Setting a variable

Run from the repository folder. Each command prompts for the value, so the value is not written into the command:

```powershell
vercel env add PARMANA_CONNECTOR production
vercel env add PARMANA_ALLOW_LIVE_KEYS production
vercel env add PARMANA_RELEASE_LEDGER production
vercel env add PARMANA_PUBLIC_KEY production
vercel env add PARMANA_RELEASE_AUDIENCE production
vercel env add PARMANA_DATABASE_URL production
vercel env add RAZORPAY_KEY_PAIR production
```

To list names and types without values:

```powershell
vercel env ls production
```

Secret values cannot be read back. To change one, remove it and add it again:

```powershell
vercel env rm <NAME> production
```

Environment changes apply to new deployments only. Redeploy `main` after any change.

## Rules

- Never commit a value, a `.env` file or a key pair to the repository.
- Never paste a secret into chat, a document or a log.
- Keep `PARMANA_ALLOW_LIVE_KEYS` at `false` until live use is approved.
- Keep `RAZORPAY_KEY_PAIR` on a test key until live use is approved.
