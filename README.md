# Mime Machine

A one-laptop party game built for the Manus 2.0 + Mirelo one-day game jam. Players mime an action in total silence for five seconds. Mirelo invents the Foley sound from the video, a CLAP judge scores how clearly the body language read, and a coach gives one physical tip. Then the group watches the replays, votes out an impostor, and leaves with a highlight reel.

**Stack:** Next.js 14 + Tailwind frontend · FastAPI + SQLModel backend · SQLite · ffmpeg · CLAP (`laion/clap-htsat-unfused`) · Mirelo video-to-SFX REST v3 · OpenAI-compatible or Anthropic coach.

![Mime Machine lobby](docs/lobby.webp)

## Demo

- **45-second narrated explainer:** [`demo/mime-machine-explainer.mp4`](demo/mime-machine-explainer.mp4) — voice-over walkthrough of what the game is, how the Foley judge works, the impostor round and the highlight reel.
- **65-second demo video:** [`demo/mime-machine-demo.mp4`](demo/mime-machine-demo.mp4) — a real recorded game (room F3GXY9) cut together with captions: Maya mimes "Wash the dishes" for 45, Leo mimes "Chop an onion" for 62, and the impostor escapes with 1 of 2 votes.
- **Read-only demo site:** https://mimedemo-ibxxjrwl.manus.space — the same run told as a scrollable page, with the replays, the reveal screens and an interactive sample round. Ask the host for access if the link is still private.

## Quick start

```bash
./start.sh
```

Open **http://localhost:3000**. The first run creates the Python environment, installs frontend packages, and downloads the CLAP weights (roughly 600 MB, one time). The backend API and docs are at http://localhost:8000 and http://localhost:8000/docs.

Manual start:

```bash
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/uvicorn backend.main:app --host 127.0.0.1 --port 8000

cd frontend
npm install
npm run dev        # or: npm run build && npm run start
```

Requirements: Python 3.11+, Node 18+, ffmpeg, and a browser with camera access (localhost or HTTPS).

## How to play

1. Pick a theme deck and 1–5 rounds. The final round is always the Impostor Round — even a quick one-round game. Then either create a QR room (below) or type 2–6 names for the pass-the-laptop flow.
2. Each player sees their prompt privately — on their own phone in QR mode, or by passing the laptop in classic mode — gets a 3-2-1 countdown, and records five seconds of silent video. The recorder requests video only; the microphone is never opened.
3. The backend normalizes the clip, gets a Foley sound, muxes the replay, scores it, and writes a coach's tip.
4. The theatre reveal plays each replay with sound, score, top guesses, and the tip. A round scoreboard follows.
5. In the impostor round, players replay the mimes without scores or prompts, vote in secret on their phones (or by passing the laptop in classic mode), and then see who was faking it.
6. The end screen crowns the winner, shows each player's superpower and kryptonite, and renders a downloadable highlight reel.

If no camera is available, the recorder offers a canvas-based demo mime so the whole game can still be played.

## Two ways to play

**Phones · QR join (the party mode).** The host creates a room and the next screen shows a QR code plus a six-character room code. Players scan it, type a name, and appear in the cast list. The host starts the show; every phone gets its own private prompt and records the five-second mime right there. The laptop becomes the theatre: it waits for every mime, plays the reveals, runs the scoreboard, and shows the impostor result. In the impostor round the secret vote happens on the phones, with a live "votes in" counter on the stage.

**This laptop.** The classic pass-the-laptop flow: type names in the lobby and hand the machine around for each mime and vote. No phones needed.

Both modes share the same pipeline, judge, coach, memory, and highlight reel. The QR encodes `window.location.origin`, so open the host screen on its public HTTPS URL — phones cannot reach `localhost`.

![Mime Machine QR room](docs/room-qr.png)

Room codes are six characters from an unambiguous alphabet (no O/0/I/1). Joining closes when the host starts the show, names are unique, and the cast caps at six. A phone keeps its seat in `localStorage`, so a refresh does not lose the player.

## Mirelo

The game server talks to Mirelo's REST API at `https://api.mirelo.ai`, because it needs unattended access while players record. Get a key from `mirelo.ai/studio/api-keys` and either paste it into the lobby under **Add a Mirelo key** or set `MIRELO_API_KEY` in `.env`.

A pasted key is validated with `GET /v3/me` before it is stored. Invalid keys are rejected in the dialog and never saved. A valid key shows the available credit balance in the lobby.

The generation path is:

```text
browser webm
  → ffmpeg: silent 854x480 30fps mp4
  → POST /v3/assets (upload ticket) → upload the mp4
  → POST /v3/video-to-sfx/generations?wait=25
  → poll urls.self until succeeded
  → download variants[0].files.audio.url → audio.wav
  → ffmpeg mux with the video → replay.mp4
```

Without a key, or with `DEMO_MODE=1`, the pipeline copies a bundled family-level sound from `demo/sfx/` instead. The judge and coach still run, so the full game remains playable offline.

**MCP note:** the Mirelo MCP endpoint the user supplied, `https://mcp.mirelo.ai/mcp`, is registered in Manus as the `mirelo` connector. Its OAuth authorization has to be completed on the connector card before its tools become available to the agent. The game itself does not depend on the MCP; it uses the REST API so the backend can generate sounds during play without an interactive session.

## Latency

Clips are processed in parallel (up to `MAX_PARALLEL_JOBS`, default 6), and each clip's independent stages overlap: frame grabs and the optional video judge run during sound generation, and muxing runs alongside CLAP scoring. The frontend polls clip status every second, so the reveal starts as soon as the last tape is done.

In demo-sound mode a two-player round is ready in about 4 seconds end to end (about 3.2 s per clip; the coach call is roughly 1.5 s on the default `gpt-6-luna` with `COACH_EFFORT=none`). With a real Mirelo key, Mirelo's generation time dominates (about 14 s for a five-second clip) and the remaining stages stay hidden behind it.

## Scoring

The judge embeds the generated audio with CLAP and compares it against the true prompt plus nine distractor prompts. The similarity logits go through a softmax with temperature 0.07; the score is the probability of the true prompt times 100, with a floor of 60 whenever the true prompt ranks first. If the true prompt is not the top guess, the score can be low and the reveal says what the judge thought it heard instead.

| Score | Label |
|---|---|
| 85–100 | Foley master |
| 60–84 | Convincing |
| 30–59 | Sort of? |
| 0–29 | "Sounds like…" / "We heard…" |

### Optional video judge

The CLAP judge only hears the Foley. For a second opinion on the mime itself, set `JUDGE_VISION=manus`. The backend then also sends the **silent** `clip.mp4` (not the replay, so Mirelo's audio cannot bias it) to the Manus video-analysis CLI, which rates 0–100 how recognizable the body language is and writes a one-line reason. It starts right after the clip is normalized, in parallel with Mirelo, and the final score is blended:

```text
final = round(0.6 × sound + 0.4 × body)      # VISION_WEIGHT=0.4
```

The reveal shows both parts (`Sound 94 · Body 71`) plus the video judge's note. If the CLI is missing, times out (`VISION_TIMEOUT_S`, default 45), or returns no JSON, the clip is scored by CLAP alone and the game never stalls. It is off by default; the phone and laptop flows both use it.

## Impostor round

The last round is always the impostor round, including a one-round game. The lobby says which round it is, and the pass screen carries an impostor badge before every card. One player secretly receives a decoy prompt instead of the real one. The decoy is picked by CLAP text similarity (0.60–0.85 band) with curated fallback pairs, so it sounds plausible but not identical.

All replays play without scores or prompts. The laptop is passed to each player for a secret accusation, and the result is a strict majority vote: more than half of the votes on the impostor means **caught**. Every correct voter gets +50. If the impostor escapes, they bank +100. The round's normal mime scores still count toward the leaderboard.

## Memory

Every player has a `SkillProfile` per prompt family (`impact`, `liquid`, `mechanical`, `cloth`, `food`, `nature`, `music`). New scores update an exponential moving average with 0.7 weight on the old value and 0.3 on the new score. The highest EMA family is the player's **superpower**; the lowest is their **kryptonite**. The coach also receives the player's weak families and can call out a pattern when one repeats.

## Highlight reel

The end screen renders a highlight reel with ffmpeg: a title card, the three lowest-scoring "funniest mismatch" clips, and the best mime of the night, all at 854x480 with the replay audio. The result is downloadable as `mime-machine-highlight.mp4`.

![Mime Machine end screen](docs/end-screen.png)

## Project layout

```text
backend/
  main.py                 FastAPI routes and serializers
  config.py               settings, runtime key store
  judge.py                CLAP zero-shot scoring
  clap_engine.py          model loading and embeddings
  decks/                  prompt decks (easy, kitchen, office, christmas, random, impostor)
  agents/director.py      round assignment, prompt picking, decoy selection
  pipeline/
    runner.py             per-clip orchestration and scoring
    transcode.py          ffmpeg normalize, frames, mux, highlight
    video_judge.py        optional Manus video judge for the silent mime
    mirelo.py             Mirelo REST v3 client
    coach.py              coach LLM with JSON schema, timeout, fallbacks
frontend/
  app/                    Next.js app shell
  components/             Lobby, Recorder, Reveal, Scoreboard, Impostor, EndScreen, Game state machine
                          Room.tsx (QR setup, host waiting, vote progress), JoinRoom.tsx (phone)
  app/join/[code]/        phone join route
  lib/api.ts              typed API client
demo/sfx/                 bundled demo Foley sounds per family
media/                    per-game clips and reels (gitignored)
tests/                    mock Mirelo server and fake-camera end-to-end tests
```

## API

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/health` | CLAP readiness, Mirelo and coach configuration |
| GET | `/api/mirelo/status` | Validate the saved key and read credits |
| POST | `/api/mirelo/key` | Validate and save or clear a key |
| POST | `/api/games` | Create a game with 2–6 players |
| POST | `/api/rooms` | Create a QR room with a short code |
| GET | `/api/rooms/{code}` | Room state for the host lobby and join page |
| POST | `/api/rooms/{code}/join` | Add a player from a phone |
| POST | `/api/rooms/{code}/start` | Start round 1 and close joining |
| GET | `/api/players/{id}/state` | Phone view: own prompt, clip status, vote |
| GET | `/api/games/{id}` | Game, players, rounds |
| POST | `/api/games/{id}/rounds` | Assign and create the next round |
| GET | `/api/rounds/{id}/clips` | Processing status and clip results |
| POST | `/api/rounds/{id}/clips` | Upload a player's video |
| POST | `/api/rounds/{id}/votes` | Cast an impostor vote |
| GET | `/api/rounds/{id}/impostor-result` | Votes, points, and the reveal |
| POST | `/api/rounds/{id}/open-vote` | Open the phone vote |
| GET | `/api/rounds/{id}/vote-status` | Votes in / total players |
| GET | `/api/games/{id}/leaderboard` | Totals and skill profiles |
| GET | `/api/games/{id}/summary` | End-screen data and reel URL |
| POST | `/api/games/{id}/highlight` | Render the highlight reel |
| POST | `/api/games/{id}/end` | Mark the game finished for the phones |

## Failure behavior

Every external call has a timeout and a fallback. Mirelo errors fall back to the demo sound and the clip is still scored. The coach has an 8-second timeout and canned physical tips if the model is unavailable. The optional video judge has a 45-second timeout and is simply skipped (CLAP-only score) if the Manus CLI is unavailable. CLAP loads in the background at startup and `/api/health` reports readiness. The frontend polls clip status rather than holding a socket open, and the recorder falls back to a demo mime when no camera is available.

## Troubleshooting

- **No camera:** browsers require localhost or HTTPS. Use the "Record a demo mime" button to keep playing.
- **First game is slow:** the CLAP model is downloading or loading. Watch `/api/health` until `clap_ready` is true.
- **Coach shows a generic tip:** the LLM call failed or timed out. Check the backend log for `[coach]`.
- **Mirelo key rejected:** the dialog shows the API's 401 message. The key is not saved; the game continues in demo mode.
- **Coach vision:** vision is off by default because the Manus LLM proxy accepts text only. Set `COACH_VISION=on` with a vision-capable OpenAI or Anthropic model to send frames.
- **Body score missing or 0:** `JUDGE_VISION=manus` needs `manus-analyze-video` on the backend's PATH. Check the log for `[vision]`; without it the game falls back to the Foley score. A static or empty frame legitimately scores 0.
- **Highlight font:** title cards use DejaVu Sans Bold; install `fonts-dejavu` if ffmpeg drawtext cannot find a font.

## Tests

`tests/mock_mirelo.py` is a local imitation of the Mirelo v3 asset, generation, poll, and download flow. Point `MIRELO_BASE_URL` at it to test the client without spending credits. `tests/e2e_camera.py` drives the real recorder in headless Chromium with a fake webcam and stops at a standard reveal; `tests/e2e_impostor.py` plays a complete one-round impostor game through the vote to the end screen; `tests/e2e_phones.py` runs a host laptop plus two phone contexts through QR joining, phone recording, phone voting, and the final screen. All need `pip install playwright` and a Chromium binary.

```bash
# terminal 1: mock Mirelo
.venv/bin/uvicorn tests.mock_mirelo:app --host 127.0.0.1 --port 9001

# terminal 2: game with the mock
MIRELO_BASE_URL=http://127.0.0.1:9001 MIRELO_API_KEY=mock \
  .venv/bin/uvicorn backend.main:app --host 127.0.0.1 --port 8000

# fake-camera walkthrough
python3 tests/e2e_camera.py

# one-round impostor game, vote included
python3 tests/e2e_impostor.py

# host + two phones through a QR room
python3 tests/e2e_phones.py
```

## Hosting

The full game needs Python, ffmpeg, torch, and the CLAP model (a few GB of RAM), so Manus WebDev's Node hosting cannot run it. This demo is served from the Manus sandbox at its public HTTPS URL, and the QR points at that origin. The URL is tied to the running sandbox session.

For an always-on event deployment, run it on a persistent machine — a Manus Cloud Computer or any VM with at least 4 GB of RAM — install `requirements.txt`, run the backend with `uvicorn backend.main:app` and the frontend with `npm run build && npm run start`, and put HTTPS in front so phone cameras are allowed. The backend and frontend both need to stay running; `start.sh` starts them together.
