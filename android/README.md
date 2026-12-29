# Spendly for Android

Spendly opens at `/add` with the same Convex deployment and storage origin as the original Android build. It always has an offline copy in the APK.

## Publishing updates

- **Web changes** — bump the package version and deploy with `npm run build`. The command first exports the Android client, then builds the browser PWA with `/android-web/release.json` and the matching SHA-256-named ZIP in public assets. The browser service worker excludes both. Keep `NEXT_PUBLIC_CONVEX_URL` exported in the build environment.
- **Android changes** — increment `versionCode` in `android/release.json` for native builds, including reader, permission and launcher changes. Keep `minVersionCode` at the oldest compatible bridge. Leave `advertisedVersionCode` unchanged for privately installed builds so older clients can receive compatible web updates without a download prompt.
- **Public APK releases** — build with the same signing key and attach the APK to the latest [GitHub release](https://github.com/amiirbazzii/Expense-Tracker---Warp/releases/latest) before raising `advertisedVersionCode` to that APK's version code. Raise `minVersionCode` only if the new web client requires new native functionality. The dialog opens the release in the browser. Installation requires user confirmation. An APK built with a different key cannot update the installation in place.
- **Rollout** — Android checks on launch and on foreground returns at least 15 minutes apart. Compatible web updates activate automatically on the next fresh Activity, leaving open forms intact. An incompatible release keeps the previous client running and offers the Android update. If a web rollback is needed, publish the corrected assets with a higher package version.

The production HTTPS Worker is trusted to publish web code with access to the same scoped message port as the bundled client. Protect deployment access accordingly. The digest checks the download against that origin’s manifest. The host rejects redirects and a mismatched Convex deployment. It stages one bounded archive in private storage and serves each WebView entirely from one local version. A failed download leaves the previous version usable. The APK remains the fallback if the saved archive is corrupt.

After deployment, check the release manifest, verify the ZIP digest and try a cold start offline. Exercise Android Back on a review sheet, between tabs and at the first screen. Confirm both system bars match the header in Light, Dark and System modes.

## Build and test

Use JDK 21, Android SDK platform 37, build tools 36.0.0 and a configured `ANDROID_HOME`. Set `NEXT_PUBLIC_CONVEX_URL` to the deployment used by your Spendly account. From the repository root, run

```sh
npm ci
npm run build:android
(cd android && ./gradlew testDebugUnitTest)
npm test -- --runInBand tests/bank-expenses.test.tsx tests/bank-alerts.test.tsx
```

The test APK is `android/app/build/outputs/apk/debug/app-debug.apk`. Gradle can use cached dependencies with `cd android && ./gradlew --offline testDebugUnitTest assembleDebug` after `npm run build:android-web`. Keep the same signing key when updating an existing installation.

## Verify on a device

Use an isolated test account and synthetic messages for write tests.

1. Set the currency to IRR (toman) and name cards using the Persian or English bank name. Add the last four digits to distinguish multiple cards.
2. In **Settings → Bank messages**, turn **Suggestions** on. A native explanation precedes the Android permission dialog. Return here to manage access, retry a failed scan or turn suggestions off. Visiting Settings checks permission status without reading messages.
3. Check the newest-first rail on both tabs. Open a suggestion to review the amount, card, receipt date and title or source. Fill in any missing fields. Choose a category and optionally add **For** on expenses or notes on income. **Last used** offers the categories from the most recent matching saved title or source in local history. Tap to apply them. Refunds prefill an editable **Refund** category.
4. Close the sheet and reopen it. Closing leaves the suggestion pending. **Dismiss without saving** hides that message. **Dismiss all** asks for confirmation and hides the current tab’s pending messages, including those beyond the visible limit. It preserves new arrivals and the other tab. The entire rail disappears when the tab has no pending suggestions. It returns on the next scan with new matching messages.
5. Review a **Possible transfer** from either tab. Confirming queues a single transfer, using the debit time for both sides, and hides both suggestions. Use **Review as expense** or **Review as income** to handle a false match individually. Reopen the app to check that saved and dismissed suggestions stay hidden.

## Transaction alerts

Android build 14 adds **Settings → Bank messages → Transaction alerts**. Turn on **Suggestions** first, then opt in to alerts and allow Android’s requested permissions. This switch is hidden on older APKs. The web update alone cannot add an Android SMS receiver. If alerts are blocked, use **Allow access in Android settings** to check permissions and the **Bank transactions** channel.

A new, recognized bank SMS can trigger a private notification for an expense, income, refund or possible transfer. Tapping the notification opens the same review sheet inside Spendly over the current screen. The user can edit the fields and save, dismiss the suggestion, or go back to leave it pending. The alert itself never changes a balance. Existing messages do not trigger a batch of notifications on opt-in. New alerts stop when the user signs out, changes accounts, or turns off alerts or suggestions.

From Android build 16, the private notification shows the amount in toman, the recognized bank and the last four card digits when present in the receipt. For example, a purchase of 1,250,000 rials on a Blu card ending in 0123 appears as **125,000 T · Blu • 0123**. Account numbers, balances, names and SMS text stay out of the notification. When Android hides sensitive content, the public version only says a transaction is ready for review. Lock screen visibility depends on the phone's notification settings.

For a delivery test, use an Android emulator with an isolated account. Send a synthetic bank SMS to the emulator while Spendly is in the background. Check the amount, bank and optional card suffix against the receipt. Enable sensitive content redaction and verify the public version hides all three on the lock screen. Tap the alert, check the prefilled sheet and press Back. Repeat with the app process stopped normally and with two different messages. Saving or dismissing an item from Add should also remove its alert. Test a one-time code, a repeated receipt and a blocked channel separately. None should produce an extra alert.

The receiver checks the new delivery against the local inbox. If Android delays or blocks the broadcast, or the SMS app has not stored an exact match after short retries, the normal suggestions scan can still pick up the receipt later. Notifications expire after one day. Spendly keeps local IDs and random single-use tap tokens for deduplication, pruning expired entries on the next notification and clearing them when alerts are turned off.

## Recognition and limits

The Android reader checks the last 30 days on opening either tab or returning to the foreground. Each tab shows up to 150 pending suggestions at a time. The time is the SMS receipt time. Bank recognition uses sender and header patterns, which can miss new formats or misclassify messages. Never use a suggestion as proof of a payment.

The primary test fixtures cover Sepah, Resalat, Mellat, Melli, Pasargad, Tobank, Wepod, Blu and HiBank. The full list is in `BankDirectory.java`. A separate Persian bank heading, explicit currency and balance allow an unrecognized institution to appear as **Other bank** without a preselected card.

A single positive transaction amount and an identifiable direction are required. Balance-only messages, contradictory directions and ambiguous amounts are skipped. The reader recognizes abbreviated senders such as `B.Pasargad` and signed statements with an account, amount, date, time and balance on one or several lines. Sepah, Resalat and Pasargad default to rials in compact statements without a unit. For other recognized banks, **Check currency** flags an assumed rial amount converted to toman. An explicit unit always takes precedence. For other account currencies the user enters a converted amount manually.

Transfer suggestions require IRR, explicit units or a confirmed bank default, one debit and one credit within five minutes, and a unique match in both directions. Ordinary transfers require equal amounts and two distinct matched active cards.

Across two distinct known banks, one POL label can match a plain statement if the amounts are equal or the difference matches 0.02% of the credit rounded to the nearest rial. When both messages specify POL, the difference can be up to the larger of 20,000 rials and 0.02% of the credit, still capped at 1%. These are matching heuristics. The fee shown is always the actual difference between the two amounts. The user must confirm two distinct cards. **Record transfer and fee** uses the credited amount as principal and records the difference under **Bank fees** on the sending card. To reject a match, review either message individually.

For a POL message without a unique match, **Review as transfer** lets the user provide the other card and amount, or explicitly choose **No fee**. Confirming clears only the reviewed suggestion. If the other bank's message arrives later, dismiss it to avoid recording the transfer twice.

From Android build 6, a single queued transfer syncs the debit, credit and any confirmed fee in one Convex transaction. The tracked balance may go negative when Spendly has incomplete history. Deploy the fee-aware `transferFunds` mutation before installing this build. Tap a red sync dot to review errors in **Settings → Needs attention**. Retrying an older transfer sends only its original payload, leaving any separately saved fee alone.

Blu round-up messages can contain two amounts. When a completed debit is followed by an explicit round-up in the same currency, the reader adds both amounts before converting to toman. The suggestion shows the total debit and the review shows the purchase and savings separately. A deposit into Roundbox within that message creates no additional income. A bill description such as `قبض برق` can supply the title.

Completed installments, including receipts under Pasargad’s digital banking heading, need a payment confirmation in the message. Blu can also report a partial loan debit even when the full installment failed. Only a confirmed debit followed by the incomplete installment clause qualifies for that exception. Both kinds of payment require review and leave the loan schedule untouched. Installments and round-ups are excluded from transfer matching.

## Local recognition and refunds

The reader rebuilds its bank mappings from the current 30-day window. A numeric sender and the full account identifier must both match the same bank through independently recognized messages. Saved or dismissed messages can provide evidence while they remain in the inbox. Conflicting mappings are ignored. Inferred messages never teach the reader another association.

The Expense tab includes completed card or account refunds. Recognized formats include Digikala confirmations, other order refunds with a repayment tracking label, and explicit bank refund credits. A promised future payment is insufficient. For a store receipt, verify the credit and select its destination card. Confirming a refund credits the destination card on the refund date. A linked refund reduces net spending for the original purchase date, card, categories and people. An unlinked refund reduces spending on the refund date. Income and the original purchase stay unchanged. Changing the category keeps the refund's accounting treatment.

Version 1.4.7 adds an optional purchase link. Deploy the Convex expense mutations, schema and purchase index before installing. The editor searches saved purchases on this device. A unique order or tracking match, or one recent exact merchant and amount match with a compatible card, may be preselected. Review it before saving. Use **Search other expenses** or **Continue without linking** to change the choice. Existing refunds can be linked in Edit. A purchase can have multiple partial refunds up to its original amount. Unlink or delete them before deleting the purchase.

Only one-way fingerprints of order and tracking numbers are used to match newly confirmed receipts on this installation. The sync queue excludes them. Old purchases without fingerprints still support manual linking and title, amount, date and card matching.

The app supports offline confirmation. The form and sync queue use a positive amount with `refund: true`. Local and server expense records store the signed amount. No additional income entry is needed.

Repeated receipts can be grouped by reference, or by an identical timestamped message containing a balance within five minutes. The reader pairs a store receipt with a unique bank credit for the same amount within 24 hours when their references agree. Without a shared reference, matching requires an unambiguous refund credit or matching card suffixes within five minutes. Conflicting suffixes or references block pairing. The bank receipt supplies the date and card. Saving or dismissing the group handles every linked message on the device.

## Data handling

The bridge passes a local message identifier, bank key, timestamp, direction, optional card suffix, short title or source, total amount, optional round-up portion, currency assumption flag, receipt count and an optional POL, installment, refund or partial repayment marker. Only identifiers are passed for overflow rows. SMS bodies and balances stay outside the web client. Only confirmed transactions sync. Category suggestions use local saved history. Dismissal identifiers are specific to the account and installation and expire after the review window. Disabling bank messages stops scans. Revoke SMS access in Android settings to remove access.

Scans use one background query and reuse up to 1,024 unchanged message results in memory per active account. Local fingerprints for matching senders, accounts, references and unchanged messages stay inside the Android reader. A new scan removes deleted or expired messages from the cache. Disabling suggestions or switching accounts discards the cache.

To add a bank, update `BankDirectory.java` and the aliases in `src/components/add/bankInbox.ts`. Add synthetic debit, credit, OTP and malformed-message tests. Keep real messages and personal financial details out of fixtures and logs.
