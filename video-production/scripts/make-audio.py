#!/usr/bin/env python3
import argparse
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import subprocess
import tempfile
import wave

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
RATE = 48_000
DURATION = 90
CUES = [
    (0.65, "Every day, valuable belongings go missing across university campuses."),
    (5.45, "Finding them shouldn’t be complicated."),
    (8.15, "Introducing Campus Lost & Found."),
    (11.35, "A simpler way for your campus to recover what matters."),
    (17.25, "Report a lost or found item."),
    (20.25, "Describe it, add a photo, and select a campus location."),
    (25.25, "Your report gets a reference you can follow."),
    (30.30, "Explore the campus board."),
    (33.10, "Search by keyword and filter by category or location."),
    (39.20, "Find the details that matter."),
    (42.25, "Discover possible matches between reports."),
    (46.35, "Think an item is yours? Submit a claim with private ownership details."),
    (54.35, "Follow your claim through the tracking timeline."),
    (58.55, "See updates and in-app notifications in your dashboard."),
    (65.30, "Campus staff can review submissions and verify ownership."),
    (71.20, "Then they can arrange a supervised handover."),
    (78.40, "Less searching. More finding."),
    (82.05, "Campus Lost & Found."),
    (85.30, "Reconnecting people with what matters."),
]


def write_wave(path, audio):
    audio = np.clip(audio, -1, 1)
    with wave.open(str(path), "wb") as wav:
        wav.setnchannels(1 if audio.ndim == 1 else audio.shape[1])
        wav.setsampwidth(2)
        wav.setframerate(RATE)
        wav.writeframes(np.round(audio * 32767).astype("<i2").tobytes())


def srt_time(seconds):
    ms = round(seconds * 1000)
    hours, remainder = divmod(ms, 3_600_000)
    minutes, remainder = divmod(remainder, 60_000)
    seconds, milliseconds = divmod(remainder, 1000)
    return f"{hours:02}:{minutes:02}:{seconds:02},{milliseconds:03}"


def voiceover():
    audio = np.zeros(RATE * DURATION, dtype=np.float32)
    captions = []
    with tempfile.TemporaryDirectory(prefix="campus-voice-") as work_dir:
        work = Path(work_dir)
        synth = work / "speech"
        subprocess.run(["swiftc", "-swift-version", "5", str(ROOT / "scripts/speech.swift"), "-o", str(synth)], check=True)

        def render(index):
            _, line = CUES[index]
            caf = work / f"cue-{index}.caf"
            spoken = line.replace("&", "and").replace("’", "'")
            subprocess.run([str(synth), spoken, str(caf)], capture_output=True, check=True)
            decoded = subprocess.check_output([
                "ffmpeg", "-v", "error", "-i", str(caf), "-ar", str(RATE),
                "-ac", "1", "-f", "f32le", "-",
            ])
            signal = np.frombuffer(decoded, dtype="<f4")
            talking = np.flatnonzero(np.abs(signal) > 0.004)
            if not talking.size:
                raise ValueError(f"No speech synthesized for cue {index + 1}.")
            return signal[max(0, talking[0] - 1200):talking[-1] + 4200].copy()

        # Independent synth processes avoid carrying prosody or silence between edit cues.
        with ThreadPoolExecutor(max_workers=2) as pool:
            clips = list(pool.map(render, range(len(CUES))))

    for index, ((start, line), samples) in enumerate(zip(CUES, clips)):
        next_start = CUES[index + 1][0] if index + 1 < len(CUES) else DURATION
        available = next_start - start - 0.22
        if len(samples) / RATE > available:
            speed = len(samples) / RATE / available
            adjusted = subprocess.check_output([
                "ffmpeg", "-v", "error", "-f", "f32le", "-ar", str(RATE), "-ac", "1",
                "-i", "-", "-af", f"atempo={speed:.7f}", "-f", "f32le", "-",
            ], input=samples.astype("<f4").tobytes())
            samples = np.frombuffer(adjusted, dtype="<f4")
        onset = round(start * RATE)
        audio[onset:onset + len(samples)] += samples
        end = min(next_start - 0.10, start + len(samples) / RATE + 0.12)
        captions.append(f"{index + 1}\n{srt_time(start - 0.04)} --> {srt_time(end)}\n{line}")
        print(f"{start:05.2f}–{end:05.2f} {line}", flush=True)

    write_wave(ROOT / "voiceover.wav", audio * min(1.2, 0.89 / np.max(np.abs(audio))))
    (ROOT / "subtitles.srt").write_text("\n\n".join(captions) + "\n", encoding="utf-8")
    (ROOT / "narration.txt").write_text("\n".join(line for _, line in CUES) + "\n", encoding="utf-8")


def soundtrack():
    rng = np.random.default_rng(936)
    music = np.zeros((RATE * DURATION, 2), dtype=np.float32)
    diatonic = [
        (0, 12, (47, 54, 57, 61, 64)), (9, 12, (50, 57, 61, 64, 66)),
        (18, 13, (45, 52, 59, 61, 64)), (29, 13, (43, 50, 54, 57, 62)),
        (40, 13, (47, 54, 57, 61, 64)), (51, 14, (45, 52, 59, 61, 64)),
        (63, 15, (43, 50, 54, 57, 62)), (75, 15, (50, 57, 62, 64, 69)),
    ]

    def layer(start, tone, pan):
        at = round(start * RATE)
        frames = min(len(tone), len(music) - at)
        if frames > 0:
            music[at:at + frames, 0] += tone[:frames] * np.sqrt((1 - pan) * 0.5)
            music[at:at + frames, 1] += tone[:frames] * np.sqrt((1 + pan) * 0.5)

    for start, length, chord in diatonic:
        t = np.arange(round(length * RATE)) / RATE
        env = np.minimum(t / 2.5, 1) * np.minimum((length - t) / 3.6, 1)
        for pos, note in enumerate(chord):
            hz = 440 * 2 ** ((note - 69) / 12)
            theta = 2 * np.pi * hz * t
            wobble = 0.24 * np.sin(2 * np.pi * (0.17 + 0.025 * pos) * t + pos)
            tone = (np.sin(theta + wobble) + 0.26 * np.sin(theta * 2 - wobble)
                    + 0.17 * np.sin(theta * 1.002 + pos))
            layer(start, 0.023 * env * tone / (1 + 0.19 * pos), (-0.53 + pos * 0.24))

    notes = [(3.2, 73), (8.2, 76), (10.0, 78), (12.6, 81), (17, 76), (20.2, 73),
             (23.5, 76), (29.8, 74), (33.0, 78), (36.2, 81), (42.0, 78), (46.3, 76),
             (50.0, 73), (54.4, 76), (58.1, 81), (64.4, 74), (69.3, 78), (74.0, 81),
             (78.4, 81), (81.8, 78), (84.7, 76), (86.1, 74)]
    t = np.arange(4 * RATE) / RATE
    for pos, (start, note) in enumerate(notes):
        hz = 440 * 2 ** ((note - 69) / 12)
        theta = 2 * np.pi * hz * t
        env = np.minimum(t / 0.055, 1) * np.exp(-t / 0.81)
        tone = 0.035 * env * (np.sin(theta) + 0.13 * np.sin(theta * 2.001 + 0.31))
        pan = 0.35 * np.sin(pos * 2.7)
        layer(start, tone, pan)
        layer(start + 0.24, 0.16 * tone, -pan)
        layer(start + 0.43, 0.10 * tone, -pan)

    t = np.arange(len(music)) / RATE
    for channel, pan in enumerate((-0.9, 0.9)):
        knot_times = np.arange(0, DURATION + 1, 1 / 92)
        current = np.interp(t, knot_times, rng.normal(0, 1, len(knot_times)))
        swell = (0.55 + 0.45 * np.sin(2 * np.pi * 0.085 * t + channel)) ** 2
        layer(0, 0.017 * current * swell, pan)
    master_fade = np.minimum(np.minimum(t / 1.1, (DURATION - t) / 3), 1)
    write_wave(ROOT / "music-bed.wav", music * master_fade[:, None])


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("part", choices=["voice", "music", "all"], default="all", nargs="?")
    option = parser.parse_args().part
    if option in ["voice", "all"]:
        voiceover()
    if option in ["music", "all"]:
        soundtrack()
