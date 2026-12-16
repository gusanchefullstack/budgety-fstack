export const AUTH_MESSAGES = {
  duplicateEmail: "An account with this email already exists",
  invalidCredentials: "Email or password is incorrect",
  invalidResetLink: "This reset link is invalid or has expired. Request a new one.",
  wrongCurrentPassword: "Your current password is incorrect",
  samePassword: "Your new password must be different from your current one",
  resetSent:
    "If an account exists for that email, we sent a link to reset your password. It expires in 1 hour.",
  tooManyAttempts: "Too many attempts. Wait a few seconds and try again.",
  generic: "Something went wrong. Try again",
} as const;

export type AuthFlow = "signUp" | "signIn" | "reset" | "changePassword";
export type AuthErrorKind = "duplicateEmail" | "badCredentials" | "badToken" | "rateLimited" | "other";
export type AuthErrorInput = { code?: string; status?: number; message?: string } | null | undefined;

// The Neon Auth server SDK rewrites Better Auth codes (USER_ALREADY_EXISTS → user_already_exists, or a generic
// validation_failed for unmapped ones), so the kind is derived from the code, the status and the message together.
export function classifyAuthError(error: AuthErrorInput): AuthErrorKind {
  const code = (error?.code ?? "").toUpperCase();
  const message = (error?.message ?? "").toLowerCase();
  if (error?.status === 429 || code.includes("RATE_LIMIT") || code === "TOO_MANY_REQUESTS")
    return "rateLimited";
  if (code.startsWith("USER_ALREADY_EXISTS") || code === "EMAIL_EXISTS" || message.includes("already exists"))
    return "duplicateEmail";
  if (
    code === "INVALID_TOKEN" ||
    code === "BAD_JWT" ||
    code === "TOKEN_EXPIRED" ||
    message.includes("invalid token")
  )
    return "badToken";
  if (["INVALID_CREDENTIALS", "INVALID_PASSWORD", "INVALID_EMAIL_OR_PASSWORD"].includes(code))
    return "badCredentials";
  return "other";
}

export function authErrorMessage(error: AuthErrorInput, flow: AuthFlow): string {
  const kind = classifyAuthError(error);
  if (kind === "rateLimited") return AUTH_MESSAGES.tooManyAttempts;
  if (flow === "signIn") return AUTH_MESSAGES.invalidCredentials;
  if (flow === "signUp" && kind === "duplicateEmail") return AUTH_MESSAGES.duplicateEmail;
  if (flow === "reset" && kind === "badToken") return AUTH_MESSAGES.invalidResetLink;
  if (flow === "changePassword" && kind === "badCredentials") return AUTH_MESSAGES.wrongCurrentPassword;
  return AUTH_MESSAGES.generic;
}
