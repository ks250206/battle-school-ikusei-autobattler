import { useEffect, useState } from "react";
import { reportError, toast } from "../../app/toast";
import { Badge, Button, Card, Empty, LinkButton, PageHeader, Spinner } from "../../components/ui";
import { overallRating } from "../../domain/athlete/stats";
import { APTITUDE_LABELS } from "../../domain/athlete/types";
import { turnLabel } from "../../domain/career/calendar";
import type { CareerState } from "../../domain/career/types";
import { repository } from "../../storage/repository";
import { AthletePortrait } from "../roster/AthletePortrait";

export function CareerListPage() {
  const [careers, setCareers] = useState<CareerState[] | null>(null);
  const reload = () => {
    repository
      .listCareers()
      .then(setCareers)
      .catch((e: unknown) => reportError(e));
  };
  useEffect(reload, []);
  const remove = async (c: CareerState) => {
    if (!window.confirm(`「${c.athlete.name}」の育成データを削除しますか？（登録済みの選手は残ります）`)) return;
    try {
      await repository.deleteCareer(c.id);
      toast("削除しました");
      reload();
    } catch (e) {
      reportError(e);
    }
  };
  return (
    <div>
      <PageHeader
        title="育成"
        subtitle="3学年×12か月の育成。行動・イベント・試合の確定ごとに自動保存されます。"
        back="#/"
        actions={
          <LinkButton href="#/career/new" variant="primary">
            新規育成
          </LinkButton>
        }
      />
      {!careers ? (
        <Spinner />
      ) : careers.length === 0 ? (
        <Empty>育成データがありません。「新規育成」から始めましょう。</Empty>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {careers.map((c) => (
            <Card key={c.id}>
              <div className="flex items-center gap-3">
                <AthletePortrait appearance={c.athlete.appearance} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-lg font-bold">{c.athlete.name}</p>
                  <p className="text-sm text-slate-400">
                    {APTITUDE_LABELS[c.athlete.aptitude]}・総合 {overallRating(c.athlete.stats)}・{turnLabel(c.turn)}
                  </p>
                  <div className="mt-1 flex gap-1">
                    {c.phase === "registered" ? (
                      <Badge color="emerald">卒業・登録済み</Badge>
                    ) : c.phase === "graduation" ? (
                      <Badge color="amber">卒業待ち</Badge>
                    ) : (
                      <Badge color="sky">育成中</Badge>
                    )}
                  </div>
                </div>
                <div className="flex flex-col gap-1">
                  <LinkButton href={`#/career/${encodeURIComponent(c.id)}`} variant="primary">
                    {c.phase === "registered" ? "記録" : "続ける"}
                  </LinkButton>
                  <Button size="sm" variant="ghost" onClick={() => void remove(c)}>
                    削除
                  </Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
