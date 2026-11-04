# 640 x 360 "webcam" frames for docs/quality, cropped from the public-domain photos it lists
# python scripts/frames.py <folder of the downloaded photos> docs/quality/frames
import sys
from PIL import Image
src = sys.argv[1]; out = sys.argv[2]
crops = {  # file: (x, y, w) as fractions of the photo's width/height; h follows 16:9
  'portrait.jpg': (0.0, 0.03, 1.0),
  'img1.jpg': (0.0, 0.18, 0.62),
  'img3.jpg': (0.36, 0.06, 0.62),
  'img4.jpg': (0.0, 0.02, 1.0),
  'img5.jpg': (0.0, 0.02, 1.0),
}
names = {'portrait.jpg': 'portrait', 'img1.jpg': 'headset', 'img3.jpg': 'curls', 'img4.jpg': 'office', 'img5.jpg': 'glasses'}
for f, (x, y, w) in crops.items():
    im = Image.open(src + '/' + f).convert('RGB')
    W, H = im.size
    cw = w * W; ch = cw * 9 / 16
    box = (int(x * W), int(y * H), int(x * W + cw), int(y * H + ch))
    im.crop(box).resize((640, 360), Image.LANCZOS).save(out + '/' + names[f] + '.png')
    print(names[f], box, (W, H))
