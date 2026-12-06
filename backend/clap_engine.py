"""Lazy-loaded CLAP audio/text embedding engine (CPU)."""
from __future__ import annotations

import os
import threading

import numpy as np


class ClapEngine:
    def __init__(self, model_name: str) -> None:
        self.model_name = model_name
        self.model = None
        self.processor = None
        self.error = ""
        self._lock = threading.Lock()
        self._text_cache: dict[str, np.ndarray] = {}

    @property
    def ready(self) -> bool:
        return self.model is not None

    def load(self) -> None:
        if self.model is not None:
            return
        with self._lock:
            if self.model is not None:
                return
            try:
                import torch
                from transformers import ClapModel, ClapProcessor

                threads = max(1, min(4, os.cpu_count() or 1))
                torch.set_num_threads(threads)
                self.processor = ClapProcessor.from_pretrained(self.model_name)
                model = ClapModel.from_pretrained(self.model_name)
                model.eval()
                self.model = model
            except Exception as exc:  # pragma: no cover - environment dependent
                self.error = str(exc)
                raise

    def embed_texts(self, texts: list[str]) -> np.ndarray:
        self.load()
        import torch

        missing = [t for t in texts if t not in self._text_cache]
        if missing:
            with self._lock:
                missing = [t for t in missing if t not in self._text_cache]
                if missing:
                    with torch.no_grad():
                        inputs = self.processor(
                            text=missing, return_tensors="pt", padding=True, truncation=True
                        )
                        feats = self.model.get_text_features(**inputs)
                    feats = feats / feats.norm(dim=-1, keepdim=True)
                    arr = feats.cpu().numpy()
                    for text, vec in zip(missing, arr):
                        self._text_cache[text] = vec
        return np.stack([self._text_cache[t] for t in texts])

    def embed_audio(self, path: str) -> np.ndarray:
        self.load()
        import soundfile as sf
        import torch

        audio, sample_rate = sf.read(path, dtype="float32", always_2d=True)
        mono = audio.mean(axis=1)
        with torch.no_grad():
            inputs = self.processor(
                audios=mono, sampling_rate=sample_rate, return_tensors="pt"
            )
            feats = self.model.get_audio_features(**inputs)
        feats = feats / feats.norm(dim=-1, keepdim=True)
        return feats.cpu().numpy()[0]

    def embed_audio_batch(self, paths: list[str]) -> np.ndarray:
        return np.stack([self.embed_audio(p) for p in paths])
