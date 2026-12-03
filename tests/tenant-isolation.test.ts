import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { companies, invitations, users } from "@/db/schema";
import { registerUser } from "@/server/services/users";
import { createCompany } from "@/server/services/companies";
import { acceptInvitation, createInvitation, deactivateMember, hashToken, listMembers } from "@/server/services/members";
import { requireCapability, requireMembership } from "@/server/tenant";
import { ConflictError, ForbiddenError, InvalidInvitationError, NotFoundError } from "@/lib/errors";

const run = Math.random().toString(36).slice(2, 8);
const email = (n: string) => `${n}-${run}@test.example`;
const mkUser = (n: string) => registerUser({ name: n, email: email(n), password: "correct-horse-battery" });

let alice: string, bob: string, carol: string, dave: string;
let acme: string, globex: string;

beforeAll(async () => {
  [alice, bob, carol, dave] = (await Promise.all(["alice", "bob", "carol", "dave"].map(mkUser))).map((u) => u.id) as [string, string, string, string];
  acme = (await createCompany(alice, { name: "Acme Build" })).id;
  globex = (await createCompany(bob, { name: "Globex Civil" })).id;
});

afterAll(async () => {
  await db.delete(companies).where(inArray(companies.id, [acme, globex]));
  await db.delete(users).where(inArray(users.id, [alice, bob, carol, dave]));
});

describe("tenant isolation", () => {
  it("owner is a member of their own company only", async () => {
    expect((await requireMembership(alice, acme)).role).toBe("OWNER");
    await expect(requireMembership(alice, globex)).rejects.toBeInstanceOf(NotFoundError);
  });
  it("treats malformed company ids as not found", async () => {
    await expect(requireMembership(alice, "not-a-uuid")).rejects.toBeInstanceOf(NotFoundError);
  });
  it("blocks reading another company's members", async () => {
    await expect(listMembers(alice, globex)).rejects.toBeInstanceOf(NotFoundError);
    expect((await listMembers(alice, acme)).map((m) => m.userId)).toEqual([alice]);
  });
  it("blocks inviting into another company", async () => {
    await expect(createInvitation(alice, globex, { email: email("carol"), role: "WORKER" })).rejects.toBeInstanceOf(NotFoundError);
  });
  it("blocks deactivating members of another company", async () => {
    await expect(deactivateMember(alice, globex, bob)).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("invitations and roles", () => {
  let token: string;

  it("stores only a hash of the token and refuses OWNER invites", async () => {
    await expect(createInvitation(alice, acme, { email: email("carol"), role: "OWNER" })).rejects.toThrow();
    ({ token } = await createInvitation(alice, acme, { email: email("carol"), role: "WORKER" }));
    const rows = await db.select().from(invitations).where(eq(invitations.companyId, acme));
    expect(rows).toHaveLength(1);
    expect(rows[0]!.tokenHash).toBe(hashToken(token));
    expect(rows[0]!.tokenHash).not.toBe(token);
  });
  it("rejects acceptance by a different email without consuming the token", async () => {
    await expect(acceptInvitation(dave, token)).rejects.toBeInstanceOf(InvalidInvitationError);
    expect(await acceptInvitation(carol, token)).toBe(acme);
  });
  it("is single-use", async () => {
    await expect(acceptInvitation(carol, token)).rejects.toBeInstanceOf(InvalidInvitationError);
  });
  it("rejects expired invitations", async () => {
    const { token: t } = await createInvitation(alice, acme, { email: email("dave"), role: "WORKER" });
    await db.update(invitations).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(invitations.tokenHash, hashToken(t)));
    await expect(acceptInvitation(dave, t)).rejects.toBeInstanceOf(InvalidInvitationError);
  });
  it("rejects invitations for existing members", async () => {
    await expect(createInvitation(alice, acme, { email: email("carol"), role: "WORKER" })).rejects.toBeInstanceOf(ConflictError);
  });
  it("enforces roles on the server: a plain member cannot invite or deactivate", async () => {
    await expect(createInvitation(carol, acme, { email: email("dave"), role: "WORKER" })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(deactivateMember(carol, acme, alice)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(requireCapability(carol, acme, "members:view")).resolves.toBeTruthy();
  });
  it("cannot deactivate owners or yourself", async () => {
    await expect(deactivateMember(alice, acme, alice)).rejects.toBeInstanceOf(ForbiddenError);
  });
  it("deactivated members lose access immediately", async () => {
    await deactivateMember(alice, acme, carol);
    await expect(requireMembership(carol, acme)).rejects.toBeInstanceOf(NotFoundError);
    await expect(listMembers(carol, acme)).rejects.toBeInstanceOf(NotFoundError);
  });
});
