import type { Job } from "./indicators.types.ts";

/** Invented data for local development (INDICATORS_SOURCE=sample). Not real customers or amounts. */
export const SAMPLE_JOBS: Job[] = [
  { fecha: "2025-08-04", fechaEntrega: "2025-08-06", tipo: "Mantenimiento", dispositivo: "pc", monto: 50000, medioPago: "transferencia", estado: "completada", atendidoPor: "Tomy", sucursal: "norte", customerHash: "sample-c1" },
  { fecha: "2025-08-19", fechaEntrega: "2025-08-20", tipo: "Diagnóstico", dispositivo: "notebook", monto: 12000, medioPago: "efectivo", estado: "completada", atendidoPor: "Seba", sucursal: "sur", customerHash: "sample-c2" },
  { fecha: "2025-09-02", fechaEntrega: "2025-09-03", tipo: "Instalación de Sistemas Operativos", dispositivo: "pc", monto: 35000, medioPago: "mixto", estado: "completada", atendidoPor: "Tomy", sucursal: "norte", customerHash: "sample-c1" },
  { fecha: "2025-09-15", fechaEntrega: null, tipo: "Ensamble de Componentes", dispositivo: "pc", monto: 30000, medioPago: null, estado: "en-curso", atendidoPor: "Seba", sucursal: "sur", customerHash: "sample-c3" },
  { fecha: "2025-09-28", fechaEntrega: "2025-09-29", tipo: "Sin especificar", dispositivo: null, monto: 15000, medioPago: "efectivo", estado: "completada", atendidoPor: null, sucursal: null, customerHash: "sample-c4" },
  { fecha: "2026-03-10", fechaEntrega: "2026-03-12", tipo: "Mantenimiento", dispositivo: "notebook", monto: 24000, medioPago: "transferencia", estado: "completada", atendidoPor: "Tomy", sucursal: "norte", customerHash: "sample-c5" },
  { fecha: "2026-03-22", fechaEntrega: null, tipo: "Diagnóstico", dispositivo: "pc", monto: 12000, medioPago: null, estado: "omitida", atendidoPor: "Seba", sucursal: "sur", customerHash: "sample-c2" },
];
