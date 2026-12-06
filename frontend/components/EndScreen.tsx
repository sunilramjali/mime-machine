"use client";

import type { Summary } from "@/lib/types";
import { FamilyBadge, Spinner } from "./ui";

export default function EndScreen({
  summary,
  generating,
  onGenerateReel,
  onRestart,
}: {
  summary: Summary | null;
  generating: boolean;
  onGenerateReel: () => Promise<void>;
  onRestart: () => void;
}) {
  if (!summary) {
    return (
      <main className="stage flex min-h-[100svh] items-center justify-center">
        <Spinner className="h-8 w-8 text-lime" />
      </main>
    );
  }

  const players = summary.players;
  const winner = players[0];
  const podium = [players[1], players[0], players[2]].filter(Boolean);

  return (
    <main className="stage py-10">
      <div className="text-center">
        <div className="chip mx-auto">That&apos;s a wrap</div>
        <h1 className="display mt-4 text-[clamp(2.8rem,6vw,5rem)]">
          THE WINNER IS <span className="text-lime">{winner?.name}</span>
        </h1>
        <p className="mt-2 text-white/45">
          {winner?.total_score} points of pure, silent communication.
        </p>
      </div>

      <div className="mx-auto mt-10 flex w-full max-w-3xl items-end justify-center gap-3">
        {podium.map((p) => {
          const place = players.findIndex((x) => x.id === p.id) + 1;
          const height = place === 1 ? "h-44" : place === 2 ? "h-32" : "h-24";
          return (
            <div key={p.id} className="flex flex-1 flex-col items-center">
              <div className="mb-2 text-center">
                <div className="truncate text-lg font-bold">{p.name}</div>
                <div className="text-sm text-white/40">{p.total_score} pts</div>
              </div>
              <div
                className={`flex w-full ${height} items-start justify-center rounded-t-3xl border border-white/10 pt-4 ${
                  place === 1 ? "bg-lime text-ink" : place === 2 ? "bg-white/80 text-ink" : "bg-orange text-ink"
                }`}
              >
                <span className="display text-4xl">{place}</span>
              </div>
            </div>
          );
        })}
      </div>

      <section className="mt-12">
        <div className="flex items-baseline justify-between">
          <h2 className="display text-3xl">Body-language report card</h2>
          <span className="text-xs uppercase tracking-[0.2em] text-white/30">Memory</span>
        </div>
        <div className="mt-4 grid gap-2 md:grid-cols-2">
          {players.map((p) => (
            <div key={p.id} className="card-soft p-4">
              <div className="flex items-center justify-between gap-3">
                <div className="text-lg font-bold">{p.name}</div>
                <div className="text-sm text-white/40">{p.total_score} pts</div>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-white/30">
                  Superpower
                </span>
                {p.superpower ? (
                  <FamilyBadge family={p.superpower.family} />
                ) : (
                  <span className="text-xs text-white/25">no reads yet</span>
                )}
                {p.kryptonite && p.kryptonite.family !== p.superpower?.family && (
                  <span className="inline-flex items-center gap-2 rounded-full border border-pink/30 bg-pink/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-pink">
                    <span className="h-1.5 w-1.5 rounded-full bg-pink" />
                    kryptonite: {p.kryptonite.family}
                  </span>
                )}
              </div>
              {p.families.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-white/35">
                  {p.families.map((f) => (
                    <span key={f.family}>
                      {f.family} <span className="text-white/60">{f.ema}</span>
                    </span>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      <section className="mt-12">
        <div className="card p-5 md:p-7">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="display text-3xl">Highlight reel</h2>
              <p className="mt-1 text-sm text-white/40">
                The three funniest mismatches, plus the best mime of the night.
              </p>
            </div>
            {!summary.reel_url && (
              <button
                onClick={() => void onGenerateReel()}
                disabled={generating}
                className="btn-primary py-3 text-base"
              >
                {generating ? (
                  <>
                    <Spinner className="h-4 w-4" /> Cutting the reel…
                  </>
                ) : (
                  "Generate the reel →"
                )}
              </button>
            )}
          </div>

          {summary.reel_url ? (
            <div className="mt-5 grid gap-4 md:grid-cols-[1.4fr_0.6fr]">
              <video
                src={summary.reel_url}
                controls
                playsInline
                className="w-full rounded-2xl border border-white/10 bg-black"
              />
              <div className="flex flex-col justify-between rounded-2xl bg-white/[0.04] p-4">
                <div className="text-sm text-white/50">
                  Saved to the vault. Download it, post it, or use it as evidence at your next party.
                </div>
                <a
                  href={summary.reel_url}
                  download="mime-machine-highlight.mp4"
                  className="btn-ghost btn-small mt-4 justify-center"
                >
                  Download the reel ↓
                </a>
              </div>
            </div>
          ) : (
            <div className="mt-5 flex h-40 items-center justify-center rounded-2xl border border-dashed border-white/10 text-sm text-white/25">
              Your reel will appear here.
            </div>
          )}
        </div>
      </section>

      <div className="mt-10 flex flex-wrap items-center justify-between gap-4 pb-10">
        <div className="text-xs text-white/25">
          Mime Machine · made for people who talk with their hands
        </div>
        <button onClick={onRestart} className="btn-ghost">
          Play again with new players
        </button>
      </div>
    </main>
  );
}
