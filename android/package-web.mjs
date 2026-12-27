// Publish the Android export alongside the PWA. Neither the APK nor the
// browser service worker should cache a second copy of this archive.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { relative, join } from "node:path";
import { zipSync } from "fflate";

const { version } = JSON.parse(readFileSync("package.json", "utf8"));
const { versionCode, advertisedVersionCode, minVersionCode } = JSON.parse(readFileSync("android/release.json", "utf8"));
const deployment = process.env.NEXT_PUBLIC_CONVEX_URL;
if (!deployment || ![minVersionCode, advertisedVersionCode, versionCode].every(Number.isInteger) ||
    minVersionCode < 1 || advertisedVersionCode < minVersionCode || advertisedVersionCode > versionCode) {
  throw Error("Invalid Android release settings");
}

const entries = {};
for (const file of readdirSync("out", { recursive: true, withFileTypes: true })) {
  if (!file.isFile()) continue;
  const name = relative("out", join(file.parentPath, file.name));
  if (name.startsWith("android-web/") || /^(sw[.-]|workbox-|background-sync-|fallback-)/.test(name)) continue;
  entries[name] = readFileSync("out/" + name);
}
if (!entries["add.html"]?.includes("spendly:sms") || !entries["login.html"]) {
  throw Error("Expected an Android static export");
}
const archive = zipSync(entries, { level: 6 });
const sha256 = createHash("sha256").update(archive).digest("hex");
mkdirSync("public/android-web", { recursive: true });
writeFileSync(`public/android-web/${sha256}.zip`, archive);
// Older clients offer a GitHub download whenever the manifest advertises a newer APK.
writeFileSync("public/android-web/release.json",
  JSON.stringify({ version, versionCode: advertisedVersionCode, minVersionCode, deployment, sha256 }));
