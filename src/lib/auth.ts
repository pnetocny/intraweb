import NextAuth, { type NextAuthConfig } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { getPrisma, prisma } from "@/lib/db";
import { adfsAdapter, completeAdfsLogin } from "@/lib/adapters/adfs";
import { isDevAuthEnabled } from "@/lib/auth-mode";
import { getDevIdentity } from "@/lib/dev-identities";
import {
  createRedisSession,
  destroyRedisSession,
  SESSION_MAX_AGE_SEC,
} from "@/lib/current-user";
import type { Role } from "@/lib/permissions";

const providers: NextAuthConfig["providers"] = [];
const adfsPairedAccounts = new WeakMap<object, { id: string; role: Role }>();

if (process.env.AUTH_MODE === "ADFS") {
  providers.push(...adfsAdapter.getAuthConfig().providers);
}

if (isDevAuthEnabled()) {
  providers.push(
    Credentials({
      id: "dev-identity",
      name: "DEV identita",
      credentials: {
        identity: { label: "Identita", type: "text" },
      },
      async authorize(credentials) {
        if (!isDevAuthEnabled()) {
          return null;
        }
        const key = typeof credentials?.identity === "string" ? credentials.identity : "";
        const identity = getDevIdentity(key);
        if (!identity) {
          return null;
        }
        const user = await prisma.user.findUnique({
          where: { email: identity.email },
        });
        if (!user || !user.isActive) {
          return null;
        }
        await prisma.user.update({
          where: { id: user.id },
          data: { lastLoginAt: new Date() },
        });
        return {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role as Role,
        };
      },
    }),
  );
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: PrismaAdapter(getPrisma()),
  trustHost: true,
  secret: process.env.AUTH_SECRET,
  session: {
    strategy: "jwt",
    maxAge: SESSION_MAX_AGE_SEC,
  },
  pages: {
    signIn: "/prihlaseni",
  },
  providers,
  callbacks: {
    async signIn({ account, profile }) {
      if (account?.provider === "adfs") {
        if (process.env.AUTH_MODE !== "ADFS") {
          return false;
        }
        const paired = await completeAdfsLogin((profile ?? {}) as Record<string, unknown>);
        if (!paired) {
          return false;
        }
        adfsPairedAccounts.set(account, { id: paired.id, role: paired.role as Role });
        return true;
      }
      if (account?.provider === "dev-identity") {
        return isDevAuthEnabled();
      }
      return false;
    },
    async jwt({ token, user, account, profile }) {
      if (account?.provider === "adfs") {
        const cached = adfsPairedAccounts.get(account);
        if (cached) {
          adfsPairedAccounts.delete(account);
          token.id = cached.id;
          token.sub = cached.id;
          token.role = cached.role;
          token.sid = await createRedisSession(cached.id);
          return token;
        }
        const paired = await completeAdfsLogin((profile ?? {}) as Record<string, unknown>);
        if (!paired) {
          return token;
        }
        token.id = paired.id;
        token.sub = paired.id;
        token.role = paired.role;
        token.sid = await createRedisSession(paired.id);
        return token;
      }
      if (user?.id) {
        token.id = user.id;
        token.sub = user.id;
        token.role = user.role;
        token.sid = await createRedisSession(user.id);
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = typeof token.id === "string" ? token.id : (token.sub ?? "");
        session.user.role = (token.role as Role | undefined) ?? "USER";
      }
      if (typeof token.sid === "string") {
        session.sid = token.sid;
      }
      return session;
    },
  },
  events: {
    async signOut(message) {
      const token = "token" in message ? message.token : null;
      if (token && typeof token.sid === "string") {
        await destroyRedisSession(token.sid);
      }
    },
  },
});
