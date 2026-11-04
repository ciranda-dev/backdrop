// Fetches the optional test photo (MediaPipe's own segmentation test image, an official White
// House portrait in the public domain) into test/fixtures/portrait/, checked against its SHA-256.
// The tests and the GPU harness use it when it is there; nothing at run time ever fetches anything.
// Then: python scripts/oracle.py portrait (see that file) writes LiteRT's mask for it
import fs from 'fs'
import crypto from 'crypto'

const FILES = {
  'portrait.jpg': {
    url: 'https://storage.googleapis.com/mediapipe-assets/portrait.jpg',
    sha256: 'a6f11efaa834706db23f275b6115058fa87fc7f14362681e6abe14e82749de3e'
  }
}

const dir = new URL('../test/fixtures/portrait/', import.meta.url)
fs.mkdirSync(dir, { recursive: true })
for (const [name, { url, sha256 }] of Object.entries(FILES)) {
  const response = await fetch(url)
  if (!response.ok) throw new Error(url + ': ' + response.status)
  const bytes = Buffer.from(await response.arrayBuffer())
  const got = crypto.createHash('sha256').update(bytes).digest('hex')
  if (got !== sha256) throw new Error(name + ': unexpected SHA-256 ' + got)
  fs.writeFileSync(new URL(name, dir), bytes)
  console.log('fetched', name)
}
