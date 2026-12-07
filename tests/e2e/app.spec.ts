import { expect, type Page, test } from "@playwright/test";

/** 致命的なエラー（未捕捉例外・console.error）を収集する。 */
function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(`console: ${m.text()}`);
  });
  return errors;
}

test("GitHub Pages の base パスで起動し、ハッシュ直リンクでも表示できる", async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto("./");
  await expect(page.getByRole("heading", { name: "ZERO-G ACADEMY" })).toBeVisible();
  await page.goto("./#/roster");
  await expect(page.getByRole("heading", { name: "選手図鑑" })).toBeVisible();
  await page.goto("./#/settings");
  await expect(page.getByRole("heading", { name: "設定" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("NPC同士の練習試合を3Dで観戦し、結果画面とリプレイを表示できる", async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto("./#/match/setup");
  await page.getByTestId("start-match").click();
  await expect(page.getByTestId("match-canvas")).toBeVisible();
  await expect(page.getByTestId("scoreboard")).toBeVisible();
  // ライブ観戦で時計が進む
  const clock = page.getByTestId("match-clock");
  const first = await clock.textContent();
  await expect.poll(async () => clock.textContent(), { timeout: 20_000 }).not.toBe(first);
  // 早送り → 結果画面
  await page.getByTestId("fast-forward").click();
  await page.getByTestId("goto-result").click({ timeout: 90_000 });
  await expect(page.getByTestId("result-winner")).toBeVisible();
  await expect(page.getByTestId("summary-blue")).toBeVisible();
  // リプレイ（シーク可能な再生）
  await page.getByTestId("watch-replay").click();
  await expect(page.getByTestId("match-canvas")).toBeVisible();
  expect(errors).toEqual([]);
});

test("新規育成→行動→試合→卒業→チーム登録→リーグを完走できる", async ({ page }) => {
  test.setTimeout(900_000);
  const errors = collectErrors(page);

  // 入学
  await page.goto("./#/career/new");
  await page.getByTestId("career-name").fill("天野 ソラ");
  await page.getByTestId("career-start").click();
  const career = page.getByTestId("career-page");
  await expect(career).toBeVisible();

  const trainings = ["shooting", "zeroG", "tacticsStudy", "jointDrill", "mental"] as const;
  let matches = 0;
  for (let step = 0; step < 400; step++) {
    await expect(career).toHaveAttribute("aria-busy", "false");
    const phase = await career.getAttribute("data-phase");
    if (phase === "graduation" || phase === "registered") break;
    const rev = Number(await career.getAttribute("data-rev"));

    if (phase === "event") {
      const modal = page.getByTestId("career-event");
      await expect(modal).toBeVisible();
      await modal.locator("button:enabled").first().click();
      await expect(career).not.toHaveAttribute("data-rev", String(rev));
      continue;
    }
    if (phase === "match") {
      await page.getByTestId("career-match-result").click();
      // 結果のみモードは計算完了後に自動で結果画面へ遷移する
      await expect(page.getByTestId("result-winner")).toBeVisible({ timeout: 120_000 });
      await page.getByTestId("result-continue").click();
      await expect(career).toBeVisible();
      await expect(career).not.toHaveAttribute("data-phase", "match");
      matches++;
      continue;
    }
    // 行動：体力が少なければ休養、それ以外は練習を順番に
    const energy = Number.parseInt((await page.getByTestId("career-energy").textContent()) ?? "0", 10);
    const action = energy < 45 ? "rest" : trainings[step % trainings.length]!;
    await page.getByTestId(`action-${action}`).click();
    await expect(career).not.toHaveAttribute("data-rev", String(rev));
  }
  expect(matches).toBe(9);
  await expect(career).toHaveAttribute("data-phase", "graduation");

  // 卒業フェーズでも登録前なら残りの経験点を使える（可能な能力を1つ購入）
  if (await page.getByTestId("career-leftover-exp").isVisible()) {
    await page.getByTestId("career-goto-growth").click();
  } else {
    await page.getByRole("tab", { name: "能力取得" }).click();
  }
  const buy = page.locator('[data-testid^="buy-"]:enabled').first();
  if ((await buy.count()) > 0) {
    const rev = await career.getAttribute("data-rev");
    await buy.click();
    await expect(career).not.toHaveAttribute("data-rev", rev ?? "");
    await expect(career).toHaveAttribute("data-phase", "graduation");
  }

  // 卒業登録 → 選手図鑑
  await page.getByTestId("career-register").click();
  await expect(career).toHaveAttribute("data-phase", "registered");
  await page.getByRole("link", { name: "選手図鑑で見る" }).click();
  await expect(page.getByRole("heading", { name: "天野 ソラ" })).toBeVisible();
  await expect(page.getByTestId("athlete-overall")).toBeVisible();

  // 卒業生を含む8人のチームを編成
  await page.getByRole("button", { name: "この選手でチーム編成" }).click();
  await expect(page.getByTestId("slot-athlete-0")).toHaveValue(/^grad_/);
  await page.getByTestId("team-name").fill("ソラ選抜");
  await page.getByTestId("team-autofill").click();
  await expect(page.getByTestId("team-errors")).toHaveCount(0);
  await page.getByTestId("team-save").click();
  await expect(page.getByRole("heading", { name: /チーム編集：ソラ選抜/ })).toBeVisible();

  // リーグ（マイチーム＋NPC）を作成し、全試合を消化
  await page.goto("./#/league");
  await expect(page.getByTestId("league-team-picker").getByRole("button", { name: /ソラ選抜/ })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.getByTestId("league-create").click();
  await expect(page.getByTestId("league-standings")).toBeVisible();
  // 1試合は結果のみで個別に実行
  await page.getByTestId("league-result").click();
  await expect(page.getByTestId("result-winner")).toBeVisible({ timeout: 120_000 });
  await page.getByTestId("result-continue").click();
  await expect(page.getByTestId("league-standings")).toBeVisible();
  // 残りは一括シミュレート
  await page.getByTestId("league-sim-rest").click();
  await expect(page.getByTestId("league-champion")).toBeVisible({ timeout: 600_000 });
  await expect(page.getByTestId("league-standings").locator("tbody tr")).toHaveCount(4);

  // 再読み込み後も保存されている
  await page.reload();
  await expect(page.getByTestId("league-champion")).toBeVisible();
  expect(errors).toEqual([]);
});
