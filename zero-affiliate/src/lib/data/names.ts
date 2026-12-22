import type { Dataset, Member } from "@/lib/domain/types";
import type { AppState } from "./state-types";

export const nameOf = (state: AppState, uid: string) => state.annotations[uid]?.nickname || `UID …${uid.slice(-5)}`;

export function belongsTo(state: AppState, m: Member): string {
  return m.partnerUid ? nameOf(state, m.partnerUid) : "직접 가입";
}

export const partnerOptions = (ds: Dataset, state: AppState) => [
  { value: "direct", label: "직접 가입" },
  ...ds.partners.map((p) => ({ value: p.uid, label: nameOf(state, p.uid) })),
];
