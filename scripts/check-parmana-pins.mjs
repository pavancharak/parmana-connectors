#!/usr/bin/env node
// Fails when this repository's @parmana/* pins differ from the versions parmana-core ships.
//
// Usage: node scripts/check-parmana-pins.mjs <path-to-parmana-core-checkout>
//
// Compares package.json's @parmana/sdk and @parmana/crypto against the
// version in core's typescript/package.json (the SDK) and packages/crypto/package.json.
// A connector built on an older SDK than core ships is how a release format change
// goes unnoticed, so the pins must match exactly.

import { readFileSync } from "node:fs";
import { join } from "node:path";

const coreDir = process.argv[2];
if (!coreDir) {
  console.error("usage: check-parmana-pins.mjs <parmana-core checkout>");
  process.exit(2);
}

const readJson = (path) => {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    console.error(
      `cannot read ${path}: ${error.code ?? error.message}. Is <path-to-parmana-core-checkout> the core repository?`,
    );
    process.exit(2);
  }
};
const pins = readJson("package.json").dependencies ?? {};
const shipped = {
  "@parmana/sdk": readJson(join(coreDir, "typescript", "package.json")).version,
  "@parmana/crypto": readJson(
    join(coreDir, "packages", "crypto", "package.json"),
  ).version,
};

let failures = 0;
for (const [name, version] of Object.entries(shipped)) {
  const pinned = pins[name];
  if (pinned !== version) {
    failures += 1;
    console.error(
      `FAIL ${name}: pinned ${pinned ?? "(missing)"}, parmana-core ships ${version}`,
    );
  } else {
    console.log(`ok   ${name} ${version}`);
  }
}

if (failures > 0) {
  console.error(
    "Update package.json to the versions parmana-core ships, then npm install.",
  );
  process.exit(1);
}
