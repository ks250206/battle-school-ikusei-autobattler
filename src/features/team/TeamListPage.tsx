import { useEffect, useState } from "react";
import { reportError, toast } from "../../app/toast";
import { Badge, Button, Card, Empty, LinkButton, PageHeader, Spinner } from "../../components/ui";
import { NPC_TEAMS } from "../../data/npcTeams";
import type { Athlete } from "../../domain/athlete/types";
import type { TeamDefinition } from "../../domain/team/types";
import { repository } from "../../storage/repository";
import { TeamPreview } from "../match/MatchSetupPage";

export function TeamListPage() {
  const [teams, setTeams] = useState<TeamDefinition[] | null>(null);
  const [athletes, setAthletes] = useState<Athlete[]>([]);

  const reload = () => {
    Promise.all([repository.listTeams(), repository.allAthletes()])
      .then(([t, a]) => {
        setTeams(t);
        setAthletes(a);
      })
      .catch((e: unknown) => reportError(e));
  };
  useEffect(reload, []);

  const remove = async (t: TeamDefinition) => {
    if (!window.confirm(`チーム「${t.name}」を削除しますか？`)) return;
    try {
      await repository.deleteTeam(t.id);
      toast("削除しました");
      reload();
    } catch (e) {
      reportError(e);
    }
  };

  if (!teams) return <Spinner />;
  return (
    <div className="space-y-6">
      <PageHeader
        title="チーム"
        subtitle="登録選手とNPC選手から8人を選び、役割・開始スロット・戦術を設定します。"
        back="#/"
        actions={
          <LinkButton href="#/teams/new" variant="primary">
            新規チーム
          </LinkButton>
        }
      />
      <section>
        <h2 className="mb-2 text-lg font-bold">マイチーム</h2>
        {teams.length === 0 ? (
          <Empty>まだチームがありません。「新規チーム」から作成するか、下のNPCチームを複製して編集できます。</Empty>
        ) : (
          <div className="grid gap-3 md:grid-cols-2" data-testid="team-list">
            {teams.map((t) => (
              <Card
                key={t.id}
                title={
                  <span>
                    {t.name} <span className="text-xs text-slate-500">{t.short}</span>
                  </span>
                }
                actions={
                  <div className="flex gap-1">
                    <LinkButton
                      href={`#/teams/${encodeURIComponent(t.id)}`}
                      variant="primary"
                      className="px-3 py-1 text-sm"
                    >
                      編集
                    </LinkButton>
                    <LinkButton href={`#/match/setup?blue=${encodeURIComponent(t.id)}`} className="px-3 py-1 text-sm">
                      練習試合
                    </LinkButton>
                    <Button size="sm" variant="ghost" onClick={() => void remove(t)}>
                      削除
                    </Button>
                  </div>
                }
              >
                <TeamPreview team={t} athletes={athletes} />
              </Card>
            ))}
          </div>
        )}
      </section>
      <section>
        <h2 className="mb-2 text-lg font-bold">NPCチーム</h2>
        <div className="grid gap-3 md:grid-cols-2">
          {NPC_TEAMS.map((b) => (
            <Card
              key={b.team.id}
              title={
                <span>
                  {b.team.name} <Badge>Lv{b.level}</Badge>
                </span>
              }
              actions={
                <LinkButton href={`#/teams/new?from=${encodeURIComponent(b.team.id)}`} className="px-3 py-1 text-sm">
                  複製して編集
                </LinkButton>
              }
            >
              <p className="text-xs text-slate-400">{b.description}</p>
              <TeamPreview team={b.team} athletes={b.athletes} />
            </Card>
          ))}
        </div>
      </section>
    </div>
  );
}
