# Campus Lost & Found — production storyboard

Delivery targets are 90 seconds, 60 fps, 1920×1080 landscape and 1080×1920 portrait. Both edits use the same verified narration and product footage. Portrait uses its own composition and focal points.

| Time | Picture | Sound and message |
| --- | --- | --- |
| 00:00–00:08 | Original underwater homepage and fish footage, opening typography about a lost belonging. | Piano and ambient water bed introduce the problem. |
| 00:08–00:17 | Product title, actual homepage and the original fish diving as the browser scrolls. | Campus Lost & Found reveal. |
| 00:17–00:30 | Actual Report Lost and Report Found forms, building selection, synthetic wallet photo upload, publication and generated reference. | Explain what a report captures and how to follow it. |
| 00:30–00:42 | Browse Warp Speed, keyword search, Wallets category and filters. | Introduce the campus board and discovery options. |
| 00:42–00:54 | A potential match and the real claim form, followed by the filed claim confirmation. | A suggested match is followed by a private ownership submission. |
| 00:54–00:65 | Claim tracking timeline, student dashboard and in-app notification. | Follow updates and claim progress. |
| 00:65–00:78 | Staff management overview, submissions, verification and pickup coordination. | Show the supervised workflow and staff tools. |
| 00:78–01:30 | Original animated underwater footer and closing typography. | “Less searching. More finding.” Music resolves before the export ends. |

## Production notes

- Screen recordings show the optimized Next.js app running on loopback with temporary SQLite, synthetic accounts, a synthetic wallet image and simulated campus records. The website source and live records were untouched.
- Google Flow required sign-in in the available browser. The edit therefore uses actual website recordings. The five reusable Veo prompts are in `veo-prompts.txt`.
- The known credential sign-in and signed-in save-alert errors were excluded from the demonstration. Synthetic sessions were issued through registration, with a management role assigned in the disposable test fixture. The approval was verified against the real role-scoped API. Handover scheduling was completed through the actual management UI. The voice-over describes verified in-app notifications and makes no email, compliance, accessibility or production-readiness claims.
- Source clips can contain duplicate frames when Chrome's screencast arrived below 60 unique frames per second. Both delivery timelines are constant 60 fps. No synthetic interface was generated.
- Captions appear in the picture for social viewing and are supplied as SRT and as a selectable MP4 text track. The WAV assets contain the isolated narration and original instrumental bed.

## Rebuild

1. Run `sh scripts/start-isolated-site.sh` to build a standalone copy and seed a temporary SQLite fixture. Set `PROMO_SITE` and `PROMO_DB` to the values printed by the isolated instance.
2. Run `node scripts/record-website.cjs` for the public scenes, then run the same script with `workflow`, `ending` and `search` in that order. The wallet image is already in `raw/`.
3. Regenerate audio and captions with `/usr/bin/python3 scripts/make-audio.py` on macOS with the installed Simone Premium voice, NumPy and FFmpeg.
4. Build both cuts with `/usr/bin/python3 scripts/edit-video.py`. The editor uses Pillow, NumPy and FFmpeg. Its temporary segment files live outside the production folder.
5. Run `/usr/bin/python3 scripts/verify-export.py` to verify dimensions, frame continuity, audio, black intervals and subtitle tracks.
