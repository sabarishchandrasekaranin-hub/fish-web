#!/usr/bin/env python3
import argparse
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from pathlib import Path
import json
import math
import os
import re
import subprocess
import tempfile
import time

import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
FONT = "/System/Library/Fonts/HelveticaNeue.ttc"
FPS = 60
PORTRAIT_DETAIL_CROPS = {
    "05-report-lost": (1080, 920, 100),
    "06-report-found": (1080, 920, 100),
    "07-photo-location": (1080, 920, 106),
    "08-report-published": (1100, 920, 95),
    "04-search-focused": (1380, 960, 90),
    "10-claim-verification": (1120, 930, 90),
    "11-tracking-timeline": (1280, 950, 88),
    "13-notifications": (1000, 780, 145),
    "17-handover-scheduling": (1280, 940, 98),
}


@dataclass(frozen=True)
class Shot:
    start: float
    source: str
    offset: float
    chapter: str
    title: str
    focus: float = 0.50
    speed: float = 1.0
    style: str = "feature"


SHOTS = [
    Shot(0, "02-fish-dive", 5.6, "CAMPUS LIFE", "When something goes missing.", 0.27, 0.9, "intro"),
    Shot(4.8, "01-home-hero", 0.5, "CAMPUS LIFE", "A better way to find it.", 0.57, 1, "intro"),
    Shot(8.0, "01-home-hero", 2.8, "INTRODUCING", "Campus Lost & Found", 0.57, 0.93, "reveal"),
    Shot(12.8, "02-fish-dive", 0.8, "ORIGINAL ANIMATED EXPERIENCE", "Dive into the campus board.", 0.54, 1.14, "immersive"),
    Shot(17.1, "05-report-lost", 0.45, "01 / REPORT", "Report a lost item.", 0.39),
    Shot(20.0, "06-report-found", 1.1, "01 / REPORT", "Log a found item.", 0.38, 1.08),
    Shot(23.2, "07-photo-location", 0.6, "01 / REPORT", "Add a photo.", 0.37),
    Shot(26.5, "08-report-published", 0.75, "01 / REPORT", "Get a trackable reference.", 0.49),
    Shot(30.0, "03-browse-warp", 0.4, "02 / DISCOVER", "Explore the campus board.", 0.49),
    Shot(34.2, "04-search-focused", 0.5, "02 / DISCOVER", "Find it faster.", 0.43, 1.12),
    Shot(42.0, "09-matches", 0.3, "03 / MATCH & CLAIM", "See possible matches.", 0.48),
    Shot(46.1, "10-claim-verification", 0.15, "03 / MATCH & CLAIM", "File an ownership claim.", 0.63, 0.92),
    Shot(53.8, "11-tracking-timeline", 0.4, "04 / FOLLOW UP", "Follow the timeline.", 0.49),
    Shot(58.4, "12-student-dashboard", 0.25, "04 / FOLLOW UP", "Your campus dashboard.", 0.49),
    Shot(61.8, "13-notifications", 0.75, "04 / FOLLOW UP", "In-app notifications.", 0.49),
    Shot(65.0, "14-management-overview", 0.4, "05 / CAMPUS OPERATIONS", "See the whole picture.", 0.48),
    Shot(68.1, "15-management-inbox", 0.95, "05 / CAMPUS OPERATIONS", "Review submissions.", 0.47),
    Shot(71.0, "16-staff-verification", 0.4, "05 / CAMPUS OPERATIONS", "Verify ownership.", 0.48),
    Shot(74.3, "17-handover-scheduling", 0.6, "05 / CAMPUS OPERATIONS", "Coordinate pickup.", 0.49),
    Shot(78.0, "19-animated-footer", 0.5, "CAMPUS LOST & FOUND", "Less searching. More finding.", 0.60, 1.05, "outro"),
    Shot(83.0, "19-animated-footer", 4.5, "CAMPUS LOST & FOUND", "Reconnecting people\nwith what matters.", 0.67, 0.55, "final"),
]


def run(args):
    subprocess.run(args, check=True)


def captions():
    def stamp(s):
        h, m, rest = s.split(":")
        return int(h) * 3600 + int(m) * 60 + float(rest.replace(",", "."))

    return [(stamp(a), stamp(b), line.strip()) for a, b, line in re.findall(
        r"([\d:,]+) --> ([\d:,]+)\n([^\n]+)", (ROOT / "subtitles.srt").read_text())]


def font(size, index=0):
    return ImageFont.truetype(FONT, size, index=index)


def label(draw, position, content, face, spacing=4, fill=(183, 229, 248, 255)):
    x, y = position
    for char in content:
        draw.text((x, y), char, font=face, fill=fill, anchor="lt")
        x += draw.textlength(char, font=face) + spacing


def fitted(face_size, content, width, index=10):
    face = font(face_size, index)
    while max(face.getlength(line) for line in content.splitlines()) > width:
        face_size -= 2
        face = font(face_size, index)
    return face


def wash(width, height, vertical):
    y, x = np.mgrid[:height, :width]
    x = x / width
    y = y / height
    blue = np.exp(-((x - .06) ** 2 / .22 + (y - .30) ** 2 / .17))
    purple = np.exp(-((x - .94) ** 2 / .19 + (y - .72) ** 2 / .18))
    base = np.array([6, 10, 27]) + blue[..., None] * np.array([4, 23, 38]) + purple[..., None] * np.array([22, 13, 40])
    if vertical:
        base += (4 * (1 - y))[..., None]
    return Image.fromarray(np.clip(base, 0, 255).astype("uint8"))


def title_plate(path, shot, width, height, portrait, framed_height):
    plate = Image.new("RGBA", (width, height))
    draw = ImageDraw.Draw(plate)
    deep = (7, 11, 26, 237)
    white = (246, 248, 255, 255)
    accent = (74, 198, 245, 255)
    if portrait:
        if shot.style == "feature":
            label(draw, (66, 252), shot.chapter, font(25, 1), 4)
            draw.rounded_rectangle((66, 308, 134, 313), radius=3, fill=accent)
            draw.text((66, 352), shot.title, font=fitted(59, shot.title, 942), fill=white, anchor="lt")
            top = 547
            draw.rounded_rectangle((35, top - 1, 1044, top + framed_height), radius=3, outline=(117, 169, 215, 150), width=2)
            draw.line((66, 1439, 1014, 1439), fill=(108, 155, 203, 115), width=1)
        else:
            if shot.style in ("immersive",):
                draw.rounded_rectangle((60, 250, 590, 307), radius=28, fill=deep)
                label(draw, (86, 267), "ORIGINAL ANIMATED EXPERIENCE", font(20, 1), 3)
            else:
                top = 306 if shot.style in ("intro", "reveal") else 1100
                draw.rounded_rectangle((50, top, 1030, top + 250), radius=30, fill=deep, outline=(154, 200, 235, 82), width=2)
                draw.rounded_rectangle((84, top + 43, 150, top + 48), radius=3, fill=accent)
                label(draw, (86, top + 69), shot.chapter, font(26, 1), 5)
                draw.multiline_text((86, top + 116), shot.title, fill=white, font=fitted(61, shot.title, 898), spacing=4)
    elif shot.style == "feature":
        draw.rounded_rectangle((30, 94, 192, 153), radius=21, fill=deep, outline=(125, 169, 215, 96), width=1)
        label(draw, (50, 113), shot.chapter.split(" / ")[0] + " / DEMO", font(19, 1), 2)
    elif shot.style != "immersive":
        left = shot.style not in ("intro", "reveal")
        x = 110 if left else 890
        w = 920 if not left else 1015
        top = 555 if shot.style in ("outro", "final") else 139
        bottom = top + (238 if shot.style == "final" else 224)
        draw.rounded_rectangle((x, top, x + w, bottom), radius=28, fill=deep, outline=(145, 204, 240, 98), width=2)
        draw.rounded_rectangle((x + 34, top + 33, x + 104, top + 38), radius=3, fill=accent)
        label(draw, (x + 34, top + 61), shot.chapter, font(25, 1), 5)
        title_font = fitted(72 if shot.style in ("reveal", "intro") else 64, shot.title, w - 73)
        draw.multiline_text((x + 34, top + 110), shot.title, font=title_font, fill=white, spacing=1)
    plate.save(path)


def make_caption_file(work, start, end, width, height, portrait):
    band = 192 if portrait else 132
    edges = [(0.0, "")]
    for a, b, caption in captions():
        if b > start and a < end:
            edges.extend([(max(0.0, a - start), caption), (min(end - start, b - start), "")])
    edges = sorted(dict(edges).items())
    entries = []
    for pos, (at, line) in enumerate(edges):
        next_time = edges[pos + 1][0] if pos + 1 < len(edges) else end - start
        if next_time - at < 0.008:
            continue
        img = Image.new("RGBA", (width, band))
        if line:
            draw = ImageDraw.Draw(img)
            face = font(42 if portrait else 38, 10)
            available = width - (135 if portrait else 300)
            lines = [""]
            for word in line.split():
                candidate = (" ".join([lines[-1], word])).strip()
                if draw.textlength(candidate, font=face) > available:
                    lines.append(word)
                else:
                    lines[-1] = candidate
            longest = math.ceil(max(draw.textlength(x, font=face) for x in lines))
            step = 53 if portrait else 47
            block = step * len(lines)
            middle = (band - block) // 2
            draw.rounded_rectangle((width // 2 - longest // 2 - 27, middle - 12,
                                    width // 2 + longest // 2 + 27, middle + block + 3),
                                   radius=21, fill=(4, 9, 23, 224))
            for i, piece in enumerate(lines):
                draw.text((width // 2, middle + i * step), piece, font=face,
                          fill=(249, 250, 255, 255), anchor="mt", stroke_width=0)
        still = work / f"cap-{pos}.png"
        img.save(still)
        entries.append((still.name, next_time - at))
    concat = work / "captions.ffconcat"
    concat.write_text("ffconcat version 1.0\n" + "".join(f"file '{name}'\noption framerate 60\nduration {span:.8f}\n" for name, span in entries)
                      + f"file '{entries[-1][0]}'\noption framerate 60\n")
    return concat, band


def render_shot(work, shot_no, portrait, wait_seconds=0):
    shot = SHOTS[shot_no]
    end = SHOTS[shot_no + 1].start if shot_no + 1 < len(SHOTS) else 90.0
    length = end - shot.start
    width, height = (1080, 1920) if portrait else (1920, 1080)
    piece = work / f"{'V' if portrait else 'H'}-{shot_no:02}"
    piece.mkdir(exist_ok=True)
    source_path = ROOT / f"raw/{shot.source}.mp4"
    deadline = time.monotonic() + wait_seconds
    while wait_seconds and time.monotonic() < deadline:
        if source_path.is_file():
            probe = subprocess.run(["ffprobe", "-v", "error", str(source_path)], capture_output=True)
            if probe.returncode == 0:
                break
        time.sleep(1)
    if not source_path.exists():
        raise FileNotFoundError(source_path)
    title = piece / "title.png"
    background = work / ("portrait.png" if portrait else "landscape.png")
    source_framed = portrait and shot.style == "feature"
    frame_height = 0
    if source_framed:
        crop_width = (1440 if shot.source in ("14-management-overview", "15-management-inbox", "16-staff-verification")
                      else 1300 if shot.source in ("05-report-lost", "06-report-found", "07-photo-location", "10-claim-verification")
                      else 1520)
        crop_width, crop_height, y = PORTRAIT_DETAIL_CROPS.get(shot.source, (crop_width, 1080, 0))
        x = max(0, min(1920 - crop_width, int(1920 * shot.focus - crop_width / 2)))
        frame_height = round(1008 * crop_height / crop_width / 2) * 2
        compose = (f"[0:v]fps=60,crop={crop_width}:{crop_height}:{x}:{y},scale=1008:{frame_height}:flags=bicubic,setsar=1,"
                   f"setpts=PTS/{shot.speed},fps=60,tpad=stop_mode=clone:stop_duration={length}[screen];"
                   "[3:v]fps=60[base];[base][screen]overlay=x=36:y=547[scene]")
    elif portrait:
        crop_width = 608
        x = max(0, min(1920 - crop_width - 24, int(1920 * shot.focus - 304)))
        compose = (f"[0:v]crop={crop_width}:1080:'{x}+20*sin(0.55*t)':0,scale={width}:{height}:flags=bicubic,setsar=1,"
                   f"setpts=PTS/{shot.speed},fps=60,tpad=stop_mode=clone:stop_duration={length}[scene]")
    else:
        x = min(46, max(0, round(52 * shot.focus)))
        compose = (f"[0:v]crop=1872:1054:'{x}+9*sin(0.46*t)':12,scale={width}:{height}:flags=bicubic,setsar=1,"
                   f"setpts=PTS/{shot.speed},fps=60,tpad=stop_mode=clone:stop_duration={length}[scene]")
    title_plate(title, shot, width, height, portrait, frame_height)
    cap, band = make_caption_file(piece, shot.start, end, width, height, portrait)
    chapter_breaks = {0, 4, 8, 10, 12, 15, 19}
    fade = ""
    if shot_no in chapter_breaks:
        fade += f",fade=t=in:st=0:d={0.55 if shot_no == 0 else 0.18}:color=0x0b142d"
    if shot_no == len(SHOTS) - 1:
        fade += ",fade=t=out:st=6.22:d=0.76:color=0x0b142d"
    elif shot_no + 1 in chapter_breaks:
        fade += f",fade=t=out:st={length - 0.16}:d=0.16:color=0x0b142d"
    cap_y = 1534 if portrait else height - band - 15
    filter_graph = (compose + f";[1:v]format=rgba,fade=t=in:st=0:d=0.38:alpha=1[title];"
                    "[scene][title]overlay=0:0[withtitle];[2:v]fps=60,format=rgba[cap];"
                    f"[withtitle][cap]overlay=0:{cap_y}:eof_action=repeat{fade},format=yuv420p[v]")
    out = work / f"{'V' if portrait else 'H'}-{shot_no:02}.mp4"
    encoder = ["-c:v", "h264_videotoolbox", "-allow_sw", "1", "-b:v", "13M",
               "-maxrate", "28M", "-bufsize", "28M", "-profile:v", "high"]
    if os.getenv("PROMO_SOFTWARE_ENCODE"):
        encoder = ["-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-threads", "4"]
    command = ["ffmpeg", "-nostdin", "-hide_banner", "-loglevel", "error", "-y", "-filter_complex_threads", "2",
               "-ss", str(shot.offset), "-i", str(source_path),
               "-framerate", "60", "-loop", "1", "-i", str(title),
               "-safe", "0", "-f", "concat", "-i", str(cap),
               "-framerate", "60", "-loop", "1", "-i", str(background),
               "-filter_complex", filter_graph, "-map", "[v]", "-an",
               "-frames:v", str(round(length * FPS)), *encoder,
               "-video_track_timescale", "60000", str(out)]
    run(command)
    print(f"{'V' if portrait else 'H'} {shot.start:05.1f} {shot.source}", flush=True)
    return out


def export(work, portrait, segments):
    listing = work / ("vertical.ffconcat" if portrait else "landscape.ffconcat")
    listing.write_text("ffconcat version 1.0\n" + "".join(f"file '{p.name}'\n" for p in segments))
    destination = ROOT / ("Campus-Lost-and-Found-Vertical.mp4" if portrait else "Campus-Lost-and-Found-Promo.mp4")
    mix = (
        "[1:a]highpass=f=68,acompressor=threshold=0.18:ratio=2.2:attack=8:release=110,"
        "volume=1.34,pan=stereo|c0=c0|c1=c0,asplit=2[vo][key];"
        "[2:a]volume=1.40[music];[music][key]sidechaincompress=threshold=0.031:ratio=3:attack=16:release=380[bed];"
        "[vo][bed]amix=inputs=2:duration=first:normalize=0,"
        "loudnorm=I=-16:TP=-1.5:LRA=8,aresample=48000[out]"
    )
    run(["ffmpeg", "-nostdin", "-hide_banner", "-loglevel", "error", "-y",
         "-safe", "0", "-f", "concat", "-i", str(listing),
         "-i", str(ROOT / "voiceover.wav"), "-i", str(ROOT / "music-bed.wav"),
         "-i", str(ROOT / "subtitles.srt"), "-filter_complex", mix,
         "-map", "0:v:0", "-map", "[out]", "-map", "3:s:0",
         "-c:v", "copy", "-c:a", "aac", "-b:a", "256k", "-c:s", "mov_text",
         "-metadata:s:a:0", "language=eng", "-metadata:s:s:0", "language=eng",
         "-disposition:s:0", "0",
         "-metadata", "title=Campus Lost & Found", "-movflags", "+faststart",
         "-t", "90", str(destination)])
    print(destination.name, flush=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--format", choices=["both", "landscape", "portrait"], default="both")
    parser.add_argument("--shot", type=int)
    parser.add_argument("--work", type=Path)
    parser.add_argument("--workers", type=int, default=2)
    parser.add_argument("--wait-for-source", type=int, default=0)
    args = parser.parse_args()
    work = args.work or Path(tempfile.mkdtemp(prefix="campus-edit-"))
    work.mkdir(parents=True, exist_ok=True)
    wash(1920, 1080, False).save(work / "landscape.png")
    wash(1080, 1920, True).save(work / "portrait.png")
    kinds = {"both": [False, True], "landscape": [False], "portrait": [True]}[args.format]
    with ThreadPoolExecutor(max_workers=args.workers) as pool:
        if args.shot is not None:
            list(pool.map(lambda k: render_shot(work, args.shot, k, args.wait_for_source), kinds))
        else:
            pending = {(k, i): pool.submit(render_shot, work, i, k, args.wait_for_source)
                       for i in range(len(SHOTS)) for k in kinds}
            for k in kinds:
                export(work, k, [pending[k, i].result() for i in range(len(SHOTS))])


if __name__ == "__main__":
    main()
