"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import type {
  Clip,
  Game as GameType,
  Health,
  ImpostorResult,
  LeaderRow,
  MireloStatus,
  Player,
  RoomState,
  Round,
  Summary,
  Theme,
} from "@/lib/types";
import EndScreen from "./EndScreen";
import { ImpostorResult as ImpostorResultScreen, Vote, VotePass } from "./Impostor";
import Lobby from "./Lobby";
import Recorder from "./Recorder";
import Reveal from "./Reveal";
import { HostMimes, RoomSetup, VoteWait } from "./Room";
import Scoreboard from "./Scoreboard";
import { Handoff, PassScreen, PromptCard, Waiting } from "./Screens";

type Phase =
  | "lobby"
  | "room"
  | "hostMimes"
  | "pass"
  | "card"
  | "record"
  | "handoff"
  | "waiting"
  | "reveal"
  | "roundEnd"
  | "impostorReveal"
  | "votePass"
  | "vote"
  | "voteWait"
  | "impostorResult"
  | "end";

export default function Game() {
  const [phase, setPhase] = useState<Phase>("lobby");
  const [mode, setMode] = useState<"classic" | "phones">("classic");
  const [health, setHealth] = useState<Health | null>(null);
  const [mirelo, setMirelo] = useState<MireloStatus | null>(null);
  const [game, setGame] = useState<GameType | null>(null);
  const [room, setRoom] = useState<RoomState | null>(null);
  const [players, setPlayers] = useState<Player[]>([]);
  const [round, setRound] = useState<Round | null>(null);
  const [clips, setClips] = useState<Clip[]>([]);
  const [voteProgress, setVoteProgress] = useState<{
    votes_cast: number;
    total_players: number;
    all_voted: boolean;
  } | null>(null);
  const [playerIndex, setPlayerIndex] = useState(0);
  const [revealIndex, setRevealIndex] = useState(0);
  const [voterIndex, setVoterIndex] = useState(0);
  const [voteBusy, setVoteBusy] = useState(false);
  const [result, setResult] = useState<ImpostorResult | null>(null);
  const [leaders, setLeaders] = useState<LeaderRow[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [generating, setGenerating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const phaseRef = useRef<Phase>("lobby");
  phaseRef.current = phase;

  const refreshHealth = useCallback(async () => {
    try {
      setHealth(await api.health());
    } catch {
      /* server may still be booting */
    }
  }, []);

  useEffect(() => {
    void refreshHealth();
    const id = setInterval(() => void refreshHealth(), 8000);
    return () => clearInterval(id);
  }, [refreshHealth]);

  useEffect(() => {
    api.mireloStatus().then(setMirelo).catch(() => undefined);
  }, []);

  const handleStart = async (theme: Theme, names: string[], rounds: number) => {
    setBusy(true);
    setError("");
    try {
      const created = await api.createGame(theme, names, rounds);
      setGame(created.game);
      setPlayers(created.players);
      const first = await api.createRound(created.game.id);
      setRound(first);
      setClips([]);
      setPlayerIndex(0);
      setRevealIndex(0);
      setVoterIndex(0);
      setResult(null);
      setSummary(null);
      setPhase("pass");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not start the game");
    } finally {
      setBusy(false);
    }
  };

  const handleMireloKey = async (key: string) => {
    const status = await api.setMireloKey(key);
    setMirelo(status);
    if (status.error) {
      throw new Error(status.error);
    }
  };

  const handleCreateRoom = async (theme: Theme, rounds: number) => {
    setBusy(true);
    setError("");
    try {
      const data = await api.createRoom(theme, rounds);
      setMode("phones");
      setRoom(data.room);
      setGame({
        id: data.room.code,
        theme: data.room.theme,
        rounds_planned: data.room.rounds_planned,
        status: data.room.status,
      });
      setPlayers([]);
      setPhase("room");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create the room");
    } finally {
      setBusy(false);
    }
  };

  const handleStartRoom = async () => {
    if (!room) return;
    setBusy(true);
    setError("");
    try {
      const data = await api.startRoom(room.code);
      setPlayers(data.players);
      setRound(data.round);
      setClips([]);
      setRevealIndex(0);
      setVoterIndex(0);
      setResult(null);
      setPhase("hostMimes");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not start the show");
    } finally {
      setBusy(false);
    }
  };

  const currentPlayer = players[playerIndex];
  const currentAssignment = round?.assignments.find((a) => a.player_id === currentPlayer?.id);

  const handleRecorded = async (blob: Blob) => {
    if (!round || !currentPlayer) return;
    await api.uploadClip(round.id, currentPlayer.id, blob);
    setPhase("handoff");
  };

  const handleHandoffNext = () => {
    if (playerIndex + 1 < players.length) {
      setPlayerIndex(playerIndex + 1);
      setPhase("pass");
    } else {
      setPhase("waiting");
    }
  };

  // Poll while the Foley artist finishes the round.
  useEffect(() => {
    if (phase !== "waiting" || !round || !game) return;
    let cancelled = false;
    let finished = false;

    const poll = async () => {
      try {
        const data = await api.listClips(round.id);
        if (cancelled || finished) return;
        setClips(data.clips);
        if (data.all_done) {
          finished = true;
          const board = await api.leaderboard(game.id);
          if (cancelled) return;
          setLeaders(board.players);
          setRevealIndex(0);
          setPhase(round.type === "impostor" ? "impostorReveal" : "reveal");
        }
      } catch {
        /* keep polling through transient errors */
      }
    };

    void poll();
    const id = setInterval(() => void poll(), 1000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [phase, round, game]);

  const roomCode = room?.code;

  // Host room lobby: watch phones join.
  useEffect(() => {
    if (phase !== "room" || !roomCode) return;
    let cancelled = false;
    const poll = async () => {
      try {
        const next = await api.getRoom(roomCode);
        if (!cancelled) setRoom(next);
      } catch {
        /* keep waiting */
      }
    };
    void poll();
    const id = setInterval(() => void poll(), 2000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [phase, roomCode]);

  // Phones mode: watch the mimes come in.
  useEffect(() => {
    if (phase !== "hostMimes" || !round) return;
    let cancelled = false;
    const poll = async () => {
      try {
        const data = await api.listClips(round.id);
        if (!cancelled) setClips(data.clips);
      } catch {
        /* keep polling */
      }
    };
    void poll();
    const id = setInterval(() => void poll(), 1000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [phase, round]);

  // Phones mode: watch votes land.
  useEffect(() => {
    if (phase !== "voteWait" || !round) return;
    let cancelled = false;
    const poll = async () => {
      try {
        const data = await api.voteStatus(round.id);
        if (!cancelled) setVoteProgress(data);
      } catch {
        /* keep polling */
      }
    };
    void poll();
    const id = setInterval(() => void poll(), 1000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [phase, round]);

  const handleRevealNext = async () => {
    if (!round || !game) return;
    if (revealIndex + 1 < clips.length) {
      setRevealIndex(revealIndex + 1);
      return;
    }
    try {
      const board = await api.leaderboard(game.id);
      setLeaders(board.players);
    } catch {
      /* show existing board */
    }
    setPhase("roundEnd");
  };

  const startNextRound = async () => {
    if (!game || !round) return;
    setBusy(true);
    setError("");
    try {
      const next = await api.createRound(game.id);
      setRound(next);
      setClips([]);
      setPlayerIndex(0);
      setRevealIndex(0);
      setVoterIndex(0);
      setResult(null);
      setPhase(mode === "phones" ? "hostMimes" : "pass");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create the next round");
    } finally {
      setBusy(false);
    }
  };

  const finishGame = async () => {
    if (!game) return;
    if (mode === "phones") {
      try {
        await api.endGame(game.id);
      } catch {
        /* the summary still works */
      }
    }
    try {
      const data = await api.summary(game.id);
      setSummary(data);
    } catch {
      /* still show what we have */
    }
    setPhase("end");
  };

  const handleRoundEndNext = async () => {
    if (!game || !round) return;
    if (round.number < game.rounds_planned) {
      await startNextRound();
    } else {
      await finishGame();
    }
  };

  const handleVote = async (suspectId: string) => {
    if (!round) return;
    const voter = players[voterIndex];
    if (!voter) return;
    setVoteBusy(true);
    try {
      await api.castVote(round.id, voter.id, suspectId);
      if (voterIndex + 1 < players.length) {
        setVoterIndex(voterIndex + 1);
        setPhase("votePass");
      } else {
        const data = await api.impostorResult(round.id);
        setResult(data);
        setPhase("impostorResult");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Vote failed");
    } finally {
      setVoteBusy(false);
    }
  };

  const handleImpostorNext = async () => {
    if (game) {
      try {
        const board = await api.leaderboard(game.id);
        setLeaders(board.players);
      } catch {
        /* ignore */
      }
    }
    setPhase("roundEnd");
  };

  const handleStartReveal = () => {
    if (!round) return;
    setRevealIndex(0);
    setPhase(round.type === "impostor" ? "impostorReveal" : "reveal");
  };

  const handleRevealImpostor = async () => {
    if (!round) return;
    setBusy(true);
    setError("");
    try {
      const data = await api.impostorResult(round.id);
      setResult(data);
      setPhase("impostorResult");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read the votes");
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateReel = async () => {
    if (!game) return;
    setGenerating(true);
    setError("");
    try {
      await api.highlight(game.id);
      setSummary(await api.summary(game.id));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not build the highlight reel");
    } finally {
      setGenerating(false);
    }
  };

  const roundScores: Record<string, number> = {};
  if (round) {
    for (const p of players) {
      roundScores[p.id] = clips
        .filter((c) => c.player_id === p.id)
        .reduce((sum, c) => sum + (c.score || 0), 0);
    }
  }

  const render = () => {
    switch (phase) {
      case "lobby":
        return (
          <Lobby
            onStart={handleStart}
            onCreateRoom={handleCreateRoom}
            health={health}
            mirelo={mirelo}
            onMireloKey={handleMireloKey}
            busy={busy}
            error={error}
          />
        );

      case "room":
        return room ? (
          <RoomSetup room={room} busy={busy} error={error} onStart={handleStartRoom} />
        ) : null;

      case "hostMimes":
        return round ? (
          <HostMimes
            round={round}
            roundsPlanned={game?.rounds_planned || 1}
            clips={clips}
            onNext={handleStartReveal}
          />
        ) : null;

      case "pass":
        return (
          <PassScreen
            playerName={currentPlayer?.name || ""}
            roundNumber={round?.number || 1}
            roundsPlanned={game?.rounds_planned || 3}
            impostor={round?.type === "impostor"}
            onReady={() => setPhase("card")}
          />
        );

      case "card":
        return currentAssignment ? (
          <PromptCard
            playerName={currentPlayer.name}
            prompt={currentAssignment.prompt}
            family={currentAssignment.family}
            onReady={() => setPhase("record")}
          />
        ) : null;

      case "record":
        return currentAssignment ? (
          <Recorder
            playerName={currentPlayer.name}
            prompt={currentAssignment.prompt}
            onDone={handleRecorded}
          />
        ) : null;

      case "handoff":
        return (
          <Handoff
            playerName={currentPlayer?.name || ""}
            nextName={players[playerIndex + 1]?.name}
            isLast={playerIndex + 1 >= players.length}
            onNext={handleHandoffNext}
          />
        );

      case "waiting":
        return round ? <Waiting clips={clips} round={round} /> : null;

      case "reveal": {
        const clip = clips[revealIndex];
        return clip ? (
          <Reveal clip={clip} index={revealIndex} total={clips.length} onNext={() => void handleRevealNext()} />
        ) : null;
      }

      case "impostorReveal": {
        const clip = clips[revealIndex];
        return clip ? (
          <Reveal
            clip={clip}
            index={revealIndex}
            total={clips.length}
            variant="impostor"
            onNext={() => {
              if (revealIndex + 1 < clips.length) setRevealIndex(revealIndex + 1);
              else if (mode === "phones" && round) {
                void api
                  .openVote(round.id)
                  .then(() => {
                    setVoteProgress(null);
                    setPhase("voteWait");
                  })
                  .catch((e) =>
                    setError(e instanceof Error ? e.message : "Could not open the vote"),
                  );
              } else {
                setVoterIndex(0);
                setPhase("votePass");
              }
            }}
          />
        ) : null;
      }

      case "votePass":
        return (
          <VotePass
            voterName={players[voterIndex]?.name || ""}
            onReady={() => setPhase("vote")}
          />
        );

      case "vote":
        return round && players[voterIndex] ? (
          <Vote
            voter={players[voterIndex]}
            players={players}
            clips={clips}
            onVote={handleVote}
            busy={voteBusy}
          />
        ) : null;

      case "voteWait":
        return round ? (
          <VoteWait progress={voteProgress} busy={busy} onReveal={handleRevealImpostor} />
        ) : null;

      case "impostorResult":
        return result ? (
          <ImpostorResultScreen result={result} players={players} onNext={() => void handleImpostorNext()} />
        ) : null;

      case "roundEnd":
        return (
          <Scoreboard
            players={leaders}
            roundNumber={round?.number}
            roundScores={roundScores}
            title={
              round?.type === "impostor"
                ? "The impostor round, settled"
                : round
                  ? `Round ${round.number} scores`
                  : "Scores"
            }
            subtitle={
              round && round.number < (game?.rounds_planned || 0)
                ? "Total points so far. The next prompt deck is getting warmed up."
                : "Every point counts. Let's see the damage."
            }
            onNext={() => void handleRoundEndNext()}
            nextLabel={
              round && game && round.number < game.rounds_planned
                ? `Start round ${round.number + 1} →`
                : "Final results →"
            }
          />
        );

      case "end":
        return (
          <EndScreen
            summary={summary}
            generating={generating}
            onGenerateReel={handleGenerateReel}
            onRestart={() => window.location.reload()}
          />
        );

      default:
        return null;
    }
  };

  return (
    <>
      {render()}
      {error && phase !== "lobby" && (
        <div className="fixed bottom-4 left-1/2 z-50 w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 rounded-2xl border border-pink/40 bg-pink/15 px-4 py-3 text-sm text-white backdrop-blur">
          <div className="flex items-start justify-between gap-3">
            <span>{error}</span>
            <button onClick={() => setError("")} className="text-white/50 hover:text-white">
              ×
            </button>
          </div>
        </div>
      )}
    </>
  );
}
