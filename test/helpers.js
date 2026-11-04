import fs from 'fs'
import { parseModel } from '../lib/tflite.js'
import { planModel } from '../lib/graph.js'

export const MODEL = fs.readFileSync(
  new URL('../models/selfie_segmentation_landscape.tflite', import.meta.url)
)

let cached = null
export function shipped() {
  if (!cached) {
    const model = parseModel(MODEL)
    cached = { model, plan: planModel(model) }
  }
  return cached
}

// The same deterministic input scripts/oracle.py feeds LiteRT
export function synthetic() {
  const out = new Float32Array(144 * 256 * 3)
  for (let y = 0; y < 144; y++) {
    for (let x = 0; x < 256; x++) {
      for (let c = 0; c < 3; c++) {
        out[(y * 256 + x) * 3 + c] =
          0.5 + 0.5 * Math.sin(0.07 * x + 0.11 * y + c * 1.3) * Math.cos(0.05 * x - 0.03 * y)
      }
    }
  }
  return out
}

export function fixture(name) {
  const url = new URL('./fixtures/' + name, import.meta.url)
  if (!fs.existsSync(url)) return null
  const bytes = fs.readFileSync(url)
  return bytes
}

export function maxAbs(a, b) {
  let max = 0
  for (let i = 0; i < a.length; i++) max = Math.max(max, Math.abs(a[i] - b[i]))
  return max
}
