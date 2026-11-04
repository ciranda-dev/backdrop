import test from 'brittle'
import { parseModel } from '../lib/tflite.js'
import { MODEL, shipped } from './helpers.js'

test('the shipped model reads as MediaPipe Selfie Segmentation (landscape)', (t) => {
  const { model } = shipped()
  t.is(model.description, 'keras2tflite_meet_1655.tflite.generated')
  t.alike(model.tensors[model.inputs[0]].shape, [1, 144, 256, 3])
  t.alike(model.tensors[model.outputs[0]].shape, [1, 144, 256, 1])
  const counts = {}
  for (const op of model.operators) counts[op.op] = (counts[op.op] || 0) + 1
  t.is(counts.CONV_2D, 43)
  t.is(counts.DEPTHWISE_CONV_2D, 11)
  t.is(counts.MEAN, 10)
  t.is(counts.DEQUANTIZE, 110, 'float16 weights')
  const custom = model.operators.find((op) => op.op === 'CUSTOM')
  t.is(custom.custom, 'Convolution2DTransposeBias')
  t.alike(
    Array.from(custom.options.raw),
    [1, 0, 0, 0, 2, 0, 0, 0, 2, 0, 0, 0],
    'SAME, stride 2 × 2'
  )
})

test('constants are decoded: float16 widened, int32 kept', (t) => {
  const { model } = shipped()
  const conv = model.operators.find((op) => op.op === 'CONV_2D')
  t.alike(conv.options, {
    padding: 'SAME',
    strideW: 2,
    strideH: 2,
    activation: 'NONE',
    dilationW: 1,
    dilationH: 1
  })
  const half = model.tensors.find((tensor) => tensor.type === 1 && tensor.data)
  t.ok(half.data instanceof Float32Array)
  const ints = model.tensors.find((tensor) => tensor.type === 2 && tensor.data)
  t.ok(ints.data instanceof Int32Array)
})

test('what is not a model is refused', (t) => {
  t.exception(() => parseModel(new Uint8Array(4)), /too short/)
  const wrong = new Uint8Array(MODEL)
  wrong[4] = 0x41
  t.exception(() => parseModel(wrong), /TFL3/)
  t.ok(
    parseModel(MODEL.buffer.slice(MODEL.byteOffset, MODEL.byteOffset + MODEL.byteLength)),
    'an ArrayBuffer is read too'
  )
})
