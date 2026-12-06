import { useEffect, useMemo, useState } from "react";
import { useRoute } from "../../app/router";
import { settingsStore } from "../../app/settings";
import { reportError } from "../../app/toast";
import { Badge, Button, Card, PageHeader, Select, Spinner, TeamMark } from "../../components/ui";
import { MAPS } from "../../data/maps";
import { NPC_TEAMS } from "../../data/npcTeams";
import { overallRating } from "../../domain/athlete/stats";
import { type Athlete, ROLE_LABELS } from "../../domain/athlete/types";
import { FORMATION_LABELS, TACTIC_MODE_LABELS } from "../../domain/team/tactics";
import type { TeamDefinition } from "../../domain/team/types";
import { randomSeed } from "../../shared/rng";
import { repository } from "../../storage/repository";
import { configForTeams, startMatch } from "./matchFlow";

export function MatchSetupPage() {
  const route = useRoute();
  const [teams, setTeams] = useState<TeamDefinition[] | null>(null);
  const [athletes, setAthletes] = useState<Athlete[]>([]);
  const [blueId, setBlueId] = useState(route.query.get("blue") ?? NPC_TEAMS[0]!.team.id);
  const [redId, setRedId] = useState(route.query.get("red") ?? NPC_TEAMS[1]!.team.id);
  const [mapId, setMapId] = useState(MAPS[0]!.id);
  const [seed, setSeed] = useState(() => randomSeed() % 100000);
  const [mode, setMode] = useState<"watch" | "result">(settingsStore.get().defaultMatchMode);
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    Promise.all([repository.allTeams(), repository.allAthletes()])
      .then(([t, a]) => {
        setTeams(t);
        setAthletes(a);
      })
      .catch((e: unknown) => reportError(e));
  }, []);

  const options = useMemo(
    () => (teams ?? []).map((t) => ({ value: t.id, label: `${t.origin === "npc" ? "[NPC] " : ""}${t.name}` })),
    [teams],
  );
  if (!teams) return <Spinner />;
  const blue = teams.find((t) => t.id === blueId) ?? teams[0]!;
  const red = teams.find((t) => t.id === redId) ?? teams[1]!;

  const start = async () => {
    setStarting(true);
    try {
      const config = await configForTeams({ blue, red, mapId, seed });
      startMatch({ config, context: { kind: "friendly" }, title: "練習試合", returnTo: "#/", mode });
    } catch (e) {
      reportError(e, "試合を開始できません");
      setStarting(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="練習試合"
        subtitle="チーム・マップ・シードを選んで自動試合を行います。同じシード・編成なら同じ結果になります。"
        back="#/"
      />
      <div className="grid gap-4 md:grid-cols-2">
        <Card
          title={
            <span>
              <TeamMark team="blue" /> ▲陣営（-X側ゲートを守る）
            </span>
          }
        >
          <Select label="チーム" value={blue.id} options={options} onChange={setBlueId} />
          <TeamPreview team={blue} athletes={athletes} />
        </Card>
        <Card
          title={
            <span>
              <TeamMark team="red" /> ■陣営（+X側ゲートを守る）
            </span>
          }
        >
          <Select label="チーム" value={red.id} options={options} onChange={setRedId} />
          <TeamPreview team={red} athletes={athletes} />
        </Card>
      </div>
      <Card title="試合設定">
        <div className="grid gap-4 md:grid-cols-3">
          <div>
            <Select
              label="マップ"
              value={mapId}
              options={MAPS.map((m) => ({ value: m.id, label: m.name }))}
              onChange={setMapId}
            />
            <p className="mt-1 text-xs text-slate-400">{MAPS.find((m) => m.id === mapId)?.description}</p>
          </div>
          <div className="space-y-1">
            <label className="block text-sm text-slate-300" htmlFor="seed">
              シード
            </label>
            <div className="flex gap-2">
              <input
                id="seed"
                type="number"
                value={seed}
                min={0}
                onChange={(e) => setSeed(Math.max(0, Math.floor(Number(e.target.value) || 0)))}
                className="w-full rounded-md border border-slate-600 bg-slate-800 px-2 py-1.5"
              />
              <Button size="sm" onClick={() => setSeed(randomSeed() % 100000)}>
                乱数
              </Button>
            </div>
          </div>
          <Select
            label="観戦方法"
            value={mode}
            onChange={setMode}
            options={[
              { value: "watch", label: "観戦する（0.5〜4倍速・シーク可）" },
              { value: "result", label: "結果のみ（高速計算）" },
            ]}
          />
        </div>
        <div className="mt-4 flex justify-end">
          <Button
            variant="primary"
            size="lg"
            onClick={() => void start()}
            disabled={starting}
            data-testid="start-match"
          >
            試合開始
          </Button>
        </div>
      </Card>
    </div>
  );
}

export function TeamPreview({ team, athletes }: { team: TeamDefinition; athletes: readonly Athlete[] }) {
  const members = team.members
    .slice()
    .sort((a, b) => a.slot - b.slot)
    .map((m) => ({ m, a: athletes.find((x) => x.id === m.athleteId) }));
  const avg = Math.round(
    members.reduce((s, x) => s + (x.a ? overallRating(x.a.stats) : 0), 0) / Math.max(1, members.length),
  );
  return (
    <div className="mt-3 space-y-2 text-sm">
      <div className="flex flex-wrap gap-2">
        <Badge color="sky">総合 {avg}</Badge>
        <Badge>隊形 {FORMATION_LABELS[team.tactics.formation]}</Badge>
        <Badge>基本 {TACTIC_MODE_LABELS[team.tactics.baseMode].name}</Badge>
        <Badge>ゲート優先 {team.tactics.gatePriority}</Badge>
      </div>
      <ul className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-xs text-slate-300">
        {members.map(({ m, a }) => (
          <li key={m.athleteId} className="flex justify-between gap-2">
            <span className="truncate">
              {a?.name ?? "？"}
              {team.captainId === m.athleteId && <span className="ml-1 text-amber-300">©</span>}
            </span>
            <span className="shrink-0 text-slate-500">
              {ROLE_LABELS[m.role].mark} {a ? overallRating(a.stats) : "-"}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
