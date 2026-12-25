import PhotoSwipe from "photoswipe"
import styles from "photoswipe/style.css?inline"

export function openImageZoom(link: HTMLAnchorElement, image: HTMLImageElement) {
  const style = document.createElement("style")
  style.textContent = styles
  document.head.append(style)
  const viewer = new PhotoSwipe({
    dataSource: [
      {
        src: link.href,
        msrc: image.currentSrc || image.src,
        width: Number(image.getAttribute("width")) || image.naturalWidth,
        height: Number(image.getAttribute("height")) || image.naturalHeight,
        alt: image.alt
      }
    ],
    closeTitle: "关闭",
    zoomTitle: "缩放",
    showHideAnimationType: "fade",
    showAnimationDuration: 0,
    returnFocus: false
  })
  const destroy = () => viewer.destroy()
  document.addEventListener("astro:before-swap", destroy, { once: true })
  viewer.on("afterInit", () => {
    viewer.element?.setAttribute("aria-label", "图片预览")
    viewer.element?.setAttribute("aria-modal", "true")
  })
  viewer.on("destroy", () => {
    document.removeEventListener("astro:before-swap", destroy)
    style.remove()
    if (link.isConnected) link.focus({ preventScroll: true })
  })
  viewer.init()
}
