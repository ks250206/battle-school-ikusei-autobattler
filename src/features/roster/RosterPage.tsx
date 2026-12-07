import { useEffect, useMemo, useState } from "react";
import { reportError } from "../../app/toast";
import { Badge, Card, Empty, PageHeader, Select, Spinner } from "../../components/ui";
import { skillName } from "../../data/skills";
import { overallRating, STAT_KEYS, STAT_LABELS, type StatKey } from "../../domain/athlete/stats";
import { APTITUDE_LABELS, type Athlete, ROLE_LABELS, ROLES, type Role } from "../../domain/athlete/types";
import { repository } from "../../storage/repository";
import { AthletePortrait } from "./AthletePortrait";

type OriginFilter = "all" | "career" | "npc";
type SortKey = "overall" | "registered" | "name" | StatKey;

export function RosterPage() {
  const [athletes, setAthletes] = useState<Athlete[] | null>(null);
  const [origin, setOrigin] = useState<OriginFilter>("career");
  const [role, setRole] = useState<Role | "all">("all");
  const [sort, setSort] = useState<SortKey>("overall");
  const [query, setQuery] = useState("");

  useEffect(() => {
    repository
      .allAthletes()
      .then(setAthletes)
      .catch((e: unknown) => reportError(e));
  }, []);

  const list = useMemo(() => {
    if (!athletes) return [];
    const q = query.trim();
    const filtered = athletes.filter(
      (a) =>
        (origin === "all" || a.origin === origin) &&
        (role === "all" || a.preferredRole === role) &&
        (!q || a.name.includes(q)),
    );
    const by: Record<string, (a: Athlete, b: Athlete) => number> = {
      overall: (a, b) => overallRating(b.stats) - overallRating(a.stats),
      registered: (a, b) => b.registeredAt.localeCompare(a.registeredAt),
      name: (a, b) => a.name.localeCompare(b.name, "ja"),
    };
    const cmp = by[sort] ?? ((a: Athlete, b: Athlete) => b.stats[sort as StatKey] - a.stats[sort as StatKey]);
    return filtered.sort(cmp);
  }, [athletes, origin, role, sort, query]);

  if (!athletes) return <Spinner />;
  const careerCount = athletes.filter((a) => a.origin === "career").length;

  return (
    <div className="space-y-4">
      <PageHeader
        title="選手図鑑"
        subtitle={`卒業登録した選手 ${careerCount}人・NPC選手 ${athletes.length - careerCount}人。登録後の能力は固定です。`}
        back="#/"
      />
      <Card>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Select
            label="出身"
            value={origin}
            onChange={setOrigin}
            options={[
              { value: "career", label: "育成した選手" },
              { value: "npc", label: "NPC選手" },
              { value: "all", label: "すべて" },
            ]}
          />
          <Select
            label="推奨役割"
            value={role}
            onChange={setRole}
            options={[
              { value: "all" as const, label: "すべて" },
              ...ROLES.map((r) => ({ value: r, label: ROLE_LABELS[r].name })),
            ]}
          />
          <Select<SortKey>
            label="並び順"
            value={sort}
            onChange={setSort}
            options={[
              { value: "overall", label: "総合" },
              { value: "registered", label: "登録日" },
              { value: "name", label: "名前" },
              ...STAT_KEYS.map((k) => ({ value: k, label: STAT_LABELS[k].name })),
            ]}
          />
          <div className="space-y-1">
            <label htmlFor="roster-search" className="block text-sm text-slate-300">
              名前で検索
            </label>
            <input
              id="roster-search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="w-full rounded-md border border-slate-600 bg-slate-800 px-2 py-1.5"
            />
          </div>
        </div>
      </Card>
      {list.length === 0 ? (
        <Empty>
          {origin === "career" && careerCount === 0 ? (
            <>
              まだ登録された選手がいません。
              <a className="text-sky-300 underline" href="#/career/new">
                育成
              </a>
              を卒業すると図鑑に登録されます。
            </>
          ) : (
            "条件に合う選手がいません。"
          )}
        </Empty>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" data-testid="roster-list">
          {list.map((a) => (
            <li key={a.id}>
              <a
                href={`#/roster/${encodeURIComponent(a.id)}`}
                className="flex items-center gap-3 rounded-xl border border-slate-700/70 bg-slate-900/70 p-3 hover:border-sky-500"
              >
                <AthletePortrait appearance={a.appearance} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-bold">{a.name}</span>
                    <span className="font-mono text-lg font-black text-amber-300">{overallRating(a.stats)}</span>
                  </div>
                  <p className="text-xs text-slate-400">
                    {APTITUDE_LABELS[a.aptitude]}・{ROLE_LABELS[a.preferredRole].name}
                    {a.profile.graduationRank && `・ランク${a.profile.graduationRank}`}
                  </p>
                  {typeof a.profile.epithet === "string" && a.profile.epithet.length > 0 && (
                    <p className="truncate text-[11px] font-semibold text-sky-300">「{a.profile.epithet}」</p>
                  )}
                  <div className="mt-1 flex flex-wrap gap-1">
                    {a.origin === "npc" && <Badge>NPC</Badge>}
                    {a.skillIds.slice(0, 3).map((id) => (
                      <Badge key={id} color="violet">
                        {skillName(id)}
                      </Badge>
                    ))}
                    {a.skillIds.length > 3 && <Badge>+{a.skillIds.length - 3}</Badge>}
                  </div>
                </div>
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
