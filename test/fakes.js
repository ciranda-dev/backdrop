// Fakes of the browser APIs index.js and lib/worker.js use, shared so the test files agree
export const gpu = { linked: true }

function fakeGL() {
  const constants = new Map()
  const gl = new Proxy(
    {},
    {
      get(target, name) {
        if (name in target || typeof name !== 'string') return target[name]
        if (/^[A-Z0-9_]+$/.test(name)) {
          if (!constants.has(name)) constants.set(name, constants.size + 1)
          return constants.get(name)
        }
        return () => ({})
      }
    }
  )
  return Object.assign(gl, {
    getExtension: () => gl,
    getProgramParameter: (program, name) => name !== gl.COMPLETION_STATUS_KHR || gpu.linked,
    checkFramebufferStatus: () => gl.FRAMEBUFFER_COMPLETE,
    isContextLost: () => false
  })
}

globalThis.OffscreenCanvas = class {
  addEventListener() {}
  getContext() {
    return fakeGL()
  }
}
globalThis.VideoFrame = class {
  close() {}
}
