# Runbook: when something breaks

Who to call first is on the contact sheet on `/checkout-details#recovery`. Keep selling first, fix second.

## 1. Bad deploy / site broken
1. Netlify > Deploys > pick the last good deploy > **Publish deploy**. Then **Lock to stop auto publishing**.
2. Fix the bug on a branch (Deploy Preview), merge, unlock auto publishing.
Rollback restores CODE only. It does not undo data written to Sanity.

## 2. Counter cannot sell by card
- Reader offline: restart it, check Wi-Fi, switch the modem to the labelled hotspot.
- Site down but internet up (S700/S710 only): use the reader's standalone mode, write the last 4 digits and time on the paper ticket.
- Otherwise: cash only or the old register terminal. Never write down card numbers.
- Paper tickets are entered later (Walk-In tab). Details: `docs/COUNTER-OFFLINE-SOP.md`.

## 3. Restore Sanity data
Never restore straight over production.
1. If something is deleting data, revoke the token or user at sanity.io/manage > API > Tokens first.
2. Download the newest good `backup-*.tar.gz` (and its manifest) from the B2 bucket. Check the document counts.
3. Import into a scratch dataset: `npx sanity dataset import backup.tar.gz staging --replace`
   (import only adds/replaces documents; it does not remove extras, so use a fresh dataset for an exact copy).
4. Verify: today's orders, gift-card balances, stock ledger; re-run yesterday's close-out and compare with the emailed copy.
5. Fill the gap since the backup: card orders from Stripe (payments + metadata), cash from paper tickets.
6. Cut over: point `NEXT_PUBLIC_SANITY_DATASET` at the restored dataset and redeploy, or import the verified file into production with `--replace`.
7. Write down what happened, how long it took and what was lost.
One document only: pull its JSON out of `data.ndjson` in the last backup and `createOrReplace` it.

## 4. A key or token leaked (pasted in chat, committed, logged)
1. Create the new key first (Sanity token, Stripe restricted key, NEXTAUTH_SECRET, Resend, Bird).
2. Update it in Netlify (mark it secret) and in the password manager, redeploy.
3. Delete the old key. Rotating `NEXTAUTH_SECRET` signs everyone out.
4. Check Stripe and Sanity activity for anything odd. If customer data could be involved, follow section 6 of `/checkout-details#recovery`.

## 5. Locked out of an account
Use the break-glass recovery codes in the sealed envelope. The second owner (Sean / Mikey) signs in and restores access.

## 6. Counter locked after wrong PINs
8 wrong PINs from one network address locks that counter for 5 minutes (then 15, then 60). Wait, or clock in with a manager on another network. Failures are logged.

## 7. Health and monitoring
`GET /api/health` returns 200 when Sanity and Stripe answer and 503 otherwise. Point UptimeRobot / Better Stack at it.
