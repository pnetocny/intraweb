import NextAuth, { type NextAuthConfig } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { getPrisma, prisma } from "@/lib/db";
import { adfsAdapter } from "@/lib/adapters/adfs";
import { isDevAuthEnabled } from "@/lib/auth-mode";
import { getDevIdentity } from "@/lib/dev-identities";
import {
  createRedisSession,
  destroyRedisSession,
  SESSION_MAX_AGE_SEC,
} from "@/lib/current-user";
import type { Role } from "@/lib/permissions";

const providers: NextAuthConfig["providers"] = [];

if (process.env.AUTH_MODE === "ADFS") {
  providers.push(...adfsAdapter.getAuthConfig().providers);
}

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
    async jwt({ token, user }) {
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
