import type {
  Clip,
  Game,
  Health,
  ImpostorResult,
  LeaderRow,
  MireloStatus,
  Player,
  PlayerState,
  Round,
  RoomState,
  Summary,
  Theme,
} from "./types";

async function json<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let detail = res.statusText;
    try {
      const body = await res.json();
      detail = body.detail || detail;
    } catch {
      /* ignore */
    }
    throw new Error(detail);
  }
  return res.json();
}

export const api = {
  health: () => fetch("/api/health").then((r) => json<Health>(r)),

  mireloStatus: () => fetch("/api/mirelo/status").then((r) => json<MireloStatus>(r)),

  setMireloKey: (api_key: string) =>
    fetch("/api/mirelo/key", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ api_key }),
    }).then((r) => json<MireloStatus>(r)),

  createGame: (theme: Theme, players: string[], rounds: number) =>
    fetch("/api/games", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ theme, players, rounds }),
    }).then((r) => json<{ game: Game; players: Player[] }>(r)),

  createRound: (gameId: string) =>
    fetch(`/api/games/${gameId}/rounds`, { method: "POST" }).then((r) => json<Round>(r)),

  createRoom: (theme: Theme, rounds: number) =>
    fetch("/api/rooms", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ theme, rounds }),
    }).then((r) => json<{ room: RoomState }>(r)),

  getRoom: (code: string) => fetch(`/api/rooms/${code}`).then((r) => json<RoomState>(r)),

  joinRoom: (code: string, name: string) =>
    fetch(`/api/rooms/${code}/join`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    }).then((r) => json<{ player: Player; room: RoomState }>(r)),

  startRoom: (code: string) =>
    fetch(`/api/rooms/${code}/start`, { method: "POST" }).then((r) =>
      json<{ round: Round; players: Player[] }>(r),
    ),

  playerState: (playerId: string) =>
    fetch(`/api/players/${playerId}/state`).then((r) => json<PlayerState>(r)),

  openVote: (roundId: string) =>
    fetch(`/api/rounds/${roundId}/open-vote`, { method: "POST" }).then((r) =>
      json<{ ok: boolean }>(r),
    ),

  voteStatus: (roundId: string) =>
    fetch(`/api/rounds/${roundId}/vote-status`).then((r) =>
      json<{ votes_cast: number; total_players: number; all_voted: boolean; voters: string[] }>(r),
    ),

  endGame: (gameId: string) =>
    fetch(`/api/games/${gameId}/end`, { method: "POST" }).then((r) => json<{ ok: boolean }>(r)),

  getRound: (roundId: string) => fetch(`/api/rounds/${roundId}`).then((r) => json<Round>(r)),

  uploadClip: (roundId: string, playerId: string, blob: Blob) => {
    const fd = new FormData();
    fd.append("player_id", playerId);
    fd.append("video", blob, "mime.webm");
    return fetch(`/api/rounds/${roundId}/clips`, { method: "POST", body: fd }).then((r) =>
      json<{ clip_id: string; status: string }>(r),
    );
  },

  listClips: (roundId: string) =>
    fetch(`/api/rounds/${roundId}/clips`).then((r) =>
      json<{ clips: Clip[]; all_done: boolean; round_status: string }>(r),
    ),

  castVote: (roundId: string, voterId: string, suspectId: string) =>
    fetch(`/api/rounds/${roundId}/votes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ voter_id: voterId, suspect_id: suspectId }),
    }).then((r) => json<{ ok: boolean }>(r)),

  impostorResult: (roundId: string) =>
    fetch(`/api/rounds/${roundId}/impostor-result`).then((r) => json<ImpostorResult>(r)),

  leaderboard: (gameId: string) =>
    fetch(`/api/games/${gameId}/leaderboard`).then((r) => json<{ players: LeaderRow[] }>(r)),

  highlight: (gameId: string) =>
    fetch(`/api/games/${gameId}/highlight`, { method: "POST" }).then((r) =>
      json<{ reel_url: string }>(r),
    ),

  summary: (gameId: string) => fetch(`/api/games/${gameId}/summary`).then((r) => json<Summary>(r)),
};
