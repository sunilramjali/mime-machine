"use client";

import { useEffect, useState } from "react";
import type { Clip, Round } from "@/lib/types";
import { FamilyBadge, SoundWave, Spinner } from "./ui";

export function PassScreen({
  playerName,
  roundNumber,
  roundsPlanned,
  impostor,
  onReady,
}: {
  playerName: string;
  roundNumber: number;
  roundsPlanned: number;
  impostor?: boolean;
  onReady: () => void;
}) {
  return (
    <main className="stage flex min-h-[100svh] flex-col items-center justify-center py-10 text-center">
      <div className="chip">
        Round {roundNumber} of {roundsPlanned}
      </div>
      {impostor && (
        <div className="chip-pink mt-3">
          Impostor round · one of you has a decoy prompt
        </div>
      )}
      <div className="mt-8 text-sm font-bold uppercase tracking-[0.3em] text-white/35">
        Pass the laptop to
      </div>
      <h1 className="display mt-3 animate-rise text-[clamp(3.4rem,10vw,8rem)] leading-none">
        {playerName}
      </h1>
      <p className="mt-6 max-w-md text-lg text-white/50">
        Everyone else — look away. No peeking. The next card is for{" "}
        <span className="font-bold text-white/80">{playerName}</span> only.
      </p>
      <button onClick={onReady} className="btn-primary mt-10">
        I&apos;m {playerName} — show my card →
      </button>
      <div className="mt-12 flex items-center gap-3 text-white/20">
        <SoundWave className="h-5" active={false} />
        <span className="text-xs uppercase tracking-[0.2em]">Silence is the whole game</span>
      </div>
    </main>
  );
}

export function PromptCard({
  playerName,
  prompt,
  family,
  onReady,
}: {
  playerName: string;
  prompt: string;
  family: string;
  onReady: () => void;
}) {
  const [read, setRead] = useState(0);

  useEffect(() => {
    const started = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - started) / 3000);
      setRead(p);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <main className="stage flex min-h-[100svh] flex-col justify-center py-10">
      <div className="flex items-center justify-between">
        <div className="text-xs font-bold uppercase tracking-[0.24em] text-white/35">
          {playerName}, your prompt
        </div>
        <FamilyBadge family={family} />
      </div>
      <div className="card relative mt-4 overflow-hidden p-8 md:p-14">
        <div className="absolute right-0 top-0 h-40 w-40 rounded-bl-full bg-lime/10" />
        <div className="text-xs font-bold uppercase tracking-[0.3em] text-lime">Mime this</div>
        <h1 className="display mt-5 text-[clamp(2.6rem,7vw,5.6rem)] leading-[0.95]">{prompt}</h1>
        <p className="mt-6 max-w-xl text-white/50">
          No words, no props, no sound. Make the shape of the action so obvious that the camera can
          almost hear it.
        </p>
        <div className="mt-10 h-1.5 overflow-hidden rounded-full bg-white/10">
          <div
            className="h-full rounded-full bg-lime transition-[width] duration-100"
            style={{ width: `${read * 100}%` }}
          />
        </div>
        <div className="mt-2 text-[11px] uppercase tracking-[0.2em] text-white/30">
          {read < 1 ? "Read it…" : "Ready when you are"}
        </div>
      </div>
      <button onClick={onReady} className="btn-primary mt-6 self-end">
        I&apos;ve got it — start the countdown →
      </button>
    </main>
  );
}

export function Handoff({
  playerName,
  nextName,
  isLast,
  onNext,
}: {
  playerName: string;
  nextName?: string;
  isLast: boolean;
  onNext: () => void;
}) {
  return (
    <main className="stage flex min-h-[100svh] flex-col items-center justify-center py-10 text-center">
      <div className="flex h-20 w-20 items-center justify-center rounded-full bg-lime text-4xl text-ink">
        ✓
      </div>
      <h1 className="display mt-6 text-[clamp(2.8rem,7vw,5rem)]">Nice mime, {playerName}.</h1>
      <p className="mt-4 max-w-md text-lg text-white/50">
        {isLast
          ? "That's everyone. The Foley artist is finishing up — then we watch the whole round."
          : `Pass the laptop to ${nextName}. Everyone else, look away again.`}
      </p>
      <button onClick={onNext} className="btn-primary mt-9">
        {isLast ? "Let's hear them all →" : `Pass to ${nextName} →`}
      </button>
    </main>
  );
}

const STATUS_COPY: Record<string, string> = {
  pending: "Waiting for a mime",
  processing: "Foley artist at work",
  done: "Sound ready",
  failed: "Tape got lost",
};

export function Waiting({ clips, round }: { clips: Clip[]; round: Round }) {
  return (
    <main className="stage flex min-h-[100svh] flex-col justify-center py-10">
      <div className="flex flex-col items-center text-center">
        <SoundWave className="h-12 text-lime" />
        <div className="mt-4 text-xs font-bold uppercase tracking-[0.3em] text-white/35">
          Round {round.number} · processing
        </div>
        <h1 className="display mt-2 text-[clamp(2.6rem,6vw,4.6rem)]">
          Foley artist at work<span className="text-lime">…</span>
        </h1>
        <p className="mt-3 max-w-md text-white/45">
          Mirelo is inventing a sound for each mime. The judge is listening. Nobody leaves the room
          until the last tape is done.
        </p>
      </div>

      <div className="mx-auto mt-10 w-full max-w-2xl space-y-2">
        {clips.map((clip) => {
          const done = clip.status === "done";
          const failed = clip.status === "failed";
          return (
            <div
              key={clip.id}
              className={`flex items-center justify-between gap-4 rounded-2xl border px-5 py-4 transition ${
                done ? "border-lime/30 bg-lime/[0.06]" : "border-white/10 bg-white/[0.03]"
              }`}
            >
              <div className="flex items-center gap-3">
                <div
                  className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold ${
                    done ? "bg-lime text-ink" : failed ? "bg-pink text-white" : "bg-white/10 text-white/50"
                  }`}
                >
                  {done ? "✓" : failed ? "!" : <Spinner className="h-4 w-4" />}
                </div>
                <div className="font-bold">{clip.player_name}</div>
              </div>
              <div
                className={`text-xs font-bold uppercase tracking-[0.16em] ${
                  done ? "text-lime" : failed ? "text-pink" : "text-white/35"
                }`}
              >
                {STATUS_COPY[clip.status] || clip.status}
              </div>
            </div>
          );
        })}
      </div>

      <div className="mx-auto mt-8 flex w-full max-w-2xl items-center justify-between text-[11px] uppercase tracking-[0.2em] text-white/25">
        <span>{clips.filter((c) => c.status === "done").length} of {clips.length} sounds ready</span>
        <span>Keep this tab open</span>
      </div>
    </main>
  );
}
