import { cacheLife } from "next/cache";
import { googleServiceAccountConfigured } from "./google-auth.ts";
import { buildIndicators, collectTabs, mergeTabs, parseJobRows, resolveTabs } from "./indicators.parse.ts";
import { SAMPLE_JOBS } from "./indicators.sample.ts";
import type { IndicatorsData, IndicatorSource } from "./indicators.types.ts";
import { readSheetBatchRowsAuth, readSheetCsv, readSheetTabs, readSheetTabsAuth } from "./sheets.ts";

/**
 * Internal indicators. SERVER ONLY, and only after the admin login gate (see app/indicadores).
 *
 * The source is swappable (INDICATORS_SOURCE):
 *  - "sheets" (default when INDICATORS_SHEET_ID is set): reads the payments log from Google Sheets.
 *    Uses Google Sheets API v4 (Service Account) when GOOGLE_SERVICE_ACCOUNT_* are set, so the
 *    spreadsheet can be Restricted in Google Drive; otherwise falls back to link-shared CSV export.
 *  - "sample": invented data, for local development.
 * Raw rows never leave this module: callers get aggregates only. Never copy the sheet into the repo or public/.
 *
 * INDICATORS_SHEET_ID: spreadsheet id (kept out of the repo).
 * INDICATORS_SHEET_TABS: comma-separated tab names, OLDEST FIRST (rows repeated in later tabs are dropped).
 *   When unset, tabs are generated as RP-MM-AA (and RP-M-AA) from 08-24 up to the current month.
 *   Tabs that don't exist are skipped; "Trabajos" is always excluded.
 */
export function sheetsSource(sheetId: string, tabs: string[]): IndicatorSource {
  return {
    async load() {
      if (googleServiceAccountConfigured()) {
        const available = new Set((await readSheetTabsAuth(sheetId)).map((tab) => tab.name));
        const existing = tabs.filter((tab) => available.has(tab));
        if (!existing.length) throw new Error("No hay pestañas mensuales disponibles");
        const tables = await readSheetBatchRowsAuth(sheetId, existing);
        return mergeTabs(tables.map((rows) => parseJobRows(rows)));
      }
      const available = new Map((await readSheetTabs(sheetId)).map((tab) => [tab.name, tab.gid]));
      const existing = tabs.filter((tab) => available.has(tab));
      if (!existing.length) throw new Error("No hay pestañas mensuales disponibles");
      let failed = false;
      const parsed = await collectTabs(async (tab) => {
        try { return await readSheetCsv(sheetId, available.get(tab)!); }
        catch { failed = true; return null; }
      }, existing);
      if (failed) throw new Error("Lectura mensual incompleta; reintentá más tarde");
      return mergeTabs(parsed);
    },
  };
}

export const sampleSource: IndicatorSource = { async load() { return SAMPLE_JOBS; } };

function configuredSource(): IndicatorSource | null {
  if (process.env.INDICATORS_SOURCE === "sample") return sampleSource;
  const sheetId = process.env.INDICATORS_SHEET_ID;
  if (!sheetId) return null;
  return sheetsSource(sheetId, resolveTabs(process.env.INDICATORS_SHEET_TABS, new Date()));
}

async function loadCachedIndicators(): Promise<IndicatorsData> {
  "use cache";
  const source = configuredSource();
  if (!source) throw new Error("INDICATORS_UNCONFIGURED");
  const data = buildIndicators(await source.load());
  cacheLife({ stale: 0, revalidate: 900, expire: 86400 });
  return data;
}

export async function getIndicators(): Promise<IndicatorsData | null> {
  try {
    return await loadCachedIndicators();
  } catch (error) {
    if (!(error instanceof Error && error.message === "INDICATORS_UNCONFIGURED")) {
      console.error("[indicators] no se pudo leer la fuente", error instanceof Error ? error.name : "Error");
    }
    return null;
  }
}
