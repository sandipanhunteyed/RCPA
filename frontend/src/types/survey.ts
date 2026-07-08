import type { TemplateField } from "./template";

export type EntryStatus = "draft" | "submitted" | "approved" | "rejected";

export type SurveyValue = { field_key: string; field_id?: string; value: unknown };

export type SurveyEntry = {
  id: string;
  product_id: string;
  template_id: string;
  submitted_by: string;
  status: EntryStatus;
  values: { field_key: string; value_text?: string; value_number?: string; value_json?: unknown }[];
};

export type DynamicFormProps = {
  fields: TemplateField[];
  initialValues?: Record<string, unknown>;
  locked?: boolean;
  onSave: (values: SurveyValue[], submit?: boolean) => Promise<void>;
};
