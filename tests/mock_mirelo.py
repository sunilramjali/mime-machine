"""Local mock of the Mirelo v3 REST API, for validating the game's client without credits."""
from pathlib import Path

from fastapi import FastAPI, Request, Response
from fastapi.responses import FileResponse, JSONResponse

app = FastAPI(title="Mock Mirelo")
BASE = "http://127.0.0.1:9001"
AUDIO = Path(__file__).resolve().parent.parent / "demo" / "sfx" / "impact.wav"
polls = {"n": 0}
uploads = {"n": 0}


@app.get("/v3/me")
def me():
    return {"credits_available": 9999, "email": "mock@mirelo.ai"}


@app.post("/v3/assets")
async def asset_ticket(request: Request):
    body = await request.json()
    assert body.get("content_type") == "video/mp4", body
    return JSONResponse(
        status_code=201,
        content={
            "id": "asset_mock_1",
            "upload_url": f"{BASE}/upload",
            "fields": {"key": "uploads/asset_mock_1.mp4", "policy": "mock"},
        },
    )


@app.post("/upload")
async def upload(request: Request):
    form = await request.form()
    assert "file" in form and "key" in form, list(form.keys())
    uploads["n"] += 1
    return Response(status_code=204)


@app.post("/v3/video-to-sfx/generations")
async def create(request: Request):
    body = await request.json()
    assert body["model"] == "sfx-2.0", body
    assert body["input"]["video"]["id"] == "asset_mock_1", body
    assert body["controls"]["preserve_speech"] is False
    polls["n"] = 0
    return JSONResponse(
        status_code=202,
        content={
            "id": "gen_mock_1",
            "status": "queued",
            "urls": {"self": f"{BASE}/v3/video-to-sfx/generations/gen_mock_1"},
        },
    )


@app.get("/v3/video-to-sfx/generations/gen_mock_1")
def poll():
    polls["n"] += 1
    if polls["n"] < 2:
        return {
            "id": "gen_mock_1",
            "status": "running",
            "urls": {"self": f"{BASE}/v3/video-to-sfx/generations/gen_mock_1"},
        }
    return {
        "id": "gen_mock_1",
        "status": "succeeded",
        "model": "sfx-2.0",
        "credits": 75,
        "result": {
            "output": {
                "variants": [
                    {
                        "files": {
                            "audio": {
                                "url": f"{BASE}/audio.wav",
                                "content_type": "audio/wav",
                            }
                        }
                    }
                ]
            }
        },
        "urls": {"self": f"{BASE}/v3/video-to-sfx/generations/gen_mock_1"},
    }


@app.get("/audio.wav")
def audio():
    return FileResponse(AUDIO, media_type="audio/wav")


@app.get("/stats")
def stats():
    return {"uploads": uploads["n"], "polls": polls["n"]}
