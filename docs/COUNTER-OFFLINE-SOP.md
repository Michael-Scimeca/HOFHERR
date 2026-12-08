# Hofherr Meat Co. — Counter Offline & Outage Procedure (SOP)

**Applies to:** Northfield Butcher Shop (300 Happ Rd) & The Depot (754 Elm St, Winnetka)
**Keep 1 printed copy laminated behind each counter.**

---

## 1. Wi-Fi / Internet Outage at the Shop
1. **Switch the counter iPad/tablet to cellular hotspot** (store phone or backup LTE hotspot). The `/admin` Pickup & Pay console works over LTE/5G with zero reconfiguration.
2. **If cellular is also unavailable:**
   - Pull the morning's printed/exported pickup sheet (or customer confirmation email on their phone) to verify order number, items, and whether a deposit/hold was already placed.
   - Weigh every item on the Hobart/CAS scale as normal and attach the scale barcode sticker to the kraft wrap.
   - Record on the **Paper Outage Ticket Log** (binder under register):
     - Order # & Customer Name
     - Exact net weight & sticker dollar total per item
     - Payment taken at counter (Cash, Backup Card Terminal, or "Charge Card on File when online")
   - **Never** ask a customer to write down or read out their full credit card number on paper (PCI compliance violation).

## 2. Stripe Online Payment / Card-on-File Outage
1. Check `https://status.stripe.com` on a phone.
2. **If Stripe online capture fails at pickup:**
   - Accept **Cash** or tap/insert on the **backup counter card reader**.
   - Once Stripe is back online, open `/admin` → Pickup & Pay → select the order → click **Paid at Counter** (Cash or Card) so the order closes cleanly and any unused pre-auth hold is voided.
   - **Do NOT** click "Charge Card on File" if the customer already paid cash or on a backup terminal.

## 3. Scale Barcode Scanner / iPad Camera Failure
1. In `/admin` → Pickup & Pay, click **Manual Entry** next to the item.
2. Type the exact net weight from the Hobart/CAS scale display (e.g. `2.45` lb) and enter the required reason: `Scale scanner offline`.
3. Confirm the line total matches the scale sticker before capturing payment.

## 4. Counter Receipt Printer Failure
1. Complete the weigh-in and charge as normal in `/admin`.
2. Hofherr Meat Co. automatically emails a full itemized final receipt (with exact weights, split packages, tax breakdown, and amount charged) to the customer's email on file.
3. If the customer wants a printed copy later, reprint from `/admin` → **Completed** tab → **Print Scale Receipt**.

## 5. Post-Outage Reconciliation (Same Day, Before Close-Out)
1. Reconcile every line on the **Paper Outage Ticket Log** in `/admin` → Pickup & Pay:
   - Enter exact weighed weights and mark each order **Paid at Counter** (or capture card-on-file if customer authorized deferred capture).
2. Open `/admin` → **Close-Out** and verify Cash + Card totals match the drawer and bank batch.
3. Download a daily backup snapshot via `/api/admin/backup` (Admin logged in) and save to the shop's encrypted cloud drive.

## Emergency Contacts
- **Shop Owner / Manager:** Sean Hofherr — (847) 441-6328
- **Stripe Support:** https://support.stripe.com
- **Sanity Status:** https://status.sanity.io
- **Netlify Status:** https://www.netlifystatus.com

