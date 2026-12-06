"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { api } from "@/lib/api";
import type { Player, PlayerState, RoomState } from "@/lib/types";
import Recorder from "./Recorder";
import { PromptCard } from "./Screens";
import { Logo, Spinner } from "./ui";

export default function JoinRoom({ code }: { code: string }) {
  const [room, setRoom] = useState<RoomState | null>(null);
  const [player, setPlayer] = useState<Player | null>(null);
  const [state, setState] = useState<PlayerState | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [recording, setRecording] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [lostSeat, setLostSeat] = useState(false);

  const storageKey = `mime-player-${code}`;

  useEffect(() => {
    const saved = window.localStorage.getItem(storageKey);
    if (saved) {
      try {
        setPlayer(JSON.parse(saved) as Player);
      } catch {
        window.localStorage.removeItem(storageKey);
      }
    }
    api
      .getRoom(code)
      .then(setRoom)
      .catch((e) => setError(e instanceof Error ? e.message : "Room not found"))
      .finally(() => setLoading(false));
  }, [code, storageKey]);

  // Poll the player's own state: prompt, clip status, vote.
  useEffect(() => {
    if (!player) return;
    let cancelled = false;
    const poll = async () => {
      try {
        const next = await api.playerState(player.id);
        if (!cancelled) {
          setState(next);
          setLostSeat(false);
        }
      } catch {
        if (!cancelled) setLostSeat(true);
      }
    };
    void poll();
    const id = setInterval(poll, 1500);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [player]);

  // Keep the cast list fresh in the waiting room.
  useEffect(() => {
    if (!player || state?.phase !== "waiting") return;
    let cancelled = false;
    const poll = async () => {
      try {
        const next = await api.getRoom(code);
        if (!cancelled) setRoom(next);
      } catch {
        /* ignore */
      }
    };
    void poll();
    const id = setInterval(poll, 3000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [player, state?.phase, code]);

  // A new round resets the local recording/vote state.
  useEffect(() => {
    setRecording(false);
    setSelected(null);
  }, [state?.round?.id]);

  const join = async () => {
    if (!name.trim()) {
      setError("Pick a name first.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const data = await api.joinRoom(code, name.trim());
      setPlayer(data.player);
      setRoom(data.room);
      window.localStorage.setItem(storageKey, JSON.stringify(data.player));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not join this room");
    } finally {
      setBusy(false);
    }
  };

  const activeRoundId = state?.round?.id;
  const activePlayerId = player?.id;
  const upload = useCallback(
    async (blob: Blob) => {
      if (!activeRoundId || !activePlayerId) return;
      await api.uploadClip(activeRoundId, activePlayerId, blob);
      setRecording(false);
      setState((prev) =>
        prev ? { ...prev, phase: "processing", clip_status: "processing" } : prev,
      );
    },
    [activeRoundId, activePlayerId],
  );

  const vote = async () => {
    if (!state?.round || !player || !selected) return;
    setBusy(true);
    setError("");
    try {
      await api.castVote(state.round.id, player.id, selected);
      setState((prev) =>
        prev && prev.vote
          ? { ...prev, phase: "voted", vote: { ...prev.vote, voted: true } }
          : prev,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Vote failed");
    } finally {
      setBusy(false);
    }
  };

  const shell = (children: ReactNode) => (
    <main className="stage flex min-h-[100svh] flex-col py-6">
      <header className="flex items-center justify-between">
        <Logo compact />
        <span className="chip">Room {code}</span>
      </header>
      <div className="flex flex-1 flex-col justify-center">{children}</div>
    </main>
  );

  if (loading) {
    return shell(
      <div className="flex flex-col items-center gap-3 text-center">
        <Spinner className="h-8 w-8 text-lime" />
        <div className="text-sm text-white/40">Finding room {code}…</div>
      </div>,
    );
  }

  if (!room) {
    return shell(
      <div className="mx-auto max-w-sm text-center">
        <div className="display text-4xl">No such room.</div>
        <p className="mt-3 text-sm text-white/45">
          {error || "Check the code on the big screen and try again."}
        </p>
      </div>,
    );
  }

  if (!player || lostSeat) {
    const closed = room.status !== "lobby";
    return shell(
      <div className="mx-auto w-full max-w-sm">
        <div className="text-xs font-bold uppercase tracking-[0.24em] text-pink">
          You&apos;re joining
        </div>
        <h1 className="display mt-2 text-4xl">
          {room.code}
          <span className="text-lime">.</span>
        </h1>
        <p className="mt-2 text-sm text-white/45">
          {room.players.length} player{room.players.length === 1 ? "" : "s"} in the room ·{" "}
          {room.theme} deck
        </p>

        {closed ? (
          <div className="card mt-6 p-5 text-sm text-white/60">
            This game already started. Ask the host to start a new room if you want in.
          </div>
        ) : (
          <>
            <label className="mt-7 block text-xs font-bold uppercase tracking-[0.2em] text-white/50">
              Your name
            </label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void join();
              }}
              placeholder="Your name"
              maxLength={24}
              autoFocus
              className="input mt-2 py-4 text-lg"
            />
            <button
              onClick={() => void join()}
              disabled={busy || !name.trim()}
              className="btn-primary mt-4 w-full"
            >
              {busy ? (
                <>
                  <Spinner className="h-5 w-5" /> Joining…
                </>
              ) : (
                <>Join the cast →</>
              )}
            </button>
          </>
        )}
        {error && (
          <p className="mt-3 rounded-xl bg-pink/10 px-4 py-2 text-sm text-pink">{error}</p>
        )}
        {lostSeat && !closed && (
          <p className="mt-3 rounded-xl bg-orange/10 px-4 py-2 text-xs text-orange">
            We lost your seat. Join again with your name.
          </p>
        )}
      </div>,
    );
  }

  if (!state) {
    return shell(
      <div className="flex flex-col items-center gap-3 text-center">
        <Spinner className="h-8 w-8 text-lime" />
        <div className="text-sm text-white/40">Taking your seat…</div>
      </div>,
    );
  }

  if (state.phase === "waiting") {
    return shell(
      <div className="mx-auto w-full max-w-sm text-center">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-lime text-3xl text-ink">
          ✓
        </div>
        <h1 className="display mt-5 text-4xl">You&apos;re in, {state.player.name}.</h1>
        <p className="mt-2 text-sm text-white/45">
          Keep this tab open. The host starts the show when the cast is ready.
        </p>
        <div className="card mt-6 p-4 text-left">
          <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-white/35">
            In the room
          </div>
          <div className="mt-2 space-y-1.5">
            {room.players.map((p) => (
              <div key={p.id} className="flex items-center justify-between text-sm">
                <span className={p.id === state.player.id ? "font-bold text-lime" : "text-white/70"}>
                  {p.name}
                  {p.id === state.player.id ? " (you)" : ""}
                </span>
                <span className="text-white/20">✓</span>
              </div>
            ))}
          </div>
        </div>
        <div className="mt-6 flex items-center justify-center gap-2 text-xs text-white/30">
          <Spinner className="h-3 w-3" /> Waiting for the host…
        </div>
      </div>,
    );
  }

  if (state.phase === "record" && state.assignment && state.round) {
    if (recording) {
      return (
        <Recorder playerName={state.player.name} prompt={state.assignment.prompt} onDone={upload} />
      );
    }
    return (
      <PromptCard
        playerName={state.player.name}
        prompt={state.assignment.prompt}
        family={state.assignment.family}
        onReady={() => setRecording(true)}
      />
    );
  }

  if (state.phase === "processing") {
    return shell(
      <div className="mx-auto max-w-sm text-center">
        <Spinner className="mx-auto h-12 w-12 text-lime" />
        <h1 className="display mt-6 text-4xl">Mime received.</h1>
        <p className="mt-3 text-sm leading-relaxed text-white/50">
          The Foley artist is building a sound for round {state.round?.number}. Keep this tab open —
          your next prompt appears here automatically.
        </p>
        <div className="mt-6 text-xs uppercase tracking-[0.2em] text-white/25">
          Look at the big screen
        </div>
      </div>,
    );
  }

  if (state.phase === "done") {
    const failed = state.clip_status === "failed";
    return shell(
      <div className="mx-auto max-w-sm text-center">
        <div
          className={`mx-auto flex h-16 w-16 items-center justify-center rounded-full text-3xl ${
            failed ? "bg-pink text-white" : "bg-lime text-ink"
          }`}
        >
          {failed ? "!" : "✓"}
        </div>
        <h1 className="display mt-5 text-4xl">
          {failed ? "Tape lost." : "Sound ready."}
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-white/50">
          {failed
            ? "Your clip did not survive the pipeline. The show goes on — watch the big screen."
            : "Your replay is in the theatre. Watch the big screen for the reveal."}
        </p>
        <div className="mt-6 flex items-center justify-center gap-2 text-xs uppercase tracking-[0.2em] text-white/25">
          <Spinner className="h-3 w-3" /> Waiting for the next round
        </div>
      </div>,
    );
  }

  if (state.phase === "vote" && state.vote) {
    return shell(
      <div className="mx-auto w-full max-w-sm">
        <div className="text-center">
          <div className="text-xs font-bold uppercase tracking-[0.24em] text-pink">
            {state.player.name}, who is faking it?
          </div>
          <h1 className="display mt-2 text-3xl">Tap your suspect</h1>
        </div>
        <div className="mt-5 space-y-2">
          {state.vote.suspects.map((p) => {
            const isSelected = selected === p.id;
            return (
              <button
                key={p.id}
                onClick={() => setSelected(p.id)}
                className={`flex w-full items-center justify-between rounded-2xl border-2 px-4 py-3 text-left transition ${
                  isSelected
                    ? "border-pink bg-pink/10"
                    : "border-white/10 bg-white/[0.03] active:border-white/30"
                }`}
              >
                <span className="font-bold">{p.name}</span>
                <span className={isSelected ? "text-pink" : "text-white/20"}>
                  {isSelected ? "●" : "○"}
                </span>
              </button>
            );
          })}
        </div>
        <button
          onClick={() => void vote()}
          disabled={!selected || busy}
          className="btn-pink mt-5 w-full"
        >
          {busy ? (
            <>
              <Spinner className="h-5 w-5" /> Locking it in…
            </>
          ) : selected ? (
            `Accuse ${state.vote.suspects.find((p) => p.id === selected)?.name} →`
          ) : (
            "Pick someone first"
          )}
        </button>
        {error && (
          <p className="mt-3 rounded-xl bg-pink/10 px-4 py-2 text-sm text-pink">{error}</p>
        )}
      </div>,
    );
  }

  if (state.phase === "voted") {
    return shell(
      <div className="mx-auto max-w-sm text-center">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-lime text-3xl text-ink">
          ✓
        </div>
        <h1 className="display mt-5 text-4xl">Vote locked.</h1>
        <p className="mt-3 text-sm text-white/50">
          No take-backs. Watch the big screen for the impostor reveal.
        </p>
      </div>,
    );
  }

  return shell(
    <div className="mx-auto max-w-sm text-center">
      <div className="display text-4xl">That&apos;s a wrap.</div>
      <p className="mt-3 text-sm text-white/50">
        The highlight reel is on the big screen. Thanks for miming, {state.player.name}.
      </p>
    </div>,
  );
}
