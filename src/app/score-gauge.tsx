import { maskSsn } from "@/lib/mask";

const BUREAU_LABEL: Record<string, string> = { equifax: "Equifax", experian: "Experian", transunion: "TransUnion" };

type Props = { bureau: string; score: number; model: string; source: string; asOf: string };

/** Score gauge. Always shows source, model and date beside the number (blueprint §10). */
export function ScoreGauge({ bureau, score, model, source, asOf }: Props) {
  const min = 300, max = 850;
  const pct = Math.min(1, Math.max(0, (score - min) / (max - min)));
  const r = 52, c = Math.PI * r;
  return (
    <figure className="glass p-5 flex flex-col items-center gap-2">
      <svg viewBox="0 0 120 70" className="w-40" role="img" aria-label={`${bureau} score ${score}`}>
        <path d="M8 62 A52 52 0 0 1 112 62" fill="none" stroke="currentColor" strokeOpacity=".15" strokeWidth="10" strokeLinecap="round" />
        <path d="M8 62 A52 52 0 0 1 112 62" fill="none" stroke="var(--accent)" strokeWidth="10" strokeLinecap="round"
          className="gauge-arc" strokeDasharray={c} strokeDashoffset={c * (1 - pct)} />
        <text x="60" y="58" textAnchor="middle" fontSize="22" fontWeight="700" fill="currentColor">{score}</text>
      </svg>
      <figcaption className="text-center">
        <div className="font-semibold">{BUREAU_LABEL[bureau] ?? bureau}</div>
        <div className="text-xs text-[var(--muted)]">{model} · {source} · as of {asOf}</div>
      </figcaption>
    </figure>
  );
}

export const demoConsumer = { name: "Test Alpha (synthetic)", ssn: maskSsn("000-00-1234") };
