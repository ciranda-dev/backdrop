<div align="center">

# @ciranda/backdrop

Background blur and replacement for camera tracks in Chromium browsers and Electron.

![status: beta](https://img.shields.io/badge/status-beta-orange)
![license: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue)
![platforms: Electron | Chromium](https://img.shields.io/badge/platforms-Electron%20%7C%20Chromium-6e56cf)
![runtime: WebGL2](https://img.shields.io/badge/runtime-WebGL2-2b7489)

</div>

`@ciranda/backdrop` takes a camera `MediaStreamTrack` and returns a new track with the background
blurred or replaced by an image. It computes a person mask for each frame with the MediaPipe
Selfie Segmentation model, which it runs with its own WebGL2 engine in a worker. Made by
[Ciranda](https://ciranda.dev).

## Features

- Four modes: off, light blur, strong blur, image.
- No telemetry and no network requests at run time.
- The model (244 KB) and four background images are bundled with the package.
- WebGL2 only. No WebAssembly and no `eval`, so it works with a strict Content-Security-Policy
  that does not allow `'wasm-unsafe-eval'`.
- Fails closed: while an effect is on, no unprocessed frame is output.
- Reports per-frame timing, quality level and dropped frames, and lowers quality on its own when
  the device is slow.
- No dependencies.

## Install

```sh
npm install @ciranda/backdrop
```

The package is ES modules. Serve its files from the same origin as your page: the worker and the
model are loaded relative to `index.js`.

## Usage

In a page with `<video autoplay muted></video>`, as a module script:

```js
import { createBackdrop, isSupported } from '@ciranda/backdrop'

if (isSupported()) {
  const camera = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 360 } })
  const backdrop = await createBackdrop()
  const effect = backdrop.attach(camera.getVideoTracks()[0], { mode: 'light', stopSource: true })

  document.querySelector('video').srcObject = new MediaStream([effect.track])
  await effect.ready

  const picture = await fetch('dusk.webp') // any image your page serves, such as one in backgrounds/
  await effect.set({ mode: 'image', image: await createImageBitmap(await picture.blob()) })
}
```

## API

### `isSupported()`

Returns `true` if the effect can run in the current window.

### `unsupportedReason()`

Returns `null`, or the reason the effect can't run: `'no-insertable-streams'`, `'no-worker'`,
`'no-offscreen-canvas'`, `'no-webgl2'` or `'no-float-render'` (WebGL2 without
`EXT_color_buffer_float`). The result is cached.

### `createBackdrop([options])`

Returns a promise for a `Backdrop`. The model is parsed here, so an invalid model rejects with a
`BackdropError`.

| Option      | Type                               | Default                              | Description                     |
| ----------- | ---------------------------------- | ------------------------------------ | ------------------------------- |
| `model`     | `Uint8Array`, `ArrayBuffer` or URL | `MODEL_URL`                          | The `.tflite` model or its URL. |
| `sha256`    | `string`                           | `MODEL_SHA256` for the bundled model | Expected SHA-256 of the model.  |
| `workerUrl` | URL or `string`                    | `lib/worker.js`                      | Location of the worker module.  |

### `backdrop.attach(track[, options])`

Returns an `Effect` for a live video `MediaStreamTrack`. A track that has ended throws a
`BackdropError` with code `'track'`.

| Option       | Type          | Default   | Description                                                                 |
| ------------ | ------------- | --------- | --------------------------------------------------------------------------- |
| `mode`       | `string`      | `'light'` | `'off'`, `'light'`, `'strong'` or `'image'`.                                |
| `image`      | `ImageBitmap` | `null`    | Background for `'image'`. It is copied. Without one, a strong blur is used. |
| `stopSource` | `boolean`     | `false`   | Stop `track` when the effect stops.                                         |
| `gpuTiming`  | `boolean`     | `false`   | Also collect GPU timer queries (`EXT_disjoint_timer_query_webgl2`).         |

### `backdrop.destroy()`

Stops every effect created by this backdrop.

### `Effect`

| Member                           | Description                                                                                                                                       |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `track`                          | The output `MediaStreamTrack`. Its clones end when it ends. `track.stop()` stops the effect.                                                      |
| `source`                         | The input track.                                                                                                                                  |
| `ready`                          | Resolves on the first output frame. Rejects if the effect fails or stops first.                                                                   |
| `set({ mode, image })`           | Changes the mode, the image or both, on the same track.                                                                                           |
| `check({ durationMs, limitMs })` | Times the frames drawn during `durationMs` (default 2000). Resolves to `{ ok, p50, p95, frames }`. `ok` is `p95 <= limitMs` (default `CHECK_MS`). |
| `stats()`                        | The latest stats, or `null`.                                                                                                                      |
| `on(event, listener)`            | Listens to `'state'` or `'stats'`. Returns a function that removes the listener.                                                                  |
| `stop()`                         | Stops the effect and ends the output track.                                                                                                       |

### Events

`state` is emitted with `{ state, reason, message }`:

| `state`   | `reason`                              | Description                                       |
| --------- | ------------------------------------- | ------------------------------------------------- |
| `loading` |                                       | Shaders are compiling. No frame is output.        |
| `running` |                                       | Frames are output.                                |
| `failed`  | `'broken'`, `'slow'`, `'unsupported'` | The output track has ended. No frame is output.   |
| `ended`   | `'stopped'` or none                   | The effect was stopped, or the input track ended. |

On `failed` and `ended` the effect stops as with `stop()` before the event is emitted: its worker
closes, `stopSource` stops the input track, `set()` is ignored and `check()` rejects from then on.
To fall back to the raw camera on `failed`, leave `stopSource` off.

`stats` is emitted about once per second while frames are drawn:

| Field                  | Description                                                                               |
| ---------------------- | ----------------------------------------------------------------------------------------- |
| `mode`, `state`        | Current mode and state.                                                                   |
| `p50`, `p95`           | Milliseconds per frame over the last 2 s, from reading the frame to the GPU finishing it. |
| `fps`                  | Output frames per second.                                                                 |
| `level`                | Quality level, 0 to 3.                                                                    |
| `processed`, `dropped` | Frames output, and frames received before the first output frame and not output.          |
| `gpuP50`, `gpuP95`     | GPU timer query results, when `gpuTiming` is on.                                          |

### Errors

Errors are `BackdropError` instances with a `code`: `'model'`, `'track'`, `'mode'`, `'event'`, an
unsupported reason, a failure reason, or `'stopped'` and `'ended'` for an effect that is no longer
running.

### Constants

`MODES`, `MODEL_URL`, `MODEL_SHA256`, `CHECK_MS` (50), `STEP_DOWN_MS` (25), `FAIL_FPS` (12),
`FAIL_AFTER_MS` (5000).

## Modes

| Mode     | Output                                                                  |
| -------- | ----------------------------------------------------------------------- |
| `off`    | The input frames, unchanged.                                            |
| `light`  | Background blurred on a half-size copy (about 4 px at 640 × 360).       |
| `strong` | Background blurred on a quarter-size copy (about 14 px at 640 × 360).   |
| `image`  | The image, scaled to cover the frame, with light wrapping at the edges. |

Processing steps for every mode except `off`:

1. The frame is scaled to 256 × 144 and the model computes a person mask.
2. The mask is cleaned on the CPU: hysteresis thresholds of 0.6 and 0.3, removal of small
   islands, and filling of small holes.
3. The mask is smoothed over time.
4. A guided filter scales the mask to the frame size and aligns it with the edges in the frame.
5. The edge is feathered and the background is drawn. The blur weights pixels by how much they
   belong to the background, so the person does not bleed into it.

### Quality levels

If p95 stays above 25 ms, the effect lowers its level by one every 2 s: (1) no guided filter,
(2) the model runs every other frame, (3) a smaller blur. After 30 s without slow frames it raises
the level by one. If the output stays under 12 fps for 5 s, the effect fails with `'slow'`.

### Fail-closed behavior

- Frames that arrive before the first processed frame are dropped.
- On an engine error, a lost GPU context or a picture that can't be read (`'broken'`), or when
  the output stays under 12 fps for 5 s (`'slow'`), the output track and its clones end and no
  further frame is written. The reasons are the same as in `@ciranda/backdrop-react-native`.
- In `'image'` mode without an image, a strong blur is drawn.
- The segmentation can be wrong. Objects held by the person or close to the camera may be cut or
  kept.

## Benchmarks

| Machine                     | Runtime                        | Input             | Mode        | p50    | p95    |
| --------------------------- | ------------------------------ | ----------------- | ----------- | ------ | ------ |
| MacBook, Apple M5, macOS 26 | Electron 45.2.1 (Chromium 156) | 640 × 360, 24 fps | light blur  | 5.4 ms | 6.3 ms |
| MacBook, Apple M5, macOS 26 | Electron 45.2.1 (Chromium 156) | 640 × 360, 24 fps | strong blur | 5.4 ms | 6.6 ms |
| MacBook, Apple M5, macOS 26 | Electron 45.2.1 (Chromium 156) | 640 × 360, 24 fps | image       | 5.4 ms | 8.0 ms |
| MacBook, Apple M5, macOS 26 | Electron 45.2.1 (Chromium 156) | 256 × 144         | model only  | 2.3 ms | 2.5 ms |

Output was 24 fps in every mode. p95 is the highest per-second value over 12 s of one run; shorter
runs (`npm run test:gpu`, 4 s) include more warm-up and show p95 values of 9 to 11 ms. The time is
measured in the worker from reading a frame to the GPU finishing it. The first output frame arrives
60 to 120 ms after `attach()`. Windows, Linux and Intel GPUs have not been measured yet.

To run the benchmark:

```sh
ELECTRON=/path/to/electron npm run bench
```

It opens a sandboxed Electron window with a CSP that does not allow WebAssembly, creates a
synthetic 640 × 360 camera at 24 fps, runs each mode for 12 s, encodes the output with a VP8
`VideoEncoder`, prints the results and the requests made by the window, and saves a screenshot of
each mode in `bench/out/`. `npm run gallery` writes the quality comparison in
[docs/quality](docs/quality/README.md).

## Browser and Electron support

| Requirement                                                               | Notes                                            |
| ------------------------------------------------------------------------- | ------------------------------------------------ |
| `MediaStreamTrackProcessor` and `MediaStreamTrackGenerator` on the window | Chromium 94 and later. Not in Firefox or Safari. |
| Module workers, `OffscreenCanvas`, `VideoFrame`                           |                                                  |
| WebGL2 with `EXT_color_buffer_float` in a worker                          |                                                  |
| CSP `worker-src 'self'` and `connect-src 'self'`                          | `connect-src` loads the bundled model.           |

A `model` passed as bytes to `createBackdrop()` needs no `connect-src`. Tested on Electron 45.2.1
(Chromium 156) on macOS, with `sandbox: true`, `contextIsolation: true` and the page loaded with
`loadFile`.

### Pear desktop apps

In an app based on the
[hello-pear-electron](https://docs.pears.com/p2p/getting-started/from-a-template/start-from-hello-pear-electron/)
template, use the package in the renderer, where the camera frames are. It does not run in the
Electron main process or in the Bare worker, and it does not use any Holepunch or Bare library.
Copy the package files into `renderer/`, for example `renderer/vendor/backdrop/`, and import it
from your view:

```js
// renderer/app.js
import { createBackdrop, isSupported } from './vendor/backdrop/index.js'

const backdrop = isSupported() ? await createBackdrop() : null
const effect = backdrop?.attach(cameraTrack, { mode: 'light', stopSource: true })
```

The package stores nothing. Settings such as the selected mode or a user's own image are stored
by your app.

## Model

| Property | Value                                                                                                                                  |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Name     | MediaPipe Selfie Segmentation, landscape                                                                                               |
| Authors  | Tingbo Hou, Siargey Pisarchyk, Karthik Raveendran (Google), May 2021                                                                   |
| License  | Apache-2.0, per the [model card](https://storage.googleapis.com/mediapipe-assets/Model%20Card%20MediaPipe%20Selfie%20Segmentation.pdf) |
| Source   | <https://storage.googleapis.com/mediapipe-assets/selfie_segmentation_landscape.tflite>, unmodified                                     |
| File     | `models/selfie_segmentation_landscape.tflite`, 250,145 bytes                                                                           |
| SHA-256  | `a77d03f4659b9f6b6c1f5106947bf40e99d7655094b6527f214ea7d451106edd`                                                                     |
| Input    | 256 × 144 RGB, values 0 to 1                                                                                                           |
| Output   | 256 × 144 person confidence, values 0 to 1                                                                                             |
| Cost     | 33 million multiply-adds per frame, float16 weights                                                                                    |
| Accuracy | 95.99 % mean IoU over 17 geographic subregions (model card)                                                                            |

Limitations, from the model card: the model segments people, not objects. People far from the
camera (over about 4 m) and several people at different scales are out of scope. Thin features
such as fingers can be missed. Low light, noise, fast motion and large occluders reduce quality.
Surveillance and identity recognition are out of scope.

The engine reads the TFLite file (`lib/tflite.js`), plans the graph (`lib/graph.js`) and runs
each layer as a WebGL2 fragment shader (`lib/gpu/engine.js`). The CPU reference implementation
(`lib/reference.js`) matches LiteRT within 1.2 × 10⁻⁴ on the committed test output. The GPU engine
matches LiteRT on the portrait test image with a mean absolute difference of 0.0002 and an IoU of
0.9999.

Other models were compared on the same frames. See [docs/quality](docs/quality/README.md).

## Bundled images

The four images in `backgrounds/` (`mist`, `linen`, `lamp`, `dusk`; 1280 × 720 WebP, 6 to 17 KB
each) are rendered from code by `scripts/render-backgrounds.swift` and encoded by
`scripts/make-backgrounds.sh` (`npm run backgrounds`, macOS with `swift` and `cwebp`). They are the
same files as in `@ciranda/backdrop-react-native`, and are licensed under Apache-2.0 with the rest
of the package.

## Development

```sh
npm install
npm test           # unit tests (Node)
npm run test:gpu   # GPU engine and all modes in Electron; set ELECTRON to the Electron binary
npm run bench      # benchmarks
npm run gallery    # docs/quality
npm run fixtures   # downloads the optional portrait test image
npm run lint
```

`scripts/oracle.py` regenerates the LiteRT reference outputs (Python with `ai-edge-litert`).
Contributions are welcome at [ciranda-dev/backdrop](https://github.com/ciranda-dev/backdrop).
Changes must not add telemetry or network access. A new model must come with its license and
model card.

## License

Apache-2.0. Copyright 2026 [Ciranda](https://ciranda.dev). See [LICENSE](LICENSE) and
[NOTICE](NOTICE). The bundled model is Google's, under Apache-2.0.
