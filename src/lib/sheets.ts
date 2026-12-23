import { getGoogleAccessToken } from "./google-auth.ts";

/** Google CSV exports preserve mixed text/numeric columns (gviz silently drops some values). */
export function sheetCsvUrl(sheetId: string, gid: string): string {
  return `https://docs.google.com/spreadsheets/d/${encodeURIComponent(sheetId)}/export?format=csv&gid=${encodeURIComponent(gid)}`;
}

export type SheetTab = { name: string; gid: string };

/** Safely quotes a sheet tab name for Google Sheets API v4 A1 range notation. */
export function quoteSheetRange(tabName: string): string {
  return `'${tabName.replace(/'/g, "''")}'`;
}

/** Read tab metadata via Google Sheets API v4 using a Service Account (works on Restricted sheets). */
export async function readSheetTabsAuth(sheetId: string): Promise<SheetTab[]> {
  const token = await getGoogleAccessToken();
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(sheetId)}?fields=sheets(properties(sheetId,title))`;
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(15000),
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`Google Sheets API HTTP ${response.status}`);
  const data = (await response.json()) as {
    sheets?: { properties?: { sheetId?: number; title?: string } }[];
  };
  const tabs: SheetTab[] = (data.sheets ?? [])
    .map((sheet) => sheet.properties)
    .filter((props): props is { sheetId: number; title: string } => typeof props?.title === "string" && props.sheetId !== undefined)
    .map((props) => ({ name: props.title, gid: String(props.sheetId) }));
  if (!tabs.length) throw new Error("No se pudieron identificar las pestañas de la planilla");
  return tabs;
}

/**
 * Reads formatted cell values for multiple tabs via Google Sheets API v4 batchGet.
 * Fails closed if the API does not return one valueRange per requested tab.
 */
export async function readSheetBatchRowsAuth(sheetId: string, tabNames: string[]): Promise<string[][][]> {
  if (tabNames.length === 0) return [];
  const token = await getGoogleAccessToken();
  const chunkSize = 25;
  const allTables: string[][][] = [];

  for (let i = 0; i < tabNames.length; i += chunkSize) {
    const chunk = tabNames.slice(i, i + chunkSize);
    const params = new URLSearchParams({ valueRenderOption: "FORMATTED_VALUE" });
    for (const name of chunk) params.append("ranges", quoteSheetRange(name));
    const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(sheetId)}/values:batchGet?${params.toString()}`;
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(15000),
      cache: "no-store",
    });
    if (!response.ok) throw new Error(`Google Sheets API HTTP ${response.status}`);
    const data = (await response.json()) as {
      valueRanges?: { values?: unknown[][] }[];
    };
    if (!Array.isArray(data.valueRanges) || data.valueRanges.length !== chunk.length) {
      throw new Error("Respuesta incompleta de Google Sheets API");
    }
    for (const range of data.valueRanges) {
      const rows = Array.isArray(range.values)
        ? range.values.map((row) => (Array.isArray(row) ? row.map((cell) => String(cell ?? "")) : []))
        : [];
      allTables.push(rows);
    }
  }
  return allTables;
}

/** Read tab metadata only; do not return or persist the page's customer cells. */
export function parseSheetTabs(html: string): SheetTab[] {
  const tabs = new Map<string, SheetTab>();
  for (const match of html.matchAll(/\[21350203,("(?:\\.|[^"\\])*")\]/g)) {
    try {
      const snapshot = JSON.parse(JSON.parse(match[1]));
      const gid = snapshot[2];
      const name = snapshot[3]?.[0]?.["1"]?.[0]?.[2];
      if (typeof gid === "string" && /^\d+$/.test(gid) && typeof name === "string") {
        tabs.set(gid, { name, gid });
      }
    } catch {
      // Ignore unrelated or incomplete Google metadata records.
    }
  }
  if (!tabs.size) throw new Error("No se pudieron identificar las pestañas de la planilla");
  return [...tabs.values()];
}

export async function readSheetTabs(sheetId: string): Promise<SheetTab[]> {
  const response = await fetch(`https://docs.google.com/spreadsheets/d/${encodeURIComponent(sheetId)}/edit`, {
    signal: AbortSignal.timeout(15000),
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`Google Sheets HTTP ${response.status}`);
  return parseSheetTabs(await response.text());
}

export async function readSheetCsv(sheetId: string, gid: string): Promise<string> {
  const response = await fetch(sheetCsvUrl(sheetId, gid), {
    signal: AbortSignal.timeout(15000),
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`Google Sheets HTTP ${response.status}`);
  const csv = await response.text();
  if (csv.trimStart().startsWith("<")) throw new Error("La planilla no devolvió CSV");
  return csv;
}
