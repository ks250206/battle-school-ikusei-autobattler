import { useRef, useState } from "react";
import { settingsStore, updateSettings } from "../../app/settings";
import { useStore } from "../../app/store";
import { reportError, toast } from "../../app/toast";
import { type SoundSettings, soundEngine } from "../../audio/soundEngine";
import { Button, Card, PageHeader, Select, Slider, Toggle } from "../../components/ui";
import type { RenderOptions } from "../../rendering/matchRenderer";
import { SPEED_OPTIONS } from "../../simulation/worker/protocol";
import { REPLAY_LIMIT } from "../../storage/db";
import { envelopeToJson, repository } from "../../storage/repository";

export function SettingsPage() {
  const settings = useStore(settingsStore);
  const [includeReplays, setIncludeReplays] = useState(false);
  const [importMode, setImportMode] = useState<"merge" | "replace">("merge");
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const setRender = <K extends keyof RenderOptions>(k: K, v: RenderOptions[K]) =>
    void updateSettings((s) => ({ ...s, render: { ...s.render, [k]: v } })).catch((e: unknown) =>
      reportError(e, "設定を保存できません"),
    );

  const setSound = <K extends keyof SoundSettings>(k: K, v: SoundSettings[K]) => {
    soundEngine.unlock();
    void updateSettings((s) => ({ ...s, sound: { ...s.sound, [k]: v } })).catch((e: unknown) =>
      reportError(e, "設定を保存できません"),
    );
  };

  const exportData = async () => {
    setBusy(true);
    try {
      const now = new Date().toISOString();
      const env = await repository.exportAll(includeReplays, now);
      const blob = new Blob([envelopeToJson(env)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `zero-g-academy-${now.slice(0, 10)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast("バックアップを書き出しました", "success");
    } catch (e) {
      reportError(e, "エクスポートに失敗しました");
    } finally {
      setBusy(false);
    }
  };

  const importData = async (file: File) => {
    if (importMode === "replace" && !window.confirm("現在のデータをすべて置き換えます。よろしいですか？")) return;
    setBusy(true);
    try {
      const text = await file.text();
      const r = await repository.importJson(text, importMode);
      toast(
        `読み込みました：育成${r.careers}・選手${r.athletes}・チーム${r.teams}・リーグ${r.leagueSeasons}・試合${r.matches}・リプレイ${r.replays}`,
        "success",
        6000,
      );
    } catch (e) {
      reportError(e, "インポートに失敗しました（データは変更されていません）");
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const clearData = async () => {
    if (!window.confirm("すべての育成・選手・チーム・リーグ・試合記録を削除します。元に戻せません。よろしいですか？"))
      return;
    try {
      await repository.clearAll();
      toast("すべてのデータを削除しました");
    } catch (e) {
      reportError(e);
    }
  };

  const r = settings.render;
  return (
    <div className="space-y-4">
      <PageHeader title="設定" back="#/" />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="観戦・描画">
          <div className="space-y-3">
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              <Toggle label="奥行きグリッド" checked={r.showGrid} onChange={(v) => setRender("showGrid", v)} />
              <Toggle label="進行ベクトル" checked={r.showVelocity} onChange={(v) => setRender("showVelocity", v)} />
              <Toggle label="射線" checked={r.showShots} onChange={(v) => setRender("showShots", v)} />
              <Toggle
                label="選択選手の軌道"
                checked={r.showTrajectory}
                onChange={(v) => setRender("showTrajectory", v)}
              />
              <Toggle label="選手ラベル" checked={r.showLabels} onChange={(v) => setRender("showLabels", v)} />
              <Toggle label="ブルーム発光" checked={r.bloom !== false} onChange={(v) => setRender("bloom", v)} />
              <Toggle label="演出を減らす" checked={r.reduceMotion} onChange={(v) => setRender("reduceMotion", v)} />
            </div>
            <Select
              label="エフェクト品質"
              value={r.quality}
              onChange={(v) => setRender("quality", v)}
              options={[
                { value: "high", label: "高（アンチエイリアス・高DPI解像度）" },
                { value: "low", label: "低（軽量：アンチエイリアスなし・等倍解像度）" },
              ]}
            />
            <Slider
              label="解像度スケール"
              value={r.resolutionScale}
              min={0.5}
              max={1}
              step={0.05}
              onChange={(v) => setRender("resolutionScale", v)}
              format={(v) => `${Math.round(v * 100)}%`}
            />
            <Slider
              label="カメラ感度"
              value={r.cameraSensitivity}
              min={0.3}
              max={2}
              step={0.1}
              onChange={(v) => setRender("cameraSensitivity", v)}
              format={(v) => v.toFixed(1)}
            />
          </div>
        </Card>
        <Card title="試合">
          <div className="space-y-3">
            <Select
              label="既定の再生速度"
              value={String(settings.defaultSpeed)}
              onChange={(v) =>
                void updateSettings((s) => ({ ...s, defaultSpeed: Number(v) })).catch((e: unknown) => reportError(e))
              }
              options={SPEED_OPTIONS.map((sp) => ({ value: String(sp), label: `${sp}倍速` }))}
            />
            <Select
              label="練習試合の既定"
              value={settings.defaultMatchMode}
              onChange={(v) =>
                void updateSettings((s) => ({ ...s, defaultMatchMode: v })).catch((e: unknown) => reportError(e))
              }
              options={[
                { value: "watch", label: "観戦する" },
                { value: "result", label: "結果のみ" },
              ]}
            />
            <p className="text-xs text-slate-500">
              観戦中のショートカット：Space＝一時停止、←/→＝5秒シーク、1〜4＝速度、C＝カメラ切替。保存できるリプレイは最大
              {REPLAY_LIMIT}件（古いものから削除）。
            </p>
          </div>
        </Card>
        <Card title="サウンド（Web Audio シンセ）">
          <div className="space-y-3">
            <Toggle label="すべてミュート" checked={settings.sound.muted} onChange={(v) => setSound("muted", v)} />
            <Slider
              label="マスター音量"
              value={settings.sound.masterVolume}
              min={0}
              max={1}
              step={0.05}
              onChange={(v) => setSound("masterVolume", v)}
              format={(v) => `${Math.round(v * 100)}%`}
            />
            <Slider
              label="効果音（SE）"
              value={settings.sound.sfxVolume}
              min={0}
              max={1}
              step={0.05}
              onChange={(v) => setSound("sfxVolume", v)}
              format={(v) => `${Math.round(v * 100)}%`}
            />
            <Slider
              label="BGM"
              value={settings.sound.bgmVolume}
              min={0}
              max={1}
              step={0.05}
              onChange={(v) => setSound("bgmVolume", v)}
              format={(v) => `${Math.round(v * 100)}%`}
            />
            <div className="flex flex-wrap gap-2 pt-1">
              <Button
                size="sm"
                onClick={() => {
                  soundEngine.unlock();
                  soundEngine.playSfx("trainGreat");
                }}
              >
                ▶ 大成功SEテスト
              </Button>
              <Button
                size="sm"
                onClick={() => {
                  soundEngine.unlock();
                  soundEngine.playSfx("gateOpen");
                }}
              >
                ▶ ゲート開放SEテスト
              </Button>
            </div>
          </div>
        </Card>
        <Card title="バックアップ（JSON）">
          <div className="space-y-3">
            <p className="text-sm text-slate-400">
              データはこのブラウザのIndexedDBに保存されます。ブラウザのデータ削除に備えて定期的に書き出してください。
            </p>
            <Toggle
              label="リプレイも含める（ファイルが大きくなります）"
              checked={includeReplays}
              onChange={setIncludeReplays}
            />
            <Button onClick={() => void exportData()} disabled={busy} data-testid="export-data">
              エクスポート
            </Button>
            <hr className="border-slate-800" />
            <Select
              label="読み込み方法"
              value={importMode}
              onChange={setImportMode}
              options={[
                { value: "merge", label: "統合（同じIDは上書き）" },
                { value: "replace", label: "置き換え（現在のデータを削除）" },
              ]}
            />
            <div>
              <label htmlFor="import-file" className="mb-1 block text-sm text-slate-300">
                インポートするファイル
              </label>
              <input
                id="import-file"
                ref={fileRef}
                type="file"
                accept="application/json,.json"
                disabled={busy}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void importData(f);
                }}
                className="block w-full text-sm text-slate-300 file:mr-3 file:rounded-md file:border-0 file:bg-slate-700 file:px-3 file:py-1.5 file:text-slate-100"
                data-testid="import-file"
              />
              <p className="mt-1 text-xs text-slate-500">
                形式・バージョン・ID重複・値の範囲を検証し、問題があれば何も変更しません。
              </p>
            </div>
          </div>
        </Card>
        <Card title="データの削除" className="border-rose-900/60">
          <p className="mb-3 text-sm text-slate-400">
            育成・選手・チーム・リーグ・試合記録・リプレイ・設定をすべて削除します。
          </p>
          <Button variant="danger" onClick={() => void clearData()}>
            すべて削除
          </Button>
        </Card>
      </div>
    </div>
  );
}
