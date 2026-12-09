"use client";

import { memo, useMemo, useEffect, useCallback, useState, useId } from "react";
import type { Specialist, Trip, TimelineObject, ServicePeriod, Vacation, Training } from "@/lib/types";
import { parseDate, diffDays, addDays, startOfMonth, today, formatDateRangeFull, pluralDays } from "@/lib/data";

interface TimelineProps {
  specialists: Specialist[]; trips: Trip[]; servicePeriods?: ServicePeriod[]; vacations?: Vacation[]; trainings?: Training[];
  archivedIds?: string[]; showArchived?: boolean; onSelectTrip?: (trip: Trip) => void; onAddVacation?: () => void;
  onDeleteVacation?: (vacationId: string) => void; onEditVacation?: (vacation: Vacation) => void; onAddTraining?: () => void;
  onDeleteTraining?: (trainingId: string) => void; onEditTraining?: (training: Training) => void;
  onEditServicePeriod?: (objectId: string) => void;
}

const PX_PER_DAY = 24; const ROW_HEIGHT = 40; const LEFT_COL_MIN = 100; const LEFT_COL_MAX = 320; const LEFT_COL_PADDING = 36; const HEADER_HEIGHT = 64;
const TRIP_BAR_H = ROW_HEIGHT - 12; const TRAVEL_BAR_H = Math.round(TRIP_BAR_H * 0.95); const BAR_BOTTOM = ROW_HEIGHT - 4; // общая нижняя базовая линия плашек командировок/услуг/дороги (8+28=36, 6+30=36)
const TRAVEL_BAR_BG = "linear-gradient(135deg, #f1f5f9, #cbd5e1)"; const TRAVEL_BAR_BG_HOVER = "linear-gradient(135deg, #e2e8f0, #b8c4d4)"; const TRAVEL_BAR_SHADOW = "0 2px 8px rgba(100,116,139,0.28), inset 0 1px 0 rgba(255,255,255,0.85)"; const TRAVEL_BAR_SHADOW_HOVER = "0 3px 12px rgba(100,116,139,0.45), inset 0 1px 0 rgba(255,255,255,0.9)";
const TRIP_BAR_COLOR = "#2563eb"; const TRIP_BAR_HOVER = "#1d4ed8"; const MARKER_START_COLOR = "#16a34a"; const MARKER_END_COLOR = "#dc2626";
const BG = "#f0eeeb"; const CARD_BG = "rgba(255,255,255,0.98)"; const BORDER = "rgba(0,0,0,0.06)"; const TEXT_DIM = "#5a5a72"; const TEXT_BRIGHT = "#1a1a2e";
const ARCHIVED_BG = "rgba(245,158,11,0.06)"; const VACATION_GLASS = "rgba(245, 158, 11, 0.25)"; const TRAINING_BAR_COLOR = "#8b5cf6";

function formatDay(d: Date): string { return String(d.getDate()); }
function formatDayWeekday(d: Date): string { const weekdays = ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"]; return weekdays[d.getDay()]; }
function isWeekend(d: Date): boolean { const day = d.getDay(); return day === 0 || day === 6; }


function groupTripsByObject(trips: Trip[]): TimelineObject[] {
  const map = new Map<string, TimelineObject>();
  for (const trip of trips) {
    const id = `${trip.city}|${trip.purpose}`;
    if (!map.has(id)) { map.set(id, { id, city: trip.city, purpose: trip.purpose, equipment: trip.equipment, trips: [], servicePeriods: [] }); }
    map.get(id)!.trips.push(trip);
    if (trip.equipment) map.get(id)!.equipment = trip.equipment;
  }
  return Array.from(map.values()).sort((a, b) => {
    const aStart = a.trips.length > 0 ? parseDate(a.trips[0].start).getTime() : 0;
    const bStart = b.trips.length > 0 ? parseDate(b.trips[0].start).getTime() : 0;
    return aStart - bStart;
  });
}

interface VacationBar { start: Date; end: Date; left: number; width: number; names: string[]; count: number; }

function mergeVacationBars(vacations: Vacation[], rangeStart: Date, specialists: Specialist[]): VacationBar[] {
  if (vacations.length === 0) return [];
  const bars = vacations.map(v => ({ start: parseDate(v.start), end: parseDate(v.end), name: specialists.find(s => s.id === v.specialistId)?.name || v.specialistId })).sort((a, b) => a.start.getTime() - b.start.getTime());
  const merged: VacationBar[] = [];
  for (const bar of bars) {
    let found = false;
    for (const m of merged) {
      if (bar.start <= addDays(m.end, 1) && bar.end >= addDays(m.start, -1)) { if (bar.start < m.start) m.start = bar.start; if (bar.end > m.end) m.end = bar.end; m.names.push(bar.name); m.count++; found = true; break; }
    }
    if (!found) { merged.push({ start: bar.start, end: bar.end, left: 0, width: 0, names: [bar.name], count: 1 }); }
  }
  for (const m of merged) { m.left = diffDays(rangeStart, m.start) * PX_PER_DAY; m.width = (diffDays(m.start, m.end) + 1) * PX_PER_DAY; }
  return merged;
}

function ObjectTooltip({ obj, servicePeriods, position }: { obj: TimelineObject; servicePeriods: ServicePeriod[]; position: { top: number; left: number } }) {
  const objPeriods = servicePeriods.filter(p => p.objectId === obj.id);
  return (
    <div style={{ position: "fixed", top: position.top, left: position.left + 10, zIndex: 100, background: "rgba(15, 23, 42, 0.96)", backdropFilter: "blur(12px)", borderRadius: 10, padding: "12px 16px", border: "1px solid rgba(255,255,255,0.1)", boxShadow: "0 8px 32px rgba(0,0,0,0.4)", minWidth: 220, maxWidth: 320, fontFamily: "'Inter', -apple-system, sans-serif", pointerEvents: "none" }}>
      <div style={{ fontSize: 13, fontWeight: 700, color: "#fff", marginBottom: 8 }}>📍 {obj.city}</div>
      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        <div style={{ fontSize: 11, color: "#94a3b8" }}><span style={{ color: "#64748b" }}>Вид работ: </span><span style={{ color: "#e2e8f0", fontWeight: 500 }}>{obj.purpose || "—"}</span></div>
        <div style={{ fontSize: 11, color: "#94a3b8" }}><span style={{ color: "#64748b" }}>Оборудование: </span><span style={{ color: "#e2e8f0", fontWeight: 500 }}>{obj.equipment || "—"}</span></div>
      </div>
      {objPeriods.length > 0 && (
        <div style={{ marginTop: 10, borderTop: "1px solid rgba(255,255,255,0.08)", paddingTop: 8 }}>
          <div style={{ fontSize: 10, fontWeight: 600, color: "#64748b", marginBottom: 4, textTransform: "uppercase", letterSpacing: "0.5px" }}>Периоды оказания услуг</div>
          {objPeriods.map((p, i) => (
            <div key={p.id} style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 3 }}>
              <span style={{ width: 16, height: 16, borderRadius: 4, background: "rgba(37,99,235,0.2)", color: "#60a5fa", fontSize: 9, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>{i + 1}</span>
              <span style={{ fontSize: 11, color: "#e2e8f0" }}>{formatDateRangeFull(p.start, p.end)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function ServicePeriodsTooltip({ obj, periods, currentIndex, position }: { obj: TimelineObject; periods: ServicePeriod[]; currentIndex: number; position: { top: number; left: number } }) {
  return (
    <div style={{ position: "fixed", top: position.top, left: position.left, zIndex: 100, background: "rgba(15, 23, 42, 0.96)", backdropFilter: "blur(12px)", borderRadius: 10, padding: "12px 16px", border: "1px solid rgba(255,255,255,0.1)", boxShadow: "0 8px 32px rgba(0,0,0,0.4)", minWidth: 240, maxWidth: 380, fontFamily: "'Inter', -apple-system, sans-serif", pointerEvents: "none" }}>
      <div style={{ fontSize: 12, fontWeight: 700, color: "#fff", marginBottom: 8 }}>🛠 Периоды оказания услуг · {obj.city}</div>
      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        {periods.map((p, i) => {
          const active = i === currentIndex;
          return (
            <div key={p.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "3px 6px", borderRadius: 6, background: active ? "rgba(96,165,250,0.22)" : "transparent", border: active ? "1px solid rgba(96,165,250,0.55)" : "1px solid transparent" }}>
              <span style={{ width: 16, height: 16, borderRadius: 4, background: active ? "#2563eb" : "rgba(37,99,235,0.2)", color: active ? "#fff" : "#60a5fa", fontSize: 9, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>{i + 1}</span>
              <span style={{ fontSize: 11, color: active ? "#fff" : "#cbd5e1", fontWeight: active ? 700 : 400, whiteSpace: "nowrap" }}>{formatDateRangeFull(p.start, p.end)}</span>
              {active && <span style={{ fontSize: 9, color: "#93c5fd", marginLeft: "auto", paddingLeft: 8 }}>◀ текущий</span>}
            </div>
          );
        })}
      </div>
      <div style={{ marginTop: 8, fontSize: 9, color: "#64748b" }}>Клик — изменить период оказания услуг</div>
    </div>
  );
}

// Ракета с «живым» выхлопом для полос «в дороге» (анимация пламени — CSS-классы tsa-* в <style> Timeline)
function TravelRocket() {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const flameId = `tsaFlame${uid}`; const coreId = `tsaCore${uid}`;
  return (
    <svg width="14" height="22" viewBox="0 0 14 22" fill="none" aria-hidden="true" style={{ flexShrink: 0, display: "block", overflow: "visible" }}>
      <defs>
        <linearGradient id={flameId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fbbf24" />
          <stop offset="55%" stopColor="#f97316" stopOpacity="0.9" />
          <stop offset="100%" stopColor="#f97316" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={coreId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fff7ed" />
          <stop offset="100%" stopColor="#fde68a" stopOpacity="0.1" />
        </linearGradient>
      </defs>
      {/* Выхлоп: внешнее пламя + ядро + искры */}
      <path className="tsa-flame-outer" d="M7 13.2 C9.1 14.6 8.8 17.4 7 21.4 C5.2 17.4 4.9 14.6 7 13.2 Z" fill={`url(#${flameId})`} />
      <path className="tsa-flame-core" d="M7 13.4 C8 14.4 7.9 16.2 7 18.6 C6.1 16.2 6 14.4 7 13.4 Z" fill={`url(#${coreId})`} />
      <circle className="tsa-spark" cx="5.4" cy="16.5" r="0.7" fill="#fbbf24" />
      <circle className="tsa-spark2" cx="8.6" cy="17" r="0.6" fill="#fde68a" />
      {/* Корпус ракеты */}
      <path d="M7 0.6 C9.3 2.6 9.9 5.2 9.9 8 L9.9 11.2 L4.1 11.2 L4.1 8 C4.1 5.2 4.7 2.6 7 0.6 Z" fill="#475569" stroke="rgba(15,23,42,0.55)" strokeWidth="0.5" />
      <path d="M4.1 8.4 L1.6 12.6 L4.1 11.4 Z" fill="#334155" />
      <path d="M9.9 8.4 L12.4 12.6 L9.9 11.4 Z" fill="#334155" />
      <circle cx="7" cy="6.4" r="1.7" fill="#38bdf8" stroke="#e2e8f0" strokeWidth="0.8" />
      <rect x="5.3" y="11.2" width="3.4" height="1.6" rx="0.5" fill="#1e293b" />
    </svg>
  );
}

interface GridOverlayProps {
  totalDays: number;
  px: number;
  months: { left: number; width: number }[];
  rangeStart: Date;
  showDayLines?: boolean;
  showMonthLines?: boolean;
  showWeekend?: boolean;
}

const GridOverlay = memo(function GridOverlay({
  totalDays,
  px,
  months,
  rangeStart,
  showDayLines = true,
  showMonthLines = true,
  showWeekend = true,
}: GridOverlayProps) {
  const elements: JSX.Element[] = [];
  if (showWeekend) {
    for (let i = 0; i < totalDays; i++) {
      const d = addDays(rangeStart, i);
      if (isWeekend(d)) {
        elements.push(
          <div
            key={`w${i}`}
            data-testid={`weekend-${i}`}
            style={{ position: "absolute", top: 0, bottom: 0, left: i * px, width: px, background: "rgba(220,38,38,0.04)", pointerEvents: "none" }}
          />
        );
      }
    }
  }
  if (showDayLines) {
    for (let i = 1; i < totalDays; i++) {
      elements.push(
        <div
          key={`d${i}`}
          data-testid={`dayline-${i}`}
          style={{ position: "absolute", top: 0, bottom: 0, left: i * px, width: 1, background: "rgba(0,0,0,0.08)", pointerEvents: "none" }}
        />
      );
    }
  }
  if (showMonthLines) {
    months.forEach((m, mi) => {
      if (mi === 0) return;
      elements.push(
        <div
          key={`m${mi}`}
          data-testid={`monthline-${mi}`}
          style={{ position: "absolute", top: 0, bottom: 0, left: m.left, width: 1, background: "rgba(0,0,0,0.14)", pointerEvents: "none" }}
        />
      );
    });
  }
  return (
    <div style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, pointerEvents: "none" }}>
      {elements}
    </div>
  );
});

export function Timeline({ specialists, trips, servicePeriods = [], vacations = [], trainings = [], archivedIds = [], showArchived = false, onSelectTrip, onAddVacation, onDeleteVacation, onEditVacation, onAddTraining, onDeleteTraining, onEditTraining, onEditServicePeriod }: TimelineProps) {
  const today_date = useMemo(() => today(), []);
  const objects = useMemo(() => groupTripsByObject(trips), [trips]);
  const enrichedObjects = useMemo(() => objects.map((obj) => { const objPeriods = servicePeriods.filter((p) => p.objectId === obj.id); return { ...obj, servicePeriods: objPeriods, archived: archivedIds.includes(obj.id) }; }), [objects, servicePeriods, archivedIds]);
  const visibleObjects = useMemo(() => { if (showArchived) return enrichedObjects.filter(o => o.archived); return enrichedObjects.filter(o => !o.archived); }, [enrichedObjects, showArchived]);

  type RowType = "object" | "vacation" | "training";
  const rows: { type: RowType; data?: TimelineObject }[] = useMemo(() => {
    const result: { type: RowType; data?: TimelineObject }[] = [];
    for (const obj of visibleObjects) result.push({ type: "object", data: obj });
    result.push({ type: "training" }); result.push({ type: "vacation" }); return result;
  }, [visibleObjects, trainings]);

  const range = useMemo(() => {
    const start = new Date(2026, 0, 1);
    const end = new Date(2028, 0, 31);
    const totalDays = diffDays(start, end) + 1;
    return { start, end, totalDays };
  }, []);

  const months = useMemo(() => {
    const result: { label: string; left: number; width: number }[] = []; let current = range.start;
    while (current <= range.end) {
      const monthStart = current < startOfMonth(current) ? startOfMonth(current) : current;
      const monthEnd = new Date(current.getFullYear(), current.getMonth() + 1, 0); const effectiveEnd = monthEnd > range.end ? range.end : monthEnd;
      const left = diffDays(range.start, monthStart) * PX_PER_DAY; const width = (diffDays(monthStart, effectiveEnd) + 1) * PX_PER_DAY;
      const year = current.getFullYear(); const monthNames = ["Янв", "Фев", "Мар", "Апр", "Май", "Июн", "Июл", "Авг", "Сен", "Окт", "Ноя", "Дек"];
      const label = `${monthNames[current.getMonth()]} ${year}`;
      result.push({ label, left, width }); current = new Date(current.getFullYear(), current.getMonth() + 1, 1);
    }
    return result;
  }, [range]);

  const days = useMemo(() => Array.from({ length: range.totalDays }, (_, i) => addDays(range.start, i)), [range]);
  const todayOffset = useMemo(() => { const daysFromStart = diffDays(range.start, today_date); if (daysFromStart < 0 || daysFromStart > range.totalDays) return null; return daysFromStart * PX_PER_DAY; }, [range, today_date]);

  // Dynamic left column width: depends on longest object name (no wrapping)
  const leftColWidth = useMemo(() => {
    if (typeof document === 'undefined') return LEFT_COL_MIN;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return LEFT_COL_MIN;
    ctx.font = '500 12px Inter, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif';
    let maxW = 0;
    for (const obj of visibleObjects) {
      const w = ctx.measureText(obj.city || '').width;
      if (w > maxW) maxW = w;
    }
    // Labels in non-object rows
    ctx.font = '600 12px Inter, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif';
    for (const label of ['📚 Обучение', '🌴 Отпуска']) {
      const w = ctx.measureText(label).width;
      if (w > maxW) maxW = w;
    }
    return Math.max(LEFT_COL_MIN, Math.min(LEFT_COL_MAX, Math.ceil(maxW) + LEFT_COL_PADDING));
  }, [visibleObjects]);

  // Авто-скролл к сегодняшнему дню — через window (страница скроллится целиком, не внутри container)
  useEffect(() => { if (todayOffset !== null) { const scrollLeft = Math.max(0, todayOffset - window.innerWidth / 3); window.scrollTo({ left: scrollLeft, behavior: "smooth" }); } }, [todayOffset]);

  const totalWidth = range.totalDays * PX_PER_DAY;
  const [tooltipObj, setTooltipObj] = useState<TimelineObject | null>(null);
  const [tooltipPos, setTooltipPos] = useState({ top: 0, left: 0 });
  const [spTooltip, setSpTooltip] = useState<{ obj: TimelineObject; index: number; top: number; left: number } | null>(null);
  const handleTripClick = useCallback((trip: Trip) => { if (onSelectTrip) onSelectTrip(trip); }, [onSelectTrip]);
  const vacationBars = useMemo(() => mergeVacationBars(vacations, range.start, specialists), [vacations, range.start, specialists]);


  const renderLeftRow = (row: typeof rows[0], idx: number) => {
    if (row.type === "object" && row.data) {
      const obj = row.data;
      return (
        <div key={obj.id} style={{ height: ROW_HEIGHT, borderBottom: `1px solid ${BORDER}`, display: "flex", alignItems: "center", padding: "0 12px", gap: 8, background: showArchived ? ARCHIVED_BG : (idx % 2 === 0 ? "transparent" : "rgba(0,0,0,0.015)"), opacity: showArchived ? 0.8 : 1, cursor: "default" }} onMouseEnter={(e) => { const rect = (e.currentTarget as HTMLElement).getBoundingClientRect(); setTooltipObj(obj); setTooltipPos({ top: rect.top, left: rect.right }); }} onMouseLeave={() => setTooltipObj(null)}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 12, fontWeight: 500, color: TEXT_BRIGHT, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{obj.city}</div>
            {(obj.purpose || obj.equipment) && <div style={{ fontSize: 11, color: TEXT_DIM, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", marginTop: 1 }}>{[obj.purpose, obj.equipment].filter(Boolean).join(" · ")}</div>}
          </div>
        </div>
      );
    } else if (row.type === "training") {
      return (
        <div key="training" style={{ height: ROW_HEIGHT, borderBottom: `1px solid ${BORDER}`, display: "flex", alignItems: "center", padding: "0 12px", background: "rgba(139,92,246,0.04)", borderLeft: "3px solid #8b5cf6", gap: 8 }}>
          <div style={{ flex: 1, fontSize: 12, fontWeight: 600, color: "#8b5cf6" }}>📚 Обучение</div>
        </div>
      );
    } else if (row.type === "vacation") {
      return (
        <div key="vacation" style={{ height: ROW_HEIGHT, borderBottom: `1px solid ${BORDER}`, display: "flex", alignItems: "center", padding: "0 12px", background: "rgba(245,158,11,0.04)", borderLeft: "3px solid #f59e0b", gap: 8 }}>
          <div style={{ flex: 1, fontSize: 12, fontWeight: 600, color: "#f59e0b" }}>🌴 Отпуска</div>
        </div>
      );
    }
    return null;
  };

  const renderRightRow = (row: typeof rows[0], idx: number) => {
    if (row.type === "object" && row.data) {
      const obj = row.data; const objPeriods = servicePeriods.filter(p => p.objectId === obj.id);
      const sortedTrips = [...obj.trips].sort((a, b) => parseDate(a.start).getTime() - parseDate(b.start).getTime());
      const tripBars = sortedTrips.map(trip => { const tStart = parseDate(trip.start); const tEnd = parseDate(trip.end); const left = diffDays(range.start, tStart) * PX_PER_DAY; const width = (diffDays(tStart, tEnd) + 1) * PX_PER_DAY; const names = trip.specialistIds.map(id => specialists.find(s => s.id === id)?.name || id); return { trip, left, width, names }; });
      return (
        <div key={obj.id} style={{ height: ROW_HEIGHT, borderBottom: `1px solid ${BORDER}`, position: "relative", background: showArchived ? ARCHIVED_BG : (idx % 2 === 0 ? "transparent" : "rgba(0,0,0,0.015)"), opacity: showArchived ? 0.8 : 1 }}>
          {/* === СЛОЙ 1 (z-2): Стеклянная полоса периода услуг (кликабельная для редактирования) === */}
          {objPeriods.map((period, pi) => {
            const pStart = parseDate(period.start); const pEnd = parseDate(period.end);
            const startLeft = diffDays(range.start, pStart) * PX_PER_DAY;
            const width = (diffDays(pStart, pEnd) + 1) * PX_PER_DAY;
            if (startLeft + width < 0 || startLeft > totalWidth) return null;
            return (
              <div key={`sp-glass-${pi}`} style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, pointerEvents: "none", zIndex: 2 }}>
                <div
                  data-testid="service-bar"
                  onClick={() => { setSpTooltip(null); if (onEditServicePeriod) onEditServicePeriod(obj.id); }}
                  style={{ position: "absolute", top: 6, left: Math.max(startLeft, 0), width: Math.max(width - 2, PX_PER_DAY), height: ROW_HEIGHT - 10, background: "rgba(37,99,235,0.12)", backdropFilter: "blur(2px)", WebkitBackdropFilter: "blur(2px)", border: "1px solid rgba(37,99,235,0.25)", borderRadius: 4, boxShadow: "inset 0 1px 0 rgba(255,255,255,0.3)", cursor: "pointer", pointerEvents: "auto", transition: "all 0.15s ease" }}
                  onMouseEnter={(e) => { (e.currentTarget).style.background = "rgba(37,99,235,0.22)"; (e.currentTarget).style.borderColor = "rgba(37,99,235,0.5)"; const rect = (e.currentTarget as HTMLElement).getBoundingClientRect(); const estH = 90 + objPeriods.length * 26; const top = Math.max(8, Math.min(rect.bottom + 8, window.innerHeight - estH - 8)); const left = Math.max(8, Math.min(rect.left, window.innerWidth - 390)); setSpTooltip({ obj, index: pi, top, left }); }}
                  onMouseLeave={(e) => { (e.currentTarget).style.background = "rgba(37,99,235,0.12)"; (e.currentTarget).style.borderColor = "rgba(37,99,235,0.25)"; setSpTooltip(null); }}
                />
              </div>
            );
          })}

          {/* === СЛОЙ 2 (z-4): Плашки командировок === */}
          {tripBars.map((tb, ti) => {
            const displayName = tb.names.length <= 3 ? tb.names.join(", ") : `${tb.names.slice(0, 2).join(", ")} +${tb.names.length - 2}`;
            return (
              <button key={`trip-${ti}`} data-testid="trip-bar" onClick={() => handleTripClick(tb.trip)} style={{ position: "absolute", top: 8, left: tb.left, width: Math.max(tb.width - 2, PX_PER_DAY - 2), height: TRIP_BAR_H, background: TRIP_BAR_COLOR, border: "none", borderRadius: 5, color: "#fff", fontSize: 11, fontWeight: 600, fontFamily: "'JetBrains Mono', monospace", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", padding: "0 4px", overflow: "hidden", boxShadow: `0 2px 4px ${TRIP_BAR_COLOR}30`, transition: "all 0.15s ease", zIndex: 4 }} onMouseEnter={(e) => { (e.currentTarget).style.background = TRIP_BAR_HOVER; (e.currentTarget).style.transform = "scale(1.02)"; (e.currentTarget).style.zIndex = "10"; }} onMouseLeave={(e) => { (e.currentTarget).style.background = TRIP_BAR_COLOR; (e.currentTarget).style.transform = "scale(1)"; (e.currentTarget).style.zIndex = "4"; }} title={"Командировка: " + formatDateRangeFull(tb.trip.start, tb.trip.end) + (tb.trip.travelPeriods && tb.trip.travelPeriods.length > 0 ? "\n🚀 В дороге: " + tb.trip.travelPeriods.map(tp => { const days = diffDays(parseDate(tp.start), parseDate(tp.end)) + 1; return `${formatDateRangeFull(tp.start, tp.end)} (${days} ${pluralDays(days)})`; }).join("; ") : "")}>
                <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{displayName}</span>
              </button>
            );
          })}

          {/* === СЛОЙ 2b (z-5): Периоды в дороге (🚀) — в ОДНОЙ строке с командировками, выравнивание по НИЗУ плашек (общая база BAR_BOTTOM), непрозрачный светло-серый градиент, высота ~95% от плашки командировки === */}
          {sortedTrips.flatMap((trip, ti) => (trip.travelPeriods || []).map((tp, tpi) => {
            const tpStart = parseDate(tp.start); const tpEnd = parseDate(tp.end);
            const left = diffDays(range.start, tpStart) * PX_PER_DAY;
            const width = (diffDays(tpStart, tpEnd) + 1) * PX_PER_DAY;
            if (left + width < 0 || left > totalWidth) return null;
            const days = diffDays(tpStart, tpEnd) + 1;
            return (
              <div key={`travel-${ti}-${tpi}`} role="button" tabIndex={0} data-testid="travel-bar"
                onClick={() => handleTripClick(trip)}
                style={{ position: "absolute", top: BAR_BOTTOM - TRAVEL_BAR_H, left: Math.max(left, 0), width: Math.max(width - 2, 16), height: TRAVEL_BAR_H, background: TRAVEL_BAR_BG, border: "1px solid #94a3b8", borderRadius: 5, color: "#334155", fontSize: 11, fontWeight: 700, fontFamily: "'JetBrains Mono', monospace", textShadow: "0 1px 0 rgba(255,255,255,0.7)", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 3, padding: 0, overflow: "hidden", boxShadow: TRAVEL_BAR_SHADOW, zIndex: 5, lineHeight: 1, transition: "all 0.15s ease" }}
                onMouseEnter={(e) => { const el = e.currentTarget as HTMLElement; el.style.background = TRAVEL_BAR_BG_HOVER; el.style.boxShadow = TRAVEL_BAR_SHADOW_HOVER; el.style.zIndex = "11"; }}
                onMouseLeave={(e) => { const el = e.currentTarget as HTMLElement; el.style.background = TRAVEL_BAR_BG; el.style.boxShadow = TRAVEL_BAR_SHADOW; el.style.zIndex = "5"; }}
                title={`🚀 В дороге: ${formatDateRangeFull(tp.start, tp.end)} (${days} ${pluralDays(days)})\nКлик — открыть командировку`}>
                <TravelRocket />
                {width >= 60 && <span style={{ whiteSpace: "nowrap" }}>{days} {pluralDays(days)}</span>}
              </div>
            );
          }))}

          {/* === СЛОЙ 3 (z-10): ТОЛЬКО маркеры начала/конца услуг === */}
          {objPeriods.map((period, pi) => {
            const pStart = parseDate(period.start);
            const pEnd = parseDate(period.end);
            const startLeft = diffDays(range.start, pStart) * PX_PER_DAY;
            const endLeft = (diffDays(range.start, pEnd) + 1) * PX_PER_DAY;
            if (startLeft > totalWidth && endLeft > totalWidth) return null;
            return (
              <div key={`sp-mark-${pi}`} style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, pointerEvents: "none", zIndex: 10 }}>
                {/* Маркер НАЧАЛА услуг */}
                <div style={{ position: "absolute", top: 2, left: Math.max(startLeft - 6, 0), display: "flex", flexDirection: "column", alignItems: "center" }}>
                  <div style={{ width: 12, height: 12, borderRadius: "50%", background: MARKER_START_COLOR, border: "2px solid #fff", boxShadow: "0 1px 4px rgba(0,0,0,0.2)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 8, fontWeight: 800, color: "#fff", fontFamily: "'JetBrains Mono', monospace" }}>{pi + 1}</div>
                  <div style={{ width: 0, height: 0, borderLeft: "3px solid transparent", borderRight: "3px solid transparent", borderTop: `5px solid ${MARKER_START_COLOR}`, marginTop: -1 }} />
                  <div style={{ fontSize: 9, fontWeight: 700, color: MARKER_START_COLOR, fontFamily: "'JetBrains Mono', monospace", marginTop: 1, textShadow: "0 0 2px #fff" }}>{pStart.getDate()}</div>
                </div>
                {/* Маркер КОНЦА услуг */}
                <div style={{ position: "absolute", top: 2, left: Math.max(endLeft - 6, 0), display: "flex", flexDirection: "column", alignItems: "center" }}>
                  <div style={{ width: 12, height: 12, borderRadius: "50%", background: MARKER_END_COLOR, border: "2px solid #fff", boxShadow: "0 1px 4px rgba(0,0,0,0.2)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 8, fontWeight: 800, color: "#fff", fontFamily: "'JetBrains Mono', monospace" }}>{pi + 1}</div>
                  <div style={{ width: 0, height: 0, borderLeft: "3px solid transparent", borderRight: "3px solid transparent", borderTop: `5px solid ${MARKER_END_COLOR}`, marginTop: -1 }} />
                  <div style={{ fontSize: 9, fontWeight: 700, color: MARKER_END_COLOR, fontFamily: "'JetBrains Mono', monospace", marginTop: 1, textShadow: "0 0 2px #fff" }}>{pEnd.getDate()}</div>
                </div>
              </div>
            );
          })}
        </div>
      );
    }
    if (row.type === "training") {
      return (
        <div key="training" style={{ height: ROW_HEIGHT, borderBottom: `1px solid ${BORDER}`, position: "relative", background: "transparent" }}>
          {trainings.map((tr) => {
            const trStart = parseDate(tr.start); const trEnd = parseDate(tr.end); const left = diffDays(range.start, trStart) * PX_PER_DAY; const width = (diffDays(trStart, trEnd) + 1) * PX_PER_DAY; const spec = specialists.find(s => s.id === tr.specialistId);
            if (left + width < 0 || left > totalWidth) return null;
            return (
              <div key={tr.id} data-testid="training-bar" style={{ position: "absolute", top: 8, left: Math.max(left, 0), width: Math.max(width - 2, PX_PER_DAY), height: ROW_HEIGHT - 12, background: TRAINING_BAR_COLOR, border: "none", borderRadius: 5, color: "#fff", fontSize: 11, fontWeight: 600, fontFamily: "'JetBrains Mono', monospace", display: "flex", alignItems: "center", justifyContent: "center", padding: "0 4px", overflow: "hidden", boxShadow: `0 2px 4px ${TRAINING_BAR_COLOR}30`, zIndex: 4, opacity: 0.9, cursor: "pointer" }} title={`📚 ${spec?.name || tr.specialistId}: ${tr.title} (${formatDateRangeFull(tr.start, tr.end)}) — клик=редактировать, ПКМ=удалить`} onClick={() => { if (onEditTraining) onEditTraining(tr); }} onContextMenu={(e) => { e.preventDefault(); if (onDeleteTraining && confirm(`Удалить обучение «${tr.title}»?`)) onDeleteTraining(tr.id); }}>
                <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>📚 {spec?.name || tr.specialistId}</span>
              </div>
            );
          })}
        </div>
      );
    }
    if (row.type === "vacation") {
      return (
        <div key="vacation" style={{ height: ROW_HEIGHT, borderBottom: `1px solid ${BORDER}`, position: "relative", background: "transparent" }}>
          {vacationBars.map((bar, bi) => {
            if (bar.left + bar.width < 0 || bar.left > totalWidth) return null;
            const opacity = bar.count > 1 ? 0.45 : 0.35;
            return (
              <div key={`vac-bar-${bi}`} data-testid="vacation-bar" style={{ position: "absolute", top: 6, left: Math.max(bar.left, 0), width: Math.max(bar.width - 2, PX_PER_DAY), height: ROW_HEIGHT - 10, background: VACATION_GLASS, backdropFilter: bar.count > 1 ? "blur(8px)" : "blur(4px)", WebkitBackdropFilter: bar.count > 1 ? "blur(8px)" : "blur(4px)", border: `1px solid rgba(245, 158, 11, ${opacity})`, borderRadius: 6, color: "#92400e", fontSize: 11, fontWeight: 600, fontFamily: "'JetBrains Mono', monospace", display: "flex", alignItems: "center", justifyContent: "center", padding: "0 6px", overflow: "hidden", boxShadow: bar.count > 1 ? "0 2px 12px rgba(245,158,11,0.15), inset 0 1px 0 rgba(255,255,255,0.3)" : "0 1px 4px rgba(245,158,11,0.1)", cursor: "pointer", zIndex: 4, transition: "all 0.15s ease" }} title={bar.count > 1 ? `🌴 ${bar.count} отпуска: ${bar.names.join(", ")} — клик=редактировать, ПКМ=удалить` : `🌴 ${bar.names[0]} — клик=редактировать, ПКМ=удалить`} onClick={() => { if (onEditVacation && vacations.length > 0) { const vac = vacations.find(v => { const vStart = parseDate(v.start); const vEnd = parseDate(v.end); return vStart >= bar.start && vStart <= bar.end; }); if (vac) onEditVacation(vac); } }} onContextMenu={(e) => { e.preventDefault(); if (onDeleteVacation && vacations.length > 0) { const vac = vacations.find(v => { const vStart = parseDate(v.start); return vStart >= bar.start; }); if (vac && confirm(`Удалить отпуск ${bar.names[0]}?`)) onDeleteVacation(vac.id); } }}>
                <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{bar.count > 1 ? `🌴 ×${bar.count}` : "🌴"} {bar.names.length <= 2 ? bar.names.join(", ") : `${bar.names[0]} +${bar.names.length - 1}`}</span>
              </div>
            );
          })}
        </div>
      );
    }
    return <div key={row.type} style={{ height: ROW_HEIGHT, borderBottom: `1px solid ${BORDER}`, position: "relative", background: "transparent" }} />;
  };

  if (rows.length <= 1 && !showArchived) return <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", color: TEXT_DIM, padding: 40, fontFamily: "'Inter', sans-serif" }}>Нет данных. Добавьте командировку, чтобы начать.</div>;
  if (rows.length <= 1 && showArchived) return <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", color: TEXT_DIM, padding: 40, fontFamily: "'Inter', sans-serif" }}>📦 Архив пуст.</div>;

  return (
    <div style={{ background: BG, position: "relative", fontFamily: "'Inter', -apple-system, sans-serif" }}>
      <style>{`
        @keyframes tsa-flame-outer { 0%,100% { transform: scaleY(0.72) scaleX(0.92); opacity: 0.85; } 50% { transform: scaleY(1.18) scaleX(1.06); opacity: 1; } }
        @keyframes tsa-flame-core { 0%,100% { transform: scaleY(0.65); opacity: 0.9; } 50% { transform: scaleY(1.25); opacity: 1; } }
        @keyframes tsa-spark { 0% { transform: translateY(0); opacity: 0.9; } 100% { transform: translateY(6px); opacity: 0; } }
        .tsa-flame-outer { transform-box: fill-box; transform-origin: 50% 0%; animation: tsa-flame-outer 0.32s ease-in-out infinite; }
        .tsa-flame-core { transform-box: fill-box; transform-origin: 50% 0%; animation: tsa-flame-core 0.24s ease-in-out infinite 0.1s; }
        .tsa-spark { animation: tsa-spark 0.55s linear infinite; }
        .tsa-spark2 { animation: tsa-spark 0.55s linear infinite 0.28s; }
        @media (prefers-reduced-motion: reduce) { .tsa-flame-outer, .tsa-flame-core, .tsa-spark, .tsa-spark2 { animation: none; } }
      `}</style>
      {tooltipObj && <ObjectTooltip obj={tooltipObj} servicePeriods={servicePeriods} position={tooltipPos} />}
      {spTooltip && <ServicePeriodsTooltip obj={spTooltip.obj} periods={servicePeriods.filter(p => p.objectId === spTooltip.obj.id)} currentIndex={spTooltip.index} position={{ top: spTooltip.top, left: spTooltip.left }} />}
      <div style={{ minWidth: leftColWidth + totalWidth }}>
          {/* zIndex: 30 — выше fixed тулбара (z-20), столбца объектов (z-25) и плашек (z-22). Строка дат НАЕЗЖАЕТ на всё, закрывая и тулбар, и столбец, и плашки. top: 0 — прилипает к самому верху viewport. */}
          <div style={{ position: "sticky", top: 0, zIndex: 30, display: "flex", height: HEADER_HEIGHT, borderBottom: `1px solid ${BORDER}`, background: "rgba(255,255,255,0.98)" }}>
            <div style={{ position: "sticky", left: 0, zIndex: 35, width: leftColWidth, minWidth: leftColWidth, height: HEADER_HEIGHT, borderBottom: `1px solid ${BORDER}`, display: "flex", alignItems: "center", padding: "0 12px", fontSize: 11, fontWeight: 600, color: TEXT_DIM, letterSpacing: "0.5px", textTransform: "uppercase", background: "rgba(255,255,255,0.98)" }}>{showArchived ? "📦 Архив — Объект" : "Объект"}</div>
            <div style={{ width: totalWidth, position: "relative" }}>
              <GridOverlay totalDays={range.totalDays} px={PX_PER_DAY} months={months} rangeStart={range.start} showDayLines={false} showMonthLines={true} showWeekend={true} />
              <div style={{ height: 32, position: "relative" }}>{months.map((m, i) => <div key={i} data-testid={`monthcell-${i}`} style={{ position: "absolute", top: 0, left: m.left, width: m.width, height: 32, display: "flex", alignItems: "center", paddingLeft: 8, fontSize: 13, fontWeight: 600, color: TEXT_DIM }}>{m.label}</div>)}</div>
              <div style={{ height: 32, position: "relative" }}>{days.map((day, i) => { const weekend = isWeekend(day); const isToday = diffDays(day, today_date) === 0; return (<div key={i} data-testid={`daycell-${i}`} style={{ position: "absolute", top: 0, left: i * PX_PER_DAY, width: PX_PER_DAY, height: 32, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", fontSize: 10, fontFamily: "'JetBrains Mono', monospace", fontWeight: isToday ? 700 : 500, color: isToday ? "#2563eb" : weekend ? "#dc2626" : TEXT_DIM, lineHeight: 1.2 }}><span>{formatDay(day)}</span><span style={{ fontSize: 8, opacity: 0.7 }}>{formatDayWeekday(day)}</span></div>); })}</div>
            </div>
          </div>
          {/* zIndex: 22 — ВЫШЕ fixed тулбара (z-20), но НИЖЕ строки дат (z-30) и столбца объектов (z-25). При вертикальной прокрутке плашки командировок заезжают НА тулбар (22 > 20), а столбец (z-25) и строка дат (z-30) остаются поверх. position: relative создаёт stacking context для корректной работы z-index детей. */}
          <div style={{ display: "flex", position: "relative", zIndex: 22 }}>
            {/* zIndex: 25 — ВЫШЕ плашек (z-22) и тулбара (z-20), но НИЖЕ строки дат (z-30). Столбец объектов заезжает НА тулбар и НА плашки, но ПОД строку дат при вертикальной прокрутке. left:0 + top:0 — не уезжает ни горизонтально, ни вертикально. */}
            <div style={{ position: "sticky", left: 0, top: 0, zIndex: 25, width: leftColWidth, minWidth: leftColWidth, background: CARD_BG, borderRight: `1px solid ${BORDER}` }}>{rows.map((row, idx) => renderLeftRow(row, idx))}</div>
            <div style={{ width: totalWidth, position: "relative" }}>
              <GridOverlay totalDays={range.totalDays} px={PX_PER_DAY} months={months} rangeStart={range.start} showDayLines={true} showMonthLines={true} showWeekend={true} />
              {todayOffset !== null && <div style={{ position: "absolute", top: 0, bottom: 0, left: todayOffset, width: 2, background: "#2563eb", zIndex: 8, pointerEvents: "none" }}><div style={{ position: "absolute", top: -6, left: -4, width: 10, height: 10, borderRadius: "50%", background: "#2563eb", boxShadow: "0 0 8px rgba(37,99,235,0.4)" }} /></div>}
              {rows.map((row, idx) => renderRightRow(row, idx))}
            </div>
          </div>
        </div>
    </div>
  );
}
