"use client";

import { useState } from "react";
import type { Health, MireloStatus, Theme } from "@/lib/types";
import { Logo, Spinner } from "./ui";

const THEMES: { id: Theme; label: string; blurb: string; color: string }[] = [
  { id: "kitchen", label: "Kitchen", blurb: "Pots, pans, questionable cooking", color: "#D8FF3E" },
  { id: "office", label: "Office", blurb: "Keyboards, staplers, printer rage", color: "#5CE1FF" },
  { id: "christmas", label: "Christmas", blurb: "Bells, wrapping, turkey carving", color: "#FF4FA3" },
  { id: "random", label: "Random", blurb: "Horses, kites and rubber ducks", color: "#FFB347" },
];

type Props = {
  onStart: (theme: Theme, names: string[], rounds: number) => Promise<void>;
  onCreateRoom: (theme: Theme, rounds: number) => Promise<void>;
  health: Health | null;
  mirelo: MireloStatus | null;
  onMireloKey: (key: string) => Promise<void>;
  busy: boolean;
  error: string;
};

export default function Lobby({
  onStart,
  onCreateRoom,
  health,
  mirelo,
  onMireloKey,
  busy,
  error,
}: Props) {
  const [mode, setMode] = useState<"phones" | "classic">("phones");
  const [names, setNames] = useState<string[]>(["", ""]);
  const [theme, setTheme] = useState<Theme>("random");
  const [rounds, setRounds] = useState(3);
  const [showKey, setShowKey] = useState(false);
  const [keyInput, setKeyInput] = useState("");
  const [keyBusy, setKeyBusy] = useState(false);
  const [keyError, setKeyError] = useState("");
  const [localError, setLocalError] = useState("");

  const updateName = (i: number, value: string) => {
    setNames((prev) => prev.map((n, idx) => (idx === i ? value : n)));
  };

  const start = async () => {
    if (mode === "phones") {
      setLocalError("");
      await onCreateRoom(theme, rounds);
      return;
    }
    const cleaned = names.map((n) => n.trim()).filter(Boolean);
    if (cleaned.length < 2) {
      setLocalError("Give us at least two players.");
      return;
    }
    setLocalError("");
    await onStart(theme, cleaned, rounds);
  };

  const saveKey = async () => {
    setKeyBusy(true);
    setKeyError("");
    try {
      await onMireloKey(keyInput.trim());
      setShowKey(false);
      setKeyInput("");
    } catch (e) {
      setKeyError(e instanceof Error ? e.message : "Could not save that key.");
    } finally {
      setKeyBusy(false);
    }
  };

  return (
    <main className="stage py-7 md:py-12">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <Logo />
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="chip">
            <span
              className={`h-2 w-2 rounded-full ${
                health?.clap_ready ? "bg-lime" : "bg-orange animate-pulseGlow"
              }`}
            />
            {health?.clap_ready ? "Judge ready" : "Judge warming up"}
          </span>
          <button
            onClick={() => setShowKey(true)}
            className={`chip transition hover:bg-white/10 ${
              mirelo?.configured ? "text-lime" : "text-orange"
            }`}
          >
            <span className={`h-2 w-2 rounded-full ${mirelo?.configured ? "bg-lime" : "bg-orange"}`} />
            {mirelo?.configured
              ? `Mirelo · ${mirelo.credits ?? "?"} credits`
              : "Demo sounds"}
          </button>
        </div>
      </header>

      <div className="mt-10 grid gap-8 lg:mt-16 lg:grid-cols-[1.02fr_0.98fr] lg:gap-14">
        <section className="flex flex-col justify-center">
          <div className="chip w-fit">
            {mode === "phones"
              ? "2–6 phones · one laptop stage · five silent seconds"
              : "2–6 players · one laptop · five silent seconds"}
          </div>
          <h1 className="display mt-6 text-[clamp(2.2rem,5vw,4.6rem)] title-shadow">
            MIME IT.
            <br />
            <span className="whitespace-nowrap text-lime">WE&apos;LL HEAR IT.</span>
          </h1>
          <p className="mt-6 max-w-xl text-xl leading-snug text-white/80 md:text-2xl">
            Charades asks <span className="text-white/45">what are you doing?</span> We ask{" "}
            <span className="text-pink">what does it sound like?</span>
          </p>
          <p className="mt-3 max-w-xl text-sm leading-relaxed text-white/45">
            Mime an action in total silence. A Mirelo Foley artist invents the sound it should
            make. An AI judge scores how clearly your body language read — then a coach tells you
            how to be louder without a single word.
          </p>

          <div className="mt-9 grid gap-3 sm:grid-cols-3">
            {[
              ["01", "Mime it", "Five seconds, no audio, no props."],
              ["02", "Hear it", "Mirelo builds the sound from your video."],
              ["03", "Score it", "CLAP + coach judge the read."],
            ].map(([num, title, body]) => (
              <div key={num} className="card-soft p-4">
                <div className="text-xs font-bold tracking-[0.2em] text-lime">{num}</div>
                <div className="mt-2 font-bold">{title}</div>
                <div className="mt-1 text-xs leading-relaxed text-white/45">{body}</div>
              </div>
            ))}
          </div>
        </section>

        <section className="card p-5 md:p-8">
          <div className="flex items-baseline justify-between gap-4">
            <h2 className="display text-3xl">Set up the show</h2>
            <span className="text-xs uppercase tracking-[0.2em] text-white/35">Lobby</span>
          </div>

          <div className="mt-7 grid grid-cols-2 gap-1 rounded-2xl bg-black/30 p-1">
            <button
              onClick={() => setMode("phones")}
              className={`rounded-xl px-3 py-2.5 text-sm font-bold transition ${
                mode === "phones" ? "bg-lime text-ink" : "text-white/45 hover:text-white"
              }`}
            >
              Phones · QR join
            </button>
            <button
              onClick={() => setMode("classic")}
              className={`rounded-xl px-3 py-2.5 text-sm font-bold transition ${
                mode === "classic" ? "bg-lime text-ink" : "text-white/45 hover:text-white"
              }`}
            >
              This laptop
            </button>
          </div>

          {mode === "phones" && (
            <div className="mt-5 rounded-2xl border border-lime/20 bg-lime/[0.05] p-4">
              <div className="text-sm font-bold text-lime">Scan to join</div>
              <p className="mt-1 text-xs leading-relaxed text-white/50">
                Create the room, then everyone scans the QR on the next screen and joins with their
                name. Phones record the mimes; this laptop becomes the theatre.
              </p>
            </div>
          )}

          {mode === "classic" && (
            <div className="mt-7">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold uppercase tracking-[0.2em] text-white/50">
                  Players
                </label>
                <span className="text-xs text-white/30">{names.length}/6</span>
              </div>
              <div className="mt-3 space-y-2">
                {names.map((name, i) => (
                  <div key={i} className="flex items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/5 text-sm font-bold text-white/50">
                      {i + 1}
                    </span>
                    <input
                      value={name}
                      onChange={(e) => updateName(i, e.target.value)}
                      placeholder={i === 0 ? "Priya" : i === 1 ? "Sam" : "Another legend"}
                      maxLength={24}
                      className="input py-3"
                    />
                    {names.length > 2 && (
                      <button
                        aria-label={`Remove player ${i + 1}`}
                        onClick={() => setNames((prev) => prev.filter((_, idx) => idx !== i))}
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white/30 transition hover:bg-white/10 hover:text-white"
                      >
                        ×
                      </button>
                    )}
                  </div>
                ))}
              </div>
              {names.length < 6 && (
                <button
                  onClick={() => setNames((prev) => [...prev, ""])}
                  className="mt-3 w-full rounded-2xl border border-dashed border-white/15 py-3 text-sm font-bold text-white/40 transition hover:border-lime/50 hover:text-lime"
                >
                  + Add player
                </button>
              )}
            </div>
          )}

          <div className="mt-7">
            <label className="text-xs font-bold uppercase tracking-[0.2em] text-white/50">
              Theme deck
            </label>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {THEMES.map((t) => {
                const selected = theme === t.id;
                return (
                  <button
                    key={t.id}
                    onClick={() => setTheme(t.id)}
                    className={`rounded-2xl border p-3 text-left transition ${
                      selected
                        ? "border-white/30 bg-white/[0.07]"
                        : "border-white/10 bg-black/20 hover:border-white/20"
                    }`}
                    style={selected ? { boxShadow: `inset 0 0 0 1px ${t.color}66` } : undefined}
                  >
                    <div className="flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full" style={{ background: t.color }} />
                      <span className="font-bold">{t.label}</span>
                    </div>
                    <div className="mt-1 line-clamp-2 text-[11px] leading-snug text-white/40">
                      {t.blurb}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-7 flex items-center justify-between gap-4">
            <div>
              <div className="text-xs font-bold uppercase tracking-[0.2em] text-white/50">Rounds</div>
              <div className="mt-1 text-[11px] text-white/35">
                Round {rounds} is the{" "}
                <span className="font-bold text-pink">Impostor Round</span> — one player gets a
                decoy prompt.
              </div>
            </div>
            <div className="flex gap-1 rounded-full bg-black/30 p-1">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  onClick={() => setRounds(n)}
                  className={`h-9 w-9 rounded-full text-sm font-bold transition ${
                    rounds === n ? "bg-lime text-ink" : "text-white/50 hover:text-white"
                  }`}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>

          <button onClick={start} disabled={busy} className="btn-primary mt-8 w-full">
            {busy ? (
              <>
                <Spinner className="h-5 w-5" /> Setting the stage…
              </>
            ) : mode === "phones" ? (
              <>Create the room →</>
            ) : (
              <>Start the show →</>
            )}
          </button>

          {(localError || error) && (
            <p className="mt-3 rounded-xl bg-pink/10 px-4 py-2 text-sm text-pink">
              {localError || error}
            </p>
          )}

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4 text-xs">
            <span className="flex items-center gap-2 text-white/40">
              {health?.clap_ready ? (
                <span className="h-2 w-2 rounded-full bg-lime" />
              ) : (
                <Spinner className="h-3 w-3 text-orange" />
              )}
              {health?.clap_ready ? "CLAP judge loaded" : "CLAP judge loading in the background"}
              {health?.judge_vision === "manus" && (
                <span className="rounded-full bg-cyan/10 px-2 py-0.5 font-bold uppercase tracking-[0.12em] text-cyan">
                  + body judge
                </span>
              )}
            </span>
            <button onClick={() => setShowKey(true)} className="font-bold text-white/60 hover:text-lime">
              {mirelo?.configured ? "Mirelo settings" : "Add a Mirelo key"}
            </button>
          </div>
        </section>
      </div>

      {showKey && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-5 backdrop-blur">
          <div className="card w-full max-w-md p-6">
            <h3 className="display text-2xl">Mirelo sound</h3>
            <p className="mt-2 text-sm leading-relaxed text-white/50">
              Paste a Mirelo API key to generate real Foley for every mime. Without one, the game
              runs on demo sounds so you can still play.
            </p>
            <div className="mt-4 rounded-2xl bg-white/5 p-3 text-xs text-white/40">
              Get a key at <span className="text-white/70">mirelo.ai/studio/api-keys</span>. It is
              stored only on this machine.
            </div>
            <input
              type="password"
              value={keyInput}
              onChange={(e) => setKeyInput(e.target.value)}
              placeholder="mre_..."
              className="input mt-4"
            />
            {mirelo?.configured && !keyError && (
              <p className="mt-2 text-xs text-lime">
                Connected · {mirelo.credits ?? "?"} credits available
              </p>
            )}
            {keyError && <p className="mt-2 text-xs text-pink">{keyError}</p>}
            <div className="mt-5 flex gap-2">
              <button
                onClick={saveKey}
                disabled={keyBusy || !keyInput.trim()}
                className="btn-primary flex-1 py-3 text-base"
              >
                {keyBusy ? <Spinner className="h-4 w-4" /> : "Save key"}
              </button>
              <button onClick={() => setShowKey(false)} className="btn-ghost">
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
