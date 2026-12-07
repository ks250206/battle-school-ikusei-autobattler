import { useId, type JSX } from "react";

export type SceneLocation =
  | "zeroGHall"
  | "shootingRange"
  | "observationDeck"
  | "cafeteria"
  | "tacticsRoom"
  | "corridor"
  | "lockerRoom"
  | "auditorium"
  | "infirmary"
  | "workshop";
export type SceneTime = "morning" | "afternoon" | "evening" | "night";

export const LOCATION_LABELS: Readonly<Record<SceneLocation, string>> = {
  zeroGHall: "無重力ホール",
  shootingRange: "射撃訓練場",
  observationDeck: "展望デッキ",
  cafeteria: "アカデミー食堂",
  tacticsRoom: "戦術研究室",
  corridor: "軌道回廊",
  lockerRoom: "ロッカールーム",
  auditorium: "講堂",
  infirmary: "医務室",
  workshop: "工学科ワークショップ",
};

const DAYLIGHT = {
  morning: { zenith: "#183450", horizon: "#98cbd3", light: "#ffe2a0", haze: "#578fab", stars: 0.46 },
  afternoon: { zenith: "#101e3d", horizon: "#2e7089", light: "#9ce8f2", haze: "#367f9d", stars: 0.67 },
  evening: { zenith: "#292644", horizon: "#c47a67", light: "#ffb97e", haze: "#9a697f", stars: 0.74 },
  night: { zenith: "#040a1e", horizon: "#253659", light: "#a7beff", haze: "#3b4970", stars: 1 },
} as const;

// Fixed station coordinates keep the view stable when the scene time changes.
const STARS = Array.from({ length: 82 }, (_, i) => ({
  x: (i * 139 + i * i * 13 + 17) % 641,
  y: (i * 47 + i * i * 5 + 11) % 137,
  r: i % 9 === 0 ? 1.1 : 0.55,
}));

type Materials = { paint: (name: string) => string; light: string };

function PerspectiveFloor({
  paint,
  light,
  horizon = 102,
  center = 320,
}: Materials & { horizon?: number; center?: number }) {
  return (
    <g>
      <path d={`M0 ${horizon}h640v${180 - horizon}H0Z`} fill={paint("floor")} />
      <g fill="none" stroke={light} strokeWidth=".85" opacity=".32">
        {[-440, -250, -60, 130, 320, 510, 700, 890, 1080].map((x) => (
          <path key={x} d={`M${center} ${horizon - 16} ${x} 180`} />
        ))}
        {[0.05, 0.13, 0.25, 0.45, 0.71, 1].map((f) => (
          <path key={f} d={`M0 ${horizon + (180 - horizon) * f}h640`} />
        ))}
      </g>
    </g>
  );
}

function Block({ x, y, scale = 1 }: { x: number; y: number; scale?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`} strokeLinejoin="round">
      <path d="m0-17 23 9-9 23-23-10Z" fill="#324b62" stroke="#8aabbb" />
      <path d="m0-17 16-7 23 9-16 7Z" fill="#7793a3" stroke="#a0b9c4" />
      <path d="m23-8 16-7-9 24-16 6Z" fill="#1d3047" stroke="#66879a" />
      <path d="m0-12 16 6-6 15-14-6Z" fill="#264058" stroke="#516d81" />
      <path d="m3-15 8 3-2 3-7-3Zm18 11 5-2-3 8-5 2Z" fill="#a3f2ee" />
    </g>
  );
}

function ZeroGHall({ paint, light }: Materials) {
  return (
    <g>
      <path d="M0 0h640v17L486 48H151L0 20Z" fill={paint("beam")} />
      <path d="m0 5 155 33h330L640 4M0 18l151 27h335l154-28" fill="none" stroke={light} strokeWidth="2" opacity=".64" />
      {[40, 103, 166, 229, 292, 355, 418, 481, 544, 607].map((x) => (
        <path key={x} d={`M${x} 0 ${190 + x * 0.4} 44`} stroke="#111f30" strokeWidth="4" />
      ))}
      <path d="M0 24 145 51v52L0 139Zm640 0L498 51v52l142 36Z" fill={paint("panel")} />
      {[0, 1, 2, 3, 4].map((i) => (
        <g key={i} transform={`translate(${i * 29} ${i * 5.3})`}>
          <path d={`M0 23v${105 - i * 14}m20-99v${88 - i * 14}`} stroke="#6d8699" opacity=".58" />
        </g>
      ))}
      <path d="M0 98 145 88m353 0 142 14M143 53h355" stroke={light} opacity=".65" />
      <PerspectiveFloor paint={paint} light={light} horizon={103} />
      <ellipse cx="325" cy="131" rx="100" ry="14" fill="none" stroke={light} opacity=".47" />
      <ellipse cx="325" cy="131" rx="24" ry="3.5" fill="none" stroke={light} opacity=".52" />
      {[
        { x: 140, c: "#38bdf8" },
        { x: 437, c: "#fb923c" },
      ].map(({ x, c }) => (
        <g key={x} transform={`translate(${x} 56)`}>
          <path d="M0 55V12L10 0h39l12 11v44" fill="none" stroke="#17293c" strokeWidth="10" />
          <path d="M0 55V12L10 0h39l12 11v44" fill="none" stroke={c} strokeWidth="4" filter={paint("glow")} />
          <path d="m7 51 0-35 7-8h31l8 8v35" fill="none" stroke={c} opacity=".55" />
          <path d="m-5 59 64-1 10 3-86 1Z" fill={c} opacity=".35" />
        </g>
      ))}
      <Block x={79} y={66} scale={1.25} />
      <Block x={254} y={87} scale={0.5} />
      <Block x={361} y={57} scale={0.64} />
      <Block x={536} y={89} scale={0.97} />
      <path d="M-5 147 131 115m383 0 135 35" stroke="#101f31" strokeWidth="10" />
      <path d="m0 145 129-31m386 0 125 32" stroke={light} strokeWidth="1.6" />
    </g>
  );
}

function ShootingRange({ paint, light }: Materials) {
  return (
    <g>
      <path d="M0 0h640v32l-84 22H82L0 29Z" fill={paint("beam")} />
      <path d="M0 7h640M62 15h518" stroke="#587488" />
      {[76, 237, 400].map((x, i) => (
        <g key={x} transform={`translate(${x} 31)`}>
          <path d="m-21 0 16 9h120l15-9 5 91H-26Z" fill={paint("panel")} stroke="#537083" strokeWidth="2" />
          <path d="m1 15 10 8h89l11-8-4 58-9 8H11L3 74Z" fill="#0b1c2e" stroke="#58798b" />
          {[29, 39, 49, 59, 69].map((y) => (
            <path key={y} d={`M7 ${y}h96`} stroke="#7995a2" opacity=".24" />
          ))}
          <path d="M15 12h79" stroke={light} strokeWidth="2.6" />
          <g transform="translate(56 49)" fill="none" stroke={i === 1 ? "#ffa870" : "#6be9f7"}>
            <circle r="21" strokeDasharray="17 3 7 2" />
            <circle r="15.5" strokeWidth="1.7" filter={paint("glow")} />
            <circle r="7" />
            <path d="M-26 0h13m26 0h13M0-25v12m0 26v13" strokeWidth="1.5" />
            <circle r="2" fill={i === 1 ? "#ffc276" : "#b9faff"} />
          </g>
        </g>
      ))}
      <path d="M0 35 40 50l-5 53L0 124Zm640 0-40 15 5 53 35 21Z" fill="#152537" />
      <path d="M0 126 79 115h448l113 12v53H0Z" fill={paint("floor")} />
      {[0, 1, 2, 3].map((i) => (
        <g key={i}>
          <path
            d={`m${-108 + i * 232} 180 ${182 - i * 44} -68h10l${-141 + i * 31} 68Z`}
            fill="#1a3041"
            stroke="#587487"
          />
          <path d={`M${-95 + i * 230} 180 ${78 + i * 187} 114`} stroke={light} strokeWidth="1.5" />
        </g>
      ))}
      <path
        d="M147 170Q234 122 291 83"
        fill="none"
        stroke="#ffad73"
        opacity=".5"
        strokeWidth="2"
        strokeDasharray="10 6 3 7"
      />
      <path d="m241 115 48-30-40 29Z" fill="#ffbd8b" filter={paint("glow")} />
      <circle cx="292" cy="82" r="2.7" fill="#fff0cd" />
      <path
        d="M0 158h65l17 8h113l18 14H0Zm640-6h-46l-18 9H470l-24 19h194Z"
        fill="#0b1727"
        stroke="#4d687c"
        strokeWidth="2"
      />
    </g>
  );
}

const LIMB = "M-15 172Q132 49 325 49q183-4 325 90v52H-15Z";

function ObservationDeck({ paint, light }: Materials) {
  return (
    <g>
      <path d={LIMB} fill={paint("earth")} stroke={light} strokeWidth="6" filter={paint("glow")} />
      <path d={LIMB} fill={paint("earth")} stroke="#c7f7ff" strokeWidth="1.5" />
      <g fill="#b7e5ed" opacity=".67">
        <path d="M33 148q53-47 110-64l-13 8-22 9 5 2 41-15-15 10-27 11-17 2-14 8 13-3-16 10-19 3Zm105-54 26-13 30-9 19-2-31 10-15 9-19 4Z" />
        <path d="m226 66 22-7 35-5 21 1-23 3-3 3-30 4-9 4Zm57 19 24-8 35-3 22 2 21-3 20 3-24 3-26-1-24 6-25 1-22 6Z" />
        <path d="m361 56 31-1 44 8 14 5-27-2-24-6-19 2Zm68 27 29 1 21 6 22 2 24 10-30-4-13-5-26-2Zm42 26 20 3 24 10 25 4 29 15-26-8-21-2-32-15Z" />
      </g>
      <g fill="none" stroke="#dffaff" opacity=".57">
        <path d="M69 122q60-45 127-52m123-17q31-2 58 1m-148 27q29-9 57-10m134 4q53 5 101 22" />
        <path d="M0 154Q130 47 322 46t318 84" strokeWidth="1.3" />
      </g>
      <path d="M0 0h640v43Q494 5 321 9 130 7 0 51Z" fill={paint("beam")} />
      <path d="M0 46Q140 4 320 6t320 33" fill="none" stroke="#a1b8c4" strokeWidth="2" />
      <path d="M72 21h11L63 143l-15 4Zm457-4h10l36 122-15-3Z" fill={paint("beam")} stroke="#586e81" strokeWidth="1.3" />
      <path d="M0 0h14l-3 115 22 25-33 12Zm640 0h-12v105l-20 29 32 9Z" fill="#142333" />
      <path d="M0 142q302-35 640-9v47H0Z" fill={paint("floor")} />
      <path d="M0 145q326-37 640-9m-640 13q320-35 640-9" stroke="#8aadb9" fill="none" opacity=".58" />
      <path d="M0 127q307-35 640-9" stroke="#0a1522" fill="none" strokeWidth="5" />
      <path d="M0 124q307-35 640-9" stroke={light} fill="none" strokeWidth="1.4" />
      {[36, 142, 264, 396, 511, 611].map((x, i) => (
        <path key={x} d={`M${x} ${[123, 115, 110, 109, 111, 116][i]}v19`} stroke="#182738" strokeWidth="4" />
      ))}
    </g>
  );
}

function Cafeteria({ paint, light }: Materials) {
  return (
    <g>
      <path
        d="M0 0h640v131H0Zm81 70H483C448 18 374 3 287 5 185 5 114 25 81 70Z"
        fill={paint("panel")}
        fillRule="evenodd"
      />
      <g fill="none" stroke="#536572" strokeWidth="3">
        <path d="M80 70Q119 5 281 4t202 66ZM140 70Q162 19 241 7m-36 63q8-43 52-64m54 64q-2-39-26-65m88 65q-12-47-66-64m126 64q-20-44-89-59" />
        <path d="M104 46q174-27 354-1" strokeWidth="1.8" />
      </g>
      <path d="M69 75h426" stroke={light} strokeWidth="4" />
      <path d="M0 90h640v38H0Z" fill="#52464a" />
      <path d="M0 94h640" stroke="#c28c68" strokeWidth="3" />
      <path d="M0 101h180l20 9h149v19H0Z" fill="#344455" stroke="#b09279" />
      <path d="M467 77h144v42H461Z" fill="#1a2b37" stroke="#887767" strokeWidth="2" />
      {[482, 504, 526, 548, 570, 592].map((x) => (
        <g key={x}>
          <path d={`M${x} 85h12v17h-12Z`} fill="#657369" />
          <path d={`M${x + 2} 88h8m-8 3h5`} stroke="#ffd598" strokeWidth="1.5" />
        </g>
      ))}
      <path d="m494 31 104 3v31l-104-2Z" stroke="#75c4ca" strokeWidth="2" fill="#163345" />
      <path d="m500 38 21 1v15l-21-1Z" fill="#36717a" />
      <path
        d="M503 47h13q-1 6-7 5Zm1-2q-2-2 1-4m4 4q-1-2 1-4m19-2 29 1m-29 4 49 2m-49 3 30 1"
        fill="none"
        stroke="#8cf0e5"
        strokeWidth="1.4"
      />
      <path d="M473 119h155v11H463Z" fill="#956c56" stroke="#e8b787" />
      <path d="M0 131h640v49H0Z" fill={paint("floor")} />
      {[
        { x: 72, y: 127, s: 0.7 },
        { x: 287, y: 122, s: 0.6 },
        { x: 452, y: 140, s: 0.85 },
        { x: 147, y: 158, s: 1.2 },
      ].map(({ x, y, s }) => (
        <g key={x} transform={`translate(${x} ${y}) scale(${s})`}>
          <ellipse cy="21" rx="47" ry="4" fill="#0b1825" opacity=".7" />
          <path d="m-10 2 4 11h10l6-11Z" fill="#59727b" />
          <ellipse cy="13" rx="6" ry="1.6" fill="#92e7da" filter={paint("glow")} />
          <ellipse cy="1" rx="44" ry="7" fill="#73584b" stroke="#c49571" />
          <ellipse rx="44" ry="5" fill="#d6ab83" />
          <ellipse cx="9" cy="-2" rx="5" ry="1.4" fill="#9e7962" />
          <path d="m7-8 5 .3-.5 5.5H8Z" fill="#ece3cb" />
          <path d="m-48 4-11 1-3 8 13 2 8-5m87-7 12 1 3 8-14 2-8-5" fill="#786452" stroke="#bf9975" />
        </g>
      ))}
      {[37, 379, 450].map((x, i) => (
        <g transform={`translate(${x} 0)`} key={x}>
          <path d={`M0 0v${[53, 32, 43][i]}`} stroke="#23323c" strokeWidth="2" />
          <g transform={`translate(0 ${[53, 32, 43][i]})`}>
            <path d="m-11 0 6-6h10l6 6Z" fill="#59554e" />
            <ellipse rx="10" ry="2" fill="#ffdfa2" filter={paint("glow")} />
          </g>
        </g>
      ))}
    </g>
  );
}

function TacticsRoom({ paint, light }: Materials) {
  return (
    <g>
      <path d="M0 0h640v180H0Zm98 19v12h186V19Zm276 0v12h173V19Z" fill={paint("panel")} fillRule="evenodd" />
      <path d="M0 13h640M77 41h488l25 23v65M69 43 38 67v55" fill="none" stroke="#43596e" strokeWidth="2" />
      {[
        { x: 53, y: 61, w: 93 },
        { x: 470, y: 56, w: 114 },
      ].map(({ x, y, w }) => (
        <g key={x} transform={`translate(${x} ${y})`}>
          <path d={`m0 4 6-5h${w - 6}v44l-6 5H0Z`} fill="#10283a" stroke="#507589" />
          <g stroke="#65dccc" fill="none">
            <path d={`M6 6h${w * 0.55}m5 0h7`} strokeWidth="1.7" />
            <path d="m8 33 8-10 8 4 9-13 8 14 9-6 8 2 12-12" />
            <path d="M8 39h58m-58-8h54m-54-10h54" opacity=".22" />
          </g>
        </g>
      ))}
      <path d="M0 133h640v47H0Z" fill={paint("floor")} />
      <path d="m173 127 126-29 146 24-124 44Z" fill="#31465b" stroke="#6a8898" strokeWidth="2" />
      <path d="m173 127 148 34 124-39-5 11-117 43-145-36Z" fill="#132536" stroke="#4a697c" />
      <path d="m218 144 19 4-4 32h-10Zm164 8 15-7-2 35h-8Z" fill="#182e40" />
      <path d="m190 128 106-24 129 19-104 33Z" fill="#224653" stroke="#7df1da" />
      <path d="m204 125 15-61 90-17 96 16 10 60-95 26Z" fill="#4cf3db" opacity=".055" />
      <g stroke="#7de8d9" fill="none" strokeLinejoin="round">
        <path
          d="m218 71 85-20 97 17-83 24Zm0 0v46l99 26 83-29V68m-97-17v46l97 17m-182 3 85-20m14-5v51"
          strokeWidth="1.6"
          filter={paint("glow")}
        />
        {[0.25, 0.5, 0.75].map((f) => (
          <g key={f} opacity=".5">
            <path d={`m${218 + 85 * f} ${117 - 20 * f} 99 25m${218 + 99 * f} ${117 + 26 * f} 85-22`} />
          </g>
        ))}
        <path d="m232 112 0-15 9-3 8 3v14m121-6V90l9-3 7 3v12" strokeWidth="1.8" />
      </g>
      <path d="M241 111Q294 37 372 98" fill="none" stroke="#ffae6e" strokeWidth="1.8" strokeDasharray="6 3" />
      <path d="M258 120q49-37 102-17" fill="none" stroke="#79e8ff" strokeWidth="1.6" />
      {[
        [241, 111],
        [274, 114],
        [320, 101],
        [372, 98],
      ].map(([x, y], i) => (
        <g key={x}>
          <ellipse cx={x} cy={y + 5} rx="5" ry="1.6" fill={light} opacity=".36" />
          <path d={`m${x} ${y - 4} 4 4-4 4-4-4Z`} fill={i === 0 || i === 3 ? "#ffc17f" : "#adfcff"} />
        </g>
      ))}
    </g>
  );
}

function Corridor({ paint, light }: Materials) {
  // Each cross-section projects toward the same point, including the window rebates.
  const section = (depth: number, x: number, y: number) => `${378 + x * depth},${85 + y * depth}`;
  const ribs = [1.35, 0.82, 0.51, 0.32, 0.2, 0.125];

  return (
    <g>
      <path d="M0 0h640v55l-223 23h-88L0 35Z" fill={paint("beam")} />
      <PerspectiveFloor paint={paint} light={light} horizon={91} center={378} />
      {ribs.slice(1).map((far, i) => {
        const near = ribs[i];
        const frame = (depth: number) =>
          [
            [-340, 55],
            [-340, -43],
            [-284, -74],
            [272, -74],
            [295, -43],
            [295, 55],
            [259, 77],
            [-293, 77],
          ]
            .map(([x, y]) => section(depth, x, y))
            .join(" ");
        return (
          <g key={far}>
            {[-340, 295].map((side) => {
              const strip = (upper: number, lower: number) =>
                [
                  section(near, side, upper),
                  section(far, side, upper),
                  section(far, side, lower),
                  section(near, side, lower),
                ].join(" ");
              return (
                <g key={side}>
                  <polygon points={strip(-43, 55)} fill="#86d9ed" fillOpacity=".08" stroke="#7096a8" />
                  <polygon points={strip(-44, -32)} fill={paint("panel")} />
                  <polygon points={strip(23, 58)} fill={paint("panel")} />
                  <polygon points={strip(34, 36)} fill={light} opacity=".86" />
                  <polygon points={strip(46, 48)} fill="#728b9c" />
                  <path
                    d={`M${section(near * 0.73 + far * 0.27, side, -33)} L${section(near * 0.73 + far * 0.27, side, 22)}`}
                    stroke="#384e64"
                    strokeWidth={near * 2.8}
                  />
                </g>
              );
            })}
            <polygon points={frame(far)} fill="none" stroke="#142738" strokeWidth={far * 11} />
            <polygon points={frame(far)} fill="none" stroke="#9ab2be" strokeWidth={far * 1.8} />
            <path
              d={`M${section(far, -194, -74)} L${section(far, -80, -74)} M${section(far, 64, -74)} L${section(far, 178, -74)}`}
              stroke={light}
              strokeWidth={far * 3.7}
            />
          </g>
        );
      })}
      <path d="m335 80 7-6h70l5 6v11l-5 6h-71l-6-6Z" fill="#364c5b" stroke="#7892a3" />
      <path d="M360 95V78h32v17m-16-17v17" fill="#203643" stroke="#94aebb" />
      <path d="M365 80h7m8 0h7" stroke={light} strokeWidth="2" />
      <path d="M16 180 341 98m247 82L410 98" stroke="#132637" strokeWidth="6" />
      <path d="M16 180 341 98m247 82L410 98" stroke={light} strokeWidth="1.5" />
      <path d="m248 145 16-6 23-1-12 6Zm23-11 10-4 16-1-9 4Z" fill="#d1d9ad" opacity=".55" />
    </g>
  );
}

// The flight suit on the locker rack is also the silhouette of the workshop projection.
function FlightSuit() {
  return (
    <g strokeLinejoin="round">
      <path d="m-8-24 3-6h10l4 5-1 9-6 4-8-3Z" />
      <path d="m-5-23 3-2h7l2 2-2 4h-8Z" fill="currentColor" stroke="none" />
      <path d="m-7-12-8 3-4 10-4 12 5 3 8-15 3 11-2 8-3 17 7 1 6-18 4 18 7-1-1-18-3-8 2-11 8 15 5-3-5-14-4-7-9-3-5 4Z" />
      <path d="m-9-6 8 4 11-5-3 10-7 4-6-4Zm2 18 7 3 8-4M-12 23l5 2m10-1 6-2" fill="none" />
      <path d="m-3-2 6-1-1 3-4 1Z" fill="currentColor" stroke="none" />
    </g>
  );
}

function LockerRoom({ paint, light }: Materials) {
  return (
    <g>
      <path d="M0 0h640v132H0ZM21 18v9h164v-9Zm182 0v9h118v-9Z" fill={paint("panel")} fillRule="evenodd" />
      <path d="M0 9h640M0 34h640m-640 87h640" stroke="#577182" strokeWidth="2" />
      <PerspectiveFloor paint={paint} light={light} horizon={127} />
      {[50, 134, 218, 302].map((x, i) => {
        const edge = i === 2 ? "#ffbf88" : "#90e8ff";
        return (
          <g key={x} transform={`translate(${x} 40)`}>
            <path d="m0 9 8-9h56l8 9v77l-6 6H5l-5-6Z" fill={paint("beam")} stroke="#617f8d" />
            <path d="m6 13 6-7h48l6 7v65l-5 6H11l-5-6Z" fill="#122a3a" stroke="#455d6e" />
            <path d="M9 17v54m54-54v54" stroke={edge} strokeWidth="2" filter={paint("glow")} />
            <ellipse cx="36" cy="73" rx="17" ry="2.3" fill={edge} opacity=".25" />
            <path d="M36 5v9m-8 1 8-2 9 3" stroke="#c1d1d2" fill="none" />
            <g transform="translate(36 40) scale(.83)" color={edge} fill="#344f62" stroke="#9eb7bf" strokeWidth="1.5">
              <FlightSuit />
            </g>
            <path d="M13 10h15L9 59v-9Zm37 0h7L27 79h-6Z" fill="#c2f4ff" opacity=".065" />
            <path d="M13 87h12m3 0h3" stroke={edge} strokeWidth="1.4" />
          </g>
        );
      })}
      <path d="m408 42 9-9h164l8 8v59l-7 7H408Z" fill={paint("beam")} stroke="#667e8f" strokeWidth="2" />
      <path d="M416 42h164v56H416Z" fill="#122a3a" />
      {[
        { x: 422, c: "#75dfff" },
        { x: 498, c: "#ffb676" },
      ].map(({ x, c }, i) => (
        <g key={x} transform={`translate(${x} 47)`} fill="none" stroke={c}>
          <path d="M0 0h68M0 43h68" opacity=".55" />
          <circle cx="18" cy="20" r="12" strokeDasharray="18 3 7 2" />
          <path d={i === 0 ? "m9 22 8-9 10 9-10-4Z" : "m8 15 10 7 10-7-10 15Z"} fill={c} fillOpacity=".48" />
          <path d="M36 12h24m-24 6h16m-16 6h21m-21 6h8" strokeWidth="1.6" />
        </g>
      ))}
      <path d="M406 114h190l10 9h-209Z" fill="#466174" stroke="#8ba4ae" />
      <path d="m143 148 271-6 35 8-277 10Z" fill="#1a2935" opacity=".7" />
      <path d="m163 146 10 1-2 17-8 1Zm224-7 9 1 2 13-7 1Z" fill="#182d3b" stroke="#648090" />
      <path d="m135 139 245-8 41 9-246 11-40-7Z" fill="#805c48" stroke="#bca28a" />
      <path d="m135 139 41 8 245-8m-265 3 242-8" stroke="#e6bf8e" fill="none" />
    </g>
  );
}

function Auditorium({ paint, light }: Materials) {
  return (
    <g>
      <path d="M0 0h640v132H0ZM82 47h476Q491-7 320-8 149-7 82 47Z" fill={paint("panel")} fillRule="evenodd" />
      <g fill="none" stroke="#637b8b">
        <path
          d="M82 47Q146-7 320-8 490-7 558 47ZM148 47q25-39 109-53m-42 53q13-34 68-52m37 52V0m104 47Q412 14 357-5m134 52Q461 8 385-5"
          strokeWidth="2.3"
        />
        <path d="M109 30q206-35 422 0" />
      </g>
      <path d="M0 39 81 50h478l81-11v7l-82 13H83L0 48Z" fill={paint("beam")} stroke="#778899" />
      <path d="M95 58h449" stroke={light} opacity=".76" />
      {[72, 147, 216, 411, 480, 554].map((x) => (
        <g key={x} transform={`translate(${x} 61)`}>
          <path d="M0 0h11l-2 53H2Z" fill="#162b3c" stroke="#526979" />
          <path d="M2 4v46" stroke="#a2a6a1" />
        </g>
      ))}
      <path d="M0 124h640v56H0Z" fill={paint("floor")} />
      <path d="m119 119 36-13h330l36 13v7H119Z" fill={paint("beam")} stroke="#89939a" />
      <path d="m98 132 22-6h400l22 6m-459 6 14-6h446l14 6" fill="#2f4150" stroke="#9d9e95" />
      <path d="M263 15h114v77l-57 23-57-23Z" fill="#182d48" stroke="#ddbd7e" strokeWidth="1.6" />
      <path d="M269 19h102v69l-51 21-51-21Z" stroke="#8f805e" fill="none" />
      <g transform="translate(320 56)" fill="none" stroke="#ffdc90">
        <ellipse rx="27" ry="10" transform="rotate(-22)" />
        <circle r="16" strokeDasharray="65 5 26 5" />
        <path d="m-17 0 12 3 5-19 5 16 13-7-12 14-6 3-7-3Z" fill="#edce8e" stroke="none" />
        <circle cx="23" cy="-11" r="2" fill="#ffdc90" />
      </g>
      <text
        x="320"
        y="87"
        fill="#ffe5af"
        textAnchor="middle"
        fontFamily="system-ui, sans-serif"
        fontSize="8"
        fontWeight="700"
        letterSpacing="1"
      >
        ZERO-G ACADEMY
      </text>
      {[
        { x: 132, dir: 1 },
        { x: 508, dir: -1 },
      ].map(({ x, dir }) => (
        <g key={x} transform={`translate(${x} 34) scale(${dir} 1)`}>
          <path d="m-2 1 11-3 110 82-76 0Z" fill={paint("spotlight")} />
          <ellipse cx="81" cy="81" rx="38" ry="3" fill="#ffe0a3" opacity=".16" />
          <path d="m-8-7 8-3 7 8-9 4Z" fill="#0d1e2d" stroke="#657b88" />
          <path d="m-1 2 7-3" stroke="#ffdfa3" strokeWidth="2.6" filter={paint("glow")} />
        </g>
      ))}
      <path d="m294 139-33 41h118l-33-41Z" fill="#33485f" />
      <path d="m291 141-39 39m97-39 39 39" stroke="#c3a46e" />
      {[0, 1, 2].map((i) => (
        <g key={i} transform={`translate(0 ${i * 15})`} fill="#16293a" stroke="#697e8d">
          <path d={`M-7 131 ${251 - i * 19} 142l-7 5L-7 137Zm654 0L${389 + i * 19} 142l7 5 251-10Z`} />
        </g>
      ))}
    </g>
  );
}

function Infirmary({ paint, light }: Materials) {
  return (
    <g>
      <path d="M0 0h640v127H0ZM61 18v14h210V18Zm315 0v14h201V18Z" fill="#a0b9bf" fillRule="evenodd" />
      <path
        d="M0 7h640M0 40h640m-640 76h640M43 43v66l7 6m103-72v66l-7 6m350-72v65l8 7m98-72v66l-6 6"
        fill="none"
        stroke="#65828c"
        strokeWidth="1.4"
      />
      <path d="M0 9h640M73 37h188m126 0h178" stroke="#e1faf4" strokeWidth="2" />
      <PerspectiveFloor paint={paint} light="#b7dddc" horizon={123} />
      <path d="M0 122h640v4H0Z" fill="#597d86" />
      <g transform="translate(67 50)">
        <path d="M0 3 4 0h65v57H0Z" fill="#64848d" stroke="#e2edeb" />
        <path d="M5 5h59v37H5Z" fill="#234652" />
        <path d="M13 24h13m-6-7v14" stroke="#a5f5df" strokeWidth="4" />
        <path d="M36 16h21m-21 5h15m-15 5h19m-19 5h10" stroke="#a6d7d5" />
        <path d="M6 49h28m20 0h8" stroke="#dbeee9" strokeWidth="2" />
      </g>
      <path d="M219 110h202l-16 10H234Z" fill="#496673" stroke="#d3e5e3" />
      <ellipse cx="320" cy="111" rx="70" ry="5.5" fill="#183e49" stroke="#82cabe" />
      <ellipse cx="320" cy="110" rx="54" ry="3" fill="none" stroke="#b2ffdf" />
      <path d="m274 109-42-56h176l-42 56Z" fill="#77f6d5" opacity=".16" />
      <path
        d="m228 47 6-6h169l8 6v44l-6 5H235l-7-5Z"
        fill="#174351"
        fillOpacity=".95"
        stroke="#a4ffe2"
        strokeWidth="1.6"
      />
      <g stroke="#63b9af" opacity=".46">
        {[52, 62, 72, 82].map((y) => (
          <path key={y} d={`M237 ${y}h128`} />
        ))}
        {[245, 258, 271, 284, 297, 310, 323, 336, 349, 362].map((x) => (
          <path key={x} d={`M${x} 49v38`} />
        ))}
      </g>
      <path
        d="M238 72h19l5-3 5 3h9l4-8 3 14 5-27 4 32 5-11h12l5-4 7 4h11l4-5 4 5h19"
        fill="none"
        stroke="#a7ffdc"
        strokeWidth="1.9"
        strokeLinejoin="round"
        filter={paint("glow")}
      />
      <g fill="none" stroke="#98e8df">
        <circle cx="386" cy="66" r="12" strokeDasharray="50 6 14 6" />
        <path d="M380 66h12m-6-6v12" strokeWidth="2.6" />
        <path d="M373 85h23" />
      </g>
      {[
        { x: 48, y: 128, s: 1 },
        { x: 472, y: 120, s: 0.83 },
      ].map(({ x, y, s }) => (
        <g key={x} transform={`translate(${x} ${y}) scale(${s})`}>
          <ellipse cx="76" cy="38" rx="83" ry="6" fill="#112a36" opacity=".44" />
          <path d="m39 14 86 0-11 18-66 7-12-6Z" fill="#537582" stroke="#93b0b8" />
          <path d="m42 32 64-5 12 5-70 7-17-4Z" fill="#3b5762" />
          <path d="m0 8 96-16 54 12v7L48 28 0 16Z" fill="#91afb6" stroke="#d1e8e8" />
          <path d="m4 5 62-12 41 9-61 14Z" fill="#e0eeea" stroke="#82a8a9" />
          <path d="m68-8 15-21 40 9-14 20Z" fill="#b5d1ce" stroke="#e7faf1" strokeWidth="1.5" />
          <path d="m79-16 8-10 26 6-7 9Z" fill="#edf7ec" />
          <path d="m6 13 41 10 102-18" fill="none" stroke="#76d8ce" strokeWidth="2" />
        </g>
      ))}
      <path d="M539 48h38v43h-38Z" fill="#365565" stroke="#e2f0ea" />
      <path d="m547 68 7-10 5 7 6-3 5 12m-24 8h22" stroke={light} fill="none" />
    </g>
  );
}

function Workshop({ paint, light }: Materials) {
  return (
    <g>
      <path d="M0 0h640v126H0ZM51 23v14h136V23Zm407 0v14h126V23Z" fill={paint("panel")} fillRule="evenodd" />
      <path d="M0 13h640M0 40h640m-640 79h640" stroke="#68828c" strokeWidth="2" />
      {[46, 142, 238, 334, 430, 526].map((x) => (
        <path key={x} d={`m${x} 1 13 12h28L${x + 68} 1Z`} fill={paint("beam")} stroke="#57697a" />
      ))}
      <PerspectiveFloor paint={paint} light={light} horizon={124} />
      <path d="M58 50h119v56H58Z" fill="#183b53" stroke="#7498a8" strokeWidth="2" />
      <g transform="translate(64 56)" fill="none" stroke="#86d9e9">
        <path d="M0 0h106v43H0Zm24 0v43m28-43v43m28-43v43M0 15h106M0 30h106" opacity=".27" />
        <path d="m10 25 10-8 28-4 11 7-9 8-33 5Zm5-3 9 3 30-8m-30 8-5 8m34-22 5-3m9 1h24m-24 4h16m-16 22h27" />
        <circle cx="81" cy="24" r="6" />
        <path d="M71 24h20m-10-9v17" opacity=".73" />
      </g>
      <path d="M473 46h113v64H473Z" fill="#233544" stroke="#6e8086" />
      {[486, 504, 522, 540, 558].map((x, i) => (
        <g key={x}>
          <path d={`M${x} 53v9l3 3-1 ${14 + (i % 3) * 4}`} fill="none" stroke="#94a3a7" strokeWidth="3" />
          <path d={`M${x - 3} 52v6l3 2 4-2v-6`} fill="none" stroke="#bbc5c2" />
        </g>
      ))}
      <path d="m220 132 36-13h128l40 14v9l-34 12H254l-34-12Z" fill={paint("beam")} stroke="#778c94" strokeWidth="2" />
      <ellipse cx="322" cy="132" rx="70" ry="10" fill="#173d50" stroke="#6fd0eb" />
      <ellipse cx="322" cy="131" rx="54" ry="6" fill="none" stroke="#9deeff" strokeDasharray="33 4 7 3" />
      <path d="m276 131-7-78q52-23 106 0l-6 78Z" fill="#55d7fa" opacity=".08" />
      <g fill="none" stroke="#74d8f0">
        <ellipse cx="322" cy="50" rx="49" ry="7" strokeDasharray="21 5 3 4" />
        <path d="M273 54v72m99-72v72m-92-39h9m67 0h9" opacity=".55" />
      </g>
      <g transform="translate(322 82) scale(1.16)" fill="#22586e" stroke="#9defff" color="#adf8ff">
        <FlightSuit />
      </g>
      <path d="M290 106q41 4 65-12m-61-31q22-2 44-1" fill="none" stroke="#85e9f8" strokeDasharray="3 2" opacity=".7" />
      {[
        { x: 155, y: 136, s: 1 },
        { x: 478, y: 125, s: -0.78 },
      ].map(({ x, y, s }) => (
        <g key={x} transform={`translate(${x} ${y}) scale(${s} ${Math.abs(s)})`}>
          <path d="m-24 4 9-11H9L24 4v7h-48Z" fill="#2c4150" stroke="#8b979b" />
          <path
            d="m-7-7 6-14-17-29 5-9 15-2L47-42l10 6 29-12 4 7-35 16-12-3-42-16 12 25-9 14Z"
            fill="#b38655"
            stroke="#dcc29b"
            strokeWidth="1.6"
          />
          <path d="m1-50 40 17m-48-13 14 25m53-14 21-9" fill="none" stroke="#394c56" strokeWidth="3" />
          {[
            [-8, -52],
            [50, -33],
            [3, -12],
          ].map(([cx, cy]) => (
            <g key={cx}>
              <circle cx={cx} cy={cy} r="7" fill="#374c59" stroke="#c8ad81" />
              <circle cx={cx} cy={cy} r="2.3" fill="#91b7c0" />
            </g>
          ))}
          <path d="m84-48 8-3 10 3 5 7-9-4-8 3-3 5-3-2Z" fill="#748993" stroke="#ced7d1" />
        </g>
      ))}
      <g transform="translate(262 95)" stroke="#ffbf73" filter={paint("glow")}>
        <path d="m-1-5-3-7m7 7 6-8m-3 13 10-2m-13 6 7 5m-11-8-8-3m13-12 2-4m14 20 4 1" fill="none" />
        <circle r="2.3" fill="#fff0bb" />
      </g>
      <path d="m0 142 106-8 15 6v30L0 180Zm509 9 131-12v41H510Z" fill={paint("beam")} stroke="#6b808c" />
      <path d="m2 154 107-8m-106 18 105-9m417 4 100-9m-100 16 72-6" stroke="#7d909a" opacity=".74" />
      <path d="m16 147 11-1m4 0 9-1m496 8 9-1" stroke="#f6bd6d" strokeWidth="2" />
    </g>
  );
}

const SCENES = {
  zeroGHall: ZeroGHall,
  shootingRange: ShootingRange,
  observationDeck: ObservationDeck,
  cafeteria: Cafeteria,
  tacticsRoom: TacticsRoom,
  corridor: Corridor,
  lockerRoom: LockerRoom,
  auditorium: Auditorium,
  infirmary: Infirmary,
  workshop: Workshop,
} satisfies Record<SceneLocation, (materials: Materials) => JSX.Element>;

export function SceneBackdrop({
  location,
  time = "afternoon",
  className,
}: {
  location: SceneLocation;
  time?: SceneTime;
  className?: string;
}): JSX.Element {
  const prefix = useId();
  const id = (name: string) => `${prefix}-${name}`;
  const paint = (name: string) => `url(#${id(name)})`;
  const { zenith, horizon, light, haze, stars } = DAYLIGHT[time];
  const Scene = SCENES[location];

  return (
    <svg
      className={className}
      width="100%"
      height="100%"
      viewBox="0 0 640 180"
      preserveAspectRatio="xMidYMid slice"
      role="img"
      aria-label={LOCATION_LABELS[location]}
    >
      <defs>
        <linearGradient id={id("sky")} x2="0" y2="1">
          <stop stopColor={zenith} />
          <stop offset=".66" stopColor={horizon} />
          <stop offset="1" stopColor={light} />
        </linearGradient>
        <linearGradient id={id("floor")} x2=".08" y2="1">
          <stop stopColor="#516575" />
          <stop offset=".22" stopColor="#364c5e" />
          <stop offset="1" stopColor="#192a3c" />
        </linearGradient>
        <linearGradient id={id("panel")} x2=".26" y2="1">
          <stop stopColor="#455c70" />
          <stop offset=".42" stopColor="#293f53" />
          <stop offset="1" stopColor="#182a3c" />
        </linearGradient>
        <linearGradient id={id("beam")} x2=".15" y2="1">
          <stop stopColor="#546778" />
          <stop offset=".28" stopColor="#2d4051" />
          <stop offset=".68" stopColor="#172839" />
          <stop offset="1" stopColor="#324758" />
        </linearGradient>
        <linearGradient id={id("earth")} x1=".5" x2=".52" y2="1">
          <stop stopColor="#89d4e9" />
          <stop offset=".16" stopColor="#4b9fbd" />
          <stop offset=".51" stopColor="#28678a" />
          <stop offset="1" stopColor="#183954" />
        </linearGradient>
        <linearGradient id={id("spotlight")} x2="0" y2="1">
          <stop stopColor="#ffe8ae" stopOpacity=".56" />
          <stop offset="1" stopColor="#ffdb91" stopOpacity=".06" />
        </linearGradient>
        <linearGradient id={id("haze")} x2=".8" y2="1">
          <stop stopColor={haze} stopOpacity=".13" />
          <stop offset=".53" stopColor={light} stopOpacity=".035" />
          <stop offset="1" stopColor={haze} stopOpacity=".08" />
        </linearGradient>
        <radialGradient id={id("vignette")} cx=".5" cy=".49" r=".69">
          <stop offset=".5" stopColor="#081320" stopOpacity="0" />
          <stop offset="1" stopColor="#081320" stopOpacity=".45" />
        </radialGradient>
        <filter id={id("glow")} x="-35%" y="-40%" width="170%" height="180%" filterUnits="userSpaceOnUse">
          <feGaussianBlur stdDeviation="1.8" />
          <feMerge>
            <feMergeNode />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      <rect width="640" height="180" fill={paint("sky")} />
      <g fill="#e2f5ff" opacity={stars}>
        {STARS.map(({ x, y, r }) => (
          <circle key={`${x}-${y}`} cx={x} cy={y} r={r} />
        ))}
      </g>
      <Scene paint={paint} light={light} />
      <rect width="640" height="180" fill={paint("haze")} />
      <rect width="640" height="180" fill={paint("vignette")} />
    </svg>
  );
}
