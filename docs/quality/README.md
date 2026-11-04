# Quality gallery

Each image shows one test frame processed by two versions of the pipeline. Columns: input, mask,
light blur, strong blur, image (Dusk).

- Before: the mask is upsampled with a 3 × 3 joint bilateral filter, then thresholded with a
  smoothstep from 0.32 to 0.68. No cleanup.
- After (current): the mask is cleaned on the CPU (hysteresis at 0.6 and 0.3, small islands
  removed, small holes filled), smoothed over time, upsampled with a colour guided filter (radius
  3 mask pixels, ε 0.002) and feathered with a smoothstep from 0.15 to 0.85. Light wrapping is
  applied in image mode.

| Frame | File |
| --- | --- |
| portrait | [portrait.png](portrait.png) |
| headset, a busy room | [headset.png](headset.png) |
| curls, a busy room | [curls.png](curls.png) |
| office | [office.png](office.png) |
| glasses, close up | [glasses.png](glasses.png) |
| a 4 s synthetic video (pan and zoom; light blur, then Dusk) | [video.webm](video.webm) |
| the three MediaPipe models' raw masks on the same frames | [models.png](models.png) |

Made by `npm run gallery` (Electron, `bench/gallery.js`) from the frames in `frames/`: 640 × 360
crops of the photos below (`scripts/frames.py`). `models.png` is LiteRT's own output for each
model on the same frames (`scripts/compare-models.py`, as `scripts/oracle.py` runs LiteRT): frame |
landscape | general | multiclass.

## The photos (all public domain)

Works of the U.S. federal government (NASA, the National Cancer Institute, the White House), as
their Wikimedia Commons records say. Not part of the published package.

| Frame | Source |
| --- | --- |
| portrait | MediaPipe's own segmentation test image, an official White House portrait: <https://storage.googleapis.com/mediapipe-assets/portrait.jpg> |
| headset | <https://commons.wikimedia.org/wiki/File:Expedition_64_Flight_Engineer_Sergey_Kud-Sverchkov_reviews_emergency_escape_procedures_for_the_ISS.jpg> |
| curls | <https://commons.wikimedia.org/wiki/File:Astronaut_Jessica_Meir_conducts_a_biotechnology_investigation_(iss074e0573327).jpg> |
| office | <https://commons.wikimedia.org/wiki/File:Young_woman_working.jpg> (Bill Branson, National Cancer Institute) |
| glasses | <https://commons.wikimedia.org/wiki/File:Expedition_59_crew_member_Christina_Koch_of_NASA_listens_to_a_reporter%E2%80%99s_question.jpg> |

## Models compared on these frames

| Model | License | Compute | Seen here |
| --- | --- | --- | --- |
| MediaPipe Selfie Segmentation, landscape 144 × 256 (bundled) | Apache-2.0 | 33 M multiply-adds; 0.9 ms in LiteRT (CPU) | Fewest false positives of the three on these frames |
| MediaPipe Selfie Segmentation, general 256 × 256 | Apache-2.0 | 59 M | Large false positives (the hatch behind "headset", blotches) |
| MediaPipe Multiclass Selfie 256 × 256 | Apache-2.0 | 4,202 M (126 ×); 10.8 ms in LiteRT on 4 CPU threads | Best hair edges; too slow for real time on a typical laptop |
| MODNet | Apache-2.0 (code and models, per its README) | MobileNetV2 matting network at 512 px; not measured | Not run |
| PP-HumanSeg v2 Lite | Apache-2.0 repository; dataset terms not checked | Small | Not run: Paddle format, needs conversion and another model reader |

Timing of the full pipeline is in the main README.
