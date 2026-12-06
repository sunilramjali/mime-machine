"use client";

import { useState } from "react";
import type { Clip, ImpostorResult, Player } from "@/lib/types";
import { FamilyBadge, Spinner } from "./ui";

export function VotePass({ voterName, onReady }: { voterName: string; onReady: () => void }) {
  return (
    <main className="stage flex min-h-[100svh] flex-col items-center justify-center py-10 text-center">
      <div className="chip-pink">The impostor vote</div>
      <div className="mt-8 text-sm font-bold uppercase tracking-[0.3em] text-white/35">
        Pass the laptop to
      </div>
      <h1 className="display mt-3 text-[clamp(3.2rem,9vw,7rem)]">{voterName}</h1>
      <p className="mt-5 max-w-md text-lg text-white/50">
        One mime had a different prompt. Watch the replays again if you need to — then make your
        accusation.
      </p>
      <button onClick={onReady} className="btn-pink mt-9">
        I&apos;m {voterName} — let me vote →
      </button>
    </main>
  );
}

export function Vote({
  voter,
  players,
  clips,
  onVote,
  busy,
}: {
  voter: Player;
  players: Player[];
  clips: Clip[];
  onVote: (suspectId: string) => Promise<void>;
  busy: boolean;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const clipByPlayer = new Map(clips.map((c) => [c.player_id, c]));

  return (
    <main className="stage flex min-h-[100svh] flex-col justify-center py-8">
      <div className="text-center">
        <div className="text-xs font-bold uppercase tracking-[0.24em] text-pink">
          {voter.name}, who is faking it?
        </div>
        <h1 className="display mt-2 text-[clamp(2.4rem,5.5vw,4.2rem)]">Tap your suspect</h1>
      </div>

      <div className="mx-auto mt-7 grid w-full max-w-4xl grid-cols-2 gap-3 md:grid-cols-3">
        {players.map((p) => {
          const clip = clipByPlayer.get(p.id);
          const isSelected = selected === p.id;
          return (
            <button
              key={p.id}
              onClick={() => setSelected(p.id)}
              className={`group relative overflow-hidden rounded-3xl border-2 text-left transition ${
                isSelected
                  ? "border-pink bg-pink/10 shadow-pink"
                  : "border-white/10 bg-white/[0.03] hover:border-white/30"
              }`}
            >
              <div className="relative aspect-[4/3] overflow-hidden bg-black">
                {clip?.replay_url ? (
                  <video
                    src={clip.replay_url}
                    muted
                    loop
                    autoPlay
                    playsInline
                    className="h-full w-full object-cover opacity-80 transition group-hover:opacity-100"
                  />
                ) : (
                  <div className="flex h-full items-center justify-center text-4xl text-white/10">
                    ?
                  </div>
                )}
                {isSelected && (
                  <div className="absolute right-2 top-2 rounded-full bg-pink px-3 py-1 text-[10px] font-black uppercase tracking-[0.15em]">
                    Suspect
                  </div>
                )}
              </div>
              <div className="flex items-center justify-between px-4 py-3">
                <span className="text-lg font-bold">{p.name}</span>
                <span className={`text-lg ${isSelected ? "text-pink" : "text-white/20"}`}>
                  {isSelected ? "●" : "○"}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      <div className="mt-7 flex justify-center">
        <button
          onClick={() => selected && void onVote(selected)}
          disabled={!selected || busy}
          className="btn-pink min-w-[260px]"
        >
          {busy ? (
            <>
              <Spinner className="h-5 w-5" /> Locking it in…
            </>
          ) : selected ? (
            `Accuse ${players.find((p) => p.id === selected)?.name} →`
          ) : (
            "Pick someone first"
          )}
        </button>
      </div>
    </main>
  );
}

export function ImpostorResult({
  result,
  players,
  onNext,
}: {
  result: ImpostorResult;
  players: Player[];
  onNext: () => void;
}) {
  const nameOf = (id: string) => players.find((p) => p.id === id)?.name || "?";

  return (
    <main className="stage flex min-h-[100svh] flex-col justify-center py-9">
      <div className="text-center">
        <div className="chip-pink mx-auto">Impostor round · the reveal</div>
        <h1
          className={`display mt-5 text-[clamp(3.2rem,9vw,7rem)] ${
            result.caught ? "text-lime" : "text-pink"
          }`}
        >
          {result.caught ? "CAUGHT!" : "ESCAPED!"}
        </h1>
        <p className="mt-2 text-xl text-white/60">
          <span className="font-bold text-white">{result.impostor_name}</span> had the decoy prompt.
        </p>
      </div>

      <div className="mx-auto mt-8 w-full max-w-4xl space-y-2">
        {result.prompts.map((p) => {
          const votes = result.vote_counts[p.player_id] || 0;
          return (
            <div
              key={p.player_id}
              className={`flex flex-wrap items-center gap-3 rounded-2xl border px-4 py-3 ${
                p.is_impostor ? "border-pink/50 bg-pink/[0.08]" : "border-white/10 bg-white/[0.03]"
              }`}
            >
              <div className="w-28 shrink-0 font-bold">{p.player_name}</div>
              <div className="flex-1 text-sm text-white/70">{p.prompt}</div>
              {p.is_impostor && (
                <span className="rounded-full bg-pink px-3 py-1 text-[10px] font-black uppercase tracking-[0.15em]">
                  Impostor
                </span>
              )}
              <span className="rounded-full bg-black/30 px-3 py-1 text-xs text-white/40">
                {votes} vote{votes === 1 ? "" : "s"}
              </span>
            </div>
          );
        })}
      </div>

      <div className="mx-auto mt-5 w-full max-w-4xl rounded-2xl bg-white/[0.04] p-4 text-sm text-white/50">
        <span className="font-bold text-lime">+50</span> to every voter who fingered the impostor
        {result.correct_voters.length > 0 && (
          <span className="text-white/70"> — {result.correct_voters.map(nameOf).join(", ")}</span>
        )}
        .{" "}
        {result.caught ? (
          <>The impostor got caught — no escape bonus.</>
        ) : (
          <>
            The impostor escaped and banks <span className="font-bold text-pink">+100</span>.
          </>
        )}
      </div>

      <div className="mt-7 flex justify-center">
        <button onClick={onNext} className="btn-primary">
          Final scores →
        </button>
      </div>
    </main>
  );
}
