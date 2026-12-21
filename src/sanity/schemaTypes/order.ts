export default {
    name: 'order',
    title: 'Customer Orders',
    type: 'document',
    fields: [
        {
            name: 'customer',
            title: 'Customer',
            type: 'reference',
            to: [{ type: 'customer' }],
        },
        {
            name: 'orderNumber',
            title: 'Order Number',
            type: 'string',
        },
        {
            name: 'items',
            title: 'Order Items',
            type: 'array',
            of: [
                {
                    type: 'object',
                    fields: [
                        { name: 'name', type: 'string' },
                        { name: 'price', type: 'string' },
                        { name: 'qty', type: 'number' },
                        { name: 'note', type: 'string' },
                        { name: 'lbs', title: 'Net lb (walk-in scale label)', type: 'number' },
                        { name: 'plu', title: 'PLU (walk-in scale label)', type: 'string' },
                        { name: 'lineCents', title: 'Line total (cents, walk-in)', type: 'number' },
                        { name: 'taxCategory', title: 'Tax category (walk-in)', type: 'string' }
                    ]
                }
            ]
        },
        {
            name: 'total',
            title: 'Total Amount ($)',
            type: 'number',
        },
        {
            name: 'status',
            title: 'Status',
            type: 'string',
            options: {
                list: [
                    { title: 'Pending (Pay at Pickup)', value: 'pending' },
                    { title: 'Paid (Preparing)', value: 'paid' },
                    { title: 'Processing', value: 'processing' },
                    { title: 'Ready (Paid)', value: 'ready_paid' },
                    { title: 'Ready (Pay on Pickup)', value: 'ready_pending' },
                    { title: 'Completed', value: 'completed' },
                    { title: 'No-Show (Unclaimed)', value: 'no_show' },
                    { title: 'Walk-In: Awaiting Card Payment', value: 'awaiting_payment' },
                    { title: 'Cancelled', value: 'cancelled' }
                ]
            },
            initialValue: 'pending'
        },
        { name: 'source', title: 'Source', type: 'string', readOnly: true },
        { name: 'linkedAt', title: 'Linked to account at', type: 'datetime', readOnly: true },
        { name: 'linkedBy', title: 'How it was linked (phone_code = texted code)', type: 'string', readOnly: true },
        { name: 'anonymizedAt', title: 'Name and phone removed at (retention)', type: 'datetime', readOnly: true },
        { name: 'paperTicketNumber', title: 'Paper ticket number (sale rung up on paper during an outage)', type: 'string', readOnly: true },
        { name: 'enteredLateAt', title: 'Entered into the system at (paper ticket)', type: 'datetime', readOnly: true },
        { name: 'channel', title: 'Channel (walk_in = counter sale)', type: 'string', readOnly: true },
        { name: 'subtotalCents', title: 'Subtotal (cents, walk-in)', type: 'number', readOnly: true },
        { name: 'taxCents', title: 'Sales tax (cents, walk-in)', type: 'number', readOnly: true },
        { name: 'taxBreakdown', title: 'Tax breakdown (JSON, walk-in)', type: 'text', readOnly: true },
        {
            name: 'walkIn',
            title: 'Walk-In Counter Sale',
            type: 'object',
            fields: [
                { name: 'tender', type: 'string' },
                { name: 'cashierName', type: 'string' },
                { name: 'cashTenderedCents', type: 'number' },
                { name: 'changeCents', type: 'number' },
                { name: 'paymentIntentId', title: 'Stripe Payment ID', type: 'string' },
                { name: 'chargeId', type: 'string' },
                { name: 'readerId', title: 'Card reader', type: 'string' },
                { name: 'paidAt', type: 'datetime' },
            ],
        },
        {
            name: 'noShow',
            title: 'No-Show Record',
            type: 'object',
            fields: [
                { name: 'markedAt', title: 'Marked At', type: 'datetime' },
                {
                    name: 'disposition',
                    title: 'Inventory Disposition',
                    type: 'string',
                    options: {
                        list: [
                            { title: 'Returned to Cold Case (+Stock)', value: 'restocked' },
                            { title: 'Spoilage / Custom Cut Loss', value: 'spoilage' },
                        ],
                    },
                },
                {
                    name: 'feeAction',
                    title: 'Credit / Fee Action',
                    type: 'string',
                    options: {
                        list: [
                            { title: 'Butcher Counter Credit Retained', value: 'credit_retained' },
                            { title: 'Waived (No Charge)', value: 'waived' },
                        ],
                    },
                },
                { name: 'reminderSentAt', title: 'Closing Reminder Sent At', type: 'datetime' },
                { name: 'note', title: 'Staff Note', type: 'text' },
            ],
        },
        {
            name: 'stripeSessionId',
            title: 'Stripe Session ID',
            type: 'string',
        },
        {
            name: 'consent',
            title: 'Customer Consent & Cap Record',
            type: 'object',
            fields: [
                { name: 'agreedAt', title: 'Agreed At', type: 'datetime' },
                { name: 'checkboxText', title: 'Exact Checkbox Text Shown', type: 'text' },
                { name: 'depositAmount', title: 'Counter Credit / Deposit ($)', type: 'number' },
                { name: 'maxTotalCapped', title: 'Maximum Capped Total ($)', type: 'number' },
                { name: 'estimatedTotal', title: 'Estimated Total ($)', type: 'number' },
                { name: 'paymentMethod', title: 'Payment Method', type: 'string' },
            ],
        },
        {
            name: 'balancePayment',
            title: 'Pickup Balance Payment',
            description: 'What happened when the balance was settled at pickup (written by the admin dashboard).',
            type: 'object',
            readOnly: true,
            fields: [
                {
                    name: 'status',
                    title: 'Status',
                    type: 'string',
                    options: {
                        list: [
                            { title: 'Charged to saved card', value: 'succeeded' },
                            { title: 'Card failed', value: 'failed' },
                            { title: 'Refunded part of deposit', value: 'refunded' },
                            { title: 'Paid at counter', value: 'counter' },
                            { title: 'Nothing due', value: 'nothing_due' },
                            { title: 'Needs counter payment', value: 'needs_counter' },
                        ],
                    },
                },
                { name: 'amountCents', title: 'Balance Amount (cents)', type: 'number' },
                { name: 'finalTotalCents', title: 'Final Weighed Total (cents)', type: 'number' },
                { name: 'paymentIntentId', title: 'Stripe Payment ID', type: 'string' },
                { name: 'refundId', title: 'Stripe Refund ID', type: 'string' },
                { name: 'failureKind', title: 'Card Failure Reason', type: 'string' },
                { name: 'failureCode', title: 'Stripe Decline Code', type: 'string' },
                { name: 'failureMessage', title: 'Failure Message Shown to Staff', type: 'text' },
                { name: 'attempts', title: 'Charge Attempts', type: 'number' },
                { name: 'lastAttemptAt', title: 'Last Attempt At', type: 'datetime' },
                { name: 'settledAt', title: 'Settled At', type: 'datetime' },
            ],
        },
        {
            name: 'attribution',
            title: 'Where this order came from',
            description:
                'First-touch campaign, captured from the UTM tags on the link the customer first arrived through (see docs/attribution-links.md). Empty for walk-ins and for anyone who arrived untagged.',
            type: 'object',
            readOnly: true,
            fields: [
                { name: 'source', title: 'Source (instagram, google, qr…)', type: 'string' },
                { name: 'medium', title: 'Medium (reel, email, gbp…)', type: 'string' },
                { name: 'campaign', title: 'Campaign', type: 'string' },
                { name: 'content', title: 'Asset (which clip or card)', type: 'string' },
                { name: 'firstSeen', title: 'First visit date', type: 'string' },
                { name: 'landingPath', title: 'First page they landed on', type: 'string' },
            ],
        },
        {
            name: 'createdAt',
            title: 'Created At',
            type: 'datetime',
            initialValue: () => new Date().toISOString(),
        }
    ]
}
