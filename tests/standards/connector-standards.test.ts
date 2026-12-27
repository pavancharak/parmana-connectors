import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Enforces the connector standard in docs/ADDING-A-CONNECTOR.md, sections 2a, 4a and 5.
 *
 * Every connector folder under src/connectors/ must:
 *   - have a README with an "Idempotency" section (section 2a);
 *   - state its scopes, or say the vendor has none (section 4a), unless listed in KNOWN_GAPS.scopes;
 *   - if it has a live test, have an opt-in `test:live:<vendor>` script, and a README that names the
 *     `ALLOW_LIVE_<VENDOR>` flag and `.env.live` (section 5, step 5).
 *
 * KNOWN_GAPS is the list of gaps the owner has seen and not yet decided on. An entry must be removed
 * once its connector meets the rule, so the list can only shrink. A new gap is a failing test.
 */

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const CONNECTORS = join(ROOT, "src", "connectors");
const LIVE_TESTS = join(ROOT, "tests", "connectors");

const KNOWN_GAPS: { readonly scopes: Readonly<Record<string, string>> } = {
  scopes: {},
};

function connectorFolders(): string[] {
  return readdirSync(CONNECTORS, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

function readme(vendor: string): string {
  return readFileSync(join(CONNECTORS, vendor, "README.md"), "utf8");
}

function packageScripts(): Record<string, string> {
  const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as { scripts?: Record<string, string> };
  return pkg.scripts ?? {};
}

/** The vendor has a live test file under tests/connectors/<vendor>/ whose name contains "live". */
function hasLiveTest(vendor: string): boolean {
  const dir = join(LIVE_TESTS, vendor);
  if (!existsSync(dir)) return false;
  return readdirSync(dir).some((name) => name.includes("live") && name.endsWith(".test.ts"));
}

const VENDORS = connectorFolders();

describe("connector standard: every connector has an Idempotency section (section 2a)", () => {
  it.each(VENDORS)("%s", (vendor) => {
    expect(readme(vendor)).toMatch(/^#+\s*Idempotency\b/im);
  });
});

describe("connector standard: scopes are stated, or the gap is known (section 4a)", () => {
  it.each(VENDORS)("%s", (vendor) => {
    const known = KNOWN_GAPS.scopes[vendor];
    const states = /scope|permission/i.test(readme(vendor));
    if (known !== undefined) {
      // A known gap that now passes must be removed from KNOWN_GAPS.
      expect(states, `${vendor} now states its scopes. Remove it from KNOWN_GAPS.scopes.`).toBe(false);
      return;
    }
    expect(states, `${vendor} must state its scopes, or say the vendor has none, in its README.`).toBe(true);
  });
});

describe("connector standard: every connector has a row in the status document", () => {
  const status = readFileSync(join(ROOT, "docs", "CONNECTOR-STATUS.md"), "utf8");
  it.each(VENDORS)("%s", (vendor) => {
    const row = new RegExp(`^\\|\\s*${vendor}\\b`, "im");
    expect(status, `docs/CONNECTOR-STATUS.md needs a row for ${vendor}`).toMatch(row);
  });
});

describe("connector standard: an opt-in live test is wired up (section 5, step 5)", () => {
  const withLive = VENDORS.filter(hasLiveTest);

  it("at least one connector has a live test, so the rule is exercised", () => {
    expect(withLive.length).toBeGreaterThan(0);
  });

  it.each(withLive)("%s", (vendor) => {
    const scripts = packageScripts();
    expect(scripts[`test:live:${vendor}`], `package.json needs a test:live:${vendor} script`).toBeDefined();
    const text = readme(vendor);
    expect(text, `${vendor} README must name ALLOW_LIVE_${vendor.toUpperCase()}`).toContain(`ALLOW_LIVE_${vendor.toUpperCase()}`);
    expect(text, `${vendor} README must name .env.live`).toContain(".env.live");
  });
});

describe("the root README does not keep a second connector status table", () => {
  const readme = readFileSync(join(ROOT, "README.md"), "utf8");

  it("the connector table has no Status column", () => {
    expect(readme, "the root README's connector table must not have a Status column; status is in docs/CONNECTOR-STATUS.md").not.toMatch(/^\|\s*Connector\s*\|[^\n]*\|\s*Status\s*\|/im);
  });

  it("the root README points to the status document", () => {
    expect(readme).toContain("docs/CONNECTOR-STATUS.md");
  });
});
