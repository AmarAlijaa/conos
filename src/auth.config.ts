import type { NextAuthConfig } from "next-auth";

// Edge-safe half of the auth config (no DB / bcrypt imports) so middleware can use it.
export const authConfig = {
  pages: { signIn: "/sign-in" },
  session: { strategy: "jwt", maxAge: 60 * 60 * 24 * 14 },
  providers: [],
  callbacks: {
    authorized({ auth, request: { nextUrl } }) {
      const p = nextUrl.pathname;
      const isPrivate = p === "/" || p.startsWith("/c/") || p.startsWith("/onboarding") || p.startsWith("/join/");
      return isPrivate ? !!auth?.user : true;
    },
    jwt({ token, user }) {
      if (user?.id) token.sub = user.id;
      return token;
    },
    session({ session, token }) {
      if (token.sub) session.user.id = token.sub;
      return session;
    },
  },
} satisfies NextAuthConfig;
