import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { authConfig } from "./auth.config";
import { rateLimit } from "@/lib/rate-limit";
import { verifyCredentials } from "@/server/services/users";

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      credentials: { email: {}, password: {} },
      async authorize(credentials) {
        const email = typeof credentials?.email === "string" ? credentials.email.toLowerCase() : "";
        rateLimit(`signin:${email}`, 8, 15 * 60 * 1000);
        return verifyCredentials(credentials);
      },
    }),
  ],
});
