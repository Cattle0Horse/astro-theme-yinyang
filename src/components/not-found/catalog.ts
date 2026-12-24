export const FALLBACK_TIMEOUT_MS = 1800

export const scenes = {
  sleep: { mobile: true },
  "black-hole": { mobile: true },
  flashlight: { mobile: false },
  receipt: { mobile: true },
  constellation: { mobile: false },
  puzzle: { mobile: true },
  terminal: { mobile: false, articles: true },
  channel: { mobile: true, articles: true },
  cat: { mobile: true },
  "draw-home": { mobile: true }
}

export type SceneName = keyof typeof scenes

export function isSceneName(name: unknown): name is SceneName {
  return typeof name === "string" && Object.hasOwn(scenes, name)
}

export function resolveScenes(available: readonly string[] | undefined) {
  if (available === undefined) return Object.keys(scenes).filter(isSceneName)
  return [...new Set(available.map((name) => name.toLowerCase()).filter(isSceneName))]
}

export function selectScene(enabled: readonly SceneName[], mobile: boolean, requested: string | null, random = Math.random) {
  const candidates = enabled.filter((name) => !mobile || scenes[name].mobile)
  if (requested !== null) return isSceneName(requested) && candidates.includes(requested) ? requested : undefined
  return candidates[Math.floor(random() * candidates.length)]
}
