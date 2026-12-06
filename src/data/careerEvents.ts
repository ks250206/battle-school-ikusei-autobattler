import type { CareerEventDef } from "../domain/career/events";

/**
 * 学園イベント（データ駆動）。条件・重み・選択肢・効果・再発制限・フラグで構成する。
 * 選択肢の hint にはリスク・リターン、または不確実性を明示する。
 */
export const CAREER_EVENTS: readonly CareerEventDef[] = [
  // ---- 固定イベント ----
  {
    id: "enrollment",
    title: "入学式",
    kind: "fixed",
    speaker: "kirishima",
    text: "ゼロG・アカデミーへようこそ。三年後、君はどんな選手になっている？ まずは最初の目標を決めよう。",
    condition: { turns: [0] },
    weight: 0,
    maxOccurrences: 1,
    cooldownTurns: 0,
    choices: [
      {
        id: "aim",
        label: "誰よりも正確に撃つ",
        hint: "技術経験点 +15",
        outcomes: [
          { weight: 1, text: "射撃場の場所を真っ先に確認した。", effects: [{ type: "exp", exp: { technique: 15 } }] },
        ],
      },
      {
        id: "move",
        label: "誰よりも速く飛ぶ",
        hint: "身体経験点 +15",
        outcomes: [
          {
            weight: 1,
            text: "無重力ホールの壁を蹴る感覚が忘れられない。",
            effects: [{ type: "exp", exp: { physical: 15 } }],
          },
        ],
      },
      {
        id: "think",
        label: "誰よりも先を読む",
        hint: "戦術経験点 +15",
        outcomes: [
          { weight: 1, text: "過去の名勝負の記録を借りてきた。", effects: [{ type: "exp", exp: { tactics: 15 } }] },
        ],
      },
    ],
  },
  {
    id: "specialization",
    title: "役割専門化ガイダンス",
    kind: "fixed",
    speaker: "kirishima",
    text: "二年目からは役割ごとの専門訓練が始まる。自分の役割を選びなさい。",
    condition: { turns: [12] },
    weight: 0,
    maxOccurrences: 1,
    cooldownTurns: 0,
    choices: [
      {
        id: "runner",
        label: "ランナー",
        hint: "役割をランナーに。身体経験点 +12",
        outcomes: [
          {
            weight: 1,
            text: "ゲートへ一直線に飛ぶ訓練が始まった。",
            effects: [
              { type: "role", role: "runner" },
              { type: "exp", exp: { physical: 12 } },
            ],
          },
        ],
      },
      {
        id: "attacker",
        label: "アタッカー",
        hint: "役割をアタッカーに。技術経験点 +12",
        outcomes: [
          {
            weight: 1,
            text: "射撃と追撃の連携を叩き込まれた。",
            effects: [
              { type: "role", role: "attacker" },
              { type: "exp", exp: { technique: 12 } },
            ],
          },
        ],
      },
      {
        id: "defender",
        label: "ディフェンダー",
        hint: "役割をディフェンダーに。精神経験点 +12",
        outcomes: [
          {
            weight: 1,
            text: "自陣ゲートを守り抜く粘りを学ぶ。",
            effects: [
              { type: "role", role: "defender" },
              { type: "exp", exp: { mental: 12 } },
            ],
          },
        ],
      },
      {
        id: "supporter",
        label: "サポーター",
        hint: "役割をサポーターに。戦術経験点 +12",
        outcomes: [
          {
            weight: 1,
            text: "パネル操作と援護の呼吸を磨く。",
            effects: [
              { type: "role", role: "supporter" },
              { type: "exp", exp: { tactics: 12 } },
            ],
          },
        ],
      },
      {
        id: "scout",
        label: "スカウト",
        hint: "役割をスカウトに。戦術経験点 +12",
        outcomes: [
          {
            weight: 1,
            text: "死角を探る索敵の訓練が始まった。",
            effects: [
              { type: "role", role: "scout" },
              { type: "exp", exp: { tactics: 12 } },
            ],
          },
        ],
      },
    ],
  },
  {
    id: "yearEnd1",
    title: "一年目の終わり",
    kind: "fixed",
    speaker: "mina",
    text: "あっという間の一年だったね。来年も一緒にがんばろう！",
    condition: { turns: [11] },
    weight: 0,
    maxOccurrences: 1,
    cooldownTurns: 0,
    choices: [
      {
        id: "thanks",
        label: "ありがとう、来年もよろしく",
        hint: "ミナとの友情 +8、調子が上がる",
        outcomes: [
          {
            weight: 1,
            text: "春休みは二人で自主練の計画を立てた。",
            effects: [
              { type: "friendship", npcId: "mina", value: 8 },
              { type: "condition", value: 1 },
            ],
          },
        ],
      },
      {
        id: "reflect",
        label: "一人で一年を振り返る",
        hint: "精神経験点 +12",
        outcomes: [{ weight: 1, text: "ノートに課題を書き出した。", effects: [{ type: "exp", exp: { mental: 12 } }] }],
      },
    ],
  },
  {
    id: "promotionReview",
    title: "進級審査",
    kind: "fixed",
    speaker: "kirishima",
    text: "二年間の評価を伝える。三年目は結果がすべてだ。",
    condition: { turns: [23] },
    weight: 0,
    maxOccurrences: 1,
    cooldownTurns: 0,
    choices: [
      {
        id: "accept",
        label: "評価を受け止める",
        hint: "評価が高いほど多くの経験点（不確実）",
        outcomes: [
          {
            weight: 1,
            text: "「よくやっている」と短く告げられた。",
            effects: [{ type: "exp", exp: { technique: 8, physical: 8, tactics: 8, mental: 8 } }],
          },
        ],
      },
      {
        id: "ask",
        label: "足りないものを質問する",
        hint: "教官の信頼 +6、戦術経験点 +10",
        outcomes: [
          {
            weight: 1,
            text: "具体的な課題を三つ挙げてくれた。",
            effects: [
              { type: "friendship", npcId: "kirishima", value: 6 },
              { type: "exp", exp: { tactics: 10 } },
            ],
          },
        ],
      },
    ],
  },
  {
    id: "finalEve",
    title: "最終大会 前夜",
    kind: "fixed",
    text: "明日は最終大会。寮の窓から地球が見える。",
    condition: { turns: [32] },
    weight: 0,
    maxOccurrences: 1,
    cooldownTurns: 0,
    choices: [
      {
        id: "sleep",
        label: "早めに眠る",
        hint: "体力 +20、調子が上がる",
        outcomes: [
          {
            weight: 1,
            text: "ぐっすり眠れた。",
            effects: [
              { type: "energy", value: 20 },
              { type: "condition", value: 1 },
            ],
          },
        ],
      },
      {
        id: "practice",
        label: "最後の確認練習",
        hint: "技術経験点 +18、体力 -10",
        outcomes: [
          {
            weight: 1,
            text: "照準の癖をもう一度確認した。",
            effects: [
              { type: "exp", exp: { technique: 18 } },
              { type: "energy", value: -10 },
            ],
          },
        ],
      },
    ],
  },
  {
    id: "graduationCeremony",
    title: "卒業式",
    kind: "fixed",
    speaker: "kirishima",
    text: "三年間ご苦労だった。君の記録はアカデミーの選手名簿に残る。",
    condition: { turns: [35] },
    weight: 0,
    maxOccurrences: 1,
    cooldownTurns: 0,
    choices: [
      {
        id: "bow",
        label: "深く礼をする",
        hint: "評価 +5",
        outcomes: [{ weight: 1, text: "教官が小さく頷いた。", effects: [{ type: "evaluation", value: 5 }] }],
      },
    ],
  },

  // ---- ランダムイベント ----
  {
    id: "kirishimaSpecial",
    title: "教官の特訓",
    kind: "random",
    speaker: "kirishima",
    text: "「放課後、無重力ホールに来い。特別メニューだ」",
    condition: { afterActions: ["zeroG", "jointDrill"], friendship: { npcId: "kirishima", min: 35 } },
    weight: 6,
    maxOccurrences: 3,
    cooldownTurns: 4,
    choices: [
      {
        id: "accept",
        label: "特訓を受ける",
        hint: "身体経験点 +25・信頼 +5／体力 -15、低確率で負傷",
        outcomes: [
          {
            weight: 4,
            text: "限界まで壁を蹴り続けた。",
            effects: [
              { type: "exp", exp: { physical: 25 } },
              { type: "energy", value: -15 },
              { type: "friendship", npcId: "kirishima", value: 5 },
            ],
          },
          {
            weight: 1,
            text: "着地に失敗して足首を痛めた。",
            effects: [
              { type: "exp", exp: { physical: 12 } },
              { type: "energy", value: -15 },
              { type: "injury", turns: 1 },
            ],
          },
        ],
      },
      {
        id: "decline",
        label: "今日は休ませてほしい",
        hint: "体力 +5・信頼 -3",
        outcomes: [
          {
            weight: 1,
            text: "教官は何も言わずに去った。",
            effects: [
              { type: "energy", value: 5 },
              { type: "friendship", npcId: "kirishima", value: -3 },
            ],
          },
        ],
      },
    ],
  },
  {
    id: "leonDuel",
    title: "ライバルの挑戦状",
    kind: "random",
    speaker: "leon",
    text: "「射撃場で勝負しろ。負けた方が昼飯をおごる」",
    condition: { afterActions: ["shooting"], minTurn: 2 },
    weight: 6,
    maxOccurrences: 3,
    cooldownTurns: 5,
    choices: [
      {
        id: "accept",
        label: "受けて立つ",
        hint: "勝てば技術経験点・評価、負ければ調子が下がる（射撃精度が高いほど有利だが不確実）",
        outcomes: [
          {
            weight: 5,
            text: "最後の一射で競り勝った！",
            effects: [
              { type: "exp", exp: { technique: 18 } },
              { type: "evaluation", value: 3 },
              { type: "friendship", npcId: "leon", value: 8 },
            ],
          },
          {
            weight: 4,
            text: "わずかに及ばなかった。",
            effects: [
              { type: "exp", exp: { mental: 10 } },
              { type: "condition", value: -1 },
              { type: "friendship", npcId: "leon", value: 5 },
            ],
          },
        ],
      },
      {
        id: "decline",
        label: "相手にしない",
        hint: "変化なし",
        outcomes: [{ weight: 1, text: "「逃げるのか」という声を背に射撃場を出た。", effects: [] }],
      },
    ],
  },
  {
    id: "minaLunch",
    title: "ミナと昼食",
    kind: "random",
    speaker: "mina",
    text: "「今日の訓練、すごかったね！ お昼一緒にどう？」",
    condition: { minTurn: 1 },
    weight: 5,
    maxOccurrences: 4,
    cooldownTurns: 4,
    choices: [
      {
        id: "yes",
        label: "一緒に食べる",
        hint: "ミナとの友情 +8、体力 +5",
        outcomes: [
          {
            weight: 1,
            text: "連携のコツについて盛り上がった。",
            effects: [
              { type: "friendship", npcId: "mina", value: 8 },
              { type: "energy", value: 5 },
            ],
          },
        ],
      },
      {
        id: "study",
        label: "資料を読みながら食べる",
        hint: "戦術経験点 +8",
        outcomes: [
          {
            weight: 1,
            text: "ミナは少し残念そうだった。",
            effects: [
              { type: "exp", exp: { tactics: 8 } },
              { type: "friendship", npcId: "mina", value: -2 },
            ],
          },
        ],
      },
    ],
  },
  {
    id: "souClub",
    title: "戦術研究会の誘い",
    kind: "random",
    speaker: "sou",
    text: "「研究会で過去の試合を分析している。……来るか？」",
    condition: { friendship: { npcId: "sou", min: 30 }, notFlags: ["tacticsClub"] },
    weight: 5,
    maxOccurrences: 1,
    cooldownTurns: 0,
    choices: [
      {
        id: "join",
        label: "入会する",
        hint: "戦術経験点 +15、以後ソウ関連イベントが増える",
        outcomes: [
          {
            weight: 1,
            text: "ホワイトボードには三次元の経路図がびっしりと書かれていた。",
            effects: [
              { type: "exp", exp: { tactics: 15 } },
              { type: "flag", flag: "tacticsClub" },
              { type: "friendship", npcId: "sou", value: 6 },
            ],
          },
        ],
      },
      {
        id: "later",
        label: "また今度",
        hint: "変化なし",
        outcomes: [{ weight: 1, text: "「そうか」とだけ言われた。", effects: [] }],
      },
    ],
  },
  {
    id: "trainingInjury",
    title: "訓練中の違和感",
    kind: "random",
    text: "肩に鈍い痛みが走った。疲労がたまっているようだ。",
    condition: { afterActions: ["shooting", "zeroG", "jointDrill"], maxEnergy: 35 },
    weight: 10,
    maxOccurrences: 4,
    cooldownTurns: 3,
    choices: [
      {
        id: "rest",
        label: "医務室で休む",
        hint: "体力 +12、1ターン練習効率低下",
        outcomes: [
          {
            weight: 1,
            text: "軽い炎症だった。大事を取る。",
            effects: [
              { type: "energy", value: 12 },
              { type: "injury", turns: 1 },
            ],
          },
        ],
      },
      {
        id: "push",
        label: "我慢して続ける",
        hint: "精神経験点 +10／半々の確率で2ターンの負傷",
        outcomes: [
          { weight: 1, text: "痛みは引いた。", effects: [{ type: "exp", exp: { mental: 10 } }] },
          {
            weight: 1,
            text: "悪化してしまった……。",
            effects: [
              { type: "injury", turns: 2 },
              { type: "condition", value: -1 },
            ],
          },
        ],
      },
    ],
  },
  {
    id: "roleDiscovery",
    title: "役割の発見",
    kind: "random",
    speaker: "sou",
    text: "「お前の動き、データで見るとこっちの役割の方が向いている気がする」",
    condition: { minTurn: 5, maxTurn: 30, notFlags: ["roleFound"] },
    weight: 3,
    maxOccurrences: 1,
    cooldownTurns: 0,
    choices: [
      {
        id: "attacker",
        label: "アタッカーを試す",
        hint: "役割をアタッカーに、技術経験点 +10",
        outcomes: [
          {
            weight: 1,
            text: "攻撃的な配置がしっくりきた。",
            effects: [
              { type: "role", role: "attacker" },
              { type: "flag", flag: "roleFound" },
              { type: "exp", exp: { technique: 10 } },
            ],
          },
        ],
      },
      {
        id: "supporter",
        label: "サポーターを試す",
        hint: "役割をサポーターに、戦術経験点 +10",
        outcomes: [
          {
            weight: 1,
            text: "仲間を活かす楽しさに気づいた。",
            effects: [
              { type: "role", role: "supporter" },
              { type: "flag", flag: "roleFound" },
              { type: "exp", exp: { tactics: 10 } },
            ],
          },
        ],
      },
      {
        id: "keep",
        label: "今の役割を貫く",
        hint: "精神経験点 +10",
        outcomes: [
          {
            weight: 1,
            text: "自分の道を信じることにした。",
            effects: [
              { type: "flag", flag: "roleFound" },
              { type: "exp", exp: { mental: 10 } },
            ],
          },
        ],
      },
    ],
  },
  {
    id: "synergyMoment",
    title: "阿吽の呼吸",
    kind: "random",
    speaker: "mina",
    text: "合同演習で、声を掛け合わなくてもミナと同じパネルを選んでいた。",
    condition: {
      friendship: { npcId: "mina", min: 60 },
      notFlags: ["synergyHint"],
      afterActions: ["jointDrill", "socialize"],
    },
    weight: 8,
    maxOccurrences: 1,
    cooldownTurns: 0,
    choices: [
      {
        id: "talk",
        label: "この感覚を言葉にしてみる",
        hint: "特殊能力「阿吽の呼吸」が取得可能になる",
        outcomes: [
          {
            weight: 1,
            text: "二人だけのサインが生まれた。",
            effects: [
              { type: "flag", flag: "synergyHint" },
              { type: "friendship", npcId: "mina", value: 5 },
            ],
          },
        ],
      },
    ],
  },
  {
    id: "commanderCall",
    title: "指揮官の素質",
    kind: "random",
    speaker: "kirishima",
    text: "「演習で味方に指示を出していたな。指揮を学ぶ気はあるか」",
    condition: {
      friendship: { npcId: "kirishima", min: 45 },
      minStats: { leadership: 50 },
      notFlags: ["commanderHint"],
    },
    weight: 7,
    maxOccurrences: 1,
    cooldownTurns: 0,
    choices: [
      {
        id: "yes",
        label: "学びたいです",
        hint: "特殊能力「天才指揮官」が取得可能になる（統率力60が必要）",
        outcomes: [
          {
            weight: 1,
            text: "教官の指揮ノートを託された。",
            effects: [
              { type: "flag", flag: "commanderHint" },
              { type: "exp", exp: { tactics: 10 } },
            ],
          },
        ],
      },
      {
        id: "no",
        label: "今は自分の技術を磨きたい",
        hint: "技術経験点 +12",
        outcomes: [
          { weight: 1, text: "「それもいい」と教官は笑った。", effects: [{ type: "exp", exp: { technique: 12 } }] },
        ],
      },
    ],
  },
  {
    id: "slump",
    title: "スランプ",
    kind: "random",
    text: "何をやっても噛み合わない。焦りばかりが募る。",
    condition: { maxCondition: 1, minTurn: 1 },
    weight: 8,
    maxOccurrences: 3,
    cooldownTurns: 4,
    choices: [
      {
        id: "break",
        label: "思い切って気分転換",
        hint: "体力 +10、調子が上がる",
        outcomes: [
          {
            weight: 1,
            text: "展望デッキで星を眺めた。",
            effects: [
              { type: "energy", value: 10 },
              { type: "condition", value: 1 },
            ],
          },
        ],
      },
      {
        id: "grind",
        label: "練習で取り戻す",
        hint: "精神経験点 +12／調子が戻るかは不確実",
        outcomes: [
          {
            weight: 1,
            text: "感覚が戻ってきた！",
            effects: [
              { type: "exp", exp: { mental: 12 } },
              { type: "condition", value: 1 },
            ],
          },
          {
            weight: 1,
            text: "まだ本調子ではない。",
            effects: [
              { type: "exp", exp: { mental: 12 } },
              { type: "energy", value: -8 },
            ],
          },
        ],
      },
    ],
  },
  {
    id: "hotStreak",
    title: "絶好調の予感",
    kind: "random",
    text: "体が軽い。今なら何でもできそうだ。",
    condition: { minCondition: 3 },
    weight: 4,
    maxOccurrences: 3,
    cooldownTurns: 5,
    choices: [
      {
        id: "ride",
        label: "勢いに乗って追加練習",
        hint: "技術・身体経験点 +10、体力 -8",
        outcomes: [
          {
            weight: 1,
            text: "いつもより一段深く集中できた。",
            effects: [
              { type: "exp", exp: { technique: 10, physical: 10 } },
              { type: "energy", value: -8 },
            ],
          },
        ],
      },
      {
        id: "keep",
        label: "調子を維持することに努める",
        hint: "体力 +6",
        outcomes: [{ weight: 1, text: "無理せず整えた。", effects: [{ type: "energy", value: 6 }] }],
      },
    ],
  },
  {
    id: "nightPractice",
    title: "自主練の誘惑",
    kind: "random",
    text: "消灯時間まであと一時間。射撃場はまだ開いている。",
    condition: { minEnergy: 50 },
    weight: 4,
    maxOccurrences: 4,
    cooldownTurns: 3,
    choices: [
      {
        id: "go",
        label: "自主練する",
        hint: "技術経験点 +10、体力 -12",
        outcomes: [
          {
            weight: 1,
            text: "誰もいない射撃場で黙々と撃った。",
            effects: [
              { type: "exp", exp: { technique: 10 } },
              { type: "energy", value: -12 },
            ],
          },
        ],
      },
      {
        id: "sleep",
        label: "しっかり寝る",
        hint: "体力 +8",
        outcomes: [{ weight: 1, text: "休むのも練習のうち。", effects: [{ type: "energy", value: 8 }] }],
      },
    ],
  },
  {
    id: "proMatch",
    title: "プロリーグ観戦",
    kind: "random",
    text: "学園の大型スクリーンでプロリーグの中継が始まった。",
    condition: { minTurn: 2 },
    weight: 3,
    maxOccurrences: 3,
    cooldownTurns: 6,
    choices: [
      {
        id: "analyze",
        label: "メモを取りながら観る",
        hint: "戦術経験点 +12",
        outcomes: [
          {
            weight: 1,
            text: "トップ選手のアンカー選びには理由があった。",
            effects: [{ type: "exp", exp: { tactics: 12 } }],
          },
        ],
      },
      {
        id: "enjoy",
        label: "純粋に楽しむ",
        hint: "調子が上がる",
        outcomes: [
          {
            weight: 1,
            text: "いつかあの舞台に立ちたい。",
            effects: [
              { type: "condition", value: 1 },
              { type: "exp", exp: { mental: 5 } },
            ],
          },
        ],
      },
    ],
  },
  {
    id: "festival",
    title: "学園祭",
    kind: "random",
    text: "今年も学園祭の季節。クラスの出し物を決める会議が開かれた。",
    condition: { months: [10, 11] },
    weight: 9,
    maxOccurrences: 3,
    cooldownTurns: 6,
    choices: [
      {
        id: "lead",
        label: "実行委員に立候補",
        hint: "統率力 +2、体力 -10",
        outcomes: [
          {
            weight: 1,
            text: "クラスをまとめ上げた。",
            effects: [
              { type: "stat", stat: "leadership", value: 2 },
              { type: "energy", value: -10 },
              { type: "evaluation", value: 2 },
            ],
          },
        ],
      },
      {
        id: "enjoy",
        label: "当日を楽しむ",
        hint: "体力 +10、調子が上がる",
        outcomes: [
          {
            weight: 1,
            text: "無重力綿あめは意外とおいしかった。",
            effects: [
              { type: "energy", value: 10 },
              { type: "condition", value: 1 },
            ],
          },
        ],
      },
    ],
  },
  {
    id: "prototypeSuit",
    title: "新型スーツの試験",
    kind: "random",
    text: "工学科が新型の機動スーツの試験者を探している。",
    condition: { afterActions: ["zeroG"], minTurn: 3 },
    weight: 4,
    maxOccurrences: 1,
    cooldownTurns: 0,
    choices: [
      {
        id: "try",
        label: "試験に参加する",
        hint: "成功すれば運動制御 +3／失敗すると体力 -12（不確実）",
        outcomes: [
          { weight: 3, text: "新しい蹴り方のコツを掴んだ！", effects: [{ type: "stat", stat: "movement", value: 3 }] },
          {
            weight: 2,
            text: "スーツが誤作動して壁に激突した。",
            effects: [
              { type: "energy", value: -12 },
              { type: "exp", exp: { physical: 6 } },
            ],
          },
        ],
      },
      {
        id: "pass",
        label: "遠慮する",
        hint: "変化なし",
        outcomes: [{ weight: 1, text: "別の生徒が参加したようだ。", effects: [] }],
      },
    ],
  },
  {
    id: "exam",
    title: "定期試験",
    kind: "random",
    text: "明日は座学の定期試験。範囲は軌道力学と戦術論だ。",
    condition: { months: [7, 2] },
    weight: 9,
    maxOccurrences: 3,
    cooldownTurns: 5,
    choices: [
      {
        id: "study",
        label: "計画的に勉強する",
        hint: "戦術経験点 +10、体力 -8",
        outcomes: [
          {
            weight: 1,
            text: "手応えのある答案が書けた。",
            effects: [
              { type: "exp", exp: { tactics: 10 } },
              { type: "energy", value: -8 },
              { type: "evaluation", value: 2 },
            ],
          },
        ],
      },
      {
        id: "cram",
        label: "一夜漬けに賭ける",
        hint: "評価が上下する（不確実）",
        outcomes: [
          { weight: 1, text: "ヤマが当たった！", effects: [{ type: "evaluation", value: 5 }] },
          {
            weight: 1,
            text: "ほとんど覚えていなかった。",
            effects: [
              { type: "evaluation", value: -3 },
              { type: "condition", value: -1 },
            ],
          },
        ],
      },
    ],
  },
  {
    id: "leonAdvice",
    title: "ライバルの忠告",
    kind: "random",
    speaker: "leon",
    text: "「お前、撃つ前に一瞬止まる癖がある。相手に読まれるぞ」",
    condition: { friendship: { npcId: "leon", min: 30 } },
    weight: 5,
    maxOccurrences: 2,
    cooldownTurns: 6,
    choices: [
      {
        id: "thank",
        label: "素直に礼を言う",
        hint: "技術経験点 +14、レオンとの友情 +6",
        outcomes: [
          {
            weight: 1,
            text: "「勘違いするな、張り合いがないだけだ」",
            effects: [
              { type: "exp", exp: { technique: 14 } },
              { type: "friendship", npcId: "leon", value: 6 },
            ],
          },
        ],
      },
      {
        id: "ignore",
        label: "余計なお世話だ",
        hint: "精神経験点 +8",
        outcomes: [{ weight: 1, text: "意地でも直してやると誓った。", effects: [{ type: "exp", exp: { mental: 8 } }] }],
      },
    ],
  },
  {
    id: "letterHome",
    title: "故郷からの便り",
    kind: "random",
    text: "地上の家族から手紙が届いた。",
    condition: { minTurn: 3 },
    weight: 2,
    maxOccurrences: 2,
    cooldownTurns: 10,
    choices: [
      {
        id: "read",
        label: "ゆっくり読む",
        hint: "調子が上がる、精神経験点 +6",
        outcomes: [
          {
            weight: 1,
            text: "「無理はしないで」の一文に励まされた。",
            effects: [
              { type: "condition", value: 1 },
              { type: "exp", exp: { mental: 6 } },
            ],
          },
        ],
      },
    ],
  },
  {
    id: "meditation",
    title: "静寂の時間",
    kind: "random",
    text: "精神訓練の最後、完全な静寂の中で呼吸だけに集中できた。",
    condition: { afterActions: ["mental"], minStats: { mental: 45 } },
    weight: 6,
    maxOccurrences: 2,
    cooldownTurns: 5,
    choices: [
      {
        id: "deeper",
        label: "さらに深く集中する",
        hint: "精神力 +2",
        outcomes: [
          { weight: 1, text: "心拍が驚くほど落ち着いた。", effects: [{ type: "stat", stat: "mental", value: 2 }] },
        ],
      },
      {
        id: "share",
        label: "この方法をミナに教える",
        hint: "ミナとの友情 +8、精神経験点 +6",
        outcomes: [
          {
            weight: 1,
            text: "二人で静寂を分け合った。",
            effects: [
              { type: "friendship", npcId: "mina", value: 8 },
              { type: "exp", exp: { mental: 6 } },
            ],
          },
        ],
      },
    ],
  },
  {
    id: "souNotes",
    title: "ソウの分析ノート",
    kind: "random",
    speaker: "sou",
    text: "「これ、お前の試合を分析したノートだ。読んでおけ」",
    condition: { friendship: { npcId: "sou", min: 55 } },
    weight: 6,
    maxOccurrences: 2,
    cooldownTurns: 8,
    choices: [
      {
        id: "read",
        label: "徹夜で読み込む",
        hint: "戦術判断 +2、体力 -8",
        outcomes: [
          {
            weight: 1,
            text: "自分の癖が手に取るように分かった。",
            effects: [
              { type: "stat", stat: "tactics", value: 2 },
              { type: "energy", value: -8 },
            ],
          },
        ],
      },
      {
        id: "discuss",
        label: "一緒に議論する",
        hint: "戦術経験点 +12、ソウとの友情 +5",
        outcomes: [
          {
            weight: 1,
            text: "議論は夜更けまで続いた。",
            effects: [
              { type: "exp", exp: { tactics: 12 } },
              { type: "friendship", npcId: "sou", value: 5 },
            ],
          },
        ],
      },
    ],
  },
  {
    id: "driftAccident",
    title: "漂流事故",
    kind: "random",
    text: "演習中に下級生が壁を掴み損ね、コート中央で漂流している。",
    condition: { afterActions: ["zeroG", "jointDrill"], minTurn: 12 },
    weight: 4,
    maxOccurrences: 1,
    cooldownTurns: 0,
    choices: [
      {
        id: "rescue",
        label: "自分で救助に飛ぶ",
        hint: "成功すれば評価・身体経験点／失敗すると体力 -10（運動制御が高いほど安全）",
        outcomes: [
          {
            weight: 3,
            text: "見事に受け止めて壁まで運んだ。",
            effects: [
              { type: "evaluation", value: 4 },
              { type: "exp", exp: { physical: 12 } },
            ],
          },
          {
            weight: 1,
            text: "勢い余って二人で壁に激突した。",
            effects: [
              { type: "energy", value: -10 },
              { type: "exp", exp: { physical: 6 } },
            ],
          },
        ],
      },
      {
        id: "call",
        label: "落ち着いて教官を呼ぶ",
        hint: "教官の信頼 +5、精神経験点 +8",
        outcomes: [
          {
            weight: 1,
            text: "「正しい判断だ」と教官は言った。",
            effects: [
              { type: "friendship", npcId: "kirishima", value: 5 },
              { type: "exp", exp: { mental: 8 } },
            ],
          },
        ],
      },
    ],
  },
  {
    id: "kirishimaTrust",
    title: "教官の信頼",
    kind: "random",
    speaker: "kirishima",
    text: "「お前になら教えてもいいだろう。私が現役時代に使っていた姿勢制御だ」",
    condition: { friendship: { npcId: "kirishima", min: 70 }, notSkills: ["acrobatics"] },
    weight: 10,
    maxOccurrences: 1,
    cooldownTurns: 0,
    choices: [
      {
        id: "learn",
        label: "教えを受ける",
        hint: "特殊能力「曲芸飛行」を習得",
        outcomes: [
          {
            weight: 1,
            text: "体のひねり方ひとつで世界が変わった。",
            effects: [{ type: "skill", skillId: "acrobatics" }],
          },
        ],
      },
    ],
  },
  {
    id: "leonPromise",
    title: "ライバルとの約束",
    kind: "random",
    speaker: "leon",
    text: "「最終大会、俺は別のチームで出る。……決勝で会おう」",
    condition: { years: [3], friendship: { npcId: "leon", min: 35 }, notFlags: ["leonPromise"] },
    weight: 8,
    maxOccurrences: 1,
    cooldownTurns: 0,
    choices: [
      {
        id: "promise",
        label: "拳を合わせる",
        hint: "調子が上がる、精神経験点 +12",
        outcomes: [
          {
            weight: 1,
            text: "絶対に負けられない理由ができた。",
            effects: [
              { type: "flag", flag: "leonPromise" },
              { type: "condition", value: 1 },
              { type: "exp", exp: { mental: 12 } },
            ],
          },
        ],
      },
    ],
  },
  {
    id: "selfishPlay",
    title: "独断のプレー",
    kind: "random",
    text: "演習で指示を無視して単独突撃し、ゲートを開けてしまった。教官は複雑な顔をしている。",
    condition: { afterActions: ["jointDrill"], minTurn: 6, notSkills: ["maverick"] },
    weight: 2,
    maxOccurrences: 1,
    cooldownTurns: 0,
    choices: [
      {
        id: "proud",
        label: "結果がすべてだ",
        hint: "評価 +4・技術経験点 +10／負特性「独断専行」を得る",
        outcomes: [
          {
            weight: 1,
            text: "自分の判断を信じることにした。",
            effects: [
              { type: "evaluation", value: 4 },
              { type: "exp", exp: { technique: 10 } },
              { type: "skill", skillId: "maverick" },
            ],
          },
        ],
      },
      {
        id: "apologize",
        label: "チームに謝る",
        hint: "ミナ・ソウとの友情 +4",
        outcomes: [
          {
            weight: 1,
            text: "次は一緒に開けよう、とミナが言った。",
            effects: [
              { type: "friendship", npcId: "mina", value: 4 },
              { type: "friendship", npcId: "sou", value: 4 },
            ],
          },
        ],
      },
    ],
  },
];
