import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pkgPath = join(root, "package.json");
const confPath = join(root, "src-tauri", "tauri.conf.json");
const cargoPath = join(root, "src-tauri", "Cargo.toml");

const version = JSON.parse(readFileSync(pkgPath, "utf8")).version;
if (typeof version !== "string" || !/^\d+\.\d+\.\d+/.test(version)) {
  console.error(`sync-version: invalid package.json version: ${version}`);
  process.exit(1);
}

const conf = JSON.parse(readFileSync(confPath, "utf8"));
conf.version = version;
writeFileSync(confPath, `${JSON.stringify(conf, null, 2)}\n`);

const cargo = readFileSync(cargoPath, "utf8");
const pkgIdx = cargo.indexOf("[package]");
if (pkgIdx < 0) {
  console.error("sync-version: [package] not found in Cargo.toml");
  process.exit(1);
}
const before = cargo.slice(0, pkgIdx);
const after = cargo.slice(pkgIdx);
if (!/^version\s*=\s*"[^"]*"/m.test(after)) {
  console.error("sync-version: could not find version in [package] of Cargo.toml");
  process.exit(1);
}
const next = before + after.replace(/^version\s*=\s*"[^"]*"/m, `version = "${version}"`);
writeFileSync(cargoPath, next);

console.log(`sync-version: ${version}`);
