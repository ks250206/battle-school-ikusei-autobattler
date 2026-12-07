import type { CareerEventDef } from "../domain/career/events";

/**
 * 学園イベント（データ駆動・ADVマルチビート対応）。
 * 固定ストーリー・キャラ別長編アーク・試合結果連動・役割/性格専用・軌道学園生活の50件超を収録。
 */
export const CAREER_EVENTS: readonly CareerEventDef[] = [
  // =========================================================================
  // 固定ストーリーイベント
  // =========================================================================
  {
    id: "enrollment",
    title: "入学式 ― 軌道上の幕開け",
    kind: "fixed",
    category: "story",
    speaker: "kirishima",
    location: "auditorium",
    time: "morning",
    text: "ゼロG・アカデミーへようこそ。三年後、君はどんな選手になっている？ まずは最初の目標を決めよう。",
    beats: [
      {
        text: "静止軌道の人工重力講堂。巨大な窓の向こうに、青い地球の弧がゆっくりと輝いている。",
      },
      {
        speaker: "kirishima",
        expression: "serious",
        text: "「ゼロG・アカデミーへようこそ。ここに集まった君たちは、無重力競技の次世代を担う候補生だ」",
      },
      {
        speaker: "mina",
        expression: "smile",
        text: "「ねえねえ、すごい迫力だね！ あたし白瀬ミナ。今日から同じクラスだって、よろしくね！」",
      },
      {
        speaker: "kirishima",
        expression: "neutral",
        text: "「三年後の最終大会、君はコートの中央でどんな選手になっている？ まずは自分の核となる目標を胸に刻め」",
      },
    ],
    condition: { turns: [0] },
    weight: 0,
    maxOccurrences: 1,
    cooldownTurns: 0,
    choices: [
      {
        id: "aim",
        label: "誰よりも正確に撃つ",
        hint: "技術経験点 +15・積極性 +3",
        outcomes: [
          {
            weight: 1,
            text: "射撃場の場所を真っ先に確認した。",
            beats: [
              {
                speaker: "kirishima",
                expression: "smirk",
                text: "「一射で戦局を断つ狙撃手か。悪くない。射撃訓練場の予約は毎日埋まるぞ、覚悟しておけ」",
              },
              { text: "入学式の直後、さっそく射撃場へ向かい照準器の感触を確かめた。" },
            ],
            effects: [
              { type: "exp", exp: { technique: 15 } },
              { type: "personality", stat: "aggression", value: 3 },
            ],
          },
        ],
      },
      {
        id: "move",
        label: "誰よりも速く飛ぶ",
        hint: "身体経験点 +15・自律性 +3",
        outcomes: [
          {
            weight: 1,
            text: "無重力ホールの壁を蹴る感覚が忘れられない。",
            beats: [
              {
                speaker: "kirishima",
                expression: "smile",
                text: "「ほう、ランナー志望か。俺と同じだ。無重力では蹴り出しの0.1秒がすべてを決めるぞ」",
              },
              { text: "初めて無重力ホールに飛び込んだ瞬間、壁を蹴る衝撃に胸が高鳴った。" },
            ],
            effects: [
              { type: "exp", exp: { physical: 15 } },
              { type: "personality", stat: "autonomy", value: 3 },
            ],
          },
        ],
      },
      {
        id: "think",
        label: "誰よりも先を読む",
        hint: "戦術経験点 +15・協調性 +3",
        outcomes: [
          {
            weight: 1,
            text: "過去の名勝負の記録を借りてきた。",
            beats: [
              {
                speaker: "sou",
                expression: "neutral",
                text: "「……戦術志向か。俺は九条ソウ。三次元の経路解析に興味があるなら、そのうち話そう」",
              },
              { text: "図書端末から過去十年分のプロリーグ名勝負データをダウンロードした。" },
            ],
            effects: [
              { type: "exp", exp: { tactics: 15 } },
              { type: "personality", stat: "cooperation", value: 3 },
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
    category: "story",
    speaker: "mina",
    location: "observationDeck",
    time: "evening",
    text: "あっという間の一年だったね。来年も一緒にがんばろう！",
    beats: [
      { text: "一年目の全課程が終わり、展望デッキの窓が軌道上の夕焼けに染まっている。" },
      {
        speaker: "mina",
        expression: "smile",
        text: "「ふぅ……あっという間の一年だったね！ 最初は壁を掴むのも怖かったのに、今はだいぶ飛べるようになった気がする」",
      },
      {
        speaker: "sou",
        expression: "neutral",
        text: "「二年目からは役割別の専門訓練だ。お前たちの本当の実力が試されるのはこれからだよ」",
      },
      {
        speaker: "mina",
        expression: "smile",
        text: "「来年も一緒にがんばろうね！ 春休み、どう過ごす？」",
      },
    ],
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
            beats: [
              {
                speaker: "mina",
                expression: "smile",
                text: "「やった！ じゃあ春休みの合同メニュー、あたしが組んでおくね！」",
              },
              { text: "窓の外の地球を眺めながら、二年目の飛躍を誓い合った。" },
            ],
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
        hint: "精神経験点 +12・慎重性 +3",
        outcomes: [
          {
            weight: 1,
            text: "ノートに課題を書き出した。",
            beats: [
              {
                speaker: "sou",
                expression: "smirk",
                text: "「冷静だな。一年目の癖を言語化できる選手は、二年目で一気に伸びる」",
              },
              { text: "静かな自室で、試合のリプレイログを見返しながら課題を洗い出した。" },
            ],
            effects: [
              { type: "exp", exp: { mental: 12 } },
              { type: "personality", stat: "caution", value: 3 },
            ],
          },
        ],
      },
    ],
  },
  {
    id: "specialization",
    title: "役割専門化ガイダンス",
    kind: "fixed",
    category: "story",
    speaker: "kirishima",
    location: "tacticsRoom",
    time: "morning",
    text: "二年目からは役割ごとの専門訓練が始まる。自分の役割を選びなさい。",
    beats: [
      { text: "進級初日。戦術研究室の中央に、立体アリーナと5つの役割アイコンが投影されている。" },
      {
        speaker: "kirishima",
        expression: "serious",
        text: "「二年目からは役割ごとの専門訓練が始まる。8人の歯車の中で、お前はどの役割を担う？」",
      },
      {
        speaker: "haruka",
        expression: "neutral",
        text: "「役割は選手の誇りよ。自分の武器が一番活きる場所を見極めて」",
      },
    ],
    condition: { turns: [12] },
    weight: 0,
    maxOccurrences: 1,
    cooldownTurns: 0,
    choices: [
      {
        id: "runner",
        label: "ランナー（突破役）",
        hint: "役割をランナーに。身体経験点 +12",
        outcomes: [
          {
            weight: 1,
            text: "ゲートへ一直線に飛ぶ訓練が始まった。",
            beats: [
              {
                speaker: "kirishima",
                expression: "smirk",
                text: "「いい選択だ。開いたゲートを真っ先に貫く快感を叩き込んでやる」",
              },
            ],
            effects: [
              { type: "role", role: "runner" },
              { type: "exp", exp: { physical: 12 } },
            ],
          },
        ],
      },
      {
        id: "attacker",
        label: "アタッカー（遊撃・狙撃）",
        hint: "役割をアタッカーに。技術経験点 +12",
        outcomes: [
          {
            weight: 1,
            text: "射撃と追撃の連携を叩き込まれた。",
            beats: [
              {
                speaker: "leon",
                expression: "smirk",
                text: "「ほう、アタッカーか。同じ土俵に上がるなら容赦はしないぞ」",
              },
            ],
            effects: [
              { type: "role", role: "attacker" },
              { type: "exp", exp: { technique: 12 } },
            ],
          },
        ],
      },
      {
        id: "defender",
        label: "ディフェンダー（ゲート防衛）",
        hint: "役割をディフェンダーに。精神経験点 +12",
        outcomes: [
          {
            weight: 1,
            text: "自陣ゲートを守り抜く粘りを学ぶ。",
            beats: [
              {
                speaker: "haruka",
                expression: "smile",
                text: "「最後の砦を選ぶのね。私と同じ役割――いつでも相談して」",
              },
            ],
            effects: [
              { type: "role", role: "defender" },
              { type: "exp", exp: { mental: 12 } },
            ],
          },
        ],
      },
      {
        id: "supporter",
        label: "サポーター（パネル操作・援護）",
        hint: "役割をサポーターに。戦術経験点 +12",
        outcomes: [
          {
            weight: 1,
            text: "パネル操作と援護の呼吸を磨く。",
            beats: [
              {
                speaker: "mina",
                expression: "smile",
                text: "「わぁ、おそろいだね！ 二人でパネルを同時起動したら最強だよ！」",
              },
            ],
            effects: [
              { type: "role", role: "supporter" },
              { type: "exp", exp: { tactics: 12 } },
            ],
          },
        ],
      },
      {
        id: "scout",
        label: "スカウト（索敵・情報戦）",
        hint: "役割をスカウトに。戦術経験点 +12",
        outcomes: [
          {
            weight: 1,
            text: "死角を探る索敵の訓練が始まった。",
            beats: [
              {
                speaker: "sou",
                expression: "smile",
                text: "「戦場の目になるか。……悪くない。情報網を共有しよう」",
              },
            ],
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
    id: "promotionReview",
    title: "進級審査 ― 最終学年へ",
    kind: "fixed",
    category: "story",
    speaker: "kirishima",
    location: "corridor",
    time: "afternoon",
    text: "二年間の評価を伝える。三年目は結果がすべてだ。",
    beats: [
      { text: "二年目の終盤。教官室前の回廊で、霧島教官がタブレットの評価表を開いた。" },
      {
        speaker: "kirishima",
        expression: "serious",
        text: "「二年間の評価を伝える。いよいよ次は最終学年――プロスカウトも視察に来る。ここからは結果がすべてだ」",
      },
      {
        speaker: "kirishima",
        expression: "neutral",
        text: "「これまでの積み上げをどう受け止める？」",
      },
    ],
    condition: { turns: [23] },
    weight: 0,
    maxOccurrences: 1,
    cooldownTurns: 0,
    choices: [
      {
        id: "accept",
        label: "評価を受け止める",
        hint: "評価が高いほど多くの経験点（最大 各+20）",
        outcomes: [
          {
            weight: 1,
            text: "「よくやっている」と短く告げられた。",
            beats: [
              {
                speaker: "kirishima",
                expression: "smile",
                text: "「よくやっている。その数字は嘘をつかん。三年目、さらに上を目指せ」",
              },
            ],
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
            beats: [
              {
                speaker: "kirishima",
                expression: "smirk",
                text: "「満足しないか。……いい姿勢だ。お前の死角と、終盤の判断速度について三つ課題をくれてやろう」",
              },
            ],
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
    category: "story",
    location: "observationDeck",
    time: "night",
    text: "明日は最終大会。寮の窓から地球が見える。",
    beats: [
      { text: "最終大会の前夜。静まり返った展望デッキから、夜の地球の都市灯が星々のように瞬いて見える。" },
      {
        speaker: "mina",
        expression: "neutral",
        text: "「……やっぱりここにいた。明日のこと考えると、心臓がバクバクして眠れないよね」",
      },
      {
        speaker: "sou",
        expression: "serious",
        text: "「対戦相手は全校選抜連合。――レオン・ヴァイスも敵のエースとして出てくる。最高の舞台が整ったな」",
      },
      {
        speaker: "mina",
        expression: "smile",
        text: "「悔いのない試合にしようね。今夜はもう休む？ それとも最後にもうひと調整する？」",
      },
    ],
    condition: { turns: [32] },
    weight: 0,
    maxOccurrences: 1,
    cooldownTurns: 0,
    choices: [
      {
        id: "sleep",
        label: "早めに眠って万全を期す",
        hint: "体力 +20、調子が上がる",
        outcomes: [
          {
            weight: 1,
            text: "ぐっすり眠れた。最高のコンディションで決戦に臨める。",
            beats: [
              {
                speaker: "mina",
                expression: "smile",
                text: "「うん、それが一番！ 明日、ロッカーで待ってるね！」",
              },
              { text: "深い呼吸とともに目を閉じ、万全の状態で最終大会の朝を迎えた。" },
            ],
            effects: [
              { type: "energy", value: 20 },
              { type: "condition", value: 1 },
            ],
          },
        ],
      },
      {
        id: "practice",
        label: "最後の確認練習をする",
        hint: "技術経験点 +18、体力 -10",
        outcomes: [
          {
            weight: 1,
            text: "照準の癖をもう一度確認した。",
            beats: [
              {
                speaker: "sou",
                expression: "smirk",
                text: "「付き合ってやる。最後の30分、トリガーの癖だけ微調整しよう」",
              },
              { text: "静かな射撃場で放った最後の一射は、標的の完全な中心を撃ち抜いた。" },
            ],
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
    title: "卒業式 ― 新たな軌道へ",
    kind: "fixed",
    category: "story",
    speaker: "kirishima",
    location: "auditorium",
    time: "morning",
    text: "三年間ご苦労だった。君の記録はアカデミーの選手名簿に残る。",
    beats: [
      { text: "三年間の日々を過ごしたゼロG・アカデミーの講堂。卒業証書を手に、仲間たちと並ぶ。" },
      {
        speaker: "kirishima",
        expression: "smile",
        text: "「三年間、実によく戦い抜いた。君たちの軌跡はアカデミーの名簿に刻まれ、これからのリーグで語り継がれる」",
      },
      {
        speaker: "mina",
        expression: "smile",
        text: "「うう、泣かないって決めてたのに……！ 本当にありがとう！」",
      },
      {
        speaker: "sou",
        expression: "smile",
        text: "「またコートで会おう。――次は敵になるかもしれないがな」",
      },
    ],
    condition: { turns: [35] },
    weight: 0,
    maxOccurrences: 1,
    cooldownTurns: 0,
    choices: [
      {
        id: "bow",
        label: "深く礼をして、次の空へ踏み出す",
        hint: "評価 +5、すべての経験点 +5",
        outcomes: [
          {
            weight: 1,
            text: "教官が小さく頷き、講堂いっぱいに拍手が響いた。",
            beats: [
              {
                speaker: "kirishima",
                expression: "smile",
                text: "「行け。無重力の空は、お前たちのものだ」",
              },
            ],
            effects: [
              { type: "evaluation", value: 5 },
              { type: "exp", exp: { technique: 5, physical: 5, tactics: 5, mental: 5 } },
            ],
          },
        ],
      },
    ],
  },

  // =========================================================================
  // 霧島教官 アーク
  // =========================================================================
  {
    id: "kirishimaSpecial",
    title: "教官の特訓",
    kind: "random",
    category: "character",
    speaker: "kirishima",
    location: "zeroGHall",
    time: "evening",
    text: "「放課後、無重力ホールに来い。特別メニューだ」",
    beats: [
      { text: "夕暮れの無重力ホール。すでに他の生徒は引き揚げ、照明が落とされ始めていた。" },
      {
        speaker: "kirishima",
        expression: "serious",
        text: "「お前の蹴り出し、悪くない。……だがプロ基準ではまだ甘い。放課後、特別メニューに付き合う気はあるか？」",
      },
    ],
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
            beats: [
              {
                speaker: "kirishima",
                expression: "smirk",
                text: "「ほう、音を上げないな。その反発の感覚、身体に焼き付けておけ」",
              },
              { text: "息が上がるほど跳び続け、三次元の加速感覚が一段と研ぎ澄まされた！" },
            ],
            effects: [
              { type: "exp", exp: { physical: 25 } },
              { type: "energy", value: -15 },
              { type: "friendship", npcId: "kirishima", value: 5 },
            ],
          },
          {
            weight: 1,
            text: "着地に失敗して足首を痛めた。",
            beats: [
              {
                speaker: "kirishima",
                expression: "surprised",
                text: "「っ、角度が浅い！ ……ここまでだ。医務室へ行くぞ」",
              },
            ],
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
            beats: [
              {
                speaker: "kirishima",
                expression: "neutral",
                text: "「……自分の限界を知るのも大事だがな。しっかり休め」",
              },
            ],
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
    id: "kirishimaPast",
    title: "教官の現役記録",
    kind: "random",
    category: "character",
    speaker: "kirishima",
    location: "tacticsRoom",
    time: "night",
    text: "夜の戦術研究室で、霧島教官が古いプロリーグの試合映像を再生していた。",
    beats: [
      {
        text: "消灯前の戦術研究室。ホログラムに映し出された古い試合映像で、一人のランナーが神業のような反転を見せていた。",
      },
      {
        speaker: "kirishima",
        expression: "neutral",
        text: "「……見ていたか。十年前の俺だ。この試合、ゲートまであと1メートルで左脚を撃ち抜かれて負けた」",
      },
      {
        speaker: "kirishima",
        expression: "serious",
        text: "「速さだけでは勝てん。次の壁を蹴る前に、二手先の敵の射線を消しておく必要があるんだ」",
      },
    ],
    condition: { friendship: { npcId: "kirishima", min: 52 }, notFlags: ["kirishimaPast"] },
    weight: 7,
    maxOccurrences: 1,
    cooldownTurns: 0,
    choices: [
      {
        id: "study",
        label: "当時の判断を詳しく聞く",
        hint: "戦術・身体経験点 +14、教官の信頼 +8",
        outcomes: [
          {
            weight: 1,
            text: "教官が一度も語ったことのなかった敗戦の教訓を受け継いだ。",
            beats: [
              {
                speaker: "kirishima",
                expression: "smile",
                text: "「……お前に話しておいてよかった。俺が届かなかった1メートルを、お前が越えてみせろ」",
              },
            ],
            effects: [
              { type: "flag", flag: "kirishimaPast" },
              { type: "exp", exp: { tactics: 14, physical: 14 } },
              { type: "friendship", npcId: "kirishima", value: 8 },
            ],
          },
        ],
      },
    ],
  },
  {
    id: "kirishimaTrust",
    title: "教官の信頼 ― 秘伝の姿勢制御",
    kind: "random",
    category: "character",
    speaker: "kirishima",
    location: "zeroGHall",
    time: "evening",
    text: "「お前になら教えてもいいだろう。私が現役時代に使っていた姿勢制御だ」",
    beats: [
      { text: "放課後の無重力ホール。霧島教官が自ら機動スーツに身を包み、コート中央に浮かんだ。" },
      {
        speaker: "kirishima",
        expression: "smirk",
        text: "「お前になら教えてもいいだろう。私が現役時代、プロの最前線で使っていた無反動の姿勢制御だ」",
      },
      {
        speaker: "kirishima",
        expression: "serious",
        text: "「よく見てろ。肩と腰のねじれを逆位相に使うだけで、空中旋回の速度が別次元に変わる！」",
      },
    ],
    condition: { friendship: { npcId: "kirishima", min: 70 }, notSkills: ["acrobatics"] },
    weight: 10,
    maxOccurrences: 1,
    cooldownTurns: 0,
    choices: [
      {
        id: "learn",
        label: "教えを受け継ぐ",
        hint: "特殊能力「曲芸飛行」を習得、教官の信頼 +6",
        outcomes: [
          {
            weight: 1,
            text: "体のひねり方ひとつで世界が変わった。",
            beats: [
              {
                speaker: "kirishima",
                expression: "smile",
                text: "「見事だ。――これで俺が教えられる技術はすべて渡したぞ」",
              },
            ],
            effects: [
              { type: "skill", skillId: "acrobatics" },
              { type: "friendship", npcId: "kirishima", value: 6 },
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
    category: "character",
    speaker: "kirishima",
    location: "tacticsRoom",
    time: "afternoon",
    text: "「演習で味方に指示を出していたな。指揮を学ぶ気はあるか」",
    beats: [
      {
        speaker: "kirishima",
        expression: "neutral",
        text: "「さっきの演習、お前が声を掛けた瞬間に味方の配置が一気に噛み合ったな」",
      },
      {
        speaker: "kirishima",
        expression: "serious",
        text: "「無重力戦は情報の鮮度が命だ。本格的に指揮官のノウハウを学ぶ気はあるか？」",
      },
    ],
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
            beats: [
              {
                speaker: "kirishima",
                expression: "smile",
                text: "「受け取れ。チーム全員の視界を一つに束ねる――それがお前の新しい武器になる」",
              },
            ],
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
          {
            weight: 1,
            text: "「それもいい」と教官は笑った。",
            beats: [
              {
                speaker: "kirishima",
                expression: "smirk",
                text: "「己の腕で道を切り開くエースもまた必要だ。突き進め」",
              },
            ],
            effects: [{ type: "exp", exp: { technique: 12 } }],
          },
        ],
      },
    ],
  },

  // =========================================================================
  // 白瀬ミナ アーク
  // =========================================================================
  {
    id: "minaLunch",
    title: "ミナと昼食",
    kind: "random",
    category: "character",
    speaker: "mina",
    location: "cafeteria",
    time: "afternoon",
    text: "「今日の訓練、すごかったね！ お昼一緒にどう？」",
    beats: [
      { text: "天窓から光が差し込むアカデミー食堂。トレイを抱えたミナが手を振っている。" },
      {
        speaker: "mina",
        expression: "smile",
        text: "「今日の訓練、すっごくキレがあったね！ ねえねえ、食堂の限定メニューあるんだって。一緒に食べよ？」",
      },
    ],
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
            beats: [
              {
                speaker: "mina",
                expression: "smile",
                text: "「あはは、やっぱり同じこと考えてたんだ！ 次の演習、あたしが援護するから思い切り前に出てね！」",
              },
            ],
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
        hint: "戦術経験点 +8、ミナとの友情 -2",
        outcomes: [
          {
            weight: 1,
            text: "ミナは少し残念そうだった。",
            beats: [
              {
                speaker: "mina",
                expression: "surprised",
                text: "「あ、ごめん集中してた？ ……じゃあ邪魔しないでおくね。ほどほどに休んでよ？」",
              },
            ],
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
    id: "minaPanelDrill",
    title: "パネル操作の呼吸",
    kind: "random",
    category: "character",
    speaker: "mina",
    location: "zeroGHall",
    time: "afternoon",
    text: "「ねえ、ゲート前の同時パネル起動、コンマ数秒ずれるのを直したいんだ」",
    beats: [
      { text: "演習後の無重力ホール。ミナが模擬ゲートパネルの前でタイムログを見つめていた。" },
      {
        speaker: "mina",
        expression: "serious",
        text: "「3秒間の同時起動って、実戦だと永遠みたいに長いよね……。もう少しだけ息を合わせられたら、きっと勝てるのに」",
      },
      {
        speaker: "mina",
        expression: "smile",
        text: "「よかったら、あと10分だけ付き合ってくれない？」",
      },
    ],
    condition: {
      friendship: { npcId: "mina", min: 45 },
      afterActions: ["jointDrill", "socialize"],
      notFlags: ["minaPanelDone"],
    },
    weight: 7,
    maxOccurrences: 1,
    cooldownTurns: 0,
    choices: [
      {
        id: "sync",
        label: "無言のサインで合わせる練習をする",
        hint: "ミナとの友情 +10、戦術・精神経験点 +10、体力 -8",
        outcomes: [
          {
            weight: 1,
            text: "視線だけで同時起動できるリズムが掴めた。",
            beats: [
              {
                speaker: "mina",
                expression: "smile",
                text: "「今、ぴったり0.02秒差！ すごい、言葉がなくても通じる感じするよ！」",
              },
            ],
            effects: [
              { type: "flag", flag: "minaPanelDone" },
              { type: "friendship", npcId: "mina", value: 10 },
              { type: "exp", exp: { tactics: 10, mental: 10 } },
              { type: "energy", value: -8 },
              { type: "personality", stat: "cooperation", value: 4 },
            ],
          },
        ],
      },
      {
        id: "encourage",
        label: "今のミナでも十分頼りになると伝える",
        hint: "ミナとの友情 +6、調子が上がる",
        outcomes: [
          {
            weight: 1,
            text: "ミナは照れくさそうに笑った。",
            beats: [
              {
                speaker: "mina",
                expression: "surprised",
                text: "「えっ、そんな急に言われたら照れるよ……！ でもありがとう、もっと頑張るね！」",
              },
            ],
            effects: [
              { type: "flag", flag: "minaPanelDone" },
              { type: "friendship", npcId: "mina", value: 6 },
              { type: "condition", value: 1 },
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
    category: "character",
    speaker: "mina",
    location: "zeroGHall",
    time: "afternoon",
    text: "合同演習で、声を掛け合わなくてもミナと同じパネルを選んでいた。",
    beats: [
      { text: "白熱した合同演習の終盤。敵の砲火をかいくぐり、反射的に飛び込んだ先に――すでにミナがいた。" },
      {
        speaker: "mina",
        expression: "surprised",
        text: "「えっ……今、無線切ってあったよね！？ なんであたしがBパネルに入るって分かったの！？」",
      },
      {
        speaker: "sou",
        expression: "smirk",
        text: "「面白い。二人とも完全に同じタイミングで敵の死角を読んでいたな」",
      },
      {
        speaker: "mina",
        expression: "smile",
        text: "「今の感覚、忘れちゃう前に二人だけのサインにしようよ！」",
      },
    ],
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
        label: "この感覚を言葉にしてサインを作る",
        hint: "特殊能力「阿吽の呼吸」が取得可能になる、ミナとの友情 +6",
        outcomes: [
          {
            weight: 1,
            text: "二人だけのサインが生まれた。",
            beats: [
              {
                speaker: "mina",
                expression: "smile",
                text: "「決まり！ どんなピンチでも、この合図が出たら絶対背中を合わせるからね！」",
              },
            ],
            effects: [
              { type: "flag", flag: "synergyHint" },
              { type: "friendship", npcId: "mina", value: 6 },
            ],
          },
        ],
      },
    ],
  },
  {
    id: "minaTwilight",
    title: "地球を見下ろす誓い",
    kind: "random",
    category: "character",
    speaker: "mina",
    location: "observationDeck",
    time: "night",
    text: "展望デッキの窓辺で、ミナが静かに宇宙を見つめていた。",
    beats: [
      { text: "三年目の夜。青い地球の光が展望デッキの床に柔らかく落ちている。" },
      {
        speaker: "mina",
        expression: "neutral",
        text: "「ねえ……卒業したら、あたしたち別々のプロチームに行くかもしれないんだよね」",
      },
      {
        speaker: "mina",
        expression: "smile",
        text: "「でもね、ここで一緒に飛んだ三年間のことは、ずっとあたしの誇りだよ。――最後の大会、絶対に勝ちたいな」",
      },
    ],
    condition: { years: [3], friendship: { npcId: "mina", min: 75 }, notFlags: ["minaTwilight"] },
    weight: 9,
    maxOccurrences: 1,
    cooldownTurns: 0,
    choices: [
      {
        id: "vow",
        label: "最高の形で優勝しようと誓う",
        hint: "調子が上がる、精神・戦術経験点 +15、ミナとの友情 +10",
        outcomes: [
          {
            weight: 1,
            text: "揺るがない絆が、胸の奥に熱い火を灯した。",
            beats: [
              {
                speaker: "mina",
                expression: "smile",
                text: "「うんっ！ 約束だよ――絶対に、一番高い景色を見ようね！」",
              },
            ],
            effects: [
              { type: "flag", flag: "minaTwilight" },
              { type: "condition", value: 1 },
              { type: "exp", exp: { mental: 15, tactics: 15 } },
              { type: "friendship", npcId: "mina", value: 10 },
            ],
          },
        ],
      },
    ],
  },

  // =========================================================================
  // 九条ソウ アーク（tacticsClub 伏線完全回収）
  // =========================================================================
  {
    id: "souClub",
    title: "戦術研究会の誘い",
    kind: "random",
    category: "character",
    speaker: "sou",
    location: "tacticsRoom",
    time: "evening",
    text: "「研究会で過去の試合を分析している。……来るか？」",
    beats: [
      { text: "放課後の軌道回廊で、大量の解析ログを抱えたソウとすれ違った。" },
      {
        speaker: "sou",
        expression: "neutral",
        text: "「お前の試合データ、面白かったぞ。今、戦術研究会で三次元の空間占有率モデルを組んでいるんだが……」",
      },
      {
        speaker: "sou",
        expression: "smirk",
        text: "「実戦感覚のある奴の視点が欲しい。……研究会、来るか？」",
      },
    ],
    condition: { friendship: { npcId: "sou", min: 30 }, notFlags: ["tacticsClub"] },
    weight: 6,
    maxOccurrences: 1,
    cooldownTurns: 0,
    choices: [
      {
        id: "join",
        label: "入会する",
        hint: "戦術経験点 +15、以後ソウの研究会エピソードが解放される",
        outcomes: [
          {
            weight: 1,
            text: "ホワイトボードには三次元の経路図がびっしりと書かれていた。",
            beats: [
              {
                speaker: "sou",
                expression: "smile",
                text: "「歓迎する。――ここから先は、感性じゃなく理論でコートを支配する時間だ」",
              },
            ],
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
        outcomes: [
          {
            weight: 1,
            text: "「そうか」とだけ言われた。",
            beats: [{ speaker: "sou", expression: "neutral", text: "「そうか。気が向いたらいつでも来い」" }],
            effects: [],
          },
        ],
      },
    ],
  },
  {
    id: "souHoloSim",
    title: "戦術研究会 ― ホログラム模擬戦",
    kind: "random",
    category: "character",
    speaker: "sou",
    location: "tacticsRoom",
    time: "evening",
    text: "戦術研究会のホログラム卓上で、ソウと1対1の指揮模擬戦を行うことになった。",
    beats: [
      { text: "戦術研究室の中央卓に、青と橙の光のコマが立体的に浮かび上がる。" },
      {
        speaker: "sou",
        expression: "smirk",
        text: "「研究会の新企画だ。AIの移動ログを再現した立体盤面で、俺の布陣を崩してみろ」",
      },
      {
        speaker: "sou",
        expression: "serious",
        text: "「制限時間は3分。正面から行くか、Z軸の上層から揺さぶるか――さあ、初手は？」",
      },
    ],
    condition: { flags: ["tacticsClub"], minTurn: 6 },
    weight: 7,
    maxOccurrences: 2,
    cooldownTurns: 6,
    choices: [
      {
        id: "vertical",
        label: "天井経由の立体奇襲を仕掛ける",
        hint: "戦術経験点 +18、空間把握 +1、ソウとの友情 +7",
        outcomes: [
          {
            weight: 1,
            text: "ソウの意表を突き、盤上のゲートを鮮やかに開門させた！",
            beats: [
              {
                speaker: "sou",
                expression: "surprised",
                text: "「……っ、上層アンカーの死角を突いたか！ 面白い、その発想はモデルに組み込む価値がある」",
              },
            ],
            effects: [
              { type: "exp", exp: { tactics: 18 } },
              { type: "stat", stat: "spatial", value: 1 },
              { type: "friendship", npcId: "sou", value: 7 },
            ],
          },
        ],
      },
      {
        id: "counter",
        label: "あえて守りからカウンターを狙う",
        hint: "精神・戦術経験点 +10、慎重性 +3、ソウとの友情 +5",
        outcomes: [
          {
            weight: 1,
            text: "手堅い防衛ラインから相手のミスを誘った。",
            beats: [
              {
                speaker: "sou",
                expression: "smile",
                text: "「堅実だな。焦って飛び込んだランナーを確実に落とす――実戦で一番嫌なタイプだ」",
              },
            ],
            effects: [
              { type: "exp", exp: { tactics: 10, mental: 10 } },
              { type: "personality", stat: "caution", value: 3 },
              { type: "friendship", npcId: "sou", value: 5 },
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
    category: "character",
    speaker: "sou",
    location: "tacticsRoom",
    time: "night",
    text: "「これ、お前の試合を分析したノートだ。読んでおけ」",
    beats: [
      { text: "夜の戦術研究室。ソウが分厚い解析データを端末に転送してきた。" },
      {
        speaker: "sou",
        expression: "neutral",
        text: "「これ、お前のこれまでの動きをフレーム単位で分析したノートだ。蹴り出しのクセと、無意識に避けている高度帯をまとめた」",
      },
      {
        speaker: "sou",
        expression: "smile",
        text: "「……礼はいらん。お前が強くなれば、うちのチームの勝率が上がるだけだ」",
      },
    ],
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
            beats: [{ text: "朝日が差し込む頃には、コートの立体構造が頭の中で鮮明に描けるようになっていた。" }],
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
        hint: "戦術経験点 +14、ソウとの友情 +6",
        outcomes: [
          {
            weight: 1,
            text: "議論は夜更けまで続いた。",
            beats: [
              {
                speaker: "sou",
                expression: "smirk",
                text: "「なるほど、現場の体感はそう見えるのか……。この議論、想像以上に収穫が大きいな」",
              },
            ],
            effects: [
              { type: "exp", exp: { tactics: 14 } },
              { type: "friendship", npcId: "sou", value: 6 },
            ],
          },
        ],
      },
    ],
  },
  {
    id: "souBlueprint",
    title: "三次元戦術の設計図",
    kind: "random",
    category: "character",
    speaker: "sou",
    location: "tacticsRoom",
    time: "night",
    text: "戦術研究会の集大成として、ソウが「三次元思考」の極意を共有してくれた。",
    beats: [
      { text: "戦術研究室の全面モニターに、無数の青いベクトル線が星座のように輝いている。" },
      {
        speaker: "sou",
        expression: "serious",
        text: "「完成したぞ。障害物の裏・天井・床のすべてを等価な足場として扱う、新しい移動評価理論だ」",
      },
      {
        speaker: "sou",
        expression: "smile",
        text: "「机上の空論を本物にできるのは、お前しかいない。――こいつをコートで証明してくれ」",
      },
    ],
    condition: { flags: ["tacticsClub"], friendship: { npcId: "sou", min: 70 }, notFlags: ["souBlueprint"] },
    weight: 10,
    maxOccurrences: 1,
    cooldownTurns: 0,
    choices: [
      {
        id: "master",
        label: "理論を完全に叩き込む",
        hint: "特殊能力「三次元思考」を習得・戦術判断 +2・ソウとの友情 +8",
        outcomes: [
          {
            weight: 1,
            text: "上下左右の概念が消え、空間そのものが味方になった！",
            beats: [
              {
                speaker: "sou",
                expression: "smirk",
                text: "「……完璧だ。これでどの強豪校も、俺たちの軌道は読めない」",
              },
            ],
            effects: [
              { type: "flag", flag: "souBlueprint" },
              { type: "skill", skillId: "think3d" },
              { type: "stat", stat: "tactics", value: 2 },
              { type: "friendship", npcId: "sou", value: 8 },
            ],
          },
        ],
      },
    ],
  },

  // =========================================================================
  // レオン・ヴァイス アーク（決勝対決へ繋がるライバル物語）
  // =========================================================================
  {
    id: "leonDuel",
    title: "ライバルの挑戦状",
    kind: "random",
    category: "character",
    speaker: "leon",
    location: "shootingRange",
    time: "afternoon",
    text: "「射撃場で勝負しろ。負けた方が昼飯をおごる」",
    beats: [
      { text: "射撃訓練場のレーンに足を踏み入れると、隣から鋭いレーザー音が連続して響いた。" },
      {
        speaker: "leon",
        expression: "smirk",
        text: "「おい、お前か。最近ちょっと目立っているらしいな。――射撃スコアで勝負しろ。負けた方が食堂で昼飯をおごる」",
      },
    ],
    condition: { afterActions: ["shooting"], minTurn: 2 },
    weight: 6,
    maxOccurrences: 3,
    cooldownTurns: 5,
    choices: [
      {
        id: "accept",
        label: "受けて立つ",
        hint: "勝てば技術経験点・評価、負ければ調子が下がる（射撃精度が高いほど有利）",
        outcomes: [
          {
            weight: 5,
            text: "最後の一射で競り勝った！",
            beats: [
              {
                speaker: "leon",
                expression: "surprised",
                text: "「なっ……コンマ1点差だと！？ ……チッ、約束は約束だ。今日は俺のおごりだ、次は倍にして返す！」",
              },
            ],
            effects: [
              { type: "exp", exp: { technique: 18 } },
              { type: "evaluation", value: 3 },
              { type: "friendship", npcId: "leon", value: 8 },
            ],
          },
          {
            weight: 4,
            text: "わずかに及ばなかった。",
            beats: [
              {
                speaker: "leon",
                expression: "smirk",
                text: "「フン、まだまだだな。――だが悪くない反応だったぞ。もっと腕を磨いてこい」",
              },
            ],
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
        outcomes: [
          {
            weight: 1,
            text: "「逃げるのか」という声を背に射撃場を出た。",
            beats: [
              { speaker: "leon", expression: "serious", text: "「逃げるのか？ まあいい、逃げ切れると思うなよ」" },
            ],
            effects: [],
          },
        ],
      },
    ],
  },
  {
    id: "leonAdvice",
    title: "ライバルの忠告",
    kind: "random",
    category: "character",
    speaker: "leon",
    location: "shootingRange",
    time: "evening",
    text: "「お前、撃つ前に一瞬止まる癖がある。相手に読まれるぞ」",
    beats: [
      { text: "夕方の射撃場。後片付けをしていると、後ろから腕を組んだレオンが声を掛けてきた。" },
      {
        speaker: "leon",
        expression: "serious",
        text: "「お前、トリガーを引く直前に肩が一瞬止まる癖がある。実戦で俺と当たったら、その0.2秒で利き腕をロックするぞ」",
      },
    ],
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
            beats: [
              {
                speaker: "leon",
                expression: "smirk",
                text: "「勘違いするなよ。弱い奴を倒しても張り合いがないだけだ。――ほら、あと十射だけ見届けてやる」",
              },
            ],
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
        outcomes: [
          {
            weight: 1,
            text: "意地でも直してやると誓った。",
            beats: [
              { speaker: "leon", expression: "smirk", text: "「へえ、威勢はいいな。次に見る時までに直しておけよ」" },
            ],
            effects: [{ type: "exp", exp: { mental: 8 } }],
          },
        ],
      },
    ],
  },
  {
    id: "leonJointCamp",
    title: "特進クラスとの合同紅白戦",
    kind: "random",
    category: "character",
    speaker: "leon",
    location: "zeroGHall",
    time: "afternoon",
    text: "強化合宿の紅白戦で、偶然レオンと同じチームに振り分けられた。",
    beats: [
      { text: "クラス対抗のシャッフル演習。電光掲示板に、レオンと同じ青チームでの出場が表示される。" },
      {
        speaker: "leon",
        expression: "surprised",
        text: "「チッ、よりによってお前とタッグか。――足を引っ張るなよ、俺の射線を塞ぐな」",
      },
      {
        speaker: "mina",
        expression: "smile",
        text: "「うわあ、すごい組み合わせ！ でも二人が本気で組んだら誰も止められないよ！」",
      },
    ],
    condition: { years: [2, 3], friendship: { npcId: "leon", min: 25 }, notFlags: ["leonCoop"] },
    weight: 6,
    maxOccurrences: 1,
    cooldownTurns: 0,
    choices: [
      {
        id: "combo",
        label: "レオンの射線を作る囮に回る",
        hint: "技術・戦術経験点 +14、レオンとの友情 +10",
        outcomes: [
          {
            weight: 1,
            text: "見事な十字砲火で相手チームを圧倒した！",
            beats: [
              {
                speaker: "leon",
                expression: "smile",
                text: "「……フッ、読まれていたか。お前、敵に回すより厄介な相棒だな。悪くなかったぞ」",
              },
            ],
            effects: [
              { type: "flag", flag: "leonCoop" },
              { type: "exp", exp: { technique: 14, tactics: 14 } },
              { type: "friendship", npcId: "leon", value: 10 },
            ],
          },
        ],
      },
      {
        id: "compete",
        label: "スコアでレオンを上回って見せる",
        hint: "射撃精度 +2、積極性 +4、レオンとの友情 +6",
        outcomes: [
          {
            weight: 1,
            text: "二人で敵を次々とロックする凄まじいスコア争いになった。",
            beats: [
              {
                speaker: "leon",
                expression: "smirk",
                text: "「ハッ、最高だ！ お前と競っていると視界が冴えわたる！」",
              },
            ],
            effects: [
              { type: "flag", flag: "leonCoop" },
              { type: "stat", stat: "aim", value: 2 },
              { type: "personality", stat: "aggression", value: 4 },
              { type: "friendship", npcId: "leon", value: 6 },
            ],
          },
        ],
      },
    ],
  },
  {
    id: "leonPromise",
    title: "ライバルとの約束",
    kind: "random",
    category: "character",
    speaker: "leon",
    location: "corridor",
    time: "evening",
    text: "「最終大会、俺は別のチームで出る。……決勝で会おう」",
    beats: [
      { text: "夕陽が差し込む軌道回廊。レオンが珍しく真剣な眼差しで立ち止まった。" },
      {
        speaker: "leon",
        expression: "serious",
        text: "「最終大会の登録が確定した。俺は各校の精鋭が集う選抜連合チームのエースとして出場する」",
      },
      {
        speaker: "leon",
        expression: "smirk",
        text: "「……つまり、お前と正面から潰し合えるってことだ。絶対に途中で負けるなよ。決勝のコートで待っている」",
      },
    ],
    condition: { years: [3], maxTurn: 31, friendship: { npcId: "leon", min: 35 }, notFlags: ["leonPromise"] },
    weight: 10,
    maxOccurrences: 1,
    cooldownTurns: 0,
    choices: [
      {
        id: "promise",
        label: "拳を合わせる",
        hint: "調子が上がる、精神経験点 +15、最終大会のレオン戦が熱くなる",
        outcomes: [
          {
            weight: 1,
            text: "絶対に負けられない理由ができた。",
            beats: [
              {
                speaker: "leon",
                expression: "smile",
                text: "「……いい目だ。その拳の重み、決勝で確かめさせてもらうぞ」",
              },
            ],
            effects: [
              { type: "flag", flag: "leonPromise" },
              { type: "condition", value: 1 },
              { type: "exp", exp: { mental: 15 } },
              { type: "friendship", npcId: "leon", value: 8 },
            ],
          },
        ],
      },
    ],
  },

  // =========================================================================
  // 神崎レン アーク（新NPC・工学科スーツ技師）
  // =========================================================================
  {
    id: "renMeet",
    title: "工学科の異端技師",
    kind: "random",
    category: "character",
    speaker: "ren",
    location: "workshop",
    time: "afternoon",
    text: "スーツ整備場から火花と笑い声が飛び出してきた。",
    beats: [
      { text: "訓練後にスーツを返却しようとすると、奥のワークショップから工具を抱えた生徒が飛び出してきた。" },
      {
        speaker: "ren",
        expression: "smile",
        text: "「おっ、いいタイミングで来たな！ オレは工学科の神崎レン！ あんたの機動スーツ、左ブーツのグリップが少し甘くなってない？」",
      },
      {
        speaker: "ren",
        expression: "smirk",
        text: "「データ見せてくれよ、タダで微調整してやるぜ！」",
      },
    ],
    condition: { minTurn: 2, notFlags: ["renMet"] },
    weight: 6,
    maxOccurrences: 1,
    cooldownTurns: 0,
    choices: [
      {
        id: "adjust",
        label: "調整をお願いする",
        hint: "身体・技術経験点 +10、レンとの友情 +10",
        outcomes: [
          {
            weight: 1,
            text: "驚くほどスーツが身体に馴染むようになった！",
            beats: [
              {
                speaker: "ren",
                expression: "smile",
                text: "「ほらな！ ギアは選手の第二の皮膚だぜ。またいつでも遊びに来いよ！」",
              },
            ],
            effects: [
              { type: "flag", flag: "renMet" },
              { type: "exp", exp: { physical: 10, technique: 10 } },
              { type: "friendship", npcId: "ren", value: 10 },
            ],
          },
        ],
      },
      {
        id: "askTech",
        label: "仕組みを質問しながら見学する",
        hint: "戦術経験点 +12、レンとの友情 +8",
        outcomes: [
          {
            weight: 1,
            text: "マグネットグリップの限界速度について詳しく教えてもらった。",
            beats: [
              {
                speaker: "ren",
                expression: "surprised",
                text: "「おっ、構造にも興味あんのか！？ 話が分かるな！ こっちの設計図も見せてやるよ！」",
              },
            ],
            effects: [
              { type: "flag", flag: "renMet" },
              { type: "exp", exp: { tactics: 12 } },
              { type: "friendship", npcId: "ren", value: 8 },
            ],
          },
        ],
      },
    ],
  },
  {
    id: "renSuitTuning",
    title: "特注スーツの限界調整",
    kind: "random",
    category: "character",
    speaker: "ren",
    location: "workshop",
    time: "evening",
    text: "「あんた専用のカスタム・マッピングを組んでみたんだ。試してみないか？」",
    beats: [
      { text: "ワークショップの中央に、青白く光る調整済みスーツが吊るされている。" },
      {
        speaker: "ren",
        expression: "smirk",
        text: "「あんたの蹴り出し角度に合わせて、磁気グリップと姿勢制御の応答曲線を極限まで尖らせてみたんだ！」",
      },
      {
        speaker: "ren",
        expression: "serious",
        text: "「攻めたセッティングだから慣れるまではじゃじゃ馬だぜ。どうする？」",
      },
    ],
    condition: { friendship: { npcId: "ren", min: 40 }, notFlags: ["renTuned"] },
    weight: 7,
    maxOccurrences: 1,
    cooldownTurns: 0,
    choices: [
      {
        id: "overclock",
        label: "攻めたセッティングでテストする",
        hint: "成功で運動制御 +3・技術 +12／失敗すると体力 -10（運動制御が高いほど成功しやすい）",
        outcomes: [
          {
            weight: 3,
            text: "じゃじゃ馬スーツを完璧に乗りこなした！",
            beats: [
              {
                speaker: "ren",
                expression: "smile",
                text: "「うおおっ、一発で制御したのかよ！？ 最高だ、あんた専属のチューナーになってやる！」",
              },
            ],
            effects: [
              { type: "flag", flag: "renTuned" },
              { type: "stat", stat: "movement", value: 3 },
              { type: "exp", exp: { technique: 12 } },
              { type: "friendship", npcId: "ren", value: 10 },
            ],
          },
          {
            weight: 1,
            text: "過剰な反発で壁に激突したが、貴重なデータが取れた。",
            beats: [
              {
                speaker: "ren",
                expression: "surprised",
                text: "「うわっ、ごめんやりすぎた！ でもこのログがあれば次は完璧に仕上がるぜ！」",
              },
            ],
            effects: [
              { type: "flag", flag: "renTuned" },
              { type: "energy", value: -10 },
              { type: "exp", exp: { physical: 12 } },
              { type: "friendship", npcId: "ren", value: 6 },
            ],
          },
        ],
      },
      {
        id: "safe",
        label: "安定重視のバランス調整にする",
        hint: "身体経験点 +14、体力 +5、レンとの友情 +6",
        outcomes: [
          {
            weight: 1,
            text: "長時間の試合でも疲れにくい絶妙なフィット感になった。",
            beats: [
              {
                speaker: "ren",
                expression: "smile",
                text: "「堅実だな！ じゃあ耐久性とグリップ安定を極上まで引き上げといたぜ！」",
              },
            ],
            effects: [
              { type: "flag", flag: "renTuned" },
              { type: "exp", exp: { physical: 14 } },
              { type: "energy", value: 5 },
              { type: "friendship", npcId: "ren", value: 6 },
            ],
          },
        ],
      },
    ],
  },
  {
    id: "renThrusterBreakthrough",
    title: "リミッター解放 ― 最強の足回り",
    kind: "random",
    category: "character",
    speaker: "ren",
    location: "workshop",
    time: "night",
    text: "「完成したぜ！ あんたの動きを120%引き出す最終チューンだ！」",
    beats: [
      { text: "深夜のワークショップ。レンが目を輝かせて一対のカスタムブーツを差し出した。" },
      {
        speaker: "ren",
        expression: "smile",
        text: "「あんたと積み上げたデータの結晶だ！ 蹴り出し爆発力を高めるか、高速着地の吸着力を極めるか――どっちを仕上げる？」",
      },
    ],
    condition: { flags: ["renTuned"], friendship: { npcId: "ren", min: 65 }, notFlags: ["renMasterwork"] },
    weight: 9,
    maxOccurrences: 1,
    cooldownTurns: 0,
    choices: [
      {
        id: "powerKick",
        label: "爆発的な蹴り出しを極める",
        hint: "特殊能力「剛脚」を習得、レンとの友情 +8",
        outcomes: [
          {
            weight: 1,
            text: "壁を蹴った瞬間、弾丸のような初速が生まれた！",
            beats: [
              {
                speaker: "ren",
                expression: "smirk",
                text: "「へへっ、こいつでコートを駆け抜けろ！ 誰にも追いつかせんなよ！」",
              },
            ],
            effects: [
              { type: "flag", flag: "renMasterwork" },
              { type: "skill", skillId: "powerKick" },
              { type: "friendship", npcId: "ren", value: 8 },
            ],
          },
        ],
      },
      {
        id: "stickyGrip",
        label: "高速着地の吸着力を極める",
        hint: "特殊能力「吸着グリップ」を習得、レンとの友情 +8",
        outcomes: [
          {
            weight: 1,
            text: "どんな角度の高速飛行からでもピタリと障害物を掴めるようになった！",
            beats: [
              {
                speaker: "ren",
                expression: "smile",
                text: "「完璧な吸い付きだ！ これで空中漂流とはおさらばだな！」",
              },
            ],
            effects: [
              { type: "flag", flag: "renMasterwork" },
              { type: "skill", skillId: "stickyGrip" },
              { type: "friendship", npcId: "ren", value: 8 },
            ],
          },
        ],
      },
    ],
  },

  // =========================================================================
  // 橘ハルカ アーク（新NPC・3年エース兼生徒会長）
  // =========================================================================
  {
    id: "harukaInspection",
    title: "アカデミー主将の眼差し",
    kind: "random",
    category: "character",
    speaker: "haruka",
    location: "zeroGHall",
    time: "morning",
    text: "朝練のホールに、白銀の制服をまとった上級生――橘ハルカが現れた。",
    beats: [
      { text: "早朝の無重力ホール。観覧席から一人の上級生が静かに視察していることに気づいた。" },
      {
        speaker: "haruka",
        expression: "neutral",
        text: "「おはよう。生徒会長兼アカデミー主将の橘ハルカよ。あなたの動き、噂以上にまっすぐね」",
      },
      {
        speaker: "haruka",
        expression: "smile",
        text: "「もし時間があるなら、少しだけ私とパス回し――いえ、無重力での陣形確認をしてみない？」",
      },
    ],
    condition: { minTurn: 3, maxTurn: 24, notFlags: ["harukaMet"] },
    weight: 6,
    maxOccurrences: 1,
    cooldownTurns: 0,
    choices: [
      {
        id: "join",
        label: "ぜひお願いします",
        hint: "統率力 +1、精神・戦術経験点 +10、ハルカとの友情 +10",
        outcomes: [
          {
            weight: 1,
            text: "わずかな手振りで味方を動かす洗練された指揮を体感した。",
            beats: [
              {
                speaker: "haruka",
                expression: "smile",
                text: "「飲み込みが早いわね。……楽しみだわ、あなたのこれからが」",
              },
            ],
            effects: [
              { type: "flag", flag: "harukaMet" },
              { type: "stat", stat: "leadership", value: 1 },
              { type: "exp", exp: { mental: 10, tactics: 10 } },
              { type: "friendship", npcId: "haruka", value: 10 },
            ],
          },
        ],
      },
    ],
  },
  {
    id: "harukaSparring",
    title: "主将との模擬指揮戦",
    kind: "random",
    category: "character",
    speaker: "haruka",
    location: "tacticsRoom",
    time: "afternoon",
    text: "橘ハルカから、模擬戦の臨時キャプテンを任された。",
    beats: [
      {
        speaker: "haruka",
        expression: "serious",
        text: "「今日の模擬戦、青チームの指揮はあなたに任せるわ。私が率いる赤チームから、一度でもゲートを開いてみせて」",
      },
      {
        speaker: "mina",
        expression: "surprised",
        text: "「えっ、ハルカ先輩のチームと！？ でも、あなたの指示なら絶対ついていくよ！」",
      },
    ],
    condition: { friendship: { npcId: "haruka", min: 40 }, notFlags: ["harukaSparDone"] },
    weight: 7,
    maxOccurrences: 1,
    cooldownTurns: 0,
    choices: [
      {
        id: "command",
        label: "大胆な連携指示で正面から挑む",
        hint: "成功で統率力 +3・評価 +5／失敗でも戦術経験点 +14（統率力が高いほど有利）",
        outcomes: [
          {
            weight: 3,
            text: "ハルカの鉄壁の守備網に風穴を開け、見事にゲートを起動した！",
            beats: [
              {
                speaker: "haruka",
                expression: "smile",
                text: "「見事ね……。一瞬の隙を見逃さない決断力、本物のキャプテンの器よ」",
              },
            ],
            effects: [
              { type: "flag", flag: "harukaSparDone" },
              { type: "stat", stat: "leadership", value: 3 },
              { type: "evaluation", value: 5 },
              { type: "friendship", npcId: "haruka", value: 10 },
            ],
          },
          {
            weight: 2,
            text: "ハルカの冷静な防衛に阻まれたが、指揮の要諦を学んだ。",
            beats: [
              {
                speaker: "haruka",
                expression: "neutral",
                text: "「惜しかったわ。あと一秒早く陽動を入れていれば、私の守備は崩れていた」",
              },
            ],
            effects: [
              { type: "flag", flag: "harukaSparDone" },
              { type: "exp", exp: { tactics: 14, mental: 8 } },
              { type: "friendship", npcId: "haruka", value: 6 },
            ],
          },
        ],
      },
    ],
  },
  {
    id: "harukaBanner",
    title: "託されたアカデミーの旗",
    kind: "random",
    category: "character",
    speaker: "haruka",
    location: "auditorium",
    time: "evening",
    text: "夕暮れの講堂で、ハルカがゼロG・アカデミーの校旗を見上げていた。",
    beats: [
      { text: "誰もいない夕暮れの講堂。壇上に掲げられた青い校旗の前で、ハルカが振り返った。" },
      {
        speaker: "haruka",
        expression: "smile",
        text: "「あなたに会えて本当によかった。――強さだけじゃない、仲間を信じて背中を預けられる選手に育ったわね」",
      },
      {
        speaker: "haruka",
        expression: "serious",
        text: "「最終大会、アカデミーの看板を背負う覚悟はある？」",
      },
    ],
    condition: { years: [3], friendship: { npcId: "haruka", min: 65 }, notFlags: ["harukaBanner"] },
    weight: 9,
    maxOccurrences: 1,
    cooldownTurns: 0,
    choices: [
      {
        id: "acceptBanner",
        label: "誇りを持って受け継ぐ",
        hint: "特殊能力「不動心」を習得・「天才指揮官」解放・評価 +8・ハルカ友情 +10",
        outcomes: [
          {
            weight: 1,
            text: "どんな劣勢でも揺るがない静かな誇りが宿った。",
            beats: [
              {
                speaker: "haruka",
                expression: "smile",
                text: "「ありがとう。――あなたの時代を、コートの真ん中で証明してきて」",
              },
            ],
            effects: [
              { type: "flag", flag: "harukaBanner" },
              { type: "flag", flag: "commanderHint" },
              { type: "skill", skillId: "composure" },
              { type: "evaluation", value: 8 },
              { type: "friendship", npcId: "haruka", value: 10 },
            ],
          },
        ],
      },
    ],
  },

  // =========================================================================
  // 試合結果連動エピソード
  // =========================================================================
  {
    id: "matchFirstWin",
    title: "勝利の祝杯",
    kind: "random",
    category: "match",
    speaker: "mina",
    location: "cafeteria",
    time: "evening",
    text: "定期試合での見事な勝利！ 食堂で同期たちとささやかな祝勝会が開かれた。",
    beats: [
      { text: "公式戦の勝利直後。食堂のテーブルに炭酸ドリンクのカップが並ぶ。" },
      {
        speaker: "mina",
        expression: "smile",
        text: "「かんぱーい！ 勝ったね、ほんとに勝ったよ！ みんなの動きがピタッとハマった瞬間、鳥肌立った！」",
      },
      {
        speaker: "sou",
        expression: "smile",
        text: "「悪くない結果だ。――だが他校も俺たちの試合映像を研究してくる。次も上回るぞ」",
      },
    ],
    condition: { lastMatchOutcome: "win", afterMatchWithinTurns: 2, minWins: 1, notFlags: ["firstWinCelebrated"] },
    weight: 14,
    maxOccurrences: 1,
    cooldownTurns: 0,
    choices: [
      {
        id: "toast",
        label: "仲間たちと勝利を分かち合う",
        hint: "ミナ・ソウとの友情 +6、調子が上がる、体力 +8",
        outcomes: [
          {
            weight: 1,
            text: "チームの結束が一段と深まった！",
            beats: [{ speaker: "mina", expression: "smile", text: "「次の試合も絶対勝とうね！」" }],
            effects: [
              { type: "flag", flag: "firstWinCelebrated" },
              { type: "friendship", npcId: "mina", value: 6 },
              { type: "friendship", npcId: "sou", value: 6 },
              { type: "condition", value: 1 },
              { type: "energy", value: 8 },
            ],
          },
        ],
      },
    ],
  },
  {
    id: "matchWinStreak",
    title: "破竹の連勝街道",
    kind: "random",
    category: "match",
    speaker: "leon",
    location: "corridor",
    time: "afternoon",
    text: "公式戦連勝のニュースが校内ニュースに流れ、周囲の視線が変わってきた。",
    beats: [
      { text: "回廊のホロモニターに、ゼロG・アカデミー快進撃のハイライト映像が流れている。" },
      {
        speaker: "haruka",
        expression: "smile",
        text: "「すごい勢いね。他校のスカウトもあなたの名前をメモしていたわよ」",
      },
      {
        speaker: "leon",
        expression: "smirk",
        text: "「フン、調子に乗るなよ。連勝記録が伸びるほど、潰し甲斐があるってもんだ」",
      },
    ],
    condition: { minWinStreak: 3, afterMatchWithinTurns: 2 },
    weight: 10,
    maxOccurrences: 2,
    cooldownTurns: 8,
    choices: [
      {
        id: "embrace",
        label: "注目を力に変える",
        hint: "評価 +6、精神経験点 +12、調子が上がる",
        outcomes: [
          {
            weight: 1,
            text: "プレッシャーすら心地よい追い風になった。",
            effects: [
              { type: "evaluation", value: 6 },
              { type: "exp", exp: { mental: 12 } },
              { type: "condition", value: 1 },
            ],
          },
        ],
      },
      {
        id: "stayHumble",
        label: "浮かれず次の対策を練る",
        hint: "戦術経験点 +15、評価 +3",
        outcomes: [
          {
            weight: 1,
            text: "勝って兜の緒を締め、次の対抗戦へ備えた。",
            effects: [
              { type: "exp", exp: { tactics: 15 } },
              { type: "evaluation", value: 3 },
            ],
          },
        ],
      },
    ],
  },
  {
    id: "matchHeroInterview",
    title: "鮮烈なるMVP",
    kind: "random",
    category: "match",
    speaker: "mina",
    location: "lockerRoom",
    time: "afternoon",
    text: "直前の試合での決定的な活躍が、チーム内でも大きな話題になっていた。",
    beats: [
      { text: "試合後のロッカールーム。リプレイ端末にあなたの決定的なプレーが繰り返し映されている。" },
      {
        speaker: "mina",
        expression: "smile",
        text: "「すごかったよ！ あの場面で決めきれるなんて、まさにエースだね！」",
      },
      {
        speaker: "kirishima",
        expression: "smirk",
        text: "「いいプレーだった。プロリーグのスカウト席からも感嘆の声が上がっていたぞ」",
      },
    ],
    condition: { lastMatchHero: true, afterMatchWithinTurns: 2 },
    weight: 9,
    maxOccurrences: 2,
    cooldownTurns: 8,
    choices: [
      {
        id: "creditTeam",
        label: "仲間の援護のおかげだと返す",
        hint: "ミナ・ソウ友情 +5、評価 +4、戦術経験点 +10",
        outcomes: [
          {
            weight: 1,
            text: "チーム全体の士気が大きく高まった。",
            effects: [
              { type: "friendship", npcId: "mina", value: 5 },
              { type: "friendship", npcId: "sou", value: 5 },
              { type: "evaluation", value: 4 },
              { type: "exp", exp: { tactics: 10 } },
            ],
          },
        ],
      },
      {
        id: "aimHigher",
        label: "次はもっと完璧に決めてみせる",
        hint: "評価 +6、技術経験点 +12",
        outcomes: [
          {
            weight: 1,
            text: "エースとしての自覚がプレーのキレをさらに研ぎ澄ませた。",
            effects: [
              { type: "evaluation", value: 6 },
              { type: "exp", exp: { technique: 12 } },
            ],
          },
        ],
      },
    ],
  },
  {
    id: "matchToughLoss",
    title: "悔しさを力に",
    kind: "random",
    category: "match",
    speaker: "kirishima",
    location: "lockerRoom",
    time: "evening",
    text: "敗戦後の静かなロッカールーム。誰もが唇を噛み締めていた。",
    beats: [
      { text: "試合後のロッカールーム。重い静寂の中、ロッカーの扉を閉じる音だけが響く。" },
      {
        speaker: "mina",
        expression: "serious",
        text: "「……ごめん、あのときあたしがもう少し早くカバーできていれば……」",
      },
      {
        speaker: "kirishima",
        expression: "serious",
        text: "「下を向くな。負けた試合ほど、お前たちを強くする教材はない。今すぐ前を向くか、分析するか――選べ」",
      },
    ],
    condition: { lastMatchOutcome: "loss", afterMatchWithinTurns: 2 },
    weight: 12,
    maxOccurrences: 3,
    cooldownTurns: 6,
    choices: [
      {
        id: "rally",
        label: "ミナを励まし、次こそ勝つと誓う",
        hint: "精神経験点 +16、ミナ友情 +6、調子が上がる",
        outcomes: [
          {
            weight: 1,
            text: "悔しさを共有したことで、チームに強い反骨心が芽生えた。",
            beats: [
              {
                speaker: "mina",
                expression: "smile",
                text: "「……うん！ ありがとう！ 次は絶対にやり返そう！」",
              },
            ],
            effects: [
              { type: "exp", exp: { mental: 16 } },
              { type: "friendship", npcId: "mina", value: 6 },
              { type: "condition", value: 1 },
            ],
          },
        ],
      },
      {
        id: "reviewTape",
        label: "敗戦リプレイを徹底的に洗い出す",
        hint: "戦術経験点 +18、ソウ友情 +5",
        outcomes: [
          {
            weight: 1,
            text: "敗因のすべてを数値化し、次戦の勝ち筋を見つけた。",
            beats: [
              {
                speaker: "sou",
                expression: "serious",
                text: "「……その目がいい。二度と同じ手は食わないぞ」",
              },
            ],
            effects: [
              { type: "exp", exp: { tactics: 18 } },
              { type: "friendship", npcId: "sou", value: 5 },
            ],
          },
        ],
      },
    ],
  },
  {
    id: "matchDisabledRecovery",
    title: "ロックの衝撃を越えて",
    kind: "random",
    category: "match",
    speaker: "haruka",
    location: "infirmary",
    time: "evening",
    text: "試合で胴体ロックを受け、無重力の中で身動きできなかった感覚がまだ残っている。",
    beats: [
      { text: "医務室のベンチ。スーツの保護ロック解除チェックを終え、深く息を吐く。" },
      {
        speaker: "haruka",
        expression: "neutral",
        text: "「胴体ロックの瞬間、視界が暗くなる感覚――誰でも最初は怖くなるものよ」",
      },
      {
        speaker: "haruka",
        expression: "smile",
        text: "「でも、その恐怖を知った選手だけが、本当に危ない射線を皮膚感覚で避けられるようになるの」",
      },
    ],
    condition: { lastMatchDisabled: true, afterMatchWithinTurns: 2 },
    weight: 9,
    maxOccurrences: 2,
    cooldownTurns: 8,
    choices: [
      {
        id: "overcome",
        label: "被弾の瞬間を冷静に分析する",
        hint: "危機察知 +1、精神経験点 +12、ハルカ友情 +6",
        outcomes: [
          {
            weight: 1,
            text: "死角から狙われる直前の気配がイメージできるようになった。",
            effects: [
              { type: "stat", stat: "spatial", value: 1 },
              { type: "exp", exp: { mental: 12 } },
              { type: "friendship", npcId: "haruka", value: 6 },
            ],
          },
        ],
      },
    ],
  },
  {
    id: "finalAftermathWin",
    title: "最終大会優勝 ― 頂点の景色",
    kind: "fixed",
    category: "match",
    speaker: "leon",
    location: "zeroGHall",
    time: "evening",
    text: "最終大会で強豪・選抜連合を撃破！ 歓声が鳴り止まないアリーナで、レオンが歩み寄ってきた。",
    beats: [
      { text: "決着のブザーが鳴り響き、ゼロG・アカデミーの勝利が確定した。スタンドから割れんばかりの歓声が降り注ぐ！" },
      {
        speaker: "mina",
        expression: "smile",
        text: "「やったぁぁぁ！！ 勝ったよ、あたしたちが優勝だよ！！」",
      },
      {
        speaker: "leon",
        expression: "serious",
        text: "「……完敗だ。お前の最後の一手、俺の予測を超えていた」",
      },
      {
        speaker: "leon",
        expression: "smile",
        text: "「――だが最高に熱かったぞ。次はプロのコートで借りを取り戻させてもらう」",
      },
    ],
    condition: { turns: [33], flags: ["finalChampion"] },
    weight: 0,
    maxOccurrences: 1,
    cooldownTurns: 0,
    choices: [
      {
        id: "handshake",
        label: "レオンと固く握手を交わす",
        hint: "評価 +12、全経験点 +12、レオンとの友情 +15",
        outcomes: [
          {
            weight: 1,
            text: "生涯忘れられない最高のライバルと、次のステージでの再戦を誓った。",
            effects: [
              { type: "evaluation", value: 12 },
              { type: "exp", exp: { technique: 12, physical: 12, tactics: 12, mental: 12 } },
              { type: "friendship", npcId: "leon", value: 15 },
              { type: "condition", value: 1 },
            ],
          },
        ],
      },
    ],
  },
  {
    id: "finalAftermathLoss",
    title: "最終大会を終えて ― 次の空へ",
    kind: "fixed",
    category: "match",
    speaker: "mina",
    location: "observationDeck",
    time: "evening",
    text: "激闘の末に惜しくも敗れた最終大会。だが仲間たちの顔に後悔はなかった。",
    beats: [
      { text: "最終大会が幕を閉じた。夕焼けの展望デッキに、やり切った同期たちが集まっている。" },
      {
        speaker: "mina",
        expression: "neutral",
        text: "「……悔しいね。あと少しだったのに。でもね、不思議と後悔はしてないんだ」",
      },
      {
        speaker: "sou",
        expression: "smile",
        text: "「選抜連合相手にここまで渡り合ったんだ。プロスカウトの評価も上々だぞ」",
      },
      {
        speaker: "leon",
        expression: "smirk",
        text: "「おい、そんな顔をするな。お前らのおかげで本気を出せた。――プロでまた決着をつけようぜ」",
      },
    ],
    condition: { turns: [33], flags: ["finalRunnerUp"] },
    weight: 0,
    maxOccurrences: 1,
    cooldownTurns: 0,
    choices: [
      {
        id: "forward",
        label: "胸を張って次の舞台を目指す",
        hint: "評価 +6、精神・技術経験点 +15、全員との友情 +5",
        outcomes: [
          {
            weight: 1,
            text: "この悔しさを糧に、さらに高みへ飛ぶと心に決めた。",
            effects: [
              { type: "evaluation", value: 6 },
              { type: "exp", exp: { mental: 15, technique: 15 } },
              { type: "friendship", npcId: "kirishima", value: 5 },
              { type: "friendship", npcId: "mina", value: 5 },
              { type: "friendship", npcId: "sou", value: 5 },
              { type: "friendship", npcId: "leon", value: 5 },
              { type: "friendship", npcId: "ren", value: 5 },
              { type: "friendship", npcId: "haruka", value: 5 },
            ],
          },
        ],
      },
    ],
  },
  {
    id: "finalAftermathDraw",
    title: "最終大会 引き分け ― 互角の死闘",
    kind: "fixed",
    category: "match",
    speaker: "leon",
    location: "zeroGHall",
    time: "evening",
    text: "最終大会は一歩も譲らぬ完全な互角――決着はプロリーグへ持ち越された。",
    beats: [
      { text: "試合終了のブザーが鳴り響く。スコアボードは完全な引き分け。観客席から両校へ万雷の拍手が送られた。" },
      {
        speaker: "leon",
        expression: "smirk",
        text: "「ハッ……決着つかず、か。だが悪くない。お前と正面から撃ち合えて最高だったぞ」",
      },
      {
        speaker: "sou",
        expression: "smile",
        text: "「選抜連合相手に一歩も引かなかったんだ。胸を張っていい結果だよ」",
      },
      {
        speaker: "mina",
        expression: "smile",
        text: "「全部出し切ったね！ この続きはプロの舞台で決めよう！」",
      },
    ],
    condition: { turns: [33], flags: ["finalDraw"] },
    weight: 0,
    maxOccurrences: 1,
    cooldownTurns: 0,
    choices: [
      {
        id: "rematch",
        label: "プロでの決着を誓い合う",
        hint: "評価 +9、全経験点 +10、レオン・ミナ・ソウとの友情 +8",
        outcomes: [
          {
            weight: 1,
            text: "決着は未来へ。胸いっぱいの充実感が残った。",
            effects: [
              { type: "evaluation", value: 9 },
              { type: "exp", exp: { technique: 10, physical: 10, tactics: 10, mental: 10 } },
              { type: "friendship", npcId: "leon", value: 8 },
              { type: "friendship", npcId: "mina", value: 8 },
              { type: "friendship", npcId: "sou", value: 8 },
              { type: "condition", value: 1 },
            ],
          },
        ],
      },
    ],
  },

  // =========================================================================
  // 役割・性格別エピソード
  // =========================================================================
  {
    id: "roleRunnerTrial",
    title: "最速ラインの開拓",
    kind: "random",
    category: "training",
    speaker: "kirishima",
    location: "zeroGHall",
    time: "afternoon",
    text: "ランナー専門訓練。障害物を3回だけ蹴って敵ゲートまで駆け抜けるタイムアタックだ。",
    beats: [
      {
        speaker: "kirishima",
        expression: "smirk",
        text: "「ランナーの命は最短経路じゃない、敵の射線を外しながら最速で到達する『立体ライン』だ」",
      },
      {
        speaker: "kirishima",
        expression: "serious",
        text: "「目標タイムは9秒フラット。――さあ、行け！」",
      },
    ],
    condition: { roles: ["runner"], minTurn: 12 },
    weight: 7,
    maxOccurrences: 2,
    cooldownTurns: 7,
    choices: [
      {
        id: "sprint",
        label: "天井経由のギリギリ最短ラインに挑む",
        hint: "成功で運動制御 +2・身体経験点 +15／失敗で体力 -10",
        outcomes: [
          {
            weight: 3,
            text: "8秒72！ アカデミー記録に迫る驚異的なタイムを叩き出した！",
            effects: [
              { type: "stat", stat: "movement", value: 2 },
              { type: "exp", exp: { physical: 15 } },
              { type: "evaluation", value: 3 },
            ],
          },
          {
            weight: 1,
            text: "第2アンカーでわずかに滑り、タイムを落とした。",
            effects: [
              { type: "energy", value: -10 },
              { type: "exp", exp: { physical: 10 } },
            ],
          },
        ],
      },
      {
        id: "steady",
        label: "確実な3バウンドで安定走破する",
        hint: "身体経験点 +14",
        outcomes: [
          {
            weight: 1,
            text: "ブレのない綺麗な軌道で安定してゴールした。",
            effects: [{ type: "exp", exp: { physical: 14 } }],
          },
        ],
      },
    ],
  },
  {
    id: "roleAttackerSnipe",
    title: "無重力バリスティクス",
    kind: "random",
    category: "training",
    speaker: "leon",
    location: "shootingRange",
    time: "afternoon",
    text: "アタッカー専門訓練。高速で移動する立体ドローンを空中反転しながら撃ち抜く。",
    beats: [
      {
        speaker: "leon",
        expression: "smirk",
        text: "「静止して撃つのは素人だ。飛行中の慣性ごと照準を合わせる――それが本物のアタッカーだぞ」",
      },
    ],
    condition: { roles: ["attacker"], minTurn: 12 },
    weight: 7,
    maxOccurrences: 2,
    cooldownTurns: 7,
    choices: [
      {
        id: "flick",
        label: "逆腕での瞬間フリック射撃を練習する",
        hint: "射撃精度 +1、技術経験点 +15、体力 -8",
        outcomes: [
          {
            weight: 1,
            text: "どんな体勢からでも迷わずトリガーを引けるようになった！",
            effects: [
              { type: "stat", stat: "aim", value: 1 },
              { type: "exp", exp: { technique: 15 } },
              { type: "energy", value: -8 },
            ],
          },
        ],
      },
      {
        id: "lead",
        label: "敵の着地先を読む偏差射撃を磨く",
        hint: "技術・戦術経験点 +10",
        outcomes: [
          {
            weight: 1,
            text: "相手が壁を掴む一瞬の減速を狙い撃つコツを掴んだ。",
            effects: [{ type: "exp", exp: { technique: 10, tactics: 10 } }],
          },
        ],
      },
    ],
  },
  {
    id: "roleDefenderWall",
    title: "絶対防衛ライン",
    kind: "random",
    category: "training",
    speaker: "haruka",
    location: "zeroGHall",
    time: "afternoon",
    text: "ディフェンダー専門訓練。2方向から迫る模擬ランナーを単独で食い止める。",
    beats: [
      {
        speaker: "haruka",
        expression: "serious",
        text: "「ゲート前のディフェンダーは焦ったら負けよ。撃つべきはランナーの胴体じゃない――パネルに伸びる『腕』よ」",
      },
    ],
    condition: { roles: ["defender"], minTurn: 12 },
    weight: 7,
    maxOccurrences: 2,
    cooldownTurns: 7,
    choices: [
      {
        id: "hold",
        label: "最後の一秒まで冷静に待ち構える",
        hint: "精神力 +1、精神・技術経験点 +10",
        outcomes: [
          {
            weight: 1,
            text: "起動直前の相手パネル操作を的確に断ち切った！",
            effects: [
              { type: "stat", stat: "mental", value: 1 },
              { type: "exp", exp: { mental: 10, technique: 10 } },
            ],
          },
        ],
      },
    ],
  },
  {
    id: "roleSupporterSync",
    title: "コンマ一秒の同調",
    kind: "random",
    category: "training",
    speaker: "mina",
    location: "zeroGHall",
    time: "afternoon",
    text: "サポーター専門訓練。敵の援護射撃をかわしつつパネルA・Bを同時起動する。",
    beats: [
      {
        speaker: "mina",
        expression: "smile",
        text: "「サポーターが試合を動かすんだよね！ パネルを押し続ける勇気と、味方を守る視野――両方磨こう！」",
      },
    ],
    condition: { roles: ["supporter"], minTurn: 12 },
    weight: 7,
    maxOccurrences: 2,
    cooldownTurns: 7,
    choices: [
      {
        id: "syncDrill",
        label: "遮蔽物を盾にしたパネル維持を極める",
        hint: "戦術・身体経験点 +12、ミナ友情 +5",
        outcomes: [
          {
            weight: 1,
            text: "死角を保ったまま最短で3秒を刻むフォームが身についた！",
            effects: [
              { type: "exp", exp: { tactics: 12, physical: 12 } },
              { type: "friendship", npcId: "mina", value: 5 },
            ],
          },
        ],
      },
    ],
  },
  {
    id: "roleScoutBlindspot",
    title: "死角の地図",
    kind: "random",
    category: "training",
    speaker: "sou",
    location: "tacticsRoom",
    time: "afternoon",
    text: "スカウト専門訓練。全マップの障害物死角を頭の中にマッピングする。",
    beats: [
      {
        speaker: "sou",
        expression: "neutral",
        text: "「スカウトが敵の位置を1秒早く共有するだけで、味方全員の命中率が跳ね上がる。死角の座標を焼き付けろ」",
      },
    ],
    condition: { roles: ["scout"], minTurn: 12 },
    weight: 7,
    maxOccurrences: 2,
    cooldownTurns: 7,
    choices: [
      {
        id: "map",
        label: "3マップすべての死角ルートを暗記する",
        hint: "空間把握 +2、戦術経験点 +12",
        outcomes: [
          {
            weight: 1,
            text: "目を閉じてもアリーナ全体の遮蔽物配置が浮かぶようになった！",
            effects: [
              { type: "stat", stat: "spatial", value: 2 },
              { type: "exp", exp: { tactics: 12 } },
            ],
          },
        ],
      },
    ],
  },
  {
    id: "personalityAggressiveClash",
    title: "強気な突撃論争",
    kind: "random",
    category: "campus",
    speaker: "sou",
    location: "cafeteria",
    time: "afternoon",
    text: "「お前は少し前に出過ぎる傾向がある」とソウから指摘を受けた。",
    beats: [
      {
        speaker: "sou",
        expression: "serious",
        text: "「積極性が高いのは武器だが、孤立した瞬間に集中砲火を浴びるぞ」",
      },
      {
        speaker: "leon",
        expression: "smirk",
        text: "「ハッ、攻め気のない奴がゲートを開けられるかよ。俺はこいつのスタイルを支持するぜ」",
      },
    ],
    condition: { minPersonality: { aggression: 65 }, minTurn: 5 },
    weight: 5,
    maxOccurrences: 1,
    cooldownTurns: 0,
    choices: [
      {
        id: "doubleDown",
        label: "攻め続けて相手を圧倒する",
        hint: "積極性 +5、技術・身体経験点 +10、レオン友情 +6",
        outcomes: [
          {
            weight: 1,
            text: "前傾姿勢の攻撃スタイルに迷いがなくなった。",
            effects: [
              { type: "personality", stat: "aggression", value: 5 },
              { type: "exp", exp: { technique: 10, physical: 10 } },
              { type: "friendship", npcId: "leon", value: 6 },
            ],
          },
        ],
      },
      {
        id: "balance",
        label: "引き際も見極めるようにする",
        hint: "慎重性 +6、戦術経験点 +14、ソウ友情 +6",
        outcomes: [
          {
            weight: 1,
            text: "鋭い攻めに冷静な判断力が加わった。",
            effects: [
              { type: "personality", stat: "caution", value: 6 },
              { type: "exp", exp: { tactics: 14 } },
              { type: "friendship", npcId: "sou", value: 6 },
            ],
          },
        ],
      },
    ],
  },
  {
    id: "personalityCoopDinner",
    title: "同期の作戦パーティー",
    kind: "random",
    category: "campus",
    speaker: "mina",
    location: "cafeteria",
    time: "night",
    text: "協調性の高いあなたの呼びかけで、同期や技師が集まる賑やかな夕食会になった。",
    beats: [
      { text: "食堂の一角にミナ、ソウ、レンが集まり、無重力対応の温かいスープを囲んでいる。" },
      {
        speaker: "mina",
        expression: "smile",
        text: "「こういう時間っていいよね！ 普段話さないことも色々聞けるし！」",
      },
      {
        speaker: "ren",
        expression: "smile",
        text: "「おう、スーツの不満があったら今のうちに言っとけよ！」",
      },
    ],
    condition: { minPersonality: { cooperation: 65 }, minTurn: 6 },
    weight: 5,
    maxOccurrences: 1,
    cooldownTurns: 0,
    choices: [
      {
        id: "enjoy",
        label: "みんなで未来の夢を語り合う",
        hint: "体力 +15、調子が上がる、ミナ・ソウ・レン友情 +5",
        outcomes: [
          {
            weight: 1,
            text: "笑い声の絶えない最高の夜になった。",
            effects: [
              { type: "energy", value: 15 },
              { type: "condition", value: 1 },
              { type: "friendship", npcId: "mina", value: 5 },
              { type: "friendship", npcId: "sou", value: 5 },
              { type: "friendship", npcId: "ren", value: 5 },
            ],
          },
        ],
      },
    ],
  },

  // =========================================================================
  // 既存ランダムイベント（マルチビート・場面演出強化）
  // =========================================================================
  {
    id: "trainingInjury",
    title: "訓練中の違和感",
    kind: "random",
    category: "training",
    location: "infirmary",
    time: "afternoon",
    text: "肩に鈍い痛みが走った。疲労がたまっているようだ。",
    beats: [
      { text: "壁を蹴り出した瞬間、肩の奥にピリッと鈍い痛みが走った。" },
      {
        speaker: "mina",
        expression: "surprised",
        text: "「あっ、今フォーム崩れたよ！？ 無理しちゃダメ、医務室行こう？」",
      },
    ],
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
          { weight: 1, text: "ストレッチでほぐしたら痛みは引いた。", effects: [{ type: "exp", exp: { mental: 10 } }] },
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
    category: "character",
    speaker: "sou",
    location: "tacticsRoom",
    time: "afternoon",
    text: "「お前の動き、データで見るとこっちの役割の方が向いている気がする」",
    beats: [
      {
        speaker: "sou",
        expression: "neutral",
        text: "「演習のヒートマップを出してみたんだが、お前の移動傾向は少し面白いぞ」",
      },
      {
        speaker: "sou",
        expression: "smirk",
        text: "「今の役割にこだわらず、別のポジションを試してみるのも手かもしれないな」",
      },
    ],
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
    id: "slump",
    title: "スランプ",
    kind: "random",
    category: "training",
    location: "observationDeck",
    time: "evening",
    text: "何をやっても噛み合わない。焦りばかりが募る。",
    beats: [
      { text: "照準も蹴り出しも、ほんの数センチずつズレる。無重力空間が妙に重く感じられた。" },
      {
        speaker: "mina",
        expression: "neutral",
        text: "「……調子出ないみたいだね。そういう日もあるよ、無理に詰め込まない方がいいんじゃない？」",
      },
    ],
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
            text: "展望デッキで星を眺め、心がすっと軽くなった。",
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
            text: "基礎に立ち返った瞬間、感覚が戻ってきた！",
            effects: [
              { type: "exp", exp: { mental: 12 } },
              { type: "condition", value: 1 },
            ],
          },
          {
            weight: 1,
            text: "まだ本調子ではないが、粘り強さは増した。",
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
    category: "training",
    location: "zeroGHall",
    time: "morning",
    text: "体が軽い。今なら何でもできそうだ。",
    beats: [
      { text: "朝のストレッチの時点で分かる――今日は視界も反応も驚くほどクリアだ。" },
      {
        speaker: "kirishima",
        expression: "smirk",
        text: "「いい顔をしているな。ゾーンに入りかけている証拠だ」",
      },
    ],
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
    category: "training",
    location: "shootingRange",
    time: "night",
    text: "消灯時間まであと一時間。射撃場はまだ開いている。",
    beats: [
      { text: "夜の回廊。射撃訓練場の入口ランプがまだ淡く青く点灯している。" },
      { text: "まだ体力には余裕がある。消灯前にもう少しだけ撃ち込んでいこうか？" },
    ],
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
    category: "campus",
    location: "cafeteria",
    time: "evening",
    text: "学園の大型スクリーンでプロリーグの中継が始まった。",
    beats: [
      { text: "食堂の大型ホロスクリーンに、軌道プロリーグ頂上決戦のライブ映像が映し出された！" },
      {
        speaker: "mina",
        expression: "surprised",
        text: "「うわあ、今の空中回避見た！？ プロのスピードって異次元だね！」",
      },
      {
        speaker: "sou",
        expression: "neutral",
        text: "「見ておけ。トップランナーがどのアンカーを選んだか、全部理由がある」",
      },
    ],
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
        hint: "調子が上がる、精神経験点 +5",
        outcomes: [
          {
            weight: 1,
            text: "いつかあの舞台に立ちたいという憧れが燃え上がった。",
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
    title: "ゼロG学園祭",
    kind: "random",
    category: "campus",
    location: "cafeteria",
    time: "afternoon",
    text: "今年も学園祭の季節。クラスの出し物を決める会議が開かれた。",
    beats: [
      { text: "軌道ステーション全体が色とりどりのホロ装飾で彩られる年一度の学園祭！" },
      {
        speaker: "mina",
        expression: "smile",
        text: "「今年は無重力綿あめ屋台と、一般向けの射撃体験ブースをやるんだって！ ねえ、どう関わる？」",
      },
    ],
    condition: { months: [10, 11] },
    weight: 9,
    maxOccurrences: 3,
    cooldownTurns: 6,
    choices: [
      {
        id: "lead",
        label: "実行委員に立候補",
        hint: "統率力 +2、評価 +2、体力 -10",
        outcomes: [
          {
            weight: 1,
            text: "クラスをまとめ上げ、大盛況のうちに学園祭を終えた！",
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
            text: "無重力綿あめはふわっと空中に浮いて意外とおいしかった。",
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
    category: "training",
    speaker: "ren",
    location: "workshop",
    time: "afternoon",
    text: "工学科が新型の機動スーツの試験者を探している。",
    beats: [
      {
        speaker: "ren",
        expression: "smirk",
        text: "「おーい！ 工学科の新作スーツ、実戦フィールドで試してくれる度胸のある奴を探してるんだ！」",
      },
      {
        speaker: "ren",
        expression: "smile",
        text: "「成功すれば蹴り出しのキレが別物になるぜ。――やってみるか？」",
      },
    ],
    condition: { afterActions: ["zeroG"], minTurn: 3 },
    weight: 4,
    maxOccurrences: 1,
    cooldownTurns: 0,
    choices: [
      {
        id: "try",
        label: "試験に参加する",
        hint: "成功すれば運動制御 +3／失敗すると体力 -12（運動制御が高いほど成功しやすい）",
        outcomes: [
          {
            weight: 3,
            text: "新しい蹴り方のコツを掴んだ！",
            effects: [
              { type: "stat", stat: "movement", value: 3 },
              { type: "friendship", npcId: "ren", value: 6 },
            ],
          },
          {
            weight: 2,
            text: "スーツが誤作動して壁に激突した。",
            effects: [
              { type: "energy", value: -12 },
              { type: "exp", exp: { physical: 6 } },
              { type: "friendship", npcId: "ren", value: 4 },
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
    title: "定期試験 ― 軌道力学と戦術論",
    kind: "random",
    category: "campus",
    location: "tacticsRoom",
    time: "evening",
    text: "明日は座学の定期試験。範囲は軌道力学と戦術論だ。",
    beats: [
      { text: "実技だけでなく座学の成績もプロ推薦に影響するのがゼロG・アカデミーだ。" },
      {
        speaker: "sou",
        expression: "neutral",
        text: "「明日の試験範囲、角運動量保存則とゲート防衛確率論が中心だぞ。準備はできているか？」",
      },
    ],
    condition: { months: [7, 2] },
    weight: 9,
    maxOccurrences: 3,
    cooldownTurns: 5,
    choices: [
      {
        id: "study",
        label: "計画的に勉強する",
        hint: "戦術経験点 +10、評価 +2、体力 -8",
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
          { weight: 1, text: "ヤマがピタリと当たった！", effects: [{ type: "evaluation", value: 5 }] },
          {
            weight: 1,
            text: "ほとんど覚えていなかった……。",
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
    id: "letterHome",
    title: "故郷からの便り",
    kind: "random",
    category: "campus",
    location: "observationDeck",
    time: "night",
    text: "地上の家族から手紙が届いた。",
    beats: [
      { text: "通信端末に地上からの定期便メッセージが届いた。窓の向こう、青い大地のどこかに故郷がある。" },
      { text: "『画面越しに元気に飛ぶ姿を見て安心したよ。無理はしすぎず、思い切り楽しんでおいで』" },
    ],
    condition: { minTurn: 3 },
    weight: 2,
    maxOccurrences: 2,
    cooldownTurns: 10,
    choices: [
      {
        id: "read",
        label: "ゆっくり読んで返事を書く",
        hint: "調子が上がる、精神経験点 +6",
        outcomes: [
          {
            weight: 1,
            text: "「無理はしないで」の一文に励まされ、心が温かくなった。",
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
    category: "training",
    location: "observationDeck",
    time: "morning",
    text: "精神訓練の最後、完全な静寂の中で呼吸だけに集中できた。",
    beats: [
      { text: "無音室に近い静寂。自分の心拍と呼吸だけが澄み渡り、時間の流れが緩やかに感じられる。" },
      { text: "この研ぎ澄まされた感覚――さらに深めるか、それとも仲間に分け合うか。" },
    ],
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
    id: "driftAccident",
    title: "漂流事故",
    kind: "random",
    category: "training",
    location: "zeroGHall",
    time: "afternoon",
    text: "演習中に下級生が壁を掴み損ね、コート中央で漂流している。",
    beats: [
      { text: "「わっ、届かない――！」無重力ホールのど真ん中で、下級生が手足をばたつかせて完全漂流に陥っている。" },
      { text: "このままでは慣性で障害物にぶつかりかねない。とっさに身体が動く！" },
    ],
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
            beats: [
              {
                speaker: "haruka",
                expression: "smile",
                text: "「見事な空中キャッチだったわ。下級生も感謝していたわよ」",
              },
            ],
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
            beats: [
              {
                speaker: "kirishima",
                expression: "neutral",
                text: "「二次事故を防ぐ冷静な判断だ。よくやった」",
              },
            ],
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
    id: "selfishPlay",
    title: "独断のプレー",
    kind: "random",
    category: "training",
    location: "zeroGHall",
    time: "afternoon",
    text: "演習で指示を無視して単独突撃し、ゲートを開けてしまった。教官は複雑な顔をしている。",
    beats: [
      { text: "合同演習の終盤。味方の集合指示を待たずに単独で飛び込み、強引に局面をこじ開けてしまった。" },
      {
        speaker: "kirishima",
        expression: "serious",
        text: "「結果こそ出たが、味方が誰もフォローできない突撃だったな。お前はどう考える？」",
      },
    ],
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
            beats: [
              {
                speaker: "mina",
                expression: "smile",
                text: "「気にしないで！ でも次は合図してね、ちゃんとついていくから！」",
              },
            ],
            effects: [
              { type: "friendship", npcId: "mina", value: 4 },
              { type: "friendship", npcId: "sou", value: 4 },
            ],
          },
        ],
      },
    ],
  },

  // =========================================================================
  // 軌道上の季節イベント
  // =========================================================================
  {
    id: "orbitalEclipse",
    title: "軌道日食の夜",
    kind: "random",
    category: "campus",
    location: "observationDeck",
    time: "night",
    text: "地球の影が太陽を隠す軌道日食。展望デッキに生徒たちが集まっていた。",
    beats: [
      { text: "ステーションの照明が落とされ、地球の縁が燃えるような赤いリングとなって輝く。" },
      {
        speaker: "mina",
        expression: "surprised",
        text: "「わぁ……きれい！ 宇宙の学校に来てよかったって、こういう瞬間に思うよね」",
      },
      {
        speaker: "sou",
        expression: "smile",
        text: "「たまにはデータから目を離すのも悪くないな」",
      },
      {
        speaker: "haruka",
        expression: "smile",
        text: "「この景色を忘れずにいて。苦しいとき、きっと支えになるから」",
      },
    ],
    condition: { months: [6, 9], minTurn: 4 },
    weight: 7,
    maxOccurrences: 1,
    cooldownTurns: 0,
    choices: [
      {
        id: "watch",
        label: "仲間たちと静かに見上げる",
        hint: "調子が上がる、体力 +12、精神経験点 +10",
        outcomes: [
          {
            weight: 1,
            text: "神秘的な赤いリングを胸に焼き付けた。",
            effects: [
              { type: "condition", value: 1 },
              { type: "energy", value: 12 },
              { type: "exp", exp: { mental: 10 } },
            ],
          },
        ],
      },
    ],
  },
  {
    id: "summerZeroGCamp",
    title: "夏季無重力強化合宿",
    kind: "random",
    category: "training",
    speaker: "kirishima",
    location: "zeroGHall",
    time: "morning",
    text: "8月の恒例、三日間の連続無重力強化合宿が始まった！",
    beats: [
      {
        speaker: "kirishima",
        expression: "serious",
        text: "「夏合宿だ！ ここを乗り越えた選手は、秋の試合で別人のように化けるぞ。どの重点コースを選ぶ？」",
      },
    ],
    condition: { months: [8] },
    weight: 10,
    maxOccurrences: 3,
    cooldownTurns: 10,
    choices: [
      {
        id: "physical",
        label: "限界機動コース（身体強化）",
        hint: "身体経験点 +24、体力 -16",
        outcomes: [
          {
            weight: 1,
            text: "壁キックの反復で下半身のバネが劇的に強化された！",
            effects: [
              { type: "exp", exp: { physical: 24 } },
              { type: "energy", value: -16 },
            ],
          },
        ],
      },
      {
        id: "shooting",
        label: "千射練磨コース（射撃強化）",
        hint: "技術経験点 +24、体力 -16",
        outcomes: [
          {
            weight: 1,
            text: "千発の射撃を経て、照準が身体の一部になった！",
            effects: [
              { type: "exp", exp: { technique: 24 } },
              { type: "energy", value: -16 },
            ],
          },
        ],
      },
      {
        id: "tactics",
        label: "実戦戦術コース（戦術・精神強化）",
        hint: "戦術・精神経験点 +14、体力 -10",
        outcomes: [
          {
            weight: 1,
            text: "模擬戦と振り返りを繰り返し、試合の解像度が上がった！",
            effects: [
              { type: "exp", exp: { tactics: 14, mental: 14 } },
              { type: "energy", value: -10 },
            ],
          },
        ],
      },
    ],
  },
  {
    id: "newYearSunrise",
    title: "軌道上の初日の出",
    kind: "random",
    category: "campus",
    location: "observationDeck",
    time: "morning",
    text: "新年。地球の地平線から昇る眩い初日の出を、仲間たちと迎えた。",
    beats: [
      { text: "1月1日。青い地球の縁から、純白の太陽光が展望デッキいっぱいに差し込む。" },
      {
        speaker: "mina",
        expression: "smile",
        text: "「あけましておめでとう！ 今年もいっぱい飛んで、いっぱい勝とうね！」",
      },
      {
        speaker: "ren",
        expression: "smile",
        text: "「今年の目標、もう決めたか？」",
      },
    ],
    condition: { months: [1] },
    weight: 10,
    maxOccurrences: 3,
    cooldownTurns: 10,
    choices: [
      {
        id: "health",
        label: "怪我なく一年を戦い抜く",
        hint: "体力 +20、調子が上がる",
        outcomes: [
          {
            weight: 1,
            text: "清々しい気持ちで新年をスタートできた！",
            effects: [
              { type: "energy", value: 20 },
              { type: "condition", value: 1 },
            ],
          },
        ],
      },
      {
        id: "growth",
        label: "誰よりも強くなる",
        hint: "全経験点 +8",
        outcomes: [
          {
            weight: 1,
            text: "新しい一年の飛躍を太陽に誓った。",
            effects: [{ type: "exp", exp: { technique: 8, physical: 8, tactics: 8, mental: 8 } }],
          },
        ],
      },
    ],
  },
];
