import { z } from "zod";
import { isCurrencyCode } from "./currencies";
import { INVITABLE_ROLES } from "./permissions";

export const currencySchema = z.string().trim().toUpperCase().refine(isCurrencyCode, "Choose a currency from the list");
export const emailSchema = z.string().trim().toLowerCase().email().max(254);
export const uuidSchema = z.string().uuid();

export const signUpSchema = z.object({
  name: z.string().trim().min(1, "Enter your name").max(100),
  email: emailSchema,
  password: z.string().min(10, "Use at least 10 characters").max(128),
});
/** Company owner/manager journey. There is deliberately no role field: owners are always created as OWNER. */
export const registerOwnerSchema = signUpSchema.extend({
  companyName: z.string().trim().min(2, "Enter your company name").max(120),
  defaultCurrency: currencySchema.default("EUR"),
});
/** Employee-with-invitation journey. Email and role come from the invitation, never from the form. */
export const registerInvitedSchema = z.object({
  name: z.string().trim().min(1, "Enter your name").max(100),
  password: z.string().min(10, "Use at least 10 characters").max(128),
});
/** Employee-with-company-code journey. No role field: approval decides the role. */
export const registerJoinSchema = signUpSchema.extend({ joinCode: z.string().trim().min(1, "Enter the company code").max(20) });
export const joinCodeSchema = z.string().trim().max(20);
export const decideJoinSchema = z.object({ role: z.enum(INVITABLE_ROLES).default("WORKER") });
export const signInSchema = z.object({ email: emailSchema, password: z.string().min(1).max(128) });
export const createCompanySchema = z.object({
  name: z.string().trim().min(2, "Enter a company name").max(120),
  defaultCurrency: currencySchema.default("EUR"),
});
export const inviteSchema = z.object({ email: emailSchema, role: z.enum(INVITABLE_ROLES) });

/** Only same-origin relative paths are allowed as post-login redirects. */
export function safeRedirect(path: unknown, fallback = "/"): string {
  return typeof path === "string" && /^\/(?![/\\])/.test(path) ? path : fallback;
}

// ---- Projects ----
const blank = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const optText = (max: number) => z.preprocess(blank, z.string().trim().max(max).optional());
const optDate = z.preprocess(
  blank,
  z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date")
    .refine((v) => !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().startsWith(v), "Use a valid date")
    .optional(),
);

export const PROJECT_SORTS = ["updated", "name", "due", "status"] as const;
export type ProjectSort = (typeof PROJECT_SORTS)[number];
export const PROJECT_STATUSES = ["PLANNED", "ACTIVE", "ON_HOLD", "COMPLETED"] as const; // ARCHIVED only via archive action

export const projectSchema = z
  .object({
    name: z.string().trim().min(1, "Enter a project name").max(160),
    code: optText(30),
    clientName: optText(160),
    location: optText(300),
    description: optText(5000),
    status: z.enum(PROJECT_STATUSES).default("PLANNED"),
    startDate: optDate,
    targetEndDate: optDate,
    managerId: z.preprocess(blank, z.string().uuid().optional()),
    budget: z.preprocess(blank, z.string().trim().regex(/^\d{1,12}(\.\d{1,2})?$/, "Use a positive amount with up to 2 decimals").optional()),
    currency: z.preprocess(blank, currencySchema.optional()),
    teamIds: z.array(z.string().uuid()).max(100).optional(), // undefined = leave the team untouched
  })
  .superRefine((v, ctx) => {
    if (v.startDate && v.targetEndDate && v.startDate > v.targetEndDate) {
      ctx.addIssue({ code: "custom", path: ["targetEndDate"], message: "Target end date must be on or after the start date" });
    }
  });
export type ProjectInput = z.infer<typeof projectSchema>;

// ---- Tasks ----
export const TASK_STATUSES = ["TODO", "IN_PROGRESS", "BLOCKED", "DONE"] as const;
export const TASK_PRIORITIES = ["LOW", "NORMAL", "HIGH", "URGENT"] as const;

export const taskSchema = z
  .object({
    title: z.string().trim().min(1, "Enter a task title").max(200),
    description: optText(5000),
    priority: z.enum(TASK_PRIORITIES).default("NORMAL"),
    assigneeId: z.preprocess(blank, z.string().uuid().optional()),
    startDate: optDate,
    dueDate: optDate,
  })
  .superRefine((v, ctx) => {
    if (v.startDate && v.dueDate && v.startDate > v.dueDate) {
      ctx.addIssue({ code: "custom", path: ["dueDate"], message: "Due date must be on or after the start date" });
    }
  });
export type TaskInput = z.infer<typeof taskSchema>;
export const taskStatusSchema = z.enum(TASK_STATUSES);
export const commentSchema = z.object({ body: z.string().trim().min(1, "Write a comment").max(2000) });

// ---- Expenses ----
export const EXPENSE_CATEGORIES = ["MATERIALS", "LABOR", "EQUIPMENT", "SUBCONTRACTOR", "TRANSPORT", "PERMITS", "OTHER"] as const;
export const moneySchema = z
  .string({ required_error: "Enter an amount" })
  .trim()
  .regex(/^\d{1,12}(\.\d{1,2})?$/, "Use a positive amount with up to 2 decimals")
  .refine((v) => Number(v) > 0, "Amount must be greater than zero");
export const expenseSchema = z.object({
  amount: moneySchema,
  currency: currencySchema,
  category: z.enum(EXPENSE_CATEGORIES, { errorMap: () => ({ message: "Choose a category" }) }),
  transactionDate: z.preprocess(
    blank,
    z.string({ required_error: "Enter the date" })
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date")
      .refine((v) => new Date(`${v}T00:00:00Z`).toISOString().startsWith(v), "Use a valid date"),
  ),
  vendor: optText(160),
  description: optText(2000),
  referenceNumber: optText(80),
});
export type ExpenseInput = z.infer<typeof expenseSchema>;
export const voidReasonSchema = z.string().trim().min(3, "Give a short reason").max(500);

// ---- Company settings & account ----
export const timeZoneSchema = z.string().trim().refine((tz) => {
  try { new Intl.DateTimeFormat("en", { timeZone: tz }); return true; } catch { return false; }
}, "Choose a valid time zone");
export const companySettingsSchema = z.object({
  name: z.string().trim().min(2, "Enter a company name").max(120),
  timezone: timeZoneSchema,
  defaultCurrency: currencySchema,
});
export const profileSchema = z.object({ name: z.string().trim().min(1, "Enter your name").max(100) });
export const newPasswordSchema = z.string().min(10, "Use at least 10 characters").max(128);
export const changePasswordSchema = z.object({ currentPassword: z.string().min(1, "Enter your current password").max(128), newPassword: newPasswordSchema });
export const forgotPasswordSchema = z.object({ email: emailSchema });
