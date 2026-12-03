#!/usr/bin/env node
/**
 * Writes dist/version.json after a build. The app fetches it (when online) to
 * tell users whether a newer web build or APK exists.
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));
const dist = path.join(root, "dist");
if (!existsSync(dist)) {
  console.error("dist/ is missing — run the build first.");
  process.exit(1);
}

const info = {
  version: pkg.version,
  apk: "release/ledger-latest.apk",
  releasedAt: new Date().toISOString(),
};

writeFileSync(path.join(dist, "version.json"), `${JSON.stringify(info, null, 2)}\n`);
console.log(`✓ dist/version.json (v${pkg.version})`);
