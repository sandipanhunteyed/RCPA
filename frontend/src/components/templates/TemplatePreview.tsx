import { DynamicSurveyForm } from "@/components/survey/DynamicSurveyForm";
import type { TemplateField } from "@/types/template";

export function TemplatePreview({ fields }: { fields: TemplateField[] }) {
  return <DynamicSurveyForm fields={fields} locked onSave={async () => undefined} />;
}
