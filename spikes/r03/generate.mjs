// R-03 spike (D-101): synthetic bank statements with known answers. Three layouts that hit the usual
// traps: debit/credit columns and a running balance (A), a card statement whose dates have no year and
// cross New Year, with "CR" credits (B), and a 3-page European statement with comma decimals, signed
// amounts and carry-over lines that are not transactions (C). Each one is written as PDF and CSV, plus
// <name>.answers.json. Run: node spikes/r03/generate.mjs
import { writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";

const out = new URL("./fixtures/", import.meta.url);
let seed = 20270217;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 2 ** 32), seed / 2 ** 32);
const pick = (a) => a[Math.floor(rnd() * a.length)];
const cents = (min, max) => Math.round((min + rnd() * (max - min)) * 100);
const iso = (d) => d.toISOString().slice(0, 10);
const addDays = (d, n) => new Date(d.getTime() + n * 86400000);

const US_OUT = [
  ["POS PURCHASE STARBUCKS #10482 SEATTLE WA", "Starbucks", 4, 14],
  ["POS PURCHASE WHOLE FOODS MKT #233 BELLEVUE WA", "Whole Foods Market", 30, 160],
  ["ACH DEBIT PUGET SOUND ENERGY AUTOPAY", "Puget Sound Energy", 60, 140],
  ["CHECKCARD 0212 SHELL OIL 57442 REDMOND WA", "Shell", 35, 75],
  ["ZELLE TO JORDAN LEE REF 8841", "Jordan Lee", 20, 120],
  ["ONLINE PMT COMCAST XFINITY 8155", "Comcast Xfinity", 70, 95],
  ["POS PURCHASE TARGET T-1427 KIRKLAND WA", "Target", 15, 120],
  ["ATM WITHDRAWAL 1200 MAIN ST", null, 40, 200],
];
const US_IN = [
  ["ACH DEPOSIT ACME CORP PAYROLL PPD", "Acme Corp", 2100, 2400],
  ["ZELLE FROM MARIA GOMEZ RENT SHARE", "Maria Gomez", 600, 650],
  ["INTEREST PAYMENT", null, 0.1, 3],
];
const CARD = [
  ["AMAZON MKTPLACE PMTS AMZN.COM/BILL WA", "Amazon", 12, 140],
  ["NETFLIX.COM 866-579-7172 CA", "Netflix", 15.49, 15.49],
  ["UBER *TRIP HELP.UBER.COM CA", "Uber", 9, 45],
  ["TRADER JOE'S #131 SEATTLE WA", "Trader Joe's", 25, 110],
  ["SQ *BLUE BOTTLE COFFEE OAKLAND CA", "Blue Bottle Coffee", 5, 18],
  ["DELTA AIR 0062391840215 ATLANTA GA", "Delta Air Lines", 180, 520],
  ["CHIPOTLE 2214 SEATTLE WA", "Chipotle", 11, 28],
];
const EU = [
  ["COMPRA TARJ. MERCADONA VALENCIA", "Mercadona", 18, 95],
  ["RECIBO IBERDROLA CLIENTES SAU", "Iberdrola", 45, 110],
  ["COMPRA TARJ. CAFETERIA LA PLAZA", "Cafeteria La Plaza", 2.5, 12],
  ["BIZUM ENVIADO A LUCIA MARTIN", "Lucia Martin", 10, 60],
  ["RECIBO MOVISTAR TELEFONICA", "Movistar", 30, 55],
  ["COMPRA TARJ. RENFE VIAJEROS", "Renfe", 12, 75],
  ["COMPRA TARJ. FARMACIA SOLER", "Farmacia Soler", 4, 30],
  ["RETIRADA CAJERO OFICINA 0045", null, 20, 150],
];
const EU_IN = [
  ["TRANSFERENCIA RECIBIDA NOMINA TECNOLOGIAS LEVANTE SL", "Tecnologias Levante SL", 2200, 2300],
  ["BIZUM RECIBIDO DE PABLO RUIZ", "Pablo Ruiz", 15, 80],
];

function rows(start, days, n, outs, ins, inEvery) {
  const list = [];
  for (let i = 0; i < n; i++) {
    const date = addDays(start, Math.floor((i / n) * days + rnd() * (days / n)));
    const incoming = i % inEvery === inEvery - 1;
    const [desc, cp, lo, hi] = pick(incoming ? ins : outs);
    const amount = cents(lo, hi) * (incoming ? 1 : -1);
    list.push({ date: iso(date), description: desc, counterparty: cp, amount });
  }
  return list.sort((a, b) => a.date.localeCompare(b.date));
}
const money = (c) => (Math.abs(c) / 100).toFixed(2);
const usMoney = (c) => (Math.abs(c) / 100).toLocaleString("en-US", { minimumFractionDigits: 2 });
const euMoney = (c) =>
  (c < 0 ? "-" : "") + (Math.abs(c) / 100).toLocaleString("de-DE", { minimumFractionDigits: 2 });
const answers = (account, period, opening, list) => ({
  account,
  period,
  openingBalance: opening / 100,
  closingBalance: (opening + list.reduce((s, r) => s + r.amount, 0)) / 100,
  transactions: list.map((r) => ({ ...r, amount: r.amount / 100 })),
});
const css = `body{font:11px Helvetica,Arial,sans-serif;margin:28px;color:#222}h1{font-size:18px;margin:0}
table{width:100%;border-collapse:collapse;margin-top:12px}th,td{padding:3px 5px;border-bottom:1px solid #ddd;text-align:left}
td.n,th.n{text-align:right}.meta{display:flex;justify-content:space-between;margin-top:8px}.page{page-break-after:always}
.foot{margin-top:10px;font-size:9px;color:#777}`;

// A — US checking, MM/DD/YYYY, withdrawals and deposits in separate columns, running balance.
function layoutA() {
  const list = rows(new Date("2027-02-01"), 28, 32, US_OUT, US_IN, 8);
  const opening = 324817;
  let bal = opening;
  const tr = list
    .map((r) => {
      bal += r.amount;
      const [y, m, d] = r.date.split("-");
      return `<tr><td>${m}/${d}/${y}</td><td>${r.description}</td><td class=n>${r.amount < 0 ? usMoney(r.amount) : ""}</td><td class=n>${r.amount > 0 ? usMoney(r.amount) : ""}</td><td class=n>${usMoney(bal)}</td></tr>`;
    })
    .join("");
  const html = `<style>${css}</style><h1>Northwind Bank</h1><div>Everyday Checking — Alex Sample</div>
<div class=meta><span>Account number: ****4821</span><span>Statement period: 02/01/2027 – 02/28/2027</span></div>
<div class=meta><span>Beginning balance: $${usMoney(opening)}</span><span>Ending balance: $${usMoney(bal)}</span></div>
<table><tr><th>Date</th><th>Description</th><th class=n>Withdrawals</th><th class=n>Deposits</th><th class=n>Balance</th></tr>${tr}</table>
<div class=foot>Member FDIC. Questions? Call 1-800-555-0100.</div>`;
  const csv = ["Date,Description,Withdrawals,Deposits,Balance"];
  bal = opening;
  for (const r of list) {
    bal += r.amount;
    const [y, m, d] = r.date.split("-");
    csv.push(
      `${m}/${d}/${y},"${r.description}",${r.amount < 0 ? money(r.amount) : ""},${r.amount > 0 ? money(r.amount) : ""},${(bal / 100).toFixed(2)}`,
    );
  }
  const account = { institution: "Northwind Bank", last4: "4821", currency: "USD", kind: "checking" };
  return {
    name: "a-us-checking",
    html,
    csv: csv.join("\n"),
    answers: answers(account, { from: "2027-02-01", to: "2027-02-28" }, opening, list),
  };
}

// B — credit card, "Dec 18" dates with no year across New Year, charges positive, payments "CR".
function layoutB() {
  const list = rows(new Date("2026-12-15"), 30, 24, CARD, [["PAYMENT THANK YOU", null, 900, 900]], 24);
  const mon = (s) =>
    new Date(s + "T00:00:00Z").toLocaleString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  const tr = list
    .map(
      (r) =>
        `<tr><td>${mon(r.date)}</td><td>${mon(iso(addDays(new Date(r.date), 1)))}</td><td>${r.description}</td><td class=n>${usMoney(r.amount)}${r.amount > 0 ? " CR" : ""}</td></tr>`,
    )
    .join("");
  const spent = -list.reduce((s, r) => s + r.amount, 0);
  const previous = 84210;
  const html = `<style>${css}</style><h1>Cobalt Card</h1><div>Cobalt Rewards Visa Signature — ALEX SAMPLE</div>
<div class=meta><span>Account ending in 7730</span><span>Billing period: Dec 15, 2026 to Jan 13, 2027</span></div>
<div class=meta><span>Previous balance: $${usMoney(previous)}</span><span>New balance: $${usMoney(previous + spent)}</span><span>Minimum payment due: $35.00 by Feb 8, 2027</span></div>
<table><tr><th>Trans date</th><th>Post date</th><th>Description</th><th class=n>Amount</th></tr>${tr}</table>`;
  const csv = ["Transaction Date,Post Date,Description,Amount"];
  for (const r of list)
    csv.push(
      `${r.date},${iso(addDays(new Date(r.date), 1))},"${r.description}",${(-r.amount / 100).toFixed(2)}`,
    );
  const account = { institution: "Cobalt Card", last4: "7730", currency: "USD", kind: "credit_card" };
  // A card balance is what is owed: shown here as a negative balance from the user's side.
  return {
    name: "b-credit-card",
    html,
    csv: csv.join("\n"),
    answers: { ...answers(account, { from: "2026-12-15", to: "2027-01-13" }, -previous, list) },
  };
}

// C — EUR, DD/MM/YYYY, 1.234,56, one signed column, 3 pages with "Saldo anterior" / "Suma y sigue".
function layoutC() {
  const list = rows(new Date("2027-01-01"), 31, 78, EU, EU_IN, 13);
  const opening = 512340;
  let bal = opening;
  const pages = [list.slice(0, 27), list.slice(27, 54), list.slice(54)];
  const html =
    `<style>${css}</style>` +
    pages
      .map((p, i) => {
        const carryIn = bal;
        const tr = p
          .map((r) => {
            bal += r.amount;
            const [y, m, d] = r.date.split("-");
            return `<tr><td>${d}/${m}/${y}</td><td>${d}/${m}/${y}</td><td>${r.description}</td><td class=n>${euMoney(r.amount)}</td><td class=n>${euMoney(bal)}</td></tr>`;
          })
          .join("");
        return `<div class=page><h1>Banca Aurora</h1><div>Cuenta Corriente — ES76 2100 0418 4502 0005 1332 — Titular: ALEX SAMPLE</div>
<div class=meta><span>Extracto del 01/01/2027 al 31/01/2027</span><span>Página ${i + 1} de 3</span></div>
<table><tr><th>F. Oper.</th><th>F. Valor</th><th>Concepto</th><th class=n>Importe (EUR)</th><th class=n>Saldo</th></tr>
<tr><td></td><td></td><td>${i === 0 ? "SALDO ANTERIOR" : "SUMA ANTERIOR"}</td><td></td><td class=n>${euMoney(carryIn)}</td></tr>${tr}
<tr><td></td><td></td><td>${i < 2 ? "SUMA Y SIGUE" : "SALDO FINAL"}</td><td></td><td class=n>${euMoney(bal)}</td></tr></table>
<div class=foot>Banca Aurora S.A. — Los importes negativos son cargos en cuenta.</div></div>`;
      })
      .join("");
  const csv = ["Fecha;Fecha valor;Concepto;Importe;Saldo"];
  bal = opening;
  for (const r of list) {
    bal += r.amount;
    const [y, m, d] = r.date.split("-");
    csv.push(
      `${d}/${m}/${y};${d}/${m}/${y};${r.description};${(r.amount / 100).toFixed(2).replace(".", ",")};${(bal / 100).toFixed(2).replace(".", ",")}`,
    );
  }
  const account = { institution: "Banca Aurora", last4: "1332", currency: "EUR", kind: "checking" };
  return {
    name: "c-eu-3-pages",
    html,
    csv: csv.join("\n"),
    answers: answers(account, { from: "2027-01-01", to: "2027-01-31" }, opening, list),
  };
}

const browser = await chromium.launch();
const page = await browser.newPage();
for (const s of [layoutA(), layoutB(), layoutC()]) {
  await page.setContent(s.html);
  await page.pdf({ path: new URL(`${s.name}.pdf`, out).pathname, format: "Letter" });
  writeFileSync(new URL(`${s.name}.csv`, out), s.csv + "\n");
  writeFileSync(new URL(`${s.name}.answers.json`, out), JSON.stringify(s.answers, null, 2) + "\n");
  console.log(s.name, s.answers.transactions.length, "transactions");
}
await browser.close();
