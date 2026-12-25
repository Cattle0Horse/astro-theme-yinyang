let opening = false
let installed = false

export function installImageZoomTrigger() {
  if (installed) return
  installed = true
  document.addEventListener("click", async (event) => {
    if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || !(event.target instanceof Element)) return
    const link = event.target.closest<HTMLAnchorElement>("a[data-image-zoom]")
    const image = link?.querySelector("img")
    if (!link || !image?.naturalWidth) return
    event.preventDefault()
    if (opening) return
    opening = true
    try {
      const { openImageZoom } = await import("./zoom")
      if (link.isConnected) openImageZoom(link, image)
    } catch {
      if (link.isConnected) location.assign(link.href)
    } finally {
      opening = false
    }
  })
}
