import { installReadingFeature } from "../../../core/runtime/feature-registry"

export function mountImages(article: HTMLElement) {
  const retryTemplate = article.querySelector<HTMLTemplateElement>("[data-image-retry]")?.content.firstElementChild
  if (!(retryTemplate instanceof HTMLButtonElement)) return
  const images = [...article.querySelectorAll<HTMLImageElement>(".loading-image-frame > img, .loading-image-frame > a > img")]
  const cleanup: (() => void)[] = []
  for (const image of images) {
    const frame = image.closest(".loading-image-frame")!
    const original = new URL(image.src, location.href)
    let disposed = false
    const failed = retryTemplate.cloneNode(true) as HTMLButtonElement
    const label = failed.querySelector("span")!
    frame.append(failed)
    const showImage = () => {
      frame.classList.remove("is-loading", "is-failed", "is-retrying")
      frame.classList.add("is-loaded")
      if (document.activeElement === failed && frame instanceof HTMLElement) {
        frame.tabIndex = -1
        frame.focus({ preventScroll: true })
      }
      failed.hidden = true
    }
    const complete = async () => {
      const src = image.currentSrc
      await image.decode().catch(() => undefined)
      if (!disposed && image.currentSrc === src && image.naturalWidth) showImage()
    }
    const error = () => {
      frame.classList.remove("is-loading", "is-loaded", "is-retrying")
      frame.classList.add("is-failed")
      failed.removeAttribute("aria-disabled")
      label.textContent = "点击重试"
      failed.hidden = false
    }
    const retry = (event: MouseEvent) => {
      event.preventDefault()
      if (failed.hasAttribute("aria-disabled") || !/^https?:$/u.test(original.protocol)) return
      const url = new URL(image.currentSrc || original.href)
      url.searchParams.set("retry", String(Date.now()))
      frame.classList.remove("is-failed")
      frame.classList.add("is-loading", "is-retrying")
      failed.setAttribute("aria-disabled", "true")
      label.textContent = "正在重试"
      image.removeAttribute("srcset")
      image.loading = "eager"
      image.src = url.href
    }
    image.addEventListener("load", complete)
    image.addEventListener("error", error)
    failed.addEventListener("click", retry)
    cleanup.push(() => {
      disposed = true
      image.removeEventListener("load", complete)
      image.removeEventListener("error", error)
      failed.removeEventListener("click", retry)
      failed.remove()
    })
    if (image.complete) {
      if (image.naturalWidth) showImage()
      else error()
    }
  }
  return () => {
    cleanup.forEach((dispose) => dispose())
  }
}

export function installImages() {
  installReadingFeature("[data-has-images]", mountImages)
}
