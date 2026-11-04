# The reference the tests compare against: Google's own LiteRT runs the shipped model on an input
# and the expected mask is written to test/fixtures. LiteRT has no Convolution2DTransposeBias (a
# MediaPipe custom op), so the model is cut just before it (two in-place edits, see
# scripts/truncate.js) and that last layer, 2 × 2 at stride 2 with no padding, is done here with
# numpy, as mediapipe/util/tflite/operations/transpose_conv_bias.cc does.
#
#   python -m venv .venv && .venv/bin/pip install ai-edge-litert numpy pillow
#   node scripts/truncate.js            # writes .cache/truncated.tflite and the last layer's weights
#   .venv/bin/python scripts/oracle.py synthetic
#   .venv/bin/python scripts/oracle.py portrait  # after node scripts/fixtures.js
import sys, numpy as np
from ai_edge_litert.interpreter import Interpreter

def synthetic():
    # the same formula as test/reference.js: deterministic, no photo needed
    y, x, c = np.meshgrid(np.arange(144), np.arange(256), np.arange(3), indexing='ij')
    return (0.5 + 0.5 * np.sin(0.07 * x + 0.11 * y + c * 1.3) * np.cos(0.05 * x - 0.03 * y)).astype(np.float32)

def portrait():
    from PIL import Image
    img = Image.open('test/fixtures/portrait/portrait.jpg').convert('RGB').resize((256, 144), Image.BILINEAR)
    return np.asarray(img).astype(np.float32) / 255.0

def run(x):
    it = Interpreter(model_path='.cache/truncated.tflite')
    it.allocate_tensors()
    it.set_tensor(it.get_input_details()[0]['index'], x[None])
    it.invoke()
    feat = it.get_tensor(it.get_output_details()[0]['index'])
    w = np.fromfile('.cache/tconv.w', np.float32).reshape(1, 2, 2, 16)
    b = np.fromfile('.cache/tconv.b', np.float32)
    out = np.zeros((144, 256), np.float32)
    for fy in range(2):
        for fx in range(2):
            out[fy::2, fx::2] = np.tensordot(feat[0], w[0, fy, fx], axes=([2], [0]))
    return 1 / (1 + np.exp(-np.clip(out + b[0], -60, 60)))

which = sys.argv[1]
if which == 'synthetic':
    mask = run(synthetic())
    np.round(mask * 65535).astype('<u2').tofile('test/fixtures/synthetic-mask.u16')
else:
    x = portrait()
    x.tofile('test/fixtures/portrait/input.f32')
    run(x).astype('<f4').tofile('test/fixtures/portrait/mask.f32')
print('done')
