import { z } from "zod";

export const PASSWORD_MIN_LENGTH = 12;

type PasswordRule = { message: string; test: (password: string) => boolean };

export const passwordRules: readonly PasswordRule[] = [
  {
    message: `Password must be at least ${PASSWORD_MIN_LENGTH} characters`,
    test: (password) => password.length >= PASSWORD_MIN_LENGTH,
  },
  { message: "Password must include an uppercase letter", test: (password) => /\p{Lu}/u.test(password) },
  { message: "Password must include a lowercase letter", test: (password) => /\p{Ll}/u.test(password) },
  { message: "Password must include a digit", test: (password) => /\p{Nd}/u.test(password) },
  {
    message: "Password must include a symbol",
    test: (password) => /[^\p{L}\p{Nd}\s]/u.test(password),
  },
];

export function passwordRuleFailures(password: string): string[] {
  return passwordRules.filter((rule) => !rule.test(password)).map((rule) => rule.message);
}

export const passwordSchema = z.string().superRefine((password, ctx) => {
  for (const message of passwordRuleFailures(password)) ctx.addIssue({ code: "custom", message });
});
