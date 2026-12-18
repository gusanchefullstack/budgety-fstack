import "server-only";
import { Document, Page, StyleSheet, Text, View, type DocumentProps } from "@react-pdf/renderer";
import type { ReactElement } from "react";
import type { PdfChart, PdfModel, PdfTable } from "@/lib/domain/reportPdf";

// AC-22.2 (D-110): the report as a PDF: title, budget, range, generation date, totals, a simple bar chart
// (plain boxes, like the screen's bars) and the same tables.
const ink = "#191919";
const muted = "#666666";
const line = "#dddddd";

const s = StyleSheet.create({
  page: { padding: 36, fontSize: 9, color: ink, fontFamily: "Helvetica" },
  brand: { fontSize: 9, color: "#00957a", fontFamily: "Helvetica-Bold", marginBottom: 6 },
  title: { fontSize: 18, fontFamily: "Helvetica-Bold" },
  subtitle: { fontSize: 10, color: muted, marginTop: 4 },
  generated: { fontSize: 8, color: muted, marginTop: 2 },
  totals: { flexDirection: "row", flexWrap: "wrap", marginTop: 16, gap: 8 },
  tile: { borderWidth: 1, borderColor: line, borderRadius: 4, padding: 8, width: "23.5%" },
  tileLabel: { fontSize: 8, color: muted },
  tileValue: { fontSize: 12, fontFamily: "Helvetica-Bold", marginTop: 2 },
  h2: { fontSize: 11, fontFamily: "Helvetica-Bold", marginTop: 18, marginBottom: 6 },
  legend: { flexDirection: "row", gap: 12, marginBottom: 6 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 4, fontSize: 8, color: muted },
  swatch: { width: 8, height: 8, borderRadius: 2 },
  barRow: { flexDirection: "row", alignItems: "center", marginBottom: 4 },
  barLabel: { width: 110, fontSize: 8, color: muted, paddingRight: 6, textAlign: "right" },
  barTrack: { flex: 1, gap: 1 },
  bar: { height: 5, borderTopRightRadius: 2, borderBottomRightRadius: 2 },
  table: { borderTopWidth: 1, borderColor: line },
  tr: { flexDirection: "row", borderBottomWidth: 1, borderColor: line, paddingVertical: 4 },
  th: { fontSize: 8, color: muted, paddingHorizontal: 3 },
  td: { fontSize: 8.5, paddingHorizontal: 3 },
  bold: { fontFamily: "Helvetica-Bold" },
  empty: { marginTop: 30, fontSize: 12, textAlign: "center", color: muted },
  footer: {
    position: "absolute",
    bottom: 20,
    left: 36,
    right: 36,
    fontSize: 7,
    color: muted,
    flexDirection: "row",
    justifyContent: "space-between",
  },
});

function Chart({ chart }: { chart: PdfChart }): ReactElement {
  const max = Math.max(...chart.rows.flatMap((r) => r.values), 0) || 1;
  return (
    <View wrap={false}>
      <Text style={s.h2}>{chart.title}</Text>
      {chart.series.length > 1 ? (
        <View style={s.legend}>
          {chart.series.map((series) => (
            <View key={series.label} style={s.legendItem}>
              <View style={[s.swatch, { backgroundColor: series.color }]} />
              <Text>{series.label}</Text>
            </View>
          ))}
        </View>
      ) : null}
      {chart.rows.map((row) => (
        <View key={row.label} style={s.barRow}>
          <Text style={s.barLabel}>{row.label}</Text>
          <View style={s.barTrack}>
            {row.values.map((value, i) => (
              <View
                key={i}
                style={[
                  s.bar,
                  {
                    width: value > 0 ? `${Math.max(0.5, (value / max) * 100)}%` : 0,
                    backgroundColor: chart.series[i]?.color ?? ink,
                  },
                ]}
              />
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}

function Table({ table }: { table: PdfTable }): ReactElement {
  const first = table.columns.length > 4 ? 2 : 2.4;
  const width = (i: number) => ({ flex: i === 0 ? first : 1 });
  return (
    <View>
      {table.title ? <Text style={s.h2}>{table.title}</Text> : null}
      <View style={s.table}>
        <View style={s.tr} fixed>
          {table.columns.map((c, i) => (
            <Text key={c.label} style={[s.th, width(i), c.numeric ? { textAlign: "right" } : {}]}>
              {c.label}
            </Text>
          ))}
        </View>
        {table.rows.map((row, r) => (
          <View key={r} style={s.tr} wrap={false}>
            {row.map((cell, i) => (
              <Text
                key={i}
                style={[
                  s.td,
                  width(i),
                  table.columns[i]?.numeric ? { textAlign: "right" } : {},
                  table.boldRows?.includes(r) ? s.bold : {},
                ]}
              >
                {cell}
              </Text>
            ))}
          </View>
        ))}
      </View>
    </View>
  );
}

// A plain function (no hooks), so renderToBuffer gets the <Document> element itself.
export function reportDocument(model: PdfModel): ReactElement<DocumentProps> {
  return (
    <Document title={`${model.title} - Budgety`} author="Budgety" creator="Budgety">
      <Page size="A4" style={s.page}>
        <Text style={s.brand}>Budgety</Text>
        <Text style={s.title}>{model.title}</Text>
        <Text style={s.subtitle}>{model.subtitle}</Text>
        <Text style={s.generated}>{model.generated}</Text>
        {model.empty ? (
          <Text style={s.empty}>No data for this period</Text>
        ) : (
          <>
            <View style={s.totals}>
              {model.totals.map((t) => (
                <View key={t.label} style={s.tile}>
                  <Text style={s.tileLabel}>{t.label}</Text>
                  <Text style={s.tileValue}>{t.value}</Text>
                </View>
              ))}
            </View>
            {model.chart ? <Chart chart={model.chart} /> : null}
            {model.tables.map((table, i) => (
              <Table key={i} table={table} />
            ))}
          </>
        )}
        <View style={s.footer} fixed>
          <Text>{model.title}</Text>
          <Text render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}
