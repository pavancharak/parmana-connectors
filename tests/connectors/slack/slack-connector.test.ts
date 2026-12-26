import { describe, expect, it } from "vitest";

import { ConnectorError, type ConnectorExecutionContext, type ConnectorRequest } from "../../../src/connector-contract.js";
import { SLACK_POST_MESSAGE_CAPABILITY, createSlackConnector, parseSlackBotToken, slackReferenceLine, slackTokenFingerprint } from "../../../src/connectors/slack/slack-connector.js";

const TOKEN = "slack-test-bot-token-not-real";
const CHANNEL = "C0123456789";
const BTX = "3b8f4c1e-2a7d-4e9b-9c6f-1d2e3f4a5b6c";
const REF = `ref: btx-${BTX}`;
const TS = "1700000000.000100";

interface Sent {
  readonly url: string;
  readonly method: string;
  readonly headers: Record<string, string>;
  readonly body: Record<string, unknown> | undefined;
}

type Reply = unknown;

/**
 * A fake Slack. `history` is the list of answers to conversations.history, one per call (the last repeats).
 * `reply` answers chat.postMessage. `failPost` makes the post throw, as if the connection dropped.
 */
function fakeSlack(options: { reply?: Reply; status?: number; failPost?: boolean; rawText?: string; history?: Reply[] } = {}) {
  const sent: Sent[] = [];
  let historyCalls = 0;
  const history = options.history ?? [{ ok: true, messages: [], has_more: false }];
  const doFetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    const headers = (init?.headers ?? {}) as Record<string, string>;
    const body = typeof init?.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : undefined;
    sent.push({ url: String(input), method, headers, body });

    if (method === "GET") {
      const reply = history[Math.min(historyCalls, history.length - 1)];
      historyCalls++;
      return new Response(JSON.stringify(reply), { status: 200 });
    }
    if (options.failPost) throw new Error("socket reset");
    const text = options.rawText ?? JSON.stringify(options.reply ?? { ok: true, channel: CHANNEL, ts: TS });
    return new Response(text, { status: options.status ?? 200 });
  }) as unknown as typeof fetch;
  return { fetch: doFetch, sent, posts: () => sent.filter((s) => s.method === "POST") };
}

function request(overrides: Partial<ConnectorRequest> = {}, parameters: Record<string, unknown> = {}): ConnectorRequest {
  return {
    capability: SLACK_POST_MESSAGE_CAPABILITY,
    parameters: { channel: CHANNEL, text: "Refund approved for ORD-7001", ...parameters },
    target: CHANNEL,
    businessTransactionId: BTX,
    ...overrides,
  };
}

function context(value: string = TOKEN): ConnectorExecutionContext {
  return { credential: { providerId: "test", credentialId: "SLACK_BOT_TOKEN", value }, timeoutMs: 5_000 };
}

describe("slack connector: credential", () => {
  it("accepts a bot token", () => {
    expect(parseSlackBotToken(TOKEN)).toBe(TOKEN);
  });

  it("refuses an empty token or one with spaces, without showing it", () => {
    expect(() => parseSlackBotToken("")).toThrow(ConnectorError);
    try {
      parseSlackBotToken("xoxb-with space");
      expect.unreachable();
    } catch (error) {
      expect((error as ConnectorError).code).toBe("credential_invalid");
      expect((error as ConnectorError).message).not.toContain("xoxb-with");
    }
  });

  it("gives a fingerprint that is not a piece of the token", () => {
    const fingerprint = slackTokenFingerprint(TOKEN);
    expect(fingerprint).toMatch(/^fp_[0-9a-f]{12}$/);
    expect(TOKEN).not.toContain(fingerprint);
  });
});

describe("slack connector: request checks, before any call", () => {
  it("refuses another capability", async () => {
    const fake = fakeSlack();
    await expect(createSlackConnector({ fetch: fake.fetch }).execute(request({ capability: "slack:delete" }), context())).rejects.toMatchObject({ code: "unknown_capability" });
    expect(fake.sent).toHaveLength(0);
  });

  it("refuses a parameter that is not allowed", async () => {
    const fake = fakeSlack();
    await expect(createSlackConnector({ fetch: fake.fetch }).execute(request({}, { as_user: true }), context())).rejects.toMatchObject({ code: "invalid_input" });
    expect(fake.sent).toHaveLength(0);
  });

  it("refuses a channel that is not the authorised target", async () => {
    const fake = fakeSlack();
    await expect(createSlackConnector({ fetch: fake.fetch }).execute(request({ target: "C9999999999" }), context())).rejects.toMatchObject({ code: "invalid_input" });
    expect(fake.sent).toHaveLength(0);
  });

  it("refuses a release with no target", async () => {
    const fake = fakeSlack();
    await expect(createSlackConnector({ fetch: fake.fetch }).execute(request({ target: undefined }), context())).rejects.toMatchObject({ code: "invalid_input" });
    expect(fake.sent).toHaveLength(0);
  });

  it("refuses an empty text", async () => {
    const fake = fakeSlack();
    await expect(createSlackConnector({ fetch: fake.fetch }).execute(request({}, { text: "" }), context())).rejects.toMatchObject({ code: "invalid_input" });
    expect(fake.sent).toHaveLength(0);
  });

  it("refuses a release with no businessTransactionId, before any call", async () => {
    const fake = fakeSlack();
    await expect(createSlackConnector({ fetch: fake.fetch }).execute(request({ businessTransactionId: undefined }), context())).rejects.toMatchObject({ code: "invalid_input" });
    expect(fake.sent).toHaveLength(0);
  });

  it("refuses a businessTransactionId with a character the marker cannot carry", async () => {
    const fake = fakeSlack();
    await expect(createSlackConnector({ fetch: fake.fetch }).execute(request({ businessTransactionId: "abc def" }), context())).rejects.toMatchObject({ code: "invalid_input" });
    expect(fake.sent).toHaveLength(0);
  });
});

describe("slack connector: posting when no earlier message exists", () => {
  it("looks in the channel history, then posts with the reference line and the bearer token", async () => {
    const fake = fakeSlack();
    const response = await createSlackConnector({ fetch: fake.fetch }).execute(request(), context());

    expect(response.success).toBe(true);
    expect(response.metadata.body).toEqual({ channel: CHANNEL, ts: TS, tokenFingerprint: slackTokenFingerprint(TOKEN), alreadyPosted: false });

    expect(fake.sent[0]?.method).toBe("GET");
    expect(fake.sent[0]?.url).toContain("https://slack.com/api/conversations.history?");
    expect(fake.sent[0]?.url).toContain(`channel=${CHANNEL}`);
    expect(fake.sent[0]?.headers["authorization"]).toBe(`Bearer ${TOKEN}`);

    expect(fake.posts()).toHaveLength(1);
    expect(fake.posts()[0]?.url).toBe("https://slack.com/api/chat.postMessage");
    expect(fake.posts()[0]?.headers["authorization"]).toBe(`Bearer ${TOKEN}`);
    expect(fake.posts()[0]?.body).toEqual({ channel: CHANNEL, text: `Refund approved for ORD-7001\n\n${REF}` });
  });

  it("builds the reference line from the businessTransactionId", () => {
    expect(slackReferenceLine(BTX)).toBe(REF);
  });
});

describe("slack connector: a repeat of an earlier post", () => {
  it("returns the earlier message and posts nothing", async () => {
    const fake = fakeSlack({
      history: [{ ok: true, messages: [{ text: `Refund approved for ORD-7001\n\n${REF}`, ts: "1700000000.000042" }], has_more: false }],
    });
    const response = await createSlackConnector({ fetch: fake.fetch }).execute(request(), context());

    expect(response.metadata.body).toEqual({ channel: CHANNEL, ts: "1700000000.000042", tokenFingerprint: slackTokenFingerprint(TOKEN), alreadyPosted: true });
    expect(fake.posts()).toHaveLength(0);
  });

  it("does not match a shorter id inside a longer one", async () => {
    const fake = fakeSlack({
      history: [{ ok: true, messages: [{ text: `Other release\n\nref: btx-${BTX}9`, ts: TS }], has_more: false }],
    });
    const response = await createSlackConnector({ fetch: fake.fetch }).execute(request(), context());

    expect(response.metadata.body).toMatchObject({ alreadyPosted: false });
    expect(fake.posts()).toHaveLength(1);
  });

  it("finds the message on a later page of history", async () => {
    const fake = fakeSlack({
      history: [
        { ok: true, messages: [{ text: "unrelated", ts: "1" }], has_more: true, response_metadata: { next_cursor: "page-2" } },
        { ok: true, messages: [{ text: `Refund\n\n${REF}`, ts: "2" }], has_more: false },
      ],
    });
    const response = await createSlackConnector({ fetch: fake.fetch }).execute(request(), context());

    expect(response.metadata.body).toMatchObject({ ts: "2", alreadyPosted: true });
    expect(fake.sent[1]?.url).toContain("cursor=page-2");
    expect(fake.posts()).toHaveLength(0);
  });
});

describe("slack connector: a lookup that cannot finish posts nothing", () => {
  it("refuses when Slack cannot read the channel, for example when the bot is not a member", async () => {
    const fake = fakeSlack({ history: [{ ok: false, error: "not_in_channel" }] });
    await expect(createSlackConnector({ fetch: fake.fetch }).execute(request(), context())).rejects.toThrow(/not_in_channel/);
    expect(fake.posts()).toHaveLength(0);
  });

  it("refuses when the history answer has no message list", async () => {
    const fake = fakeSlack({ history: [{ ok: true }] });
    await expect(createSlackConnector({ fetch: fake.fetch }).execute(request(), context())).rejects.toMatchObject({ code: "upstream_error" });
    expect(fake.posts()).toHaveLength(0);
  });

  it("refuses when the channel has more history than the page limit", async () => {
    const page = { ok: true, messages: [{ text: "unrelated", ts: "1" }], has_more: true, response_metadata: { next_cursor: "more" } };
    const fake = fakeSlack({ history: [page] });
    await expect(createSlackConnector({ fetch: fake.fetch }).execute(request(), context())).rejects.toThrow(/too many recent messages/);
    expect(fake.posts()).toHaveLength(0);
  });
});

describe("slack connector: an unclear post", () => {
  it("looks again after a dropped connection, and returns the message if it is there", async () => {
    const fake = fakeSlack({
      failPost: true,
      history: [
        { ok: true, messages: [], has_more: false },
        { ok: true, messages: [{ text: `Refund\n\n${REF}`, ts: "9" }], has_more: false },
      ],
    });
    const response = await createSlackConnector({ fetch: fake.fetch }).execute(request(), context());

    expect(response.metadata.body).toMatchObject({ ts: "9", alreadyPosted: true });
    expect(fake.posts()).toHaveLength(1);
  });

  it("reports an unknown outcome when the look after a dropped connection finds nothing, and does not post again", async () => {
    const fake = fakeSlack({ failPost: true });
    await expect(createSlackConnector({ fetch: fake.fetch }).execute(request(), context())).rejects.toThrow(/Check the channel/);
    expect(fake.posts()).toHaveLength(1);
  });

  it("reports an unknown outcome when the look after a dropped connection itself fails", async () => {
    const fake = fakeSlack({
      failPost: true,
      history: [{ ok: true, messages: [], has_more: false }, { ok: false, error: "ratelimited" }],
    });
    await expect(createSlackConnector({ fetch: fake.fetch }).execute(request(), context())).rejects.toThrow(/check for it failed/);
    expect(fake.posts()).toHaveLength(1);
  });
});

describe("slack connector: answers from the post", () => {
  it("treats ok: false as a refusal, even though HTTP is 200", async () => {
    const fake = fakeSlack({ reply: { ok: false, error: "channel_not_found" } });
    await expect(createSlackConnector({ fetch: fake.fetch }).execute(request(), context())).rejects.toThrow(/channel_not_found/);
  });

  it("refuses a response without an ok field", async () => {
    const fake = fakeSlack({ reply: { channel: CHANNEL } });
    await expect(createSlackConnector({ fetch: fake.fetch }).execute(request(), context())).rejects.toMatchObject({ code: "upstream_error" });
  });

  it("refuses an HTTP error", async () => {
    const fake = fakeSlack({ status: 500, reply: { ok: true } });
    await expect(createSlackConnector({ fetch: fake.fetch }).execute(request(), context())).rejects.toMatchObject({ code: "upstream_error" });
  });

  it("refuses a body that is not JSON", async () => {
    const fake = fakeSlack({ rawText: "<html>oops</html>" });
    await expect(createSlackConnector({ fetch: fake.fetch }).execute(request(), context())).rejects.toMatchObject({ code: "upstream_error" });
  });

  it("does not show the token in any error", async () => {
    const fake = fakeSlack({ reply: { ok: false, error: "not_authed" } });
    try {
      await createSlackConnector({ fetch: fake.fetch }).execute(request(), context());
      expect.unreachable();
    } catch (error) {
      expect(String((error as Error).message)).not.toContain(TOKEN);
    }
  });

  it("does not repeat an error code that is not a short Slack code", async () => {
    const fake = fakeSlack({ reply: { ok: false, error: "<script>token=xoxb-leak</script>" } });
    try {
      await createSlackConnector({ fetch: fake.fetch }).execute(request(), context());
      expect.unreachable();
    } catch (error) {
      expect(String((error as Error).message)).not.toContain("xoxb-leak");
      expect(String((error as Error).message)).toContain("unknown_error");
    }
  });
});
