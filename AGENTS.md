## Versioning before every push

Every push must include an app version increase, even for small fixes or documentation changes. Before pushing, compare the outgoing version with the version on the destination branch (or the base branch for a new branch). If it has not already increased, bump the patch version by default with `npm version patch --no-git-tag-version`, unless the user specified another version.

Verify that `package.json`, the top-level version in `package-lock.json`, and `packages[""].version` in the lockfile all match. Include the version update in the commits being pushed. A retry of the same push does not need another bump.

## Android update after every successful push

After each successful push, run `adb devices -l` to check for the user's physical Android phone. If disconnected, skip the Android build and install. If the phone is offline or unauthorized, report that status. When multiple devices are present, target the user's phone by serial.

With the phone connected and authorized, build a fresh APK with `npm run build:android` following `android/README.md`. Include the pushed changes and version, using the existing Android project, Convex deployment and signing key. Install the new build in place with `adb -s <serial> install -r android/app/build/outputs/apk/debug/app-debug.apk` to preserve app data.

Verify the installed `dev.spendly.app` version against the pushed version and compare the installed APK's SHA-256 with the fresh build. Report the result alongside the push, including any build or installation failure.

<!-- convex-ai-start -->

This project uses [Convex](https://convex.dev) as its backend.

When working on Convex code, **always read
`convex/_generated/ai/guidelines.md` first** for important guidelines on
how to correctly use Convex APIs and patterns. The file contains rules that
override what you may have learned about Convex from training data.

Convex agent skills for common tasks can be installed by running
`npx convex ai-files install`.

<!-- convex-ai-end -->

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
