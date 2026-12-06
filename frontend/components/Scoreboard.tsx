"use client";

import type { LeaderRow } from "@/lib/types";

export default function Scoreboard({
  players,
  roundNumber,
  roundScores,
  title,
  subtitle,
  onNext,
  nextLabel,
}: {
  players: LeaderRow[];
  roundNumber?: number;
  roundScores?: Record<string, number>;
  title: string;
  subtitle?: string;
  onNext: () => void;
  nextLabel: string;
}) {
  const max = Math.max(1, ...players.map((p) => p.total_score));

  return (
    <main className="stage flex min-h-[100svh] flex-col justify-center py-10">
      <div className="text-center">
        <div className="chip mx-auto">
          {roundNumber ? `After round ${roundNumber}` : "Standings"}
        </div>
        <h1 className="display mt-4 text-[clamp(2.8rem,7vw,5.4rem)]">{title}</h1>
        {subtitle && <p className="mt-2 text-white/45">{subtitle}</p>}
      </div>

      <div className="mx-auto mt-10 w-full max-w-3xl space-y-2">
        {players.map((p, i) => {
          const roundScore = roundScores?.[p.id];
          return (
            <div
              key={p.id}
              className="card-soft relative overflow-hidden px-5 py-4"
              style={{ animationDelay: `${i * 70}ms` }}
            >
              <div className="relative z-10 flex items-center gap-4">
                <div
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl font-black ${
                    i === 0
                      ? "bg-lime text-ink"
                      : i === 1
                        ? "bg-white/80 text-ink"
                        : i === 2
                          ? "bg-orange text-ink"
                          : "bg-white/5 text-white/35"
                  }`}
                >
                  {i + 1}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-3">
                    <div className="truncate text-xl font-bold">{p.name}</div>
                    <div className="text-right">
                      <span className="display text-2xl">{p.total_score}</span>
                      {roundScore !== undefined && (
                        <span className="ml-2 text-xs font-bold text-lime">+{roundScore}</span>
                      )}
                    </div>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/[0.06]">
                    <div
                      className="bar h-full animate-bar rounded-full"
                      style={{
                        width: `${Math.max(2, (p.total_score / max) * 100)}%`,
                        animationDelay: `${i * 80}ms`,
                      }}
                    />
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-9 flex justify-center">
        <button onClick={onNext} className="btn-primary">
          {nextLabel}
        </button>
      </div>
    </main>
  );
}
