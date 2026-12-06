import { useEffect, useMemo, useState } from "react";
import { navigate, useRoute } from "../../app/router";
import { reportError, toast } from "../../app/toast";
import { Badge, Button, Card, cx, Empty, LinkButton, PageHeader, Select, Slider, Spinner } from "../../components/ui";
import { NPC_TEAMS } from "../../data/npcTeams";
import { overallRating } from "../../domain/athlete/stats";
import { APTITUDE_LABELS, type Athlete, ROLE_LABELS, ROLES, type Role } from "../../domain/athlete/types";
import {
  DEFAULT_TACTICS,
  FORMATION_LABELS,
  FORMATIONS,
  normalizePersonalWeights,
  PERSONAL_WEIGHT_LABELS,
  type PersonalWeights,
  SITUATION_LABELS,
  SITUATIONS,
  TACTIC_MODE_LABELS,
  TACTIC_MODES,
  type Tactics,
} from "../../domain/team/tactics";
import { describeTeamError, TEAM_SIZE, type TeamDefinition, validateTeam } from "../../domain/team/types";
import { uniqueId } from "../../shared/ids";
import { RULES } from "../../domain/match/rules";
import { formationSlotsLocal } from "../../simulation/physics/arena";
import { repository } from "../../storage/repository";

type SlotState = { athleteId: string | null; role: Role; weights: PersonalWeights | undefined };

type Draft = {
  id: string;
  name: string;
  short: string;
  slots: SlotState[];
  captainId: string | null;
  tactics: Tactics;
  isNew: boolean;
};

function emptySlots(): SlotState[] {
  return Array.from({ length: TEAM_SIZE }, () => ({ athleteId: null, role: "attacker" as Role, weights: undefined }));
}

function draftFrom(t: TeamDefinition, isNew: boolean, id = t.id): Draft {
  const slots = emptySlots();
  for (const m of t.members) {
    if (m.slot >= 0 && m.slot < TEAM_SIZE) slots[m.slot] = { athleteId: m.athleteId, role: m.role, weights: m.weights };
  }
  return { id, name: t.name, short: t.short, slots, captainId: t.captainId, tactics: t.tactics, isNew };
}

function toDefinition(d: Draft): TeamDefinition {
  return {
    id: d.id,
    name: d.name.trim() || "無名チーム",
    short: (d.short.trim() || d.name.trim().slice(0, 3) || "TEAM").slice(0, 4),
    members: d.slots.flatMap((s, i) =>
      s.athleteId
        ? [{ athleteId: s.athleteId, role: s.role, slot: i, ...(s.weights ? { weights: s.weights } : {}) }]
        : [],
    ),
    captainId: d.captainId ?? "",
    tactics: d.tactics,
    origin: "user",
    updatedAt: new Date().toISOString(),
  };
}

export function TeamEditorPage({ teamId }: { teamId: string }) {
  const route = useRoute();
  const [athletes, setAthletes] = useState<Athlete[] | null>(null);
  const [draft, setDraft] = useState<Draft | null | "missing">(null);
  const [saving, setSaving] = useState(false);
  const [openWeights, setOpenWeights] = useState<number | null>(null);
  const from = route.query.get("from");
  const prefillAthlete = route.query.get("athlete");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const all = await repository.allAthletes();
      let d: Draft | "missing";
      const npc = NPC_TEAMS.find((b) => b.team.id === teamId);
      if (teamId === "new") {
        const base = from ? await repository.getTeam(from) : undefined;
        if (base) {
          d = draftFrom({ ...base, name: `${base.name}（コピー）` }, true, uniqueId("team"));
        } else {
          d = {
            id: uniqueId("team"),
            name: "",
            short: "",
            slots: emptySlots(),
            captainId: null,
            tactics: DEFAULT_TACTICS,
            isNew: true,
          };
          const a = prefillAthlete ? all.find((x) => x.id === prefillAthlete) : undefined;
          if (a) {
            d.slots[0] = { athleteId: a.id, role: a.preferredRole, weights: undefined };
            d.captainId = a.id;
          }
        }
      } else if (npc) {
        d = draftFrom(npc.team, false);
      } else {
        const t = await repository.getTeam(teamId);
        d = t ? draftFrom(t, false) : "missing";
      }
      if (!cancelled) {
        setAthletes(all);
        setDraft(d);
      }
    })().catch((e: unknown) => {
      reportError(e);
      if (!cancelled) setDraft("missing");
    });
    return () => {
      cancelled = true;
    };
  }, [teamId, from, prefillAthlete]);

  const byId = useMemo(() => new Map((athletes ?? []).map((a) => [a.id, a])), [athletes]);

  if (draft === null || !athletes) return <Spinner />;
  if (draft === "missing")
    return (
      <div>
        <PageHeader title="チーム編集" back="#/teams" />
        <Empty>チームが見つかりません。</Empty>
      </div>
    );
  const d = draft;
  const readOnly = NPC_TEAMS.some((b) => b.team.id === d.id);
  const def = toDefinition(d);
  const errors = validateTeam(def, new Set(athletes.map((a) => a.id)));
  const chosen = new Set(d.slots.map((s) => s.athleteId).filter((x): x is string => !!x));

  const update = (patch: Partial<Draft>) => setDraft({ ...d, ...patch });
  const updateSlot = (i: number, patch: Partial<SlotState>) => {
    const slots = d.slots.slice();
    slots[i] = { ...slots[i]!, ...patch };
    update({ slots });
  };
  const setAthlete = (i: number, id: string) => {
    const prev = d.slots[i]!.athleteId;
    const a = id ? byId.get(id) : undefined;
    const slots = d.slots.slice();
    slots[i] = { athleteId: a ? a.id : null, role: a ? a.preferredRole : slots[i]!.role, weights: undefined };
    let captainId = d.captainId;
    if (captainId === prev) captainId = a ? a.id : null;
    if (!captainId && a) captainId = a.id;
    update({ slots, captainId });
  };
  const swap = (i: number, j: number) => {
    if (j < 0 || j >= TEAM_SIZE) return;
    const slots = d.slots.slice();
    [slots[i], slots[j]] = [slots[j]!, slots[i]!];
    update({ slots });
  };
  const autoFill = () => {
    const pool = athletes
      .filter((a) => !chosen.has(a.id))
      .sort((a, b) =>
        a.origin === b.origin ? overallRating(b.stats) - overallRating(a.stats) : a.origin === "career" ? -1 : 1,
      );
    const slots = d.slots.map((s) => {
      if (s.athleteId) return s;
      const a = pool.shift();
      return a ? { athleteId: a.id, role: a.preferredRole, weights: undefined } : s;
    });
    let captainId = d.captainId;
    if (!captainId) {
      const best = slots
        .map((s) => (s.athleteId ? byId.get(s.athleteId) : undefined))
        .filter((a): a is Athlete => !!a)
        .sort((a, b) => b.stats.leadership - a.stats.leadership)[0];
      captainId = best?.id ?? null;
    }
    update({ slots, captainId });
  };
  const setTactic = <K extends keyof Tactics>(k: K, v: Tactics[K]) => update({ tactics: { ...d.tactics, [k]: v } });

  const save = async () => {
    setSaving(true);
    try {
      await repository.saveTeam(def);
      toast("チームを保存しました", "success");
      if (d.isNew) navigate(`/teams/${encodeURIComponent(def.id)}`, { replace: true });
      else setDraft({ ...d, isNew: false });
    } catch (e) {
      reportError(e, "チームを保存できません");
    } finally {
      setSaving(false);
    }
  };

  const avg = Math.round(
    [...chosen].reduce((s, id) => s + (byId.get(id) ? overallRating(byId.get(id)!.stats) : 0), 0) /
      Math.max(1, chosen.size),
  );
  const careerOptions = athletes.filter((a) => a.origin === "career");
  const npcOptions = athletes.filter((a) => a.origin === "npc");

  return (
    <div className="space-y-4">
      <PageHeader
        title={readOnly ? `${d.name}（NPC）` : d.isNew ? "新規チーム" : `チーム編集：${d.name}`}
        subtitle={
          readOnly
            ? "NPCチームは編集できません。複製すると自分のチームとして編集できます。"
            : "8人に役割と開始スロットを指定します。試合開始時の設定で固定されます。"
        }
        back="#/teams"
        actions={
          readOnly ? (
            <LinkButton href={`#/teams/new?from=${encodeURIComponent(d.id)}`} variant="primary">
              複製して編集
            </LinkButton>
          ) : (
            <>
              {!d.isNew && <LinkButton href={`#/match/setup?blue=${encodeURIComponent(d.id)}`}>練習試合</LinkButton>}
              <Button
                variant="primary"
                onClick={() => void save()}
                disabled={saving || errors.length > 0}
                data-testid="team-save"
              >
                保存
              </Button>
            </>
          )
        }
      />
      <fieldset disabled={readOnly} className="space-y-4">
        <Card>
          <div className="grid gap-3 sm:grid-cols-[1fr_8rem_auto] sm:items-end">
            <div className="space-y-1">
              <label htmlFor="team-name" className="block text-sm text-slate-300">
                チーム名
              </label>
              <input
                id="team-name"
                value={d.name}
                maxLength={24}
                onChange={(e) => update({ name: e.target.value })}
                className="w-full rounded-md border border-slate-600 bg-slate-800 px-2 py-1.5"
                data-testid="team-name"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="team-short" className="block text-sm text-slate-300">
                略称
              </label>
              <input
                id="team-short"
                value={d.short}
                maxLength={4}
                onChange={(e) => update({ short: e.target.value })}
                className="w-full rounded-md border border-slate-600 bg-slate-800 px-2 py-1.5"
              />
            </div>
            <div className="flex gap-2">
              <Badge color="sky">
                {chosen.size}/{TEAM_SIZE}人
              </Badge>
              <Badge>平均総合 {avg}</Badge>
            </div>
          </div>
          {errors.length > 0 && !readOnly && (
            <ul className="mt-3 space-y-0.5 text-sm text-amber-300" data-testid="team-errors">
              {[...new Set(errors.map(describeTeamError))].map((m) => (
                <li key={m}>・{m}</li>
              ))}
            </ul>
          )}
        </Card>

        <div className="grid gap-4 xl:grid-cols-[1fr_22rem]">
          <Card
            title="メンバーと開始スロット"
            actions={
              !readOnly && (
                <Button size="sm" onClick={autoFill} data-testid="team-autofill">
                  空き枠を自動で埋める
                </Button>
              )
            }
          >
            <ol className="space-y-2">
              {d.slots.map((s, i) => {
                const a = s.athleteId ? byId.get(s.athleteId) : undefined;
                const w = normalizePersonalWeights(s.weights, s.role);
                return (
                  <li key={i} className="rounded-lg border border-slate-700 bg-slate-800/50 p-2">
                    <div className="grid items-end gap-2 md:grid-cols-[2.5rem_1fr_9rem_auto]">
                      <div className="flex flex-col items-center">
                        <span className="font-mono text-lg font-black text-sky-300">{i + 1}</span>
                        <div className="flex gap-0.5">
                          <button
                            type="button"
                            className="px-1 text-xs text-slate-400 hover:text-white disabled:opacity-30"
                            onClick={() => swap(i, i - 1)}
                            disabled={i === 0}
                            aria-label={`スロット${i + 1}を上へ`}
                          >
                            ▲
                          </button>
                          <button
                            type="button"
                            className="px-1 text-xs text-slate-400 hover:text-white disabled:opacity-30"
                            onClick={() => swap(i, i + 1)}
                            disabled={i === TEAM_SIZE - 1}
                            aria-label={`スロット${i + 1}を下へ`}
                          >
                            ▼
                          </button>
                        </div>
                      </div>
                      <div className="space-y-1">
                        <label htmlFor={`slot-${i}`} className="block text-xs text-slate-400">
                          選手
                        </label>
                        <select
                          id={`slot-${i}`}
                          value={s.athleteId ?? ""}
                          onChange={(e) => setAthlete(i, e.target.value)}
                          className="w-full rounded-md border border-slate-600 bg-slate-800 px-2 py-1.5"
                          data-testid={`slot-athlete-${i}`}
                        >
                          <option value="">（空き）</option>
                          {careerOptions.length > 0 && (
                            <optgroup label="育成した選手">
                              {careerOptions.map((o) => (
                                <option key={o.id} value={o.id} disabled={chosen.has(o.id) && o.id !== s.athleteId}>
                                  {o.name}（総合{overallRating(o.stats)}・{APTITUDE_LABELS[o.aptitude]}）
                                </option>
                              ))}
                            </optgroup>
                          )}
                          <optgroup label="NPC選手">
                            {npcOptions.map((o) => (
                              <option key={o.id} value={o.id} disabled={chosen.has(o.id) && o.id !== s.athleteId}>
                                {o.name}（総合{overallRating(o.stats)}・{APTITUDE_LABELS[o.aptitude]}）
                              </option>
                            ))}
                          </optgroup>
                        </select>
                      </div>
                      <Select
                        label="役割"
                        value={s.role}
                        onChange={(v) => updateSlot(i, { role: v, weights: undefined })}
                        options={ROLES.map((r) => ({
                          value: r,
                          label: `${ROLE_LABELS[r].mark} ${ROLE_LABELS[r].name}`,
                        }))}
                      />
                      <div className="flex items-center gap-2 pb-1">
                        <label className={cx("inline-flex items-center gap-1 text-sm", !a && "opacity-40")}>
                          <input
                            type="radio"
                            name="captain"
                            checked={!!a && d.captainId === a.id}
                            disabled={!a}
                            onChange={() => a && update({ captainId: a.id })}
                            className="accent-amber-400"
                          />
                          主将
                        </label>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setOpenWeights(openWeights === i ? null : i)}
                          disabled={!a}
                          aria-expanded={openWeights === i}
                        >
                          個人AI
                        </Button>
                      </div>
                    </div>
                    {a && (
                      <p className="mt-1 pl-12 text-xs text-slate-400">
                        {ROLE_LABELS[s.role].purpose}・推奨役割 {ROLE_LABELS[a.preferredRole].name}・統率{" "}
                        {a.stats.leadership}・協調性 {a.personality.cooperation}
                        {s.weights && <span className="ml-1 text-violet-300">（個人設定あり）</span>}
                      </p>
                    )}
                    {openWeights === i && a && (
                      <div className="mt-2 grid gap-2 rounded-md bg-slate-900/80 p-3 sm:grid-cols-2 lg:grid-cols-3">
                        {(Object.keys(PERSONAL_WEIGHT_LABELS) as (keyof PersonalWeights)[]).map((k) => (
                          <Slider
                            key={k}
                            label={PERSONAL_WEIGHT_LABELS[k]}
                            value={w[k]}
                            onChange={(v) => updateSlot(i, { weights: { ...w, [k]: v } })}
                          />
                        ))}
                        <div className="flex items-end">
                          <Button size="sm" onClick={() => updateSlot(i, { weights: undefined })}>
                            役割の既定値に戻す
                          </Button>
                        </div>
                        <p className="text-xs text-slate-500 sm:col-span-2 lg:col-span-3">
                          すべて0にすると役割の既定値に戻ります。協調性が高い選手ほどチーム指示に、自主性が高い選手ほど個人設定に従います。
                        </p>
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
          </Card>

          <div className="space-y-4">
            <Card title="隊形（自陣ゲート側の壁）">
              <Select
                label="隊形テンプレート"
                value={d.tactics.formation}
                onChange={(v) => setTactic("formation", v)}
                options={FORMATIONS.map((f) => ({ value: f, label: FORMATION_LABELS[f] }))}
              />
              <FormationPreview
                formation={d.tactics.formation}
                names={d.slots.map((s) => (s.athleteId ? (byId.get(s.athleteId)?.name ?? "?") : null))}
              />
            </Card>
            <Card title="チーム戦術">
              <div className="space-y-3">
                <Slider
                  label="攻撃⇔防御の比重"
                  value={d.tactics.attackBias}
                  onChange={(v) => setTactic("attackBias", v)}
                  format={(v) => `攻${v}・守${100 - v}`}
                />
                <Slider
                  label="ゲート攻略優先度"
                  value={d.tactics.gatePriority}
                  onChange={(v) => setTactic("gatePriority", v)}
                />
                <Slider
                  label="分散度"
                  value={d.tactics.spread}
                  onChange={(v) => setTactic("spread", v)}
                  hint="高いほど選手同士が距離を取る"
                />
                <Slider
                  label="連携度"
                  value={d.tactics.coordination}
                  onChange={(v) => setTactic("coordination", v)}
                  hint="高いほどチーム指示に従いやすい"
                />
                <Slider
                  label="リスク許容度"
                  value={d.tactics.riskTolerance}
                  onChange={(v) => setTactic("riskTolerance", v)}
                  hint="高いほど遮蔽のない経路も選ぶ"
                />
                <Select
                  label="基本戦術"
                  value={d.tactics.baseMode}
                  onChange={(v) => setTactic("baseMode", v)}
                  options={TACTIC_MODES.map((m) => ({ value: m, label: TACTIC_MODE_LABELS[m].name }))}
                />
                <p className="text-xs text-slate-500">{TACTIC_MODE_LABELS[d.tactics.baseMode].description}</p>
                <div className="grid grid-cols-2 gap-2">
                  {SITUATIONS.map((sit) => (
                    <Select
                      key={sit}
                      label={`${SITUATION_LABELS[sit]}時`}
                      value={d.tactics.modes[sit]}
                      onChange={(v) => setTactic("modes", { ...d.tactics.modes, [sit]: v })}
                      options={TACTIC_MODES.map((m) => ({ value: m, label: TACTIC_MODE_LABELS[m].name }))}
                    />
                  ))}
                </div>
                <Button size="sm" variant="ghost" onClick={() => update({ tactics: DEFAULT_TACTICS })}>
                  戦術を既定に戻す
                </Button>
              </div>
            </Card>
          </div>
        </div>
      </fieldset>
    </div>
  );
}

function FormationPreview({
  formation,
  names,
}: {
  formation: (typeof FORMATIONS)[number];
  names: readonly (string | null)[];
}) {
  const slots = formationSlotsLocal(formation);
  const hy = RULES.court.y / 2;
  const hz = RULES.court.z / 2;
  const size = 220;
  const toPx = (y: number, z: number) => [((y + hy) / (2 * hy)) * size, ((hz - z) / (2 * hz)) * size] as const;
  const g = RULES.gateHalfSize;
  const [gx0, gy0] = toPx(-g, g);
  const [gx1, gy1] = toPx(g, -g);
  return (
    <svg
      viewBox={`-10 -10 ${size + 20} ${size + 20}`}
      className="mt-3 w-full max-w-64"
      role="img"
      aria-label={`${FORMATION_LABELS[formation]}の開始位置`}
    >
      <rect x={0} y={0} width={size} height={size} fill="#0f172a" stroke="#334155" />
      <rect x={gx0} y={gy0} width={gx1 - gx0} height={gy1 - gy0} fill="none" stroke="#38bdf8" strokeDasharray="3 3" />
      <text x={size / 2} y={size / 2 + 3} textAnchor="middle" fontSize="9" fill="#38bdf8">
        GATE
      </text>
      {slots.map(([y, z], i) => {
        const [px, py] = toPx(y, z);
        return (
          <g key={i}>
            <circle cx={px} cy={py} r={9} fill={names[i] ? "#0ea5e9" : "#334155"} />
            <text x={px} y={py + 3.5} textAnchor="middle" fontSize="10" fontWeight="bold" fill="#020617">
              {i + 1}
            </text>
            {names[i] && (
              <text x={px} y={py + 20} textAnchor="middle" fontSize="8" fill="#cbd5e1">
                {names[i]!.slice(0, 6)}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
