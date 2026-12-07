import { useId } from "react";

import type { Appearance } from "../../domain/athlete/types";

const VISORS = {
  round: "M64 36c0 8-7 13-16 13s-16-5-16-13c0-6 6-10 16-10s16 4 16 10Z",
  slit: "m28 32 7-2 32 1-2 6-10 3-22-1-5-3Z",
  wide: "m28 31 5-6 29 1 6 5-2 11-9 5-21-3-8-6Z",
} as const;

/** 個人色の装甲と、所属チームを示す胸章。 */
export function AthletePortrait({
  appearance,
  size = 56,
  mark,
  className,
}: {
  appearance: Appearance;
  size?: number;
  mark?: "blue" | "red";
  className?: string;
}) {
  const id = useId();
  const paint = (name: string) => `url(#${id}-${name})`;
  const hue = appearance.hue;
  const shell = `hsl(${hue} 64% 45%)`;
  const rim = `hsl(${hue} 94% 76%)`;
  const suitScale = { slim: 0.84, standard: 1, sturdy: 1.18 }[appearance.build];
  const visor = VISORS[appearance.visor];
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 96 96"
      aria-hidden="true"
      className={`shrink-0 rounded-lg bg-slate-900 ${className ?? ""}`}
    >
      <defs>
        <radialGradient id={`${id}-rim`} cx=".53" cy=".4" r=".74">
          <stop stopColor={shell} stopOpacity=".68" />
          <stop offset=".65" stopColor="#172535" />
          <stop offset="1" stopColor="#080f1c" />
        </radialGradient>
        <pattern id={`${id}-hex`} width="18" height="10.4" patternUnits="userSpaceOnUse">
          <path d="M-3 5.2 0 0h6l3 5.2-3 5.2H0Zm12 0h6L18 0m-3 5.2 3 5.2" fill="none" stroke={rim} strokeWidth=".48" />
        </pattern>
        <linearGradient id={`${id}-plate`} x2=".88" y2="1">
          <stop stopColor={rim} />
          <stop offset=".23" stopColor={shell} />
          <stop offset=".66" stopColor={`hsl(${hue} 56% 28%)`} />
          <stop offset="1" stopColor="#152336" />
        </linearGradient>
        <linearGradient id={`${id}-metal`} x1=".12" x2=".88" y2=".92">
          <stop stopColor="#f0f9ff" />
          <stop offset=".27" stopColor="#bad2db" />
          <stop offset=".54" stopColor="#63819a" />
          <stop offset=".56" stopColor="#456078" />
          <stop offset=".85" stopColor="#283e55" />
          <stop offset="1" stopColor="#102036" />
        </linearGradient>
        <linearGradient id={`${id}-glass`} x1=".2" x2=".65" y2="1">
          <stop stopColor="#e0ffff" />
          <stop offset=".22" stopColor="#67e8f9" />
          <stop offset=".48" stopColor="#1597c2" />
          <stop offset="1" stopColor="#0a3459" />
        </linearGradient>
        <clipPath id={`${id}-visor`}>
          <path d={visor} />
        </clipPath>
      </defs>

      <rect width="96" height="96" fill={paint("rim")} />
      <rect width="96" height="96" fill={paint("hex")} opacity=".14" />
      <g fill="none" stroke={rim} opacity=".34">
        <path d="M9 57a40 40 0 0 1 74-30m4 9a40 40 0 0 1 0 18" />
        <path d="M6 18V8h10m64 0h10v10" strokeWidth="1.3" />
      </g>

      <g transform={`translate(48 0) scale(${suitScale} 1) translate(-48 0)`}>
        <path d="m12 94 5-22 16-9 6-8h17l8 9 17 7 7 25H9Z" fill="#0c1928" stroke="#0b1726" strokeWidth="3" />
        <path
          d="m-3 94 6-16 15-12 13-2 5 9-10 23H-3Zm102 0-6-16-15-12-13-2-5 9 10 23h29Z"
          fill={paint("plate")}
          stroke="#102131"
          strokeWidth="2"
        />
        <path d="m5 80 13-10 12-2-3 5-12 4-10 8Zm88 2-13-9-11-3-2-3 12 2 11 8Z" fill={rim} opacity=".85" />
        <path d="m15 94 8-15 9-8 2 4-11 21m59-2-8-15-9-8-2 4 11 21" fill="#17283b" />
        <path d="m25 96 3-17 10-11h20l10 11 3 17Z" fill={paint("plate")} stroke="#101f2c" strokeWidth="2" />
        <path d="m29 83 17 6 18-8-5 9-12 6-14-6Z" fill="#172a3b" />
        <path d="m36 79 11 4 10-4-3 5-7 3-8-3Z" fill={rim} />
        <path d="m31 63 6-7 21 1 7 8-6 8-12 4-13-5Z" fill="#142537" stroke="#728799" strokeWidth="2" />
        <path d="m35 64 10 5 11-1 5-4-3 6-12 4-10-5Z" fill={rim} />
      </g>

      <path
        d="m25 40 1-15 7-11 12-5 15 2 10 9 4 17-3 15-10 10-12 4-15-8-8-10Z"
        fill={paint("metal")}
        stroke="#101c2b"
        strokeWidth="2.6"
      />
      <path d="m29 27 6-11 13-5 12 3-14 1-9 5-4 7Z" fill="#f4fcff" opacity=".9" />
      <path d="m31 25 7-8 8-2-8 11Z" fill={shell} />
      <path d="m66 19 4 9-2 8-4-10-4-7Z" fill="#405669" />
      <path d="m26 30 8-8 27 1 9 7-2 15-11 8-21-4-10-7Z" fill="#142738" stroke="#678598" />
      <path d={visor} fill={paint("glass")} stroke="#7ceaff" strokeWidth="1.4" />
      <g clipPath={paint("visor")}>
        <path d="m28 43 11-20h7L35 44Zm11-2 9-17h3l-9 17Z" fill="#e1ffff" opacity=".47" />
        <path d="M24 34h48m-48 4h48m-48 4h48" fill="none" stroke="#dbffff" strokeWidth=".55" opacity=".47" />
        <path d="m49 29 9 .4 5 2" fill="none" stroke="white" strokeWidth="1.3" />
      </g>
      <path d="m26 42 9 6 15 5 10-1 9-7-3 10-9 7-9 1-13-7Z" fill={paint("metal")} stroke="#253a4a" />
      <path d="m34 48 8 4 3 6-8-4Zm27 6 5-4-2 5-5 4Z" fill="#183247" />
      <path d="m42 59 7 2 7-2-4 5-5-1Z" fill={shell} />
      <path d="m69 33 4-2 3 5-1 10-4 3-3-4Z" fill="#17293b" stroke="#68879a" />
      <path d="m72 35 1.6 1-.7 6.5-1.8 1Z" fill={rim} />

      {mark && (
        <g transform="translate(62 83)">
          <path
            d="m0-7 7 3-1 8-6 4-6-4-1-8Z"
            fill="#0c1b2e"
            stroke={mark === "blue" ? "#38bdf8" : "#fb923c"}
            strokeWidth="1.7"
          />
          {mark === "blue" ? (
            <path d="m0-4.5 4.6 7-4.6-2-4.6 2Z" fill="#38bdf8" />
          ) : (
            <path d="m0-4.5 4.4 4.4L0 4.5l-4.4-4.6Zm0 3-1.5 1.4L0 1.4 1.5 0Z" fill="#fb923c" fillRule="evenodd" />
          )}
        </g>
      )}
    </svg>
  );
}
