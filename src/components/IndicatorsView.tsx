"use client";

import { useState } from "react";
import { formatMoney } from "@/lib/format";
import {
  FILTER_LABELS,
  type BranchFilter,
  type Breakdown,
  type GroupTotal,
  type IndicatorsData,
  type IndicatorSummary,
  type MonthPoint,
} from "@/lib/indicators.types";

const FILTERS: BranchFilter[] = ["todas", "norte", "sur", "sin-asignar"];
const MONTH_FMT = new Intl.DateTimeFormat("es-AR", { month: "short", year: "numeric", timeZone: "UTC" });
const SEGMENT_COLORS = ["bg-lime", "bg-mist/75", "bg-[#6b8f71]", "bg-mist/35"];

function formatMonthLabel(ym: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(ym);
  if (!m) return ym;
  return MONTH_FMT.format(new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, 1))).replace(".", "");
}

function formatMonthShort(ym: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(ym);
  return m ? `${m[2]}/${m[1].slice(2)}` : ym;
}

function formatDays(days: number | null): string {
  if (days === null) return "—";
  const value = days.toLocaleString("es-AR", { maximumFractionDigits: 1 });
  return `${value} ${days === 1 ? "día" : "días"}`;
}

function pctDelta(current: number | null, previous: number | null): number | null {
  if (current === null || previous === null || previous <= 0) return null;
  return Math.round(((current - previous) / previous) * 100);
}

function DeltaPill({ delta, label = "vs. mes ant." }: { delta: number | null; label?: string }) {
  if (delta === null) return null;
  const sign = delta > 0 ? "+" : "";
  const tone =
    delta > 0
      ? "border-lime/40 bg-lime/15 text-lime"
      : delta < 0
        ? "border-mist/25 bg-mist/10 text-mist/80"
        : "border-mist/15 bg-ink text-mist/60";
  return (
    <span className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[11px] font-semibold tabular-nums ${tone}`}>
      {sign}
      {delta}% {label}
    </span>
  );
}

function BreakdownCard({ title, rows, emptyText = "Sin datos." }: { title: string; rows: GroupTotal[]; emptyText?: string }) {
  const totalRevenue = rows.reduce((sum, r) => sum + r.revenue, 0);
  const peak = Math.max(1, ...rows.map((r) => r.revenue));

  return (
    <div className="rounded-lg border border-mist/10 bg-ink-2 p-6">
      <h2 className="display text-lg">{title}</h2>
      {rows.length === 0 ? (
        <p className="mt-4 text-sm text-mist/60">{emptyText}</p>
      ) : (
        <ul className="mt-4 grid gap-3">
          {rows.map((r) => {
            const share = totalRevenue > 0 ? Math.round((r.revenue / totalRevenue) * 100) : 0;
            return (
              <li key={r.name} className="grid gap-1.5 text-sm">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="truncate font-medium text-mist/90" title={r.name}>
                    {r.name}
                  </span>
                  <span className="shrink-0 tabular-nums text-mist/75">
                    {formatMoney(r.revenue)}{" "}
                    <span className="text-mist/50">
                      · {r.jobs} trab. · {share}%
                    </span>
                  </span>
                </div>
                <div className="h-2.5 overflow-hidden rounded bg-moss-deep" aria-hidden="true">
                  <div className="h-full rounded bg-lime transition-[width] duration-300" style={{ width: `${(r.revenue / peak) * 100}%` }} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function SegmentedCard({ title, rows }: { title: string; rows: GroupTotal[] }) {
  const totalJobs = rows.reduce((sum, r) => sum + r.jobs, 0);
  const totalRevenue = rows.reduce((sum, r) => sum + r.revenue, 0);

  return (
    <div className="rounded-lg border border-mist/10 bg-ink-2 p-6">
      <h2 className="display text-lg">{title}</h2>
      {rows.length === 0 || totalJobs === 0 ? (
        <p className="mt-4 text-sm text-mist/60">Sin datos.</p>
      ) : (
        <div className="mt-4 grid gap-4">
          <div className="flex h-3.5 w-full overflow-hidden rounded bg-moss-deep" aria-hidden="true">
            {rows.map((r, i) => {
              const basis = totalRevenue > 0 ? (r.revenue / totalRevenue) * 100 : (r.jobs / totalJobs) * 100;
              return (
                <div
                  key={r.name}
                  className={`${SEGMENT_COLORS[i % SEGMENT_COLORS.length]} h-full`}
                  style={{ width: `${basis}%` }}
                  title={`${r.name}: ${Math.round(basis)}%`}
                />
              );
            })}
          </div>
          <ul className="grid gap-2.5 text-sm">
            {rows.map((r, i) => {
              const pct = totalRevenue > 0 ? Math.round((r.revenue / totalRevenue) * 100) : Math.round((r.jobs / totalJobs) * 100);
              return (
                <li key={r.name} className="flex items-center justify-between gap-3">
                  <span className="flex min-w-0 items-center gap-2 text-mist/85">
                    <span className={`h-2.5 w-2.5 shrink-0 rounded-sm ${SEGMENT_COLORS[i % SEGMENT_COLORS.length]}`} aria-hidden="true" />
                    <span className="truncate">{r.name}</span>
                  </span>
                  <span className="shrink-0 tabular-nums text-mist/75">
                    {pct}% · {formatMoney(r.revenue)} <span className="text-mist/50">· {r.jobs}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}

function MonthlyChart({
  points,
  selectedMonth,
  onSelectMonth,
}: {
  points: MonthPoint[];
  selectedMonth: string;
  onSelectMonth: (month: string) => void;
}) {
  const [hovered, setHovered] = useState<string | null>(null);

  if (points.length === 0) {
    return (
      <div className="rounded-lg border border-mist/10 bg-ink-2 p-6">
        <h2 className="display text-lg">Evolución mensual de ingresos</h2>
        <p className="mt-4 text-sm text-mist/60">Sin datos para este filtro.</p>
      </div>
    );
  }

  const maxRev = Math.max(1, ...points.map((p) => p.revenue));
  const activeMonths = points.filter((p) => p.completedJobs > 0);
  const avgRev = activeMonths.length
    ? Math.round(activeMonths.reduce((sum, p) => sum + p.revenue, 0) / activeMonths.length)
    : 0;

  const focusMonth = hovered ?? (selectedMonth !== "todos" ? selectedMonth : null);
  const focusPoint = focusMonth ? points.find((p) => p.month === focusMonth) ?? null : null;

  const chartH = 190;
  const padTop = 18;
  const padBottom = 32;
  const plotH = chartH - padTop - padBottom;
  const barStep = 44;
  const barW = 28;
  const padX = 20;
  const svgW = Math.max(420, padX * 2 + points.length * barStep);
  const avgY = padTop + plotH - (avgRev / maxRev) * plotH;

  return (
    <div className="rounded-lg border border-mist/10 bg-ink-2 p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <h2 className="display text-lg">Evolución mensual de ingresos</h2>
          <p className="mt-1 text-xs text-mist/55">Tocá o hacé clic en una barra para filtrar ese mes.</p>
        </div>
        <p className="min-h-[1.25rem] text-sm tabular-nums text-lime" aria-live="polite">
          {focusPoint
            ? `${formatMonthLabel(focusPoint.month)} · ${formatMoney(focusPoint.revenue)} · ${focusPoint.completedJobs} compl. · Ticket ${
                focusPoint.avgTicket === null ? "—" : formatMoney(focusPoint.avgTicket)
              }`
            : avgRev > 0
              ? `Promedio mensual (meses activos): ${formatMoney(avgRev)}`
              : ""}
        </p>
      </div>

      <div className="mt-4 overflow-x-auto pb-1">
        <svg
          viewBox={`0 0 ${svgW} ${chartH}`}
          className="h-[190px] w-full min-w-[420px]"
          role="group"
          aria-label="Gráfico de barras de ingresos por mes"
          onMouseLeave={() => setHovered(null)}
        >
          {[0.25, 0.5, 0.75, 1].map((step) => {
            const y = padTop + plotH * (1 - step);
            return (
              <line
                key={step}
                x1={padX}
                x2={svgW - padX}
                y1={y}
                y2={y}
                stroke="rgba(240, 255, 255, 0.08)"
                strokeWidth="1"
              />
            );
          })}

          {avgRev > 0 && (
            <g>
              <line
                x1={padX}
                x2={svgW - padX}
                y1={avgY}
                y2={avgY}
                stroke="rgba(164, 190, 0, 0.55)"
                strokeWidth="1.5"
                strokeDasharray="5 4"
              />
            </g>
          )}

          {points.map((p, idx) => {
            const x = padX + idx * barStep + (barStep - barW) / 2;
            const rawH = p.revenue > 0 ? Math.max(4, (p.revenue / maxRev) * plotH) : 0;
            const y = padTop + plotH - rawH;
            const isSelected = selectedMonth === p.month;
            const isHovered = hovered === p.month;
            const dimmed = selectedMonth !== "todos" && !isSelected && !isHovered;
            const labelEvery = points.length > 18 ? 2 : 1;
            const showLabel = idx % labelEvery === 0 || idx === points.length - 1 || isSelected;

            const isInteractive = p.jobs > 0 || isSelected;

            return (
              <g
                key={p.month}
                tabIndex={isInteractive ? 0 : undefined}
                role={isInteractive ? "button" : undefined}
                aria-label={`${formatMonthLabel(p.month)}: ${formatMoney(p.revenue)}, ${p.completedJobs} trabajos completados`}
                aria-pressed={isInteractive ? isSelected : undefined}
                className={isInteractive ? "cursor-pointer focus-visible:outline-2 focus-visible:outline-lime" : undefined}
                onMouseEnter={() => setHovered(p.month)}
                onFocus={() => setHovered(p.month)}
                onBlur={() => setHovered(null)}
                onClick={() => {
                  if (!isInteractive) return;
                  onSelectMonth(isSelected ? "todos" : p.month);
                }}
                onKeyDown={(e) => {
                  if (e.key !== "Enter" && e.key !== " ") return;
                  e.preventDefault();
                  if (!isInteractive) return;
                  onSelectMonth(isSelected ? "todos" : p.month);
                }}
              >
                <rect x={padX + idx * barStep} y={padTop} width={barStep} height={plotH} fill="transparent" />
                {rawH > 0 ? (
                  <rect
                    x={x}
                    y={y}
                    width={barW}
                    height={rawH}
                    rx="3"
                    fill={isSelected || isHovered ? "#a4be00" : "#879d00"}
                    fillOpacity={dimmed ? 0.28 : 1}
                  />
                ) : (
                  <rect x={x + 6} y={padTop + plotH - 2} width={barW - 12} height={2} rx="1" fill="rgba(240, 255, 255, 0.14)" />
                )}
                {showLabel && (
                  <text
                    x={x + barW / 2}
                    y={chartH - 10}
                    textAnchor="middle"
                    fill={isSelected || isHovered ? "#a4be00" : "rgba(240, 255, 255, 0.58)"}
                    fontSize="10"
                    fontWeight={isSelected ? "700" : "400"}
                  >
                    {formatMonthShort(p.month)}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

function BranchComparison({
  norte,
  sur,
  onPick,
}: {
  norte: Breakdown;
  sur: Breakdown;
  onPick: (branch: BranchFilter) => void;
}) {
  const combined = norte.revenue + sur.revenue;
  const nortePct = combined > 0 ? Math.round((norte.revenue / combined) * 100) : 50;
  const surPct = combined > 0 ? 100 - nortePct : 50;

  return (
    <div className="rounded-lg border border-mist/10 bg-ink-2 p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="display text-lg">Zona Norte vs. Zona Sur</h2>
        <span className="text-xs text-mist/55">
          {combined > 0 ? `Distribución de ingresos: ${nortePct}% Norte · ${surPct}% Sur` : "Sin ingresos en este período"}
        </span>
      </div>
      <div className="mt-4 flex h-3 w-full overflow-hidden rounded bg-moss-deep" aria-hidden="true">
        <div className="h-full bg-lime" style={{ width: `${combined > 0 ? nortePct : 0}%` }} />
        <div className="h-full bg-mist/70" style={{ width: `${combined > 0 ? surPct : 0}%` }} />
      </div>
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        {[
          { key: "norte" as const, title: "Zona Norte · Tomy", dot: "bg-lime", stats: norte },
          { key: "sur" as const, title: "Zona Sur · Seba", dot: "bg-mist/70", stats: sur },
        ].map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => onPick(item.key)}
            className="grid gap-3 rounded-lg border border-mist/10 bg-ink p-4 text-left transition-colors hover:border-lime/60"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 font-bold text-mist">
                <span className={`h-2.5 w-2.5 rounded-sm ${item.dot}`} aria-hidden="true" />
                {item.title}
              </span>
              <span className="text-xs text-lime">Ver detalle →</span>
            </div>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <p className="text-xs text-mist/55">Ingresos</p>
                <p className="display mt-0.5 text-lg text-lime">{formatMoney(item.stats.revenue)}</p>
              </div>
              <div>
                <p className="text-xs text-mist/55">Completados</p>
                <p className="display mt-0.5 text-lg text-mist">{item.stats.completedJobs}</p>
              </div>
              <div>
                <p className="text-xs text-mist/55">Ticket promedio</p>
                <p className="tabular-nums text-mist/85">
                  {item.stats.avgTicket === null ? "—" : formatMoney(item.stats.avgTicket)}
                </p>
              </div>
              <div>
                <p className="text-xs text-mist/55">Entrega promedio</p>
                <p className="tabular-nums text-mist/85">{formatDays(item.stats.avgDeliveryDays)}</p>
              </div>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}

function emptyBreakdown(): Breakdown {
  return {
    totalJobs: 0,
    completedJobs: 0,
    revenue: 0,
    pendingRevenue: 0,
    avgTicket: null,
    avgDeliveryDays: null,
    deliverySampleSize: 0,
    uniqueCustomers: 0,
    returningCustomers: 0,
    repeatCustomerPct: null,
    byStatus: { completada: 0, "en-curso": 0, "sin-empezar": 0, omitida: 0, otro: 0 },
    transferPct: null,
    byTipo: [],
    byDispositivo: [],
    byMedioPago: [],
    byAtendidoPor: [],
  };
}

function sliceForMonth(summary: IndicatorSummary, month: string): Breakdown {
  if (month === "todos") return summary;
  return summary.perMonth[month] ?? emptyBreakdown();
}

/** Receives aggregates only. Never pass raw sheet rows or customer hashes into this component. */
export default function IndicatorsView({ data }: { data: IndicatorsData | null }) {
  const [filter, setFilter] = useState<BranchFilter>("todas");
  const [month, setMonth] = useState<string>(() => data?.summaries.todas.byMonth.filter((p) => p.jobs > 0).at(-1)?.month ?? "todos");

  if (!data) {
    return (
      <p className="mt-10 rounded-lg border border-dashed border-mist/20 p-6 text-mist/70">
        Sin datos: falta configurar la fuente (INDICATORS_SHEET_ID) o no se pudo leer.
      </p>
    );
  }

  const summary = data.summaries[filter];
  const months = summary.byMonth.filter((p) => p.jobs > 0).map((p) => p.month);
  const activeMonth = month !== "todos" && months.includes(month) ? month : "todos";
  const view = sliceForMonth(summary, activeMonth);
  const latestMonth = months.at(-1) ?? null;

  // Previous active month in the selected branch for MoM deltas.
  const prevMonthKey =
    activeMonth !== "todos"
      ? months.slice(0, months.indexOf(activeMonth)).at(-1) ?? null
      : null;
  const prevView = prevMonthKey ? summary.perMonth[prevMonthKey] ?? null : null;
  const isAdjacentMonth = (() => {
    if (!prevMonthKey || activeMonth === "todos") return false;
    const [ay, am] = activeMonth.split("-").map(Number);
    const [py, pm] = prevMonthKey.split("-").map(Number);
    return (ay - py) * 12 + (am - pm) === 1;
  })();
  const deltaLabel = prevMonthKey ? (isAdjacentMonth ? "vs. mes ant." : `vs. ${formatMonthShort(prevMonthKey)}`) : "vs. mes ant.";

  const revenueDelta = prevView ? pctDelta(view.revenue, prevView.revenue) : null;
  const jobsDelta = prevView ? pctDelta(view.completedJobs, prevView.completedJobs) : null;
  const ticketDelta = prevView ? pctDelta(view.avgTicket, prevView.avgTicket) : null;

  const mixtoJobs = view.byMedioPago.find((m) => m.name === "Mixto")?.jobs ?? 0;
  const norteSlice = sliceForMonth(data.summaries.norte, activeMonth);
  const surSlice = sliceForMonth(data.summaries.sur, activeMonth);
  const showComparison = filter === "todas" && (norteSlice.totalJobs > 0 || surSlice.totalJobs > 0);

  const selectBranch = (next: BranchFilter) => {
    setFilter(next);
    if (month !== "todos" && !data.summaries[next].perMonth[month]) {
      setMonth("todos");
    }
  };

  const statusItems = [
    { label: "Completadas", count: view.byStatus.completada, dot: "bg-lime" },
    { label: "En curso", count: view.byStatus["en-curso"], dot: "bg-mist/80" },
    { label: "Sin empezar", count: view.byStatus["sin-empezar"], dot: "bg-[#6b8f71]" },
    { label: "Omitidas", count: view.byStatus.omitida, dot: "bg-mist/30" },
    ...(view.byStatus.otro > 0 ? [{ label: "Otro", count: view.byStatus.otro, dot: "bg-mist/20" }] : []),
  ];

  return (
    <div className="mt-8 grid gap-6">
      {/* Branch pill bar */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="mb-2 text-xs font-bold uppercase tracking-wider text-mist/60">Sucursal</p>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar por sucursal">
            {FILTERS.map((f) => {
              const selected = filter === f;
              const count = data.summaries[f].totalJobs;
              const disabled = count === 0 && f !== "todas";
              return (
                <button
                  key={f}
                  type="button"
                  aria-pressed={selected}
                  disabled={disabled}
                  onClick={() => selectBranch(f)}
                  className={`inline-flex min-h-[42px] items-center gap-2 rounded-full border px-4 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                    selected
                      ? "border-lime bg-lime text-ink"
                      : "border-mist/15 bg-ink-2 text-mist/85 hover:border-lime/60 hover:text-lime"
                  }`}
                >
                  <span>{FILTER_LABELS[f]}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs tabular-nums ${
                      selected ? "bg-ink/15 text-ink" : "bg-mist/10 text-mist/70"
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-end gap-2">
          {latestMonth && (
            <button
              type="button"
              onClick={() => setMonth(latestMonth)}
              className={`min-h-[42px] rounded border px-3 text-sm font-semibold transition-colors ${
                activeMonth === latestMonth
                  ? "border-lime bg-lime/15 text-lime"
                  : "border-mist/15 bg-ink-2 text-mist/75 hover:border-lime/50 hover:text-mist"
              }`}
            >
              Último mes
            </button>
          )}
          <button
            type="button"
            onClick={() => setMonth("todos")}
            className={`min-h-[42px] rounded border px-3 text-sm font-semibold transition-colors ${
              activeMonth === "todos"
                ? "border-lime bg-lime/15 text-lime"
                : "border-mist/15 bg-ink-2 text-mist/75 hover:border-lime/50 hover:text-mist"
            }`}
          >
            Todo
          </button>
          <div className="field-row min-w-[10.5rem]">
            <label htmlFor="ind-month" className="text-xs font-bold uppercase tracking-wider text-mist/60">
              Mes
            </label>
            <select
              id="ind-month"
              value={activeMonth}
              onChange={(e) => setMonth(e.target.value)}
              className="min-h-[42px] rounded border border-mist/15 bg-ink-2 px-3 text-sm text-mist"
            >
              <option value="todos">Todos los meses</option>
              {months.map((m) => (
                <option key={m} value={m}>
                  {formatMonthLabel(m)}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {filter === "todas" && data.unassignedJobs > 0 && (
        <p role="status" className="rounded-lg border border-mist/10 border-l-4 border-l-lime bg-moss-deep/70 px-4 py-3 text-sm text-mist/85">
          {data.unassignedJobs} trabajos históricos no tienen sucursal ni técnico cargado y figuran en <strong className="text-mist">Sin asignar</strong>.
        </p>
      )}

      <p className="text-xs text-mist/55">
        Importes de trabajos completados agrupados por fecha de inicio (no representan ganancia neta). La sucursal sale de la columna Sucursal/Zona o se deriva de Atendido Por (Tomy → Zona Norte, Seba → Zona Sur). Renueva cada 15 min según visitas.
      </p>

      {/* 6 KPI cards */}
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <li className="grid gap-2 rounded-lg border border-mist/10 bg-ink-2 p-5">
          <p className="text-sm text-mist/65">Ingresos (completadas)</p>
          <p className="display text-3xl text-lime">{formatMoney(view.revenue)}</p>
          <div className="min-h-[1.5rem]">
            {revenueDelta !== null ? (
              <DeltaPill delta={revenueDelta} label={deltaLabel} />
            ) : (
              <span className="text-xs text-mist/50">
                {activeMonth === "todos" ? `${months.length} meses con registros` : formatMonthLabel(activeMonth)}
              </span>
            )}
          </div>
        </li>

        <li className="grid gap-2 rounded-lg border border-mist/10 bg-ink-2 p-5">
          <p className="text-sm text-mist/65">Trabajos completados</p>
          <p className="display text-3xl text-mist">{view.completedJobs}</p>
          <div className="flex flex-wrap items-center gap-2 text-xs text-mist/55">
            <span>de {view.totalJobs} registrados</span>
            {jobsDelta !== null && <DeltaPill delta={jobsDelta} label={deltaLabel} />}
          </div>
        </li>

        <li className="grid gap-2 rounded-lg border border-mist/10 bg-ink-2 p-5">
          <p className="text-sm text-mist/65">Ticket promedio</p>
          <p className="display text-3xl text-mist">{view.avgTicket === null ? "—" : formatMoney(view.avgTicket)}</p>
          <div className="min-h-[1.5rem]">
            {ticketDelta !== null ? (
              <DeltaPill delta={ticketDelta} label={deltaLabel} />
            ) : (
              <span className="text-xs text-mist/50">sobre trabajos completados</span>
            )}
          </div>
        </li>

        <li className="grid gap-2 rounded-lg border border-mist/10 bg-ink-2 p-5">
          <p className="text-sm text-mist/65">Entrega promedio</p>
          <p className="display text-3xl text-mist">{formatDays(view.avgDeliveryDays)}</p>
          <p className="text-xs text-mist/50">
            {view.deliverySampleSize > 0
              ? `sobre ${view.deliverySampleSize} ${view.deliverySampleSize === 1 ? "entrega" : "entregas"}`
              : "sin fechas de entrega válidas"}
          </p>
        </li>

        <li className="grid gap-2 rounded-lg border border-mist/10 bg-ink-2 p-5">
          <p className="text-sm text-mist/65">Transferencia vs. efectivo</p>
          <p className="display text-3xl text-mist">
            {view.transferPct === null
              ? mixtoJobs > 0
                ? "Mixto"
                : "—"
              : `${view.transferPct}% / ${100 - view.transferPct}%`}
          </p>
          {view.transferPct !== null ? (
            <div className="grid gap-1.5">
              <div className="flex h-2 w-full overflow-hidden rounded bg-moss-deep" aria-hidden="true">
                <div className="h-full bg-lime" style={{ width: `${view.transferPct}%` }} />
                <div className="h-full bg-mist/70" style={{ width: `${100 - view.transferPct}%` }} />
              </div>
              {mixtoJobs > 0 && (
                <span className="text-xs text-mist/50">
                  + {mixtoJobs} {mixtoJobs === 1 ? "pago mixto" : "pagos mixtos"}
                </span>
              )}
            </div>
          ) : mixtoJobs > 0 ? (
            <span className="text-xs text-mist/50">
              {mixtoJobs} {mixtoJobs === 1 ? "pago mixto registrado" : "pagos mixtos registrados"}
            </span>
          ) : (
            <span className="text-xs text-mist/50">sin datos de pago</span>
          )}
        </li>

        <li className="grid gap-2 rounded-lg border border-mist/10 bg-ink-2 p-5">
          <p className="text-sm text-mist/65">Clientes recurrentes</p>
          <p className="display text-3xl text-mist">
            {view.repeatCustomerPct === null ? "—" : `${view.repeatCustomerPct}%`}
          </p>
          <p className="text-xs text-mist/50">
            {view.uniqueCustomers > 0
              ? `${view.returningCustomers} de ${view.uniqueCustomers} clientes (cálculo anónimo)`
              : "sin datos de cliente"}
          </p>
        </li>
      </ul>

      {/* Branch comparison */}
      {showComparison && <BranchComparison norte={norteSlice} sur={surSlice} onPick={selectBranch} />}

      {/* Monthly evolution chart */}
      <MonthlyChart points={summary.byMonth} selectedMonth={activeMonth} onSelectMonth={setMonth} />

      {/* Status strip */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-mist/10 bg-ink-2 px-5 py-4">
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span className="text-xs font-bold uppercase tracking-wider text-mist/60">Estados</span>
          {statusItems.map((item) => (
            <span key={item.label} className="inline-flex items-center gap-1.5 rounded-full border border-mist/10 bg-ink px-3 py-1 tabular-nums text-mist/85">
              <span className={`h-2 w-2 rounded-full ${item.dot}`} aria-hidden="true" />
              {item.label}: <strong className="text-mist">{item.count}</strong>
            </span>
          ))}
        </div>
        {view.pendingRevenue > 0 && (
          <p className="text-sm text-mist/70">
            En curso / pendiente: <strong className="tabular-nums text-lime">{formatMoney(view.pendingRevenue)}</strong>
          </p>
        )}
      </div>

      {/* 2x2 Breakdown cards */}
      <div className="grid gap-6 md:grid-cols-2">
        <BreakdownCard title="Trabajos por tipo" rows={view.byTipo} />
        <SegmentedCard title="Notebook vs. PC" rows={view.byDispositivo} />
        <SegmentedCard title="Medio de pago" rows={view.byMedioPago} />
        <BreakdownCard title="Atendido por" rows={view.byAtendidoPor} />
      </div>
    </div>
  );
}
