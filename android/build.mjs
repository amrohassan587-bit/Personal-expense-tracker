#!/usr/bin/env node
/**
 * Builds the Android app (release/ledger-<version>.apk) without Gradle.
 *
 * Flow: vite build → copy dist into APK assets → aapt2 compile/link → javac → d8
 * → zipalign → apksigner. Requires a JDK 17 and the Android SDK build-tools 34
 * (JAVA_HOME / ANDROID_HOME, or ~/tools/jdk-* and ~/android-sdk).
 */
import { execFileSync, spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const android = path.join(root, "android");
const build = path.join(android, "build");
const appDir = path.join(android, "app");
const pkgFile = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));
const versionName = process.env.LEDGER_VERSION || pkgFile.version;
const versionCode = process.env.LEDGER_VERSION_CODE || "4";
const keyPass = process.env.LEDGER_KEY_PASS || "ledger-local";
const keyAlias = process.env.LEDGER_KEY_ALIAS || "ledger";

const findJavaHome = () => {
  if (process.env.JAVA_HOME && existsSync(path.join(process.env.JAVA_HOME, "bin", "javac"))) {
    return process.env.JAVA_HOME;
  }
  const tools = path.join(homedir(), "tools");
  const candidate = existsSync(tools)
    ? readdirSync(tools).find((name) => name.startsWith("jdk-") && existsSync(path.join(tools, name, "bin", "javac")))
    : undefined;
  if (candidate) return path.join(tools, candidate);
  throw new Error("No JDK found. Set JAVA_HOME to a JDK 17 installation.");
};

const findSdk = () => {
  const candidates = [process.env.ANDROID_HOME, path.join(homedir(), "android-sdk")].filter(Boolean);
  const sdk = candidates.find((dir) => existsSync(path.join(dir, "build-tools")));
  if (!sdk) throw new Error("No Android SDK found. Set ANDROID_HOME to an SDK with build-tools installed.");
  return sdk;
};

const latestDir = (parent, predicate = () => true) =>
  readdirSync(parent)
    .filter(predicate)
    .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))[0];

const sdk = findSdk();
const javaHome = findJavaHome();
const buildTools = path.join(sdk, "build-tools", latestDir(path.join(sdk, "build-tools")));
const platform = latestDir(path.join(sdk, "platforms"), (name) => name.startsWith("android-"));
const androidJar = path.join(sdk, "platforms", platform, "android.jar");
const tool = (name) => path.join(buildTools, name);
const env = { ...process.env, JAVA_HOME: javaHome, PATH: `${path.join(javaHome, "bin")}:${process.env.PATH}` };

const run = (command, args, options = {}) => {
  const result = spawnSync(command, args, { stdio: "inherit", env, ...options });
  if (result.status !== 0) {
    throw new Error(`${command} failed with exit code ${result.status}`);
  }
};

const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  });

console.log(`• building the web app for v${versionName}`);
run("npm", ["run", "build"], { cwd: root });

rmSync(build, { recursive: true, force: true });
mkdirSync(build, { recursive: true });

console.log("• packaging assets");
const assets = path.join(build, "assets", "www");
mkdirSync(assets, { recursive: true });
execFileSync("cp", ["-R", `${path.join(root, "dist")}/.`, assets]);

// Launcher icons are generated once for the PWA; reuse them instead of storing copies.
mkdirSync(path.join(appDir, "res", "mipmap-nodpi"), { recursive: true });
mkdirSync(path.join(appDir, "res", "drawable-nodpi"), { recursive: true });
copyFileSync(path.join(root, "public", "icon-512.png"), path.join(appDir, "res", "mipmap-nodpi", "ic_launcher.png"));
copyFileSync(
  path.join(root, "public", "icon-maskable-512.png"),
  path.join(appDir, "res", "drawable-nodpi", "ic_launcher_fg.png"),
);

console.log("• compiling resources");
const resZip = path.join(build, "resources.zip");
run(tool("aapt2"), ["compile", "--dir", path.join(appDir, "res"), "-o", resZip]);

const genDir = path.join(build, "gen");
mkdirSync(genDir, { recursive: true });
const unsigned = path.join(build, "unsigned.apk");
run(tool("aapt2"), [
  "link",
  "-o",
  unsigned,
  "-I",
  androidJar,
  "--manifest",
  path.join(appDir, "AndroidManifest.xml"),
  "--min-sdk-version",
  "29",
  "--target-sdk-version",
  "34",
  "--version-code",
  versionCode,
  "--version-name",
  versionName,
  "--java",
  genDir,
  "-A",
  path.join(build, "assets"),
  resZip,
]);

console.log("• compiling Java");
const classesDir = path.join(build, "classes");
mkdirSync(classesDir, { recursive: true });
const sources = [...walk(path.join(appDir, "java")), ...walk(genDir)].filter((file) => file.endsWith(".java"));
run(path.join(javaHome, "bin", "javac"), [
  "-encoding",
  "UTF-8",
  "--release",
  "17",
  "-classpath",
  androidJar,
  "-d",
  classesDir,
  ...sources,
]);

console.log("• dexing");
const dexDir = path.join(build, "dex");
mkdirSync(dexDir, { recursive: true });
run(tool("d8"), [
  "--release",
  "--min-api",
  "29",
  "--lib",
  androidJar,
  "--output",
  dexDir,
  ...walk(classesDir).filter((file) => file.endsWith(".class")),
]);
run("zip", ["-q", unsigned, "classes.dex"], { cwd: dexDir });

console.log("• aligning and signing");
const aligned = path.join(build, "aligned.apk");
run(tool("zipalign"), ["-f", "-p", "4", unsigned, aligned]);

const signingDir = path.join(android, "signing");
const keystore = process.env.LEDGER_KEYSTORE_PATH
  ? path.resolve(root, process.env.LEDGER_KEYSTORE_PATH)
  : path.join(signingDir, "ledger.jks");

// A keystore restored from CI secrets keeps the same app identity across machines,
// so an update can install over the previous build.
if (!existsSync(keystore)) {
  if (process.env.LEDGER_KEYSTORE_BASE64) {
    mkdirSync(path.dirname(keystore), { recursive: true });
    writeFileSync(keystore, Buffer.from(process.env.LEDGER_KEYSTORE_BASE64, "base64"));
    console.log(`• restored the signing keystore from LEDGER_KEYSTORE_BASE64`);
  }
}

if (!existsSync(keystore)) {
  mkdirSync(signingDir, { recursive: true });
  console.log("• generating a local signing key (android/signing/ledger.jks, not committed)");
  run(path.join(javaHome, "bin", "keytool"), [
    "-genkeypair",
    "-keystore",
    keystore,
    "-alias",
    keyAlias,
    "-keyalg",
    "RSA",
    "-keysize",
    "2048",
    "-validity",
    "10950",
    "-storepass",
    keyPass,
    "-keypass",
    keyPass,
    "-dname",
    "CN=Ledger, OU=Ledger, O=Ledger, C=US",
  ]);
}

const releaseDir = path.join(root, "release");
mkdirSync(releaseDir, { recursive: true });
const apk = path.join(releaseDir, `ledger-${versionName}.apk`);
rmSync(apk, { force: true });
run(tool("apksigner"), [
  "sign",
  "--ks",
  keystore,
  "--ks-key-alias",
  keyAlias,
  "--ks-pass",
  `pass:${keyPass}`,
  "--key-pass",
  `pass:${keyPass}`,
  "--min-sdk-version",
  "29",
  "--v4-signing-enabled",
  "false",
  "--out",
  apk,
  aligned,
]);
run(tool("apksigner"), ["verify", "--min-sdk-version", "29", apk]);

// A stable filename means the README / in-app link always serves the newest build.
const latestApk = path.join(releaseDir, "ledger-latest.apk");
copyFileSync(apk, latestApk);

const size = (statSync(apk).size / (1024 * 1024)).toFixed(2);
console.log(`\n✓ ${path.relative(root, apk)} (${size} MB)`);
console.log(`✓ ${path.relative(root, latestApk)} (latest build link)`);
