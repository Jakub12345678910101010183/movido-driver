// Movido Checks: the DVSA style daily HGV walkaround checklist.
//
// Based on GOV.UK "Carry out daily HGV walkaround checks". Item keys are
// stable: they are stored in vehicle_checks.items and must match
// public.vehicle_check_keys('dvsa_hgv_v1') in the web repo migration
// 20261212120000_movido_checks_dvsa.sql and client/src/lib/vehicleChecklist.ts.
// Labels and hints are in the i18n dictionaries (check.item.<key>,
// check.hint.<key>, check.group.<group>).
//
// "critical" = a fail makes the vehicle unroadworthy ("do not drive"). The
// server decides it again from the key; this copy only drives the screen.

export const CHECKLIST_VERSION = "dvsa_hgv_v1" as const;

export type CheckGroup = "cab" | "outside" | "wheels" | "coupling" | "fluids" | "other";

export const CHECK_GROUPS: CheckGroup[] = ["cab", "outside", "wheels", "coupling", "fluids", "other"];

export const CHECKLIST = [
  { key: "mirrors", group: "cab", critical: true },
  { key: "windscreen", group: "cab", critical: false },
  { key: "wipers_washers", group: "cab", critical: true },
  { key: "front_view", group: "cab", critical: false },
  { key: "warning_lamps", group: "cab", critical: false },
  { key: "steering", group: "cab", critical: true },
  { key: "horn", group: "cab", critical: false },
  { key: "brakes", group: "cab", critical: true },
  { key: "height_marker", group: "cab", critical: false },
  { key: "seatbelts", group: "cab", critical: true },
  { key: "tachograph", group: "cab", critical: false },
  { key: "lights", group: "outside", critical: true },
  { key: "reflectors", group: "outside", critical: false },
  { key: "markers", group: "outside", critical: false },
  { key: "number_plates", group: "outside", critical: false },
  { key: "body", group: "outside", critical: false },
  { key: "spray_suppression", group: "outside", critical: false },
  { key: "exhaust_smoke", group: "outside", critical: false },
  { key: "battery", group: "outside", critical: false },
  { key: "tyres", group: "wheels", critical: true },
  { key: "wheel_fixings", group: "wheels", critical: true },
  { key: "brake_lines", group: "wheels", critical: true },
  { key: "coupling", group: "coupling", critical: true },
  { key: "electrical_connections", group: "coupling", critical: true },
  { key: "landing_legs", group: "coupling", critical: false },
  { key: "load_security", group: "coupling", critical: true },
  { key: "warning_plates", group: "coupling", critical: false },
  { key: "fuel_leaks", group: "fluids", critical: true },
  { key: "adblue", group: "fluids", critical: false },
  { key: "fluid_levels", group: "fluids", critical: false },
  { key: "damage", group: "other", critical: false },
  { key: "other", group: "other", critical: false },
] as const satisfies readonly { key: string; group: CheckGroup; critical: boolean }[];

export type ChecklistKey = (typeof CHECKLIST)[number]["key"];

export type CheckStatus = "pass" | "fail" | "na";
export interface CheckAnswer { status: CheckStatus | ""; note: string }

export type CheckProblem =
  | { kind: "unanswered"; count: number }
  | { kind: "note"; key: ChecklistKey }
  | { kind: "declaration" }
  | { kind: "signature" };

/** What stops the driver submitting, first problem only (the server checks again). */
export function checkProblem(answers: Partial<Record<string, CheckAnswer>>, declaration: boolean, signature: string | null): CheckProblem | null {
  const unanswered = CHECKLIST.filter((i) => !answers[i.key]?.status).length;
  if (unanswered) return { kind: "unanswered", count: unanswered };
  const noNote = CHECKLIST.find((i) => answers[i.key]?.status === "fail" && !(answers[i.key]?.note ?? "").trim());
  if (noNote) return { kind: "note", key: noNote.key };
  if (!declaration) return { kind: "declaration" };
  if (!signature) return { kind: "signature" };
  return null;
}

/** Every item in checklist order; a note only on a defect. */
export function checkItems(answers: Partial<Record<string, CheckAnswer>>): { key: ChecklistKey; status: CheckStatus; note?: string }[] {
  return CHECKLIST.map((i) => {
    const a = answers[i.key];
    const note = (a?.note ?? "").trim();
    const status = (a?.status || "na") as CheckStatus;
    return status === "fail" && note ? { key: i.key, status, note } : { key: i.key, status };
  });
}
