import "server-only";
import { Resend } from "resend";
import { isFakeMode, requireEnv } from "@/lib/integrations/mode";

type Email = { to: string; subject: string; text: string };

export async function sendEmail(email: Email): Promise<void> {
  if (isFakeMode()) return;
  const resend = new Resend(requireEnv("RESEND_API_KEY"));
  const { error } = await resend.emails.send({
    from: `Budgety <${requireEnv("EMAIL_FROM")}>`,
    to: email.to,
    subject: email.subject,
    text: email.text,
  });
  if (error) throw new Error(`[email] ${error.name}: ${error.message}`);
}
