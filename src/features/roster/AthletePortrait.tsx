import type { Appearance } from "../../domain/athlete/types";

/** 低ポリゴン風の選手アイコン（SVG）。 */
export function AthletePortrait({
  appearance,
  size = 56,
  mark,
}: {
  appearance: Appearance;
  size?: number;
  mark?: "blue" | "red";
}) {
  const suit = `hsl(${appearance.hue} 70% 55%)`;
  const dark = `hsl(${appearance.hue} 60% 30%)`;
  const shoulder = appearance.build === "sturdy" ? 22 : appearance.build === "slim" ? 15 : 18;
  const visor =
    appearance.visor === "slit" ? (
      <rect x="22" y="19" width="20" height="3" rx="1" fill="#38bdf8" />
    ) : appearance.visor === "wide" ? (
      <rect x="19" y="16" width="26" height="9" rx="3" fill="#38bdf8" opacity="0.9" />
    ) : (
      <ellipse cx="32" cy="20" rx="9" ry="6" fill="#38bdf8" opacity="0.9" />
    );
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden className="shrink-0 rounded-lg bg-slate-800">
      <polygon
        points={`${32 - shoulder},62 ${32 + shoulder},62 ${32 + shoulder - 4},38 ${32 - shoulder + 4},38`}
        fill={suit}
      />
      <polygon points={`32,38 ${32 + shoulder - 4},38 32,62`} fill={dark} opacity="0.5" />
      <circle cx="32" cy="21" r="13" fill="#e2e8f0" />
      {visor}
      {mark === "blue" && <polygon points="32,46 26,56 38,56" fill="#38bdf8" />}
      {mark === "red" && <rect x="27" y="47" width="10" height="10" fill="#fb923c" />}
    </svg>
  );
}
