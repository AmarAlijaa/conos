import { eq, and } from "drizzle-orm";
import { db } from "@/db";
import { companies, memberships } from "@/db/schema";
import { companySettingsSchema, createCompanySchema } from "@/lib/validation";
import { requireCapability, requireMembership } from "../tenant";
import { recordActivity } from "./activity";

export async function createCompany(userId: string, input: unknown) {
  const { name, defaultCurrency } = createCompanySchema.parse(input);
  return db.transaction(async (tx) => {
    const [company] = await tx.insert(companies).values({ name, defaultCurrency }).returning();
    if (!company) throw new Error("Company insert failed");
    await tx.insert(memberships).values({ companyId: company.id, userId, role: "OWNER" });
    await recordActivity(tx, { companyId: company.id, actorId: userId, entityType: "company", entityId: company.id, action: "company.created" });
    return company;
  });
}

export async function listUserCompanies(userId: string) {
  return db
    .select({ id: companies.id, name: companies.name, role: memberships.role })
    .from(memberships)
    .innerJoin(companies, eq(companies.id, memberships.companyId))
    .where(and(eq(memberships.userId, userId), eq(memberships.status, "ACTIVE")));
}

export async function getCompanyForMember(userId: string, companyId: string) {
  const membership = await requireMembership(userId, companyId);
  const [company] = await db.select().from(companies).where(eq(companies.id, companyId)).limit(1);
  if (!company) throw new Error("Membership without company");
  return { company, role: membership.role };
}

/** Changing the default currency only affects new records; existing amounts keep the currency they were saved with. */
export async function updateCompanySettings(actorId: string, companyId: string, input: unknown) {
  await requireCapability(actorId, companyId, "company:manage_settings");
  const data = companySettingsSchema.parse(input);
  return db.transaction(async (tx) => {
    const [before] = await tx.select().from(companies).where(eq(companies.id, companyId)).limit(1);
    if (!before) throw new Error("Company missing");
    const [company] = await tx.update(companies).set(data).where(eq(companies.id, companyId)).returning();
    const fields = (["name", "timezone", "defaultCurrency"] as const).filter((k) => before[k] !== data[k]);
    if (fields.length) await recordActivity(tx, { companyId, actorId, entityType: "company", entityId: companyId, action: "company.updated", metadata: { fields } });
    return company;
  });
}
