import { norm, type Stats } from "../../domain/athlete/stats";
import type { SkillModifiers } from "../../domain/athlete/skills";
import { RULES } from "../../domain/match/rules";
import { clamp } from "../../shared/math";

/**
 * 能力値・スキルから導出する試合用パラメータ。
 * 能力値の影響には上限を設け、同じ効果を二重計上しない。
 */
export type AthleteParams = Readonly<{
  /** 照準誤差の標準偏差（度）: 4.0 - 3.5s(AIM) */
  aimSigmaDeg: number;
  /** キック基準速度: 3 + 5s(MOV) */
  kickSpeed: number;
  /** キック方向誤差の標準偏差（度） */
  kickErrorDeg: number;
  /** 把持可能な接近速度 */
  maxGrabSpeed: number;
  /** 姿勢旋回速度（rad/s） */
  turnRate: number;
  /** 反応遅延: 0.8 - 0.65s(REF) 秒 */
  reactionSec: number;
  /** 射撃間隔 */
  shotCooldownSec: number;
  /** 評価できる移動候補数 */
  candidateCount: number;
  /** 危険評価のノイズ（戦術判断が低いほど大きい） */
  riskNoise: number;
  /** 観測位置誤差（距離比） */
  obsPosNoise: number;
  /** 観測速度誤差（m/s） */
  obsVelNoise: number;
  /** 疲労蓄積倍率 */
  fatigueRate: number;
  /** 疲労回復（/秒、アンカー静止時） */
  fatigueRecovery: number;
  /** 劣勢時の悪化度（0〜1） */
  pressureSensitivity: number;
  /** 統率力 s */
  leadership: number;
}>;

export function deriveParams(stats: Stats, mods: SkillModifiers): AthleteParams {
  const aim = norm(stats.aim);
  const mov = norm(stats.movement);
  const ref = norm(stats.reaction);
  const spa = norm(stats.spatial);
  const tac = norm(stats.tactics);
  const sta = norm(stats.stamina);
  const men = norm(stats.mental);
  const ldr = norm(stats.leadership);
  const cooldown = clamp(
    (RULES.shotIntervalMax - (RULES.shotIntervalMax - RULES.shotIntervalMin) * ref) * mods.cooldownMult,
    0.65,
    RULES.shotIntervalMax,
  );
  return {
    aimSigmaDeg: 4.0 - 3.5 * aim,
    kickSpeed: Math.min(
      RULES.maxSpeed,
      (RULES.kickSpeedMin + (RULES.kickSpeedMax - RULES.kickSpeedMin) * mov) * mods.kickSpeedMult,
    ),
    kickErrorDeg: 0.8 + 3.2 * (1 - mov),
    maxGrabSpeed: 4 + 5 * mov + mods.gripBonus,
    turnRate: ((140 + 220 * mov) * mods.turnRateMult * Math.PI) / 180,
    reactionSec: 0.8 - 0.65 * ref,
    shotCooldownSec: cooldown,
    candidateCount: Math.round(6 + 10 * tac) + mods.extraCandidates,
    riskNoise: 0.2 * (1 - tac),
    obsPosNoise: 0.003 + 0.017 * (1 - spa),
    obsVelNoise: (0.08 + 0.6 * (1 - spa)) * mods.velocityNoiseMult,
    fatigueRate: (1.4 - 0.9 * sta) * mods.fatigueMult,
    fatigueRecovery: 0.01 + 0.03 * sta,
    pressureSensitivity: (1 - men) * mods.pressureMult,
    leadership: ldr,
  };
}
