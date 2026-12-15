export const copyStatus = {
  pending: "正在复制",
  success: "已复制",
  error: "复制失败"
}

export type CopyState = keyof typeof copyStatus

type MountCopyIcon = typeof import("../components/ui/copy-icon").mountCopyIcon

const copyFeedbackDuration = 1800
let copyIconModule: MountCopyIcon | "loading" | undefined

export function prepareCopyIcon() {
  if (copyIconModule) return
  copyIconModule = "loading"
  void import("../components/ui/copy-icon").then(
    (module) => {
      copyIconModule = module.mountCopyIcon
    },
    () => {
      copyIconModule = undefined
    }
  )
}

export function createCopyFeedback(onChange: (state: CopyState | undefined) => void) {
  let state: CopyState | undefined
  let timer = 0
  let generation = 0
  let icon: ReturnType<MountCopyIcon>

  function update(next: CopyState | undefined) {
    state = next
    icon?.show(next)
    onChange(next)
  }

  function expireAfterDelay() {
    window.clearTimeout(timer)
    timer = window.setTimeout(() => {
      update(undefined)
    }, copyFeedbackDuration)
  }

  async function copy(button: HTMLButtonElement, write: () => Promise<void>) {
    if (state) {
      if (state !== "pending") expireAfterDelay()
      return
    }

    const operation = ++generation
    prepareCopyIcon()
    if (!icon && button.isConnected && typeof copyIconModule === "function") {
      try {
        icon = copyIconModule(button)
      } catch {
        // The static icons cover this operation if the morph cannot mount.
      }
    }
    update("pending")
    let result: "success" | "error"
    try {
      await write()
      result = "success"
    } catch {
      result = "error"
    }
    if (operation !== generation) return
    update(result)
    expireAfterDelay()
  }

  function reset() {
    generation++
    window.clearTimeout(timer)
    state = undefined
    icon?.dispose()
    icon = undefined
  }

  return { copy, reset }
}
