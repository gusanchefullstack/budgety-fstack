import type { ReactNode } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";

type FormMessageProps = { message?: string; tone: "error" | "success" };

export function FormMessage({ message, tone }: FormMessageProps): ReactNode {
  if (!message) return null;
  return (
    <Alert
      data-testid="form-message"
      variant={tone === "error" ? "destructive" : "default"}
      role={tone === "error" ? "alert" : "status"}
    >
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  );
}
