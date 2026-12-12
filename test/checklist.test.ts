// Unit tests: Movido Checks (DVSA walkaround). Stable unique keys, a label and
// hint for every item and group in every language, the submit rules, and the
// RPC arguments: a new check sends the version, declaration and signature; a
// check queued by an older app version replays with the original 9 arguments.
// Offline, no backend:  npm run test:unit
import assert from "node:assert/strict";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createApi } from "../src/core/api.ts";
import { CHECK_GROUPS, CHECKLIST, CHECKLIST_VERSION, checkItems, checkProblem, type CheckAnswer } from "../src/core/checklist.ts";
import { describeError } from "../src/core/errors.ts";
import { Outbox, type KV, type OutboxAction } from "../src/core/outbox.ts";
import { DICTS, setLang } from "../src/i18n/index.ts";

// Same order as public.vehicle_check_keys('dvsa_hgv_v1') (web repo migration 20261212120000).
const SERVER_KEYS = [
  "mirrors", "windscreen", "wipers_washers", "front_view", "warning_lamps", "steering", "horn", "brakes", "height_marker",
  "seatbelts", "tachograph", "lights", "reflectors", "markers", "number_plates", "body", "spray_suppression", "exhaust_smoke",
  "battery", "tyres", "wheel_fixings", "brake_lines", "coupling", "electrical_connections", "landing_legs", "load_security",
  "warning_plates", "fuel_leaks", "adblue", "fluid_levels", "damage", "other",
];
const SERVER_CRITICAL = ["mirrors", "wipers_washers", "steering", "brakes", "seatbelts", "lights", "tyres", "wheel_fixings",
  "brake_lines", "coupling", "electrical_connections", "load_security", "fuel_leaks"];

assert.equal(CHECKLIST_VERSION, "dvsa_hgv_v1");
assert.deepEqual(CHECKLIST.map((i) => i.key), SERVER_KEYS, "keys and order match the server list");
assert.deepEqual(CHECKLIST.filter((i) => i.critical).map((i) => i.key).sort(), [...SERVER_CRITICAL].sort(), "critical items match the server");
for (const [lang, dict] of Object.entries(DICTS) as [string, Record<string, string>][]) {
  for (const i of CHECKLIST) {
    assert.ok(dict[`check.item.${i.key}`], `${lang}: label for ${i.key}`);
    assert.ok(dict[`check.hint.${i.key}`], `${lang}: hint for ${i.key}`);
  }
  for (const g of CHECK_GROUPS) assert.ok(dict[`check.group.${g}`], `${lang}: group ${g}`);
  assert.ok(CHECK_GROUPS.every((g) => CHECKLIST.some((i) => i.group === g)), "no empty group");
}

const all: Record<string, CheckAnswer> = Object.fromEntries(CHECKLIST.map((i) => [i.key, { status: "pass", note: "" }]));
assert.deepEqual(checkProblem({}, true, "sig"), { kind: "unanswered", count: 32 });
assert.deepEqual(checkProblem({ ...all, horn: { status: "fail", note: "  " } }, true, "sig"), { kind: "note", key: "horn" });
assert.deepEqual(checkProblem(all, false, "sig"), { kind: "declaration" });
assert.deepEqual(checkProblem(all, true, null), { kind: "signature" });
assert.equal(checkProblem(all, true, "sig"), null);
const items = checkItems({ ...all, horn: { status: "fail", note: " Weak " } });
assert.equal(items.length, 32);
assert.deepEqual(items.find((i) => i.key === "horn"), { key: "horn", status: "fail", note: "Weak" });
assert.deepEqual(items.find((i) => i.key === "tyres"), { key: "tyres", status: "pass" });

setLang("pl");
assert.equal(describeError({ code: "MV400", message: "SIGNATURE_REQUIRED" }), "Podpisz kontrolę przed wysłaniem.");
setLang("en");
assert.equal(describeError({ code: "MV400", message: "CHECKLIST_INCOMPLETE" }), "Answer every item on the checklist.");

// RPC arguments through the outbox and the real API wrapper.
const rpcCalls: { fn: string; args: Record<string, unknown> }[] = [];
const sb = { rpc: async (fn: string, args: Record<string, unknown>) => { rpcCalls.push({ fn, args }); return { data: { id: "x", result: "pass", critical_defect: false, replayed: false }, error: null }; } };
const api = createApi(sb as unknown as SupabaseClient);
const store = new Map<string, string>();
const kv: KV = { get: async (k) => store.get(k) ?? null, set: async (k, v) => { store.set(k, v); } };
let n = 0;
const box = new Outbox(kv, { api, readFile: async () => new ArrayBuffer(4), newId: () => `00000000-0000-4000-8000-00000000000${++n}`, now: () => 1_000_000 });
const base = { kind: "vehicle_check" as const, items: [{ key: "tyres" as const, status: "pass" as const }], vehicleId: 5, odometer: 1, notes: null,
  photos: [], lat: null, lng: null, checkedAt: "2026-12-12T07:00:00.000Z" };
await box.enqueue(base as OutboxAction); // queued by an app version before Movido Checks
await box.enqueue({ ...base, items: checkItems(all), checklistVersion: CHECKLIST_VERSION, declaration: true, signature: "data:image/png;base64,AA==" });
assert.deepEqual(await box.process(), { sent: 2, failed: 0, waiting: 0, offline: false });
assert.deepEqual(rpcCalls.map((c) => c.fn), ["driver_submit_vehicle_check", "driver_submit_vehicle_check"]);
assert.deepEqual(Object.keys(rpcCalls[0].args).sort(), ["p_checked_at", "p_items", "p_lat", "p_lng", "p_notes", "p_odometer", "p_photos", "p_request_id", "p_vehicle_id"]);
assert.equal(rpcCalls[1].args.p_checklist_version, "dvsa_hgv_v1");
assert.equal(rpcCalls[1].args.p_declaration, true);
assert.equal(rpcCalls[1].args.p_signature, "data:image/png;base64,AA==");
assert.equal((rpcCalls[1].args.p_items as unknown[]).length, 32);

console.log(`checklist: ${CHECKLIST.length} DVSA items in ${CHECK_GROUPS.length} groups, i18n, rules and RPC arguments passed`);
