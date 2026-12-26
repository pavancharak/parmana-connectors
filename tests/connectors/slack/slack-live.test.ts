import { describe, expect, it, vi } from "vitest";

import { ConnectorError, type ConnectorRequest } from "../../../src/connector-contract.js";
import { SLACK_POST_MESSAGE_CAPABILITY, createSlackConnector } from "../../../src/connectors/slack/slack-connector.js";

// Live tests against Slack's real API, with a real bot token, in a DISPOSABLE test channel.
// They run only when the environment opts in, so a normal `npm test` never reaches Slack.
//
//   ALLOW_LIVE_SLACK=1                 required to run any live test
//   TEST_SLACK_BOT_TOKEN               the bot token of a test app installed in the test workspace
//   TEST_SLACK_CHANNEL                 the channel ID of a DISPOSABLE test channel, for example C0123456789.
//                                      The bot must be a member of it.
//
//   ALLOW_LIVE_SLACK_WRITES=1          required for the tests that post a message
//
// A missing variable under ALLOW_LIVE_SLACK=1 is a failure, not a skip, so an explicit
// live run cannot pass without doing anything. The token is never printed.

// Real Slack calls can take longer than vitest's 5 second default.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

const LIVE = process.env["ALLOW_LIVE_SLACK"] === "1";
const WRITES = process.env["ALLOW_LIVE_SLACK_WRITES"] === "1";
const describeLive = LIVE ? describe : describe.skip;
const describeWrites = LIVE && WRITES ? describe : describe.skip;

function requireEnv(name: string): string {
  const value = process.env[name];
  if (value === undefined || value.trim() === "") {
    throw new Error(`ALLOW_LIVE_SLACK=1 is set but ${name} is not. Set it, or unset ALLOW_LIVE_SLACK.`);
  }
  return value.trim();
}

function liveRequest(businessTransactionId: string, text: string, channel = requireEnv("TEST_SLACK_CHANNEL")): ConnectorRequest {
  return {
    capability: SLACK_POST_MESSAGE_CAPABILITY,
    parameters: { channel, text },
    target: channel,
    businessTransactionId,
  };
}

function liveContext() {
  return {
    credential: { providerId: "slack-live", credentialId: "TEST_SLACK_BOT_TOKEN", value: requireEnv("TEST_SLACK_BOT_TOKEN") },
    timeoutMs: 30_000,
  };
}

/** A fresh id for each run, so one run never matches an earlier run's message. */
function uniqueBtx(label: string): string {
  return `live-${label}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

describeWrites("slack live: duplicate check against the real API", () => {
  it("posts once, then a repeat of the same release returns the earlier message and posts nothing", async () => {
    const connector = createSlackConnector();
    const btx = uniqueBtx("repeat");
    const text = "Live test: a Release Notifier test post. It may be deleted.";

    const first = await connector.execute(liveRequest(btx, text), liveContext());
    expect(first.metadata.body).toMatchObject({ alreadyPosted: false });
    const firstTs = (first.metadata.body as { ts: string | null }).ts;
    expect(firstTs).toEqual(expect.any(String));

    // The repeat must find the message, not post again. Slack's history can lag a moment after a post,
    // so allow a few short waits before failing.
    let second: Awaited<ReturnType<typeof connector.execute>> | undefined;
    for (let attempt = 0; attempt < 5; attempt++) {
      second = await connector.execute(liveRequest(btx, text), liveContext());
      if ((second.metadata.body as { alreadyPosted?: boolean }).alreadyPosted === true) break;
      await new Promise((resolve) => setTimeout(resolve, 2_000));
    }
    expect(second?.metadata.body).toMatchObject({ alreadyPosted: true, ts: firstTs });
  });
});

describeLive("slack live: a lookup that cannot finish posts nothing", () => {
  it("refuses a channel the bot cannot read, and posts nothing", async () => {
    const connector = createSlackConnector();
    // A channel ID that does not exist in this workspace. Slack refuses the history read, so nothing is posted.
    const missing = "C000000000";
    await expect(connector.execute(liveRequest(uniqueBtx("missing"), "Live test: must not post", missing), liveContext())).rejects.toBeInstanceOf(ConnectorError);
  });
});
