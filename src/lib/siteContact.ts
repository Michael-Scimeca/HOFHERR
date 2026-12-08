export const SITE_CONTACT = {
    phoneDisplay: '(847) 441-MEAT',
    phoneHref: 'tel:8474416328',
    email: 'butcher@hofherrmeatco.com',
    emailHref: 'mailto:butcher@hofherrmeatco.com',
    jobsEmail: 'jobs@hofherrmeatco.com',
    jobsEmailHref: 'mailto:jobs@hofherrmeatco.com',
    northfieldAddress: '300 Happ Rd, Northfield, IL 60093',
    depotAddress: '754 Elm St, Winnetka, IL 60093',
} as const;

export type StoreLocationId = 'butcher' | 'depot';

export interface StoreLocationInfo {
    id: StoreLocationId;
    name: string;
    shortName: string;
    address: string;
    hoursSummary: string;
    pickupInstructions: string;
}

export const STORE_LOCATIONS: Record<StoreLocationId, StoreLocationInfo> = {
    butcher: {
        id: 'butcher',
        name: 'The Butcher Shop (Northfield)',
        shortName: 'Northfield Butcher Shop',
        address: SITE_CONTACT.northfieldAddress,
        hoursSummary: 'Tue–Fri 10 AM – 6 PM · Sat 10 AM – 5 PM · Sun 10 AM – 4 PM · Mon Closed',
        pickupInstructions:
            'Park in our lot off Happ Rd (just north of Willow Rd). Enter through the main butcher counter doors and give your name at the Online Pickup register — or call (847) 441-MEAT from the lot for Curbside Trunk Drop-Off.',
    },
    depot: {
        id: 'depot',
        name: 'The Depot (Winnetka)',
        shortName: 'Winnetka Depot',
        address: SITE_CONTACT.depotAddress,
        hoursSummary: 'Mon–Fri 10:30 AM – 6 PM · Sat–Sun Closed',
        pickupInstructions:
            'Located inside the historic Winnetka Metra station at 754 Elm St. Free 15-minute pickup parking is available along Elm St and the Depot lot. Head directly to the Hot Case & Grab-n-Go counter with your order name.',
    },
};

