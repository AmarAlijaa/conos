import { sql } from "drizzle-orm";
import {
  check, date, foreignKey, index, uniqueIndex, jsonb, numeric, pgEnum, pgTable, char, text, timestamp, unique, uuid,
} from "drizzle-orm/pg-core";

export const roleEnum = pgEnum("role", ["OWNER", "MANAGER", "SUPERVISOR", "WORKER"]);
export const projectStatusEnum = pgEnum("project_status", ["PLANNED", "ACTIVE", "ON_HOLD", "COMPLETED", "ARCHIVED"]);
export const taskStatusEnum = pgEnum("task_status", ["TODO", "IN_PROGRESS", "BLOCKED", "DONE"]);
export const taskPriorityEnum = pgEnum("task_priority", ["LOW", "NORMAL", "HIGH", "URGENT"]);
export const expenseCategoryEnum = pgEnum("expense_category", ["MATERIALS", "LABOR", "EQUIPMENT", "SUBCONTRACTOR", "TRANSPORT", "PERMITS", "OTHER"]);
export const joinRequestStatusEnum = pgEnum("join_request_status", ["PENDING", "APPROVED", "REJECTED"]);
export const membershipStatusEnum = pgEnum("membership_status", ["ACTIVE", "DEACTIVATED"]);

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date());

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const companies = pgTable("companies", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  timezone: text("timezone").notNull().default("Europe/Skopje"),
  defaultCurrency: char("default_currency", { length: 3 }).notNull().default("EUR"),
  /** Shareable code employees use to ask to join. NULL = disabled. Joining still needs manager approval. */
  joinCode: text("join_code").unique(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const memberships = pgTable(
  "memberships",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id").notNull().references(() => companies.id, { onDelete: "cascade" }),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    role: roleEnum("role").notNull(),
    status: membershipStatusEnum("status").notNull().default("ACTIVE"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [unique("memberships_company_user_uq").on(t.companyId, t.userId), index("memberships_user_idx").on(t.userId)],
);

export const invitations = pgTable(
  "invitations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id").notNull().references(() => companies.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    role: roleEnum("role").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    invitedBy: uuid("invited_by").notNull().references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [index("invitations_company_idx").on(t.companyId), index("invitations_email_idx").on(t.email)],
);

export const activityEvents = pgTable(
  "activity_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id").notNull().references(() => companies.id, { onDelete: "cascade" }),
    actorId: uuid("actor_id").references(() => users.id, { onDelete: "set null" }),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id").notNull(),
    action: text("action").notNull(),
    metadata: jsonb("metadata"),
    createdAt: createdAt(),
  },
  (t) => [index("activity_company_created_idx").on(t.companyId, t.createdAt)],
);

export type Role = (typeof roleEnum.enumValues)[number];

export const projects = pgTable(
  "projects",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id").notNull().references(() => companies.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    code: text("code"),
    clientName: text("client_name"),
    location: text("location"),
    description: text("description"),
    status: projectStatusEnum("status").notNull().default("PLANNED"),
    statusBeforeArchive: projectStatusEnum("status_before_archive"),
    startDate: date("start_date", { mode: "string" }),
    targetEndDate: date("target_end_date", { mode: "string" }),
    managerId: uuid("manager_id").references(() => users.id, { onDelete: "set null" }),
    // Fixed-precision decimal, surfaced as a string; never converted to a float.
    budget: numeric("budget", { precision: 14, scale: 2 }),
    currency: char("currency", { length: 3 }),
    createdBy: uuid("created_by").notNull().references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("projects_company_code_uq").on(t.companyId, t.code),
    unique("projects_company_id_uq").on(t.companyId, t.id), // target for composite tenant FKs
    index("projects_company_status_idx").on(t.companyId, t.status),
    index("projects_manager_idx").on(t.managerId),
    check("projects_dates_ck", sql`${t.startDate} is null or ${t.targetEndDate} is null or ${t.startDate} <= ${t.targetEndDate}`),
    check("projects_budget_ck", sql`${t.budget} is null or (${t.currency} is not null and ${t.budget} >= 0)`),
  ],
);

export const tasks = pgTable(
  "tasks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id").notNull().references(() => companies.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").notNull(),
    title: text("title").notNull(),
    description: text("description"),
    status: taskStatusEnum("status").notNull().default("TODO"),
    priority: taskPriorityEnum("priority").notNull().default("NORMAL"),
    assigneeId: uuid("assignee_id").references(() => users.id, { onDelete: "set null" }),
    creatorId: uuid("creator_id").notNull().references(() => users.id),
    startDate: date("start_date", { mode: "string" }),
    dueDate: date("due_date", { mode: "string" }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    completedBy: uuid("completed_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    // A task can only point at a project of the SAME company, enforced by the database itself.
    foreignKey({ columns: [t.companyId, t.projectId], foreignColumns: [projects.companyId, projects.id], name: "tasks_company_project_fk" }).onDelete("cascade"),
    unique("tasks_company_id_uq").on(t.companyId, t.id),
    index("tasks_company_assignee_status_idx").on(t.companyId, t.assigneeId, t.status),
    index("tasks_company_project_status_idx").on(t.companyId, t.projectId, t.status),
    index("tasks_company_due_idx").on(t.companyId, t.dueDate),
    check("tasks_dates_ck", sql`${t.startDate} is null or ${t.dueDate} is null or ${t.startDate} <= ${t.dueDate}`),
    check("tasks_completed_ck", sql`(${t.status} = 'DONE') = (${t.completedAt} is not null)`),
  ],
);

export const taskComments = pgTable(
  "task_comments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id").notNull().references(() => companies.id, { onDelete: "cascade" }),
    taskId: uuid("task_id").notNull(),
    authorId: uuid("author_id").notNull().references(() => users.id),
    body: text("body").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({ columns: [t.companyId, t.taskId], foreignColumns: [tasks.companyId, tasks.id], name: "task_comments_company_task_fk" }).onDelete("cascade"),
    index("task_comments_task_created_idx").on(t.taskId, t.createdAt),
  ],
);

export const expenses = pgTable(
  "expenses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id").notNull().references(() => companies.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").notNull(),
    // Fixed-precision decimal surfaced as a string; never converted to a float. Currency is kept as entered.
    amount: numeric("amount", { precision: 14, scale: 2 }).notNull(),
    currency: char("currency", { length: 3 }).notNull(),
    category: expenseCategoryEnum("category").notNull(),
    transactionDate: date("transaction_date", { mode: "string" }).notNull(),
    vendor: text("vendor"),
    description: text("description"),
    referenceNumber: text("reference_number"),
    createdBy: uuid("created_by").notNull().references(() => users.id),
    // Expenses are voided, never deleted, so totals stay explainable.
    voidedAt: timestamp("voided_at", { withTimezone: true }),
    voidedBy: uuid("voided_by").references(() => users.id, { onDelete: "set null" }),
    voidReason: text("void_reason"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    foreignKey({ columns: [t.companyId, t.projectId], foreignColumns: [projects.companyId, projects.id], name: "expenses_company_project_fk" }).onDelete("cascade"),
    unique("expenses_company_id_uq").on(t.companyId, t.id),
    index("expenses_company_project_date_idx").on(t.companyId, t.projectId, t.transactionDate),
    index("expenses_company_date_idx").on(t.companyId, t.transactionDate),
    check("expenses_amount_ck", sql`${t.amount} > 0`),
    check("expenses_void_ck", sql`(${t.voidedAt} is null) = (${t.voidReason} is null)`),
  ],
);

export const passwordResets = pgTable(
  "password_resets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("password_resets_user_idx").on(t.userId)],
);

/** Roster of people working on a project. Informational: visibility and edit rights still follow roles and the named manager. */
export const projectMembers = pgTable(
  "project_members",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id").notNull().references(() => companies.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").notNull(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    addedBy: uuid("added_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({ columns: [t.companyId, t.projectId], foreignColumns: [projects.companyId, projects.id], name: "project_members_company_project_fk" }).onDelete("cascade"),
    unique("project_members_project_user_uq").on(t.projectId, t.userId),
    index("project_members_user_idx").on(t.userId),
  ],
);

export const joinRequests = pgTable(
  "join_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id").notNull().references(() => companies.id, { onDelete: "cascade" }),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    status: joinRequestStatusEnum("status").notNull().default("PENDING"),
    role: roleEnum("role"), // set by the approver; never chosen by the requester
    decidedBy: uuid("decided_by").references(() => users.id, { onDelete: "set null" }),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index("join_requests_company_status_idx").on(t.companyId, t.status),
    index("join_requests_user_idx").on(t.userId),
    uniqueIndex("join_requests_one_pending_uq").on(t.companyId, t.userId).where(sql`${t.status} = 'PENDING'`),
  ],
);
