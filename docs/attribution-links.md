# Campaign links & attribution

How every link that leaves this site — in a reel, on a QR code, in the newsletter,
on the Google Business Profile — gets tagged so we can tell what produced orders.

## Why it exists

GA4 is installed, but until now nothing told it which visits turned into sales.
Views and follower counts are not an argument; "the Depot reel produced 23 orders
worth $740" is. Three pieces make that sentence possible:

1. **Tagged links** (this document) — every link says where it came from.
2. **First-touch capture** (`src/lib/attribution.ts`) — the campaign is stored in a
   30-day cookie on arrival, so it survives someone leaving and coming back direct.
3. **A purchase event** (`src/lib/analytics.ts`, fired on `/order/success`) — GA4
   gets the order total with the first-touch campaign attached.

## The convention

```
https://hofherrmeatco.com/<path>?store=<store>&utm_source=<source>&utm_medium=<medium>&utm_campaign=<campaign>&utm_content=<content>
```

| Param | Values | Notes |
|---|---|---|
| `store` | `butcher`, `depot` | Also pre-selects the shop in the order flow. Set it whenever the clip is about one location. |
| `utm_source` | `instagram`, `facebook`, `tiktok`, `youtube`, `google`, `newsletter`, `qr` | The platform. `qr` only when the scan is off something physical (a counter card, a window decal). |
| `utm_medium` | `reel`, `story`, `post`, `short`, `bio`, `gbp`, `email`, `print` | The format, not the platform. |
| `utm_campaign` | `italian_beef_2026`, `holiday_roasts_2026` | The push, not the asset. Keep it stable across platforms so one campaign totals up. |
| `utm_content` | `sean_northfield`, `sean_depot_blue`, `depot_qr_card` | The specific cut of the asset. This is what distinguishes the blue Depot version from the Northfield one. |

Rules:

- **Lowercase with underscores, always.** GA4 treats `Instagram` and `instagram` as
  two different sources and will split the report.
- **Campaign is the push; content is the asset.** Getting these backwards is the
  usual mistake and it makes the report useless.
- **Never tag an internal link.** A tagged link from one page of this site to
  another restarts the session in GA4 and destroys the original attribution.
- **One link per asset.** If two clips share a link you cannot tell them apart.

## The Italian beef clips

Current links for the clips in production. Swap the host for
`https://meat-hofherr.netlify.app` while the site is still on the pitch deploy.

| Asset | Link |
|---|---|
| Northfield — Instagram reel | `/online-orders?store=butcher&utm_source=instagram&utm_medium=reel&utm_campaign=italian_beef_2026&utm_content=sean_northfield` |
| Depot (blue) — Instagram reel | `/online-orders?store=depot&utm_source=instagram&utm_medium=reel&utm_campaign=italian_beef_2026&utm_content=sean_depot_blue` |
| Northfield — TikTok | `/online-orders?store=butcher&utm_source=tiktok&utm_medium=short&utm_campaign=italian_beef_2026&utm_content=sean_northfield` |
| Depot (blue) — TikTok | `/online-orders?store=depot&utm_source=tiktok&utm_medium=short&utm_campaign=italian_beef_2026&utm_content=sean_depot_blue` |
| Northfield — Facebook | `/online-orders?store=butcher&utm_source=facebook&utm_medium=reel&utm_campaign=italian_beef_2026&utm_content=sean_northfield` |
| Depot (blue) — Facebook | `/online-orders?store=depot&utm_source=facebook&utm_medium=reel&utm_campaign=italian_beef_2026&utm_content=sean_depot_blue` |
| YouTube Shorts — Northfield | `/online-orders?store=butcher&utm_source=youtube&utm_medium=short&utm_campaign=italian_beef_2026&utm_content=sean_northfield` |
| YouTube Shorts — Depot | `/online-orders?store=depot&utm_source=youtube&utm_medium=short&utm_campaign=italian_beef_2026&utm_content=sean_depot_blue` |
| Instagram link in bio | `/online-orders?utm_source=instagram&utm_medium=bio&utm_campaign=evergreen&utm_content=link_in_bio` |

### QR codes

The QR code at the end of a clip should encode the **same link as that clip's
caption**, not a generic one — otherwise a scan and a tap look identical in the
report. For a physical card or window decal, use `utm_source=qr` with
`utm_medium=print` and a `utm_content` naming the placement.

## Reading the report

In GA4, Reports → Acquisition → Traffic acquisition, then switch the dimension to
**Session campaign** and add **Session manual ad content** as a secondary
dimension. Key events / revenue columns show what each asset produced.

For the monthly retainer conversation, the number that matters is revenue by
`utm_content` — per asset, not per platform. That is the line that says which
clips are worth making more of.

## On the order record

The first touch is also stamped onto the order itself, so attribution does not
live only in GA4:

- `src/app/api/checkout/route.ts` reads the cookie from the request's `Cookie`
  header — not from the request body, so a tampered payload cannot claim credit
  for a campaign — and writes `order.attribution` for pay-at-pickup orders.
- For card orders the webhook has no cookies, so the same values ride through
  Stripe session metadata as `attr_*` keys and are rebuilt in
  `src/lib/fulfillStripeOrder.ts`.
- The admin dashboard shows a **Came from** line on each order card, and the
  field is visible on the order document in Sanity Studio.

Walk-in counter sales have no web session, so they carry no attribution. Neither
does anyone who arrived through an untagged link — which is the point of tagging
every link that leaves the site.

## Not done yet

- No Meta pixel is installed, so paid social would not be measurable yet.
- Nothing aggregates attribution across orders in the dashboard; it is per-order
  today. Revenue by campaign still comes from GA4.
