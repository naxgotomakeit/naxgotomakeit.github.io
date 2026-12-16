// Training-free, single-image inspection of a known regular grid. The majority
// must depict the same object. Translation is a nuisance; orientation is not.
// Scores express evidence relative to this particular sheet, not probabilities.
globalThis.detectOdd = function detectOdd({data, width, height}, cols, rows) {
  if (![cols, rows].every(Number.isInteger) || cols < 1 || rows < 1 ||
      cols * rows > 10000 || cols > width || rows > height || data.length !== width * height * 4)
    throw new RangeError('Invalid grid or pixel buffer')
  const count = cols * rows
  const cw = width / cols, ch = height / rows
  const side = Math.min(64, Math.max(12, Math.floor(Math.min(cw, ch))),
                        Math.max(12, Math.floor(Math.sqrt(3200000 / count))))
  const area = side * side
  const radius = Math.max(1, Math.round(side * .075))
  const N = side - 2 * radius
  const pixels = N * N
  const raw = new Uint8Array(count * area * 3)
  const luma = new Float32Array(count * area)
  const mean = new Float32Array(area)

  // Sample at pixel centers. Preserve native sampling on small square tiles.
  for (let k = 0; k < count; k++) {
    const left = (k % cols) * cw, top = Math.floor(k / cols) * ch
    const base = k * area
    let sum = 0, sq = 0
    for (let y = 0; y < side; y++) {
      const v = Math.max(0, Math.min(height - 1, top + (y + .5) * ch / side - .5))
      const iy = Math.floor(v), fy = v - iy
      const down = iy + 1 < height ? width * 4 : 0
      for (let x = 0; x < side; x++) {
        const u = Math.max(0, Math.min(width - 1, left + (x + .5) * cw / side - .5))
        const ix = Math.floor(u), fx = u - ix, right = ix + 1 < width ? 4 : 0
        const i = base + y * side + x
        for (let c = 0; c < 3; c++) {
          const a = (iy * width + ix) * 4 + c
          raw[i*3+c] = Math.round((1-fy)*((1-fx)*data[a]+fx*data[a+right]) +
                                    fy*((1-fx)*data[a+down]+fx*data[a+down+right]))
        }
        const value = .299 * raw[i*3] + .587 * raw[i*3+1] + .114 * raw[i*3+2]
        luma[i] = value
        sum += value
        sq += value * value
      }
    }
    sum /= area
    const sd = Math.sqrt(Math.max(100, sq / area - sum * sum))
    for (let i = 0; i < area; i++) {
      luma[base+i] = (luma[base+i] - sum) / sd
      mean[i] += luma[base+i] / count
    }
  }

  // First align to the rough average, then sharpen it and refine the shift.
  // The search uses a strided interior and a bounded loss for damaged parts.
  const offsets = [], hotspots = []
  const shifts = new Int16Array(count)
  const aligned = new Uint8Array(count * pixels * 3)
  const center = new Float32Array(pixels * 3)
  const loss = (base, shift, stride) => {
    let cost = 0
    for (let y = radius; y < side-radius; y += stride) {
      const end = y * side + side - radius
      for (let i = y * side + radius; i < end; i += stride) {
        const d = mean[i] - luma[base + i + shift]
        cost += Math.min(d*d, 5)
      }
    }
    return cost
  }
  const sharp = new Float32Array(area)
  for (let k = 0; k < count; k++) {
    const base = k * area
    let best = Infinity, shift = 0
    for (let y = -radius; y <= radius; y++) {
      for (let x = -radius; x <= radius; x++) {
        const candidate = y * side + x
        const cost = loss(base, candidate, side >= 36 ? 3 : 2) + .005 * (x*x + y*y)
        if (cost < best) { best = cost; shift = candidate }
      }
    }
    shifts[k] = shift
    for (let y = radius; y < side-radius; y++)
      for (let i = y*side+radius; i < (y+1)*side-radius; i++)
        sharp[i] += luma[base+i+shift] / count
  }
  mean.set(sharp)
  for (let k = 0; k < count; k++) {
    const base = k * area
    const sy = Math.round(shifts[k] / side), sx = shifts[k] - sy * side
    let best = Infinity, dx = sx, dy = sy
    for (let y = Math.max(-radius, sy-1); y <= Math.min(radius, sy+1); y++) {
      for (let x = Math.max(-radius, sx-1); x <= Math.min(radius, sx+1); x++) {
        const cost = loss(base, y*side+x, 2) + .005*(x*x+y*y)
        if (cost < best) { best = cost; dx = x; dy = y }
      }
    }
    const shift = dy * side + dx
    const refine = (offset, atEdge) => {
      if (atEdge) return 0
      const a = loss(base, shift-offset, 2), b = loss(base, shift+offset, 2)
      const delta = .5 * (a-b) / Math.max(.01, a+b-2*best)
      return Math.abs(delta) < .1 ? 0 : Math.max(-.5, Math.min(.5, delta))
    }
    const fx = refine(1, Math.abs(dx) === radius)
    const fy = refine(side, Math.abs(dy) === radius)
    offsets.push([dx+fx,dy+fy])
    const ax = Math.abs(fx), ay = Math.abs(fy)
    const rx = Math.sign(fx)*3, ry = Math.sign(fy)*3*side
    let j = 0
    for (let y = radius; y < side-radius; y++) {
      let a = (base + shift + y*side + radius)*3
      for (let x = 0; x < N*3; x++, a++, j++) {
        const val = Math.round((1-ay)*((1-ax)*raw[a] + ax*raw[a+rx]) +
                                ay*((1-ax)*raw[a+ry] + ax*raw[a+ry+rx]))
        aligned[k*pixels*3+j] = val
        center[j] += val / count
      }
    }
  }

  // Estimate normal variation at each position. Clip the influence of sparse
  // outliers before computing both a whole-cell and a sliding-window residual.
  const spread = new Float32Array(pixels)
  const correction = new Float32Array(pixels*3)
  for (let k = 0; k < count; k++) {
    const base = k*pixels*3
    for (let i = 0; i < pixels*3; i++) {
      const d = aligned[base+i] - center[i]
      correction[i] += Math.min(18, Math.max(-18, d)) / count
      spread[Math.floor(i/3)] += Math.min(42, Math.abs(d)) / (count*3)
    }
  }
  for (let i = 0; i < center.length; i++) center[i] += correction[i]
  const local = [], global = []
  const pitch = N+1, window = Math.max(2, Math.round(N*.085))
  const integral = new Float64Array(pitch*pitch)
  for (let k = 0; k < count; k++) {
    let peak = 0, p = 0, hotspot = null
    const base = k*pixels*3
    for (let y = 1; y <= N; y++) {
      let row = 0
      for (let x = 1; x <= N; x++, p++) {
        let d = 0
        for (let c = p*3; c < p*3+3; c++)
          d += Math.abs(aligned[base+c] - center[c])
        const residual = Math.max(0, d/3 - 1.5*spread[p]) / (14 + spread[p])
        row += residual * residual
        const i = y*pitch+x
        integral[i] = integral[i-pitch]+row
        if (x >= window && y >= window) {
          const t = i-window*pitch
          const energy = integral[i]-integral[i-window]-integral[t]+integral[t-window]
          if(energy > peak){
            peak = energy
            hotspot = [(radius + x - window/2 + offsets[k][0])/side,
                       (radius + y - window/2 + offsets[k][1])/side,window/side]
          }
        }
      }
    }
    hotspots.push(hotspot)
    local.push(Math.sqrt(peak)/window)
    global.push(Math.sqrt(integral[pitch*pitch-1]/pixels))
  }
  // Median and MAD are robust to a minority of defects. Floors prevent a
  // near-identical batch from flagging single-level rounding differences.
  function standardize(values, floor) {
    const median = a => a.sort((x,y)=>x-y)[Math.floor(a.length/2)]
    const mid = median(values.slice())
    const mad = median(values.map(x=>Math.abs(x-mid)))
    const unit = Math.max(floor, 1.4826*mad, mid*.14)
    return values.map(x=>Math.max(0,(x-mid)/unit))
  }
  const a = standardize(local,.17), b = standardize(global,.032)
  return a.map((v,index)=>{
    const z = Math.max(v,b[index])
    return {index, score:100*z/(z+5), flag:z>=6, hotspot:hotspots[index]}
  }).sort((x,y)=>y.score-x.score)
}
