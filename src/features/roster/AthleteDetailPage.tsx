import { useEffect, useState } from "react";
import { navigate } from "../../app/router";
import { reportError, toast } from "../../app/toast";
import { Badge, Button, Card, Empty, PageHeader, Spinner, StatRow } from "../../components/ui";
import { SKILL_CATALOG } from "../../data/skills";
import { overallRating, STAT_KEYS, STAT_LABELS } from "../../domain/athlete/stats";
import {
  APTITUDE_LABELS,
  type Athlete,
  PERSONALITY_LABELS,
  type Personality,
  ROLE_LABELS,
} from "../../domain/athlete/types";
import type { TeamDefinition } from "../../domain/team/types";
import { repository } from "../../storage/repository";
import { AthletePortrait } from "./AthletePortrait";

export function AthleteDetailPage({ athleteId }: { athleteId: string }) {
  const [athlete, setAthlete] = useState<Athlete | null | "missing">(null);
  const [teams, setTeams] = useState<TeamDefinition[]>([]);

  useEffect(() => {
    Promise.all([repository.getAthlete(athleteId), repository.allTeams()])
      .then(([a, t]) => {
        setAthlete(a ?? "missing");
        setTeams(t.filter((x) => x.members.some((m) => m.athleteId === athleteId)));
      })
      .catch((e: unknown) => {
        reportError(e);
        setAthlete("missing");
      });
  }, [athleteId]);

  if (athlete === null) return <Spinner />;
  if (athlete === "missing")
    return (
      <div>
        <PageHeader title="選手" back="#/roster" />
        <Empty>選手が見つかりません。</Empty>
      </div>
    );
  const a = athlete;

  const remove = async () => {
    if (!window.confirm(`「${a.name}」を図鑑から削除しますか？`)) return;
    try {
      await repository.deleteAthlete(a.id);
      toast("削除しました");
      navigate("/roster");
    } catch (e) {
      reportError(e);
    }
  };

  const record = a.profile.matchRecord;
  return (
    <div className="space-y-4">
      <PageHeader
        title={a.name}
        subtitle={`${a.origin === "npc" ? "NPC選手" : "卒業生"}・${APTITUDE_LABELS[a.aptitude]}・推奨役割 ${ROLE_LABELS[a.preferredRole].name}・利き腕 ${a.dominantHand === "right" ? "右" : "左"}`}
        back="#/roster"
        actions={
          <>
            <Button onClick={() => navigate(`/teams/new?athlete=${encodeURIComponent(a.id)}`)}>
              この選手でチーム編成
            </Button>
            {a.origin === "career" && (
              <Button variant="danger" onClick={() => void remove()}>
                削除
              </Button>
            )}
          </>
        }
      />
      <div className="grid gap-4 lg:grid-cols-[20rem_1fr]">
        <div className="space-y-4">
          <Card>
            <div className="flex items-center gap-4">
              <AthletePortrait appearance={a.appearance} size={96} />
              <div>
                <p className="text-sm text-slate-400">総合</p>
                <p className="font-mono text-4xl font-black text-amber-300" data-testid="athlete-overall">
                  {overallRating(a.stats)}
                </p>
                <div className="mt-1 flex flex-wrap gap-1">
                  {a.profile.graduationRank && <Badge color="amber">卒業ランク {a.profile.graduationRank}</Badge>}
                  {typeof a.profile.epithet === "string" && a.profile.epithet.length > 0 && (
                    <Badge color="sky">「{a.profile.epithet}」</Badge>
                  )}
                </div>
              </div>
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-1 text-sm">
              {a.profile.evaluation !== undefined && (
                <>
                  <dt className="text-slate-400">育成評価</dt>
                  <dd className="text-right font-mono">{a.profile.evaluation}</dd>
                </>
              )}
              {record && (
                <>
                  <dt className="text-slate-400">在学中の戦績</dt>
                  <dd className="text-right">
                    {record.wins}勝{record.losses}敗{record.draws}分
                  </dd>
                </>
              )}
              <dt className="text-slate-400">登録日</dt>
              <dd className="text-right">
                {a.origin === "npc" ? "—" : new Date(a.registeredAt).toLocaleDateString("ja-JP")}
              </dd>
            </dl>
            {a.profile.note && <p className="mt-2 text-xs text-slate-400">{a.profile.note}</p>}
          </Card>
          <Card title="性格">
            <div className="space-y-1.5">
              {(Object.keys(PERSONALITY_LABELS) as (keyof Personality)[]).map((k) => (
                <div key={k} className="grid grid-cols-[5rem_1fr_2.5rem] items-center gap-2 text-sm">
                  <span className="text-slate-300">{PERSONALITY_LABELS[k]}</span>
                  <div className="h-2 rounded-full bg-slate-800">
                    <div className="h-full rounded-full bg-violet-400" style={{ width: `${a.personality[k]}%` }} />
                  </div>
                  <span className="text-right font-mono">{a.personality[k]}</span>
                </div>
              ))}
            </div>
          </Card>
          <Card title="所属チーム">
            {teams.length === 0 ? (
              <p className="text-sm text-slate-400">どのチームにも所属していません。</p>
            ) : (
              <ul className="space-y-1 text-sm">
                {teams.map((t) => (
                  <li key={t.id}>
                    <a className="text-sky-300 hover:underline" href={`#/teams/${encodeURIComponent(t.id)}`}>
                      {t.name}
                    </a>
                    <span className="ml-2 text-xs text-slate-400">
                      {ROLE_LABELS[t.members.find((m) => m.athleteId === a.id)!.role].name}
                      {t.captainId === a.id && "・キャプテン"}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
        <div className="space-y-4">
          <Card title="能力">
            <div className="space-y-2">
              {STAT_KEYS.map((k) => (
                <div key={k}>
                  <StatRow label={STAT_LABELS[k].name} short={STAT_LABELS[k].short} value={a.stats[k]} />
                  <p className="pl-1 text-[11px] text-slate-500">{STAT_LABELS[k].effect}</p>
                </div>
              ))}
            </div>
          </Card>
          <Card title="特殊能力">
            {a.skillIds.length === 0 ? (
              <p className="text-sm text-slate-400">なし</p>
            ) : (
              <ul className="grid gap-2 md:grid-cols-2">
                {a.skillIds.map((id) => {
                  const sk = SKILL_CATALOG.get(id);
                  return (
                    <li
                      key={id}
                      className={`rounded-lg border p-3 ${sk?.negative ? "border-rose-700" : "border-slate-700"}`}
                    >
                      <p className="font-bold">
                        {sk?.name ?? id} {sk?.negative && <Badge color="rose">負特性</Badge>}
                      </p>
                      <p className="text-xs text-slate-300">{sk?.description ?? "不明な特殊能力"}</p>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
