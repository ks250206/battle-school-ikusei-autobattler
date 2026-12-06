import { LIMB_LABELS, type MatchEvent, TEAM_LABELS } from "../../domain/match/types";
import { TACTIC_MODE_LABELS, SITUATION_LABELS, type TacticMode, type Situation } from "../../domain/team/tactics";
import { TASK_LABELS } from "../../simulation/engine/state";

export type NameOf = (key: string | null) => string;

/** 観戦・分析用のイベント文（日本語）。null は表示しないイベント。 */
export function describeEvent(e: MatchEvent, nameOf: NameOf): string | null {
  switch (e.type) {
    case "shot":
      return null;
    case "lock":
      return `${nameOf(e.shooterId)} → ${nameOf(e.targetId)}の${LIMB_LABELS[e.limb]}をロック${e.targetInFlight ? "（飛行中）" : ""}`;
    case "disabled":
      return `${nameOf(e.athleteId)} 行動不能`;
    case "activationStarted":
      return `${TEAM_LABELS[e.teamId].mark} ゲート起動開始（${nameOf(e.operatorIds[0])}・${nameOf(e.operatorIds[1])}）`;
    case "activationInterrupted":
      return `${TEAM_LABELS[e.teamId].mark} 起動中断（${e.progressSec.toFixed(1)}秒）`;
    case "gateOpened":
      return `${TEAM_LABELS[e.teamId].mark} ゲート開放！`;
    case "gateClosed":
      return `${TEAM_LABELS[e.teamId].mark} 開放時間終了`;
    case "gateCrossed":
      return `${nameOf(e.athleteId)} がゲート通過！`;
    case "assignment":
      if (!e.athleteId) return `${TEAM_LABELS[e.teamId].mark} ${TASK_LABELS[e.task]}担当を解除（${e.reason}）`;
      return `${TEAM_LABELS[e.teamId].mark} ${TASK_LABELS[e.task]}：${nameOf(e.athleteId)}（${e.reason}）`;
    case "modeChanged":
      return `${TEAM_LABELS[e.teamId].mark} 戦術「${TACTIC_MODE_LABELS[e.mode as TacticMode]?.name ?? e.mode}」（${SITUATION_LABELS[e.situation as Situation] ?? e.situation}）`;
    case "matchEnded":
      return `試合終了：${e.detail}`;
  }
}

export function eventTone(e: MatchEvent): "gate" | "lock" | "info" {
  if (e.type === "gateOpened" || e.type === "gateCrossed" || e.type === "activationStarted") return "gate";
  if (e.type === "lock" || e.type === "disabled") return "lock";
  return "info";
}
