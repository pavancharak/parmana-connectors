import { generateKeyPairSync } from "node:crypto";

import { describe, expect, it } from "vitest";

import {
  type ConnectorExecutionContext,
  type ConnectorRequest,
} from "../../../src/connector-contract.js";
import {
  GITHUB_COMMENT_CAPABILITY,
  createGitHubConnector,
} from "../../../src/connectors/github/github-connector.js";

// A repeat of a release must not post a second comment. These tests use a fake GitHub that
// records every POST, so a test can show that nothing was posted.

const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const PEM = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
const INSTALL_TOKEN = "fake-installation-token-for-repeat-tests";
const COMMENTS = "/repos/acme/payments/issues/17/comments";
const BTX = "rel_2026_12_26_a";
const CREDENTIAL = `424242:99887766:${Buffer.from(PEM, "utf8").toString("base64")}`;

interface FakeOptions {
  readonly pages?: unknown[][];
  readonly listStatus?: number;
  readonly listThrows?: boolean;
}

function fakeGitHub(options: FakeOptions = {}) {
  const posts: Array<{ body: string }> = [];
  let listCalls = 0;
  const doFetch = (async (
    input: string | URL | Request,
    init?: RequestInit,
  ) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/access_tokens")) {
      return new Response(JSON.stringify({ token: INSTALL_TOKEN }), {
        status: 201,
      });
    }
    if (url.pathname === COMMENTS && init?.method === "GET") {
      listCalls++;
      if (options.listThrows) throw new Error("socket reset");
      if (options.listStatus !== undefined && options.listStatus !== 200)
        return new Response("{}", { status: options.listStatus });
      const page =
        options.pages?.[Number(url.searchParams.get("page") ?? "1") - 1] ?? [];
      return new Response(JSON.stringify(page), { status: 200 });
    }
    if (url.pathname === COMMENTS && init?.method === "POST") {
      posts.push({
        body: (JSON.parse(String(init.body)) as { body: string }).body,
      });
      return new Response(
        JSON.stringify({
          id: 900,
          html_url: "https://github.com/acme/payments/pull/17#issuecomment-900",
        }),
        { status: 201 },
      );
    }
    return new Response("{}", { status: 404 });
  }) as typeof fetch;
  return { fetch: doFetch, posts, listCalls: () => listCalls };
}

function request(body = "Released."): ConnectorRequest {
  return {
    capability: GITHUB_COMMENT_CAPABILITY,
    parameters: { body },
    target: "acme/payments#17",
    businessTransactionId: BTX,
  };
}

function context(): ConnectorExecutionContext {
  return {
    credential: {
      providerId: "test",
      credentialId: "GITHUB_APP_CREDENTIAL",
      value: CREDENTIAL,
    },
    timeoutMs: 5_000,
  };
}

describe("github:comment does not post a repeat of a release", () => {
  it("returns the existing comment for the release and posts nothing", async () => {
    const existing = {
      id: 321,
      body: `Released.\n\n<!-- parmana:btx=${BTX} -->`,
      html_url: "https://github.com/acme/payments/pull/17#issuecomment-321",
    };
    const fake = fakeGitHub({ pages: [[existing]] });

    const response = await createGitHubConnector({ fetch: fake.fetch }).execute(
      request(),
      context(),
    );

    expect(fake.posts).toHaveLength(0);
    expect(response.metadata.body).toMatchObject({
      commentId: 321,
      alreadyPosted: true,
    });
  });

  it("posts once when no comment carries the release's marker", async () => {
    const other = {
      id: 1,
      body: "Unrelated.\n\n<!-- parmana:btx=rel_other -->",
      html_url: null,
    };
    const fake = fakeGitHub({ pages: [[other]] });

    const response = await createGitHubConnector({ fetch: fake.fetch }).execute(
      request(),
      context(),
    );

    expect(fake.posts).toHaveLength(1);
    expect(fake.posts[0]?.body).toBe(
      `Released.\n\n<!-- parmana:btx=${BTX} -->`,
    );
    expect(response.metadata.body).toMatchObject({ commentId: 900 });
  });

  it("finds the marker on a later page of comments", async () => {
    const full = Array.from({ length: 100 }, (_, i) => ({
      id: i + 1,
      body: "x",
      html_url: null,
    }));
    const later = {
      id: 777,
      body: `Released.\n\n<!-- parmana:btx=${BTX} -->`,
      html_url: null,
    };
    const fake = fakeGitHub({ pages: [full, [later]] });

    const response = await createGitHubConnector({ fetch: fake.fetch }).execute(
      request(),
      context(),
    );

    expect(fake.posts).toHaveLength(0);
    expect(response.metadata.body).toMatchObject({
      commentId: 777,
      alreadyPosted: true,
    });
  });

  it("posts nothing when the comment list cannot be read", async () => {
    const fake = fakeGitHub({ listStatus: 500 });

    await expect(
      createGitHubConnector({ fetch: fake.fetch }).execute(
        request(),
        context(),
      ),
    ).rejects.toMatchObject({ code: "upstream_error" });
    expect(fake.posts).toHaveLength(0);
  });

  it("posts nothing when the request to list comments fails outright", async () => {
    const fake = fakeGitHub({ listThrows: true });

    await expect(
      createGitHubConnector({ fetch: fake.fetch }).execute(
        request(),
        context(),
      ),
    ).rejects.toMatchObject({ code: "upstream_error" });
    expect(fake.posts).toHaveLength(0);
  });
});
