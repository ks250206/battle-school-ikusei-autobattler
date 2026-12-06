import { useEffect, useState } from "react";
import { reportError } from "../../app/toast";
import { Badge, Card, LinkButton } from "../../components/ui";
import { turnLabel } from "../../domain/career/calendar";
import type { CareerState } from "../../domain/career/types";
import { repository } from "../../storage/repository";

export function HomePage() {
  const [careers, setCareers] = useState<CareerState[] | null>(null);
  const [counts, setCounts] = useState({ athletes: 0, teams: 0, seasons: 0 });
  useEffect(() => {
    Promise.all([repository.listCareers(), repository.listAthletes(), repository.listTeams(), repository.listSeasons()])
      .then(([c, a, t, s]) => {
        setCareers(c);
        setCounts({ athletes: a.length, teams: t.length, seasons: s.length });
      })
      .catch((e: unknown) => reportError(e, "保存データを読み込めません"));
  }, []);
  const active = careers?.find((c) => c.phase !== "registered");
  return (
    <div className="space-y-6">
      <section className="relative overflow-hidden rounded-2xl border border-sky-900/60 bg-gradient-to-br from-slate-900 via-slate-900 to-sky-950 p-6 md:p-10">
        <p className="text-xs font-bold tracking-[0.3em] text-sky-300">ZERO-GRAVITY TACTICAL SPORT ACADEMY</p>
        <h1 className="mt-2 text-4xl font-black tracking-tight md:text-5xl">ZERO-G ACADEMY</h1>
        <p className="mt-3 max-w-2xl text-slate-300">
          無重力アリーナで戦う選手を3年間かけて育て、卒業生でチームを組み、自律AIによる8対8の立体戦術バトルで勝利を目指す。
          壁を蹴り、障害物を掴み、四肢をロックし、2人で開いたゲートを第三者が通過すれば勝利だ。
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <LinkButton href="#/career/new" variant="primary" className="text-lg">
            新規育成
          </LinkButton>
          {active && (
            <LinkButton href={`#/career/${encodeURIComponent(active.id)}`} className="text-lg">
              続きから（{active.athlete.name}・{turnLabel(active.turn)}）
            </LinkButton>
          )}
          <LinkButton href="#/match/setup">練習試合</LinkButton>
        </div>
        <div
          aria-hidden
          className="pointer-events-none absolute -right-10 -top-10 h-64 w-64 rotate-12 rounded-3xl border-4 border-sky-500/20"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -bottom-16 right-24 h-40 w-40 -rotate-6 border-4 border-orange-400/20"
        />
      </section>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <MenuCard href="#/career" title="育成" desc="3学年36ターン。練習・交流・イベント・定期試合で選手を育てる。">
          {careers && <Badge color="sky">育成データ {careers.length}</Badge>}
        </MenuCard>
        <MenuCard href="#/roster" title="選手図鑑" desc="卒業生とNPC選手の能力・特殊能力・性格・育成履歴。">
          <Badge color="sky">登録選手 {counts.athletes}</Badge>
        </MenuCard>
        <MenuCard href="#/teams" title="チーム編成" desc="8人の役割・開始位置・キャプテン・戦術・個人AI設定。">
          <Badge color="sky">保存チーム {counts.teams}</Badge>
        </MenuCard>
        <MenuCard href="#/league" title="リーグ" desc="4〜8チームのローカルリーグ。勝3・分1・負0。">
          <Badge color="sky">シーズン {counts.seasons}</Badge>
        </MenuCard>
        <MenuCard href="#/replays" title="リプレイ・記録" desc="保存したリプレイの再生と試合分析。" />
        <MenuCard href="#/settings" title="設定" desc="描画品質・演出低減・カメラ感度・バックアップ。" />
      </div>

      <Card title="ルールの要点">
        <ul className="grid gap-2 text-sm text-slate-300 md:grid-cols-2">
          <li>・無重力：選手は壁・障害物を掴んで蹴ったときだけ加速し、空中では軌道を変えられない。</li>
          <li>
            ・射撃は一定間隔。命中した部位がロックされ、胴体なら行動不能、腕なら射撃・パネル操作、脚なら発進が制限される。
          </li>
          <li>・相手ゲートの2枚のパネルを2人で3秒同時操作すると8秒間開門。起動者以外の味方が通過すれば勝利。</li>
          <li>・180秒で決着しなければ最大起動進捗→活動人数で判定。全員行動不能でも決着。</li>
        </ul>
      </Card>
    </div>
  );
}

function MenuCard({
  href,
  title,
  desc,
  children,
}: {
  href: string;
  title: string;
  desc: string;
  children?: React.ReactNode;
}) {
  return (
    <a
      href={href}
      className="group block rounded-xl border border-slate-700/70 bg-slate-900/70 p-4 transition-colors hover:border-sky-500/70 hover:bg-slate-800/70"
    >
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold group-hover:text-sky-200">{title}</h2>
        {children}
      </div>
      <p className="mt-1 text-sm text-slate-400">{desc}</p>
    </a>
  );
}
