#!/usr/bin/env python3
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import re
import subprocess

ROOT = Path(__file__).resolve().parents[1]
SPECS = {
    "Campus-Lost-and-Found-Promo.mp4": (1920, 1080),
    "Campus-Lost-and-Found-Vertical.mp4": (1080, 1920),
}


def ffmpeg(*parts):
    return subprocess.run(["ffmpeg", "-nostdin", "-hide_banner", *parts],
                          capture_output=True, text=True, check=True).stderr


def verify(filename, dimensions):
    path = ROOT / filename
    info = json.loads(subprocess.check_output([
        "ffprobe", "-v", "error", "-show_format", "-show_streams", "-of", "json", str(path)
    ]))
    video, audio, text = info["streams"]
    assert (video["width"], video["height"]) == dimensions
    assert video["codec_name"] == "h264" and audio["codec_name"] == "aac"
    assert video["r_frame_rate"] == "60/1" and video["avg_frame_rate"] == "60/1"
    assert int(video["nb_frames"]) == 5400 and float(video["duration"]) == 90.0
    assert abs(float(audio["duration"]) - 90) <= 0.03 and float(audio["start_time"]) == 0
    assert float(info["format"]["duration"]) == 90.0
    assert text["codec_name"] == "mov_text" and text["tags"]["language"] == "eng"

    frames = subprocess.check_output(["ffprobe", "-v", "error", "-select_streams", "v:0",
                                      "-show_frames", "-show_entries", "frame=best_effort_timestamp",
                                      "-of", "csv=p=0", str(path)], text=True)
    ticks = [int(row.split(",")[0]) for row in frames.splitlines() if row.split(",")[0].isdigit()]
    assert len(ticks) == 5400
    assert all(b - a == 1000 for a, b in zip(ticks, ticks[1:])) and ticks[0] == 0

    video_scan = ffmpeg("-v", "info", "-i", str(path), "-map", "0:v:0", "-vf",
                        "blackdetect=d=0.14:pix_th=0.035:pic_th=0.98", "-an", "-f", "null", "-")
    black = re.findall(r"black_start:[\d.]+", video_scan)
    assert not black, black
    audio_scan = ffmpeg("-v", "info", "-i", str(path), "-map", "0:a:0", "-af",
                        "ebur128=peak=true,silencedetect=noise=-50dB:d=1", "-vn", "-f", "null", "-")
    intensity = re.findall(r"I:\s+(-?[\d.]+) LUFS", audio_scan)
    true_peak = re.findall(r"Peak:\s+(-?[\d.]+) dBFS", audio_scan)
    silence = re.findall(r"silence_duration: ([\d.]+)", audio_scan)
    subtitles = subprocess.check_output([
        "ffmpeg", "-v", "error", "-i", str(path), "-map", "0:s:0", "-f", "srt", "-"
    ], text=True)
    cue_count = len(re.findall(r" --> ", subtitles))
    assert cue_count == 19
    return {"file": filename, "dimensions": dimensions, "durationSeconds": 90, "fps": 60,
            "contiguousDecodedFrames": len(ticks), "blackIntervalsOver140ms": len(black),
            "captionCues": cue_count, "audioHz": int(audio["sample_rate"]), "audioChannels": audio["channels"],
            "integratedLoudnessLUFS": float(intensity[-1]), "truePeakDBFS": float(true_peak[-1]),
            "silencesOverOneSecond": [float(n) for n in silence]}


if __name__ == "__main__":
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(lambda spec: verify(*spec), SPECS.items()))
    print(json.dumps(results, indent=2))
    (ROOT / "export-validation.json").write_text(json.dumps(results, indent=2) + "\n")
