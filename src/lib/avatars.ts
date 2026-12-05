export const BUTCHER_AVATARS = [
    '/assets/avatars/avatar-angus-bull.jpg',
    '/assets/avatars/avatar-berkshire-boar.jpg',
    '/assets/avatars/avatar-suffolk-ram.jpg',
    '/assets/avatars/avatar-heritage-rooster.jpg',
    '/assets/avatars/avatar-mallard-drake.jpg',
    '/assets/avatars/avatar-bronze-turkey.jpg',
    '/assets/avatars/avatar-red-stag.jpg',
    '/assets/avatars/avatar-alpine-goat.jpg',
    '/avatars/avator-cow.png',
    '/avatars/avator-pig.png',
    '/avatars/avator-chickin.png',
    '/avatars/avator-sheep.png',
] as const;

export function getRandomButcherAvatar(): string {
    return BUTCHER_AVATARS[Math.floor(Math.random() * BUTCHER_AVATARS.length)];
}

