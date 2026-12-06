"use client";

import { useEffect, useRef, useState } from "react";
import type { Clip } from "@/lib/types";
import { FamilyBadge, ScoreCount, SparkIcon } from "./ui";

function scoreColor(score: number) {
  if (score >= 85) return "#D8FF3E";
  if (score >= 60) return "#5CE1FF";
  if (score >= 30) return "#FFB347";
  return "#FF4FA3";
}

export default function Reveal({
  clip,
  index,
  total,
  variant = "standard",
  onNext,
}: {
  clip: Clip;
  index: number;
  total: number;
  variant?: "standard" | "impostor";
  onNext: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [showScore, setShowScore] = useState(false);
  const isImpostorReveal = variant === "impostor";
  const failed = clip.status === "failed";
  const score = clip.score ?? 0;

  useEffect(() => {
    setShowScore(false);
    setPlaying(false);
    const t = setTimeout(() => setShowScore(true), 650);
    const v = videoRef.current;
    if (v) {
      v.currentTime = 0;
      v.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
    }
    return () => clearTimeout(t);
  }, [clip.id]);

  return (
    <main className="stage flex min-h-[100svh] flex-col justify-center py-7">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-xs font-bold uppercase tracking-[0.24em] text-pink">
            {isImpostorReveal ? "Impostor round · watch closely" : `Now playing · mime ${index + 1} of ${total}`}
          </div>
          <h2 className="display mt-1 text-4xl md:text-5xl">{clip.player_name}</h2>
        </div>
        <div className="flex items-center gap-2">
          {!isImpostorReveal && <FamilyBadge family={clip.family} />}
          {!isImpostorReveal && clip.sound_source && (
            <span className="chip text-[10px]">
              {clip.sound_source === "mirelo"
                ? "Mirelo Foley"
                : clip.sound_source === "fallback"
                  ? "Fallback sound"
                  : "Demo sound"}
            </span>
          )}
        </div>
      </div>

      <div className={`grid gap-4 ${isImpostorReveal ? "" : "lg:grid-cols-[1.45fr_0.8fr]"}`}>
        <div className="card scanlines overflow-hidden p-2">
          <div className="relative aspect-video overflow-hidden rounded-[22px] bg-black">
            {failed ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-8 text-center">
                <div className="display text-4xl text-pink">This mime got lost in the wash.</div>
                <div className="max-w-md text-sm text-white/40">
                  {clip.error || "The tape did not survive the pipeline."}
                </div>
              </div>
            ) : (
              <>
                <video
                  ref={videoRef}
                  src={clip.replay_url}
                  controls
                  playsInline
                  onPlay={() => setPlaying(true)}
                  onPause={() => setPlaying(false)}
                  onEnded={() => setPlaying(false)}
                  className="h-full w-full bg-black object-contain"
                />
                {!playing && (
                  <button
                    onClick={() => void videoRef.current?.play()}
                    className="absolute inset-0 flex items-center justify-center bg-black/30"
                    aria-label="Play replay with sound"
                  >
                    <span className="flex h-20 w-20 items-center justify-center rounded-full bg-lime text-3xl text-ink shadow-lime">
                      ▶
                    </span>
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        {!isImpostorReveal && (
          <aside className="card flex flex-col justify-between p-6">
            {!failed ? (
              <>
                <div>
                  <div className="text-xs font-bold uppercase tracking-[0.24em] text-white/35">
                    The AI judge says
                  </div>
                  <div className="mt-3 flex items-end gap-2">
                    <span
                      className="display text-[6.5rem] leading-none"
                      style={{ color: scoreColor(score) }}
                    >
                      {showScore ? <ScoreCount value={score} /> : 0}
                    </span>
                    <span className="mb-3 text-xl font-bold text-white/25">/100</span>
                  </div>
                  <div
                    className="mt-1 text-2xl font-bold"
                    style={{ color: scoreColor(score) }}
                  >
                    {clip.score_label}
                  </div>

                  {clip.vision_score !== null && clip.vision_score !== undefined && (
                    <div className="mt-3 space-y-2">
                      <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.18em]">
                        <span className="rounded-full bg-cyan/15 px-2.5 py-1 text-cyan">
                          Sound {clip.sound_score ?? "—"}
                        </span>
                        <span className="rounded-full bg-pink/15 px-2.5 py-1 text-pink">
                          Body {clip.vision_score}
                        </span>
                      </div>
                      {clip.vision_note && (
                        <div className="text-[11px] italic leading-snug text-white/35">
                          &ldquo;{clip.vision_note}&rdquo;
                        </div>
                      )}
                    </div>
                  )}

                  <div className="mt-5 rounded-2xl bg-white/5 p-4">
                    <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-white/35">
                      We heard
                    </div>
                    <div className="mt-1 text-lg font-bold">
                      {clip.heard_label || "…"}
                      {clip.heard_label === clip.prompt && (
                        <span className="ml-2 text-sm font-normal text-lime">right on the nose</span>
                      )}
                    </div>
                  </div>

                  {clip.top3.length > 0 && (
                    <div className="mt-4 space-y-1.5">
                      {clip.top3.map((t) => (
                        <div key={t.prompt} className="flex items-center gap-2 text-[11px]">
                          <span className="w-[46%] truncate text-white/45">{t.prompt}</span>
                          <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
                            <span
                              className="block h-full rounded-full bg-white/40"
                              style={{ width: `${Math.max(4, t.prob * 100)}%` }}
                            />
                          </span>
                          <span className="w-8 text-right tabular-nums text-white/30">
                            {Math.round(t.prob * 100)}%
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <div className="mt-5 text-[11px] text-white/30">
                  Prompt: <span className="text-white/60">{clip.prompt}</span>
                </div>
              </>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center text-center">
                <div className="display text-7xl text-white/15">0</div>
                <div className="mt-2 font-bold text-white/50">No sound, no score</div>
                <div className="mt-2 text-xs text-white/30">
                  The game moves on. The highlight reel will remember.
                </div>
              </div>
            )}
          </aside>
        )}
      </div>

      {!isImpostorReveal && clip.coach_tip && (
        <div className="mt-4 flex items-start gap-4 rounded-3xl border border-lime/20 bg-lime/[0.06] p-5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-lime text-ink">
            <SparkIcon className="h-6 w-6" />
          </div>
          <div className="flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <div className="text-[10px] font-bold uppercase tracking-[0.22em] text-lime">
                Coach&apos;s note
              </div>
              {clip.coach_focus && (
                <span className="rounded-full bg-black/30 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.15em] text-white/45">
                  {clip.coach_focus}
                </span>
              )}
            </div>
            <div className="mt-1 text-lg font-medium text-white/85">{clip.coach_tip}</div>
          </div>
        </div>
      )}

      <div className="mt-5 flex items-center justify-between">
        <div className="text-xs text-white/25">
          {isImpostorReveal ? "Prompt stays secret until the vote." : "Sound generated from the video alone."}
        </div>
        <button onClick={onNext} className="btn-primary">
          {index + 1 < total ? (isImpostorReveal ? "Next mime →" : "Next reveal →") : isImpostorReveal ? "To the vote →" : "Round scores →"}
        </button>
      </div>
    </main>
  );
}
