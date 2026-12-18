import type { ReactNode } from "react";

// Field-level errors: the alert role sits on a wrapper (ARIA doesn't allow it on a list), and the id
// is what the input's aria-describedby points at.
export function FieldErrors({ id, errors }: { id: string; errors?: string[] }): ReactNode {
  if (!errors?.length) return null;
  return (
    <div id={id} role="alert" className="text-sm text-destructive">
      {errors.length === 1 ? (
        <p>{errors[0]}</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {errors.map((error) => (
            <li key={error}>{error}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
