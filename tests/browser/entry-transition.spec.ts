import { expect, test, type Page } from "@playwright/test"
import type { TransitionBeforeSwapEvent } from "astro:transitions/client"
import { waitForPageEntrance } from "./page-entrance"

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    document.addEventListener("astro:before-swap", (event) => {
      const { viewTransition } = event as TransitionBeforeSwapEvent
      void viewTransition.ready.then(
        () => {
          const snapshots = ["title", "text", "time"].filter((part) => {
            const name = "entry-" + part
            return ["old", "new"].every((phase) => getComputedStyle(document.documentElement, "::view-transition-" + phase + "(" + name + ")").animationName !== "none")
          })
          document.body.dataset.sharedSnapshots = snapshots.join(" ")
        },
        () => {}
      )
    })
  })
})

test("Blog title and date are shared on opening an article and returning to its list", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto("/")
  await page.getByRole("link", { name: "阅读与记录之间" }).click()
  await expect(page.getByRole("heading", { name: "阅读与记录之间", exact: true })).toBeVisible()
  await expect(page.locator(".article-heading time")).toHaveText(/^\d{4}\.\d{2}\.\d{2}/u)
  await expect(page.locator("body")).toHaveAttribute("data-shared-snapshots", "title time")
  await expect(page.locator(".article-title span")).toHaveCSS("view-transition-name", "none")
  await page.goBack()
  await expect(page.getByRole("link", { name: "阅读与记录之间" })).toBeVisible()
  await expect(page.locator("body")).toHaveAttribute("data-shared-snapshots", "title time")
})

async function pauseNextEntrance(page: Page) {
  await page.evaluate(() => {
    document.addEventListener(
      "astro:before-swap",
      (event) => {
        const { viewTransition } = event as TransitionBeforeSwapEvent
        void viewTransition.ready.then(() => {
          for (const animation of document.getAnimations()) {
            const effect = animation.effect
            if (effect instanceof KeyframeEffect && (effect.pseudoElement?.startsWith("::view-transition") || effect.target?.matches(".reading > *"))) {
              animation.pause()
            }
          }
        })
      },
      { once: true }
    )
  })
}

type SharedGeometry = Array<Record<"x" | "y" | "width" | "height" | "dx" | "dy", number>>

async function trackSharedMotion(page: Page) {
  await page.evaluate(() => {
    const names = ["entry-title", "entry-time"]
    document.addEventListener("astro:before-swap", (event) => {
      const { viewTransition, newDocument } = event as TransitionBeforeSwapEvent
      const opening = !!newDocument.querySelector("[data-entry-detail]")
      void viewTransition.ready.then(
        () => {
          // The parent entrance also changes the shared elements' viewport coordinates.
          if (opening) for (const animation of document.querySelector(".article-heading")!.getAnimations()) animation.pause()
          const effects = names.map((name) => {
            const pseudo = "::view-transition-group(" + name + ")"
            const animation = document.getAnimations().find(({ effect }) => effect instanceof KeyframeEffect && effect.pseudoElement === pseudo)!
            animation.pause()
            animation.currentTime = opening ? Number(animation.effect!.getComputedTiming().activeDuration) * 0.2 : 0
            return { pseudo, effect: animation.effect as KeyframeEffect }
          })
          // Read the target animation after its ready handler has installed the continued path.
          queueMicrotask(() => {
            const root = document.documentElement
            const geometry = effects.map(({ pseudo, effect }) => {
              const { transform, width, height } = getComputedStyle(root, pseudo)
              const { e, f } = new DOMMatrixReadOnly(transform)
              const frames = effect.getKeyframes()
              const first = new DOMMatrixReadOnly(String(frames[0].transform))
              const next = new DOMMatrixReadOnly(String(frames[1].transform))
              return { x: e, y: f, width: parseFloat(width), height: parseFloat(height), dx: next.e - first.e, dy: next.f - first.f }
            })
            document.body.dataset.entryGeometry = JSON.stringify(geometry)
            if (!opening) document.body.dataset.tagShared = String(getComputedStyle(root, "::view-transition-new(entry-tag)").animationName !== "none")
          })
        },
        () => {}
      )
    })
  })
  return async () => {
    const body = page.locator("body")
    await expect(body).toHaveAttribute("data-entry-geometry", /.+/u)
    return JSON.parse((await body.getAttribute("data-entry-geometry"))!) as SharedGeometry
  }
}

function expectContinuousMotion(incoming: SharedGeometry, outgoing: SharedGeometry) {
  for (const [index, from] of incoming.entries()) {
    const to = outgoing[index]
    for (const axis of ["x", "y", "width", "height"] as const) expect(Math.abs(to[axis] - from[axis])).toBeLessThan(0.2)
    expect(from.dx * to.dx + from.dy * to.dy).toBeGreaterThan(0)
  }
}

test("immediate Back reverses a Note from its in-flight title and time", async ({ page }) => {
  await page.goto("/notes/")
  const readGeometry = await trackSharedMotion(page)
  const link = page.locator('[data-entry-preview="/notes/2026-11/002/"] .entry-name')
  await link.click()
  const incoming = await readGeometry()
  await page.goBack()
  await expect(link).toBeInViewport()
  expectContinuousMotion(incoming, await readGeometry())
})

test.describe("touch-capable navigation", () => {
  test.use({ hasTouch: true })
  for (const input of ["mouse", "touch", "keyboard"] as const) {
    test(`a ${input} tag activation continues the moving title and date into the tag page`, async ({ page }) => {
      await page.setViewportSize(input === "touch" ? { width: 390, height: 800 } : { width: 1440, height: 900 })
      await page.goto("/")
      const readGeometry = await trackSharedMotion(page)
      await page.getByRole("link", { name: "阅读与记录之间" }).click()
      const incoming = await readGeometry()
      const tag = page.getByRole("link", { name: "#Markdown" })
      const { x, y, width, height } = (await tag.boundingBox())!
      if (input === "mouse") await page.mouse.click(x + width / 2, y + height / 2)
      else if (input === "touch") await page.touchscreen.tap(x + width / 2, y + height / 2)
      else await tag.press("Enter")

      await expect(page).toHaveURL(/\/tags\/markdown\/$/u)
      await expect(page.locator("body")).toHaveAttribute("data-tag-shared", "true")
      expectContinuousMotion(incoming, await readGeometry())
      await expect(page.getByRole("heading", { name: "#Markdown" })).toBeVisible()
      await expect(page.getByRole("link", { name: "阅读与记录之间" })).toBeVisible()
      await page.goBack()
      await expect(page).toHaveURL(/\/posts\/reading\/markdown\/$/u)
    })
  }
})

test("the site title and table of contents work before the article entrance ends", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto("/")
  const article = page.getByRole("link", { name: "阅读与记录之间" })
  const openArticle = async () => {
    await pauseNextEntrance(page)
    await article.click()
    await expect(page.locator("body")).toHaveAttribute("data-shared-snapshots", "title time")
  }
  await openArticle()
  await page.locator(".site-name").click()
  await expect(page.getByRole("heading", { name: "Blog" })).toBeVisible()
  await waitForPageEntrance(page)
  await openArticle()

  const chapter = page.getByRole("navigation", { name: "文章目录" }).getByRole("link", { name: "表达与结构" })
  const fragment = await chapter.getAttribute("href")
  const start = await chapter.evaluate((link) => {
    link.addEventListener(
      "click",
      () => {
        link.setAttribute("data-click-hash", location.hash)
        link.setAttribute("data-click-y", String(scrollY))
      },
      { once: true }
    )
    return scrollY
  })
  const { x, y, width, height } = (await chapter.boundingBox())!
  await page.mouse.click(x + width / 2, y + height / 2)
  await expect(chapter).toHaveAttribute("data-click-hash", fragment!)
  await expect(chapter).toHaveAttribute("data-click-y", String(start))
})

test("an untitled Note shares its opening heading with the generated title in both directions", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 })
  await page.goto("/notes/")
  const note = page.locator('[data-entry-preview="/notes/2026-11/001/"]')
  const heading = note.locator(".reading > h2")
  const text = await heading.innerText()
  await note.locator(".note-entry-time").click()
  await expect(page).toHaveURL(/\/notes\/2026-11\/001\/$/u)
  await expect(page.locator(".article-title")).toHaveText(text)
  await expect(page.locator("body")).toHaveAttribute("data-shared-snapshots", "title time")
  await page.goBack()
  await expect(heading).toBeInViewport()
  await expect(page.locator("body")).toHaveAttribute("data-shared-snapshots", "title time")
  await waitForPageEntrance(page)
  await expect(heading).toHaveCSS("view-transition-name", "none")
})

test("an untitled brief shares the visible paragraph instead of the hidden heading on open and return", async ({ page }) => {
  await page.goto("/notes/")
  const note = page.locator('[data-entry-preview="/notes/2026-11/001/"]')
  await note.locator(".entry-toggle").click()
  await page.mouse.move(0, 0)
  const excerpt = note.locator(".brief-excerpt")
  await expect(excerpt).toBeVisible()
  const text = await excerpt.innerText()
  await note.locator(".note-entry-time").click()
  await expect(page.locator(".article .reading > p").first()).toHaveText(text)
  await expect(page.locator("body")).toHaveAttribute("data-shared-snapshots", "text time")
  await page.goBack()
  await expect(excerpt).toBeInViewport()
  await expect(page.locator("body")).toHaveAttribute("data-shared-snapshots", "text time")
})

test("Back keeps a scrolled detail title behind the mobile header while the visible time returns", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 820 })
  await page.goto("/notes/2026-10/")
  const link = page.locator('[data-month="2026-10"] .entry-name')
  await expect(page.locator('[data-month="2026-11"]')).toHaveCount(1)
  await link.evaluate((title) => window.scrollBy(0, title.getBoundingClientRect().top - 140))
  await expect(page.locator('[data-month="2026-10"] .note-entry-time')).toBeInViewport()
  await link.click()
  await expect(page.locator(".article-title")).toBeVisible()
  await waitForPageEntrance(page)
  await page.locator(".article-title [data-entry-part]").evaluate((title) => {
    const header = document.querySelector(".site-header")!.getBoundingClientRect()
    const rect = title.getBoundingClientRect()
    window.scrollBy(0, rect.top + rect.height / 2 - header.height / 2)
  })
  await page.goBack()
  await expect(link).toBeInViewport()
  await expect(page.locator("body")).toHaveAttribute("data-shared-snapshots", "time")
})

test("a visible Note below the current month can return to the same line across the month boundary", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto("/notes/2026-10/")
  const month = page.locator('[data-month="2026-08"]')
  await month.evaluate((node) => window.scrollBy(0, node.getBoundingClientRect().top - 145))
  const note = month.locator('[data-entry-preview="/notes/2026-08/001/"]')
  const paragraph = note.locator(".reading > p")
  await expect(paragraph).toBeInViewport()
  await waitForPageEntrance(page)
  const top = (await paragraph.boundingBox())!.y
  await note.locator(".note-entry-time").click()
  await expect(page.locator(".article-title")).toHaveText("一句话也算写作。先留下，再回头。")
  await expect(page.locator("body")).toHaveAttribute("data-shared-snapshots", "title time")
  await waitForPageEntrance(page)
  await page.goBack()
  await expect(page).toHaveURL(/\/notes\/2026-10\/$/u)
  await expect(page.locator("body")).toHaveAttribute("data-shared-snapshots", "title time")
  await waitForPageEntrance(page)
  expect((await paragraph.boundingBox())!.y).toBeCloseTo(top, 0)
})

test("returning across two folded months restores the visible Note and keyboard focus without replaying the timeline entrance", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 840 })
  await page.goto("/notes/")
  for (const key of ["2026-11", "2026-10"]) {
    const heading = page.locator(`[data-month="${key}"] .one-month`)
    await heading.click()
    await expect(heading).toHaveAttribute("aria-expanded", "false")
    await waitForPageEntrance(page)
  }
  const link = page.getByRole("link", { name: "两种写作速度" })
  await page.evaluate(() => window.scrollTo(0, 200))
  await expect(link).toBeInViewport()
  const top = (await link.boundingBox())!.y
  await link.press("Enter")
  await expect(page.locator(".article-title")).toHaveText("两种写作速度")
  await waitForPageEntrance(page)
  await page.evaluate(() => {
    document.addEventListener(
      "astro:before-swap",
      (event) => {
        void (event as TransitionBeforeSwapEvent).viewTransition.ready.then(() => {
          const replay = document.getAnimations().some(({ effect }) => effect instanceof KeyframeEffect && effect.target?.matches(".month-rail, .month-axis, .day-mark, .note-entry"))
          document.body.dataset.replay = String(replay)
        })
      },
      { once: true }
    )
  })
  await page.goBack()
  await expect(page.locator("body")).toHaveAttribute("data-shared-snapshots", "title time")
  await expect(page.locator("body")).toHaveAttribute("data-replay", "false")
  await expect(link).toBeFocused()
  await waitForPageEntrance(page)
  expect(Math.abs((await link.boundingBox())!.y - top)).toBeLessThan(2)
})

test("a neighboring month brings its formula styles back to the restored document", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  // Use the site's own rendered math in a month whose parent page has no formulas.
  const url = "/notes/2026-08/"
  const month = await (await page.request.get(url)).text()
  await page.goto("/posts/math-demo/")
  const fixture = await page.evaluate((html) => {
    const archive = new DOMParser().parseFromString(html, "text/html")
    archive.head.append(document.querySelector("link[data-katex-style]")!.cloneNode(true))
    archive.querySelector(".reading")!.append(document.querySelector(".reading .katex")!.cloneNode(true))
    return archive.documentElement.outerHTML
  }, month)
  await page.route("**" + url, (route) => route.fulfill({ contentType: "text/html", body: fixture }))
  await page.goto("/notes/2026-10/")
  const neighbor = page.locator('[data-month="2026-08"]')
  const formula = neighbor.locator(".katex").first()
  await expect(formula).toHaveCSS("font-family", /KaTeX_Main/u)
  await neighbor.evaluate((node) => window.scrollBy(0, node.getBoundingClientRect().top - 145))
  await neighbor.locator(".note-entry-time").first().click()
  await expect(page.locator(".article-title")).toBeVisible()
  await waitForPageEntrance(page)
  await page.goBack()
  await expect(formula).toHaveCSS("font-family", /KaTeX_Main/u)
})

test("an empty Note shares only its time and unrelated pages use the regular transition", async ({ page }) => {
  await page.goto("/notes/2026-08/")
  await page.locator('a[href="/notes/2026-08/004/"]').click()
  await expect(page.locator(".article-title")).toHaveText("短记")
  await expect(page.locator("body")).toHaveAttribute("data-shared-snapshots", "time")
  await page.locator(".site-name").click()
  await expect(page.getByRole("link", { name: "阅读与记录之间" })).toBeVisible()
  await expect(page.locator("body")).toHaveAttribute("data-shared-snapshots", "")
})

test("Notes list entrance matches other pages on client navigation and keeps direct visit immediate", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto("/notes/")
  const directDelays = await page.evaluate(() => {
    const rail = document.querySelector<HTMLElement>(".month-rail")!
    const arrow = rail.querySelector<HTMLElement>("a[data-step]")!
    const delayOf = (el: HTMLElement) => parseFloat(getComputedStyle(el).animationDelay) * 1000
    return { rail: delayOf(rail), arrow: delayOf(arrow) }
  })
  expect(directDelays).toEqual({ rail: 0, arrow: 100 })

  await page.goto("/")
  await waitForPageEntrance(page)
  const nav = page.evaluate(async () => {
    const until = performance.now() + 2000
    let entrance: Animation[] = []
    let rail: HTMLElement | null = null
    while (performance.now() < until) {
      rail = document.querySelector<HTMLElement>("#main .month-rail")
      entrance = Array.from(document.querySelectorAll("#main .section-title, #main .month-heading-row, #main .day-mark, #main .note-entry")).flatMap((node) =>
        node.getAnimations().filter((animation) => (animation.effect as KeyframeEffect).getKeyframes().some((frame) => frame.translate === "0px 24px"))
      )
      if (rail && entrance.length >= 4) break
      await new Promise(requestAnimationFrame)
    }
    const delays = entrance.slice(0, 4).map((animation) => animation.effect!.getTiming().delay)
    const durations = entrance.slice(0, 4).map((animation) => animation.effect!.getTiming().duration)
    const railAnim = rail?.getAnimations().find((animation) => animation instanceof CSSAnimation)
    const arrowAnim = rail
      ?.querySelector("a[data-step]")
      ?.getAnimations()
      .find((animation) => animation instanceof CSSAnimation)
    const railDelay = railAnim?.effect?.getTiming().delay
    const arrowDelay = arrowAnim?.effect?.getTiming().delay
    document.dispatchEvent(new WheelEvent("wheel"))
    return {
      delays,
      durations,
      railDelay,
      arrowDelay,
      interrupted: entrance.every((animation) => animation.playState === "idle"),
      railOpacity: rail ? getComputedStyle(rail).opacity : ""
    }
  })
  await page.locator('.header-desktop a[href="/notes/"]').click()
  const result = await nav
  expect(result.delays).toEqual([80, 125, 170, 215])
  expect(result.durations).toEqual([420, 420, 420, 420])
  expect(result.railDelay).toBe(215)
  expect(result.arrowDelay).toBe(315)
  expect(result.interrupted).toBe(true)
  expect(result.railOpacity).toBe("1")
})

test("short and long navigation underlines sweep at the same speed", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto("/")
  const navigation = page.getByRole("navigation", { name: "Primary navigation" })
  const speeds: number[] = []

  for (const name of ["Blog", "Notes"]) {
    const link = navigation.getByRole("link", { name, exact: true })
    for (const entering of [true, false]) {
      if (entering) await link.hover()
      else await page.mouse.move(0, 0)

      const { width, duration, midpoint } = await link.evaluate((element, entering) => {
        const property = entering ? "--link-underline-end" : "--link-underline-start"
        const animation = element.getAnimations().find((entry) => entry.effect instanceof KeyframeEffect && property in entry.effect.getKeyframes()[0])!
        const duration = Number(animation.effect!.getComputedTiming().activeDuration)
        animation.pause()
        animation.currentTime = duration / 2
        const midpoint = parseFloat(getComputedStyle(element).getPropertyValue(property))
        animation.finish()
        return { width: element.getBoundingClientRect().width, duration, midpoint }
      }, entering)
      expect(midpoint).toBeCloseTo(50)
      speeds.push(width / duration)
    }
  }

  for (const speed of speeds.slice(1)) expect(speed).toBeCloseTo(speeds[0], 5)
})

test("desktop navigation keeps the hovered underline through the page swap", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto("/")
  const navigation = page.getByRole("navigation", { name: "Primary navigation" })
  const notes = navigation.getByRole("link", { name: "Notes" })
  await notes.hover()
  await expect(notes).toHaveCSS("--link-underline-end", "100%")

  await notes.evaluate((link) => {
    document.addEventListener(
      "astro:after-swap",
      () => {
        const selector = `.header-desktop a[href="${CSS.escape(link.getAttribute("href")!)}"]`
        const startedAt = performance.now()
        let minimum = 100

        function sample(now: number) {
          const current = document.querySelector(selector)!
          const style = getComputedStyle(current)
          const start = parseFloat(style.getPropertyValue("--link-underline-start"))
          const end = parseFloat(style.getPropertyValue("--link-underline-end"))
          minimum = Math.min(minimum, end - start)
          if (now - startedAt < 250) requestAnimationFrame(sample)
          else document.body.dataset.navUnderlineMinimum = String(minimum)
        }

        sample(startedAt)
      },
      { once: true }
    )
  })

  await notes.click()
  await expect(page).toHaveURL(/\/notes\/$/u)
  await expect(notes).toHaveAttribute("aria-current", "page")
  await expect(navigation.getByRole("link", { name: "Blog" })).not.toHaveAttribute("aria-current")
  await expect(page.locator("body")).toHaveAttribute("data-nav-underline-minimum", "100")

  await page.goBack()
  await expect(navigation.getByRole("link", { name: "Blog" })).toHaveAttribute("aria-current", "page")
  await expect(notes).not.toHaveAttribute("aria-current")
})

test("repeated Notes navigation loads once and reselecting Notes returns to the top", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 800 })
  let release!: () => void
  const pending = new Promise<void>((resolve) => {
    release = resolve
  })
  let requests = 0
  await page.route("**/notes/", async (route) => {
    if (route.request().headers()["sec-purpose"] === "prefetch") return route.continue()
    requests++
    await pending
    await route.continue()
  })
  await page.goto("/")
  const notes = page.getByRole("navigation", { name: "Primary navigation" }).getByRole("link", { name: "Notes" })
  try {
    await notes.click()
    await expect(page.getByRole("status").filter({ hasText: "正在加载" })).toBeVisible()
    await notes.click()
  } finally {
    release()
  }
  await expect(page).toHaveURL(/\/notes\/$/u)
  await expect(notes).toHaveAttribute("aria-current", "page")
  await waitForPageEntrance(page)
  await page.evaluate(() => window.scrollTo(0, 72))
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0)
  await notes.click()
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0)
  await notes.click()
  expect(requests).toBe(1)
  await page.goBack()
  await expect(page).toHaveURL(new URL("/", page.url()).href)
  await expect(page.getByRole("heading", { name: "Blog" })).toBeVisible()
})

test("reselecting Notes from the mobile menu clears the fragment and restores menu focus", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 750 })
  await page.goto("/notes/#main")
  const historyLength = await page.evaluate(() => history.length)
  const trigger = page.getByLabel("Notes · Primary navigation")
  await trigger.press("Enter")
  const notes = page.getByRole("navigation", { name: "Primary navigation" }).getByRole("link", { name: "Notes" })
  await notes.press("Enter")
  await expect(page).toHaveURL(/\/notes\/$/u)
  await expect(notes).toBeHidden()
  await expect(trigger).toBeFocused()
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0)
  expect(await page.evaluate(() => history.length)).toBe(historyLength)
})

test("reselecting the current page cancels a slow navigation without remounting it", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 800 })
  await page.goto("/notes/")
  await page.locator("body").evaluate((body) => {
    body.dataset.original = "true"
  })
  let reloads = 0
  await page.route("**/notes/", async (route) => {
    reloads++
    await route.continue()
  })
  let release!: () => void
  const pending = new Promise<void>((resolve) => {
    release = resolve
  })
  let complete!: () => void
  const settled = new Promise<void>((resolve) => {
    complete = resolve
  })
  await page.route("**/notes/2026-11/001/", async (route) => {
    await pending
    try {
      await route.continue()
    } finally {
      complete()
    }
  })
  const loading = page.getByRole("status").filter({ hasText: "正在加载" })
  try {
    await page.locator('a[href="/notes/2026-11/001/"]').first().click()
    await expect(loading).toBeVisible()
    await page.getByRole("navigation", { name: "Primary navigation" }).getByRole("link", { name: "Notes" }).click()
    await expect(loading).toBeHidden()
  } finally {
    release()
  }
  await settled
  await expect(page).toHaveURL(/\/notes\/$/u)
  await expect(page.locator("body")).toHaveAttribute("data-original", "true")
  expect(reloads).toBe(0)
})

test("quick navigation keeps the loading notice hidden", async ({ page }) => {
  await page.goto("/")
  const href = "/posts/footnote-highlight-demo/"
  const body = await page.content()
  await page.route("**" + href, (route) => route.fulfill({ body, contentType: "text/html" }))
  const shown = await page.evaluate(async (href) => {
    const loading = document.querySelector(".navigation-loading")!
    let shown = false
    const observer = new MutationObserver(() => {
      shown ||= getComputedStyle(loading).visibility === "visible"
    })
    observer.observe(loading, { attributes: true })
    const link = document.createElement("a")
    link.href = href
    document.body.append(link)
    await new Promise<void>((resolve) => {
      document.addEventListener("astro:page-load", () => resolve(), { once: true })
      link.click()
    })
    observer.disconnect()
    return shown
  }, href)
  expect(shown).toBe(false)
})

test("loading notice shrinks smoothly and reopens from its current size", async ({ page }) => {
  await page.goto("/")
  const loading = page.getByRole("status", { includeHidden: true }).filter({ hasText: "正在加载" })
  const label = loading.locator(".navigation-loading-label")
  const width = () => label.evaluate((element) => parseFloat(getComputedStyle(element).width))
  let release!: () => void
  const first = new Promise<void>((resolve) => {
    release = resolve
  })
  const article = "/posts/reading/markdown/"
  await page.route("**" + article, async (route) => {
    await first
    await route.continue()
  })
  let releaseNotes!: () => void
  const second = new Promise<void>((resolve) => {
    releaseNotes = resolve
  })
  await page.route("**/notes/", async (route) => {
    await second
    await route.continue()
  })
  try {
    await page.getByRole("link", { name: "阅读与记录之间" }).click()
    await expect.poll(width).toBeGreaterThan(100)
    const sampling = page.evaluate(async () => {
      const notice = document.querySelector<HTMLElement>(".navigation-loading")!
      const label = notice.querySelector(".navigation-loading-label")!
      const text = notice.querySelector(".navigation-loading-text")!
      const frames: { width: number; textOpacity: number }[] = []
      await new Promise<void>((resolve) => {
        let reopening = false

        function sample() {
          const width = parseFloat(getComputedStyle(label).width)
          frames.push({ width, textOpacity: Number(getComputedStyle(text).opacity) })
          if (reopening && frames.length > 2 && width > 100 && frames.at(-2)!.width <= 100) return resolve()
          if (!reopening && width < 95 && width > 40) {
            reopening = true
            document.querySelector<HTMLAnchorElement>('.header-desktop a[href="/notes/"]')!.click()
          }
          requestAnimationFrame(sample)
        }

        requestAnimationFrame(sample)
      })
      return frames
    })
    release()
    const samples = await sampling
    expect(samples.some(({ width, textOpacity }) => width > 100 && textOpacity < 0.5)).toBe(true)
    const frameChanges = samples.slice(1).map(({ width }, index) => Math.abs(width - samples[index].width))
    expect(Math.max(...frameChanges)).toBeLessThan(35)
  } finally {
    release()
    releaseNotes()
  }
  await expect(page).toHaveURL(/\/notes\/$/u)
  await expect(loading).toBeHidden()
})

test("shows loading on a slow navigation then staggers the entrance until reading input", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const article = "/posts/reading/markdown/"
  let release!: () => void
  const pending = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route("**" + article, async (route) => {
    await pending
    await route.continue()
  })
  await page.goto("/")
  try {
    await page.getByRole("link", { name: "阅读与记录之间" }).click()
    await expect(page.getByRole("status").filter({ hasText: "正在加载" })).toBeVisible()
    const angle = () => page.locator(".navigation-loading-label").evaluate((label) => getComputedStyle(label, "::before").rotate)
    const initial = await angle()
    await expect.poll(angle).not.toBe(initial)
    await expect(page.getByRole("heading", { name: "Blog" })).toBeAttached()
  } finally {
    release()
  }
  await expect(page).toHaveURL(new RegExp(article + "$", "u"))
  const result = await page.evaluate(async () => {
    const until = performance.now() + 2000
    let entrance: Animation[] = []
    let indicator: Animation | undefined
    while (performance.now() < until) {
      entrance = Array.from(document.querySelectorAll(".article-heading, .reading > *")).flatMap((node) =>
        node.getAnimations().filter((animation) => (animation.effect as KeyframeEffect).getKeyframes().some((frame) => frame.translate === "0px 24px"))
      )
      indicator = document
        .querySelector(".toc-desktop .toc-indicator")
        ?.getAnimations()
        .find((animation) => (animation.effect as KeyframeEffect).getKeyframes().some((frame) => frame.scale === "1 0"))
      if (entrance.length > 1 && indicator) break
      await new Promise(requestAnimationFrame)
    }
    const delays = entrance.map((animation) => animation.effect!.getTiming().delay)
    const indicatorTiming = indicator?.effect?.getTiming()
    document.dispatchEvent(new WheelEvent("wheel"))
    return {
      delays,
      indicatorTiming,
      interrupted: [...entrance, indicator].every((animation) => animation?.playState === "idle")
    }
  })
  expect(result.delays.length).toBeGreaterThan(1)
  expect(result.delays.slice(0, 2)).toEqual([80, 125])
  expect(result.indicatorTiming).toMatchObject({ delay: 275, duration: 220 })
  expect(result.interrupted).toBe(true)
  await expect(page.locator(".toc-desktop .toc-indicator")).toBeVisible()
  await expect(page.getByRole("status").filter({ hasText: "正在加载" })).toBeHidden()
})

test("an immediate footnote activation skips the entrance and restores the correct history entries", async ({ page }) => {
  await page.addInitScript(() => {
    document.addEventListener(
      "astro:after-swap",
      () => {
        const reference = document.querySelector<HTMLAnchorElement>(".reading a[data-footnote-ref]")
        if (!reference) return
        reference.click()
        requestAnimationFrame(() => {
          const motion = document.getAnimations().some((animation) => {
            const effect = animation.effect
            return effect instanceof KeyframeEffect && (effect.target?.matches(".reading > *") || effect.pseudoElement?.startsWith("::view-transition"))
          })
          document.body.dataset.interruptedEntrance = String(!motion)
        })
      },
      { capture: true, once: true }
    )
  })
  await page.goto("/")
  await page.evaluate(() => {
    const link = document.createElement("a")
    link.href = "/posts/footnote-highlight-demo/"
    document.body.append(link)
    link.click()
  })
  const article = /\/posts\/footnote-highlight-demo\/$/u
  const fragment = /#user-content-fn-1$/u
  const note = page.locator("#user-content-fn-1")
  await expect(page).toHaveURL(fragment)
  await expect(page.locator("body")).toHaveAttribute("data-interrupted-entrance", "true")
  await expect(note).toBeInViewport()
  await expect
    .poll(() =>
      note.evaluate((element) => {
        const { top, height } = element.getBoundingClientRect()
        const root = document.documentElement
        const centered = scrollY + top - (innerHeight - height) / 2
        const target = Math.max(0, Math.min(centered, root.scrollHeight - root.clientHeight))
        return Math.abs(scrollY - target)
      })
    )
    .toBeLessThanOrEqual(1)
  const beforeBack = await page.evaluate(() => scrollY)
  await page.goBack()
  await expect(page).toHaveURL(article)
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0)
  await page.goForward()
  await expect(page).toHaveURL(fragment)
  await expect(note).toBeInViewport()
  await expect.poll(() => page.evaluate((expected) => Math.abs(scrollY - expected), beforeBack)).toBeLessThanOrEqual(2)
})

test("the outgoing page keeps a horizontally scrolled code block at its original position", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 680 })
  await page.addInitScript(() => {
    document.addEventListener("astro:after-swap", () => {
      const style = document.createElement("style")
      style.textContent = `
        ::view-transition-old(reading-content), ::view-transition-old(reading-outgoing) { animation-play-state: paused !important }
        ::view-transition-new(reading-content) { opacity: 0 !important }
      `
      document.head.append(style)
    })
    document.addEventListener("astro:before-swap", (event) => {
      const { viewTransition } = event as TransitionBeforeSwapEvent
      void viewTransition.ready.then(() => {
        document.body.dataset.outgoingReady = "true"
      })
    })
  })
  await page.goto("/posts/syntax-highlighting-test/")
  const code = page.locator(".reading pre").first()
  const point = await code.evaluate((block) => {
    if (!(block instanceof HTMLElement)) throw new Error("Expected a scrollable code block")
    const code = block.querySelector("code")!
    code.style.display = "block"
    code.style.minWidth = "1500px"
    block.style.position = "relative"
    const marker = block.appendChild(document.createElement("span"))
    marker.style.cssText = "position:absolute;left:420px;top:6px;width:18px;height:18px;background:rgb(250,7,117)"
    block.scrollLeft = 400
    block.scrollIntoView({ block: "center" })
    const { left, top } = marker.getBoundingClientRect()
    return { x: Math.round(left + 8), y: Math.round(top + 8), width: 1, height: 1 }
  })
  expect(await code.evaluate((block) => block.scrollLeft)).toBe(400)
  const pixel = async () => {
    const screenshot = await page.screenshot({ clip: point, scale: "css" })
    return page.evaluate(async (encoded) => {
      const image = await createImageBitmap(await fetch("data:image/png;base64," + encoded).then((response) => response.blob()))
      const context = new OffscreenCanvas(1, 1).getContext("2d")!
      context.drawImage(image, 0, 0)
      return Array.from(context.getImageData(0, 0, 1, 1).data)
    }, screenshot.toString("base64"))
  }
  expect(await pixel()).toEqual([250, 7, 117, 255])
  await page.evaluate(() => {
    const link = document.createElement("a")
    link.href = "/notes/"
    document.body.append(link)
    link.click()
  })
  await expect(page.locator("body")).toHaveAttribute("data-outgoing-ready", "true")
  expect(await pixel()).toEqual([250, 7, 117, 255])
})
