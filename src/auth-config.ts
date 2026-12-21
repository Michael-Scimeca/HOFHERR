import NextAuth, { type DefaultSession } from "next-auth"
import Credentials from "next-auth/providers/credentials"
import Google from "next-auth/providers/google"
import Apple from "next-auth/providers/apple"
import Facebook from "next-auth/providers/facebook"
import { adminClient } from '@/sanity/adminClient'
import { getRandomButcherAvatar } from '@/lib/avatars'
import { isGodModeActive, isGodModeAllowedForHost } from '@/lib/godMode'
import { staffPinHashCandidates, logAdminAudit, STAFF_ACTOR_COOKIE, type StaffRole } from '@/lib/adminAudit'
import { cookies } from 'next/headers'
import bcrypt from 'bcryptjs'

declare module "next-auth" {
  interface Session {
    user: {
      id: string
      isAdmin: boolean
      role?: string
      phone?: string
      avatar?: string
    } & DefaultSession["user"]
  }

  interface User {
    isAdmin?: boolean
    role?: string
    phone?: string
    avatar?: string
  }
}

const SEAN_AVATAR = '/assets/sean-avatar.jpg';
/** True when an admin/staff identity is Sean (the owner), so the navbar shows his portrait. */
function looksLikeSean(...parts: Array<string | undefined | null>): boolean {
  return parts.some(p => /\bsean\b|^sean[@._-]/i.test(String(p || '')));
}
const ADMIN_SESSION_MAX_AGE_MS = 8 * 60 * 60 * 1000; // 8-hour shift timeout for admin sessions
const PIN_MAX_FAILURES = 5;
const PIN_LOCKOUT_MS = 15 * 60 * 1000; // 15-minute lockout after 5 bad PINs
const pinFailureStore = new Map<string, { count: number; lockedUntil: number }>();

const oauthProviders = [
  ...(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET ? [Google] : []),
  ...(process.env.AUTH_APPLE_ID && process.env.AUTH_APPLE_SECRET ? [Apple] : []),
  ...(process.env.AUTH_FACEBOOK_ID && process.env.AUTH_FACEBOOK_SECRET ? [Facebook] : []),
];

export const { handlers, signIn, signOut, auth } = NextAuth({
  trustHost: true,
  secret: process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET,
  providers: [
    ...oauthProviders,
    Credentials({
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
        autoSignInToken: { label: "Auto Sign In Token", type: "text" },
      },
      async authorize(credentials, req) {
        // One-time auto sign-in right after clicking the email verification link
        const rawAutoToken = typeof credentials?.autoSignInToken === 'string' ? credentials.autoSignInToken.trim() : '';
        if (rawAutoToken) {
          const verifiedUser = await adminClient.fetch(
            `*[_type == "customer" && autoSignInToken == $autoToken && emailVerified == true][0]`,
            { autoToken: rawAutoToken }
          );
          if (!verifiedUser) return null;
          if (verifiedUser.autoSignInExpiry && new Date(verifiedUser.autoSignInExpiry) < new Date()) {
            return null;
          }
          // Consume single-use token immediately
          await adminClient
            .patch(verifiedUser._id)
            .unset(['autoSignInToken', 'autoSignInExpiry'])
            .commit()
            .catch(() => {});
          return {
            id: verifiedUser._id,
            email: verifiedUser.email,
            name: verifiedUser.name,
            phone: verifiedUser.phone,
            isAdmin: Boolean(verifiedUser.isAdmin),
            role: verifiedUser.isAdmin ? 'manager' : undefined,
            avatar: verifiedUser.avatar || getRandomButcherAvatar(),
          };
        }

        if (!credentials?.email || !credentials?.password) return null;
        const enteredEmail = (credentials.email as string).toLowerCase().trim();
        const enteredPassword = (credentials.password as string);

        // Development & Netlify staging God Mode instant admin session (strictly disabled on hofherrmeatco.com).
        // When God Mode is ON for this host, any email/password on the admin login signs in as the owner.
        const requestHost = req?.headers?.get?.('x-forwarded-host') || req?.headers?.get?.('host');
        const allowStagingDefaults = isGodModeAllowedForHost(requestHost);
        let godModeCookie: string | undefined;
        try {
          godModeCookie = (await cookies()).get('hofherr_god_mode')?.value;
        } catch {
          godModeCookie = req?.headers?.get?.('cookie')?.match(/(?:^|;\s*)hofherr_god_mode=([^;]*)/)?.[1];
        }
        const usedGodModeKey =
          enteredEmail === 'godmode@hofherrmeats.com' && enteredPassword === 'hofherr-dev-god-mode';
        if (allowStagingDefaults && (usedGodModeKey || isGodModeActive(requestHost, godModeCookie))) {
          await logAdminAudit({
            actor: { name: 'Owner (God Mode)', role: 'owner' },
            action: 'god_mode_login',
            target: requestHost || 'staging',
            details: usedGodModeKey
              ? 'Signed in via Owner/Staging God Mode'
              : `Signed in via God Mode bypass (entered ${enteredEmail})`,
          });
          return {
            id: 'master-admin',
            email: process.env.ADMIN_EMAIL?.toLowerCase().trim() || 'admin@hofherrmeats.com',
            name: 'Hofherr God Mode',
            phone: '847-441-6328',
            avatar: '/assets/avatars/avatar-angus-bull.jpg',
            role: 'owner',
            isAdmin: true,
          };
        }

        // Staff Username + 4–6 digit PIN login (e.g. username "butcher" or "sean" + PIN)
        const cleanPin = enteredPassword.replace(/\D/g, '');
        if (!enteredEmail.includes('@') && cleanPin.length >= 4 && cleanPin.length <= 6 && cleanPin === enteredPassword.trim()) {
          const clientIp = req?.headers?.get?.('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
          const lockKey = `${enteredEmail}:${clientIp}`;
          const lockEntry = pinFailureStore.get(lockKey);
          if (lockEntry && lockEntry.lockedUntil > Date.now()) {
            console.warn(`[auth] Staff PIN locked out for ${lockKey}`);
            return null;
          }
          const pinHashes = staffPinHashCandidates(cleanPin);
          const staffMatch = await adminClient.fetch<{
            _id: string;
            name: string;
            username: string;
            role: StaffRole;
            store?: string;
            photoUrl?: string;
            pinHash?: string;
          } | null>(
            `*[_type == "staffMember" && lower(username) == $username && pinHash in $pinHashes && active != false][0]{
              _id, name, username, role, store, photoUrl, pinHash
            }`,
            { username: enteredEmail, pinHashes }
          );
          if (staffMatch) {
            if (staffMatch.pinHash !== pinHashes[0]) {
              adminClient.patch(staffMatch._id).set({ pinHash: pinHashes[0] }).commit().catch(() => {});
            }
            pinFailureStore.delete(lockKey);
            const actor = { name: staffMatch.name, role: staffMatch.role };
            try {
              const cookieStore = await cookies();
              cookieStore.set(STAFF_ACTOR_COOKIE, JSON.stringify(actor), {
                httpOnly: true,
                sameSite: 'lax',
                secure: process.env.NODE_ENV === 'production',
                path: '/',
                maxAge: 60 * 60 * 8,
              });
            } catch {
              // ignore cookie write errors in non-mutable contexts
            }
            await logAdminAudit({
              actor,
              action: 'staff_login',
              target: `@${staffMatch.username}`,
              details: `Signed in to Admin Console with Staff PIN (${staffMatch.role})`,
            });
            return {
              id: staffMatch._id,
              email: `${staffMatch.username}@staff.hofherrmeatco.com`,
              name: staffMatch.name,
              phone: '847-441-6328',
              avatar: staffMatch.photoUrl || (looksLikeSean(staffMatch.name, staffMatch.username) ? SEAN_AVATAR : ''),
              role: staffMatch.role,
              isAdmin: true,
            };
          }
          const nextCount = (lockEntry?.count ?? 0) + 1;
          const lockedUntil = nextCount >= PIN_MAX_FAILURES ? Date.now() + PIN_LOCKOUT_MS : 0;
          pinFailureStore.set(lockKey, { count: nextCount, lockedUntil });
          if (lockedUntil > 0) {
            await logAdminAudit({
              actor: { name: `@${enteredEmail}`, role: 'cashier' },
              action: 'staff_pin_locked',
              target: `@${enteredEmail}`,
              details: `Locked out for 15 minutes after ${nextCount} failed PIN attempts from ${clientIp}`,
            });
          }
          return null;
        }

        // Shop-Specific Admin Logins (production uses env vars only; fallback dev passwords disabled on live domain)
        const adminAccounts = [
          {
            email: process.env.BUTCHER_ADMIN_EMAIL?.toLowerCase().trim(),
            password: process.env.BUTCHER_ADMIN_PASSWORD?.trim(),
            id: 'admin-butcher',
            name: 'Butcher Shop Admin',
            phone: '847-441-6328',
            avatar: '/assets/avatars/avatar-angus-bull.jpg',
          },
          {
            email: process.env.DEPOT_ADMIN_EMAIL?.toLowerCase().trim(),
            password: process.env.DEPOT_ADMIN_PASSWORD?.trim(),
            id: 'admin-depot',
            name: 'The Depot Admin',
            phone: '847-441-5262',
            avatar: '/assets/avatars/avatar-berkshire-boar.jpg',
          },
          {
            email: process.env.ADMIN_EMAIL?.toLowerCase().trim(),
            password: process.env.ADMIN_PASSWORD?.trim(),
            id: 'master-admin',
            name: 'Hofherr Master Admin',
            phone: '847-441-6328',
            avatar: '/assets/avatars/avatar-angus-bull.jpg',
          },
          ...(allowStagingDefaults
            ? [
                {
                  email: 'admin@hofherrmeats.com',
                  password: 'hofherr123',
                  id: 'master-admin',
                  name: 'Hofherr Master Admin',
                  phone: '847-441-6328',
                  avatar: '/assets/avatars/avatar-angus-bull.jpg',
                },
                {
                  email: 'butcher@hofherrmeats.com',
                  password: 'hofherr123',
                  id: 'admin-butcher',
                  name: 'Butcher Shop Admin',
                  phone: '847-441-6328',
                  avatar: '/assets/avatars/avatar-angus-bull.jpg',
                },
                {
                  email: 'depot@hofherrmeats.com',
                  password: 'hofherr123',
                  id: 'admin-depot',
                  name: 'The Depot Admin',
                  phone: '847-441-5262',
                  avatar: '/assets/avatars/avatar-berkshire-boar.jpg',
                },
              ]
            : []),
        ];

        for (const admin of adminAccounts) {
          if (admin.email && admin.password && enteredEmail === admin.email && enteredPassword === admin.password) {
            return {
              id: admin.id,
              email: admin.email,
              name: admin.name,
              phone: admin.phone,
              avatar: looksLikeSean(admin.name, admin.email) ? SEAN_AVATAR : admin.avatar,
              role: admin.id === 'master-admin' ? 'owner' : 'manager',
              isAdmin: true,
            };
          }
        }

        const user = await adminClient.fetch(
          `*[_type == "customer" && email == $email][0]`,
          { email: enteredEmail }
        );

        if (!user || !user.password) return null;

        const isMatch = await bcrypt.compare(credentials.password as string, user.password);
        if (!isMatch) return null;

        return {
          id: user._id,
          email: user.email,
          name: user.name,
          phone: user.phone,
          isAdmin: user.isAdmin,
          role: user.isAdmin ? 'manager' : undefined,
          avatar: looksLikeSean(user.name, user.email) && user.isAdmin ? SEAN_AVATAR : user.avatar || '/assets/avatars/avatar-angus-bull.jpg',
        };
      }
    })
  ],
  callbacks: {
    async jwt({ token, user, account, trigger, session }) {
      if (trigger === 'update' && session?.user) {
        token.name = session.user.name || token.name;
        token.email = session.user.email || token.email;
        if (session.user.phone !== undefined) token.phone = session.user.phone;
        if (session.user.avatar !== undefined) token.avatar = session.user.avatar;
      }
      if (token.isAdmin && typeof token.adminExp === 'number' && Date.now() > token.adminExp) {
        token.isAdmin = false;
        token.role = undefined;
      }
      if (user) {
        token.id = user.id;
        token.isAdmin = user.isAdmin;
        token.role = user.isAdmin ? user.role : undefined;
        if (user.isAdmin) {
          token.adminExp = Date.now() + ADMIN_SESSION_MAX_AGE_MS;
        }
        token.phone = user.phone;
        token.avatar = user.avatar;

        if (account?.provider && account.provider !== 'credentials') {
          const oauthEmail = user.email?.toLowerCase().trim();
          const randomButcherAvatar = getRandomButcherAvatar();
          token.avatar = randomButcherAvatar;

          if (oauthEmail) {
            try {
              let existing = await adminClient.fetch(
                `*[_type == "customer" && lower(email) == $email][0]`,
                { email: oauthEmail }
              );

              if (!existing) {
                const baseUsername =
                  oauthEmail.split('@')[0].toLowerCase().replace(/[^a-z0-9_-]/g, '') || 'member';
                const usernameTaken = await adminClient.fetch(
                  `*[_type == "customer" && lower(username) == $u][0]{ _id }`,
                  { u: baseUsername }
                );
                const username = usernameTaken
                  ? `${baseUsername}${Math.floor(1000 + Math.random() * 9000)}`
                  : baseUsername;

                existing = await adminClient.create({
                  _type: 'customer',
                  email: oauthEmail,
                  name: user.name || baseUsername,
                  username,
                  avatar: randomButcherAvatar,
                  isAdmin: false,
                  emailVerified: true,
                  createdAt: new Date().toISOString(),
                });

                // Send Welcome email on first-time Google/Apple/Facebook OAuth signup (awaited for serverless)
                try {
                  const [
                    { sendEmail },
                    { buildWelcomeEmail },
                    { buildUnsubscribeUrl },
                    { getBaseUrl },
                  ] = await Promise.all([
                    import('@/lib/email'),
                    import('@/lib/email-templates'),
                    import('@/lib/unsubscribe'),
                    import('@/lib/getBaseUrl'),
                  ]);
                  const unsubscribeUrl = buildUnsubscribeUrl(getBaseUrl(), oauthEmail);
                  const { subject, html, text } = buildWelcomeEmail(user.name || baseUsername, oauthEmail, unsubscribeUrl);
                  const emailResult = await sendEmail({ to: oauthEmail, subject, html, text, unsubscribeUrl });
                  console.log(
                    '[auth] OAuth welcome email:',
                    emailResult.success ? `sent via ${emailResult.provider}` : `failed: ${emailResult.error}`
                  );
                } catch (welcomeErr) {
                  console.error('[auth] OAuth welcome email failed:', welcomeErr);
                }
              }

              if (existing) {
                const savedAvatar =
                  existing.avatar && !String(existing.avatar).startsWith('http')
                    ? existing.avatar
                    : randomButcherAvatar;
                if (savedAvatar !== existing.avatar) {
                  await adminClient.patch(existing._id).set({ avatar: savedAvatar }).commit().catch(() => {});
                }
                token.id = existing._id;
                token.isAdmin = Boolean(existing.isAdmin);
                token.phone = existing.phone;
                token.avatar = savedAvatar;
              }
            } catch (err) {
              console.error('[auth] OAuth customer sync failed:', err);
            }
          }
        }
      }
      return token;
    },
    async session({ session, token }) {
      if (token && session.user) {
        const u = session.user as typeof session.user & { id?: string; isAdmin?: boolean; role?: string; phone?: string; avatar?: string };
        u.id = token.id as string;
        u.isAdmin = token.isAdmin as boolean;
        u.role = token.isAdmin ? (token.role as string | undefined) : undefined;
        u.phone = token.phone as string;
        u.avatar = token.avatar as string;
      }
      return session;
    }
  },
  session: {
    strategy: 'jwt',
    maxAge: 30 * 24 * 60 * 60 // 30 days
  },
  pages: {
    signIn: '/online-orders', // Redirect here if auth is required
  }
})
