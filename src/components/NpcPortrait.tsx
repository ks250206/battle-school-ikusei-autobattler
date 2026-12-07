import { useId, type JSX } from "react";

export type NpcExpression = "neutral" | "smile" | "serious" | "surprised" | "smirk";

type Character = {
  hair: string;
  highlight: string;
  glint: string;
  skin: string;
  shadow: string;
  iris: string;
  uniform: string;
  uniformShadow: string;
  accent: string;
  back: string;
  fringe: string;
  locks: string;
  shine: string;
  face: string;
};

const CHARACTERS = {
  kirishima: {
    hair: "#253347",
    highlight: "#586b7e",
    glint: "#c6d6db",
    skin: "#dfab81",
    shadow: "#ae765b",
    iris: "#718a87",
    uniform: "#243a51",
    uniformShadow: "#111d30",
    accent: "#f6bf63",
    back: "M26 55 20 43l1-12-5 2 6-12-4 2 9-11 19-8 24 5 8 11-3 18-7 20-8 5Z",
    fringe: "m24 50-4-16 5-12-6 2 9-11 20-8 22 5 8 9-14-3 8 5-14-1-14 5 4-5-14 9-4 16-2 6Z",
    locks: "m23 25 8-10 20-7 15 3-17 1-15 7Zm42-3 8-2-4 20-5 7 1-11Z",
    shine: "m24 36 3-10 8-7-5 10-2 11Zm42-8 5-4-3 13-3 5Z",
    face: "M27 33 35 22l23-4 12 10-2 23-4 10-13 10-9 1-12-12-4-15Z",
  },
  mina: {
    hair: "#914c35",
    highlight: "#c47a45",
    glint: "#ffbd75",
    skin: "#ffcfaa",
    shadow: "#dc9779",
    iris: "#b87938",
    uniform: "#e7f3ee",
    uniformShadow: "#729bb2",
    accent: "#62e1f4",
    back: "M24 63q-10-11-8-32 1-16 15-22 16-10 34-1l9 10q16 0 14 19-6-6-9-5 6 17-5 27l-9 8-2-11-8 12-28 1Z",
    fringe:
      "M24 51q-12-14-4-30Q28 2 48 5q21-2 28 18 3 10-3 22l-5 12-4-9 2-15q-9-5-12-15 0 10 5 16-10-2-15-11 1 8-9 13l2-8-7 10-3 17Z",
    locks: "M20 36Q19 9 42 9 28 14 25 31l-1 12ZM47 9q17-2 22 15-10-11-20-10Zm25 11q16-2 13 11-5-6-10-4Z",
    shine: "M24 24q4-11 15-13-8 5-12 13Zm33-11 5 3 5 7-6-6Z",
    face: "M25 31q3-14 21-16l16 3 8 15-3 20q-3 11-16 18l-6 1Q30 66 27 54l-3-15Z",
  },
  sou: {
    hair: "#25283f",
    highlight: "#505374",
    glint: "#858da9",
    skin: "#ebc4ac",
    shadow: "#bd9287",
    iris: "#4b9e9a",
    uniform: "#243344",
    uniformShadow: "#101b2b",
    accent: "#66f5cc",
    back: "m25 58-7-12 2-12-3-4 6-14L41 4l21 2 12 10 3 13-6-3 2 19-8 17-8 5Z",
    fringe: "m24 52-5-15 3-17 15-13 22-2 13 8 6 14-7-4-1 19-6 11 1-17-4 4 1-16-10 11 4-12-18 18 6-15-13 17 1-11-6 20Z",
    locks: "m21 30 7-13L46 7l11 1-16 7-13 13Zm35-19 6-1 9 5 4 9-10-10Zm-8 8 10-8-7 10-10 9Z",
    shine: "m28 22 9-9 10-3-12 8Zm36-8 4 2 3 5Z",
    face: "m26 32 8-13 22-3 12 9 1 16-4 15-9 10-9 6-8-3-10-13-3-14Z",
  },
  leon: {
    hair: "#c1ccd5",
    highlight: "#ecf2ef",
    glint: "#ffffff",
    skin: "#f4c5a2",
    shadow: "#cc9178",
    iris: "#c58a28",
    uniform: "#9c3343",
    uniformShadow: "#4d2436",
    accent: "#f7ca66",
    back: "m25 55-8-18 3-10-7 1 9-12 13-9 12 1 6-6 14 6 11 12-5 1 6 13-5-1-9 23-7 4Z",
    fringe:
      "m24 51-4-14 1-11-7 2 12-14 16-7 6 3 8-7 13 5 9 12-13-5 11 11-8-2 3 13-7-9-4-10-10 10 2-7-16 14 4-10-11 11-3 14Z",
    locks: "m20 24 10-11 13-4-10 7Zm17 2L53 8l9-2-8 8Zm21-16 8-1 9 9-11-5Z",
    shine: "m25 21 7-7 6-1-8 5Zm19 0L55 9l4-1-8 9Z",
    face: "m26 32 9-12 20-4 13 8 2 14-4 17-12 13-8 4-11-6-8-13Z",
  },
  ren: {
    hair: "#a8492d",
    highlight: "#e88340",
    glint: "#ffb561",
    skin: "#edb184",
    shadow: "#bf805f",
    iris: "#608d87",
    uniform: "#476474",
    uniformShadow: "#233646",
    accent: "#ffc363",
    back: "m25 59-8-12 3-5-7-4 5-8-5-3 8-8-2-7 12 1 8-10 7 4 14-5 2 7 12 2-2 5 9 8-8 3 3 9-6 2-2 16-9 6Z",
    fringe:
      "m24 51-5-11 3-7-7 4 6-14-7 2 8-12 10 1 6-9 8 4 12-6 5 8 9-1-1 7 9 6-10 1 4 9-9-4-1 12-5-12-6 9 1-10-13 10 2-8-12 12 1-8-6 17Z",
    locks: "m19 23 8-8 6 1 5-7 4 1-6 10-7-1Zm26-9 11-8 3 4-8 8Zm18-1 7 0-2 5-8 2Z",
    shine: "m27 16 6 1-5 3-4 0Zm25-5 5-3 1 2-6 4Z",
    face: "m26 31 10-11 20-4 13 10-1 23-5 12-13 10-7 1-11-9-7-13Z",
  },
  haruka: {
    hair: "#30314f",
    highlight: "#555479",
    glint: "#9090b5",
    skin: "#f5ceb6",
    shadow: "#c99890",
    iris: "#7779a5",
    uniform: "#f4f1df",
    uniformShadow: "#8b9aad",
    accent: "#f6d978",
    back: "M10 96q13-16 10-44-6-31 9-41 16-12 34-3 15 7 14 33-1 27 15 47L80 82l4 14-25-9-26 8-11-6Z",
    fringe:
      "M24 58q-10-20-4-37Q29 2 49 5q21-1 27 22 2 18-4 34l-4-6 1 17-7-15 3-22q-11-9-14-18-4 11-16 17l4-8-9 13-1 20-3-8Z",
    locks: "M20 37q-2-23 21-29-12 9-15 22l-3 13Zm34-28q17 3 19 21-7-14-16-16Zm17 39q1 23 9 36l-7-8-5-15Z",
    shine: "M25 25q5-10 13-13l-9 10Zm35-10q8 4 10 11l-6-7Z",
    face: "M25 33q3-15 18-17l18 2 9 13-3 22q-3 10-14 17l-6 3-9-5-9-10-4-15Z",
  },
} satisfies Record<string, Character>;

type NpcId = keyof typeof CHARACTERS;
const isNpcId = (id: string): id is NpcId => Object.hasOwn(CHARACTERS, id);

function UniformDetails({ npc }: { npc: NpcId }) {
  switch (npc) {
    case "kirishima":
      return (
        <g>
          <path d="m26 70 9-6 9 16-9 7Zm39-6 8 8-12 15-6-8Z" fill="#354d60" stroke="#132333" />
          <path d="m12 79 12-6 2 3-12 6Zm4 4 12-6 2 3-12 6Zm54-10 12 6-2 3-12-6Z" fill="#f5c575" />
          <path d="m39 96 2-12 9-4 9 2 3 14" fill="#172739" />
          <path d="M49 82v14" stroke="#678393" />
        </g>
      );
    case "mina":
      return (
        <g>
          <path d="m28 71 8-5 13 13 13-13 8 6-20 18Z" fill="#4c90ac" />
          <path d="m31 70 18 15 17-15" fill="none" stroke="#b7f5ff" strokeWidth="2" />
          <path d="m44 86 5-4 5 4-3 8h-5Z" fill="#56c8dc" />
          <path d="m9 87 15-11-2 7-16 10Zm72-8 9 9-13-4Z" fill="#73afc6" />
        </g>
      );
    case "sou":
      return (
        <g>
          <path d="m24 74 2-14 12 3 8 14 16-16 10-1-1 16-19 17-12-5Z" fill="#22394a" stroke="#101f2c" strokeWidth="2" />
          <path d="m27 63 9 2 5 8m24-10 4-1-1 8-11 10" stroke="#68d7c4" fill="none" />
          <path d="m41 96 3-12 24-17-2 9-17 14-1 6Z" fill="#47606c" />
        </g>
      );
    case "leon":
      return (
        <g>
          <path
            d="m24 70 4-11 13 5 7 14 12-15 10-5 3 14-16 13-13 5Z"
            fill="#70293c"
            stroke="#efbf63"
            strokeWidth="1.8"
          />
          <path d="m7 83 14-12 10-2-4 8-15 6Zm63-13 9 2 10 9-14-4Z" fill="#ecbf70" />
          <path d="m33 89 11 3 25-19-3 8-21 15h-8Z" fill="#eabf75" />
        </g>
      );
    case "ren":
      return (
        <g>
          <path d="m31 66 10 7 7 11 11-13 7-5-3 30H30Z" fill="#25333e" />
          <path d="m22 71 9-5 8 30H21Zm42-4 9 4 7 25H61Z" fill="#a57046" stroke="#583d32" />
          <path d="m20 83 15-3 2 8-16 4Zm45-6 10 3 1 8-12-3Z" fill="#c1935a" stroke="#634b35" />
          <path d="m68 77 5 2-1 6-5-1Z" fill="#ffc363" />
          <path d="m71 79-2 2 2 1-2 1" fill="none" stroke="#624121" />
        </g>
      );
    case "haruka":
      return (
        <g>
          <path d="m28 70 9-6 9 12 13-1 5-12 7 6-12 17-12 5Z" fill="#d7dcd7" stroke="#929dac" />
          <path d="m32 69 16 17 10-3 10-14m-19 18-1 9" fill="none" stroke="#c39a4a" strokeWidth="2" />
          <path d="m10 80 13-9 9-1-2 4-14 8Zm61-10 10 3 7 7-13-5Z" fill="#e5c476" />
          <path
            d="m67 81 1.5 3.7 4 .4-3 2.5 1 3.8-3.5-2.1-3.5 2.1 1-3.8-3-2.5 4-.4Z"
            fill="#e9be61"
            stroke="#9b7843"
            strokeWidth=".8"
          />
        </g>
      );
  }
}

const FEATURES = {
  neutral: { eye: "M-6 .6Q-1-4.2 5-.2Q1 4.5-6 .6Z", brow: "M-6-5q5-2.8 11-.5", mouth: "M42 59q5 1.8 10-.4" },
  smile: { eye: "M-6 1Q-.8-6 5 .5Q0-2.7-6 1Z", brow: "M-6-5q4.5-4 11-2", mouth: "M41 57.5q6 3.2 13-1-5 9-13 1Z" },
  serious: { eye: "M-6-.6Q0-2.1 5 .7Q0 3.9-6-.6Z", brow: "M-6-5.7q5 0 11 3.3", mouth: "m42 60 7-1.6 3 .5" },
  surprised: {
    eye: "M-6 1Q-2-7 4-2Q8 4-1 4.6Q-4 4.3-6 1Z",
    brow: "M-6-7.5q4-5 11-2",
    mouth: "M45 60q.5-4 4-3.3 3.6 1 2 5.7-4 4.5-6-2.4Z",
  },
  smirk: { eye: "M-6 .5Q-1-3.2 5 .1Q1 3.5-6 .5Z", brow: "M-6-5q6-2 11 .3", mouth: "M41.8 59.5q6.6 2.5 12.2-3.2" },
} as const;

function Face({ npc, expression, look }: { npc: NpcId; expression: NpcExpression; look: Character }) {
  const { eye, brow, mouth } = FEATURES[expression];
  const open = expression === "surprised" || expression === "smile";
  return (
    <g>
      {[false, true].map((right) => (
        <g key={String(right)} transform={right ? "translate(58 44.5) scale(-.94 1)" : "translate(37.3 45.5)"}>
          <path d={eye} fill={expression === "smile" ? "#533d3c" : "#fff4e4"} />
          {expression !== "smile" && (
            <g transform={expression === "serious" || expression === "smirk" ? "scale(1 .71)" : undefined}>
              <ellipse cx=".4" cy=".4" rx="2.6" ry="2.8" fill={look.iris} />
              <ellipse cx=".3" cy=".1" rx="1.2" ry="2" fill="#29313b" />
              <circle cx={right ? 1.3 : -0.6} cy="-.9" r=".84" fill="#fff8e9" />
            </g>
          )}
          <path
            d={eye.split("Q")[0] + "Q" + eye.split("Q")[1]}
            fill="none"
            stroke="#443a40"
            strokeWidth="1.45"
            strokeLinecap="round"
          />
          <path
            d={brow}
            transform={expression === "smirk" && right ? "rotate(8) translate(0 -2.4)" : undefined}
            fill="none"
            stroke={npc === "leon" ? "#9b806f" : "#534049"}
            strokeWidth={npc === "kirishima" ? 2.7 : 1.75}
            strokeLinecap="round"
          />
        </g>
      ))}
      <path d="m48 46-2.6 7.6 3.8 1.4" fill="none" stroke={look.shadow} strokeWidth="1.3" strokeLinejoin="round" />
      <path d={mouth} fill={open ? "#935556" : "none"} stroke="#794e4a" strokeWidth="1.3" strokeLinecap="round" />
      {expression === "smile" && <path d="m43 58.7 4.5 1 4.5-1.9" fill="none" stroke="#fff1d8" strokeWidth="1.2" />}
      {npc === "kirishima" && (
        <path
          d="m31 34 5 8m-.2 4.8 2 2.4m16.6 4.9 4.2-1.2m-25.8 0 3.6 1.6"
          stroke="#956e5d"
          fill="none"
          strokeWidth="1.1"
        />
      )}
      {npc === "ren" && <path d="M31 52h1m3 1h1m21-2h1m3-1h1" stroke="#9d6a52" strokeWidth="1.6" />}
    </g>
  );
}

function Headgear({ npc, expression }: { npc: NpcId; expression: NpcExpression }) {
  switch (npc) {
    case "mina":
      return (
        <g>
          <path d="M21 39q-3-20 12-28" stroke="#465264" strokeWidth="3" fill="none" />
          <path d="m20 38 6-1 2 4-1 10-6 2-3-5Z" fill="#25475d" stroke="#b9ecf0" />
          <path d="m22 41 2 0 .2 7-2.4.5Z" fill="#86f6ff" />
          <path d="M23 51q3 9 15 9" stroke="#264356" strokeWidth="2" fill="none" />
          <rect x="35" y="58.4" width="6" height="2.8" rx="1.3" fill="#65d9ed" />
        </g>
      );
    case "sou":
      return (
        <g>
          <path
            d="m47 40 2 10 10 2 8-6 1-8Z"
            fill="#65ffe1"
            fillOpacity={expression === "serious" ? 0.4 : 0.19}
            stroke="#63e2d2"
            strokeWidth="1.4"
          />
          <path d="m47 41-5 1m25-2 6-3M51 42l3-.5M60 48l3-2m-6 3 2-.4" fill="none" stroke="#b4fff0" strokeWidth="1.2" />
        </g>
      );
    case "ren":
      return (
        <g transform="rotate(-8 47 25)">
          <path d="m20 26 9-5 34-.4 10 5-1 4-10-3H29l-8 5Z" fill="#544132" stroke="#412f2d" />
          {[29, 49].map((x) => (
            <g key={x} transform={`translate(${x} 18)`}>
              <path d="m0 3 3-3h11l2 3-2 8-4 3H4l-4-3Z" fill="#594336" stroke="#e2ad67" strokeWidth="1.6" />
              <path d="m3 4 2-1h8l-1.5 6-2.5 2H5l-2-2Z" fill="#f5ae4f" />
              <path d="m4 8 4-5h3l-5 6Z" fill="#ffdd88" />
            </g>
          ))}
          <path d="m44 23 5-1.3" stroke="#e2ad67" strokeWidth="2" />
        </g>
      );
    case "haruka":
      return <path d="m66 21 4 7m-2-9 4 7" fill="none" stroke="#e2c882" strokeWidth="1.4" />;
    default:
      return null;
  }
}

export function NpcPortrait({
  npcId,
  expression = "neutral",
  size = 84,
  className,
}: {
  npcId: string;
  expression?: NpcExpression;
  size?: number;
  className?: string;
}): JSX.Element {
  const id = useId();
  const paint = (name: string) => `url(#${id}-${name})`;
  const npc = isNpcId(npcId) ? npcId : undefined;
  const look = npc && CHARACTERS[npc];
  const accent = look?.accent ?? "#8db8cb";
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 96 96"
      aria-hidden="true"
      className={`shrink-0 rounded-lg ${className ?? ""}`}
    >
      <defs>
        <linearGradient id={`${id}-back`} x1=".04" x2=".96" y2="1">
          <stop stopColor="#0a1625" />
          <stop offset=".58" stopColor={look?.uniformShadow ?? "#263e51"} />
          <stop offset="1" stopColor="#0b1524" />
        </linearGradient>
        <radialGradient id={`${id}-light`} cx=".35" cy=".4" r=".7">
          <stop stopColor={accent} stopOpacity=".32" />
          <stop offset="1" stopColor={accent} stopOpacity="0" />
        </radialGradient>
        {look && (
          <>
            <linearGradient id={`${id}-coat`} x1=".22" x2=".9" y2=".8">
              <stop stopColor={look.uniform} />
              <stop offset=".53" stopColor={look.uniform} />
              <stop offset="1" stopColor={look.uniformShadow} />
            </linearGradient>
            <linearGradient id={`${id}-skin`} x1=".22" x2=".93" y2=".58">
              <stop stopColor={look.skin} />
              <stop offset=".64" stopColor={look.skin} />
              <stop offset="1" stopColor={look.shadow} />
            </linearGradient>
          </>
        )}
      </defs>
      <rect width="96" height="96" fill={paint("back")} />
      <rect width="96" height="96" fill={paint("light")} />
      <g stroke={accent} fill="none">
        <path d="M-8 70 45-8m18 2L-3 87M72 99l27-42" strokeWidth="4" opacity=".11" />
        <path d="M9 52a38 38 0 0 1 70-21M6 16V7h10m72 73v9h-9" opacity=".48" />
      </g>
      {npc && look ? (
        <>
          <path d={look.back} fill={look.hair} stroke="#192233" strokeWidth="1.7" strokeLinejoin="round" />
          <path d="M37 56h20l3 13 10 6-10 11-16 1-15-12 9-8Z" fill={look.shadow} stroke="#604b4d" strokeWidth="1.4" />
          <path d="m45 68 11-6 2 6-3 8-9 1Z" fill={look.skin} />
          <path
            d="m0 98 6-15 8-6 21-9 12 12 9-2 6-10 18 7 10 7 7 16Z"
            fill={paint("coat")}
            stroke="#172335"
            strokeWidth="1.8"
          />
          <UniformDetails npc={npc} />
          <path
            d="m28 42-6-3-2 6 4 9 6 1m36-15 6-3 2 5-3 9-6 2"
            fill={look.shadow}
            stroke="#805c56"
            strokeWidth="1.3"
          />
          <path d={look.face} fill={paint("skin")} stroke="#765754" strokeWidth="1.5" strokeLinejoin="round" />
          <path d="m27 38 5-9 13-6 13-3 7 6-10-2-12 7-10 3-5 11Z" fill={look.shadow} opacity=".58" />
          <Face npc={npc} expression={expression} look={look} />
          <path d={look.fringe} fill={look.hair} stroke="#232737" strokeWidth="1.45" strokeLinejoin="round" />
          <path d={look.locks} fill={look.highlight} />
          <path d={look.shine} fill={look.glint} />
          <Headgear npc={npc} expression={expression} />
        </>
      ) : (
        <g>
          <path
            d="M8 96v-8l9-10 19-9 1-5-10-12-2-18 5-15 11-6 16 1 11 8 3 14-4 18-9 10 1 5 20 8 9 12v7Z"
            fill="#274255"
            stroke="#81aab8"
            strokeWidth="1.8"
          />
          <path d="m26 33 8-6 25-1 9 6-3 13-11 6-20-4-7-6Z" fill="#132b3a" />
          <path d="m33 35 26-2 5 1-7 2-24 1Z" fill="#a9e6ed" />
          <path d="m19 78 15-7 13 10 14-10 14 7-12 7-16 5-17-5Z" fill="#3f6375" />
        </g>
      )}
    </svg>
  );
}

const SHIELDS = [
  "m32 3 24 9v20c0 12-14 22-24 29C22 54 8 44 8 32V12Z",
  "m32 3 24 13v26L32 61 8 42V16Z",
  "M7 9h50l-3 31-22 21L10 40Z",
];

const INSIGNIA = [
  "m32 11 11 14-11-5-11 5Z",
  "m17 15 11 4 4 7-10-4Zm30 0-5 7-10 4 4-7Z",
  "m32 9 3.5 6 7 1-5 4.5 1 6-6.5-3-6.5 3 1-6-5-4.5 7-1Z",
];

export function SchoolEmblem({
  short,
  team,
  size = 44,
  className,
}: {
  short: string;
  team: "blue" | "red";
  size?: number;
  className?: string;
}): JSX.Element {
  const id = useId();
  const hash = Array.from(short).reduce((value, ch) => (Math.imul(value, 31) + ch.charCodeAt(0)) >>> 0, 7);
  const shield = SHIELDS[hash % SHIELDS.length];
  const blue = team === "blue";
  const color = blue ? "#38bdf8" : "#fb923c";
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-label={short} className={className}>
      <defs>
        <linearGradient id={`${id}-enamel`} x2=".7" y2="1">
          <stop stopColor={blue ? "#205675" : "#73452f"} />
          <stop offset=".5" stopColor="#192b40" />
          <stop offset="1" stopColor="#0b1422" />
        </linearGradient>
      </defs>
      <path d={shield} fill={`url(#${id}-enamel)`} stroke={color} strokeWidth="2.6" strokeLinejoin="round" />
      <path
        d={shield}
        transform="translate(4.5 4.5) scale(.86)"
        fill="none"
        stroke={color}
        opacity=".48"
        strokeWidth="1.4"
      />
      <path d={INSIGNIA[Math.floor(hash / 3) % INSIGNIA.length]} fill={color} />
      <path d="m6 27 6-2h40l6 2-2 15-7 2H15l-7-2Z" fill="#101e30" stroke={color} strokeWidth="1.2" />
      <text
        x="32"
        y="39.5"
        fill="#f1f5f9"
        textAnchor="middle"
        fontFamily="system-ui, sans-serif"
        fontWeight="800"
        fontSize={short.length > 4 ? 12 : 15}
        textLength={short.length > 3 ? 38 : undefined}
        lengthAdjust="spacingAndGlyphs"
      >
        {short}
      </text>
      <path d="m24 47 8 4 8-4-8 8Z" fill={color} />
    </svg>
  );
}
