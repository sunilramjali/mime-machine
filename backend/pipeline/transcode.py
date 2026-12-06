"""All ffmpeg work: normalize clips, extract frames, mux sound, build highlight reels."""
from __future__ import annotations

import shutil
import subprocess
from pathlib import Path

W, H, FPS = 854, 480, 30
FONT_CANDIDATES = [
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
    "/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf",
]


def _run(args: list[str], timeout: int = 120) -> None:
    proc = subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error", *args],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        timeout=timeout,
    )
    if proc.returncode != 0:
        raise RuntimeError(proc.stderr.decode("utf-8", "replace")[-1500:])


def _font() -> str | None:
    for path in FONT_CANDIDATES:
        if Path(path).exists():
            return path
    return None


def to_mp4(raw: Path, out: Path, duration: float = 5.0) -> None:
    """Normalize any browser recording into a silent 854x480 30fps mp4."""
    _run(
        [
            "-i",
            str(raw),
            "-t",
            str(duration),
            "-vf",
            f"scale={W}:{H}:force_original_aspect_ratio=decrease,"
            f"pad={W}:{H}:(ow-iw)/2:(oh-ih)/2:color=0x0B0B0F,fps={FPS}",
            "-an",
            "-c:v",
            "libx264",
            "-preset",
            "veryfast",
            "-crf",
            "23",
            "-pix_fmt",
            "yuv420p",
            "-movflags",
            "+faststart",
            str(out),
        ]
    )


def extract_frames(video: Path, out_dir: Path, count: int = 4) -> list[Path]:
    """Grab up to `count` stills in one decode pass instead of one ffmpeg per frame."""
    for old in out_dir.glob("frame_*.jpg"):
        old.unlink(missing_ok=True)
    pattern = out_dir / "frame_%02d.jpg"
    fps = max(0.1, count / 5.0)
    _run(
        [
            "-i",
            str(video),
            "-vf",
            f"fps={fps:.2f},scale=640:-2",
            "-frames:v",
            str(count),
            "-q:v",
            "4",
            str(pattern),
        ]
    )
    return sorted(out_dir.glob("frame_*.jpg"))[:count]


def mux(video: Path, audio: Path, out: Path, duration: float = 5.0) -> None:
    """Put generated sound on the silent clip, padded/trimmed to the clip length."""
    _run(
        [
            "-i",
            str(video),
            "-i",
            str(audio),
            "-filter_complex",
            f"[1:a]apad=pad_dur={duration},atrim=0:{duration},asetpts=N/SR/TB[a]",
            "-map",
            "0:v",
            "-map",
            "[a]",
            "-c:v",
            "copy",
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            "-ar",
            "48000",
            "-ac",
            "2",
            "-t",
            str(duration),
            "-movflags",
            "+faststart",
            str(out),
        ]
    )


def make_demo_sound(path: Path, family: str, duration: float = 5.0) -> None:
    """Synthesize a fallback demo sound if no pre-generated SFX exists."""
    specs = {
        "impact": "anoisesrc=d=0.25:c=white:a=0.6,lowpass=f=900",
        "liquid": "sine=f=420:d=1.2",
        "mechanical": "sine=f=1200:d=0.08",
        "cloth": "anoisesrc=d=0.5:c=pink:a=0.35,highpass=f=1500",
        "food": "anoisesrc=d=0.18:c=white:a=0.5",
        "nature": "anoisesrc=d=2:c=pink:a=0.3,lowpass=f=1200",
        "music": "sine=f=660:d=0.5",
    }
    src = specs.get(family, specs["impact"])
    if src.startswith("sine"):
        _run(["-f", "lavfi", "-i", f"{src}", "-f", "lavfi", "-i", f"anullsrc=r=48000:cl=stereo",
              "-filter_complex", "[0:a]volume=0.5,apad=pad_dur=5[a]", "-map", "[a]", "-t", str(duration),
              "-c:a", "pcm_s16le", "-ar", "48000", "-ac", "1", str(path)])
    else:
        _run(["-f", "lavfi", "-i", src, "-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo",
              "-filter_complex", "[0:a]volume=0.7,apad=pad_dur=5[a]", "-map", "[a]", "-t", str(duration),
              "-c:a", "pcm_s16le", "-ar", "48000", "-ac", "1", str(path)])


def _title_card(text_lines: list[tuple[str, int, str]], out: Path, duration: float = 0.9) -> None:
    font = _font()
    if not font:
        _run(["-f", "lavfi", "-i", f"color=c=0x0B0B0F:s={W}x{H}:d={duration}:r={FPS}",
              "-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo", "-shortest",
              "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p",
              "-c:a", "aac", "-ar", "48000", "-ac", "2", str(out)])
        return
    filters = []
    y_positions = [150, 240, 320]
    for (text, size, color), y in zip(text_lines, y_positions):
        safe = text.replace("\\", "\\\\").replace(":", "\\:").replace("'", "\\'")
        filters.append(
            f"drawtext=fontfile={font}:text='{safe}':fontcolor={color}:fontsize={size}:"
            f"x=(w-text_w)/2:y={y}"
        )
    _run([
        "-f", "lavfi", "-i", f"color=c=0x0B0B0F:s={W}x{H}:d={duration}:r={FPS}",
        "-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo",
        "-vf", ",".join(filters),
        "-shortest",
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-ar", "48000", "-ac", "2", str(out),
    ])


def _segment(replay: Path, out: Path, duration: float = 5.0) -> None:
    _run([
        "-i", str(replay),
        "-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo",
        "-filter_complex",
        f"[0:v]scale={W}:{H}:force_original_aspect_ratio=decrease,"
        f"pad={W}:{H}:(ow-iw)/2:(oh-ih)/2:color=0x0B0B0F,setsar=1,fps={FPS}[v];"
        f"[0:a][1:a]amix=inputs=2:duration=first:dropout_transition=0[a]",
        "-map", "[v]", "-map", "[a]",
        "-t", str(duration),
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-ar", "48000", "-ac", "2", "-b:a", "160k",
        str(out),
    ])


def make_highlight(items: list[dict], out: Path, game_label: str = "MIME MACHINE") -> None:
    """Build a reel: title card + replay for each item, then an end card."""
    work = out.parent / "highlight_parts"
    if work.exists():
        shutil.rmtree(work)
    work.mkdir(parents=True, exist_ok=True)

    parts: list[Path] = []
    intro = work / "intro.mp4"
    _title_card([("MIME MACHINE", 72, "0xD7FF3F"), ("The highlight reel", 32, "0xFFFFFF")], intro, 1.2)
    parts.append(intro)

    for i, item in enumerate(items):
        card = work / f"card_{i}.mp4"
        _title_card(
            [
                (item.get("player", "Player"), 60, "0xD7FF3F"),
                (item.get("prompt", ""), 34, "0xFFFFFF"),
                (f"{item.get('score', 0)} pts  ·  {item.get('label', '')}", 28, "0xFF4FA3"),
            ],
            card,
        )
        parts.append(card)
        seg = work / f"seg_{i}.mp4"
        _segment(Path(item["replay"]), seg)
        parts.append(seg)

    outro = work / "outro.mp4"
    _title_card([(game_label, 64, "0xD7FF3F"), ("What does it sound like?", 30, "0xFFFFFF")], outro, 1.6)
    parts.append(outro)

    concat_file = work / "concat.txt"
    concat_file.write_text("".join(f"file '{p.resolve()}'\n" for p in parts))
    _run([
        "-f", "concat", "-safe", "0", "-i", str(concat_file),
        "-c", "copy", "-movflags", "+faststart", str(out),
    ], timeout=300)
