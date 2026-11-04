import test from 'brittle'
import { planModel, samePadding, validOutput, activate } from '../lib/graph.js'
import { shipped } from './helpers.js'

test('SAME padding puts the odd pixel at the end, as TFLite does', (t) => {
  t.alike(samePadding(256, 2, 3), { out: 128, before: 0 })
  t.alike(samePadding(255, 2, 3), { out: 128, before: 1 })
  t.alike(samePadding(9, 1, 5), { out: 9, before: 2 })
  t.alike(samePadding(144, 2, 2), { out: 72, before: 0 })
  t.is(validOutput(18, 1, 1), 18)
  t.is(validOutput(9, 2, 3), 4)
})

test('the plan of the shipped model: 92 steps, every activation fused', (t) => {
  const { plan } = shipped()
  t.is(plan.steps.length, 92)
  t.absent(plan.steps.find((step) => step.kind === 'act'))
  const kinds = {}
  for (const step of plan.steps) kinds[step.kind] = (kinds[step.kind] || 0) + 1
  t.alike(kinds, { conv: 43, depthwise: 11, mean: 10, mul: 10, add: 14, resize: 3, tconv: 1 })
  const last = plan.steps.at(-1)
  t.is(last.kind, 'tconv')
  t.is(last.act, 'sigmoid', 'the final sigmoid rides on the transpose convolution')
  t.alike(plan.shapes.get(plan.output), { h: 144, w: 256, c: 1 })
})

test('activations', (t) => {
  t.is(activate(null, -2), -2)
  t.is(activate('relu', -2), 0)
  t.is(activate('relu6', 9), 6)
  t.is(activate('relu1', -3), -1)
  t.is(activate('hardswish', 1), (1 * 4) / 6)
  t.is(activate('hardswish', -4), -0)
  t.is(activate('sigmoid', 0), 0.5)
  t.exception(() => activate('tanh', 1))
})

function tiny(operators, tensors, inputs = [0], outputs) {
  return {
    tensors: tensors.map((tensor, index) => ({
      index,
      name: 't' + index,
      type: 0,
      data: null,
      ...tensor
    })),
    operators,
    inputs,
    outputs: outputs || [tensors.length - 1],
    description: ''
  }
}

test('an activation read twice stays its own step', (t) => {
  const model = tiny(
    [
      { op: 'ADD', inputs: [0, 0], outputs: [1], options: { activation: 'NONE' } },
      { op: 'RELU', inputs: [1], outputs: [2], options: {} },
      { op: 'ADD', inputs: [1, 2], outputs: [3], options: { activation: 'NONE' } }
    ],
    [
      { shape: [1, 2, 2, 4] },
      { shape: [1, 2, 2, 4] },
      { shape: [1, 2, 2, 4] },
      { shape: [1, 2, 2, 4] }
    ]
  )
  const plan = planModel(model)
  t.is(plan.steps.length, 3)
  t.is(plan.steps[1].kind, 'act')
})

test('what the engines do not run is refused by name', (t) => {
  const model = tiny(
    [{ op: 'OP_99', inputs: [0], outputs: [1], options: {} }],
    [{ shape: [1, 2, 2, 4] }, { shape: [1, 2, 2, 4] }]
  )
  t.exception(() => planModel(model), /OP_99/)
  const batch = tiny([], [{ shape: [2, 2, 2, 4] }], [0], [0])
  t.exception(() => planModel(batch), /batch/)
  const broadcast = tiny(
    [{ op: 'ADD', inputs: [0, 1], outputs: [2], options: { activation: 'NONE' } }],
    [{ shape: [1, 2, 2, 4] }, { shape: [1, 2, 1, 4] }, { shape: [1, 2, 2, 4] }],
    [0]
  )
  t.exception(() => planModel(broadcast), /input 1|constant|broadcast/)
})
