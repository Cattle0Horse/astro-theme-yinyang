export interface SoftDragOptions {
  restSize: number
  baseRadius: number
  omegaLead?: number
  omegaTrail?: number
  maxLeadLag?: number
  maxTrailLag?: number
  edgeMax?: number
  edgeDamp?: number
  radiusGain?: number
  perpExp?: number
}

interface EdgeState {
  x: number
  v: number
}

const cssProperties = ["--drag-start", "--drag-end", "--drag-cross", "--drag-radius"] as const

// Two substeps keep high natural frequencies stable across display refresh rates while preserving exact critical damping (zeta = 1).
function stepCritSpring(state: EdgeState, target: number, omega: number, dt: number) {
  const h = dt / 2
  const k = omega * omega
  const c = 2 * omega
  for (let i = 0; i < 2; i++) {
    const force = (target - state.x) * k - state.v * c
    state.v += force * h
    state.x += state.v * h
  }
}

export function createSoftDrag(target: HTMLElement, options: SoftDragOptions) {
  const omegaLead = options.omegaLead ?? 26
  const omegaTrail = options.omegaTrail ?? 15
  const maxLeadLag = options.maxLeadLag ?? 2.2
  const maxTrailLag = options.maxTrailLag ?? 5.5
  const edgeMax = options.edgeMax ?? 3.5
  const edgeDamp = options.edgeDamp ?? 48
  const radiusGain = options.radiusGain ?? 0.25
  const perpExp = options.perpExp ?? 0.55
  const baseRadius = options.baseRadius

  let restSize = options.restSize
  let active = false
  let frame = 0
  let lastTime = 0
  let centerPx = 0
  let prevCenterPx = 0
  let overscroll = 0
  let smoothVel = 0
  let dir: -1 | 0 | 1 = 0
  const startEdge: EdgeState = { x: 0, v: 0 }
  const endEdge: EdgeState = { x: 0, v: 0 }

  function clearProperties() {
    for (const name of cssProperties) target.style.removeProperty(name)
  }

  function reset() {
    if (frame) {
      cancelAnimationFrame(frame)
      frame = 0
    }
    active = false
    overscroll = 0
    smoothVel = 0
    dir = 0
    startEdge.v = 0
    endEdge.v = 0
    clearProperties()
  }

  function schedule() {
    if (frame) return
    lastTime = performance.now()
    frame = requestAnimationFrame(tick)
  }

  function tick(now: number) {
    frame = 0
    const dt = Math.min(0.032, Math.max(0.004, (now - lastTime) / 1000))
    lastTime = now

    const instVel = (centerPx - prevCenterPx) / dt
    prevCenterPx = centerPx
    smoothVel += (instVel - smoothVel) * (1 - Math.exp(-22 * dt))

    if (!active) {
      dir = 0
    } else if (smoothVel > 18) {
      dir = 1
    } else if (smoothVel < -18) {
      dir = -1
    } else if (Math.abs(smoothVel) < 6) {
      dir = 0
    }

    const half = restSize / 2
    const idealStart = centerPx - half
    const idealEnd = centerPx + half
    let restStart = idealStart
    let restEnd = idealEnd

    if (active && overscroll < -1) {
      const d = -overscroll
      restStart -= (d * edgeMax) / (d + edgeDamp)
    } else if (active && overscroll > 1) {
      const d = overscroll
      restEnd += (d * edgeMax) / (d + edgeDamp)
    }

    if (dir === 1) {
      stepCritSpring(endEdge, restEnd, omegaLead, dt)
      stepCritSpring(startEdge, restStart, omegaTrail, dt)
      if (restEnd - endEdge.x > maxLeadLag) {
        endEdge.x = restEnd - maxLeadLag
        endEdge.v *= 0.4
      }
      if (endEdge.x > restEnd) {
        endEdge.x = restEnd
        endEdge.v = 0
      }
      if (restStart - startEdge.x > maxTrailLag) {
        startEdge.x = restStart - maxTrailLag
        startEdge.v *= 0.4
      }
    } else if (dir === -1) {
      stepCritSpring(startEdge, restStart, omegaLead, dt)
      stepCritSpring(endEdge, restEnd, omegaTrail, dt)
      if (startEdge.x - restStart > maxLeadLag) {
        startEdge.x = restStart + maxLeadLag
        startEdge.v *= 0.4
      }
      if (startEdge.x < restStart) {
        startEdge.x = restStart
        startEdge.v = 0
      }
      if (endEdge.x - restEnd > maxTrailLag) {
        endEdge.x = restEnd + maxTrailLag
        endEdge.v *= 0.4
      }
    } else {
      stepCritSpring(startEdge, restStart, omegaTrail, dt)
      stepCritSpring(endEdge, restEnd, omegaTrail, dt)
    }

    const startDelta = startEdge.x - idealStart
    const endDelta = idealEnd - endEdge.x
    const liveSize = Math.max(restSize * 0.84, endEdge.x - startEdge.x)
    const crossScale = 1 / Math.pow(liveSize / restSize, perpExp)
    const radius = baseRadius + Math.max(0, liveSize - restSize) * radiusGain

    if (!active && Math.abs(startDelta) < 0.04 && Math.abs(endDelta) < 0.04 && Math.abs(startEdge.v) < 0.5 && Math.abs(endEdge.v) < 0.5) {
      reset()
      return
    }

    target.style.setProperty("--drag-start", startDelta.toFixed(2) + "px")
    target.style.setProperty("--drag-end", endDelta.toFixed(2) + "px")
    target.style.setProperty("--drag-cross", crossScale.toFixed(3))
    target.style.setProperty("--drag-radius", radius.toFixed(2) + "px")
    schedule()
  }

  function start(initialCenterPx: number, nextRestSize?: number) {
    if (frame) {
      cancelAnimationFrame(frame)
      frame = 0
    }
    if (nextRestSize && nextRestSize > 0) restSize = nextRestSize
    const half = restSize / 2
    active = true
    centerPx = initialCenterPx
    prevCenterPx = initialCenterPx
    overscroll = 0
    smoothVel = 0
    dir = 0
    startEdge.x = initialCenterPx - half
    startEdge.v = 0
    endEdge.x = initialCenterPx + half
    endEdge.v = 0
    lastTime = performance.now()
    clearProperties()
  }

  function move(nextCenterPx: number, nextOverscroll = 0) {
    if (!active) return
    centerPx = nextCenterPx
    overscroll = nextOverscroll
    schedule()
  }

  function release(targetCenterPx?: number) {
    if (!active) return
    active = false
    overscroll = 0
    dir = 0
    if (targetCenterPx !== undefined) {
      const shift = targetCenterPx - centerPx
      centerPx = targetCenterPx
      prevCenterPx = targetCenterPx
      startEdge.x += shift
      endEdge.x += shift
    }
    const half = restSize / 2
    const displaced = Math.abs(startEdge.x - (centerPx - half)) >= 0.04 || Math.abs(endEdge.x - (centerPx + half)) >= 0.04
    if (displaced || Math.abs(startEdge.v) >= 0.5 || Math.abs(endEdge.v) >= 0.5) schedule()
    else reset()
  }

  return {
    start,
    move,
    release,
    reset,
    destroy: reset
  }
}
