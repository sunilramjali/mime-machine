export type Game = {
  id: string;
  theme: string;
  rounds_planned: number;
  status: string;
};

export type Player = {
  id: string;
  game_id: string;
  name: string;
  seat: number;
  total_score: number;
};

export type Assignment = {
  clip_id: string;
  player_id: string;
  player_name: string;
  prompt: string;
  family: string;
  is_impostor: boolean;
};

export type Round = {
  id: string;
  game_id: string;
  number: number;
  type: "standard" | "impostor";
  status: string;
  assignments: Assignment[];
};

export type Top3 = { prompt: string; prob: number };

export type Clip = {
  id: string;
  player_id: string;
  player_name: string;
  prompt: string;
  family: string;
  is_impostor: boolean;
  status: "pending" | "processing" | "done" | "failed";
  score: number | null;
  sound_score: number | null;
  vision_score: number | null;
  vision_note: string;
  score_label: string;
  heard_label: string;
  coach_tip: string;
  coach_focus: string;
  top3: Top3[];
  sound_source: string;
  error: string;
  replay_url: string;
};

export type FamilyScore = { family: string; ema: number; attempts: number };

export type LeaderRow = {
  id: string;
  name: string;
  total_score: number;
  superpower: { family: string; ema: number } | null;
  kryptonite: { family: string; ema: number } | null;
  families: FamilyScore[];
};

export type ImpostorResult = {
  round_id: string;
  impostor_id: string;
  impostor_name: string;
  caught: boolean;
  votes_for_impostor: number;
  total_votes: number;
  vote_counts: Record<string, number>;
  correct_voters: string[];
  impostor_points: number;
  prompts: { player_id: string; player_name: string; prompt: string; is_impostor: boolean }[];
  votes: { voter_id: string; suspect_id: string }[];
};

export type Summary = {
  game: Game;
  players: LeaderRow[];
  reel_url: string;
};

export type Health = {
  status: string;
  clap_ready: boolean;
  clap_error: string;
  mirelo_configured: boolean;
  demo_mode: boolean;
  coach_configured: boolean;
  coach_model: string;
  judge_vision: string;
};

export type MireloStatus = {
  configured: boolean;
  credits: number | null;
  spend_capacity?: number | null;
  error: string;
};

export type Theme = "kitchen" | "office" | "christmas" | "random";

export type RoomPlayer = { id: string; name: string; seat: number };

export type RoomState = {
  code: string;
  theme: string;
  rounds_planned: number;
  status: "lobby" | "playing" | "finished";
  players: RoomPlayer[];
  round_count: number;
  current_round: {
    id: string;
    number: number;
    type: "standard" | "impostor";
    status: string;
  } | null;
};

export type PlayerState = {
  player: { id: string; name: string };
  room: {
    code: string;
    theme: string;
    rounds_planned: number;
    status: "lobby" | "playing" | "finished";
    player_count: number;
  };
  round: {
    id: string;
    number: number;
    type: "standard" | "impostor";
    status: string;
  } | null;
  assignment: { prompt: string; family: string } | null;
  clip_status: "pending" | "processing" | "done" | "failed" | null;
  phase: "waiting" | "record" | "processing" | "done" | "vote" | "voted" | "over";
  vote: { voted: boolean; suspects: { id: string; name: string }[] } | null;
};
