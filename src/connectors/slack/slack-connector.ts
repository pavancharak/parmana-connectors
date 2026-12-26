import { createHash } from "node:crypto";

import { ConnectorError, type ConnectorExecutionContext, type ConnectorRequest, type ConnectorResponse, type GenericConnector } from "../../connector-contract.js";

/**
 * A connector for Slack. It has the same shape as the generic connector, so
 * the execution service can run either one.
 *
 * It posts one message, with chat.postMessage, to the channel the release
 * authorised. The channel in the parameters must equal the release's target,
 * so a caller cannot name an allowed channel in the target and post somewhere
 * else. Only the `channel` and `text` parameters are sent. Any other parameter
 * is refused before a call.
 *
 * Duplicate protection. Slack has no idempotency key and no receipt, so the
 * connector adds the release's businessTransactionId to the message as a
 * visible line, `ref: btx-<id>`, and looks for that line in the channel's
 * recent history before posting. A message already there is returned with
 * `alreadyPosted: true`, and nothing is posted. If the post fails in transit,
 * the connector looks once more before it reports an unknown outcome. A lookup
 * that cannot finish posts nothing. Two calls at the same moment can still both
 * post. That is the accepted race window in docs/SLACK-DEDUPE-DESIGN.md.
 *
 * Slack answers HTTP 200 even when it refuses a message. Failure is signalled
 * only by `ok: false` in the JSON body, so this connector checks `ok` and
 * fails closed when it is missing or false.
 *
 * The credential is a bot token. Errors and results carry only a fingerprint of it.
 */

export const SLACK_POST_MESSAGE_CAPABILITY = "slack:post-message";

const API = "https://slack.com/api";
const POST_MESSAGE_PATH = "/chat.postMessage";
const HISTORY_PATH = "/conversations.history";
const DEFAULT_BUDGET_MS = 10_000;
const ALLOWED_PARAMETERS: ReadonlySet<string> = new Set(["channel", "text"]);
/** Slack error codes are short lowercase words, such as "channel_not_found". Anything else is not shown. */
const SLACK_ERROR_CODE = /^[a-z_]{1,64}$/;
const BTX_PATTERN = /^[A-Za-z0-9._:-]{1,128}$/;
const HISTORY_PAGE_SIZE = 200;
const HISTORY_MAX_PAGES = 10;

export interface SlackConnectorOptions {
  /** Injectable for tests. Defaults to the global fetch. */
  readonly fetch?: typeof fetch;
}

/** A fingerprint of the token, safe to show. Never a substring of the token. */
export function slackTokenFingerprint(token: string): string {
  return `fp_${createHash("sha256").update(token, "utf8").digest("hex").slice(0, 12)}`;
}

/** Reads a bot token. Refuses an empty value or one with whitespace, without showing it. */
export function parseSlackBotToken(value: string): string {
  const token = value.trim();
  if (token === "" || /\s/.test(token)) {
    throw new ConnectorError("credential_invalid", "The Slack bot token is empty or contains spaces. Its value is not shown.");
  }
  return token;
}

/** The visible line that identifies one release in a message. */
export function slackReferenceLine(businessTransactionId: string): string {
  return `ref: btx-${businessTransactionId}`;
}

function escapeForRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function refuse(message: string): never {
  throw new ConnectorError("invalid_input", message);
}

function slackErrorCode(answer: Record<string, unknown>): string {
  return typeof answer["error"] === "string" && SLACK_ERROR_CODE.test(answer["error"]) ? answer["error"] : "unknown_error";
}

/**
 * Searches the channel's recent history for a message that carries this release's reference line.
 * Returns its timestamp, or undefined when none is found in the scanned pages. Throws when the look
 * cannot finish. Before a post, the caller treats that as "nothing was posted".
 */
async function findMessageWithReference(
  fetchPage: (cursor: string | undefined) => Promise<Response>,
  reference: RegExp,
): Promise<{ ts: string | null } | undefined> {
  let cursor: string | undefined;
  for (let page = 1; page <= HISTORY_MAX_PAGES; page++) {
    const response = await fetchPage(cursor);
    if (!response.ok) {
      throw new ConnectorError("upstream_error", `Slack returned HTTP ${response.status} while checking the channel history. Nothing was posted.`);
    }
    const body = (await response.json().catch(() => undefined)) as unknown;
    if (typeof body !== "object" || body === null || typeof (body as Record<string, unknown>)["ok"] !== "boolean") {
      throw new ConnectorError("upstream_error", "Slack returned a channel history that could not be read. Nothing was posted.");
    }
    const answer = body as Record<string, unknown>;
    if (answer["ok"] !== true) {
      throw new ConnectorError("upstream_error", `Slack could not read the channel history (${slackErrorCode(answer)}). Nothing was posted.`);
    }
    const messages = answer["messages"];
    if (!Array.isArray(messages)) {
      throw new ConnectorError("upstream_error", "Slack returned a channel history without a message list. Nothing was posted.");
    }
    for (const message of messages as Array<Record<string, unknown>>) {
      if (typeof message["text"] === "string" && reference.test(message["text"])) {
        return { ts: typeof message["ts"] === "string" ? message["ts"] : null };
      }
    }
    const meta = answer["response_metadata"] as Record<string, unknown> | undefined;
    const next = typeof meta?.["next_cursor"] === "string" ? meta["next_cursor"] : "";
    if (answer["has_more"] !== true || next === "") return undefined;
    cursor = next;
  }
  throw new ConnectorError("upstream_error", "The channel has too many recent messages to check for a repeat of this release. Nothing was posted.");
}

export function createSlackConnector(options: SlackConnectorOptions = {}): GenericConnector {
  const doFetch = options.fetch ?? fetch;

  return {
    system: "slack",
    capabilities: [SLACK_POST_MESSAGE_CAPABILITY],

    async execute(request: ConnectorRequest, context: ConnectorExecutionContext): Promise<ConnectorResponse> {
      if (request.capability !== SLACK_POST_MESSAGE_CAPABILITY) {
        throw new ConnectorError("unknown_capability", `The Slack connector does not run "${request.capability}".`);
      }

      for (const name of Object.keys(request.parameters)) {
        if (!ALLOWED_PARAMETERS.has(name)) {
          refuse(`Parameter "${name}" is not allowed for slack:post-message.`);
        }
      }

      const channel = request.parameters["channel"];
      if (typeof channel !== "string" || channel.trim() === "") {
        refuse("channel must be a non-empty string.");
      }
      // The policy binds the channel to the target. Posting elsewhere is refused.
      if (request.target === undefined || channel !== request.target) {
        refuse(`The channel "${channel}" is not the authorised target.`);
      }

      const text = request.parameters["text"];
      if (typeof text !== "string" || text === "") {
        refuse("text must be a non-empty string.");
      }

      const btx = request.businessTransactionId;
      if (typeof btx !== "string" || !BTX_PATTERN.test(btx)) {
        refuse("A message needs a businessTransactionId of letters, digits, dots, colons, underscores or hyphens.");
      }
      const reference = slackReferenceLine(btx);
      // The reference must end at a boundary, so "btx-abc" does not match "btx-abcd".
      const referencePattern = new RegExp(`${escapeForRegExp(reference)}(?![A-Za-z0-9._:-])`);
      const messageText = `${text}\n\n${reference}`;

      const token = parseSlackBotToken(context.credential.value);
      const fingerprint = slackTokenFingerprint(token);
      const authorization = `Bearer ${token}`;

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), context.timeoutMs > 0 ? context.timeoutMs : DEFAULT_BUDGET_MS);

      const historyPage = (cursor: string | undefined): Promise<Response> => {
        const query = new URLSearchParams({ channel, limit: String(HISTORY_PAGE_SIZE) });
        if (cursor !== undefined) query.set("cursor", cursor);
        return doFetch(`${API}${HISTORY_PATH}?${query.toString()}`, {
          method: "GET",
          headers: { authorization },
          signal: controller.signal,
        });
      };

      try {
        // Before posting, look for a message from this release. A repeat returns that message and posts nothing.
        // If the look cannot finish, nothing is posted: a blind post could duplicate.
        const earlier = await findMessageWithReference(historyPage, referencePattern);
        if (earlier !== undefined) {
          return {
            success: true,
            metadata: {
              status: 200,
              body: { channel, ts: earlier.ts, tokenFingerprint: fingerprint, alreadyPosted: true },
            },
          };
        }

        let response: Response;
        try {
          response = await doFetch(`${API}${POST_MESSAGE_PATH}`, {
            method: "POST",
            headers: { "content-type": "application/json; charset=utf-8", authorization },
            body: JSON.stringify({ channel, text: messageText }),
            signal: controller.signal,
          });
        } catch {
          // The message may have reached Slack before the failure. Look once more before reporting it.
          let found: { ts: string | null } | undefined;
          try {
            found = await findMessageWithReference(historyPage, referencePattern);
          } catch {
            throw new ConnectorError("upstream_error", "The message may have reached Slack, and the check for it failed. Check the channel before any other action.");
          }
          if (found !== undefined) {
            return {
              success: true,
              metadata: { status: 200, body: { channel, ts: found.ts, tokenFingerprint: fingerprint, alreadyPosted: true } },
            };
          }
          throw new ConnectorError("upstream_error", "The message may have reached Slack, and no answer was read. Check the channel before any other action.");
        }

        if (!response.ok) {
          throw new ConnectorError("upstream_error", `Slack returned HTTP ${response.status}. Check the channel before any other action.`);
        }

        let body: unknown;
        try {
          body = await response.json();
        } catch {
          throw new ConnectorError("upstream_error", "Slack returned a response that is not JSON. Check the channel before any other action.");
        }
        if (typeof body !== "object" || body === null || typeof (body as Record<string, unknown>)["ok"] !== "boolean") {
          throw new ConnectorError("upstream_error", "Slack returned a response without an ok field. Check the channel before any other action.");
        }

        const answer = body as Record<string, unknown>;
        if (answer["ok"] !== true) {
          throw new ConnectorError("upstream_error", `Slack refused the message (${slackErrorCode(answer)}).`);
        }

        return {
          success: true,
          metadata: {
            status: response.status,
            body: {
              channel: typeof answer["channel"] === "string" ? answer["channel"] : channel,
              ts: typeof answer["ts"] === "string" ? answer["ts"] : null,
              tokenFingerprint: fingerprint,
              alreadyPosted: false,
            },
          },
        };
      } catch (error) {
        if (error instanceof ConnectorError) throw error;
        throw new ConnectorError("upstream_error", "The Slack connector failed unexpectedly. Check the channel before any other action.");
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
