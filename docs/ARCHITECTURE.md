# Architecture (one page)

```
Customer browser ─┐
Counter tablet ───┼─> Netlify (Next.js 16 app: pages + /api routes)
Admin back office ┘        │
                           ├─> Sanity (Content Lake)  all business data: orders, products, customers,
                           │                          staff, stock ledger, gift cards, audit log
                           ├─> Stripe                 online payments + Terminal (server-driven) readers
                           ├─> Resend                 order emails (sent from the mail. subdomain)
                           ├─> Bird                   SMS
                           └─> NextAuth               customer + admin sign-in (JWT sessions, 8h admin expiry)
DNS / domain registrar ─> Netlify (site)  and  Google Workspace (staff mail)
```

Where the important things live
- Code: private GitHub repo (`main` deploys to Netlify). Netlify keeps every previous deploy for rollback.
- Data: Sanity only. Nothing is backed up automatically on the Free/Growth plan. See `.github/workflows/sanity-backup.yml`.
- Card data: never stored here. Stripe holds it. We keep PaymentIntent IDs only.
- Counter PINs: stored as hashes on `staffMember` documents. Wrong-PIN lockout state is in `pinThrottle` documents.

Environment variable NAMES (values live in the password manager and Netlify, never in the repo)
`NEXT_PUBLIC_SANITY_PROJECT_ID`, `NEXT_PUBLIC_SANITY_DATASET`, `SANITY_API_WRITE_TOKEN`, `NEXTAUTH_SECRET`,
`STRIPE_SECRET_KEY`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`, `STRIPE_WEBHOOK_SECRET`, `RESEND_API_KEY`, Bird keys,
`STAFF_PIN_SALT`, `MASTER_STAFF_PIN` (optional; master PIN is OFF unless this is set), `ALLOW_STAFF_PURCHASES` (leave unset in production).

Counter fallback: the old register, numbered paper tickets and a cellular hotspot (see `docs/COUNTER-OFFLINE-SOP.md`).
