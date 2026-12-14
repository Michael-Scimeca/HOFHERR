export type Field =
    | { id: string; label: string; kind: 'text' | 'long'; hint?: string; placeholder?: string }
    | { id: string; label: string; kind: 'choice'; options: string[]; hint?: string };

export interface SectionDef {
    id: string;
    short: string;
    icon: string;
    title: string;
    note?: string;
    fields: Field[];
}

export const SECTIONS: SectionDef[] = [
    {
        id: 'basics',
        short: 'Basics',
        icon: '🏢',
        title: '1. Business basics',
        note: 'Employees will sign up directly on the site (/admin/signup) with their own @username and 4-digit counter PIN — only owner/account notices need an email here.',
        fields: [
            { id: 'legalName', label: 'Legal business name (as on the tax paperwork)', kind: 'text', placeholder: 'e.g. Hofherr Meat Co., LLC' },
            { id: 'webAddress', label: 'Web address the shops will use', kind: 'text', hint: 'For example hofherrmeatco.com', placeholder: 'hofherrmeatco.com' },
            { id: 'registrar', label: 'Where the domain is registered, and whose account it is under', kind: 'text', placeholder: 'e.g. GoDaddy — Sean’s account' },
            { id: 'ownerEmail', label: 'Best email for account owner notices', kind: 'text', placeholder: 'sean@hofherrmeatco.com' },
            { id: 'ownerPhone', label: 'Best cell number for alerts', kind: 'text', placeholder: '(847) 555-0199' },
            { id: 'googleWorkspace', label: 'Do you already have Google Workspace for @hofherrmeatco.com email?', kind: 'choice', options: ['Yes, already set up', 'No, need to set up', 'Not sure'] },
            { id: 'storeAddresses', label: 'Street address and public phone number for each store', kind: 'long', hint: 'Stripe, Google and the order emails all use these.', placeholder: 'Northfield: 300 Happ Rd · (847) … / Depot: 754 Elm St, Winnetka · (847) …' },
            { id: 'currentSystem', label: 'What register / ordering system do you use now, and does it need to stay in sync with the site?', kind: 'text', placeholder: 'e.g. Square at both stores, keep it for walk-ins' },
            { id: 'customerList', label: 'Do you have a customer or email list we can bring over?', kind: 'choice', options: ['Yes, can export it', 'Yes, but not sure how to export', 'No list', 'Not sure'], hint: 'Only customers who agreed to hear from you get marketing emails.' },
            { id: 'brandAssets', label: 'Where are the logo files and any brand fonts/colors kept?', kind: 'text', placeholder: 'e.g. designer has them, Google Drive folder…' },
        ],
    },
    {
        id: 'legal',
        short: 'Legal',
        icon: '📜',
        title: '2. Legal and accounts',
        note: 'Quick yes/no answers are fine. These are the licenses and accounts that have to be in order before real orders and cards go live.',
        fields: [
            { id: 'entityType', label: 'What type of business is it?', kind: 'choice', options: ['LLC', 'Corporation', 'Sole proprietor', 'Not sure'] },
            { id: 'ilRetailer', label: 'Is each store registered with the Illinois Department of Revenue to collect sales tax?', kind: 'choice', options: ['Yes, both stores', 'Only one', 'Not sure'] },
            { id: 'meatLicense', label: 'Meat licensing / inspection status for each shop (state or federal), and where the certificates are kept', kind: 'long', placeholder: 'Northfield: … / Depot: …' },
            { id: 'insurance', label: 'Business insurance carrier, and does it cover online sales and pickup?', kind: 'text', placeholder: 'Carrier name, or “ask the agent”' },
            { id: 'backupOwner', label: 'Who should be the account owners? (Sean as owner; Mikey stays an admin/developer) Anyone else who needs owner access?', kind: 'text', hint: 'The business owns every account (domain, Stripe, Google, hosting). Mikey only needs admin access to maintain the site.', placeholder: 'e.g. Sean, plus a manager as backup' },
        ],
    },
    {
        id: 'hours',
        short: 'Hours',
        icon: '🕒',
        title: '3. Hours and pickup',
        fields: [
            { id: 'butcherHours', label: 'Butcher Shop (Northfield) pickup hours', kind: 'text', placeholder: 'e.g. Tue–Sat 10:00 AM–6:00 PM' },
            { id: 'depotHours', label: 'The Depot (Winnetka) pickup hours', kind: 'text', hint: 'Now shown as Mon–Fri 10:30 AM–6:00 PM', placeholder: 'Mon–Fri 10:30 AM–6:00 PM' },
            { id: 'cutoff', label: 'Same-day order cutoff time at each store', kind: 'text', hint: 'Now 1:30 PM at the Depot', placeholder: 'e.g. 1:30 PM Depot / 2:00 PM Butcher' },
            { id: 'monday', label: 'This week’s Monday special: name and price', kind: 'text', placeholder: 'e.g. Italian Beef Kit — $28' },
        ],
    },
    {
        id: 'policies',
        short: 'Policies',
        icon: '⚖️',
        title: '4. Policies',
        fields: [
            { id: 'cancelPolicy', label: 'How late can a customer cancel an order?', kind: 'text', placeholder: 'e.g. Up to 2 hours before pickup' },
            { id: 'noShow', label: 'If a customer never picks up, what happens to the card hold or deposit?', kind: 'choice', options: ['Charge the held amount', 'Charge a small fee only', 'Release it, no charge', 'Not sure yet'], hint: 'Online holds last up to 7 days (2 days at a counter reader). Whatever you pick has to be shown plainly at checkout.' },
            { id: 'priceChange', label: 'Is the final price allowed to differ from the estimate after weighing?', kind: 'choice', options: ['Yes, within the stated limit', 'No, charge the estimate', 'Not sure yet'] },
            { id: 'priceBuffer', label: 'How much extra do you want held above the estimate to cover weight differences?', kind: 'text', hint: 'The customer is only ever charged the real weighed price, never more than what was held.', placeholder: 'e.g. 10%' },
            { id: 'refundMethod', label: 'When you refund, how does the money go back?', kind: 'choice', options: ['Back to the card', 'Store credit', 'Customer chooses', 'Case by case'] },
            { id: 'disputes', label: 'Who handles card disputes (chargebacks) when a customer contacts their bank?', kind: 'text', hint: 'Stripe sends a notice with a deadline to respond, usually 1–3 weeks.', placeholder: 'e.g. Sean, with Mikey pulling the order records' },
            { id: 'policyOk', label: 'Have you read and approved the Terms and Privacy wording? (an Illinois attorney should also review it)', kind: 'choice', options: ['Yes', 'Changes needed', 'Not read yet'] },
            { id: 'policyChanges', label: 'Changes you want to the wording', kind: 'long', placeholder: 'Leave blank if the current wording looks good…' },
        ],
    },
    {
        id: 'orders',
        short: 'Orders',
        icon: '📦',
        title: '5. Orders and texts',
        fields: [
            { id: 'slotLimit', label: 'Most orders each store can fill in an hour', kind: 'text', placeholder: 'e.g. 10 per hour' },
            { id: 'outOfStock', label: 'If an item turns out to be out of stock, what should happen?', kind: 'choice', options: ['Text the customer first', 'Swap in a similar item', 'Remove it and refund'] },
            { id: 'weightRange', label: 'How far off the estimated weight is OK before you call the customer?', kind: 'text', placeholder: 'e.g. more than 15%' },
            { id: 'refunds', label: 'What do you do when a customer says an item was wrong or bad?', kind: 'long', placeholder: 'Replace, refund, store credit, photo needed…' },
            { id: 'pickupId', label: 'Who is allowed to pick up an order, and do you check ID?', kind: 'text', placeholder: 'e.g. name on the order, ID for big orders' },
            { id: 'smsOk', label: 'OK to text customers order updates? (Customers opt in at checkout and can reply STOP.)', kind: 'choice', options: ['Yes', 'Email only', 'Not sure'] },
            { id: 'smsSender', label: 'Which number should the texts come from?', kind: 'choice', options: ['New text-only number', 'Existing store line', 'Not sure'], hint: 'Texting from a business number needs a registration that can take a couple of weeks.' },
            { id: 'emailFrom', label: 'Which email address should order emails come from?', kind: 'text', placeholder: 'orders@hofherrmeatco.com' },
        ],
    },
    {
        id: 'tax',
        short: 'Tax & Money',
        icon: '💳',
        title: '6. Tax and money',
        note: 'Store tax rates, deposit/no-show reporting, and policy/card-on-file wording will need to be reviewed by your accountant and an Illinois attorney before real cards go live (no need to share their contact info here).',
        fields: [
            { id: 'cardStatementName', label: 'Name that should show on customers’ credit card statements', kind: 'text', hint: '5 to 22 characters. Customers who don’t recognize it call their bank, so keep it close to the store name. One name per store is optional.', placeholder: 'HOFHERR MEAT CO' },
            { id: 'depotPrepared', label: 'Illinois changed its food tax rules in 2026. Does the Depot offer seating (tables, stools, benches), and has your accountant said which items are taxed as prepared food?', kind: 'choice', options: ['Seating, accountant confirmed', 'Seating, not confirmed yet', 'No seating', 'Ask the accountant'], hint: 'Seating can make everything sold there taxed as prepared food, so this needs an accountant answer before launch.' },
            { id: 'butcherTax', label: 'Which Butcher Shop items are taxed and which are not (raw meat vs. cooked, hot or prepared items)?', kind: 'long', placeholder: 'Or “accountant will send the list”…' },
            { id: 'stripeStatus', label: 'Does the business already have a Stripe account, and is it in the business’s legal name (not a personal one)?', kind: 'choice', options: ['Yes, in the business name', 'Yes, but personal', 'No, will open one', 'Not sure'] },
            { id: 'bankAccount', label: 'Is there a business bank account ready for Stripe payouts?', kind: 'choice', options: ['Yes', 'Need to open one', 'Not sure'], hint: 'Don’t write account numbers here.' },
            { id: 'accounting', label: 'Which bookkeeping software does your accountant use?', kind: 'choice', options: ['QuickBooks', 'Xero', 'Spreadsheet / paper', 'Not sure'] },
            { id: 'payouts', label: 'How often do you want card sales paid out to the bank?', kind: 'choice', options: ['Daily', 'Weekly', 'Not sure'] },
            { id: 'shopBillingReady', label: 'Ready to put shop services (SMS texts, Sanity Growth ~$30/mo, Google) on a Hofherr card?', kind: 'choice', options: ['Yes, ready', 'After reviewing costs', 'Not sure yet'] },
        ],
    },
    {
        id: 'products',
        short: 'Products',
        icon: '🥩',
        title: '7. Products',
        fields: [
            { id: 'pricesDone', label: 'Are the prices and in-stock status in the system final?', kind: 'choice', options: ['Yes', 'Some need changes', 'Not checked yet'] },
            { id: 'cutOptions', label: 'What can customers choose on an item (thickness, trim, bone-in/out, grind, how it’s packed)?', kind: 'long', placeholder: 'e.g. steaks: thickness 1–2 in, trim level; ground beef: coarse/fine…' },
            { id: 'soldBy', label: 'Which items are sold by the pound and which by the each/package? Any minimum amounts?', kind: 'long', placeholder: 'e.g. steaks by the lb, sausage by the pack, ½ lb minimum on deli…' },
            { id: 'promos', label: 'Do you want promo codes or a staff discount online?', kind: 'choice', options: ['Promo codes', 'Staff discount', 'Both', 'Neither for launch'] },
            { id: 'alcohol', label: 'Does either store sell beer, wine or liquor?', kind: 'choice', options: ['Yes, the Depot', 'Yes, the Butcher Shop', 'Both', 'No'], hint: 'Online alcohol sales have extra license and ID rules, so these stay off the site unless your liquor license covers it.' },
            { id: 'giftCardBox', label: 'What should we do with the gift-card code box at checkout?', kind: 'choice', options: ['Connect Square', 'Run in Sanity', 'Hide for launch'], hint: 'Illinois gift cards generally can’t expire or lose value to fees, so “hide for launch” is the simplest.' },
            { id: 'suppliers', label: 'Where the supplier paperwork (farm and grade invoices) is kept', kind: 'text', placeholder: 'e.g. Northfield office binder' },
            { id: 'allergens', label: 'Allergens for house-made products (or where to find the list)', kind: 'long', hint: 'Think of the major nine: milk, egg, fish, shellfish, tree nuts, peanuts, wheat, soy, sesame. Also mention if raw and ready-to-eat items share equipment.', placeholder: 'Where the allergen list lives or notes for Mikey…' },
        ],
    },
    {
        id: 'people',
        short: 'People',
        icon: '👥',
        title: '8. People',
        fields: [
            { id: 'who', label: 'Who weighs and charges orders at each store', kind: 'long', placeholder: 'Northfield: … / Depot: …' },
            { id: 'alerts', label: 'Who should get staff alerts (names and cell numbers)', kind: 'long', hint: 'Each person needs to agree to receive the texts.', placeholder: 'Names and cell numbers…' },
            {
                id: 'staff',
                label: 'Staff who need a counter PIN (first name, store, role)',
                kind: 'long',
                hint: 'Employees will sign up directly on the site (/admin/signup) with their own @username and 4-digit counter PIN.',
                placeholder: 'First name · store · Butcher / Cashier / Manager',
            },
            { id: 'teamPhotos', label: 'Real team photos for the site — how should we get them?', kind: 'choice', options: ['I’ll send photos', 'Quick shoot at the shops', 'Keep current for now'] },
        ],
    },
    {
        id: 'equipment',
        short: 'Equipment',
        icon: '⚖️',
        title: '9. Equipment',
        fields: [
            { id: 'scaleTare', label: 'Does the counter scale already subtract paper, trays and tubs?', kind: 'choice', options: ['Yes', 'No', 'Not sure'] },
            { id: 'scaleModel', label: 'Scale make and model, and a USB or serial port if it has one', kind: 'text', placeholder: 'e.g. Hobart / CAS model' },
            { id: 'scaleCert', label: 'Scale certification: NTEP certificate number (on the scale’s sticker), the service company, and the date of the last seal or inspection', kind: 'text', hint: 'Customers are charged by weight, so the scale must be a legal-for-trade one.', placeholder: 'e.g. CC 12-034 · ABC Scale Co · sealed Oct 2026' },
            { id: 'scaleLabels', label: 'Does the counter scale print a weight/price label, or only show the weight on screen?', kind: 'choice', options: ['Prints labels', 'Display only', 'Not sure'], hint: 'A label-printing scale saves typing the weight in at pickup.' },
            { id: 'scaleCount', label: 'How many scales are there, and is there one at every counter where orders get weighed?', kind: 'text', placeholder: 'e.g. two at Northfield, one at the Depot' },
            { id: 'reader', label: 'Do you want card readers at the counters at launch?', kind: 'choice', options: ['Yes, both stores', 'Online ordering first', 'Not sure'] },
            { id: 'readerProcessor', label: 'Who processes the cards you swipe in the store today?', kind: 'choice', options: ['Stripe', 'Square', 'Clover or a bank terminal', 'Cash and checks only', 'Not sure'], hint: 'Deposits are saved online and the balance is charged at pickup. That is simplest when the counter and the site run on the same processor.' },
            { id: 'readerFallback', label: 'If using counter readers, which internet/outage backup do you prefer?', kind: 'choice', options: ['S700 standalone mode', 'Cellular hotspot + battery', 'Old register / Paper Mode', 'Online ordering first'] },
            { id: 'scannerPrinter', label: 'Do you already have a counter barcode scanner and label printer?', kind: 'choice', options: ['Yes, both', 'Only one of them', 'Need to buy both', 'Not sure'] },
            { id: 'labelMedia', label: 'If you have a label printer: make, model, and the label size you buy', kind: 'text', placeholder: 'e.g. Zebra ZD410 · 2 × 1 in' },
            { id: 'bagLabels', label: 'Should finished pickup orders get a label with the customer name and order number?', kind: 'choice', options: ['Yes', 'No, we know the regulars', 'Not sure'] },
        ],
    },
    {
        id: 'station',
        short: 'Order station',
        icon: '🖥️',
        title: '10. Order station',
        note: 'This is the hardware an online order lands on once it leaves the website. Answer it per store — Northfield and the Depot do not have to match.',
        fields: [
            { id: 'orderScreen', label: 'What should show the live order board at each store?', kind: 'choice', options: ['iPad or tablet', 'Laptop or desktop', 'Wall-mounted monitor', 'Need a recommendation'], hint: 'It stays awake and logged in all day, where staff actually stand.' },
            { id: 'orderPrint', label: 'Should a ticket print automatically when an order comes in?', kind: 'choice', options: ['Yes, print every order', 'Screen only', 'Not sure'], hint: 'Impact printers hold up better than thermal ones near a cold, wet case.' },
            { id: 'printerModel', label: 'Receipt or ticket printer you already have: make, model, and is it on Wi-Fi or a network cable?', kind: 'text', placeholder: 'e.g. Epson TM-m30 · Wi-Fi' },
            { id: 'orderAlert', label: 'How should staff know a new order just came in?', kind: 'choice', options: ['Chime on the order screen', 'Printed ticket', 'Text to a manager', 'Not sure'], hint: 'Missed orders are almost always missed because nobody heard them arrive.' },
            { id: 'internet', label: 'Internet at each store: who provides it, and is there Wi-Fi at the counter and in the back?', kind: 'long', placeholder: 'Northfield: … / Depot: …' },
            { id: 'orderOutage', label: 'If the internet drops, orders still come in. What should the counter fall back on?', kind: 'choice', options: ['Cell hotspot on a phone', 'Phone orders until it is back', 'Paper Mode', 'Not sure'] },
            { id: 'backOffice', label: 'Is there a computer in the back office for editing the site and pulling order records?', kind: 'choice', options: ['Yes', 'No', 'Not sure'], hint: 'Editing pages and exporting weigh tickets wants a keyboard, not a counter tablet.' },
            { id: 'counterSpace', label: 'Is there an outlet and room at each counter for a screen and printer, and should they be mounted?', kind: 'long', placeholder: 'Northfield: … / Depot: …' },
            { id: 'pickupStaging', label: 'Where do finished orders wait for pickup, and is there room at the busy hours?', kind: 'text', placeholder: 'e.g. second fridge in the back, shelf by the register' },
            { id: 'orderPackaging', label: 'Do you have bags or boxes for packing online orders, and anything insulated for a long drive home?', kind: 'choice', options: ['Yes, have them', 'Need to order', 'Not sure'] },
        ],
    },
    {
        id: 'launch',
        short: 'Launch',
        icon: '🚀',
        title: '11. Launch and content',
        fields: [
            { id: 'delivery', label: 'Pickup only, or also delivery / shipping?', kind: 'choice', options: ['Pickup only', 'Add delivery later', 'Want delivery at launch'] },
            { id: 'holidayPreorders', label: 'Holiday preorders (turkeys, prime rib, hams): how many can each store take per day, when do orders close, and is a deposit required?', kind: 'long', placeholder: 'e.g. 60 turkeys per day, close Nov 20, $20 deposit…' },
            { id: 'catering', label: 'BBQ catering: deposit amount, how much notice you need, how far you travel, and any delivery/setup fee', kind: 'long', placeholder: 'e.g. 25% deposit, 2 weeks notice, 20 miles, $75 setup…' },
            { id: 'googleBusiness', label: 'Are both stores claimed on Google Business Profile (hours, photos, order link)?', kind: 'choice', options: ['Yes, both', 'Only one', 'No', 'Not sure'] },
            { id: 'holidays', label: 'Holiday hours and days closed this season', kind: 'long', placeholder: 'e.g. closed Thanksgiving, Christmas Eve until 2 PM…' },
            { id: 'records', label: 'Where do weigh tickets and order records get kept for inspectors, and for how long?', kind: 'text', placeholder: 'Mikey can export them from the back office' },
            { id: 'launchDate', label: 'Target launch date, and who should try it first (a soft launch)?', kind: 'text', placeholder: 'e.g. regular customers the first week' },
        ],
    },
    {
        id: 'else',
        short: 'Notes',
        icon: '💬',
        title: '12. Anything else',
        fields: [
            { id: 'questions', label: 'Questions for Mikey', kind: 'long', placeholder: 'Anything you want clarified or walked through…' },
            { id: 'concerns', label: 'Anything that worries you about opening online ordering', kind: 'long', placeholder: 'Rush hour flow, cutoffs, pricing, etc…' },
        ],
    },
];

export const ALL_FIELDS = SECTIONS.flatMap(s => s.fields);
