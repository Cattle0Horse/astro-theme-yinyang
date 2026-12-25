// Page changes and explicit month jumps can hand off to each other before
// the previous request settles. Only the last release can dismiss the notice.
let pending = 0
let timer = 0

export function beginNavigationLoading() {
  if (++pending === 1) {
    clearTimeout(timer)
    const notice = document.querySelector(".navigation-loading")
    if (!notice?.hasAttribute("data-loading")) {
      timer = window.setTimeout(() => notice?.setAttribute("data-loading", ""), 150)
    }
  }

  let finished = false
  return () => {
    if (finished) return
    finished = true
    if (--pending) return
    clearTimeout(timer)
    timer = window.setTimeout(() => document.querySelector(".navigation-loading")?.removeAttribute("data-loading"), 0)
  }
}
