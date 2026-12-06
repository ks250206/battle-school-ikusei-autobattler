import { useMemo, useState } from "react";
import { navigate } from "../../app/router";
import { reportError } from "../../app/toast";
import { Button, Card, PageHeader, Select, Slider, StatRow } from "../../components/ui";
import { STAT_KEYS, STAT_LABELS, statTotal } from "../../domain/athlete/stats";
import {
  APTITUDE_LABELS,
  type Appearance,
  type Aptitude,
  type DominantHand,
  PERSONALITY_LABELS,
  type Personality,
} from "../../domain/athlete/types";
import { createCareer, previewInitialStats } from "../../domain/career/career";
import { uniqueId } from "../../shared/ids";
import { randomSeed } from "../../shared/rng";
import { repository } from "../../storage/repository";
import { AthletePortrait } from "../roster/AthletePortrait";

const APTITUDE_DESC: Readonly<Record<Aptitude, string>> = {
  marksman: "射撃精度・反応速度が伸びやすい",
  mover: "運動制御・持久力が伸びやすい",
  tactician: "戦術判断・空間認識が伸びやすい",
  allrounder: "偏りが少なく、どの役割もこなせる",
  leader: "統率力・精神力が伸びやすい",
};

const PRESETS: readonly { id: string; label: string; value: Personality }[] = [
  { id: "hot", label: "熱血", value: { aggression: 75, caution: 30, cooperation: 55, autonomy: 55 } },
  { id: "calm", label: "冷静", value: { aggression: 40, caution: 70, cooperation: 55, autonomy: 50 } },
  { id: "team", label: "協調", value: { aggression: 45, caution: 50, cooperation: 80, autonomy: 30 } },
  { id: "lone", label: "一匹狼", value: { aggression: 60, caution: 45, cooperation: 30, autonomy: 80 } },
];

export function NewCareerPage() {
  const [name, setName] = useState("");
  const [aptitude, setAptitude] = useState<Aptitude>("allrounder");
  const [hand, setHand] = useState<DominantHand>("right");
  const [personality, setPersonality] = useState<Personality>(PRESETS[0]!.value);
  const [appearance, setAppearance] = useState<Appearance>({ hue: 200, visor: "round", build: "standard" });
  const [seed, setSeed] = useState(() => randomSeed());
  const [saving, setSaving] = useState(false);
  const stats = useMemo(() => previewInitialStats(seed, aptitude), [seed, aptitude]);

  const start = async () => {
    setSaving(true);
    try {
      const career = createCareer({
        id: uniqueId("career"),
        seed,
        name: name.trim() || "新入生",
        aptitude,
        appearance,
        dominantHand: hand,
        personality,
        now: new Date().toISOString(),
      });
      await repository.saveCareer(career);
      navigate(`/career/${encodeURIComponent(career.id)}`);
    } catch (e) {
      reportError(e, "育成データを保存できません");
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="入学手続き"
        subtitle="名前・外観・利き腕・性格・素質タイプを選んでください。初期能力は合計値が一定範囲に収まるよう生成されます。"
        back="#/career"
      />
      <div className="grid gap-4 lg:grid-cols-[1fr_22rem]">
        <Card title="選手の設定">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-1">
              <label htmlFor="career-name" className="block text-sm text-slate-300">
                名前
              </label>
              <input
                id="career-name"
                value={name}
                maxLength={20}
                onChange={(e) => setName(e.target.value)}
                placeholder="例：天野 ソラ"
                className="w-full rounded-md border border-slate-600 bg-slate-800 px-2 py-1.5"
                data-testid="career-name"
              />
            </div>
            <Select
              label="素質タイプ"
              value={aptitude}
              onChange={setAptitude}
              options={(Object.keys(APTITUDE_LABELS) as Aptitude[]).map((k) => ({
                value: k,
                label: `${APTITUDE_LABELS[k]}：${APTITUDE_DESC[k]}`,
              }))}
            />
            <Select
              label="利き腕"
              value={hand}
              onChange={setHand}
              options={[
                { value: "right", label: "右" },
                { value: "left", label: "左" },
              ]}
            />
            <div className="grid grid-cols-2 gap-2">
              <Select
                label="バイザー"
                value={appearance.visor}
                onChange={(v) => setAppearance({ ...appearance, visor: v })}
                options={[
                  { value: "round", label: "ラウンド" },
                  { value: "slit", label: "スリット" },
                  { value: "wide", label: "ワイド" },
                ]}
              />
              <Select
                label="体格"
                value={appearance.build}
                onChange={(v) => setAppearance({ ...appearance, build: v })}
                options={[
                  { value: "slim", label: "細身" },
                  { value: "standard", label: "標準" },
                  { value: "sturdy", label: "がっしり" },
                ]}
              />
            </div>
            <Slider
              label="スーツの色相"
              value={appearance.hue}
              min={0}
              max={359}
              onChange={(v) => setAppearance({ ...appearance, hue: v })}
            />
          </div>
          <div className="mt-5">
            <p className="mb-2 text-sm text-slate-300">性格（行動傾向。能力値には影響しません）</p>
            <div className="mb-3 flex flex-wrap gap-2">
              {PRESETS.map((p) => (
                <Button
                  key={p.id}
                  size="sm"
                  variant={JSON.stringify(p.value) === JSON.stringify(personality) ? "primary" : "secondary"}
                  onClick={() => setPersonality(p.value)}
                >
                  {p.label}
                </Button>
              ))}
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              {(Object.keys(PERSONALITY_LABELS) as (keyof Personality)[]).map((k) => (
                <Slider
                  key={k}
                  label={PERSONALITY_LABELS[k]}
                  value={personality[k]}
                  onChange={(v) => setPersonality({ ...personality, [k]: v })}
                />
              ))}
            </div>
          </div>
        </Card>
        <div className="space-y-4">
          <Card title="初期能力">
            <div className="mb-3 flex items-center gap-3">
              <AthletePortrait appearance={appearance} size={72} />
              <div className="text-sm text-slate-300">
                <p>合計 {statTotal(stats)}</p>
                <Button size="sm" className="mt-1" onClick={() => setSeed(randomSeed())}>
                  別の新入生にする
                </Button>
              </div>
            </div>
            <div className="space-y-1.5">
              {STAT_KEYS.map((k) => (
                <StatRow key={k} label={STAT_LABELS[k].name} short={STAT_LABELS[k].short} value={stats[k]} />
              ))}
            </div>
            <p className="mt-2 text-xs text-slate-500">育成シード {seed}（記録されます）</p>
          </Card>
          <Button
            variant="primary"
            size="lg"
            className="w-full"
            onClick={() => void start()}
            disabled={saving}
            data-testid="career-start"
          >
            入学する
          </Button>
        </div>
      </div>
    </div>
  );
}
