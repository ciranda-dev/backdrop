# Raw person masks of each candidate model on the same frames (LiteRT, XNNPACK on the CPU), and
# their CPU time, as a montage: frame | landscape 256x144 | general 256x256 | multiclass 256x256
import sys, time, glob, os, numpy as np
from PIL import Image
from ai_edge_litert.interpreter import Interpreter
O = sys.argv[1]; M = sys.argv[2]
def tconv(feat, w, b):
    H, W = feat.shape[1] * 2, feat.shape[2] * 2
    out = np.zeros((H, W), np.float32)
    for fy in range(2):
        for fx in range(2):
            out[fy::2, fx::2] = np.tensordot(feat[0], w[0, fy, fx], axes=([2], [0]))
    return 1 / (1 + np.exp(-np.clip(out + b[0], -50, 50)))
def selfie(trunc, dump, size):
    it = Interpreter(model_path=trunc); it.allocate_tensors()
    w = np.fromfile(dump + '.w', np.float32).reshape(1, 2, 2, 16); b = np.fromfile(dump + '.b', np.float32)
    def run(img):
        x = (np.asarray(img.resize(size, Image.BILINEAR)).astype(np.float32) / 255.0)[None]
        it.set_tensor(it.get_input_details()[0]['index'], x); t = time.perf_counter(); it.invoke()
        feat = it.get_tensor(it.get_output_details()[0]['index']); m = tconv(feat, w, b)
        return m, (time.perf_counter() - t) * 1000
    return run
def multiclass(path):
    it = Interpreter(model_path=path, num_threads=4); it.allocate_tensors()
    def run(img):
        x = (np.asarray(img.resize((256, 256), Image.BILINEAR)).astype(np.float32) / 255.0)[None]
        it.set_tensor(it.get_input_details()[0]['index'], x); t = time.perf_counter(); it.invoke()
        y = it.get_tensor(it.get_output_details()[0]['index'])[0]
        e = np.exp(y - y.max(-1, keepdims=True)); p = e / e.sum(-1, keepdims=True)
        return 1 - p[..., 0], (time.perf_counter() - t) * 1000
    return run
models = [('landscape', selfie(O + '/truncated.tflite', O + '/tconv', (256, 144))),
          ('general', selfie(O + '/general-truncated.tflite', O + '/general-tconv', (256, 256))),
          ('multiclass', multiclass(M + '/selfie_multiclass_256x256.tflite'))]
times = {n: [] for n, _ in models}
rows = []
for f in sorted(glob.glob('frames/*.png')):
    img = Image.open(f).convert('RGB')
    row = [img]
    for name, run in models:
        for _ in range(3): m, ms = run(img)
        times[name].append(ms)
        mask = Image.fromarray((m * 255).astype(np.uint8)).resize((640, 360), Image.BILINEAR)
        row.append(mask.convert('RGB'))
        mask.save('masks/%s-%s.png' % (os.path.basename(f)[:-4], name))
    rows.append(row)
sheet = Image.new('RGB', (4 * 330, len(rows) * 190), 'white')
for r, row in enumerate(rows):
    for c, im in enumerate(row):
        sheet.paste(im.resize((320, 180)), (c * 330, r * 190))
sheet.save('compare.png')
for n, t in times.items(): print(n, 'LiteRT CPU ms median %.2f' % np.median(t))
