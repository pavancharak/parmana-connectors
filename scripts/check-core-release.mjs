#!/usr/bin/env node
// Checks that the pinned @parmana/sdk verifies releases that parmana-core signs today.
//
// Usage: node scripts/check-core-release.mjs <fixture-dir>
//
// <fixture-dir> is written by parmana-core's scripts/generate-external-release-fixture.ts:
// release.json, release-large.json, public-key.pem and fixture.json. The script must:
//   1. accept release.json and release-large.json (the second is over 4096 bytes, signed over
//      a commitment);
//   2. refuse release.json once its audience is changed.
// Exit 0 when all hold. Nothing is written.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { verifyParmanaRelease } from "@parmana/sdk";

const dir = process.argv[2];
if (!dir) {
  console.error("usage: check-core-release.mjs <fixture-dir>");
  process.exit(2);
}

const read = (name) => readFileSync(join(dir, name), "utf8");
const fixture = JSON.parse(read("fixture.json"));
const publicKey = read("public-key.pem");
const options = (keyId) => ({
  publicKeys: { [keyId]: publicKey },
  audience: fixture.audience,
  isAlreadyExecuted: () => false,
  now: new Date(fixture.now),
});

// The signer names its key. Read it from the release, so a change of key id is caught here.
const keyIdOf = (body) => body.signature.keyId;

let failures = 0;
function expect(label, result, want) {
  const ok = result.valid === want;
  console.log(`${ok ? "ok  " : "FAIL"} ${label}: valid ${result.valid}`);
  if (!ok) {
    failures += 1;
    console.log(JSON.stringify(result.errors ?? []));
  }
}

for (const name of ["release.json", "release-large.json"]) {
  const body = JSON.parse(read(name));
  expect(
    `${name} verifies with the pinned SDK`,
    await verifyParmanaRelease(body, options(keyIdOf(body))),
    true,
  );
}

const tampered = JSON.parse(read("release.json"));
tampered.release.audience = "https://elsewhere.invalid/parmana/release";
expect(
  "release with a changed audience is refused",
  await verifyParmanaRelease(tampered, options(keyIdOf(tampered))),
  false,
);

if (failures > 0) {
  console.error(`${failures} check(s) failed`);
  process.exit(1);
}
console.log("core release checks passed");
