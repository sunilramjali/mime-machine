"use client";

import { QRCodeSVG } from "qrcode.react";
import { useState } from "react";
import type { Clip, RoomState, Round } from "@/lib/types";
import { Logo, Spinner } from "./ui";

export function RoomSetup({
  room,
  busy,
  error,
  onStart,
}: {
  room: RoomState;
  busy: boolean;
  error: string;
  onStart: () => Promise<void>;
}) {
  const [copied, setCopied] = useState(false);
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const joinUrl = `${origin}/join/${room.code}`;
  const local = origin.includes("localhost") || origin.includes("127.0.0.1");
  const enough = room.players.length >= 2;
  const missing = 2 - room.players.length;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(joinUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      /* clipboard may be blocked; the URL is visible anyway */
    }
  };

  return (
    <main className="stage flex min-h-[100svh] flex-col justify-center py-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <Logo />
        <div className="chip">Room {room.code}</div>
      </header>

      <div className="mt-8 grid gap-5 lg:grid-cols-[0.9fr_1.1fr] lg:gap-8">
        <section className="card flex flex-col items-center p-6 text-center md:p-8">
          <div className="text-xs font-bold uppercase tracking-[0.26em] text-pink">Scan to join</div>
          <div className="mt-4 rounded-3xl bg-white p-4 shadow-2xl">
            <QRCodeSVG value={joinUrl} size={216} level="M" marginSize={0} />
          </div>
          <div data-testid="room-code" className="display mt-5 text-5xl tracking-[0.24em]">
            {room.code}
          </div>
          <div className="mt-2 text-[11px] uppercase tracking-[0.18em] text-white/35">
            or type the code at {origin.replace(/^https?:\/\//, "")}/join
          </div>
          <button
            onClick={() => void copy()}
            className="mt-4 rounded-full border border-white/15 px-4 py-2 text-xs font-bold text-white/60 transition hover:border-lime/50 hover:text-lime"
          >
            {copied ? "Link copied ✓" : "Copy join link"}
          </button>
          {local && (
            <div className="mt-4 rounded-2xl bg-orange/10 px-4 py-3 text-[11px] leading-relaxed text-orange">
              Phones can&apos;t reach localhost. Open this game on its public URL first, then the QR
              will point somewhere a phone can reach.
            </div>
          )}
        </section>

        <section className="card flex flex-col p-6 md:p-8">
          <div className="flex items-baseline justify-between gap-3">
            <h1 className="display text-3xl md:text-4xl">The cast</h1>
            <span className="text-xs uppercase tracking-[0.2em] text-white/35">
              {room.players.length}/6
            </span>
          </div>
          <p className="mt-2 text-sm text-white/45">
            Everyone scans the code, picks a name, and waits. This laptop is the stage — phones do
            the miming.
          </p>

          <div className="mt-5 flex-1 space-y-2">
            {room.players.length === 0 && (
              <div className="flex h-32 items-center justify-center rounded-2xl border border-dashed border-white/15 text-sm text-white/35">
                Waiting for the first phone…
              </div>
            )}
            {room.players.map((p, i) => (
              <div
                key={p.id}
                className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3"
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-lime text-sm font-black text-ink">
                  {i + 1}
                </span>
                <span className="font-bold">{p.name}</span>
                <span className="ml-auto text-[10px] font-bold uppercase tracking-[0.16em] text-lime">
                  joined
                </span>
              </div>
            ))}
          </div>

          <button
            onClick={() => void onStart()}
            disabled={busy || !enough}
            className="btn-primary mt-6 w-full"
          >
            {busy ? (
              <>
                <Spinner className="h-5 w-5" /> Starting…
              </>
            ) : enough ? (
              <>Start the show →</>
            ) : (
              <>Waiting for {missing} more player{missing === 1 ? "" : "s"}…</>
            )}
          </button>
          {error && (
            <p className="mt-3 rounded-xl bg-pink/10 px-4 py-2 text-sm text-pink">{error}</p>
          )}
          <div className="mt-4 text-center text-[11px] uppercase tracking-[0.18em] text-white/25">
            {room.theme} deck · {room.rounds_planned} round{room.rounds_planned === 1 ? "" : "s"} ·
            final round is the impostor
          </div>
        </section>
      </div>
    </main>
  );
}

const MIME_COPY: Record<string, string> = {
  pending: "Miming…",
  processing: "Foley artist at work",
  done: "Sound ready",
  failed: "Tape lost",
};

export function HostMimes({
  round,
  roundsPlanned,
  clips,
  onNext,
}: {
  round: Round;
  roundsPlanned: number;
  clips: Clip[];
  onNext: () => void;
}) {
  const allDone =
    clips.length > 0 && clips.every((c) => c.status === "done" || c.status === "failed");
  const recorded = clips.filter((c) => c.status !== "pending").length;

  return (
    <main className="stage flex min-h-[100svh] flex-col justify-center py-10">
      <div className="flex flex-col items-center text-center">
        <div className="chip">
          Round {round.number} of {roundsPlanned}
          {round.type === "impostor" && <span className="text-pink"> · impostor round</span>}
        </div>
        <h1 className="display mt-4 text-[clamp(2.6rem,6vw,4.8rem)]">
          Mimes in progress<span className="text-lime">…</span>
        </h1>
        <p className="mt-3 max-w-md text-white/45">
          Phones out. Everyone is miming on their own screen, in total silence. This laptop is the
          stage — it will play every sound.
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
                {MIME_COPY[clip.status] || clip.status}
              </div>
            </div>
          );
        })}
      </div>

      <div className="mx-auto mt-8 flex w-full max-w-2xl flex-col items-center gap-3">
        {allDone ? (
          <button onClick={onNext} className="btn-primary">
            Let&apos;s watch them →
          </button>
        ) : (
          <p className="text-xs uppercase tracking-[0.18em] text-white/30">
            {recorded} of {clips.length} mimes in · the show starts when everyone is done
          </p>
        )}
        {round.type === "impostor" && (
          <p className="text-center text-xs text-pink">
            One of these mimes is miming a decoy prompt. Nobody knows who — yet.
          </p>
        )}
      </div>
    </main>
  );
}

export function VoteWait({
  progress,
  busy,
  onReveal,
}: {
  progress: { votes_cast: number; total_players: number; all_voted: boolean } | null;
  busy: boolean;
  onReveal: () => Promise<void>;
}) {
  const cast = progress?.votes_cast ?? 0;
  const total = progress?.total_players ?? 0;
  const pct = total ? Math.round((cast / total) * 100) : 0;
  const left = Math.max(0, total - cast);

  return (
    <main className="stage flex min-h-[100svh] flex-col items-center justify-center py-10 text-center">
      <div className="chip-pink">The impostor vote</div>
      <h1 className="display mt-5 text-[clamp(2.6rem,7vw,5rem)] leading-[0.95]">
        Phones out.
        <br />
        <span className="text-pink">Vote in secret.</span>
      </h1>
      <p className="mt-4 max-w-md text-white/50">
        Everyone is accusing someone on their own phone. No peeking at your neighbour&apos;s screen.
      </p>

      <div className="mt-9 w-full max-w-md">
        <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-[0.18em] text-white/40">
          <span>{cast} votes in</span>
          <span>{total} players</span>
        </div>
        <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-white/10">
          <div
            className="h-full rounded-full bg-pink transition-all duration-500"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      <button
        onClick={() => void onReveal()}
        disabled={!progress?.all_voted || busy}
        className="btn-pink mt-9 min-w-[260px]"
      >
        {busy ? (
          <>
            <Spinner className="h-5 w-5" /> Reading the votes…
          </>
        ) : progress?.all_voted ? (
          <>Reveal the impostor →</>
        ) : (
          <>Waiting for {left} more vote{left === 1 ? "" : "s"}…</>
        )}
      </button>
    </main>
  );
}
