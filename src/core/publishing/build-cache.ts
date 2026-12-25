import { randomBytes } from "node:crypto"
import { access, mkdir, readdir, readFile, rename, unlink, writeFile } from "node:fs/promises"
import { join } from "node:path"

declare const __YINYANG_CACHE_DIR__: string | undefined

const ensuredDirs = new Set<string>()

export function resolveBuildCacheDir(): string | undefined {
  if (import.meta.env?.DEV) return undefined
  if (typeof __YINYANG_CACHE_DIR__ !== "string" || !__YINYANG_CACHE_DIR__) return undefined
  return __YINYANG_CACHE_DIR__
}

function cacheDirFor(cacheDir: string, namespace: string) {
  return join(cacheDir, namespace)
}

export async function hasCachedBinary(cacheDir: string | undefined, namespace: string, filename: string): Promise<boolean> {
  if (!cacheDir) return false
  try {
    await access(join(cacheDirFor(cacheDir, namespace), filename))
    return true
  } catch {
    return false
  }
}

export async function readCachedBinary(cacheDir: string | undefined, namespace: string, filename: string): Promise<Uint8Array | undefined> {
  if (!cacheDir) return undefined
  try {
    return new Uint8Array(await readFile(join(cacheDirFor(cacheDir, namespace), filename)))
  } catch {
    return undefined
  }
}

export async function writeCachedBinary(cacheDir: string | undefined, namespace: string, filename: string, data: Uint8Array): Promise<void> {
  if (!cacheDir) return
  const dir = cacheDirFor(cacheDir, namespace)
  const target = join(dir, filename)
  const temp = `${target}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`
  try {
    if (!ensuredDirs.has(dir)) {
      await mkdir(dir, { recursive: true })
      ensuredDirs.add(dir)
    }
    await writeFile(temp, data)
    await rename(temp, target)
  } catch {
    // Content-addressed entries are immutable; tolerate concurrent rename races or read-only caches.
    await unlink(temp).catch(() => {})
  }
}

export async function cachedBinary(cacheDir: string | undefined, namespace: string, filename: string, compute: () => Promise<Uint8Array>): Promise<Uint8Array> {
  const hit = await readCachedBinary(cacheDir, namespace, filename)
  if (hit) return hit
  const data = await compute()
  await writeCachedBinary(cacheDir, namespace, filename, data)
  return data
}

export async function pruneCacheNamespace(cacheDir: string | undefined, namespace: string, activeFiles: ReadonlySet<string>): Promise<void> {
  if (!cacheDir) return
  const dir = cacheDirFor(cacheDir, namespace)
  try {
    const entries = await readdir(dir)
    await Promise.all(entries.filter((entry) => !activeFiles.has(entry)).map((entry) => unlink(join(dir, entry)).catch(() => {})))
  } catch {
    // Missing or unreadable cache directories need no cleanup.
  }
}
