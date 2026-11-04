// For scripts/oracle.py: a copy of the shipped model cut just before its MediaPipe custom op
// (LiteRT doesn't have it), with that op's weights beside it. Two in-place edits of the FlatBuffer:
// the operator count drops by two (the custom op and its sigmoid) and the graph's output becomes
// the custom op's input. Writes .cache/truncated.tflite, .cache/tconv.w and .cache/tconv.b
import fs from 'fs'
import { parseModel } from '../lib/tflite.js'

const source = new URL('../models/selfie_segmentation_landscape.tflite', import.meta.url)
const bytes = fs.readFileSync(source)
const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
const u32 = (at) => view.getUint32(at, true)
const i32 = (at) => view.getInt32(at, true)
const field = (table, slot) => {
  const vtable = table - i32(table)
  const entry = 4 + 2 * slot
  if (entry >= view.getUint16(vtable, true)) return 0
  const offset = view.getUint16(vtable + entry, true)
  return offset ? table + offset : 0
}
const ref = (at) => at + u32(at)

const model = ref(0)
const graph = ref(ref(field(model, 2)) + 4)
const operators = ref(field(graph, 3))
const outputs = ref(field(graph, 2))
const count = u32(operators)
const custom = ref(operators + 4 + (count - 2) * 4)
const features = i32(ref(field(custom, 1)) + 4)
view.setUint32(operators, count - 2, true)
view.setInt32(outputs + 4, features, true)

fs.mkdirSync(new URL('../.cache/', import.meta.url), { recursive: true })
fs.writeFileSync(new URL('../.cache/truncated.tflite', import.meta.url), bytes)

const parsed = parseModel(fs.readFileSync(source))
const op = parsed.operators.find((o) => o.op === 'CUSTOM')
const producer = (index) => parsed.operators.find((o) => o.outputs.includes(index))
const weights = parsed.tensors[producer(op.inputs[1]).inputs[0]].data
const bias = parsed.tensors[producer(op.inputs[2]).inputs[0]].data
fs.writeFileSync(new URL('../.cache/tconv.w', import.meta.url), Buffer.from(weights.buffer))
fs.writeFileSync(new URL('../.cache/tconv.b', import.meta.url), Buffer.from(bias.buffer))
console.log('truncated at tensor', features)
