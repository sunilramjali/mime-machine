"""Mirelo video-to-SFX client (REST v3)."""
from __future__ import annotations

import asyncio
from pathlib import Path

import httpx

from ..config import mirelo_key, settings


class MireloError(RuntimeError):
    pass


class MireloNotConfigured(MireloError):
    pass


def _headers() -> dict:
    key = mirelo_key()
    if not key:
        raise MireloNotConfigured("MIRELO_API_KEY is not set")
    return {"Authorization": f"Bearer {key}"}


async def account_info() -> dict:
    """Used by the settings/health screen to show credits."""
    async with httpx.AsyncClient(timeout=20) as client:
        resp = await client.get(f"{settings.mirelo_base_url}/v3/me", headers=_headers())
        if resp.status_code != 200:
            raise MireloError(f"{resp.status_code}: {resp.text[:300]}")
        return resp.json()


def _pick_audio_url(job: dict) -> str:
    result = job.get("result") or {}
    output = result.get("output")
    outputs = output if isinstance(output, list) else [output] if output else []
    for out in outputs:
        for variant in out.get("variants") or []:
            files = variant.get("files") or {}
            audio = files.get("audio") or {}
            if audio.get("url"):
                return audio["url"]
    raise MireloError(f"No audio in job result: {job.get('status')}")


async def generate_sfx(video_path: Path, duration_ms: int = 5000) -> dict:
    """Upload a silent mp4, generate Foley, return the first audio file as bytes."""
    headers = _headers()
    data = video_path.read_bytes()
    timeout = httpx.Timeout(connect=20, read=120, write=120, pool=20)

    async with httpx.AsyncClient(timeout=timeout) as client:
        base = settings.mirelo_base_url.rstrip("/")
        # 1. Upload ticket
        resp = await client.post(
            f"{base}/v3/assets", json={"content_type": "video/mp4"}, headers=headers
        )
        if resp.status_code not in (200, 201):
            raise MireloError(f"asset ticket {resp.status_code}: {resp.text[:400]}")
        ticket = resp.json()

        # 2. Upload bytes to storage
        upload_url = ticket["upload_url"]
        fields = {k: str(v) for k, v in (ticket.get("fields") or {}).items()}
        upload = await client.post(
            upload_url,
            data=fields,
            files={"file": ("clip.mp4", data, "video/mp4")},
        )
        if upload.status_code not in (200, 201, 204):
            raise MireloError(f"asset upload {upload.status_code}: {upload.text[:400]}")

        # 3. Create the generation; ask Mirelo to hold the connection for up to 25s.
        body = {
            "model": settings.mirelo_model,
            "duration_ms": duration_ms,
            "input": {"video": {"type": "asset", "id": ticket["id"]}},
            "controls": {"preserve_speech": False},
        }
        create = await client.post(
            f"{base}/v3/video-to-sfx/generations?wait=25", json=body, headers=headers
        )
        if create.status_code not in (200, 201, 202):
            raise MireloError(f"generation create {create.status_code}: {create.text[:400]}")
        job = create.json()

        # 4. Poll until final
        poll_url = (job.get("urls") or {}).get("self")
        deadline = asyncio.get_event_loop().time() + settings.mirelo_timeout_s
        while job.get("status") in ("queued", "running") and poll_url:
            if asyncio.get_event_loop().time() > deadline:
                raise MireloError("Mirelo job timed out")
            await asyncio.sleep(1.5)
            poll = await client.get(poll_url, headers=headers)
            if poll.status_code != 200:
                raise MireloError(f"poll {poll.status_code}: {poll.text[:300]}")
            job = poll.json()

        if job.get("status") not in ("succeeded", "partially_succeeded"):
            raise MireloError(f"Mirelo job {job.get('status')}: {job.get('errors')}")

        # 5. Download the generated audio
        audio_url = _pick_audio_url(job)
        audio = await client.get(audio_url)
        if audio.status_code != 200:
            raise MireloError(f"audio download {audio.status_code}")

        return {
            "audio_bytes": audio.content,
            "job_id": job.get("id"),
            "credits": job.get("credits"),
            "model": job.get("model"),
        }
