// FormData → plain strings for the pure parsers in lib/domain/entityForms.ts (files are ignored).
export function formFields(formData: FormData, keys: readonly string[]): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const key of keys) {
    const value = formData.get(key);
    fields[key] = typeof value === "string" ? value : "";
  }
  return fields;
}

export type EntityFormState<Field extends string> = {
  errors?: Partial<Record<Field, string[]>>;
  values?: Record<string, string>;
  message?: string;
  error?: string;
};

export type DeleteState = { error?: string };
