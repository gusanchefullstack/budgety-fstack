import { describe, expect, it } from "vitest";
import { AUTH_MESSAGES, authErrorMessage } from "@/lib/domain/authErrors";

describe("auth error messages", () => {
  it.each([
    { code: "USER_ALREADY_EXISTS" },
    { code: "user_already_exists" },
    { code: "validation_failed", status: 422, message: "User already exists. Use another email." },
  ])("AC-04.3 maps a duplicate email (%o) to the exact message", (error) => {
    expect(authErrorMessage(error, "signUp")).toBe("An account with this email already exists");
  });

  it.each([
    { code: "invalid_credentials", status: 401 },
    { code: "INVALID_EMAIL_OR_PASSWORD" },
    { code: "user_not_found", status: 404 },
    null,
  ])("AC-04.5 never says whether the email or the password was wrong (%o)", (error) => {
    expect(authErrorMessage(error, "signIn")).toBe("Email or password is incorrect");
  });

  it.each([
    { code: "INVALID_TOKEN" },
    { code: "bad_jwt", status: 400 },
    { code: "validation_failed", message: "Invalid token" },
  ])("maps an invalid reset token (%o) to a request-a-new-link message", (error) => {
    expect(authErrorMessage(error, "reset")).toBe(AUTH_MESSAGES.invalidResetLink);
  });

  it("tells the user to wait when the auth service rate-limits", () => {
    expect(authErrorMessage({ code: "over_request_rate_limit", status: 429 }, "signIn")).toBe(
      AUTH_MESSAGES.tooManyAttempts,
    );
    expect(authErrorMessage({ status: 429 }, "signUp")).toBe(AUTH_MESSAGES.tooManyAttempts);
  });

  it("maps a wrong current password when changing it", () => {
    expect(authErrorMessage({ code: "invalid_credentials" }, "changePassword")).toBe(
      AUTH_MESSAGES.wrongCurrentPassword,
    );
  });
});
