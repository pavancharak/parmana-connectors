# Design: Slack duplicate protection

- **Status:** implemented. Race window accepted (option A, owner, 2026-12-26). The owner added the scopes below to a new Slack app, "Release Notifier", and stored its token as a network secret for `slack.com`. The connector code and tests follow this design, with the one change noted under "Lookup before posting".
- **Owner:** Pavan Charak
- **Affects:** `src/connectors/slack/slack-connector.ts` and its README ("Idempotency" section, updated to describe the lookup).
- **Date:** 2026-12-26

## Problem

`chat.postMessage` has no idempotency key, and Slack sends no receipt for a message. The connector posts whenever it is called. If a request reaches Slack but the response is lost, a retry posts the message again. A repeated release also posts again. The README records this as open.

The GitHub comment connector already solves the same problem by looking for a marker before posting (see `docs/` and the GitHub README). Slack needs its own version, because Slack has no comment marker and strips HTML comments from message text.

## Decision

Check for an earlier post before posting, using a marker in the message text. Look again after an unclear result, so a lost response does not cause a second post.

### 1. Marker in the text

Every message carries a visible suffix built from the release's `btx` identifier:

```
<message text>
ref: btx-<id>
```

- The suffix is part of the text the caller sends. The connector adds it and must not change the caller's text otherwise.
- The `ref:` form is visible to readers. It is not hidden. A hidden marker would need Slack's formatting, which Slack can strip.
- The marker must be unique per release. The connector refuses a call with no `btx` identifier, with `invalid_input`.

### 2. Lookup before posting

Before `chat.postMessage`, call `conversations.history` for the target channel:

- `channel` is the channel the release authorised (already enforced by the connector).
- No `oldest` bound. The connector receives no release timestamp, so it reads the most recent messages instead. Implemented as 10 pages of 200, that is the last 2,000 messages. A channel busier than that fails closed. Adding a release timestamp would need a change to the request contract, so it is left for a later decision.
- Page with `cursor`. Stop at the first match.

Results:

| Lookup result | Action |
| --- | --- |
| A message contains `ref: btx-<id>` | Return `alreadyPosted: true` with the Slack message `ts`. Post nothing. |
| No match, and the lookup finished within the limit | Post with `chat.postMessage`. |
| The lookup failed, or ran past the page limit | Post nothing. Return an error. Fail closed. |

The connector never posts on an unknown state.

### 3. Lookup after an unclear result

If `chat.postMessage` times out or returns an unclear error, run the same lookup once before reporting failure:

- Marker found: the message was posted. Return success with `alreadyPosted: true` and the `ts`.
- Not found: report failure. The caller may retry, and the next call runs the lookup again.
- Lookup failed: report that the outcome is unknown. Do not retry automatically.

## Scope change (needs owner approval)

The lookup needs channel-read access on the bot token:

- `channels:history` for public channels.
- `groups:history` for private channels.
- `channels:read` or `groups:read` only if the connector must resolve a channel name to an ID. The connector takes an ID, so this is not required.

Adding a scope is a change to the Slack app's permissions. The owner makes it in the Slack app settings. It also means the bot can read message history in the channel, which is wider access than the current post-only permission. Review that before approving.

## Race window (decided: option A accepted by the owner, 2026-12-26)

Two calls for the same release can run at the same time. Both may find no marker and both post. The lookup narrows the window but does not close it.

Options:

- **A. Accept the window.** Lookup before posting covers retries and lost responses. Concurrent duplicates remain possible. This is the smallest change.
- **B. Close the window with a lock.** Parmana writes a "sending" record for the `btx` identifier before posting, and a second call waits or refuses. This needs durable storage in the execution service, so it is a larger change that touches core, not only the connector.

Decision: option A. Concurrent duplicates remain possible. Revisit option B only if concurrent releases to one channel become possible in practice.

## Tests

- The marker is appended, and the caller's text is otherwise unchanged.
- A call with no `btx` identifier is refused with `invalid_input`.
- A marker found in history returns `alreadyPosted: true` and posts nothing.
- A lookup that fails, or runs past the page limit, posts nothing.
- A timeout followed by a found marker returns success without a second post.
- A timeout followed by no marker reports failure and does not retry.
- The lookup stops at the page limit and fails closed when the channel has more history than that.

## Out of scope

- An in-core Slack connector. `parmana-core` has no Slack connector code, so there is nothing to change there. An earlier note said otherwise; that was not verified and is withdrawn.
- Retries by the execution service. The connector does not retry on its own, so this design does not change that.

## Open questions for the owner

1. Approve adding `channels:history` and `groups:history` to the bot token? Which channel types do releases post to?
2. Accept the race window (option A), or require the lock (option B)?
3. Is there a Slack connector in any repository other than parmana-connectors that needs the same design? None was found in parmana-core.

## Live test result (2026-12-26)

Dated note. The sections above are not rewritten.

- **Workspace:** "Release Test" (team `T0CV98V5LFR`), channel `#all-release-test` (`C0CV98V9K39`). The bot was invited.
- **Token:** the Release Test app's bot token, stored as the `slack.com` network secret. The INSPO Experts token is no longer used.
- **Method:** the connector code could not run against the live API, because the stored secret is read by the proxy and can't be passed to the connector. The same two steps were run through the proxy instead: a history lookup, a post, then a history lookup.
- **Results:**
  - First lookup: 0 messages in the channel. Nothing found, so a post was allowed.
  - Post: accepted, `ts` `1798285947.468249`. The text ended with `ref: btx-test-20261226115227`.
  - Second lookup: the reference line was found once, so a repeat call would return that message and post nothing.
- **Not tested:** the connector code itself against live Slack, and the paths for a dropped connection and a lookup that fails.
- **Cleanup:** the test message is still in `#all-release-test`.
