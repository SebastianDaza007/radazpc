import assert from "node:assert/strict";
import { googleServiceAccountConfigured } from "../src/lib/google-auth.ts";
import { readSheetBatchRowsAuth, readSheetCsv, readSheetTabs, readSheetTabsAuth } from "../src/lib/sheets.ts";
import { parsePricesCsv } from "../src/lib/prices.parse.ts";
import { GROUP_META } from "../src/lib/services.fallback.ts";
import { buildIndicators, collectTabs, mergeTabs, parseJobRows, resolveTabs } from "../src/lib/indicators.parse.ts";

const { PRICES_SHEET_ID, PRICES_SHEET_GID, INDICATORS_SHEET_ID } = process.env;
assert.ok(PRICES_SHEET_ID && PRICES_SHEET_GID && INDICATORS_SHEET_ID, "Configurar las dos fuentes en .env.local");
const catalog = parsePricesCsv(await readSheetCsv(PRICES_SHEET_ID, PRICES_SHEET_GID), GROUP_META);
const items = catalog.groups.flatMap((group) => group.items);
assert.ok(items.length > 0);
assert.equal(new Set(items.map((item) => item.id)).size, items.length);
console.log(`Precios reales: ${catalog.groups.length} grupos, ${items.length} servicios; CSV leído sin respaldo.`);

const expected = resolveTabs(process.env.INDICATORS_SHEET_TABS, new Date());
const useServiceAccount = googleServiceAccountConfigured();
let monthlyCount = 0;
let jobs;

if (useServiceAccount) {
  const available = new Set((await readSheetTabsAuth(INDICATORS_SHEET_ID)).map((tab) => tab.name));
  const existing = expected.filter((name) => available.has(name));
  assert.ok(existing.length > 0);
  const tables = await readSheetBatchRowsAuth(INDICATORS_SHEET_ID, existing);
  assert.equal(tables.length, existing.length, "Todas las pestañas mensuales deben poder leerse");
  monthlyCount = existing.length;
  jobs = mergeTabs(tables.map((rows) => parseJobRows(rows)));
} else {
  const available = await readSheetTabs(INDICATORS_SHEET_ID);
  const monthly = expected.flatMap((name) => available.filter((tab) => tab.name === name));
  assert.ok(monthly.length > 0);
  const parsed = await collectTabs(async (gid) => readSheetCsv(INDICATORS_SHEET_ID, gid), monthly.map((tab) => tab.gid));
  assert.equal(parsed.length, monthly.length, "Todas las pestañas mensuales deben poder leerse");
  monthlyCount = monthly.length;
  jobs = mergeTabs(parsed);
}

assert.ok(jobs.length > 0);
const data = buildIndicators(jobs);
assert.ok(data.summaries.todas.completedJobs > 0);
const mode = useServiceAccount ? "API v4 / Service Account" : "enlace público";
console.log(`Indicadores reales (${mode}): ${monthlyCount} pestañas, ${jobs.length} trabajos, ${Object.keys(data.summaries.todas.perMonth).length} meses con datos. Solo se entregan agregados.`);
