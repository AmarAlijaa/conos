export const EXPENSE_CATEGORY_LABEL = {
  MATERIALS: "Materials", LABOR: "Labor", EQUIPMENT: "Equipment", SUBCONTRACTOR: "Subcontractor",
  TRANSPORT: "Transport", PERMITS: "Permits & fees", OTHER: "Other",
} as const;
export type ExpenseCategoryKey = keyof typeof EXPENSE_CATEGORY_LABEL;
