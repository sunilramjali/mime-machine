# Mime Machine — build notes (internal)

## Status
- Project root: `/home/ubuntu/mime-machine`
- Backend: FastAPI + SQLModel + ffmpeg + CLAP (`laion/clap-htsat-unfused`) — working end to end.
- Frontend: Next.js 14 + Tailwind — lobby (classic / QR phones), pass, card, recorder, handoff, waiting, reveal, scoreboard, impostor vote/result, end + highlight reel.
- Local URLs: frontend `http://127.0.0.1:3000`, backend `http://127.0.0.1:8000`.
- Public preview: `https://3000-ij3a42mvooj66cjdfu7yn-5c630bd0.us5.manus.computer`
- Venv: `/home/ubuntu/mime-machine/.venv` (torch 2.7.1 CPU, transformers 4.51.3).
- CLAP load ~6s, audio embed ~0.3s on this ARM sandbox. Text embeddings precomputed at startup.

## Mirelo
- User gave MCP URL: `https://mcp.mirelo.ai/mcp`.
- MCP connector: uid `fd52e110-f2d3-49da-a7c8-9bb9d7a0c04a`, name `mirelo`, mode url. **Enabled and authorized**, 32 tools available (2026-12-06 11:40).
- Mirelo account: 15,000 credits. MCP `preflight` for a 5s sfx-2.0 video-to-sfx job quotes **50 credits / ~14s**. No paid job was run.
- The game backend uses the official REST API (recommended for runtime), not the MCP.
- REST base: `https://api.mirelo.ai`, Bearer key.
  - GET `/v3/me` → `credits_available`.
  - POST `/v3/assets` `{content_type:"video/mp4"}` → `{id, upload_url, fields, ...}`; POST multipart to `upload_url` with fields + `file`.
  - POST `/v3/video-to-sfx/generations?wait=25` body `{model:"sfx-2.0", duration_ms:5000, input:{video:{type:"asset", id}}, controls:{preserve_speech:false}}`.
  - Poll `urls.self` until `status` in succeeded/partially_succeeded/failed/canceled/expired; audio at `result.output.variants[0].files.audio.url`.
  - Key UI: lobby "Add a Mirelo key" → POST `/api/mirelo/key`, stored in `runtime.json` (gitignored).
  - `MIRELO_BASE_URL` is configurable for mock tests.
- Mirelo pricing from MCP preflight: 50 credits per 5s clip (10 credits/sec), estimated ~14s.

## Demo sounds
- `demo/sfx/{impact,liquid,mechanical,cloth,food,nature,music}.wav` generated with Manus `generate_sound_effect`, 5s, 48k mono.
- `DEMO_MODE=1` or missing Mirelo key → pipeline copies family sound; judge still runs.
- TODO idea: per-prompt demo SFX for easy deck (optional).

## QR rooms (phones mode)
- Room id doubles as the join code: 6 chars from `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`, generated server-side, unique against `Game.id`. Media paths use the same code.
- `Game.status` is `lobby` until the host starts, then `playing`, then `finished`. Joining is only allowed while `lobby`; duplicate names and a 7th player are rejected.
- Endpoints: `POST /api/rooms`, `GET /api/rooms/{code}`, `POST /api/rooms/{code}/join`, `POST /api/rooms/{code}/start`, `GET /api/players/{id}/state`, `POST /api/rounds/{id}/open-vote`, `GET /api/rounds/{id}/vote-status`, `POST /api/games/{id}/end`.
- The phone state endpoint returns only that player's prompt and status — never the whole assignment list.
- Host flow: room lobby (QR + cast poll) → host mimes (clip status poll) → reveals → open vote → vote progress poll → result → scoreboard → next round or end. Phones poll their own state every 1.5s.
- QR is `qrcode.react` on `window.location.origin`; the room screen warns when the host is on localhost. The public URL QR decodes to the public `/join/{code}` link (verified with OpenCV).
- Bug found and fixed: the phone's 1.5s poll recreated the upload callback, which reset the recorder countdown every poll. Recorder now keeps `onDone` in a ref, and the phone upload callback depends only on round/player ids.
- Classic pass-the-laptop mode is unchanged and still tested.

## Coach
- Default `COACH_MODEL=gpt-6-luna`, `COACH_EFFORT=none` via Manus proxy (gpt-5-mini/nano are deprecated 2026-12-11). Proxy **does not support vision** (`only text LLM input is supported`), so `COACH_VISION=off` by default.
- Vision supported if `ANTHROPIC_API_KEY` set (Claude) or `COACH_VISION=on` with a vision OpenAI model.
- 8s timeout, canned fallback tips. Coach semaphore 4; logs `[coach] ...` on failure.

## Latency (2026-12-06)
- Baseline before tuning: 2-clip round 8.66s (coach ~4.9s on gpt-5-mini minimal).
- Coach benchmark (3 calls each): gpt-5-mini minimal 1.53s; gpt-6-luna none 1.46s; gpt-6-luna low 1.53s; gemini-3.8-flash low 2.04s.
- Changes: coach default gpt-6-luna/none; `MAX_PARALLEL_JOBS=6`; frame extraction only when vision is on and done in one ffmpeg pass; mux + CLAP in parallel; waiting screen polls every 1s.
- After: 2-clip round 3.95s end to end; per clip transcode ~1.2s, mux+clap ~0.6s, coach ~1.3–1.8s, total ~3.1–3.7s. Standalone ffmpeg normalize 0.59s; concurrent clips compete for CPU.
- Mirelo generation (~14s per 5s clip) dominates when a real key is configured; other stages are overlapped with it where possible.

## Tests done
- Round 1 with 2 players via browser: lobby → pass → card → recorder (camera fails in cloud browser → demo mime) → handoff → waiting → reveal (score/tip) → scoreboard. Works.
- API smoke: create game, round, upload synthetic webm, poll clips → done.
- Full 3-round browser game: two standard rounds + impostor round, secret prompts, pass-the-laptop votes, escape result (+100 impostor, +50 correct voter), final podium, memory report, highlight reel generated and downloadable (26s, H.264/AAC).
- Impostor API test: rounds=2 game, decoy assignment, 1-1 vote → escaped, points correct.
- Mock Mirelo REST server: upload ticket → PUT → create → poll → download; clip `sound_source="mirelo"`.
- Playwright + Chromium fake webcam: real getUserMedia + MediaRecorder path for 2 players, uploads, reveal; no page errors. `tests/e2e_camera.py`.
- One-round game is now an impostor round (`main.py` round_type, `director.py`): full browser walkthrough with fake camera, pass-screen impostor badge, two impostor reveals, 1-1 vote → escaped, final scores and end screen; no page errors. `tests/e2e_impostor.py`.
- Host + two phone contexts through a QR room: join, record on phones, host theatre, phone voting, caught result, final screen, phones see "That's a wrap."; no page errors. `tests/e2e_phones.py`.
- Coach parser fix: raw JSON leak fixed; tips clean, 14–24 words.
- Invalid Mirelo key: rejected with 401 and not saved; key modal stays open with a clear error.
- Scores low in demo mode because demo sound is family-level, expected; heard labels funny.

## Docs / deliverable
- `README.md`, `.env.example`, `requirements.txt`, `start.sh`, `.gitignore`, `tests/`.
- Headline fixed to 2 lines; theme blurbs clamped; favicon added; superpower label added to report card; impostor scoring copy clarified.

## Optional video judge (Manus)
- `JUDGE_VISION=manus` turns on `backend/pipeline/video_judge.py`: runs `manus-analyze-video <silent clip.mp4> "<prompt asking for JSON {score, reason}>"` in a temp cwd via `asyncio.to_thread` + `subprocess.run`, 45s timeout, semaphore 3. Parses the last flat JSON object from stdout; returns `{score 0-100, note}` or `None` on any failure.
- Uses the silent `clip.mp4` (never the replay) so Mirelo's audio cannot bias the body-language read. Prompt asks how recognizable the action is to a stranger.
- Runner starts it right after transcode, parallel with Mirelo; awaited after mux+CLAP. Final score = `round((1-VISION_WEIGHT)*sound + VISION_WEIGHT*vision)` when a body score exists, else CLAP only. `sound_score`, `vision_score`, `vision_note` stored on Clip; `_clip_out` exposes them; reveal shows "Sound X · Body Y" and the note.
- SQLite migration in `database.py` (`PRAGMA table_info` + `ALTER TABLE ADD COLUMN`) because `create_all` never alters existing tables.
- CLI writes a `video_replay_analysis_*.md` in cwd; cwd is `/tmp` so it lands there, not in the repo.
- Test with fake camera (test-pattern video): prompt "Knock on a door", sound 94, body 0 ("no person… only an abstract test pattern"), final 56, coach tip fine; `vision_wait=6.39s` because demo sound generation is 0s — with a real Mirelo key (~14s) the video judge is fully hidden.
- `.env` in this sandbox sets `JUDGE_VISION=manus` for the demo; `.env.example` defaults to `off`. Without the Manus CLI on PATH the clip falls back to CLAP-only (log line `[vision] failed`).
