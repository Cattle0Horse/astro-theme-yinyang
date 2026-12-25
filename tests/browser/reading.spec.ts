import { expect, test, type Locator, type Page } from "@playwright/test"
import { waitForPageEntrance } from "./page-entrance"

const article = "/posts/reading/markdown/"

interface RecordedOutlinePoint {
  x: number
  y: number
  radius: number
  start?: { x: number; y: number }
}

async function recordAnnotationOutlines(page: Page) {
  await page.addInitScript(() => {
    const contours = new WeakMap<Path2D, RecordedOutlinePoint[]>()
    const started = new WeakSet<Path2D>()
    const closed = new WeakSet<Path2D>()
    const { arcTo, moveTo } = Path2D.prototype
    const { stroke } = CanvasRenderingContext2D.prototype
    const starts = new WeakMap<Path2D, { x: number; y: number }>()
    Path2D.prototype.moveTo = function (this: Path2D, x, y) {
      starts.set(this, { x, y })
      moveTo.call(this, x, y)
    }
    Path2D.prototype.arcTo = function (this: Path2D, x, y, x2, y2, radius) {
      const points = contours.get(this) ?? []
      points.push({ x, y, radius })
      contours.set(this, points)
      arcTo.call(this, x, y, x2, y2, radius)
    }
    CanvasRenderingContext2D.prototype.stroke = function (this: CanvasRenderingContext2D, path?: Path2D) {
      const points = path && contours.get(path)
      if (path && points && this.canvas.hasAttribute("data-annotation-outline")) {
        if (!started.has(path)) {
          started.add(path)
          this.canvas.dataset.outlinesStarted = String(Number(this.canvas.dataset.outlinesStarted ?? 0) + 1)
        }
        if (!closed.has(path) && !this.getLineDash().length) {
          closed.add(path)
          const { left, top, width, height } = this.canvas.getBoundingClientRect()
          const transform = this.getTransform()
          const position = ({ x, y }: { x: number; y: number }) => ({
            x: left + scrollX + ((x * transform.a + transform.e) * width) / this.canvas.width,
            y: top + scrollY + ((y * transform.d + transform.f) * height) / this.canvas.height
          })
          const rendered = points.map((point) => ({
            ...position(point),
            radius: (point.radius * transform.d * height) / this.canvas.height
          }))
          const start = starts.get(path)
          if (start) Object.assign(rendered[0], { start: position(start) })
          const outlines = JSON.parse(this.canvas.dataset.closedOutlines ?? "[]") as RecordedOutlinePoint[][]
          this.canvas.dataset.closedOutlines = JSON.stringify([...outlines, rendered])
        }
      }
      Reflect.apply(stroke, this, path ? [path] : [])
    }
  })
  const canvas = page.locator("canvas[data-annotation-outline]")
  return async (count: number, matches: (outline: RecordedOutlinePoint[]) => boolean = () => true) => {
    // The canvas can disappear between a successful poll and a second read.
    let closed: RecordedOutlinePoint[][] = []
    await expect
      .poll(async () => {
        const frame = await canvas.evaluateAll((nodes) => nodes[0]?.getAttribute("data-closed-outlines"))
        closed = (JSON.parse(frame ?? "[]") as RecordedOutlinePoint[][]).filter(matches)
        return closed.length
      })
      .toBe(count)
    return closed
  }
}

async function expectEasedReadingJump(link: Locator) {
  const positions = await link.evaluate(async (element) => {
    if (!(element instanceof HTMLAnchorElement)) throw new Error("Expected a reading link")
    const samples = [{ position: scrollY, time: performance.now() }]
    element.click()
    if (location.hash !== element.hash) throw new Error("The address bar fragment should change in the click handler")
    await new Promise<void>((resolve) => {
      const start = performance.now()

      function sample(now: number) {
        samples.push({ position: scrollY, time: now })
        if (now - start < 1000) requestAnimationFrame(sample)
        else resolve()
      }

      requestAnimationFrame(sample)
    })
    return samples
  })
  const direction = Math.sign(positions.at(-1)!.position - positions[0].position)
  const speeds = positions
    .slice(1)
    .map(({ position, time }, index) => (direction * (position - positions[index].position)) / Math.max(1, time - positions[index].time))
    .filter(Boolean)
  expect(Math.min(...speeds), JSON.stringify(positions)).toBeGreaterThanOrEqual(0)
  expect(speeds.length, JSON.stringify(positions)).toBeGreaterThan(4)
  const fastest = Math.max(...speeds)
  expect(fastest).toBeGreaterThan(speeds[0] * 2)
  expect(fastest).toBeGreaterThan(speeds.at(-1)! * 2)
}

test("restores the article scroll position and copies its code", async ({ context, page }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"])
  await page.setViewportSize({ width: 1000, height: 500 })
  await page.goto(article)
  const code = page.locator(".reading pre")
  await expect(code).toHaveAttribute("data-collapsed", "")
  await page.getByRole("button", { name: "显示行号" }).click()
  await expect(code).toHaveAttribute("data-line-numbers", "")
  await page.getByRole("button", { name: "开启自动换行" }).click()
  await expect(code).toHaveCSS("white-space", "pre-wrap")
  await page.getByRole("button", { name: "展开全部" }).click()
  await expect(code).not.toHaveAttribute("data-collapsed", "")
  await page.getByRole("button", { name: "复制代码", exact: true }).click()
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain("const observation")
  await page.evaluate(() => window.scrollTo(0, 420))
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(420)
  const scrollBeforeNavigation = await page.evaluate(() => scrollY)
  await page.evaluate(() => document.querySelector<HTMLAnchorElement>(".site-name")?.click())
  await expect(page).toHaveURL(/\/$/u)
  await expect(page.getByRole("heading", { name: "Blog", exact: true })).toBeAttached()
  await page.goBack()
  await expect(page).toHaveURL(/\/posts\/reading\/markdown\/$/u)
  await expect.poll(async () => Math.abs((await page.evaluate(() => scrollY)) - scrollBeforeNavigation)).toBeLessThanOrEqual(1)
  await expect(page.getByRole("button", { name: "收起代码" })).toBeVisible()
})

test("reading fonts load from the site without locally installed fonts", async ({ page }) => {
  const session = await page.context().newCDPSession(page)
  await session.send("DOM.enable")
  await session.send("CSS.enable")
  await session.send("CSS.setLocalFontsEnabled", { enabled: false })
  await page.goto(article)
  await expect.poll(() => page.evaluate(() => document.fonts.check('16px "LXGW WenKai GB"', "阅读") && [...document.fonts].some((face) => face.family.includes("WenKai")))).toBe(true)
  const fonts = await page.evaluate(async () => {
    const prose = await document.fonts.load('400 16px "LXGW WenKai GB"', "阅读")
    const proseMedium = await document.fonts.load('600 16px "LXGW WenKai GB"', "阅读")
    const code = await document.fonts.load('16px "Fira Code"', "const")
    const regular = await document.fonts.load('400 16px "OPPO Sans"', "阅读")
    const medium = await document.fonts.load('500 16px "OPPO Sans"', "阅读")
    const bold = await document.fonts.load('700 16px "OPPO Sans"', "YinYang")
    return [prose.length, proseMedium.length, code.length, regular.length, medium.length, bold.length]
  })
  for (const count of fonts) expect(count).toBeGreaterThan(0)
})

test("refresh uses the saved dark canvas while styles load and paints without waiting for the reading font", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" })
  await page.addInitScript(() => localStorage.setItem("yinyang:appearance", JSON.stringify({ mode: "dark", palette: "indigo", size: 15 })))
  let releaseTheme!: () => void
  let releaseFont!: () => void
  const theme = new Promise<void>((resolve) => {
    releaseTheme = resolve
  })
  const font = new Promise<void>((resolve) => {
    releaseFont = resolve
  })
  let fontRequested = false
  await page.route(/\/_astro\/[^/]+\.css$/u, async (route) => {
    await theme
    await route.continue()
  })
  await page.route(/\/fonts\/reading\.css$/u, async (route) => {
    fontRequested = true
    await font
    await route.fulfill({ status: 503 })
  })
  try {
    await page.goto(article, { waitUntil: "commit" })
    await expect.poll(() => fontRequested).toBe(true)
    const root = page.locator("html")
    await expect(root).toHaveCSS("color-scheme", "dark")
    const canvas = await root.evaluate((element) => getComputedStyle(element).backgroundColor)
    expect(canvas).toBe("oklch(0.22 0.005 298)")
    releaseTheme()
    await expect(page.getByRole("heading", { name: "阅读与记录之间" })).toBeVisible()
    await expect.poll(() => page.evaluate(() => performance.getEntriesByName("first-contentful-paint").length)).toBe(1)
    await expect(root).toHaveCSS("background-color", canvas)
    await page.reload({ waitUntil: "domcontentloaded" })
    await expect(root).toHaveCSS("background-color", canvas)
    await expect.poll(() => page.evaluate(() => performance.getEntriesByName("first-contentful-paint").length)).toBe(1)
  } finally {
    releaseTheme()
    releaseFont()
  }
})

test("updates the browser color scheme across tabs and client navigation", async ({ page, context }) => {
  const other = await context.newPage()
  try {
    for (const tab of [page, other]) {
      await tab.emulateMedia({ colorScheme: "light" })
      await tab.goto("/")
    }
    const scheme = (tab: typeof page) => tab.locator('meta[name="color-scheme"]')
    const mode = page.getByRole("button", { name: /^明暗模式：/u })
    await mode.press("Enter")
    await expect(scheme(other)).toHaveAttribute("content", "light")
    await mode.press("Enter")
    await expect(scheme(other)).toHaveAttribute("content", "dark")
    await expect(other.locator("html")).toHaveCSS("color-scheme", "dark")
    await other.getByRole("link", { name: "Notes", exact: true }).click()
    await expect(other).toHaveURL(/\/notes\/$/u)
    await expect(scheme(other)).toHaveAttribute("content", "dark")
    await mode.press("Enter")
    await expect(scheme(other)).toHaveAttribute("content", "light dark")
  } finally {
    await other.close()
  }
})

test("syntax highlighting follows system dark mode with JavaScript disabled", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, javaScriptEnabled: false, colorScheme: "dark" })
  try {
    const page = await context.newPage()
    await page.goto("/posts/syntax-highlighting-test/")
    const token = page.locator(".astro-code .line > span").first()
    const matchesDarkPalette = await token.evaluate((element) => {
      const style = getComputedStyle(element)
      const reference = document.createElement("span")
      reference.style.color = style.getPropertyValue("--shiki-dark").trim()
      document.body.append(reference)
      return style.color === getComputedStyle(reference).color
    })
    expect(matchesDarkPalette).toBe(true)
  } finally {
    await context.close()
  }
})

test("all five typography groups survive client navigation and reload", async ({ page }) => {
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  await page.goto("/")
  const size = page.getByRole("slider", { name: "全站字号" })
  const fontTrigger = page.getByRole("button", { name: "调整字号" })
  const paletteTrigger = page.getByRole("button", { name: "选择主题色" })
  const teal = page.getByRole("button", { name: "青绿" })
  await expect(size).toBeHidden()
  await expect(teal).toBeHidden()
  await fontTrigger.click()
  await expect(size).toBeFocused()
  await size.press("Home")
  for (const [index, title] of [26, 28, 30, 32, 34].entries()) {
    await expect(size).toHaveValue(String(index + 14))
    await expect(page.locator(".site-name")).toHaveCSS("font-size", title + "px")
    if (index < 4) await size.press("ArrowRight")
  }
  await paletteTrigger.click()
  await expect(size).toBeHidden()
  await expect(page.getByRole("button", { name: "靛蓝" })).toBeFocused()
  await page.keyboard.press("Escape")
  await expect(paletteTrigger).toBeFocused()
  await page.getByRole("button", { name: "明暗模式：跟随系统" }).click()
  await page.getByRole("button", { name: "明暗模式：浅色" }).click()
  await paletteTrigger.click()
  await teal.click()
  await expect(teal).toBeHidden()
  await page.evaluate(() => {
    document.addEventListener(
      "astro:after-swap",
      () => {
        document.body.dataset.swapSize = document.documentElement.dataset.fontSize
      },
      { once: true }
    )
  })
  await page.getByRole("link", { name: "阅读与记录之间" }).click()
  await expect(page).toHaveURL(/\/posts\/reading\/markdown\/$/u)
  await expect(page.locator("html")).toHaveAttribute("data-font-size", "18")
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark")
  await expect(page.locator("html")).toHaveAttribute("data-palette", "teal")
  await expect(page.locator("body")).toHaveAttribute("data-swap-size", "18")
  await expect(page.locator(".reading")).toHaveCSS("font-size", "18px")
  await expect(page.locator(".reading pre")).toHaveCSS("font-size", "17px")
  await page.reload()
  await expect(page.locator(".reading")).toHaveCSS("font-size", "18px")
  await paletteTrigger.click()
  await expect(teal).toHaveAttribute("aria-pressed", "true")
  expect(errors).toEqual([])
})

test("the font slider follows drags and moves smoothly on release or track clicks", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await page.goto(article)
  await page.getByRole("button", { name: "调整字号" }).click()
  const slider = page.getByRole("slider", { name: "全站字号" })
  const bounds = (await slider.boundingBox())!
  const y = bounds.y + bounds.height / 2
  const body = page.locator(".reading")

  await page.mouse.move(bounds.x + bounds.width / 2, y)
  await page.mouse.down()
  await expect(body).toHaveCSS("font-size", "15px")
  await page.mouse.move(bounds.x + bounds.width * 0.61, y, { steps: 4 })
  const first = await body.evaluate((element) => parseFloat(getComputedStyle(element).fontSize))
  expect(first).toBeGreaterThan(16)
  expect(first).toBeLessThan(17)
  await page.mouse.move(bounds.x + bounds.width * 0.7, y, { steps: 4 })
  const second = await body.evaluate((element) => parseFloat(getComputedStyle(element).fontSize))
  expect(second).toBeGreaterThan(first)
  expect(second).toBeLessThan(17)

  type ReleaseFrame = { thumb: number; size: number }

  type ReleaseWindow = Window & { sliderRelease?: Promise<ReleaseFrame[]> }

  const sampleRelease = () =>
    slider.evaluate((element) => {
      const input = element as HTMLInputElement
      const reading = document.querySelector(".reading")!
      const browser = window as ReleaseWindow
      browser.sliderRelease = new Promise<ReleaseFrame[]>((resolve) => {
        window.addEventListener(
          "pointerup",
          () => {
            const frames: ReleaseFrame[] = []
            const start = performance.now()

            function sample(now: number) {
              frames.push({ thumb: input.valueAsNumber, size: parseFloat(getComputedStyle(reading).fontSize) })
              if (now - start < 220) requestAnimationFrame(sample)
              else resolve(frames)
            }

            requestAnimationFrame(sample)
          },
          { once: true, capture: true }
        )
      })
    })
  await page.mouse.move(bounds.x + bounds.width * 0.7, y + 80)
  await sampleRelease()
  await page.mouse.up()
  const frames = await page.evaluate(() => (window as ReleaseWindow).sliderRelease!)
  expect(frames.some(({ size }) => size > second + 0.005 && size < 16.995)).toBe(true)
  let previous = second
  for (const { thumb, size } of frames) {
    expect(size).toBeGreaterThanOrEqual(previous - 0.005)
    expect(size).toBeLessThanOrEqual(17)
    expect(size).toBeCloseTo(thumb, 3)
    previous = size
  }
  await expect(slider).toHaveValue("17")
  await expect(body).toHaveCSS("font-size", "17px")

  await page.mouse.move(bounds.x + bounds.width * 0.04, y)
  await page.mouse.down()
  await expect(slider).toHaveValue("17")
  await expect(body).toHaveCSS("font-size", "17px")
  await sampleRelease()
  await page.mouse.up()
  const clickedFrames = await page.evaluate(() => (window as ReleaseWindow).sliderRelease!)
  expect(clickedFrames.some(({ size }) => size < 16.995 && size > 14.005)).toBe(true)
  previous = 17
  for (const { thumb, size } of clickedFrames) {
    expect(size).toBeLessThanOrEqual(previous + 0.005)
    expect(size).toBeGreaterThanOrEqual(14)
    expect(size).toBeCloseTo(thumb, 3)
    previous = size
  }
  await expect(slider).toHaveValue("14")
  await page.reload()
  await expect(body).toHaveCSS("font-size", "14px")
})

test("cancelling a touch drag restores the committed font size", async ({ browser }) => {
  const page = await browser.newPage({ hasTouch: true, viewport: { width: 500, height: 800 } })
  try {
    const input = await page.context().newCDPSession(page)
    await page.goto(article)
    await page.getByRole("button", { name: "调整字号" }).tap()
    const slider = page.getByRole("slider", { name: "全站字号" })
    const body = page.locator(".reading")
    const bounds = (await slider.boundingBox())!
    const y = Math.round(bounds.y + bounds.height / 2)
    const thumb = Math.round(bounds.x + bounds.width / 4)
    await input.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: thumb, y }] })
    await input.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: Math.round(bounds.x + bounds.width * 0.8), y }] })
    await expect.poll(() => body.evaluate((element) => parseFloat(getComputedStyle(element).fontSize))).toBeGreaterThan(16)
    await input.send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] })
    await expect(slider).toHaveValue("15")
    await expect(body).toHaveCSS("font-size", "15px")
    await slider.press("ArrowRight")
    await expect(body).toHaveCSS("font-size", "16px")
  } finally {
    await page.close()
  }
})

test("wide sidenotes stack and appearance remains usable when storage throws", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.addInitScript(() => {
    for (const method of ["getItem", "setItem"]) {
      Object.defineProperty(Storage.prototype, method, {
        value: () => {
          throw new DOMException("Storage disabled", "SecurityError")
        }
      })
    }
  })
  await page.goto(article)
  const panel = page.getByRole("complementary", { name: "旁注", includeHidden: true })
  await expect(panel).toBeVisible()
  await expect(page.locator("html")).toHaveAttribute("data-font-size", "15")
  await page.getByRole("button", { name: "调整字号" }).click()
  await page.getByRole("slider").press("End")
  await expect(page.locator(".reading")).toHaveCSS("font-size", "18px")
  await page.locator('[data-sidenote-refs="1 2"]').click()
  await expect(panel).toBeVisible()
  const [first, second] = await panel.locator("section").all()
  expect((await first.boundingBox())!.y).toBeLessThan((await second.boundingBox())!.y)
  await page.setViewportSize({ width: 390, height: 812 })
  await expect(panel).toBeHidden()
  await expect(page.getByText("有些线索", { exact: false })).toBeVisible()
})

test("sidenotes stack on desktop and footnote backlinks restore the mobile dialog", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto("/posts/sidenote-demo/")
  const panel = page.getByRole("complementary", { name: "旁注" })
  const separation = () =>
    panel.evaluate((element) => {
      const [first, second] = element.querySelectorAll(":scope > section")
      if (!first || !second) return -1
      return second.getBoundingClientRect().top - first.getBoundingClientRect().bottom
    })
  await expect.poll(separation).toBeGreaterThanOrEqual(10)
  await page.getByRole("button", { name: "调整字号" }).click()
  await page.getByRole("slider", { name: "全站字号" }).press("End")
  await page.keyboard.press("Escape")
  await expect(page.locator(".reading")).toHaveCSS("font-size", "18px")
  await expect.poll(separation).toBeGreaterThanOrEqual(10)

  await page.setViewportSize({ width: 390, height: 812 })
  const trigger = page.getByRole("button", { name: "多字节整数的", exact: true })
  await trigger.scrollIntoViewIfNeeded()
  const start = await page.evaluate(() => scrollY)
  await trigger.click()
  const note = page.getByRole("dialog", { name: "旁注 1" })
  const reference = note.getByRole("link", { name: "查看脚注 1" })
  const referenceHash = await reference.getAttribute("id")
  await reference.click()
  const footer = page.locator("#user-content-fn-source")
  await expect(note).toBeHidden()
  await expect(footer).toBeInViewport()
  await expect(trigger).toHaveAttribute("aria-expanded", "false")
  await footer.locator(`a[href="#${referenceHash}"]`).click()
  await expect(reference).toBeVisible()
  await expect(reference).toBeFocused()
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(start)
  await expect(page).toHaveURL(new RegExp("#" + referenceHash + "$", "u"))
  await page.goBack()
  await expect(note).toBeHidden()
  await expect(page).toHaveURL(/#user-content-fn-source$/u)
  await page.goForward()
  await expect(reference).toBeFocused()
  await page.keyboard.press("Escape")
  await expect(trigger).toBeFocused()
})

test("sidenotes are readable in the sidebar when external scripts fail", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  let blocked = false
  await page.route("**/*", async (route) => {
    if (route.request().resourceType() !== "script") return route.fallback()
    blocked = true
    await route.fulfill({ status: 503 })
  })
  await page.goto("/posts/sidenote-demo/")
  await expect.poll(() => blocked).toBe(true)
  const panel = page.getByRole("complementary", { name: "旁注" })
  await expect(panel.getByText("两个字节表示的无符号整数", { exact: false })).toBeVisible()
  await expect(page.locator('details[data-sidenote="1"]')).toBeHidden()
})

test("the saved theme and code toolbar are usable while external scripts are delayed on refresh", async ({ page }) => {
  const path = "/posts/syntax-highlighting-test/"
  await page.addInitScript(() => localStorage.setItem("yinyang:appearance", JSON.stringify({ mode: "dark", palette: "indigo", size: 15 })))
  await page.goto(path)
  let release!: () => void
  const pending = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route("**/*", async (route) => {
    if (route.request().resourceType() !== "script") return route.fallback()
    await pending
    await route.continue()
  })
  await page.reload({ waitUntil: "commit" })
  const block = page.locator("[data-code-block]").first()
  const code = block.locator("pre")
  const toolbar = block.locator(".code-toolbar")
  let before = 0
  let codeOffset = 0
  try {
    await expect(page.locator('[data-mode-icon="dark"]')).toBeVisible()
    await expect(page.locator('[data-mode-icon="system"]')).toBeHidden()
    await expect(page.getByRole("button", { name: "调整字号" })).toBeDisabled()
    await expect(page.getByRole("button", { name: "选择主题色" })).toBeDisabled()
    await expect(toolbar).toContainText("markdown")
    await expect(toolbar.locator("svg:visible")).toHaveCount(3)
    const bounds = (await toolbar.boundingBox())!
    before = bounds.height
    codeOffset = (await code.boundingBox())!.y - bounds.y
    const long = page.locator("[data-code-fold]").first()
    const expand = long.getByRole("button", { name: "展开全部" })
    await expand.click()
    await expect(long.getByRole("button", { name: "收起代码" })).toBeVisible()
  } finally {
    release()
  }
  await page.waitForLoadState("load")
  await expect(page.getByRole("button", { name: "明暗模式：深色" })).toBeVisible()
  await expect(page.getByRole("button", { name: "调整字号" })).toBeEnabled()
  await toolbar.getByRole("button", { name: "显示行号" }).click()
  await expect(toolbar.getByRole("button", { name: "隐藏行号" })).toHaveAttribute("aria-pressed", "true")
  await expect(page.locator("[data-code-fold]").first().getByRole("button", { name: "收起代码" })).toHaveCount(1)
  expect((await toolbar.boundingBox())!.height).toBeCloseTo(before, 0)
  expect((await code.boundingBox())!.y - (await toolbar.boundingBox())!.y).toBeCloseTo(codeOffset, 0)
})

test("the theme icon morphs between color modes", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" })
  await page.goto(article)
  const theme = page.getByRole("button", { name: /^明暗模式/u })

  await theme.click()
  const icon = page.locator(".appearance-morph-icon path")
  await expect(icon).toBeVisible()
  const lightPath = await icon.getAttribute("d")
  await theme.click()
  await expect(page.getByRole("button", { name: "明暗模式：深色" })).toBeVisible()
  await expect(icon).not.toHaveAttribute("d", lightPath!)
})

test("persists appearance controls across navigation and keeps a single theme icon", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" })
  await page.goto("/")
  const theme = page.getByRole("button", { name: /^明暗模式/u })
  await theme.click()
  await expect(theme).toHaveAccessibleName("明暗模式：浅色")
  await expect(theme.locator(".appearance-morph-icon")).toBeVisible()
  await page.getByRole("button", { name: "选择主题色" }).click()
  await expect(page.locator("#palette-menu")).toBeVisible()

  await page.getByRole("link", { name: "Notes", exact: true }).first().click()
  await expect(page).toHaveURL(/\/notes\/$/u)
  await expect(page.locator("#palette-menu")).toBeHidden()
  await expect(theme.locator(".appearance-morph-icon")).toHaveCount(1)
  await expect(theme.locator("svg:visible")).toHaveCount(1)

  await theme.click()
  await expect(theme).toHaveAccessibleName("明暗模式：深色")
  await expect(theme.locator(".appearance-morph-icon")).toHaveCount(1)
  await expect(theme.locator("svg:visible")).toHaveCount(1)

  await page.evaluate(() => document.dispatchEvent(new Event("astro:after-swap")))
  await theme.click()
  await expect(theme).toHaveAccessibleName("明暗模式：跟随系统")
  await expect(theme.locator(".appearance-morph-icon")).toHaveCount(1)
  await expect(theme.locator("svg:visible")).toHaveCount(1)
})

test("falls back to full navigation when a redeploy changes script hashes", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" })
  await page.goto("/")
  const theme = page.getByRole("button", { name: /^明暗模式/u })
  await theme.click()
  await expect(theme).toHaveAccessibleName("明暗模式：浅色")
  await page.evaluate(() => {
    Reflect.set(window, "__staleSession", true)
  })
  await page.route("**/notes/", async (route) => {
    if (route.request().resourceType() !== "fetch") return route.continue()
    const response = await route.fetch()
    const body = (await response.text()).replace(/Appearance\.astro_astro_type_script_index_0_lang\.[A-Za-z0-9_-]+\.js/gu, "Appearance.astro_astro_type_script_index_0_lang.REDEPLOY1.js")
    await route.fulfill({ response, body })
  })

  await page.getByRole("link", { name: "Notes", exact: true }).first().click()
  await expect(page).toHaveURL(/\/notes\/$/u)
  expect(await page.evaluate(() => "__staleSession" in window)).toBe(false)

  await theme.click()
  await expect(theme).toHaveAccessibleName("明暗模式：深色")
  await expect(theme.locator(".appearance-morph-icon")).toHaveCount(1)
  await expect(theme.locator("svg:visible")).toHaveCount(1)
})

test("a stalled lightbox download leaves the article and its copy controls usable", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"])
  await page.goto("/")
  const { promise, resolve } = Promise.withResolvers<void>()
  const zoom = /\/zoom\.[^/]+\.js$/u
  await page.route(zoom, async (route) => {
    await promise
    await route.continue()
  })
  try {
    const request = page.waitForRequest(zoom)
    await page.getByRole("link", { name: "阅读与记录之间" }).click()
    await request
    const copy = page.getByRole("button", { name: "复制正文 Markdown" })
    await copy.click()
    await expect(copy).toHaveAttribute("data-copy-state", "success")
    await expect(copy.locator(".copy-morph")).toBeVisible()
  } finally {
    resolve()
  }
})

test("clicking a loading thumbnail stays on the article until preview is available", async ({ page }) => {
  const pending = Promise.withResolvers<void>()
  await page.route("**/_astro/*.webp", async (route) => {
    await pending.promise
    await route.continue()
  })
  await page.goto(article, { waitUntil: "domcontentloaded" })
  const frame = page.locator(".loading-image-frame").filter({ has: page.getByAltText("YinYang 示例站的页面背景") })
  const preview = page.getByRole("link", { name: "查看原图（YinYang 示例站的页面背景）" })
  try {
    await frame.click()
    await expect(page).toHaveURL(article)
    await expect(preview).toHaveCount(0)
  } finally {
    pending.resolve()
  }
  await preview.click()
  await expect(page.getByRole("dialog", { name: "图片预览" })).toBeVisible()
})

test("image zoom shows the loaded thumbnail while waiting for the original and returns focus", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const zoom = page.waitForResponse(/\/zoom\.[^/]+\.js$/u)
  await page.goto(article)
  await zoom
  const link = page.getByRole("link", { name: "查看原图（YinYang 示例站的页面背景）" })
  const image = link.locator("img")
  await page.getByAltText("YinYang 示例站的页面背景").scrollIntoViewIfNeeded()
  await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0)
  await expect(image).toHaveAttribute("srcset", /400w,/u)
  await expect(link).toHaveAttribute("href", /\/posts\/reading\/markdown\/.*\.png$/u)
  const thumbnail = await image.evaluate((img: HTMLImageElement) => img.currentSrc)
  const originalUrl = await link.evaluate((anchor: HTMLAnchorElement) => anchor.href)
  expect(thumbnail).not.toBe(originalUrl)
  let releaseOriginal!: () => void
  const pendingOriginal = new Promise<void>((resolve) => {
    releaseOriginal = resolve
  })
  await page.route(originalUrl, async (route) => {
    await pendingOriginal
    await route.continue()
  })

  const viewer = page.getByRole("dialog", { name: "图片预览" })
  try {
    await link.focus()
    await page.keyboard.press("Enter")
    const placeholder = viewer.locator("img.pswp__img--placeholder")
    await expect(placeholder).toBeVisible()
    await expect(placeholder).toHaveAttribute("src", thumbnail)
    await expect.poll(() => placeholder.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0)
    await expect(viewer.locator("div.pswp__img--placeholder")).toHaveCount(0)
    await expect(viewer.locator(".pswp__bg")).toHaveCSS("opacity", "0.8")
    await page.keyboard.press("Escape")
    await expect(viewer).toBeHidden()
    await expect(link).toBeFocused()
  } finally {
    releaseOriginal()
  }

  await page.keyboard.press("Enter")
  const original = viewer.getByRole("img", { name: "YinYang 示例站的页面背景" })
  await expect(original).toHaveAttribute("src", originalUrl)
  await expect.poll(() => original.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0)
  await expect(viewer.locator(".pswp__img--placeholder")).toHaveCount(0)
  await expect(viewer.locator(".pswp__bg")).toHaveCSS("opacity", "0.8")
  await page.keyboard.press("Escape")
  await expect(viewer).toBeHidden()
  await expect(link).toBeFocused()
})

test("copy buttons retarget the moving icon and suppress repeat writes", async ({ page }) => {
  await page.addInitScript(() => {
    let writes = 0
    const write = () =>
      new Promise<void>((resolve) => {
        document.body.dataset.clipboardWrites = String(++writes)
        document.addEventListener("finish-copy", () => resolve(), { once: true })
      })

    Object.defineProperty(navigator.clipboard, "write", { value: write })
    Object.defineProperty(navigator.clipboard, "writeText", { value: write })
  })
  const iconModule = page.waitForResponse(/\/copy-icon\.[^/]+\.js$/u)
  await page.goto(article)
  await page.evaluate(
    async (url) => {
      await import(url)
    },
    (await iconModule).url()
  )
  await page.clock.install()
  const finishCopy = () => page.evaluate(() => document.dispatchEvent(new Event("finish-copy")))
  let writes = 0
  for (const label of ["复制正文 Markdown", "复制代码"]) {
    const copy = page.getByRole("button", { name: label, exact: true }).first()
    await copy.click()
    await expect(copy).toHaveAttribute("data-copy-state", "pending")
    const path = await copy.locator(".copy-morph path").elementHandle()
    await expect(copy.locator(".copy-pending")).toBeHidden()
    await copy.click()
    await expect(page.locator("body")).toHaveAttribute("data-clipboard-writes", String(++writes))
    const sameShapeOnCompletion = await path.evaluate(async (path) => {
      const before = path.getAttribute("d")
      document.dispatchEvent(new Event("finish-copy"))
      await Promise.resolve()
      return path.getAttribute("d") === before
    })
    expect(sameShapeOnCompletion).toBe(true)
    await expect(copy).toHaveAttribute("data-copy-state", "success")
    expect(await path.evaluate((path) => path.isConnected)).toBe(true)

    await page.clock.runFor(950)
    await copy.click()
    await page.clock.runFor(1000)
    await expect(copy).toHaveAttribute("data-copy-state", "success")
    await expect(page.locator("body")).toHaveAttribute("data-clipboard-writes", String(writes))
    await page.clock.runFor(850)
    await expect(copy).not.toHaveAttribute("data-copy-state")
    await copy.click()
    await expect(page.locator("body")).toHaveAttribute("data-clipboard-writes", String(++writes))
    await finishCopy()
  }
})

test("the same copy icon spins while waiting and settles upright after success", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator.clipboard, "writeText", {
      value: () => new Promise<void>((resolve) => document.addEventListener("finish-copy", () => resolve(), { once: true }))
    })
  })
  const iconModule = page.waitForResponse(/\/copy-icon\.[^/]+\.js$/u)
  await page.goto("/posts/markdown-table-demo/")
  await page.evaluate(
    async (url) => {
      await import(url)
    },
    (await iconModule).url()
  )
  const copy = page.getByRole("button", { name: "复制 Markdown 表格", exact: true }).first()
  const checkLength = await page.locator("#yi-check path").evaluate((path) => (path as SVGPathElement).getTotalLength())
  await copy.focus()
  await copy.press("Enter")
  const glyph = copy.locator(".copy-morph")
  await expect(glyph).toHaveCSS("rotate", /^(?!(?:0deg|none)$).+deg$/u)
  const original = await glyph.elementHandle()
  await page.evaluate(() => document.dispatchEvent(new Event("finish-copy")))
  await expect(copy).toHaveAttribute("data-copy-state", "success")
  await expect(glyph).toHaveCSS("rotate", /^(?:0deg|none)$/u)
  await expect.poll(() => glyph.locator("path").evaluate((path) => (path as SVGPathElement).getTotalLength())).toBeCloseTo(checkLength, 2)
  expect(await original.evaluate((glyph) => glyph.isConnected)).toBe(true)
})

test("copy keeps a static success icon when the animation loads after the result", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator.clipboard, "writeText", {
      value: () => new Promise<void>((resolve) => document.addEventListener("finish-copy", () => resolve(), { once: true }))
    })
  })

  const animationModule = /\/copy-icon\.[^/]+\.js$/u
  let releaseModule!: () => void
  const allowModule = new Promise<void>((resolve) => {
    releaseModule = resolve
  })
  await page.route(animationModule, async (route) => {
    await allowModule
    await route.continue()
  })

  const request = page.waitForRequest(animationModule)
  await page.goto(article, { waitUntil: "domcontentloaded" })
  const copy = page.getByRole("button", { name: "复制代码", exact: true }).first()
  await copy.click()
  const moduleUrl = (await request).url()
  try {
    await expect(copy.locator(".copy-pending")).toHaveCSS("opacity", "1")
    const fading = await copy.evaluate(async (button) => {
      document.dispatchEvent(new Event("finish-copy"))
      await new Promise(requestAnimationFrame)
      const style = getComputedStyle(button.querySelector(".copy-pending")!)
      return { opacity: Number(style.opacity), spin: style.animationName }
    })
    expect(fading.opacity).toBeGreaterThan(0)
    expect(fading.spin).toBe("copy-pending-spin")
    await expect(copy).toHaveAttribute("data-copy-state", "success")
    await expect(copy.locator(".copy-success")).toHaveCSS("opacity", "1")
    await expect(copy.locator(".copy-morph")).toHaveCount(0)
  } finally {
    releaseModule()
  }
  await page.evaluate(async (url) => {
    await import(url)
    await new Promise(requestAnimationFrame)
  }, moduleUrl)
  await expect(copy.locator(".copy-success")).toHaveCSS("opacity", "1")
  await expect(copy.locator(".copy-morph")).toHaveCount(0)
})

test("fetches only the Markdown body when the reader copies it", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"])
  const path = "/posts/reading/markdown/body.md"
  const requests: string[] = []
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.endsWith(".md")) requests.push(new URL(request.url()).pathname)
  })
  await page.goto(article)
  expect(requests).toEqual([])
  await expect(page.locator("astro-island")).toHaveCount(0)
  const actions = page.getByRole("group", { name: "原文操作" })
  await actions.getByRole("button", { name: "复制正文 Markdown" }).click()
  await expect(actions.getByRole("status")).toHaveText("已复制")
  expect(requests).toEqual([path])
  const body = await page.evaluate(() => navigator.clipboard.readText())
  expect(body).toContain("const observation")
  expect(body.trimStart()).toMatch(/^##/u)
})

test("sidenotes initialize on the first client navigation to a sidenote page", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto("/")
  await page.evaluate(() => Reflect.set(window, "sidenoteNavigationTest", true))
  await page.getByRole("link", { name: "旁注示例" }).click()
  await expect(page).toHaveURL(/\/posts\/sidenote-demo\/$/u)
  expect(await page.evaluate(() => Reflect.get(window, "sidenoteNavigationTest"))).toBe(true)
  await expect(page.getByRole("complementary", { name: "旁注" })).toBeVisible()
  await page.goBack()
  await expect(page.getByRole("link", { name: "旁注示例" })).toBeVisible()
  await page.goForward()
  await expect(page.getByRole("complementary", { name: "旁注" })).toBeVisible()
})

test("mobile appearance controls and sidenotes work with keyboard or pointer", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto(article)
  await page.getByRole("button", { name: "明暗模式：跟随系统" }).click()
  await page.getByRole("button", { name: "选择主题色" }).click()
  await page.getByRole("button", { name: "青绿" }).click()
  await page.getByRole("button", { name: "调整字号" }).click()
  await page.getByRole("slider", { name: "全站字号" }).press("End")
  await page.keyboard.press("Escape")
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light")
  await expect(page.locator("html")).toHaveAttribute("data-palette", "teal")
  await expect(page.locator(".reading")).toHaveCSS("font-size", "18px")
  const first = page.getByRole("dialog", { name: "旁注 1" })
  const overlap = page.locator('[data-sidenote-refs="1 2"]')
  await overlap.press("Enter")
  await expect(first).toBeVisible()
  await expect(page.getByRole("dialog")).toHaveCount(1)
  await page.mouse.click(4, 40)
  await expect(first).toBeHidden()
  await expect(overlap).toBeFocused()
  await page.locator('[data-sidenote-refs="2"]').first().click()
  await expect(page.getByRole("dialog", { name: "旁注 2" })).toBeVisible()
  const horizontalOverflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)
  expect(horizontalOverflow).toBe(false)
})

test("mobile sidenotes appear as compact anchored cards that track scroll, flip, and dismiss cleanly", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 640 })
  await page.goto("/posts/sidenote-demo/")
  const trigger = page.getByRole("button", { name: "多字节整数的", exact: true })
  await page.locator('details[data-sidenote="1"]').evaluate((note) => {
    for (let index = 0; index < 10; index++) {
      const paragraph = document.createElement("p")
      paragraph.textContent = "字节序由协议约定。写入和读取时都要采用同一种顺序。"
      note.append(paragraph)
    }
  })
  await trigger.scrollIntoViewIfNeeded()
  const position = await page.evaluate(() => scrollY)
  await trigger.click()
  const dialog = page.getByRole("dialog", { name: "旁注 1" })
  await expect(dialog).toBeVisible()
  await expect(dialog.locator("h2")).toHaveCount(0)
  await expect(dialog.locator("button")).toHaveCount(0)
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
  await expect(page.locator("canvas[data-annotation-outline]")).toHaveCount(0)

  const initialBounds = (await dialog.boundingBox())!
  const initialTrigger = (await trigger.boundingBox())!
  expect(initialBounds.width).toBeLessThanOrEqual(352)
  expect(initialBounds.height).toBeLessThanOrEqual(272)
  expect(initialBounds.height).toBeLessThanOrEqual(640 * 0.38 + 2)
  expect(initialBounds.y).toBeGreaterThanOrEqual(initialTrigger.y + initialTrigger.height)

  const scroll = dialog.locator(".sidenote-dialog-body")
  await scroll.hover()
  await page.mouse.wheel(0, 500)
  await expect.poll(() => scroll.evaluate((element) => element.scrollTop)).toBeGreaterThan(0)
  expect(await page.evaluate(() => scrollY)).toBe(position)

  await page.evaluate(() => {
    const topSpacer = document.createElement("div")
    topSpacer.style.height = "1200px"
    document.body.prepend(topSpacer)
    const bottomSpacer = document.createElement("div")
    bottomSpacer.style.height = "1200px"
    document.body.append(bottomSpacer)
    const button = document.querySelector('[data-sidenote-refs="1"]')!
    const rect = button.getBoundingClientRect()
    // Keep the trigger in the upper half first to verify scroll tracking.
    window.scrollTo({ top: window.scrollY + rect.top - 180, behavior: "instant" })
  })
  await expect.poll(() => dialog.getAttribute("data-placement")).toBe("below")
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
  const trackedTopBefore = (await dialog.boundingBox())!.y
  await page.evaluate(() => window.scrollBy({ top: 60, behavior: "instant" }))
  await expect.poll(async () => (await dialog.boundingBox())?.y ?? 0).toBeLessThan(trackedTopBefore)

  // Move the trigger close to the bottom edge so the card flips above it.
  await page.evaluate(() => {
    const button = document.querySelector('[data-sidenote-refs="1"]')!
    const rect = button.getBoundingClientRect()
    window.scrollTo({ top: window.scrollY + rect.bottom - (window.innerHeight - 40), behavior: "instant" })
  })
  await expect.poll(() => dialog.getAttribute("data-placement")).toBe("above")
  const flippedBounds = (await dialog.boundingBox())!
  const flippedTrigger = (await trigger.boundingBox())!
  expect(flippedBounds.y + flippedBounds.height).toBeLessThanOrEqual(flippedTrigger.y)

  // Scrolling the trigger out of the viewport auto-dismisses the card without jumping scrollY.
  const awayScroll = await page.evaluate(() => {
    window.scrollTo({ top: 0, behavior: "instant" })
    return window.scrollY
  })
  await expect(dialog).toBeHidden()
  expect(await page.evaluate(() => window.scrollY)).toBe(awayScroll)

  // Toggle open -> Escape dismisses with closing transition and focus return.
  await trigger.scrollIntoViewIfNeeded()
  await trigger.click()
  await expect(dialog).toBeVisible()
  await dialog.evaluate(async (element) => {
    await Promise.allSettled(element.getAnimations().map((animation) => animation.finished))
  })
  const exit = await dialog.evaluate((element) => {
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", cancelable: true, bubbles: true }))
    return {
      open: element.matches(":popover-open"),
      closing: element.hasAttribute("data-closing"),
      content: Boolean(element.querySelector(".sidenote-dialog-body")?.textContent?.trim()),
      fading: element.getAnimations().some((animation) => animation instanceof CSSTransition && animation.transitionProperty === "opacity")
    }
  })
  expect(exit).toEqual({ open: true, closing: true, content: true, fading: true })
  await expect(dialog).toBeHidden()
  await expect(trigger).toBeFocused()

  // Clicking the same trigger closes it, while clicking another trigger switches directly.
  await trigger.click()
  await expect(dialog).toBeVisible()
  await page.locator('[data-sidenote-refs="2"]').first().click()
  await expect(page.getByRole("dialog", { name: "旁注 2" })).toBeVisible()
  await page.locator('[data-sidenote-refs="2"]').first().click()
  await expect(page.getByRole("dialog", { name: "旁注 2" })).toBeHidden()
})

test("KaTeX renders inline powers, chemistry arrows, fractions, and root indices", async ({ page }) => {
  const hasKatexFont = () => page.evaluate(() => Array.from(document.fonts).some(({ family }) => family === "KaTeX_Main"))
  await page.goto("/")
  await expect.poll(hasKatexFont).toBe(false)
  await page.getByRole("link", { name: "数学公式示例" }).click()
  await expect(page).toHaveURL(/\/posts\/math-demo\/$/u)
  await expect.poll(hasKatexFont).toBe(true)
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    const formulas = page.locator(".katex")
    const power = formulas.filter({ has: page.locator("annotation").filter({ hasText: /^a\^2 \+ b\^2 = c\^2$/u }) })
    await expect(power).toBeVisible()
    const tallestPowerSegment = await power.locator(".katex-html > .base").evaluateAll((segments) => {
      return Math.max(...segments.map((segment) => segment.getBoundingClientRect().height / parseFloat(getComputedStyle(segment).fontSize)))
    })
    expect(tallestPowerSegment).toBeGreaterThan(0)
    expect(tallestPowerSegment).toBeLessThan(1.6)

    const chemistry = formulas.filter({ has: page.locator("annotation").filter({ hasText: /^\\ce\{/u }) })
    await expect(chemistry).toHaveCount(2)
    for (const reaction of await chemistry.all()) {
      const visual = reaction.locator(".katex-html")
      await expect(visual).not.toContainText("\\ce")
      await expect(visual.locator("svg path").first()).toBeVisible()
    }

    const nestedFraction = formulas.filter({ has: page.locator("annotation").filter({ hasText: /^\\frac\{1\}\{1 \+/u }) })
    const bars = nestedFraction.locator(".katex-html .frac-line")
    await expect(bars).toHaveCount(3)
    for (const bar of await bars.all()) {
      const bounds = await bar.boundingBox()
      expect(bounds?.height ?? 0).toBeGreaterThan(0)
      expect(bounds?.width ?? 0).toBeGreaterThan(0)
      await expect(bar).toHaveCSS("border-bottom-style", "solid")
    }

    const root = formulas.filter({ has: page.locator("annotation").filter({ hasText: /\\sqrt\[3\]/u }) })
    const scale = await root.locator(".katex-html").evaluate((element) => {
      const index = Array.from(element.querySelectorAll(".sqrt span")).find((span) => span.childElementCount === 0 && span.textContent === "3")
      return index ? parseFloat(getComputedStyle(index).fontSize) / parseFloat(getComputedStyle(element).fontSize) : 1
    })
    expect(scale).toBeLessThan(0.7)
  }
})

test("selecting a chemical equation highlights the entire formula and clears on deselection", async ({ page }) => {
  await page.goto("/posts/math-demo/")
  const formula = page.locator(".katex-display").filter({ has: page.locator("annotation").filter({ hasText: /\\ce\{2H2/u }) })
  const visual = formula.locator(".katex-html")
  const glyph = visual.locator(".mord").first()
  await visual.scrollIntoViewIfNeeded()
  const { x, y, width, height } = (await visual.boundingBox())!
  await page.mouse.move(x + 1, y + height / 2)
  await page.mouse.down()
  await page.mouse.move(x + width - 1, y + height / 2, { steps: 8 })
  await page.mouse.up()

  await expect(visual).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)")
  expect(await glyph.evaluate((element) => getComputedStyle(element, "::selection").backgroundColor)).toBe("rgba(0, 0, 0, 0)")
  await expect(visual.locator("svg path").first()).toBeVisible()
  await page.evaluate(() => document.getSelection()?.removeAllRanges())
  await expect(visual).toHaveCSS("background-color", "rgba(0, 0, 0, 0)")
})

test("display math reveals a ghost copy button and copies its TeX source", async ({ context, page }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"])
  await page.goto("/posts/math-demo/")
  const source = "\\sqrt{2} \\approx 1.414 \\qquad \\sqrt[3]{27} = 3"
  const display = page.locator(".katex-display").filter({ has: page.locator("annotation").filter({ hasText: source }) })
  const copy = display.getByRole("button", { name: "复制公式" })
  const formulaText = display.locator(".katex-html")
  await expect(display.locator(".math-actions")).toHaveCSS("opacity", "0")
  await formulaText.hover()
  await expect(display.locator(".math-actions")).toHaveCSS("opacity", "1")
  await expect(copy).toHaveCSS("background-color", "rgba(0, 0, 0, 0)")
  const icon = copy.locator(".copy-idle")
  await expect(icon).toHaveCSS("fill", "none")
  await expect(icon).not.toHaveCSS("stroke", "none")
  await expect(icon.locator("use")).toHaveAttribute("href", "#yi-copy")
  const iconBounds = (await icon.boundingBox())!
  const formula = await formulaText.boundingBox()
  const button = await copy.boundingBox()
  expect(formula).not.toBeNull()
  expect(button).not.toBeNull()
  const gap = button!.x - (formula!.x + formula!.width)
  expect(gap).toBeGreaterThanOrEqual(0)
  expect(gap).toBeLessThan(12)
  expect(Math.abs(button!.y - formula!.y)).toBeLessThan(6)
  expect(iconBounds.x + iconBounds.width / 2).toBeCloseTo(button!.x + button!.width / 2)
  expect(iconBounds.y + iconBounds.height / 2).toBeCloseTo(button!.y + button!.height / 2)
  await copy.click()
  await expect(copy).toHaveAttribute("data-copy-state", "success")
  await expect(copy.locator(".copy-feedback > svg:visible")).toHaveCSS("opacity", "1")
  await expect(copy.locator(".copy-feedback > svg:visible")).not.toHaveCSS("stroke", "none")
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(source)
})

test("short display math leaves room for the copy button focus ring", async ({ page }) => {
  await page.goto("/posts/math-demo/")
  const formula = page.locator(".katex-display").filter({ has: page.locator("annotation").filter({ hasText: /CO2 \+ H2O/u }) })
  const copy = formula.getByRole("button", { name: "复制公式" })
  for (const width of [1440, 320]) {
    await page.setViewportSize({ width, height: 800 })
    await page.keyboard.press("Tab")
    await copy.focus()
    await expect(formula.locator(".math-actions")).toHaveCSS("opacity", "1")
    const clearance = await copy.evaluate((button) => {
      const bounds = button.getBoundingClientRect()
      const display = button.closest(".katex-display")!.getBoundingClientRect()
      const style = getComputedStyle(button)
      return { below: display.bottom - bounds.bottom, outline: parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset) }
    })
    expect(clearance.outline).toBeGreaterThan(0)
    expect(clearance.below).toBeGreaterThanOrEqual(clearance.outline)
  }
})

test("formula copy stays centered after returning by link or browser history", async ({ context, page }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"])
  await page.goto("/posts/math-demo/")
  const blog = page.getByRole("navigation", { name: "Primary navigation" }).getByRole("link", { name: "Blog" })
  const source = "\\sqrt{2} \\approx 1.414 \\qquad \\sqrt[3]{27} = 3"
  const formula = page.locator(".katex-display").filter({ has: page.locator("annotation").filter({ hasText: source }) })

  for (const byHistory of [false, true]) {
    await blog.click()
    await expect(page.getByRole("link", { name: "数学公式示例" })).toBeVisible()
    if (byHistory) await page.goBack()
    else {
      await waitForPageEntrance(page)
      await page.getByRole("link", { name: "数学公式示例" }).click()
    }

    await formula.locator(".katex-html").hover()
    await expect(formula.locator(".math-actions")).toHaveCSS("opacity", "1")
    const copy = formula.getByRole("button", { name: "复制公式" })
    const icon = copy.locator(".copy-idle")
    await expect(icon).toHaveCSS("width", "16px")
    await expect(icon).toHaveCSS("height", "16px")
    const box = (await copy.boundingBox())!
    const glyph = (await icon.boundingBox())!
    expect(glyph.x + glyph.width / 2).toBeCloseTo(box.x + box.width / 2)
    expect(glyph.y + glyph.height / 2).toBeCloseTo(box.y + box.height / 2)
    await waitForPageEntrance(page)
    await copy.click()
    await expect(copy).toHaveAttribute("data-copy-state", "success")
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(source)
  }
})

test("formula copy displays one icon when clipboard states change quickly", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator.clipboard, "writeText", {
      value: () => new Promise<void>((resolve) => window.setTimeout(resolve, 65))
    })
  })
  await page.goto("/posts/math-demo/")
  const formula = page.locator(".katex-display").first()
  await formula.locator(".katex-html").hover()
  const copy = formula.getByRole("button", { name: "复制公式" })
  const visibleIcons = await copy.evaluate(async (button) => {
    const counts: number[] = []
    return new Promise<number[]>((resolve) => {
      const observer = new MutationObserver(() => {
        counts.push([...button.querySelectorAll("svg")].filter((icon) => icon.getClientRects().length && getComputedStyle(icon).visibility === "visible").length)
        if (button.getAttribute("data-copy-state") === "success") {
          observer.disconnect()
          resolve(counts)
        }
      })
      observer.observe(button, { attributes: true, attributeFilter: ["data-copy-state"] })
      if (button instanceof HTMLButtonElement) button.click()
    })
  })
  expect(visibleIcons).toEqual([1, 1])
})

test("wide math keeps its copy button within the viewport while scrolling", async ({ context, page }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"])
  await page.setViewportSize({ width: 320, height: 800 })
  await page.goto("/posts/math-demo/")
  const formula = page.locator(".katex-display").filter({ has: page.locator("annotation").filter({ hasText: /pmatrix/u }) })
  const copy = formula.getByRole("button", { name: "复制公式" })
  await formula.locator(".katex-html").hover()
  await expect(formula.locator(".math-actions")).toHaveCSS("opacity", "1")
  expect(await formula.evaluate((element) => element.scrollWidth)).toBeGreaterThan(await formula.evaluate((element) => element.clientWidth))
  const viewport = (await formula.boundingBox())!
  const atStart = (await copy.boundingBox())!
  expect(atStart.x + atStart.width).toBeLessThanOrEqual(viewport.x + viewport.width + 1)

  await formula.evaluate((element) => (element.scrollLeft = element.scrollWidth))
  const atEnd = (await copy.boundingBox())!
  expect(atEnd.x).toBeCloseTo(atStart.x, 0)
  await copy.hover()
  await expect(formula.locator(".math-actions")).toHaveCSS("opacity", "1")
  await copy.click()
  const source = await formula.locator("annotation").textContent()
  await expect.poll(async () => (await page.evaluate(() => navigator.clipboard.readText())).replaceAll("\r\n", "\n")).toBe(source)
})

test("mobile reading control scrolls to the bottom and back to the top", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 600 })
  await page.goto(article)
  const down = page.getByRole("button", { name: "滚动到底部" })
  await down.click()
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollHeight - innerHeight - scrollY)).toBeLessThanOrEqual(2)
  await page.getByRole("button", { name: "回到顶部" }).click()
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0)
  await expect(down).toBeVisible()
})

test("desktop TOC keeps its page inset at the sidebar breakpoint", async ({ page }) => {
  for (const width of [1248, 1344]) {
    await page.setViewportSize({ width, height: 800 })
    await page.goto("/posts/math-demo/")
    const toc = page.getByRole("navigation", { name: "文章目录" })
    await expect(toc).toBeVisible()
    const sidebar = (await toc.boundingBox())!
    const content = (await page.locator(".reading").boundingBox())!
    expect(sidebar.x).toBeGreaterThanOrEqual(16)
    expect(sidebar.y).toBe(48)
    expect(content.x - sidebar.x - sidebar.width).toBe(32)
    expect(800 - sidebar.y - sidebar.height).toBe(48)
  }
})

test("TOC scrolls the article smoothly and hides its own scrollbar after use", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 400 })
  await page.goto("/posts/math-demo/")
  const toc = page.getByRole("navigation", { name: "文章目录" }).locator("[data-toc-scroll]")
  await expect(toc).toHaveCSS("scrollbar-color", "rgba(0, 0, 0, 0) rgba(0, 0, 0, 0)")
  await toc.evaluate((element) => {
    element.scrollTop = element.scrollHeight
  })
  await expect(toc).toHaveCSS("scrollbar-color", /^rgba\(128, 128, 128, /u)
  await expect(toc).toHaveCSS("scrollbar-color", "rgba(0, 0, 0, 0) rgba(0, 0, 0, 0)")
  await expectEasedReadingJump(toc.getByRole("link", { name: "化学式" }))
  await expect(page).toHaveURL(new RegExp(encodeURIComponent("化学式") + "$", "u"))
})

test("desktop TOC keeps tracking visible headings during a jump without moving the list under the pointer", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 400 })
  const articleLink = "/posts/csapp/2-representation-and-processing-of-information/"
  await page.goto(articleLink)
  const toc = page.getByRole("navigation", { name: "文章目录" })
  const destination = toc.getByRole("link").last()
  const hovered = toc.getByRole("link").first()
  await hovered.hover()
  await expect(destination).not.toBeInViewport()
  const { x, y, width, height } = (await hovered.boundingBox())!
  const pointer = { x: x + width / 2, y: y + height / 2 }
  const result = await destination.evaluate(async (link, pointer) => {
    if (!(link instanceof HTMLAnchorElement)) throw new Error("Expected a heading link")
    const scroller = link.closest("[data-toc-scroll]")!
    const indicator = scroller.querySelector(".toc-indicator")!
    const start = scroller.scrollTop
    const image = Array.from(document.images).find((image) => image.closest(".reading") && image.complete && image.naturalWidth)
    if (!image) throw new Error("Expected a loaded article image")
    link.click()
    const fragmentUpdated = location.hash === link.hash
    const positions = new Set<number>()
    const indicatorPositions = new Set<number>()
    const cursors = new Set<string>()
    let imageStayedVisible = true
    const until = performance.now() + 1200
    while (performance.now() < until) {
      await new Promise(requestAnimationFrame)
      positions.add(scroller.scrollTop)
      indicatorPositions.add(indicator.getBoundingClientRect().top)
      const hit = document.elementFromPoint(pointer.x, pointer.y)!
      cursors.add(getComputedStyle(hit).cursor)
      imageStayedVisible &&= image.checkVisibility({ opacityProperty: true, visibilityProperty: true })
    }
    return { fragmentUpdated, positions: [...positions], indicatorPositions: indicatorPositions.size, cursors: [...cursors], start, imageStayedVisible }
  }, pointer)
  expect(result.fragmentUpdated).toBe(true)
  expect(result.positions).toEqual([result.start])
  expect(result.indicatorPositions).toBeGreaterThan(2)
  expect(result.cursors).toEqual(["pointer"])
  expect(result.imageStayedVisible).toBe(true)
  await expect(destination).toHaveAttribute("aria-current", "location")
  await expect(hovered).toBeInViewport()
  await page.mouse.move(700, 5)
  await expect(destination).toBeInViewport()
})

test("clicking another TOC link reverses a scroll in progress from the current position", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 800 })
  await page.goto("/posts/math-demo/")
  const toc = page.getByRole("navigation", { name: "文章目录" })
  const down = toc.getByRole("link", { name: "化学式", exact: true })
  const up = toc.getByRole("link").first()
  const nextHash = await up.getAttribute("href")
  await down.click()
  await page.waitForFunction(() => scrollY > 650)
  await up.hover()
  await up.evaluate((link) => {
    link.addEventListener(
      "click",
      () => {
        const start = scrollY
        let furthest = start

        function sample() {
          furthest = Math.max(furthest, scrollY)
          if (scrollY < start) link.setAttribute("data-forward-after-click", String(furthest - start))
          else requestAnimationFrame(sample)
        }

        requestAnimationFrame(sample)
      },
      { once: true }
    )
  })
  await page.mouse.down()
  const start = await page.evaluate(() => scrollY)
  await page.waitForFunction((start) => scrollY > start + 10, start)
  await page.mouse.up()
  await expect(page).toHaveURL((url) => url.hash === nextHash)
  const reversal = await page.evaluate(() => scrollY)
  expect(reversal).toBeGreaterThan(start)
  await expect.poll(() => page.evaluate(() => scrollY)).toBeLessThan(reversal - 200)
  expect(Number(await up.getAttribute("data-forward-after-click"))).toBeGreaterThan(12)
  await expect(up).toHaveAttribute("aria-current", "location")
})

test("rapid TOC changes keep their fragments and restore the last settled reading position", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 800 })
  await page.goto("/posts/math-demo/")
  const toc = page.getByRole("navigation", { name: "文章目录" })
  const first = toc.getByRole("link").first()
  const last = toc.getByRole("link").last()
  const firstHash = await first.getAttribute("href")
  const lastHash = await last.getAttribute("href")
  await last.click()
  await page.waitForFunction(() => scrollY > 600)
  for (const [link, hash] of [
    [first, firstHash],
    [last, lastHash],
    [first, firstHash],
    [last, lastHash]
  ] as const) {
    await link.click()
    await expect(page).toHaveURL((url) => url.hash === hash)
  }
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollHeight - innerHeight - scrollY)).toBeLessThanOrEqual(2)
  const settled = await page.evaluate(() => scrollY)
  await page.goBack()
  await expect(page).toHaveURL((url) => url.hash === firstHash)
  await page.goForward()
  await expect(page).toHaveURL((url) => url.hash === lastHash)
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(settled)
})

test("desktop TOC highlights short trailing sections that cannot reach the top reading line", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 800 })
  await page.goto("/posts/math-demo/")
  const toc = page.getByRole("navigation", { name: "文章目录" })
  const links = toc.getByRole("link")
  const count = await links.count()
  expect(count).toBeGreaterThanOrEqual(3)

  const seen = await page.evaluate(async () => {
    const navLinks = [...document.querySelectorAll<HTMLAnchorElement>('[data-article-toc] a[href^="#"]')]
    const headings = navLinks.map((link) => document.getElementById(decodeURIComponent(link.hash.slice(1)))!)
    const lastTwo = headings.slice(-2)
    // Collapse the content after each of the last two headings so neither can reach 66px.
    for (const heading of lastTwo) {
      let node = heading.nextElementSibling
      while (node && node !== lastTwo[1]) {
        if (node instanceof HTMLElement) node.style.display = "none"
        node = node.nextElementSibling
      }
    }
    const maxScroll = Math.max(0, document.documentElement.scrollHeight - document.documentElement.clientHeight)
    const unreachable = lastTwo.every((heading) => heading.getBoundingClientRect().top + scrollY - maxScroll > 66)
    const visited: string[] = []
    for (let y = Math.max(0, maxScroll - 800); y <= maxScroll; y += 20) {
      window.scrollTo({ top: y, behavior: "instant" })
      await new Promise(requestAnimationFrame)
      const active = document.querySelector<HTMLAnchorElement>('[data-article-toc] a[aria-current="location"]')?.hash
      if (active && visited.at(-1) !== active) visited.push(active)
    }
    return {
      unreachable,
      visited,
      expectedPenultimate: navLinks.at(-2)!.hash,
      expectedLast: navLinks.at(-1)!.hash
    }
  })

  expect(seen.unreachable).toBe(true)
  expect(seen.visited).toContain(seen.expectedPenultimate)
  expect(seen.visited.at(-1)).toBe(seen.expectedLast)
  expect(seen.visited.indexOf(seen.expectedPenultimate)).toBeLessThan(seen.visited.indexOf(seen.expectedLast))
})

async function expectTocIndicatorAligned(page: Page) {
  await expect
    .poll(async () =>
      page.evaluate(() => {
        const scroller = document.querySelector("[data-toc-scroll]")
        const indicator = scroller?.querySelector(".toc-indicator")
        const visible = [...(scroller?.querySelectorAll('a[data-toc-visible], a[aria-current="location"]') ?? [])]
        if (!indicator || !visible.length) return false
        const ind = indicator.getBoundingClientRect()
        const first = visible[0].parentElement!.getBoundingClientRect()
        const last = visible.at(-1)!.parentElement!.getBoundingClientRect()
        return Math.abs(ind.top - first.top) <= 0.5 && Math.abs(ind.height - (last.bottom - first.top)) <= 0.5
      })
    )
    .toBe(true)
}

test("desktop TOC indicator matches the highlighted links after font size changes", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 800 })
  await page.goto("/posts/math-demo/")
  await page.getByRole("button", { name: "调整字号" }).click()
  const slider = page.getByRole("slider", { name: "全站字号" })

  for (const key of ["End", "Home"] as const) {
    await slider.press(key)
    await expectTocIndicatorAligned(page)
  }
})

test("short desktop TOC does not show a bottom scroll fade after shrinking font size", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 800 })
  await page.goto("/posts/reading/markdown/")
  await page.getByRole("button", { name: "调整字号" }).click()
  const slider = page.getByRole("slider", { name: "全站字号" })
  const fade = page.locator("[data-article-toc] .scroll-fade")

  await slider.press("End")
  await expect(page.locator("html")).toHaveAttribute("data-font-size", "18")
  await slider.press("Home")
  await expect(page.locator("html")).toHaveAttribute("data-font-size", "14")
  await expect(fade).not.toHaveAttribute("data-scroll-more-end")
  await expect(fade).not.toHaveAttribute("data-scroll-more-start")
})

test("desktop TOC indicator matches the highlighted links under CSS zoom", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 700 })
  await page.goto("/posts/footnote-highlight-demo/")
  for (const zoom of ["0.9", "1.25"]) {
    await page.evaluate((value) => {
      document.documentElement.style.zoom = value
    }, zoom)
    await expectTocIndicatorAligned(page)
  }
})

test("forward restores the reading position when back interrupts a chapter jump", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 850 })
  await page.goto("/posts/math-demo/")
  const link = page.getByRole("navigation", { name: "文章目录" }).getByRole("link", { name: "分段函数", exact: true })
  const fragment = await link.getAttribute("href")
  const position = await link.evaluate(
    (link) =>
      new Promise<number>((resolve) => {
        if (!(link instanceof HTMLAnchorElement)) throw new Error("Expected a heading link")

        function goBack() {
          if (scrollY < 500) return
          document.removeEventListener("scroll", goBack)
          resolve(scrollY)
          history.back()
        }

        document.addEventListener("scroll", goBack, { passive: true })
        link.click()
      })
  )
  await expect(page).toHaveURL((url) => !url.hash)
  await page.goForward()
  await expect(page).toHaveURL((url) => url.hash === fragment)
  const restored = () => page.evaluate(() => scrollY)
  await expect.poll(restored).toBeGreaterThanOrEqual(position)
  expect(await restored()).toBeLessThan(1000)
})

test("heading fragments point to their destination and replay after another activation", async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 800 })
  const id = "表达与结构"
  const fragment = "#" + encodeURIComponent(id)
  const heading = page.locator('[id="' + id + '"]')
  const arrowOpacity = () => heading.evaluate((element) => Number(getComputedStyle(element, "::before").opacity) * (getComputedStyle(element, "::before").content !== "none" ? 1 : 0))

  await page.goto(article + fragment)
  await expect.poll(arrowOpacity).toBeGreaterThan(0)
  await expect(heading).toBeInViewport()

  await page.goto(article)
  await page.getByRole("button", { name: "各有节奏", exact: true }).click()
  const note = page.getByRole("dialog", { name: "旁注 2" })
  await note.getByRole("link", { name: id, exact: true }).click()
  await expect(note).toBeHidden()
  await expect(page).toHaveURL(new RegExp(fragment + "$", "u"))
  await expect.poll(arrowOpacity).toBeGreaterThan(0)
  await expect(heading).toBeInViewport()
  await expect.poll(arrowOpacity).toBe(0)

  await heading.getByRole("link", { name: "章节链接" }).press("Enter")
  await expect.poll(arrowOpacity).toBeGreaterThan(0)
  await page.goBack()
  await expect(page).toHaveURL(new RegExp(article + "$", "u"))
  await expect.poll(arrowOpacity).toBe(0)
  await page.goForward()
  await expect(page).toHaveURL(new RegExp(fragment + "$", "u"))
  await expect.poll(arrowOpacity).toBeGreaterThan(0)
})

test("link underline finishes sweeping right before replaying on re-entry", async ({ page }) => {
  await page.goto("/posts/footnote-highlight-demo/")
  const link = page.getByRole("link", { name: "查看脚注 2", exact: true })
  await link.hover()
  await expect(link).toHaveCSS("--link-underline-end", "100%")
  await page.mouse.move(0, 0)
  const duringExit = await link.evaluate((element) => {
    const exit = element.getAnimations().find((animation) => !(animation instanceof CSSTransition))!
    exit.pause()
    exit.currentTime = Number(exit.effect!.getComputedTiming().activeDuration) / 2
    return parseFloat(getComputedStyle(element).getPropertyValue("--link-underline-start"))
  })
  expect(duringExit).toBeGreaterThan(0)
  expect(duringExit).toBeLessThan(100)

  await link.hover()
  const onReentry = await link.evaluate((element) => {
    const start = parseFloat(getComputedStyle(element).getPropertyValue("--link-underline-start"))
    element
      .getAnimations()
      .find((animation) => !(animation instanceof CSSTransition))!
      .finish()
    return start
  })
  expect(onReentry).toBeCloseTo(duringExit)
  await expect(link).toHaveCSS("--link-underline-start", "0%")
  await expect(link).toHaveCSS("--link-underline-end", "100%")
})

test("footnotes highlight the entry and return to the annotated clause", async ({ page }) => {
  const outlines = await recordAnnotationOutlines(page)
  await page.setViewportSize({ width: 1000, height: 440 })
  await page.goto("/posts/footnote-highlight-demo/")
  const reference = page.getByRole("link", { name: "查看脚注 2", exact: true })
  const paragraph = page.locator("p").filter({ has: reference })
  const height = (await paragraph.boundingBox())!.height
  const referenceColor = await reference.evaluate((element) => getComputedStyle(element).color)
  const underlinePosition = await reference.evaluate((element) => getComputedStyle(element).backgroundPosition)
  await expect(reference).toHaveCSS("--link-underline-end", "0%")
  await reference.hover()
  await expect(reference).toHaveCSS("color", referenceColor)
  await expect(reference).toHaveCSS("background-position", underlinePosition)
  await expect(reference).toHaveCSS("--link-underline-end", "100%")
  await page.mouse.move(0, 0)
  await expect(reference).toHaveCSS("background-position", underlinePosition)
  await expect(reference).toHaveCSS("--link-underline-end", "0%")

  await expectEasedReadingJump(reference)
  await expect(page).toHaveURL(/#user-content-fn-2$/u)
  const note = page.locator("#user-content-fn-2")
  const [footnote] = await outlines(1)
  const backlink = await note.getByRole("link", { name: "返回引用处" }).boundingBox()
  expect(Math.max(...footnote.map(({ x }) => x))).toBeLessThan(backlink!.x)
  await expect(page.locator("canvas[data-annotation-outline]")).toHaveCount(0)
  await expectEasedReadingJump(note.getByRole("link", { name: "返回引用处" }))
  await expect(page).toHaveURL(/#user-content-fnref-2$/u)
  const [outline] = await outlines(1)
  const alignment = await paragraph.evaluate((element) => {
    const nodes = [...element.childNodes].filter((node): node is Text => node.nodeType === Node.TEXT_NODE)
    const text = nodes.find((node) => node.data.startsWith("角标标注括号内文本"))!
    const selected = document.createRange()
    selected.setStart(text, 0)
    selected.setEnd(text, text.length)
    const expected = selected.getBoundingClientRect()
    return { left: expected.left + scrollX, right: expected.right + scrollX }
  })
  expect(Math.min(...outline.map(({ x }) => x)) + 3).toBeCloseTo(alignment.left, 0)
  expect(Math.max(...outline.map(({ x }) => x)) - 3).toBeCloseTo(alignment.right, 0)
  expect((await paragraph.boundingBox())!.height).toBe(height)
  await expect
    .poll(() =>
      reference.evaluate((element) => {
        const rect = element.getBoundingClientRect()
        return Math.abs(rect.top + rect.height / 2 - innerHeight / 2)
      })
    )
    .toBeLessThan(3)
})

test("a wrapped footnote return traces one contour around the complete phrase", async ({ page }) => {
  const outlines = await recordAnnotationOutlines(page)
  await page.setViewportSize({ width: 390, height: 720 })
  await page.goto("/posts/footnote-highlight-demo/")
  await page.getByRole("link", { name: "查看脚注 1" }).click()
  const note = page.locator("#user-content-fn-1")
  await expect(note).toBeInViewport()
  await outlines(1)
  await expect(page.locator("canvas[data-annotation-outline]")).toHaveCount(0)
  await note.getByRole("link", { name: "返回引用处" }).click()
  await expect(page).toHaveURL(/#user-content-fnref-1$/u)
  const [outline] = await outlines(1)
  expect(outline.length).toBeGreaterThan(4)
  const badge = await page.locator("#user-content-fnref-1").evaluate((element) => {
    const { left, top, width, height } = element.getBoundingClientRect()
    return { x: left + width / 2 + scrollX, y: top + height / 2 + scrollY }
  })
  const crossings = outline.filter((point, index) => {
    const previous = outline.at(index - 1)!
    return point.x === previous.x && point.x > badge.x && point.y > badge.y !== previous.y > badge.y
  })
  expect(crossings.length % 2).toBe(0)
})

test("sidenote outlines only mark the destination in both directions", async ({ page }) => {
  const outlines = await recordAnnotationOutlines(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(article)
  const panel = page.getByRole("complementary", { name: "旁注" })
  const overlap = page.getByRole("button", { name: "记录", exact: true }).and(page.locator('[data-sidenote-refs="1 2"]'))
  const card = panel.getByRole("region", { name: "旁注 2" })
  const railColor = () => card.evaluate((element) => getComputedStyle(element, "::before").backgroundColor)
  expect(await railColor()).not.toBe("rgba(0, 0, 0, 0)")
  await overlap.click()
  const cards = await outlines(2)
  const railLeft = (await panel.boundingBox())!.x
  const rails = await panel.getByRole("region").evaluateAll((notes) =>
    notes.map((note) => {
      const { left, top, bottom } = note.getBoundingClientRect()
      const style = getComputedStyle(note, "::before")
      return {
        x: left + scrollX + parseFloat(style.inlineSize) / 2,
        top: top + scrollY + parseFloat(style.insetBlockStart),
        bottom: bottom + scrollY - parseFloat(style.insetBlockEnd),
        color: style.backgroundColor
      }
    })
  )
  for (const rail of rails) {
    expect(rail.color).not.toBe("rgba(0, 0, 0, 0)")
    const sharesRail = ({ x, radius }: RecordedOutlinePoint) => Math.abs(x - rail.x) < 0.25 && radius > 0
    const connectsTop = (point: RecordedOutlinePoint) => sharesRail(point) && Math.abs(point.y + point.radius - rail.top) < 0.25
    const connectsBottom = (point: RecordedOutlinePoint) => sharesRail(point) && Math.abs(point.y - point.radius - rail.bottom) < 0.25
    const contour = cards.find((points) => points.some(connectsTop) && points.some(connectsBottom))
    expect(contour).toBeDefined()
    const start = contour?.[0].start
    expect(start).toBeDefined()
    expect(Math.abs(start!.x - rail.x)).toBeLessThan(0.25)
    expect(Math.abs(start!.y - rail.top)).toBeLessThan(0.25)
  }
  await expect(page.locator("canvas[data-annotation-outline]")).toHaveCount(0)
  expect(await railColor()).not.toBe("rgba(0, 0, 0, 0)")
  await overlap.click()
  await expect(page.locator("canvas[data-annotation-outline]")).toBeVisible()
  expect(await railColor()).not.toBe("rgba(0, 0, 0, 0)")
  await expect(card.getByText("返回原文")).toHaveCount(0)
  await card.press("Enter")
  const [text] = await outlines(1, (points) => points.every(({ x }) => x < railLeft))
  expect(text.every(({ x }) => x < railLeft)).toBe(true)
  expect(await railColor()).not.toBe("rgba(0, 0, 0, 0)")
  await expect(overlap).toBeFocused()
})

test("sidenote outlines keep playing across repeated clicks and new targets", async ({ page }) => {
  const outlines = await recordAnnotationOutlines(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(article)
  const canvas = page.locator("canvas[data-annotation-outline]")
  const first = page.getByRole("button", { name: "阅读", exact: true })
  const overlap = page.getByRole("button", { name: "记录", exact: true })
  await first.click()
  await expect(canvas).toHaveAttribute("data-outlines-started", "1")
  const playback = (await canvas.elementHandle())!
  await overlap.click()
  await expect(canvas).toHaveAttribute("data-outlines-started", "2")
  await overlap.click()
  await first.click()
  await outlines(2)
  await expect(canvas).toHaveAttribute("data-outlines-started", "2")
  expect(await playback.evaluate((element) => element.isConnected)).toBe(true)
  await expect(canvas).toHaveCount(0)
  await overlap.click()
  await expect(canvas).toHaveAttribute("data-outlines-started", "2")
  await outlines(2)
})

test("the header stays in place when navigation adds a document scrollbar", async ({ page }) => {
  for (const width of [1000, 1440]) {
    await page.setViewportSize({ width, height: 800 })
    await page.goto("/posts/time-to-read/")
    const header = page.locator(".site-header")
    const before = (await header.boundingBox())!
    expect(await page.evaluate(() => document.documentElement.scrollHeight > innerHeight)).toBe(false)

    await header.getByRole("link", { name: "YinYang" }).click()
    await page.waitForURL(/\/$/u)
    await expect(page.getByRole("link", { name: "阅读与记录之间" })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollHeight > innerHeight)).toBe(true)
    const after = (await header.boundingBox())!
    expect(after.x).toBe(before.x)
    expect(after.width).toBe(before.width)
  }
})

test("article dividers have consistent spacing and the correction link appears below them", async ({ page }) => {
  const path = "ai-engineering-probabilistic-model-feedback-system"
  await page.goto("/posts/" + path + "/")
  const rule = page.locator(".reading hr").first()
  await expect(rule).toHaveCSS("border-top-width", "1px")
  await expect(rule).toHaveCSS("border-top-style", "solid")
  await expect(rule).toHaveCSS("margin-top", "16px")
  await expect(rule).toHaveCSS("margin-bottom", "16px")
  const repository = process.env.SITE_EDIT_REPOSITORY || process.env.GITHUB_REPOSITORY
  const branch = process.env.SITE_EDIT_BRANCH ?? "main"
  const edit = page.getByRole("link", { name: "有错误？欢迎提交 Pull Request" })
  if (repository) {
    const prefix = repository.replace(/^https:\/\/github\.com\//u, "").replace(/\/+$/u, "") + "/edit/" + branch + "/src/content/posts/"
    await expect(edit).toHaveAttribute("href", "https://github.com/" + prefix + path + "/index.md")
    expect((await edit.boundingBox())!.y).toBeGreaterThan((await rule.boundingBox())!.y)
  } else await expect(edit).toHaveCount(0)
})

test("Blog and Notes details expose edit, view, and copy actions", async ({ page }) => {
  const repository = process.env.SITE_EDIT_REPOSITORY || process.env.GITHUB_REPOSITORY
  for (const path of ["/posts/math-demo/", "/posts/reading/markdown/", "/notes/2026-08/006/", "/notes/2026-11/001/"]) {
    await page.goto(path)
    const actions = page.getByRole("group", { name: "原文操作" })
    const correction = page.getByRole("link", { name: "有错误？欢迎提交 Pull Request" })
    const edit = actions.getByRole("link", { name: "编辑原文" })
    if (repository) {
      await expect(edit).toHaveAttribute("href", /\/edit\/.+\/src\/content\/.+\.md$/u)
      await expect(correction).toHaveAttribute("href", (await edit.getAttribute("href"))!)
    } else {
      await expect(correction).toHaveCount(0)
      await expect(edit).toHaveCount(0)
    }
    await expect(actions.getByRole("link", { name: "查看原始 Markdown" })).toHaveAttribute("href", path.replace(/\/$/u, "") + ".md")
    await expect(actions.getByRole("button", { name: "复制正文 Markdown" })).toBeVisible()
  }
})

test("serves the original asset and lets a no-script reader open a sidenote", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 812 } })
  try {
    const page = await context.newPage()
    await page.goto(baseURL + article)
    await expect(page.getByRole("navigation", { name: "文章目录" })).toBeVisible()
    const note = page.locator('details[data-sidenote="1"]')
    await note.locator("summary").click()
    await expect(note.getByText("有些线索", { exact: false })).toBeVisible()
    expect((await context.request.get(baseURL + article.replace(/\/$/u, "") + ".md")).ok()).toBe(true)
    expect((await context.request.get(baseURL + article + "附件/阅读背景.png")).ok()).toBe(true)
    await expect(page.getByRole("heading", { name: "阅读与记录之间" })).toBeVisible()
  } finally {
    await context.close()
  }
})

test("the theme reveal updates reading colors and morphs its icon during the circular animation", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" })
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto("/posts/syntax-highlighting-test/")
  const button = page.getByRole("button", { name: /明暗模式/u })
  await button.press("Enter")
  await expect(page.locator("html")).toHaveAttribute("data-theme-mode", "light")
  await expect(button.locator(".appearance-morph-icon path")).toBeVisible()
  const result = await button.evaluate(async (element) => {
    if (!(element instanceof HTMLButtonElement)) throw new Error("Expected the theme button")
    const code = document.querySelector(".reading pre")!
    const prior = getComputedStyle(code).backgroundColor
    const path = element.querySelector(".appearance-morph-icon path")!
    const priorPath = path.getAttribute("d")
    element.click()
    const deadline = performance.now() + 1500
    while (performance.now() < deadline) {
      await new Promise(requestAnimationFrame)
      const animations = document.getAnimations()
      const reveal = animations.find((animation) => {
        const effect = animation.effect
        return effect instanceof KeyframeEffect && effect.pseudoElement === "::view-transition-new(root)" && effect.getKeyframes().some((frame) => frame.clipPath)
      })
      if (!reveal || reveal.playState !== "running" || path.getAttribute("d") === priorPath) continue
      const paintTransitions = animations.filter((animation) => {
        const target = animation.effect instanceof KeyframeEffect ? animation.effect.target : null
        return animation instanceof CSSTransition && /^(color|background-color)$/u.test(animation.transitionProperty) && Boolean(target?.closest(".reading, .toc-desktop"))
      })
      const iconLayer = getComputedStyle(element.ownerDocument.documentElement, "::view-transition-group(theme-toggle)")
      return { colorChanged: getComputedStyle(code).backgroundColor !== prior, paintTransitions: paintTransitions.length, iconLayer: iconLayer.zIndex }
    }
    throw new Error("The icon did not morph during the theme reveal")
  })
  expect(result).toEqual({ colorChanged: true, paintTransitions: 0, iconLayer: "3" })
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark")
  await expect(page.locator(".reading pre").first()).toHaveCSS("transition-duration", "0.3s")
})

test("cycles the single theme icon and shows a viewport-safe custom tooltip", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 })
  await page.emulateMedia({ colorScheme: "light" })
  await page.goto("/")
  const theme = page.getByRole("button", { name: /^明暗模式：/u })
  const tooltip = page.locator(".ui-tooltip")
  await theme.hover()
  await expect(tooltip).toBeVisible()
  await expect(tooltip).toContainText("跟随系统")
  await expect(theme).toHaveAccessibleDescription("切换为浅色")
  const bounds = (await tooltip.boundingBox())!
  expect(bounds.x).toBeGreaterThanOrEqual(0)
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(320)
  await tooltip.hover()
  expect(await tooltip.evaluate((element) => element.matches(":hover"))).toBe(true)
  await page.keyboard.press("Escape")
  await expect(tooltip).toBeHidden()
  for (const mode of ["浅色", "深色", "跟随系统"]) {
    await theme.click()
    await expect(theme).toHaveAccessibleName("明暗模式：" + mode)
    if (mode === "深色") {
      await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement, "::view-transition-new(root)").clipPath)).toMatch(/^circle\(/u)
      await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement, "::view-transition-new(root)").clipPath)).toBe("none")
    }
  }
})

test("page and TOC scrollbars stay visible when the system requests more contrast", async ({ page }) => {
  await page.emulateMedia({ contrast: "more" })
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(article)
  const bars = [page.locator("html"), page.getByRole("navigation", { name: "文章目录" }).locator("[data-toc-scroll]")]
  for (const bar of bars) {
    const colors = await bar.evaluate((element) => getComputedStyle(element).scrollbarColor)
    expect(colors).not.toMatch(/transparent|rgba\([^)]*, 0\)/u)
    expect(colors).not.toBe("auto")
  }
})

test("matches the source timeline proportions and reveals theme scrollbars on scroll", async ({ page }) => {
  await page.goto("/")
  const title = page.getByRole("link", { name: "阅读与记录之间" })
  await expect(title).toHaveCSS("font-size", "15px")
  await expect(page.getByRole("heading", { name: "2026" })).toHaveCSS("font-size", "18px")
  await page.setViewportSize({ width: 390, height: 480 })
  await expect(title).toHaveCSS("font-size", "14px")
  await title.click()
  await expect(page.locator(".reading")).toHaveCSS("font-size", "15px")
  await expect(page.locator(".reading h2").first()).toHaveCSS("line-height", "29.9px")
  await expect(page.locator(".reading pre")).toHaveCSS("scrollbar-width", "thin")
  await page.evaluate(() => window.scrollTo(0, 300))
  await expect(page.locator("html")).toHaveAttribute("data-scrollbar-visible", "")
  await expect(page.locator("html")).not.toHaveAttribute("data-scrollbar-visible", "", { timeout: 3000 })
})

test("timeline links keep blank space inert while primary touch targets stay tall", async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 800 }, hasTouch: true })
  try {
    await page.goto("/")
    const home = page.url()
    const title = page.getByRole("link", { name: "阅读与记录之间" })
    const blog = (await title.boundingBox())!
    expect(blog.height).toBeGreaterThanOrEqual(40)
    expect(blog.x + blog.width).toBeLessThan(345)
    await page.touchscreen.tap(345, blog.y + blog.height / 2)
    await expect(page).toHaveURL(home)
    await title.tap()
    await expect(page).toHaveURL(/\/posts\/reading\/markdown\/$/u)

    await page.goto("/notes/")
    const note = page
      .locator(".note-entry")
      .filter({ hasNot: page.getByRole("heading", { level: 3 }) })
      .first()
    const date = note.locator(".note-entry-time")
    await date.scrollIntoViewIfNeeded()
    const notes = (await date.boundingBox())!
    expect(notes.height).toBeGreaterThanOrEqual(40)
    expect(notes.x + notes.width).toBeLessThan(345)
    await page.touchscreen.tap(345, notes.y + notes.height / 2)
    await expect(page).toHaveURL(/\/notes\/$/u)
    const href = (await date.getAttribute("href"))!
    await date.tap()
    await expect(page).toHaveURL(new URL(href, page.url()).href)
  } finally {
    await page.close()
  }
})

test("code controls update in both directions and keep code visible", async ({ page }) => {
  await page.goto(article)
  const code = page.locator(".reading pre")
  for (const [enable, disable, attribute] of [
    ["显示行号", "隐藏行号", "data-line-numbers"],
    ["开启自动换行", "关闭自动换行", "data-wrap"]
  ]) {
    await page.getByRole("button", { name: enable }).click()
    await expect(code).toHaveAttribute(attribute, "")
    const control = page.getByRole("button", { name: disable })
    await expect(control).toHaveAttribute("aria-pressed", "true")
    await control.hover()
    await expect(page.locator(".ui-tooltip")).toHaveText(disable)
    await expect(code).toHaveCSS("opacity", "1")
    await control.click()
    await expect(page.getByRole("button", { name: enable })).toHaveAttribute("aria-pressed", "false")
    await expect(code).not.toHaveAttribute(attribute, "")
    await expect(code).toHaveCSS("opacity", "1")
  }
})

test("a keyboard reader can tab into and scroll a wide code block", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto("/posts/syntax-highlighting-test/")
  const pre = page.locator("pre").filter({ hasText: "This is a long plain text line" })
  const copy = page.locator("[data-code-block]").filter({ has: pre }).getByRole("button", { name: "复制代码" })
  await copy.focus()
  await page.keyboard.press("Tab")
  await expect(pre).toBeFocused()
  await page.keyboard.press("ArrowRight")
  await expect.poll(() => pre.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0)
})

test("a wide code block hints only at edges with more content", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 })
  await page.goto("/posts/syntax-highlighting-test/")
  const code = page.locator("pre").filter({ hasText: "This is a long plain text line" })
  const block = page.locator("[data-code-block]").filter({ has: code })
  await code.scrollIntoViewIfNeeded()
  const mask = () => code.evaluate((element) => getComputedStyle(element.parentElement!).maskImage)
  await expect.poll(mask).not.toBe("none")
  const atStart = await mask()
  await code.evaluate((element) => {
    element.scrollLeft = (element.scrollWidth - element.clientWidth) / 2
  })
  await expect.poll(mask).not.toBe(atStart)
  const midway = await mask()
  expect(midway).not.toBe("none")
  await code.evaluate((element) => {
    element.scrollLeft = element.scrollWidth
  })
  await expect.poll(mask).not.toBe(midway)
  const atEnd = await mask()
  expect(atEnd).not.toBe(atStart)
  expect(atEnd).not.toBe("none")
  await code.focus()
  await expect.poll(mask).toBe("none")
  await block.getByRole("button", { name: "开启自动换行" }).focus()
  await expect.poll(mask).toBe(atEnd)
  await page.keyboard.press("Enter")
  await expect.poll(mask).toBe("none")
})

test("code wrapping preserves source blank lines and only adds rows for long lines", async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 800 })
  await page.goto("/posts/syntax-highlighting-test/")
  const block = page
    .locator("[data-code-block]")
    .filter({ has: page.locator("pre[data-language=python]") })
    .first()
  const code = block.locator("pre")
  await block.getByRole("button", { name: "展开全部" }).click()
  const height = () => code.evaluate((element) => element.scrollHeight)
  const originalHeight = await height()
  await block.getByRole("button", { name: "开启自动换行" }).click()
  await expect.poll(height).toBe(originalHeight)
  await block.getByRole("button", { name: "显示行号" }).click()
  await expect.poll(height).toBe(originalHeight)

  await page.setViewportSize({ width: 390, height: 800 })
  await expect.poll(height).toBeGreaterThan(originalHeight)
  const layout = await code.evaluate((element) => {
    const rows = Array.from(element.querySelectorAll("code > .line"))
    const lineHeight = parseFloat(getComputedStyle(element).lineHeight)
    const blankRows = rows.filter((row) => !row.textContent?.trim())
    return {
      hasBlankRows: blankRows.length > 0,
      blanksStaySingle: blankRows.every((row) => Math.abs(row.getBoundingClientRect().height - lineHeight) < 1),
      hasGaps: rows.some((row, index) => index > 0 && row.getBoundingClientRect().top - rows[index - 1].getBoundingClientRect().bottom > 1),
      overflows: element.scrollWidth > element.clientWidth
    }
  })
  expect(layout).toEqual({ hasBlankRows: true, blanksStaySingle: true, hasGaps: false, overflows: false })
})

test("code line numbers reverse in flight and expanding code hides its scrollbar", async ({ page }) => {
  await page.goto(article)
  const numbers = page.getByRole("button", { name: "显示行号" })
  await expect(numbers).toBeVisible()
  const result = await page.locator("[data-code-block]").evaluate(async (block) => {
    const gutter = block.querySelector(".line")!
    const button = block.querySelector<HTMLButtonElement>('[aria-label="显示行号"]')!
    const readWidth = () => parseFloat(getComputedStyle(gutter, "::before").width)
    button.click()
    let transition: Animation | undefined
    for (let i = 0; i < 8 && !transition; i++) {
      await new Promise(requestAnimationFrame)
      transition = gutter.getAnimations({ subtree: true }).find((animation) => animation instanceof CSSTransition && animation.transitionProperty === "width")
    }
    if (!transition) throw new Error("Missing gutter width transition")
    transition.pause()
    transition.currentTime = 60
    const midway = readWidth()
    button.click()
    await new Promise(requestAnimationFrame)
    const afterReverse = readWidth()
    return { midway, afterReverse }
  })
  expect(result.midway).toBeGreaterThan(0)
  expect(result.afterReverse).toBeGreaterThan(0)
  expect(result.afterReverse).toBeLessThanOrEqual(result.midway + 1)
  await expect(numbers).toHaveAttribute("aria-pressed", "false")
  await expect
    .poll(() =>
      page
        .locator("pre .line")
        .first()
        .evaluate((line) => getComputedStyle(line, "::before").width)
    )
    .toBe("0px")
  const expand = page.getByRole("button", { name: "展开全部" })
  await expand.hover()
  await expect(expand).toHaveCSS("background-color", "rgba(0, 0, 0, 0)")
  await expand.click()
  const code = page.locator(".reading pre")
  await expect(code).toHaveCSS("scrollbar-width", "none")
  await expect(code).toHaveCSS("scrollbar-width", "thin")
})

test("code fold travels with eased motion in both directions", async ({ page }) => {
  await page.goto(article)
  const block = page.locator("[data-code-block]")

  for (const name of [/^展开全部/u, /^收起代码$/u]) {
    const button = block.getByRole("button", { name })
    const samples = await button.evaluate((element) => {
      if (!(element instanceof HTMLButtonElement)) throw new Error("Expected a fold button")
      const block = element.closest("[data-code-block]")!
      const position = () => element.getBoundingClientRect().top - block.getBoundingClientRect().top
      const before = position()
      element.click()
      const animations = block.getAnimations({ subtree: true }).filter(({ id }) => id === "code-motion")
      const samples = [0, 0.25, 0.5, 0.75, 1].map((progress) => {
        for (const animation of animations) {
          animation.pause()
          animation.currentTime = Number(animation.effect?.getComputedTiming().activeDuration) * progress
        }
        return position()
      })
      for (const animation of animations) animation.finish()
      return { before, samples }
    })

    expect(Math.abs(samples.samples[0] - samples.before)).toBeLessThan(1)
    const steps = samples.samples.slice(1).map((position, index) => Math.abs(position - samples.samples[index]))
    expect(steps[1]).toBeGreaterThan(steps[0])
    expect(steps[2]).toBeGreaterThan(steps[3])
  }
})

test("the missing local image keeps a full-width placeholder when external scripts fail", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 820 })
  await page.route("**/*", (route) => (route.request().resourceType() === "script" ? route.abort() : route.fallback()))
  let release!: () => void
  const pending = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route("**/does-not-exist.png", async (route) => {
    await pending
    await route.fulfill({ status: 404, body: "" })
  })
  const article = page.locator(".reading")
  const image = page.getByAltText("本地不存在的图片", { exact: true })
  const frame = article.locator(".loading-image-frame").filter({ has: image })
  let before: { width: number; height: number } | null = null
  try {
    await page.goto("/posts/test-image-fail/", { waitUntil: "domcontentloaded" })
    await expect(frame).toBeVisible()
    await expect(image).toHaveCSS("visibility", "hidden")
    before = await frame.boundingBox()
    expect(before?.width).toBe((await article.boundingBox())?.width)
    await expect(frame).toHaveCSS("height", "112px")
  } finally {
    release()
  }
  const retry = frame.getByRole("button", { name: "点击重试" })
  await expect(retry).toBeVisible()
  await expect(image).toBeHidden()
  const after = await frame.boundingBox()
  expect(after?.width).toBe(before?.width)
  expect(after?.height).toBe(before?.height)
  await retry.press("Enter")
  await expect(retry).toBeVisible()
  await expect(retry).toBeFocused()
})

test("a pending remote image keeps its placeholder into a failed request and supports retry", async ({ page }) => {
  let release!: () => void
  const pending = new Promise<void>((resolve) => {
    release = resolve
  })
  let retried = false
  await page.route("https://invalid.example.com/not-found.png*", async (route) => {
    if (new URL(route.request().url()).searchParams.has("retry")) {
      retried = true
      const image = await page.request.get("/logo.png")
      await route.fulfill({ response: image })
    } else {
      await pending
      await route.fulfill({ status: 404, body: "" })
    }
  })
  await page.goto("/posts/test-image-fail/", { waitUntil: "domcontentloaded" })
  const failedStrip = page.locator(".loading-image-frame").filter({ has: page.getByAltText("窄幅加载失败的图片") })
  const stripRetry = failedStrip.getByRole("button", { name: "点击重试" })
  await expect(stripRetry).toBeVisible()
  expect(await stripRetry.evaluate((button) => button.scrollHeight <= button.clientHeight)).toBe(true)
  const image = page.getByAltText("远程加载失败的图片")
  const frame = page.locator(".loading-image-frame").filter({ has: image })
  try {
    await frame.scrollIntoViewIfNeeded()
    await expect(image).toHaveCSS("opacity", "0")
    const { height, width } = (await frame.boundingBox())!
    expect(height).toBeGreaterThan(100)
    expect(width).toBeGreaterThan(250)
  } finally {
    release()
  }
  const retry = frame.getByRole("button", { name: "点击重试" })
  await expect(retry).toBeVisible()
  await expect(retry.locator("svg")).toBeVisible()
  await expect(image).toBeHidden()
  await expect(frame.getByRole("link", { name: "远程加载失败的图片" })).toHaveAttribute("href", "/notes/")
  await retry.click()
  await expect.poll(() => retried).toBe(true)
  await expect(retry).toBeHidden()
  await expect(image).toBeVisible()
  await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBeGreaterThan(0)
  await expect(frame.getByRole("link")).toHaveAttribute("href", "/notes/")
  await expect(page).toHaveURL(/\/posts\/test-image-fail\/$/u)
})

test("positions appearance menus and tooltips within the viewport", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto("/")
  const button = page.getByRole("button", { name: "选择主题色" })
  await button.hover()
  const tooltip = page.locator(".ui-tooltip")
  await expect(tooltip).toBeVisible()
  const anchor = (await button.boundingBox())!
  await expect(async () => {
    const tip = (await tooltip.boundingBox())!
    expect(Math.abs(tip.y - (anchor.y + anchor.height) - 4)).toBeLessThan(1)
    expect(tip.x).toBeGreaterThanOrEqual(8)
    expect(tip.x + tip.width).toBeLessThanOrEqual(312)
  }).toPass({ timeout: 2000 })
  await button.click()
  const menu = page.getByRole("group", { name: "主题色" })
  await expect(menu).toBeVisible()
  await expect(async () => {
    const panel = (await menu.boundingBox())!
    expect(Math.abs(panel.y - (anchor.y + anchor.height) - 6)).toBeLessThan(1)
    expect(panel.x + panel.width).toBeLessThanOrEqual(312)
  }).toPass({ timeout: 2000 })
})

test("the palette menu fits in a short landscape viewport", async ({ page }) => {
  await page.setViewportSize({ width: 667, height: 200 })
  await page.goto("/")
  await page.getByRole("button", { name: "选择主题色" }).click()
  const menu = page.getByRole("group", { name: "主题色" })
  await expect(async () => {
    const panel = (await menu.boundingBox())!
    expect(panel.y).toBeGreaterThanOrEqual(0)
    expect(panel.y + panel.height).toBeLessThanOrEqual(200)
  }).toPass({ timeout: 2000 })
})

test("copies a rendered table with its alignment", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"])
  await page.goto("/posts/markdown-table-demo/")
  const wrapper = page.locator(".table-frame").filter({ hasText: "默认居左" })
  const cells = wrapper.locator("tbody tr").first().locator("td")
  await expect(cells.nth(1)).toHaveCSS("text-align", "center")
  await expect(cells.nth(2)).toHaveCSS("text-align", "right")
  const copy = wrapper.getByRole("button", { name: "复制 Markdown 表格" })
  await expect(copy).toHaveCSS("pointer-events", "none")
  await copy.focus()
  await page.keyboard.press("Shift+Tab")
  await expect(wrapper.locator(".table-scroll")).not.toBeFocused()
  await copy.blur()
  await cells.first().hover()
  await expect(copy).toHaveCSS("pointer-events", "auto")
  const tableBounds = (await wrapper.locator("table").boundingBox())!
  const copyBounds = (await copy.boundingBox())!
  expect(tableBounds.x + tableBounds.width - copyBounds.x - copyBounds.width).toBeCloseTo(8, 0)
  expect(copyBounds.y - tableBounds.y).toBeCloseTo(4, 0)
  await copy.click()
  const copied = await page.evaluate(() => navigator.clipboard.readText())
  expect(copied).toMatch(/\| :-+ \| :-+: \| -+: \|/u)
  expect(copied).toContain("| 默认居左 | 居中显示 | 数字右对齐 |")
  const codeTable = page.locator(".table-frame").filter({ hasText: "2 + 3" })
  await codeTable.getByText("2 + 3", { exact: true }).hover()
  await codeTable.getByRole("button", { name: "复制 Markdown 表格" }).click()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("`2 + 3`")
})

test("wide tables scroll within the article and keep touch copy accessible", async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 320, height: 720 }, hasTouch: true, isMobile: true, permissions: ["clipboard-read", "clipboard-write"] })
  await page.goto("/posts/markdown-table-demo/")
  const frame = page.locator(".table-frame").filter({ hasText: "平均时间复杂度" })
  const table = frame.locator(".table-scroll")
  await frame.scrollIntoViewIfNeeded()
  const top = await page.evaluate(() => scrollY)
  await frame.locator("td").first().tap()
  await table.evaluate((el) => (el.scrollLeft = 32))
  expect(await table.evaluate((el) => el.scrollLeft)).toBe(32)
  const copy = frame.getByRole("button", { name: "复制 Markdown 表格" })
  const bounds = (await frame.locator("thead").boundingBox())!
  expect((await copy.boundingBox())!.y).toBeLessThan(bounds.y + bounds.height)
  await copy.tap()
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain("平均时间复杂度")
  expect(await table.evaluate((el) => el.scrollLeft)).toBe(32)
  expect(await page.evaluate(() => scrollY)).toBe(top)
  await page.close()
})

test("scrolls a narrow wide table using the keyboard before reaching its copy button", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 })
  await page.goto("/posts/csapp/2-representation-and-processing-of-information/")
  const table = page.getByRole("region", { name: "可横向滚动的表格" }).first()
  const copy = page.locator(".table-frame").filter({ has: table }).getByRole("button", { name: "复制 Markdown 表格" })
  await copy.focus()
  const copyBeforeScroll = (await copy.boundingBox())!
  await page.keyboard.press("Shift+Tab")
  await expect(table).toBeFocused()
  for (let step = 0; step < 8; step++) await page.keyboard.press("ArrowRight")
  await expect.poll(() => table.evaluate((element) => Math.abs(element.scrollWidth - element.clientWidth - element.scrollLeft))).toBeLessThan(2)
  await page.keyboard.press("Tab")
  await expect(copy).toBeFocused()
  expect((await copy.boundingBox())!.x).toBeCloseTo(copyBeforeScroll.x, 0)
})

test("reflows long inline math at 200 percent text size on a narrow screen", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 })
  for (const path of ["/posts/math-demo/", "/posts/csapp/2-representation-and-processing-of-information/"]) {
    await page.goto(path)
    await page.addStyleTag({ content: "html { font-size: 200% !important }" })
    await expect(page.locator(".reading .katex").first()).toBeVisible()
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  }
})

test("reveals a browser text match below the visible lines of folded code", async ({ page }) => {
  const fragment = "#:~:text=" + encodeURIComponent("const next = { ...record, notes }")
  await page.goto("/")
  await page.locator("main").evaluate((main, href) => {
    const link = document.createElement("a")
    link.href = href
    link.textContent = "查看代码匹配"
    link.setAttribute("data-astro-reload", "")
    main.prepend(link)
  }, article + fragment)
  await page.getByRole("link", { name: "查看代码匹配" }).click()
  const block = page.locator("[data-code-block]").filter({ hasText: "const next = { ...record, notes }" })
  await expect(block.getByRole("button", { name: "收起代码" })).toHaveAttribute("aria-expanded", "true")
  await expect(block.getByText("const next = { ...record, notes }", { exact: true })).toBeInViewport()
})

test("reveals a browser text match in a closed mobile sidenote", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 })
  const text = "有些线索值得在阅读时保留在正文旁边。"
  await page.goto("/")
  await page.locator("main").evaluate(
    (main, href) => {
      const link = document.createElement("a")
      link.href = href
      link.textContent = "查看旁注匹配"
      link.setAttribute("data-astro-reload", "")
      main.prepend(link)
    },
    article + "#:~:text=" + encodeURIComponent(text)
  )
  await page.getByRole("link", { name: "查看旁注匹配" }).click()
  await expect(page.locator("details[data-sidenote]").getByText(text, { exact: true })).toBeInViewport()
})

test("keeps a browser text match visible when mobile sidenotes enhance asynchronously", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 })
  const text = "有些线索值得在阅读时保留在正文旁边。"
  await page.route(/\/reader\.[^/]+\.js$/u, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 350))
    await route.continue()
  })
  await page.goto("/")
  await page.locator("main").evaluate(
    (main, href) => {
      const link = document.createElement("a")
      link.href = href
      link.textContent = "查看慢加载旁注匹配"
      link.setAttribute("data-astro-reload", "")
      main.prepend(link)
    },
    article + "#:~:text=" + encodeURIComponent(text)
  )
  await page.getByRole("link", { name: "查看慢加载旁注匹配" }).click()
  await expect(page.locator("[data-has-sidenotes][data-enhanced]")).toBeVisible()
  const matched = page.locator("details[data-sidenote]").filter({ hasText: text })
  await expect(matched.getByText(text, { exact: true })).toBeInViewport()
  await matched.locator("summary").click()
  await expect(matched).toHaveAttribute("hidden", "until-found")
})

test("terminal accepts home directory aliases and reports missing directories", async ({ page, baseURL }) => {
  for (const command of [" cd ", "cd  ~", "cd ~/", "cd /"]) {
    await page.goto("/missing-terminal/?scene=terminal")
    const terminal = page.getByRole("textbox", { name: /^终端命令/u })
    await terminal.fill(command)
    await terminal.press("Enter")
    await expect(page).toHaveURL(new URL("/", baseURL).href)
  }
  await page.goto("/missing-terminal/?scene=terminal")
  const terminal = page.getByRole("textbox", { name: /^终端命令/u })
  await terminal.fill("pwd")
  await terminal.press("Enter")
  await expect(page.getByRole("log").getByText("/", { exact: true })).toBeVisible()
  await terminal.fill("cd unknown")
  await terminal.press("Enter")
  await expect(page.getByRole("log")).toContainText("unknown")
  await expect(page).toHaveURL(/missing-terminal/u)
})
