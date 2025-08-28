// Road to Rio – SPA React + Tailwind (mobile‑first)
// Requisitos clave:
// - Un solo archivo, export default function App()
// - Sin backend: todo en localStorage bajo la clave "gymbuddy_v1" sin expiración
// - 3 perfiles fijos: Balta, Tincho, Valen
// - Tabs: Entrenar / Historial / Progreso / Ajustes
// - PRs como lista (sin gráficos), priorizando mayor peso y luego más reps (si persiste empate, el más reciente)
// - Íconos sólo para Pecho/Hombro/Tríceps (ver mapeo más abajo)
// - NO usar IIFEs dentro de JSX

import { useEffect, useMemo, useState } from "react";

// ==========================
// Constantes y utilidades
// ==========================
const LS_KEY = "gymbuddy_v1"; // mantenemos compatibilidad con la clave solicitada

const PROFILES = ["Balta", "Tincho", "Valen"] as const;
type ProfileId = (typeof PROFILES)[number];

// Días
const DAYS = {
  pecho_hombro_triceps: "Pecho · Hombro · Tríceps",
  espalda_biceps: "Espalda · Bíceps",
  piernas: "Piernas",
} as const;

type DayId = keyof typeof DAYS;

// Ejercicios por grupo
const EXERCISES = {
  Pecho: [
    "Press de banca",
    "Press de banca inclinado",
    "Aperturas en contractor de pecho",
  ],
  Hombro: ["Elevaciones laterales", "Press militar"],
  Tríceps: [
    "Extensiones de tríceps en polea alta tras nuca",
    "Tríceps pushdown en polea",
  ],
  Espalda: [
    "Jalones al pecho",
    "Remo en máquina horizontal",
    "Remo en máquina hammer (agarre neutro)",
    "Aducción escapular en máquina",
  ],
  Bíceps: [
    "Curl de bíceps en banco Scott / predicador",
    "Curl de bíceps martillo",
  ],
  Piernas: [
    "Prensa",
    "Extensión de cuádriceps",
    "Curl de isquiotibiales sentado",
    "Curl de isquiotibiales tumbado",
    "Elevación de pantorrillas de pie",
    "Sentadillas en multipower",
  ],
} as const;

// Mapeo día -> grupos
const DAY_GROUPS: Record<DayId, (keyof typeof EXERCISES)[]> = {
  pecho_hombro_triceps: ["Pecho", "Hombro", "Tríceps"],
  espalda_biceps: ["Espalda", "Bíceps"],
  piernas: ["Piernas"],
};

// Mapeo ejercicios con iconos (sólo Pecho/Hombro/Tríceps)
const ICONS: Record<string, string> = {
  "Press de banca": "/icons/press banca.png",
  "Press de banca inclinado": "/icons/press inclinado.png",
  "Aperturas en contractor de pecho": "/icons/aperturas pecho.png",
  "Elevaciones laterales": "/icons/vuelos laterales.png",
  "Press militar": "/icons/press militar.png",
  "Extensiones de tríceps en polea alta tras nuca": "/icons/tricep nuca polea.png",
  "Tríceps pushdown en polea": "/icons/Tríceps pushdown polea.png",
};

function getIcon(exerciseName: string): string | null {
  return ICONS[exerciseName] ?? null;
}

function iconSrcFor(fullName: string): string | null {
  // fullName puede venir como "Grupo: Ejercicio" o solo nombre
  const idx = fullName.indexOf(":");
  const name = idx >= 0 ? fullName.slice(idx + 1).trim() : fullName.trim();
  return getIcon(name);
}

// Utilidad: convertir peso a número (acepta coma o punto y espacios). No numérico -> 0
export function weightToNumber(input: string | number): number {
  if (typeof input === "number") return Number.isFinite(input) ? input : 0;
  const cleaned = String(input).replace(/\s+/g, "").replace(",", ".");
  const num = parseFloat(cleaned);
  return Number.isFinite(num) ? num : 0;
}

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  return (
    d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "2-digit" }) +
    " · " +
    d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })
  );
}

function uid(): string {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

// Tipos de datos
export type SetEntry = { id: string; weight: number; reps: number };
export type ExerciseEntry = { name: string; notes?: string; sets: SetEntry[] };
export type Workout = { id: string; dayId: DayId; createdAt: string; exercises: ExerciseEntry[] };
export type Store = {
  version: 1;
  profiles: Record<ProfileId, { workouts: Workout[] }>;
};

// ========= Migración/robustez del store =========
function migrateStore(raw: any): Store {
  const base: Store = {
    version: 1,
    profiles: {
      Balta: { workouts: [] },
      Tincho: { workouts: [] },
      Valen: { workouts: [] },
    },
  };
  if (!raw || typeof raw !== "object") return base;
  const src = raw.profiles && typeof raw.profiles === "object" ? raw.profiles : {};
  for (const p of PROFILES) {
    const w = Array.isArray(src?.[p]?.workouts) ? src[p].workouts : [];
    base.profiles[p] = { workouts: w };
  }
  return base;
}

// Carga y guardado en localStorage
function loadStore(): Store {
  const raw = localStorage.getItem(LS_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      const migrated = migrateStore(parsed);
      localStorage.setItem(LS_KEY, JSON.stringify(migrated));
      return migrated;
    } catch {
      // si está corrupto, re-inicializamos
    }
  }
  const empty = migrateStore(null);
  localStorage.setItem(LS_KEY, JSON.stringify(empty));
  return empty;
}

function saveStore(store: Store) {
  localStorage.setItem(LS_KEY, JSON.stringify(store));
}

// Comparador PR: mayor peso gana; si empata, más reps; si sigue empate, más reciente
function isBetterPR(a: { weight: number; reps: number; date: string }, b: { weight: number; reps: number; date: string }): boolean {
  if (a.weight !== b.weight) return a.weight > b.weight;
  if (a.reps !== b.reps) return a.reps > b.reps;
  return new Date(a.date).getTime() > new Date(b.date).getTime();
}

function humanKg(n: number): string {
  if (Number.isInteger(n)) return String(n);
  const s = n.toFixed(1);
  return s.endsWith(".0") ? String(Math.round(n)) : s;
}

// ==========================
// Componentes UI básicos
// ==========================
function Card({ children, className = "" }: { children: any; className?: string }) {
  return <div className={"rounded-2xl border border-slate-200 bg-white p-4 shadow-sm " + className}>{children}</div>;
}

function SectionTitle({ children }: { children: any }) {
  return <h2 className="text-lg font-semibold text-slate-800 mb-2">{children}</h2>;
}

function PrimaryButton({ children, onClick, className = "", type = "button", disabled }: { children: any; onClick?: () => void; className?: string; type?: "button" | "submit" | "reset"; disabled?: boolean }) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={
        "active:scale-[0.99] rounded-xl px-4 py-2 font-medium text-white shadow bg-slate-900 disabled:opacity-50 disabled:cursor-not-allowed " +
        className
      }
    >
      {children}
    </button>
  );
}

function DangerButton({ children, onClick, className = "" }: { children: any; onClick?: () => void; className?: string }) {
  return (
    <button onClick={onClick} className={"active:scale-[0.99] rounded-xl px-4 py-2 font-medium text-white shadow bg-red-600 " + className}>
      {children}
    </button>
  );
}

function Pill({ active, label, onClick }: { active: boolean; label: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className={"px-3 py-1 rounded-full border text-sm mr-2 mb-2 " + (active ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 bg-white text-slate-700")}> {label} </button>
  );
}

// ==========================
// App
// ==========================
export default function App() {
  // Estado base
  const [store, setStore] = useState<Store>(() => loadStore());
  const [activeProfile, setActiveProfile] = useState<ProfileId | null>(null);
  const [tab, setTab] = useState<"entrenar" | "historial" | "progreso" | "ajustes">("entrenar");

  // Entrenar: estado del formulario
  const [dayId, setDayId] = useState<DayId>("pecho_hombro_triceps");
  const availableExercises = useMemo(() => {
    const groups = DAY_GROUPS[dayId];
    const list: { group: keyof typeof EXERCISES; name: string }[] = [];
    groups.forEach((g) => EXERCISES[g].forEach((name) => list.push({ group: g, name })));
    return list;
  }, [dayId]);

  const [selectedNames, setSelectedNames] = useState<string[]>(() => []);
  const [exerciseEditors, setExerciseEditors] = useState<Record<string, { notes: string; sets: { id: string; weight: string; reps: string }[] }>>({});

  // Inicializar selección por día (todos activos por defecto)
  useEffect(() => {
    const names = availableExercises.map((e) => e.name);
    setSelectedNames(names);
    const nextEditors: Record<string, { notes: string; sets: { id: string; weight: string; reps: string }[] }> = {};
    names.forEach((n) => {
      nextEditors[n] = {
        notes: exerciseEditors[n]?.notes ?? "",
        sets: exerciseEditors[n]?.sets?.length ? exerciseEditors[n].sets : [{ id: uid(), weight: "", reps: "" }],
      };
    });
    setExerciseEditors(nextEditors);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dayId]);

  // Persistencia
  useEffect(() => {
    saveStore(store);
  }, [store]);

  // Guardar entrenamiento
  function saveWorkout() {
    if (!activeProfile) return;
    const exEntries: ExerciseEntry[] = selectedNames.map((name) => {
      const ed = exerciseEditors[name] ?? { notes: "", sets: [] };
      const sets: SetEntry[] = (ed.sets || []).map((s) => ({ id: s.id || uid(), weight: weightToNumber(s.weight), reps: Math.max(0, parseInt(String(s.reps || 0))) || 0 }));
      return { name, notes: ed.notes?.trim() || undefined, sets };
    });

    const workout: Workout = { id: uid(), dayId, createdAt: new Date().toISOString(), exercises: exEntries };

    const next = structuredClone(store) as Store;
    const profile = next.profiles[activeProfile] ?? (next.profiles[activeProfile] = { workouts: [] });
    profile.workouts.unshift(workout);
    setStore(next);

    // Reset sets a 1 línea vacía (mantenemos selección y notas)
    const resetEditors: typeof exerciseEditors = {};
    selectedNames.forEach((n) => {
      resetEditors[n] = { notes: "", sets: [{ id: uid(), weight: "", reps: "" }] };
    });
    setExerciseEditors(resetEditors);
    alert("Entrenamiento guardado ✅");
  }

  // Computar PRs del perfil activo
  const prs = useMemo(() => {
    if (!activeProfile) return [] as { name: string; weight: number; reps: number; date: string }[];
    const map = new Map<string, { name: string; weight: number; reps: number; date: string }>();
    const workouts = store.profiles[activeProfile]?.workouts ?? [];
    for (const w of workouts) {
      for (const ex of w.exercises) {
        for (const set of ex.sets) {
          const candidate = { name: ex.name, weight: set.weight, reps: set.reps, date: w.createdAt };
          const prev = map.get(ex.name);
          if (!prev || isBetterPR(candidate, prev)) map.set(ex.name, candidate);
        }
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [activeProfile, store]);

  // ==============
  // Sanity checks (dev only)
  // ==============
  if (import.meta?.env?.DEV) {
    // weightToNumber
    console.assert(weightToNumber("12,5") === 12.5, "weightToNumber con coma falla");
    console.assert(weightToNumber("12.5") === 12.5, "weightToNumber con punto falla");
    console.assert(weightToNumber("abc") === 0, "weightToNumber no numérico falla");
    console.assert(weightToNumber(" 12 , 5 ") === 12.5, "weightToNumber con espacios falla");
    console.assert(weightToNumber(0) === 0, "weightToNumber con 0 falla");

    // Días requeridos
    console.assert(
      Object.keys(DAYS).includes("pecho_hombro_triceps") &&
        Object.keys(DAYS).includes("espalda_biceps") &&
        Object.keys(DAYS).includes("piernas"),
      "Días requeridos no presentes"
    );

    // PR comparator quick tests
    const d = new Date().toISOString();
    const A = { weight: 100, reps: 5, date: d };
    const B = { weight: 90, reps: 10, date: d };
    console.assert(isBetterPR(A, B) === true, "PR: mayor peso debe ganar");
    const C = { weight: 100, reps: 6, date: d };
    console.assert(isBetterPR(C, A) === true, "PR: empate peso → más reps gana");

    // Iconos
    console.assert(!!getIcon("Press de banca"), "Icono debe existir para Press de banca");
    console.assert(!getIcon("Jalones al pecho"), "No debe existir icono para Jalones al pecho");
    console.assert(iconSrcFor("Pecho: Press de banca") === getIcon("Press de banca"), "iconSrcFor vs getIcon deben coincidir");
    console.assert(!getIcon("Remo en máquina horizontal"), "No debe existir icono para Remo en máquina horizontal");

    // Migración del store
    const broken = { version: 1, profiles: { Balta: { workouts: [] } } };
    const migrated = migrateStore(broken);
    console.assert(Array.isArray(migrated.profiles.Balta.workouts), "Migration mantiene Balta");
    console.assert(Array.isArray(migrated.profiles.Tincho.workouts), "Migration crea Tincho");
    console.assert(Array.isArray(migrated.profiles.Valen.workouts), "Migration crea Valen");

    // Fallbacks defensivos
    const maybe = (migrated as any).profiles["NoExiste"]?.workouts ?? [];
    console.assert(Array.isArray(maybe), "Fallback de workouts inexistente debe ser array");
  }

  // ==========================
  // Render
  // ==========================
  return (
    <div className="min-h-screen bg-slate-50 text-slate-800">
      {/* Header */}
      <header className="sticky top-0 z-10 bg-white/80 backdrop-blur border-b border-slate-200">
        <div className="mx-auto max-w-md px-4 py-3 flex items-center gap-3">
          <div className="shrink-0 w-10 h-10 rounded-xl bg-slate-900 text-white grid place-items-center font-bold">RR</div>
          <div className="flex-1">
            <h1 className="text-xl font-bold leading-tight">road to rio</h1>
            <p className="text-xs text-slate-500 -mt-0.5">Perfiles, registro y progreso</p>
          </div>
          {activeProfile && (
            <div className="flex items-center gap-2 ml-auto">
              <button
                className="rounded-lg border border-slate-300 px-2 py-1 text-xs"
                onClick={() => setActiveProfile(null)}
                title="Volver a perfiles"
              >
                Cambiar perfil
              </button>
              <select
                className="rounded-lg border border-slate-300 px-2 py-1 text-sm"
                value={activeProfile}
                onChange={(e) => setActiveProfile(e.target.value as ProfileId)}
              >
                {PROFILES.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </div>
          )}
        </div>
      </header>

      {/* Contenido principal */}
      <main className="mx-auto max-w-md px-4 py-4">
        {!activeProfile ? (
          <ChooseProfile onChoose={setActiveProfile} />
        ) : (
          <>
            <Tabs tab={tab} setTab={setTab} />

            {tab === "entrenar" && (
              <Entrenar
                dayId={dayId}
                setDayId={setDayId}
                availableExercises={availableExercises}
                selectedNames={selectedNames}
                setSelectedNames={setSelectedNames}
                editors={exerciseEditors}
                setEditors={setExerciseEditors}
                onSave={saveWorkout}
              />
            )}

            {tab === "historial" && (
              <Historial
                workouts={store.profiles[activeProfile]?.workouts ?? []}
                onDelete={(id) => {
                  const next = structuredClone(store) as Store;
                  const arr = next.profiles[activeProfile!].workouts;
                  next.profiles[activeProfile!].workouts = arr.filter((w) => w.id !== id);
                  setStore(next);
                }}
                onDeleteAll={() => {
                  const ok = confirm("Esto borrará TODO el historial de este perfil. ¿Continuar?");
                  if (!ok) return;
                  const next = structuredClone(store) as Store;
                  next.profiles[activeProfile!].workouts = [];
                  setStore(next);
                }}
              />
            )}

            {tab === "progreso" && (
              <Progreso
                prs={prs}
                onDeletePR={(pr) => {
                  const next = structuredClone(store) as Store;
                  const arr = next.profiles[activeProfile!].workouts;
                  outer: for (const w of arr) {
                    for (const ex of w.exercises) {
                      if (ex.name !== pr.name) continue;
                      const i = ex.sets.findIndex((s) => s.weight === pr.weight && s.reps === pr.reps);
                      if (i !== -1 && w.createdAt === pr.date) {
                        ex.sets.splice(i, 1);
                        break outer;
                      }
                    }
                  }
                  setStore(next);
                }}
              />
            )}

            {tab === "ajustes" && (
              <Ajustes
                onClearAll={() => {
                  const ok = confirm("¿Seguro que querés borrar TODOS los datos? Esto no se puede deshacer.");
                  if (!ok) return;
                  const empty = migrateStore(null);
                  saveStore(empty);
                  setStore(empty);
                  setActiveProfile(null);
                  setTab("entrenar");
                }}
              />
            )}
          </>
        )}
      </main>
    </div>
  );
}

// ==========================
// Subcomponentes
// ==========================
function ChooseProfile({ onChoose }: { onChoose: (p: ProfileId) => void }) {
  return (
    <div>
      <SectionTitle>Elegí tu perfil</SectionTitle>
      <div className="grid grid-cols-1 gap-3">
        {PROFILES.map((p) => (
          <Card key={p}>
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl bg-slate-900 text-white grid place-items-center text-lg font-bold">{p.slice(0, 1)}</div>
              <div className="flex-1">
                <div className="text-base font-semibold">{p}</div>
                <div className="text-xs text-slate-500">Perfil fijo</div>
              </div>
              <PrimaryButton onClick={() => onChoose(p as ProfileId)}>Usar</PrimaryButton>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}

function Tabs({ tab, setTab }: { tab: "entrenar" | "historial" | "progreso" | "ajustes"; setTab: (t: "entrenar" | "historial" | "progreso" | "ajustes") => void }) {
  const items = [
    { id: "entrenar", label: "Entrenar" },
    { id: "historial", label: "Historial" },
    { id: "progreso", label: "Progreso" },
    { id: "ajustes", label: "Ajustes" },
  ] as const;
  return (
    <div className="mb-4 grid grid-cols-4 gap-2">
      {items.map((t) => (
        <button
          key={t.id}
          onClick={() => setTab(t.id)}
          className={"rounded-xl px-3 py-2 text-sm font-medium border " + (tab === t.id ? "bg-slate-900 text-white border-slate-900" : "bg-white text-slate-700 border-slate-300")}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

function Entrenar({
  dayId,
  setDayId,
  availableExercises,
  selectedNames,
  setSelectedNames,
  editors,
  setEditors,
  onSave,
}: {
  dayId: DayId;
  setDayId: (d: DayId) => void;
  availableExercises: { group: keyof typeof EXERCISES; name: string }[];
  selectedNames: string[];
  setSelectedNames: (n: string[]) => void;
  editors: Record<string, { notes: string; sets: { id: string; weight: string; reps: string }[] }>;
  setEditors: React.Dispatch<React.SetStateAction<Record<string, { notes: string; sets: { id: string; weight: string; reps: string }[] }>>>;
  onSave: () => void;
}) {
  function toggle(name: string) {
    const on = new Set(selectedNames);
    on.has(name) ? on.delete(name) : on.add(name);
    setSelectedNames(Array.from(on));
  }

  const pills = availableExercises.map(({ group, name }) => ({ key: name, label: `${name}`, active: selectedNames.includes(name), onClick: () => toggle(name), group }));
  const selected = availableExercises.filter((e) => selectedNames.includes(e.name));

  return (
    <div className="space-y-4">
      <Card>
        <div className="flex items-center gap-2">
          <label className="text-sm text-slate-600">Día</label>
          <select className="ml-auto rounded-lg border border-slate-300 px-2 py-1 text-sm" value={dayId} onChange={(e) => setDayId(e.target.value as DayId)}>
            {(Object.keys(DAYS) as DayId[]).map((id) => (
              <option key={id} value={id}>{DAYS[id]}</option>
            ))}
          </select>
        </div>
        <div className="mt-3">
          <SectionTitle>Ejercicios</SectionTitle>
          <div>
            {pills.map((p) => (
              <Pill key={p.key} active={p.active} label={p.label} onClick={p.onClick} />
            ))}
          </div>
        </div>
      </Card>

      {selected.map(({ name, group }) => {
        const icon = getIcon(name);
        const ed = editors[name] || { notes: "", sets: [{ id: uid(), weight: "", reps: "" }] };
        return (
          <Card key={name}>
            <div className="flex items-center gap-3 mb-2">
              {icon ? <img src={icon} alt="icon" className="w-10 h-10 rounded-lg object-cover" /> : <div className="w-10 h-10 rounded-lg bg-slate-100 grid place-items-center text-slate-400 text-xs">—</div>}
              <div className="flex-1">
                <div className="font-semibold">{name}</div>
                <div className="text-xs text-slate-500">{group}</div>
              </div>
            </div>

            <div className="space-y-2">
              {ed.sets.map((s) => (
                <div key={s.id} className="grid grid-cols-5 gap-2 items-center">
                  <div className="col-span-2">
                    <label className="text-xs text-slate-500">Peso (kg)</label>
                    <input
                      inputMode="decimal"
                      placeholder="Ej: 12,5"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2"
                      value={s.weight}
                      onChange={(e) =>
                        setEditors((prev) => {
                          const next = { ...prev };
                          const cur = next[name] || { notes: "", sets: [] };
                          const sets = cur.sets.map((x) => (x.id === s.id ? { ...x, weight: e.target.value } : x));
                          next[name] = { ...cur, sets };
                          return next;
                        })
                      }
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="text-xs text-slate-500">Reps</label>
                    <input
                      inputMode="numeric"
                      placeholder="Ej: 8"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2"
                      value={s.reps}
                      onChange={(e) =>
                        setEditors((prev) => {
                          const next = { ...prev };
                          const cur = next[name] || { notes: "", sets: [] };
                          const sets = cur.sets.map((x) => (x.id === s.id ? { ...x, reps: e.target.value } : x));
                          next[name] = { ...cur, sets };
                          return next;
                        })
                      }
                    />
                  </div>
                  <div className="col-span-1 flex items-end">
                    <button
                      onClick={() =>
                        setEditors((prev) => {
                          const next = { ...prev };
                          const cur = next[name] || { notes: "", sets: [] };
                          const sets = cur.sets.filter((x) => x.id !== s.id);
                          next[name] = { ...cur, sets: sets.length ? sets : [{ id: uid(), weight: "", reps: "" }] };
                          return next;
                        })
                      }
                      className="text-xs text-red-600 underline"
                    >
                      Quitar
                    </button>
                  </div>
                </div>
              ))}
              <div>
                <button
                  onClick={() =>
                    setEditors((prev) => {
                      const next = { ...prev };
                      const cur = next[name] || { notes: "", sets: [] };
                      next[name] = { ...cur, sets: [...(cur.sets || []), { id: uid(), weight: "", reps: "" }] };
                      return next;
                    })
                  }
                  className="text-sm text-slate-700 underline"
                >
                  + Añadir serie
                </button>
              </div>
            </div>

            <div className="mt-3">
              <label className="text-xs text-slate-500">Notas</label>
              <textarea
                rows={2}
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
                placeholder="Opcional"
                value={ed.notes}
                onChange={(e) =>
                  setEditors((prev) => ({
                    ...prev,
                    [name]: { ...(prev[name] || { sets: [{ id: uid(), weight: "", reps: "" }] }), notes: e.target.value },
                  }))
                }
              />
            </div>
          </Card>
        );
      })}

      <div className="sticky bottom-4">
        <PrimaryButton className="w-full" onClick={onSave}>
          Guardar entrenamiento
        </PrimaryButton>
      </div>
    </div>
  );
}

function Historial({ workouts, onDelete, onDeleteAll }: { workouts: Workout[]; onDelete?: (id: string) => void; onDeleteAll?: () => void }) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  if (!workouts.length)
    return (
      <div className="space-y-3">
        <p className="text-sm text-slate-500">Aún no hay entrenamientos.</p>
        {onDeleteAll && <DangerButton onClick={onDeleteAll}>Borrar historial</DangerButton>}
      </div>
    );
  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        {onDeleteAll && <DangerButton onClick={onDeleteAll}>Borrar historial</DangerButton>}
      </div>
      {workouts.map((w) => (
        <Card key={w.id}>
          <div className="flex items-center gap-2 mb-2">
            <button className="text-left flex-1" onClick={() => setExpanded((prev) => ({ ...prev, [w.id]: !prev[w.id] }))} title="Abrir/cerrar">
              <div className="text-xs text-slate-500">{formatDateTime(w.createdAt)}</div>
              <div className="text-xs font-medium text-slate-700">{DAYS[w.dayId]}</div>
            </button>
            {onDelete && <button className="text-xs text-red-600 underline" onClick={() => onDelete(w.id)}>Borrar</button>}
          </div>
          {expanded[w.id] && (
            <div className="space-y-3">
              {w.exercises.map((ex) => (
                <div key={ex.name}>
                  <div className="font-medium">{ex.name}</div>
                  {ex.notes && <div className="text-xs text-slate-500 mb-1">{ex.notes}</div>}
                  <div className="flex flex-wrap gap-2">
                    {ex.sets.map((s) => (
                      <span key={s.id} className="text-sm rounded-lg border border-slate-200 px-2 py-1 bg-slate-50">{humanKg(s.weight)} kg × {s.reps} reps</span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      ))}
    </div>
  );
}

function Progreso({ prs, onDeletePR }: { prs: { name: string; weight: number; reps: number; date: string }[]; onDeletePR?: (pr: { name: string; weight: number; reps: number; date: string }) => void }) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  if (!prs.length)
    return (
      <div>
        <p className="text-sm text-slate-500 mb-2">Aún no hay PRs. Registrá algunos sets 👇</p>
        <p className="text-xs text-slate-500">Se prioriza el peso máximo y, en caso de empate, más repeticiones.</p>
      </div>
    );
  return (
    <div className="space-y-3">
      <div className="flex justify-end">{onDeletePR && <span className="text-xs text-slate-500">Tocá un PR para ver detalles y borrar</span>}</div>
      {prs.map((pr) => {
        const icon = getIcon(pr.name);
        const key = pr.name + pr.weight + pr.reps + pr.date;
        return (
          <Card key={key}>
            <div className="flex items-center gap-3">
              {icon ? <img src={icon} alt="icon" className="w-10 h-10 rounded-lg object-cover" /> : <div className="w-10 h-10 rounded-lg bg-slate-100 grid place-items-center text-slate-400 text-xs">—</div>}
              <button className="flex-1 text-left" onClick={() => setOpen((p) => ({ ...p, [key]: !p[key] }))}>
                <div className="font-semibold">{pr.name}</div>
                <div className="text-sm text-slate-700">{humanKg(pr.weight)} kg{pr.reps > 0 ? ` × ${pr.reps} reps` : ""}</div>
                <div className="text-xs text-slate-500">{formatDateTime(pr.date)}</div>
              </button>
              {onDeletePR && <button className="text-xs text-red-600 underline" onClick={() => onDeletePR(pr)}>Borrar</button>}
            </div>
            {open[key] && <div className="text-xs text-slate-500 mt-2">Borrar eliminará el set exacto que originó el PR.</div>}
          </Card>
        );
      })}
    </div>
  );
}

function Ajustes({ onClearAll }: { onClearAll: () => void }) {
  const raw = localStorage.getItem(LS_KEY) ?? "";
  const bytes = new Blob([raw]).size;
  const kb = Math.max(1, Math.round(bytes / 1024));
  return (
    <div className="space-y-3">
      <Card>
        <SectionTitle>Persistencia</SectionTitle>
        <p className="text-sm text-slate-600">
          Todos los datos se guardan en <code className="px-1 rounded bg-slate-100">localStorage</code> con la clave
          <code className="ml-1 px-1 rounded bg-slate-100">{LS_KEY}</code> y no tienen fecha de expiración.
        </p>
        <p className="text-xs text-slate-500 mt-1">Uso aproximado: ~{kb} KB</p>
      </Card>
      <Card>
        <SectionTitle>Acciones</SectionTitle>
        <DangerButton onClick={onClearAll}>Borrar todos los datos</DangerButton>
      </Card>
    </div>
  );
}
