// MOVIDO CHECKS: DVSA daily walkaround check. Pass / Defect / N/A per item in
// the DVSA groups, a note on every defect, photos, odometer, then the driver
// declaration and signature. Saved on the phone first (outbox). The server
// computes the result and "do not drive", and alerts the office on a
// safety critical defect.
import { useRouter } from "expo-router";
import { CheckSquare, ClipboardCheck, Eraser, PenLine, ShieldAlert, Square } from "lucide-react-native";
import React, { useRef, useState } from "react";
import { Alert, Pressable, Text, View } from "react-native";
import SignatureScreen, { type SignatureViewRef } from "react-native-signature-canvas";
import { CHECK_GROUPS, CHECKLIST, CHECKLIST_VERSION, checkItems, checkProblem, type CheckAnswer, type CheckStatus, type ChecklistKey } from "../src/core/checklist.ts";
import { driverUploadPath } from "../src/core/outbox.ts";
import { currentPosition } from "../src/services/location";
import { newId } from "../src/services/sync";
import { useApp } from "../src/state/AppContext";
import { Banner, Button, Card, Field, Screen, Segmented } from "../src/ui";
import { BackBar } from "../src/ui/BackBar";
import { PhotoField } from "../src/ui/PhotoField";
import { colors, radius, space, type } from "../src/theme";
import { t as tr } from "../src/i18n/index.ts";
import { useT } from "../src/i18n/react";

const PAD_STYLE = `.m-signature-pad{box-shadow:none;border:none;margin:0;width:100%;height:100%}
.m-signature-pad--body{border:none}.m-signature-pad--footer{display:none}body,html{background:#ffffff;margin:0;height:100%}`;

const itemLabel = (k: ChecklistKey) => tr(`check.item.${k}`);

export default function VehicleCheck() {
  const t = useT();
  const router = useRouter();
  const { profile, act, online } = useApp();
  const [answers, setAnswers] = useState<Partial<Record<ChecklistKey, CheckAnswer>>>({});
  const [photos, setPhotos] = useState<string[]>([]);
  const [odometer, setOdometer] = useState("");
  const [general, setGeneral] = useState("");
  const [declaration, setDeclaration] = useState(false);
  const [signature, setSignature] = useState<string | null>(null);
  const [signing, setSigning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<null | { critical: boolean; fails: number }>(null);
  const pad = useRef<SignatureViewRef>(null);

  const answered = CHECKLIST.filter((i) => answers[i.key]?.status).length;
  const fails = CHECKLIST.filter((i) => answers[i.key]?.status === "fail");
  const critical = fails.some((i) => i.critical);

  if (!profile?.vehicle) {
    return (
      <Screen><BackBar onBack={() => router.back()} title={t("common.vehicleCheck")} />
        <Banner tone="warning" title={t("check.noVehicleTitle")} body={t("check.noVehicleBody")} /></Screen>
    );
  }
  if (done) {
    return (
      <Screen>
        <View style={{ alignItems: "center", gap: space.lg, paddingTop: space.xxl * 2 }}>
          {done.critical ? <ShieldAlert size={72} color={colors.destructive} /> : <ClipboardCheck size={72} color={done.fails ? colors.warning : colors.success} />}
          <Text style={[type.display, { textAlign: "center" }]}>{done.critical ? t("check.doNotDrive") : done.fails ? t("check.withDefects") : t("check.passed")}</Text>
          <Text style={[type.body, { textAlign: "center", color: colors.mutedForeground }]}>
            {done.critical ? t("check.criticalDone") : online ? t("check.officeSees") : t("common.savedOffline")}
          </Text>
        </View>
        <Button label={t("common.done")} size="xl" onPress={() => router.replace("/(tabs)")} />
      </Screen>
    );
  }

  const setStatus = (key: ChecklistKey, status: CheckStatus) =>
    setAnswers((p) => ({ ...p, [key]: { status, note: p[key]?.note ?? "" } }));
  const setNote = (key: ChecklistKey, note: string) =>
    setAnswers((p) => ({ ...p, [key]: { status: p[key]?.status ?? "fail", note } }));

  const submit = async () => {
    const problem = checkProblem(answers, declaration, signature);
    if (problem?.kind === "unanswered") { Alert.alert(t("check.notFinishedTitle"), t("check.notFinishedBody", { n: CHECKLIST.length })); return; }
    if (problem?.kind === "note") { Alert.alert(t("check.describeTitle"), t("check.describeBody", { item: itemLabel(problem.key) })); return; }
    if (problem?.kind === "declaration") { Alert.alert(t("check.declarationNeededTitle"), t("check.declarationNeededBody")); return; }
    if (problem?.kind === "signature") { Alert.alert(t("check.signatureNeededTitle"), t("check.signatureNeededBody")); return; }
    const odo = odometer.trim() ? Number(odometer.replace(/[^0-9]/g, "")) : null;
    setBusy(true);
    const requestId = newId();
    const pos = await currentPosition();
    await act({
      kind: "vehicle_check", items: checkItems(answers), vehicleId: profile.vehicle!.id, odometer: odo, notes: general.trim() || null,
      photos: photos.map((uri, n) => ({ uri, bucket: "driver-uploads", path: driverUploadPath(profile.organization.id, profile.driver.id, "check", requestId, n), contentType: "image/jpeg" })),
      lat: pos?.lat ?? null, lng: pos?.lng ?? null, checkedAt: new Date().toISOString(),
      checklistVersion: CHECKLIST_VERSION, declaration, signature,
    }, requestId);
    setBusy(false);
    setDone({ critical, fails: fails.length });
  };

  return (
    <Screen footer={<Button label={t("check.submit", { done: answered, total: CHECKLIST.length })} size="xl" busy={busy} variant={critical ? "danger" : "primary"} onPress={() => void submit()} />}>
      <BackBar onBack={() => router.back()} title={t("check.title")} />
      <Card>
        <Text style={type.small}>{t("check.subtitle")}</Text>
        <Text style={type.heading}>{profile.vehicle.registration ?? profile.vehicle.vehicle_id}{profile.vehicle.registration ? ` · ${profile.vehicle.vehicle_id}` : ""}</Text>
        <Field label={t("check.odometer")} value={odometer} onChangeText={setOdometer} keyboardType="number-pad" placeholder={t("check.odometerPh")} />
        <Button label={t("check.allPass")} variant="ghost" size="md"
          onPress={() => setAnswers((p) => Object.fromEntries(CHECKLIST.map((i) => [i.key, p[i.key]?.status ? p[i.key]! : { status: "pass", note: "" }])))}
          accessibilityHint={t("check.allPassHint")} />
      </Card>
      {critical ? <Banner tone="danger" title={t("check.criticalTitle")} body={t("check.criticalBody")} /> : null}
      {CHECK_GROUPS.map((g) => (
        <View key={g} style={{ gap: space.sm }}>
          <Text style={[type.label, { marginTop: space.sm }]} accessibilityRole="header">{t(`check.group.${g}`)}</Text>
          {CHECKLIST.filter((i) => i.group === g).map((i) => {
            const a = answers[i.key];
            return (
              <Card key={i.key} tone={a?.status === "fail" ? (i.critical ? "danger" : "warning") : undefined}>
                <View style={{ gap: 2 }}>
                  <Text style={type.bodyStrong}>{itemLabel(i.key)}{i.critical ? <Text style={{ color: colors.destructive }}>{t("check.criticalTag")}</Text> : null}</Text>
                  <Text style={type.small}>{t(`check.hint.${i.key}`)}</Text>
                </View>
                <Segmented label={itemLabel(i.key)} value={(a?.status || "") as CheckStatus} onChange={(v) => setStatus(i.key, v)}
                  options={[{ value: "pass", label: t("check.pass"), tone: "success" }, { value: "fail", label: t("check.fail"), tone: "danger" }, { value: "na", label: t("check.na"), tone: "neutral" }]} />
                {a?.status === "fail" ? (
                  <Field label={t("check.whatWrong")} value={a.note} onChangeText={(v) => setNote(i.key, v)} placeholder={t("check.defectPh")} multiline maxLength={500} />
                ) : null}
              </Card>
            );
          })}
        </View>
      ))}
      <Card>
        <PhotoField label={t("check.photos")} uris={photos} onChange={setPhotos} max={4} />
        <Field label={t("check.otherNotes")} value={general} onChangeText={setGeneral} multiline maxLength={2000} />
      </Card>
      <Card>
        <Text style={type.heading}>{t("check.declarationTitle")}</Text>
        <Text style={type.body}>{t("check.declaration")}</Text>
        <Pressable onPress={() => setDeclaration((d) => !d)} accessibilityRole="checkbox" accessibilityState={{ checked: declaration }}
          style={{ flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: 48 }}>
          {declaration ? <CheckSquare size={28} color={colors.success} /> : <Square size={28} color={colors.mutedForeground} />}
          <Text style={[type.bodyStrong, { flex: 1 }]}>{t("check.declarationAgree")}</Text>
        </Pressable>
        <Text style={type.label}>{t("check.signature")}</Text>
        {signature && !signing ? (
          <View style={{ gap: space.sm }}>
            <Banner tone="success" title={t("check.sigCaptured")} />
            <Button label={t("check.signAgain")} variant="secondary" size="md" icon={<PenLine size={18} color={colors.foreground} />} onPress={() => { setSignature(null); setSigning(true); }} />
          </View>
        ) : signing ? (
          <View style={{ gap: space.sm }}>
            <View style={{ height: 220, borderRadius: radius.lg, overflow: "hidden", borderWidth: 1, borderColor: colors.primaryBorder }}
              accessibilityLabel={t("check.padA11y")}>
              <SignatureScreen ref={pad} webStyle={PAD_STYLE} penColor="#000000" backgroundColor="#ffffff" autoClear={false}
                imageType="image/png" onOK={(sig) => { setSignature(sig); setSigning(false); }} onEmpty={() => Alert.alert(t("pod.noSigTitle"), t("check.noSigBody"))} />
            </View>
            <View style={{ flexDirection: "row", gap: space.sm }}>
              <Button style={{ flex: 1 }} label={t("pod.clear")} variant="ghost" icon={<Eraser size={18} color={colors.foreground} />} onPress={() => pad.current?.clearSignature()} />
              <Button style={{ flex: 2 }} label={t("pod.confirmSig")} onPress={() => pad.current?.readSignature()} />
            </View>
          </View>
        ) : (
          <Button label={t("check.sign")} variant="secondary" icon={<PenLine size={20} color={colors.foreground} />} onPress={() => setSigning(true)} />
        )}
      </Card>
    </Screen>
  );
}
