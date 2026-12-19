import { renderToBuffer } from "@react-pdf/renderer";
import { captureServerEvent } from "@/lib/analytics/server";
import { loadAppUser } from "@/lib/auth/session";
import { getDb } from "@/lib/data/db";
import { reportInput } from "@/lib/data/reports";
import { todayIn } from "@/lib/domain/dates";
import { pdfFileName, reportPdfModel } from "@/lib/domain/reportPdf";
import { buildReport, isReportId, REPORTS } from "@/lib/domain/reports";
import { requestLocale } from "@/lib/i18n/locale";
import { reportDocument } from "@/lib/pdf/ReportDocument";

// AC-22.2 (D-110): the report on screen as a PDF, same filters (budget, from, to). Signed-in owner only:
// another user's budget is not found, like on the page.
export async function GET(
  request: Request,
  ctx: RouteContext<"/api/reports/[report]/pdf">,
): Promise<Response> {
  const { report: id } = await ctx.params;
  if (!isReportId(id)) return Response.json({ error: "Unknown report" }, { status: 404 });
  const appUser = await loadAppUser();
  if (!appUser) return Response.json({ error: "Sign in first" }, { status: 401 });
  const { user, profile } = appUser;
  const params = new URL(request.url).searchParams;
  const loaded = await reportInput(getDb(), user.id, todayIn(profile.timezone), {
    budget: params.get("budget") ?? undefined,
    from: params.get("from") ?? undefined,
    to: params.get("to") ?? undefined,
  });
  if (!loaded) return Response.json({ error: "Budget not found" }, { status: 404 });
  const { input } = loaded;
  const model = reportPdfModel({
    id,
    report: buildReport(id, input),
    budgetName: input.budget.name,
    currency: input.budget.baseCurrency,
    range: input.range,
    locale: await requestLocale(),
    generatedAt: new Date(),
    timeZone: profile.timezone ?? undefined,
  });
  const pdf = await renderToBuffer(reportDocument(model));
  captureServerEvent(user.id, "report_exported", { report: REPORTS[id].code }); // AC-27.1
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${pdfFileName(id, input.range)}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
