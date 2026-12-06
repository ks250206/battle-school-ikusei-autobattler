import { useEffect, useState } from "react";
import { navigate } from "../../app/router";
import { reportError, toast } from "../../app/toast";
import { Badge, Button, Card, cx, Empty, PageHeader, Spinner, Toggle } from "../../components/ui";
import { MAPS } from "../../data/maps";
import {
  createSeason,
  LEAGUE_MAX_TEAMS,
  LEAGUE_MIN_TEAMS,
  type LeagueSeason,
  seasonFinished,
  standings,
} from "../../domain/team/league";
import type { TeamDefinition } from "../../domain/team/types";
import { uniqueId } from "../../shared/ids";
import { randomSeed } from "../../shared/rng";
import { repository } from "../../storage/repository";

export function LeagueListPage() {
  const [seasons, setSeasons] = useState<LeagueSeason[] | null>(null);
  const [teams, setTeams] = useState<TeamDefinition[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [name, setName] = useState("");
  const [doubleRound, setDoubleRound] = useState(false);
  const [mapIds, setMapIds] = useState<string[]>(MAPS.map((m) => m.id));

  const reload = () => {
    Promise.all([repository.listSeasons(), repository.allTeams()])
      .then(([s, t]) => {
        setSeasons(s);
        setTeams(t);
        setSelected((prev) => (prev.length > 0 ? prev : defaultSelection(t)));
      })
      .catch((e: unknown) => reportError(e));
  };
  useEffect(reload, []);

  const toggleTeam = (id: string) =>
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length >= LEAGUE_MAX_TEAMS ? prev : [...prev, id],
    );

  const create = async () => {
    try {
      const chosen = selected.map((id) => teams.find((t) => t.id === id)).filter((t): t is TeamDefinition => !!t);
      const now = new Date().toISOString();
      const season = createSeason({
        id: uniqueId("season"),
        name: name.trim() || `ローカルリーグ ${new Date().toLocaleDateString("ja-JP")}`,
        teams: chosen,
        seed: randomSeed(),
        mapIds: mapIds.length > 0 ? mapIds : [MAPS[0]!.id],
        doubleRound,
        now,
      });
      await repository.saveSeason(season);
      navigate(`/league/${encodeURIComponent(season.id)}`);
    } catch (e) {
      reportError(e, "リーグを作成できません");
    }
  };

  const remove = async (s: LeagueSeason) => {
    if (!window.confirm(`「${s.name}」を削除しますか？`)) return;
    try {
      await repository.deleteSeason(s.id);
      toast("削除しました");
      reload();
    } catch (e) {
      reportError(e);
    }
  };

  if (!seasons) return <Spinner />;
  const canCreate = selected.length >= LEAGUE_MIN_TEAMS && selected.length <= LEAGUE_MAX_TEAMS;

  return (
    <div className="space-y-6">
      <PageHeader
        title="リーグ"
        subtitle="4〜8チームの総当たり。勝ち3・引き分け1・負け0。同点は勝数→直接対決→同順位。"
        back="#/"
      />
      <Card title="新しいシーズンを作成">
        <div className="grid gap-4 lg:grid-cols-[1fr_18rem]">
          <div>
            <p className="mb-2 text-sm text-slate-300">
              参加チーム（{selected.length}/{LEAGUE_MAX_TEAMS}、最低{LEAGUE_MIN_TEAMS}）
            </p>
            <div className="grid gap-1.5 sm:grid-cols-2" data-testid="league-team-picker">
              {teams.map((t) => {
                const on = selected.includes(t.id);
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => toggleTeam(t.id)}
                    aria-pressed={on}
                    className={cx(
                      "flex items-center justify-between rounded-md border px-3 py-1.5 text-left text-sm",
                      on ? "border-sky-400 bg-sky-500/15" : "border-slate-700 bg-slate-800/60 hover:border-slate-500",
                    )}
                  >
                    <span className="truncate">
                      {on ? "✓ " : ""}
                      {t.name}
                    </span>
                    {t.origin === "npc" ? <Badge>NPC</Badge> : <Badge color="sky">マイチーム</Badge>}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="space-y-3">
            <div className="space-y-1">
              <label htmlFor="league-name" className="block text-sm text-slate-300">
                シーズン名
              </label>
              <input
                id="league-name"
                value={name}
                maxLength={30}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-md border border-slate-600 bg-slate-800 px-2 py-1.5"
              />
            </div>
            <Toggle label="ホーム＆アウェイ（2回戦総当たり）" checked={doubleRound} onChange={setDoubleRound} />
            <div>
              <p className="mb-1 text-sm text-slate-300">使用マップ（節ごとに順番に使用）</p>
              <div className="flex flex-wrap gap-3">
                {MAPS.map((m) => (
                  <Toggle
                    key={m.id}
                    label={m.name}
                    checked={mapIds.includes(m.id)}
                    onChange={(v) =>
                      setMapIds((prev) =>
                        v
                          ? MAPS.map((x) => x.id).filter((id) => id === m.id || prev.includes(id))
                          : prev.filter((x) => x !== m.id),
                      )
                    }
                  />
                ))}
              </div>
            </div>
            <Button
              variant="primary"
              className="w-full"
              disabled={!canCreate}
              onClick={() => void create()}
              data-testid="league-create"
            >
              シーズン開始
            </Button>
          </div>
        </div>
      </Card>

      <section>
        <h2 className="mb-2 text-lg font-bold">シーズン一覧</h2>
        {seasons.length === 0 ? (
          <Empty>まだシーズンがありません。</Empty>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {seasons.map((s) => {
              const done = s.fixtures.filter((f) => f.result).length;
              const finished = seasonFinished(s);
              const top = standings(s)[0];
              const leader = s.teams.find((t) => t.id === top?.teamId);
              return (
                <Card
                  key={s.id}
                  title={s.name}
                  actions={
                    <div className="flex gap-1">
                      <Button
                        size="sm"
                        variant="primary"
                        onClick={() => navigate(`/league/${encodeURIComponent(s.id)}`)}
                      >
                        {finished ? "結果" : "続ける"}
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => void remove(s)}>
                        削除
                      </Button>
                    </div>
                  }
                >
                  <p className="text-sm text-slate-300">
                    {s.teams.length}チーム・{done}/{s.fixtures.length}試合消化
                    {finished ? <Badge color="emerald">終了</Badge> : null}
                  </p>
                  {leader && (
                    <p className="text-xs text-slate-400">
                      {finished ? "優勝" : "首位"}：{leader.name}（勝点{top!.points}）
                    </p>
                  )}
                </Card>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

/** 既定の参加チーム：マイチームを優先し、足りなければNPCで4チームにする。 */
function defaultSelection(teams: readonly TeamDefinition[]): string[] {
  const mine = teams.filter((t) => t.origin === "user").slice(0, LEAGUE_MAX_TEAMS);
  const npc = teams.filter((t) => t.origin === "npc");
  const out = mine.map((t) => t.id);
  for (const t of npc) {
    if (out.length >= Math.max(LEAGUE_MIN_TEAMS, Math.min(6, mine.length + 3))) break;
    out.push(t.id);
  }
  return out;
}
