/**
 * Primary documents for the heritage story. Each entry says where it is documented, so the site only
 * claims what a source shows. Add `image` (under public/assets/heritage/) once the family's scan is in hand.
 */
export interface HeritageDocument {
    id: string;
    /** As precise as the source allows, e.g. "1919" or "Early 1900s" */
    when: string;
    title: string;
    description: string;
    source: { label: string; url: string };
    image?: { src: string; alt: string; width: number; height: number };
}

const WTTW = {
    label: 'WTTW, July 2026',
    url: 'https://www.wttw.com/playlist/2026/07/02/hofherr-meat-co',
};

export const HERITAGE_DOCUMENTS: HeritageDocument[] = [
    {
        id: 'tribune-1919',
        when: '1919',
        title: 'Chicago Tribune advertisement',
        description:
            'A 1919 Tribune ad for the original Hofherr Meat Co., the earliest dated record of the family business that WTTW found.',
        source: WTTW,
    },
    {
        id: 'berghoff-delivery',
        when: 'Family archive',
        title: 'Delivering to The Berghoff',
        description: 'A photo of a Hofherr cart making a delivery to The Berghoff, the Loop restaurant.',
        source: WTTW,
    },
    {
        id: 'corned-beef-ads',
        when: 'Family archive',
        title: 'The original corned beef',
        description:
            "Advertisements for Hofherr corned beef, and a Palmer House chef's testimonial. Today's corned beef follows the same recipe the original company used.",
        source: WTTW,
    },
];
