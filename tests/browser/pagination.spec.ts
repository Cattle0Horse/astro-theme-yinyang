import { expect, test, type Page } from "@playwright/test"
import { waitForPageEntrance } from "./page-entrance"

const tag = "/notes/tags/" + encodeURIComponent("分页示例") + "/"

async function holdMonth(page: Page, month: string) {
  const { promise, resolve } = Promise.withResolvers<void>()
  await page.route("**/notes/" + month + "/", async (route) => {
    await promise
    await route.continue()
  })
  return resolve
}

test("Notes tags still paginate independently of the month archive", async ({ page }) => {
  await page.goto(tag)
  const pages = page.getByRole("navigation", { name: "分页" })
  const next = pages.getByRole("link", { name: "下一页" })
  await expect(next).toHaveAttribute("href", tag + "page/2/")
  await next.click()
  const previous = pages.getByRole("link", { name: "上一页" })
  await expect(previous).toHaveAttribute("href", tag)
  await expect(page.locator(".note-entry").first()).toBeVisible()
  await waitForPageEntrance(page)
  await previous.click()
  await expect(next).toHaveAttribute("href", tag + "page/2/")
})

test("Notes list and tag entries follow the detail page's title, date, tags and body order", async ({ page }) => {
  for (const path of ["/notes/", tag]) {
    await page.goto(path)
    const note = page.locator(".note-entry").first()
    const firstLink = note.getByRole("link").first()
    await expect(firstLink).toHaveText(await note.getByRole("heading", { level: 3 }).innerText())
    const title = (await note.locator(".entry-name").boundingBox())!
    const time = (await note.locator(".note-entry-time").boundingBox())!
    expect(title.y + title.height).toBeLessThanOrEqual(time.y)
    const tags = (await note.locator(".tag-link").first().boundingBox())!
    const body = (await note.locator(".reading").boundingBox())!
    expect(tags.y + tags.height).toBeLessThanOrEqual(body.y)
  }
})

test("embedded headings stay below the note title regardless of position or reader size", async ({ page }) => {
  await page.goto("/notes/")
  const note = page.locator('[data-entry-preview="/notes/2026-11/002/"]')
  const levels = await note.evaluate((entry) => {
    const body = entry.querySelector(".reading")!
    const title = entry.querySelector(".note-entry-title")!
    const first = body.querySelector("h2")!
    const headings = ["h1", "h2", "h3", "h4", "h5", "h6"].map((tag) => document.createElement(tag))
    body.append(...headings)
    const size = (node: Element) => parseFloat(getComputedStyle(node).fontSize)
    return [14, 15, 16, 17, 18].map((step) => {
      document.documentElement.dataset.fontSize = String(step)
      return { title: size(title), first: size(first), headings: headings.map(size) }
    })
  })
  for (const { title, first, headings } of levels) {
    expect(first).toBe(headings[1])
    let previous = title
    for (const size of headings) {
      expect(size).toBeLessThan(previous)
      previous = size
    }
  }
})

test("month links skip empty months and work without scripts", async ({ browser, baseURL }) => {
  const page = await browser.newPage({ baseURL, javaScriptEnabled: false })
  try {
    await page.goto(tag + "page/1/")
    await expect(page).toHaveURL((url) => url.pathname === tag)
    await page.goto("/notes/2026-08/")
    await expect(page.locator("html")).toHaveCSS("overscroll-behavior-y", "auto")
    await expect(page.locator(".note-month")).toHaveCount(1)
    await expect(page.locator(".journal-day").first().locator(".note-entry")).toHaveCount(3)
    await expect(page.getByText("一句话也算写作。先留下，再回头。")).toBeVisible()
    await expect(page.getByRole("link", { name: "较新的月份" })).toHaveAttribute("href", "/notes/2026-10/")
    await page.getByRole("link", { name: "更早的月份" }).click()
    await expect(page).toHaveURL(/\/notes\/2026-07\/$/u)
    await expect(page.locator(".note-entry")).toHaveCount(11)
  } finally {
    await page.close()
  }
})

test("adding newer entries keeps the visible note anchored, including after returning from its detail", async ({ page }) => {
  const release = await holdMonth(page, "2026-10")
  await page.goto("/notes/2026-08/")
  const august = page.locator('[data-month="2026-08"]')
  const first = august.locator(".note-entry").first()
  const top = () => first.evaluate((el) => el.getBoundingClientRect().top)
  await expect(page.getByRole("slider")).toHaveAttribute("aria-valuetext", "2026 年 08 月")
  const y = await top()
  release()
  await expect(page.locator('[data-month="2026-10"]')).toHaveCount(1)
  await expect.poll(async () => Math.abs((await top()) - y)).toBeLessThan(2)
  const note = august.locator('.note-entry[data-entry-preview="/notes/2026-08/002/"]')
  const location = () => note.evaluate((el) => el.getBoundingClientRect().top)
  await page.mouse.wheel(0, 200)
  await expect.poll(location).toBeLessThan(300)
  const before = await location()
  await note.locator(".entry-name").click()
  await expect(page).toHaveURL(/\/notes\/2026-08\/002\/$/u)
  await waitForPageEntrance(page)
  await page.goBack()
  await expect(page).toHaveURL(/\/notes\/2026-08\/$/u)
  await expect.poll(async () => Math.abs((await location()) - before)).toBeLessThan(2)
})

test("returning with a slow visible month keeps the same line while both neighbors load", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 840 })
  await page.goto("/notes/2026-08/")
  const newer = page.locator('[data-month="2026-10"]')
  const older = page.locator('[data-month="2026-07"]')
  const link = page.getByRole("link", { name: "两种写作速度" })
  await expect(newer).toHaveCount(1)
  await link.evaluate((node) => window.scrollBy(0, node.getBoundingClientRect().top - 290))
  await expect(older).toBeInViewport()
  await waitForPageEntrance(page)
  const top = (await link.boundingBox())!.y
  await link.click()
  await expect(page.locator(".article-title")).toHaveText("两种写作速度")
  await waitForPageEntrance(page)
  let requests = 0
  page.on("request", (request) => {
    if (request.url().endsWith("/notes/2026-07/")) requests++
  })
  const release = await holdMonth(page, "2026-07")
  try {
    await page.goBack()
    await expect(newer).toHaveCount(1)
    await expect(link).toBeInViewport()
    expect(Math.abs((await link.boundingBox())!.y - top)).toBeLessThan(2)
  } finally {
    release()
  }
  await expect(older).toBeInViewport()
  await waitForPageEntrance(page)
  expect(Math.abs((await link.boundingBox())!.y - top)).toBeLessThan(2)
  expect(requests).toBe(1)
})

test("individual quick views drive the month state and survive hiding the month", async ({ page }) => {
  await page.goto("/notes/2026-08/")
  const month = page.locator('[data-month="2026-08"]')
  const toggle = month.locator(".month-view")
  const note = month.locator(".note-entry").first()
  const single = month.locator(".note-entry").nth(2)
  await expect(single.locator(".entry-toggle")).toBeHidden()
  await note.locator(".entry-toggle").click()
  await page.mouse.move(0, 0)
  await expect(toggle).toHaveAttribute("aria-pressed", "mixed")
  await expect(note.locator(".reading")).toBeHidden()
  await note.locator(".entry-toggle").hover()
  await expect(note.locator(".reading")).toBeVisible()
  await expect(toggle).toHaveAttribute("aria-pressed", "mixed")
  await page.mouse.move(0, 0)
  await expect(note.locator(".reading")).toBeHidden()
  await month.locator(".one-month").click()
  await expect(note).toBeHidden()
  await month.locator(".one-month").click()
  await expect(toggle).toHaveAttribute("aria-pressed", "mixed")
  await toggle.click()
  await expect(toggle).toHaveAttribute("aria-pressed", "false")
  await toggle.click()
  await expect(toggle).toHaveAttribute("aria-pressed", "true")
  await expect(single.locator(".reading")).toBeVisible()
})

test("the month, controls and title keep their first layout while scripts and fonts load", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 840 })
  const scripts = Promise.withResolvers<void>()
  const fonts = Promise.withResolvers<void>()
  await page.route("**/*.js", async (route) => {
    await scripts.promise
    await route.continue()
  })
  await page.route("**/*.woff2", async (route) => {
    await fonts.promise
    await route.continue()
  })
  const october = page.locator('[data-month="2026-10"]')
  const title = october.locator(".note-entry-title").first()
  const grip = page.locator(".month-grip")
  const slider = page.getByRole("slider")
  try {
    await page.goto("/notes/2026-10/", { waitUntil: "commit" })
    await expect(grip).toHaveText("10月")
    await expect(page.locator(".month-rail")).toHaveCSS("opacity", "1")
    await expect(slider).toBeDisabled()
    await expect(slider).toHaveAttribute("aria-valuetext", "2026 年 10 月")
    await expect(october.locator(".entry-toggle").first()).toBeVisible()
    const position = (await grip.boundingBox())!
    const before = (await title.boundingBox())!
    const toggle = (await october.locator(".entry-toggle").first().boundingBox())!
    expect(toggle.y).toBeCloseTo(before.y, 0)
    expect(before.x + before.width).toBeLessThanOrEqual(toggle.x)
    scripts.resolve()
    await expect(slider).toBeEnabled()
    await expect(page.locator('[data-month="2026-11"]')).toHaveCount(1)
    fonts.resolve()
    await page.evaluate(() => document.fonts.ready)
    await waitForPageEntrance(page)
    expect(await grip.boundingBox()).toEqual(position)
    const after = (await title.boundingBox())!
    expect(after.height).toBe(before.height)
    expect(Math.abs(after.y - before.y)).toBeLessThan(2)
  } finally {
    scripts.resolve()
    fonts.resolve()
  }
})

test("month prefetch stays silent until requested and uses the global navigation indicator", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const release = await holdMonth(page, "2026-08")
  const notice = page.getByRole("status", { includeHidden: true }).filter({ hasText: "正在加载" })
  const started = page.waitForRequest("**/notes/2026-08/")
  try {
    await page.goto("/notes/2026-10/")
    await started
    await waitForPageEntrance(page)
    await expect(notice).toBeHidden()
    await page.getByRole("link", { name: /更早的月份/u }).click()
    await expect(notice).toBeVisible()
    await expect(page.locator(".month-messages")).toBeEmpty()
    await page.getByRole("link", { name: /较新的月份/u }).click()
    await expect(notice).toBeHidden()
    await expect(page.getByRole("slider")).toHaveAttribute("aria-valuetext", "2026 年 10 月")
  } finally {
    release()
  }
})

test("the month rail fades in with its ticks already in place", async ({ page }) => {
  await page.goto("/")
  await waitForPageEntrance(page)
  const [frames] = await Promise.all([
    page.evaluate(async () => {
      let rail: HTMLElement | null = null
      while (!rail) {
        await new Promise(requestAnimationFrame)
        rail = document.querySelector<HTMLElement>(".month-rail")
      }
      const ticks = rail.querySelectorAll(".month-axis i").length
      const opacity = () => Number(getComputedStyle(rail).opacity)
      const first = opacity()
      let next = first
      while (next === first && rail.getAnimations().length) {
        await new Promise(requestAnimationFrame)
        next = opacity()
      }
      return { first, next, ticks }
    }),
    page.locator('.header-desktop a[href="/notes/"]').click()
  ])
  expect(frames.ticks).toBeGreaterThan(1)
  expect(frames.first).toBeLessThan(frames.next)
  expect(frames.next).toBeLessThan(1)
  await expect(page.locator(".month-rail")).toHaveCSS("opacity", "1")
})

test("the header stays in place and dragging previews one month without moving content", async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 800 })
  await page.goto("/")
  await waitForPageEntrance(page)
  const bounds = () => page.locator(".site-header").boundingBox()
  const header = await bounds()
  await page.locator('.header-desktop a[href="/notes/"]').click()
  await expect(page.getByRole("slider")).toBeVisible()
  await waitForPageEntrance(page)
  expect(await bounds()).toEqual(header)
  const title = page.locator(".section-title")
  for (const width of [390, 960, 1440]) {
    await page.setViewportSize({ width, height: 800 })
    const x = (await title.boundingBox())!.x
    for (const selector of [".site-header", ".one-month span", ".day-mark .number"]) {
      expect((await page.locator(selector).first().boundingBox())!.x).toBeCloseTo(x, 0)
    }
  }
  const grip = page.locator(".month-grip")
  const start = (await grip.boundingBox())!
  const track = (await page.locator(".month-track").boundingBox())!
  const x = start.x + start.width / 2
  await page.mouse.move(x, start.y + start.height / 2)
  await page.mouse.down()
  await page.mouse.move(x, track.y + track.height + 36, { steps: 8 })
  await expect(grip).toHaveText("7月")
  await expect(page.locator(".month-track output")).toHaveText("2026 / 07")
  expect((await grip.boundingBox())!.width).toEqual(start.width)
  await expect.poll(() => grip.evaluate((element) => parseFloat(element.style.getPropertyValue("--drag-end")) || 0)).toBeLessThan(0)
  await expect(page).toHaveURL(/\/notes\/$/u)
  expect(await page.evaluate(() => scrollY)).toBe(0)
  await page.mouse.up()
  await expect.poll(() => grip.evaluate((element) => element.style.getPropertyValue("--drag-end"))).toBe("")
  await expect(page).toHaveURL(/\/notes\/2026-07\/$/u)
  await expect(page.locator('[data-month="2026-07"] .note-entry').first()).toBeInViewport()
  await page.goBack()
  await expect(page).toHaveURL(/\/notes\/$/u)
  await expect(page.locator(".site-name")).toBeInViewport()
})

test("a failed month can be retried without replacing the reading page", async ({ page }) => {
  await page.route("**/notes/2026-10/", (route) => route.abort(), { times: 1 })
  await page.goto("/notes/2026-08/")
  const day = page.locator("#day-2026-08-31")
  const retry = page.getByRole("button", { name: "重试" })
  await expect(retry).toBeVisible()
  await page.evaluate(() => window.scrollTo(0, 0))
  await expect(page.locator("html")).toHaveCSS("overscroll-behavior-y", "contain")
  await expect(day).toBeInViewport()
  await retry.click()
  await expect(page.locator("#day-2026-10-13")).toHaveCount(1)
  await expect(day).toBeInViewport()
  await expect(retry).toHaveCount(0)
})

test("pulling toward a newer month only enables refresh on a fresh gesture at the real top", async ({ browser, baseURL }) => {
  const page = await browser.newPage({ baseURL, viewport: { width: 390, height: 840 }, hasTouch: true, isMobile: true })
  const release = await holdMonth(page, "2026-11")
  try {
    const input = await page.context().newCDPSession(page)
    const root = page.locator("html")
    const october = page.locator('[data-month="2026-10"]')
    const pull = async () => {
      await input.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 168, y: 200 }] })
      for (const y of [250, 325, 415, 520]) {
        await input.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: 168, y }] })
      }
      await expect.poll(() => page.evaluate(() => scrollY)).toBe(0)
    }
    const lift = () => input.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] })

    await page.goto("/notes/2026-10/")
    await pull()
    await expect(page.getByRole("status").filter({ hasText: "正在加载" })).toBeVisible()
    await lift()
    await expect(root).toHaveCSS("overscroll-behavior-y", "contain")
    await expect(root).toHaveCSS("overscroll-behavior-x", "auto")
    const y = (await october.boundingBox())!.y
    await pull()
    release()
    await expect(page.locator('[data-month="2026-11"]')).toHaveCount(1)
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0)
    await expect(root).toHaveCSS("overscroll-behavior-y", "contain")
    expect(Math.abs((await october.boundingBox())!.y - y)).toBeLessThan(2)
    // Cancel this drag so its momentum cannot carry the next gesture to the top.
    await input.send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] })

    await page.evaluate(() => window.scrollTo(0, 140))
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(140)
    await pull()
    await expect(root).toHaveCSS("overscroll-behavior-y", "contain")
    await lift()
    await expect(root).toHaveCSS("overscroll-behavior-y", "auto")
  } finally {
    release()
    await page.close()
  }
})

test("a direct tap changes months without flashing the drag preview", async ({ browser, baseURL }) => {
  const page = await browser.newPage({ baseURL, viewport: { width: 390, height: 820 }, hasTouch: true, isMobile: true })
  try {
    await page.goto("/notes/2026-08/")
    const track = page.locator(".month-track")
    const hint = track.locator("output")
    const bounds = (await track.boundingBox())!
    await expect(page.locator(".month-rail a:visible")).toHaveCount(0)
    await page.touchscreen.tap(bounds.x + bounds.width / 2, bounds.y + bounds.height / 3)
    await expect(page).toHaveURL(/\/notes\/2026-10\/$/u)
    await expect(page.getByRole("slider")).toHaveAttribute("aria-valuetext", "2026 年 10 月")
    await expect(hint).toBeEmpty()
  } finally {
    await page.close()
  }
})

test("tapping or dragging the month rail on touch dismisses open header menus", async ({ browser, baseURL }) => {
  const page = await browser.newPage({ baseURL, viewport: { width: 390, height: 820 }, hasTouch: true, isMobile: true })
  try {
    await page.goto("/notes/2026-08/")
    const menu = page.locator(".header-menu")
    const summary = menu.locator("> summary")
    const track = page.locator(".month-track")
    const bounds = (await track.boundingBox())!
    const x = bounds.x + bounds.width / 2

    await summary.tap()
    await expect(menu).toHaveAttribute("open", "")
    await page.touchscreen.tap(x, bounds.y + bounds.height / 3)
    await expect(menu).not.toHaveAttribute("open", "")
    await expect(page).toHaveURL(/\/notes\/2026-10\/$/u)

    await summary.tap()
    await expect(menu).toHaveAttribute("open", "")
    const input = await page.context().newCDPSession(page)
    await input.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y: bounds.y + bounds.height / 2 }] })
    await expect(menu).not.toHaveAttribute("open", "")
    await input.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: bounds.y + bounds.height - 8 }] })
    await input.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] })

    const paletteButton = page.getByRole("button", { name: "选择主题色" })
    const paletteMenu = page.locator("#palette-menu")
    await paletteButton.tap()
    await expect(paletteMenu).toBeVisible()
    await page.touchscreen.tap(x, bounds.y + bounds.height / 3)
    await expect(paletteMenu).toBeHidden()

    await paletteButton.tap()
    await expect(paletteMenu).toBeVisible()
    await paletteButton.tap()
    await expect(paletteMenu).toBeHidden()
  } finally {
    await page.close()
  }
})

test("scrolling both ways remounts reading features without retaining the entire archive", async ({ page }) => {
  await page.goto("/notes/2026-07/")
  const slider = page.getByRole("slider")
  await expect(slider).toHaveAttribute("aria-valuetext", "2026 年 07 月")
  // Focus must not pin the first month and all intervening Notes indefinitely.
  await page.locator('[data-month="2026-07"] .one-month').focus()
  const length = await page.evaluate(() => history.length)
  for (const month of ["08", "10", "11", "10", "08", "07"]) {
    const section = page.locator('[data-month="2026-' + month + '"]')
    await expect(section).toHaveCount(1)
    await section.evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().top))
    await expect(slider).toHaveAttribute("aria-valuetext", "2026 年 " + month + " 月")
    await expect(page).toHaveURL((url) => url.pathname === "/notes/2026-" + month + "/")
    if (month === "11") {
      await expect(section.locator("[data-has-sidenotes][data-enhanced]")).toHaveCount(1)
      await expect(page.locator('[data-month="2026-07"]')).toHaveCount(0)
    }
  }
  await expect(page.locator('[data-month="2026-11"]')).toHaveCount(0)
  expect(await page.evaluate(() => history.length)).toBe(length)
})

test("going forward to a settled month keeps brief choices in the neighboring month", async ({ page }) => {
  await page.goto("/notes/2026-08/")
  const mode = page.locator('[data-month="2026-08"] .month-view')
  const july = page.locator('[data-month="2026-07"]')
  await expect(july).toHaveCount(1)
  await waitForPageEntrance(page)
  // Locator clicks can scroll the sticky month heading to the viewport center,
  // changing the active month before the first step.
  const { x, y, width, height } = (await mode.boundingBox())!
  await page.mouse.click(x + width / 2, y + height / 2)
  await expect(mode).toHaveAttribute("aria-pressed", "true")
  await waitForPageEntrance(page)
  await page.getByRole("link", { name: /更早的月份/u }).click()
  await expect.poll(() => july.evaluate((group) => Math.abs(group.getBoundingClientRect().top))).toBeLessThan(2)
  await expect(page.locator("html")).not.toHaveAttribute("data-reading-scroll")
  const release = await holdMonth(page, "2026-08")
  try {
    await page.goBack()
    await expect(page).toHaveURL(/\/notes\/2026-08\/$/u)
    // The URL has changed, but the user can still scroll July during the request.
    await page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          document.addEventListener("scrollend", () => resolve(), { once: true })
          window.scrollBy(0, 140)
        })
    )
  } finally {
    release()
  }
  await expect(page.getByRole("slider")).toHaveAttribute("aria-valuetext", "2026 年 08 月")
  await expect(mode).toHaveAttribute("aria-pressed", "true")
  await waitForPageEntrance(page)
  await page.goForward()
  await expect(page).toHaveURL(/\/notes\/2026-07\/$/u)
  await expect(july.locator(".one-month")).toBeInViewport()
  await expect(mode).toHaveAttribute("aria-pressed", "true")
})

test("repeated month steps supersede a pending request and keep the last destination", async ({ page }) => {
  let requests = 0
  page.on("request", (request) => {
    if (request.url().endsWith("/notes/2026-08/")) requests++
  })
  const release = await holdMonth(page, "2026-08")
  await page.goto("/notes/2026-10/")
  const older = page.getByRole("link", { name: /更早的月份/u })
  try {
    await older.click()
    await older.click()
    await expect(page).toHaveURL(/\/notes\/2026-07\/$/u)
  } finally {
    release()
  }
  await expect(page.locator('[data-month="2026-08"]')).toHaveCount(1)
  await expect(page.locator('[data-month="2026-07"] .one-month')).toBeInViewport()
  await expect(page.getByRole("slider")).toHaveAttribute("aria-valuetext", "2026 年 07 月")
  await expect(page.getByRole("button", { name: "重试" })).toHaveCount(0)
  expect(requests).toBe(1)
})

test("reversing a pending month step goes to the month heading even from mid-month", async ({ page }) => {
  let requests = 0
  page.on("request", (request) => {
    if (request.url().endsWith("/notes/2026-08/")) requests++
  })
  const release = await holdMonth(page, "2026-08")
  await page.goto("/notes/2026-10/")
  const october = page.locator('[data-month="2026-10"]')
  await expect(page.locator('[data-month="2026-11"]')).toHaveCount(1)
  await october.evaluate((month) => window.scrollBy(0, month.getBoundingClientRect().top + 350))
  const offset = () => october.evaluate((month) => Math.abs(month.getBoundingClientRect().top))
  try {
    await expect.poll(offset).toBeGreaterThan(300)
    await page.getByRole("link", { name: /更早的月份/u }).click()
    await expect(page.getByRole("slider")).toHaveAttribute("aria-valuetext", "2026 年 08 月")
    await page.getByRole("link", { name: /较新的月份/u }).click()
    await expect.poll(offset).toBeLessThan(2)
  } finally {
    release()
  }
  await expect(page.locator('[data-month="2026-08"]')).toHaveCount(1)
  await expect(page.getByRole("slider")).toHaveAttribute("aria-valuetext", "2026 年 10 月")
  await expect(page).toHaveURL(/\/notes\/2026-10\/$/u)
  expect(requests).toBe(1)
})

test("interrupting an adjacent jump cancels the jump and loading state without aborting or duplicating the request", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  let requests = 0
  let aborted = 0
  page.on("request", (request) => {
    if (request.url().endsWith("/notes/2026-08/")) requests++
  })
  page.on("requestfailed", (request) => {
    if (request.url().endsWith("/notes/2026-08/")) aborted++
  })
  const release = await holdMonth(page, "2026-08")
  const notice = page.getByRole("status", { includeHidden: true }).filter({ hasText: "正在加载" })
  try {
    await page.goto("/notes/2026-10/")
    await waitForPageEntrance(page)
    await page.getByRole("link", { name: /更早的月份/u }).click()
    await expect(page.getByRole("slider")).toHaveAttribute("aria-valuetext", "2026 年 08 月")
    await expect(notice).toBeVisible()
    await page.mouse.wheel(0, 40)
    await expect(page.getByRole("slider")).toHaveAttribute("aria-valuetext", "2026 年 10 月")
    await expect(notice).toBeHidden()
  } finally {
    release()
  }
  await expect(page.locator('[data-month="2026-08"]')).toHaveCount(1)
  await expect(page).toHaveURL(/\/notes\/2026-10\/$/u)
  expect(aborted).toBe(0)
  expect(requests).toBe(1)
})

test("non-interrupting inputs during a pending jump keep it active", async ({ page }) => {
  const release = await holdMonth(page, "2026-07")
  const slider = page.getByRole("slider")
  try {
    await page.goto("/notes/2026-08/")
    // Wait for the adjacent newer month to prepend before clicking; a 0.3px
    // sub-pixel shift mid-click makes Playwright retry with scrollIntoView(end),
    // pulling 2026-10 into view and changing the active month.
    await expect(page.locator('[data-month="2026-10"]')).toHaveCount(1)
    const note = page.locator('[data-month="2026-08"] .note-entry').first()
    await note.locator(".entry-toggle").click()
    await page.mouse.move(0, 0)
    await expect(note.locator(".reading")).toBeHidden()
    await waitForPageEntrance(page)
    await page.getByRole("link", { name: /更早的月份/u }).click()
    await expect(slider).toHaveAttribute("aria-valuetext", "2026 年 07 月")

    await note.click({ button: "right" })
    await page.mouse.wheel(80, 0)
    await page.evaluate(() => window.dispatchEvent(new WheelEvent("wheel", { ctrlKey: true, deltaY: 60, bubbles: true, cancelable: true })))
    await page.locator(".section-title").click()

    const grip = (await page.locator(".month-grip").boundingBox())!
    await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2)
    await page.mouse.down()
    await page.keyboard.press("Escape")
    await page.mouse.up()

    await note.locator(".entry-toggle").hover()
    await expect(note.locator(".reading")).toBeVisible()
    await page.keyboard.press("Escape")
    await expect(note.locator(".reading")).toBeHidden()

    await expect(slider).toHaveAttribute("aria-valuetext", "2026 年 07 月")
    await expect(page).toHaveURL(/\/notes\/2026-08\/$/u)
  } finally {
    release()
  }
  await expect(page).toHaveURL(/\/notes\/2026-07\/$/u)
})

test("toggling the first note after prepending a newer month keeps the viewport anchored", async ({ page }) => {
  await page.goto("/notes/2026-08/")
  await expect(page.locator('[data-month="2026-10"]')).toHaveCount(1)
  const note = page.locator('[data-month="2026-08"] .note-entry').first()
  const beforeTop = await note.evaluate((el) => el.getBoundingClientRect().top)
  await note.locator(".entry-toggle").click()
  await expect(note.locator(".reading")).toBeHidden()
  await expect(page.getByRole("slider")).toHaveAttribute("aria-valuetext", "2026 年 08 月")
  const afterTop = await note.evaluate((el) => el.getBoundingClientRect().top)
  expect(Math.abs(afterTop - beforeTop)).toBeLessThan(2)
})

test("superseding a distant jump with another unmounted target aborts the skipped distant request", async ({ page }) => {
  const releaseNovember = await holdMonth(page, "2026-11")
  const releaseAugust = await holdMonth(page, "2026-08")
  const novemberRequested = page.waitForRequest("**/notes/2026-11/")
  const novemberAborted = new Promise<string | undefined>((resolve) => {
    page.on("requestfailed", (request) => {
      if (request.url().endsWith("/notes/2026-11/")) resolve(request.failure()?.errorText)
    })
  })
  try {
    await page.goto("/notes/2026-07/")
    const slider = page.getByRole("slider")
    await expect(slider).toBeEnabled()
    await slider.evaluate((input: HTMLInputElement) => {
      input.value = "0"
      input.dispatchEvent(new Event("change", { bubbles: true }))
    })
    await novemberRequested
    await expect(slider).toHaveAttribute("aria-valuetext", "2026 年 11 月")
    await slider.evaluate((input: HTMLInputElement) => {
      input.value = "2"
      input.dispatchEvent(new Event("change", { bubbles: true }))
    })
    await expect(slider).toHaveAttribute("aria-valuetext", "2026 年 08 月")
    expect(await novemberAborted).toBe("net::ERR_ABORTED")
  } finally {
    releaseNovember()
    releaseAugust()
  }
  await expect(page).toHaveURL(/\/notes\/2026-08\/$/u)
  await expect(page.locator('[data-month="2026-08"] .one-month')).toBeInViewport()
})

test("jumping back to a previously viewed or initial month reuses cached HTML without refetching", async ({ page }) => {
  const requests = { "2026-11": 0, "2026-07": 0 }
  page.on("request", (request) => {
    if (request.url().endsWith("/notes/2026-11/")) requests["2026-11"]++
    if (request.url().endsWith("/notes/2026-07/")) requests["2026-07"]++
  })
  await page.goto("/notes/")
  const slider = page.getByRole("slider")
  await expect(slider).toBeEnabled()
  const jump = (value: string) =>
    slider.evaluate((input: HTMLInputElement, next: string) => {
      input.value = next
      input.dispatchEvent(new Event("change", { bubbles: true }))
    }, value)

  await jump("3")
  await expect(page).toHaveURL(/\/notes\/2026-07\/$/u)
  await expect(page.locator('[data-month="2026-11"]')).toHaveCount(0)
  expect(requests["2026-07"]).toBe(1)

  await jump("0")
  await expect(page).toHaveURL(/\/notes\/2026-11\/$/u)
  await expect(page.locator('[data-month="2026-11"] .one-month')).toBeInViewport()
  await expect(page.locator('[data-month="2026-11"] [data-has-sidenotes][data-enhanced]')).toHaveCount(1)
  expect(requests["2026-11"]).toBe(0)

  await jump("3")
  await expect(page).toHaveURL(/\/notes\/2026-07\/$/u)
  expect(requests["2026-07"]).toBe(1)
})

for (const input of ["pointer", "keyboard"]) {
  test(`extra ${input} activations at the month boundary leave the last scroll running`, async ({ page }) => {
    await page.goto("/notes/2026-08/")
    const july = page.locator('[data-month="2026-07"]')
    await expect(july).toHaveCount(1)
    const older = page.getByRole("link", { name: /更早的月份/u })
    await waitForPageEntrance(page)
    const bounds = (await older.boundingBox())!
    if (input === "keyboard") await older.focus()
    const step = () => (input === "keyboard" ? page.keyboard.press("Enter") : page.mouse.click(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2))
    await step()
    await page.waitForFunction(() => document.documentElement.hasAttribute("data-reading-scroll"))
    await step()
    await expect.poll(() => july.evaluate((month) => Math.abs(month.getBoundingClientRect().top))).toBeLessThan(2)
    await expect(page.getByRole("slider")).toHaveAttribute("aria-valuetext", "2026 年 07 月")
    await expect(page).toHaveURL(/\/notes\/2026-07\/$/u)
  })
}

test("a slower next month keeps the preceding scroll moving and shares its history entry", async ({ page }) => {
  const release = await holdMonth(page, "2026-07")
  await page.goto("/notes/2026-10/")
  const august = page.locator('[data-month="2026-08"]')
  await expect(august).toHaveCount(1)
  const length = await page.evaluate(() => history.length)
  const older = page.getByRole("link", { name: /更早的月份/u })
  try {
    await older.click()
    await older.click()
    await expect(page.getByRole("slider")).toHaveAttribute("aria-valuetext", "2026 年 07 月")
    await expect.poll(() => august.evaluate((month) => Math.abs(month.getBoundingClientRect().top))).toBeLessThan(2)
  } finally {
    release()
  }
  await expect(page).toHaveURL(/\/notes\/2026-07\/$/u)
  await expect(page.locator('[data-month="2026-07"] .one-month')).toBeInViewport()
  expect(await page.evaluate(() => history.length)).toBe(length + 1)
  await page.goBack()
  await expect(page).toHaveURL(/\/notes\/2026-10\/$/u)
})

test("reversing an entry collapse continues from the visible height and retains its heading", async ({ page }) => {
  await page.goto("/notes/2026-08/")
  const note = page.locator("#day-2026-08-31 .note-entry").first()
  const button = note.locator(".entry-toggle")
  await expect(button).toBeVisible()
  const geometry = await note.evaluate(async (entry) => {
    const toggle = entry.querySelector("button")!
    const bounds = () => entry.getBoundingClientRect()
    const title = () => entry.querySelector("h3")!.getBoundingClientRect().top
    const full = bounds().height
    const y = title()
    toggle.click()
    const motion = entry.getAnimations().find((a) => a.effect instanceof KeyframeEffect && a.effect.getKeyframes().some((f) => f.height))!
    motion.pause()
    motion.currentTime = Number(motion.effect!.getTiming().duration) / 2
    const intermediate = bounds().height
    toggle.click()
    const reversed = bounds().height
    await Promise.allSettled(entry.getAnimations().map((a) => a.finished))
    return { full, intermediate, reversed, restored: bounds().height, dy: title() - y }
  })
  expect(geometry.intermediate).toBeLessThan(geometry.full)
  expect(geometry.reversed).toBeCloseTo(geometry.intermediate, 0)
  expect(geometry.restored).toEqual(geometry.full)
  expect(geometry.dy).toBeCloseTo(0, 0)
  await expect(button).toHaveAttribute("aria-expanded", "true")
})

test("brief text stays aligned with its paragraph through a mid-expansion reversal", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 })
  await page.goto("/notes/")
  const note = page.locator('[data-entry-preview="/notes/2026-11/001/"]')
  const toggle = note.locator(".entry-toggle")
  await toggle.press("Enter")
  await waitForPageEntrance(page)
  const positions = await note.evaluate((entry) => {
    const toggle = entry.querySelector<HTMLButtonElement>(".entry-toggle")!
    const excerpt = entry.querySelector<HTMLElement>(".brief-excerpt")!
    const paragraph = entry.querySelector<HTMLElement>(".reading > p")!
    const top = (node: Element) => node.getBoundingClientRect().top - entry.getBoundingClientRect().top
    const start = top(excerpt)
    toggle.click()
    const first = top(paragraph)
    for (const animation of entry.getAnimations({ subtree: true })) {
      animation.pause()
      animation.currentTime = Number(animation.effect!.getTiming().duration) / 3
    }
    const moving = top(excerpt)
    const content = top(paragraph)
    toggle.click()
    return { start, first, moving, content, reversed: top(excerpt), reversedContent: top(paragraph) }
  })
  expect(positions.first).toBeCloseTo(positions.start, 1)
  expect(positions.moving).toBeGreaterThan(positions.start)
  for (const top of [positions.content, positions.reversed, positions.reversedContent]) expect(top).toBeCloseTo(positions.moving, 1)
  await expect(note.locator(".reading")).toBeHidden()
  await expect(note.locator(".brief-excerpt")).not.toHaveAttribute("aria-hidden", "true")
  await expect(toggle).toBeFocused()
})

test("month and entry icons retarget mid-morph without resetting their paths", async ({ page }) => {
  await page.goto("/notes/2026-08/")
  const month = page.locator('[data-month="2026-08"]')
  const toggle = month.locator(".month-view")
  await expect(toggle).toHaveAttribute("aria-pressed", "false")
  await page.waitForLoadState("networkidle")
  const initial = await month.evaluate(async (group) => {
    const entry = group.querySelector<HTMLButtonElement>(".entry-toggle:not([hidden])")!
    const all = group.querySelector<HTMLButtonElement>(".month-view")!
    const paths = [all, entry].map((button) => button.querySelector("path")!)
    const read = () => paths.map((path) => path.getAttribute("d")!)
    const start = read()
    entry.click()
    const deadline = performance.now() + 1500
    while (performance.now() < deadline) {
      await new Promise(requestAnimationFrame)
      const current = read()
      if (!current.every((d, i) => d !== start[i])) continue
      all.click()
      return { start, current, redirected: read() }
    }
    throw new Error("No intermediate icon frame")
  })
  expect(initial.redirected).toEqual(initial.current)
  await expect(toggle).toHaveAttribute("aria-pressed", "false")
  await expect(toggle.locator("path")).toHaveAttribute("d", initial.start[0])
  await expect(month.locator(".entry-toggle").first().locator("path")).toHaveAttribute("d", initial.start[1])
})

test("collapsing the oldest month holds its header and restores the same month", async ({ page }) => {
  await page.goto("/notes/2026-07/")
  const month = page.locator('[data-month="2026-07"]')
  const title = month.locator(".one-month")
  await expect(title).toBeEnabled()
  await expect(page.locator('[data-month="2026-08"]')).toHaveCount(1)
  const pos = (await title.boundingBox())!
  const tap = () => page.mouse.click(pos.x + pos.width / 2, pos.y + pos.height / 2)
  await tap()
  await expect(month.locator(".note-entry").first()).toBeHidden()
  expect((await title.boundingBox())!.y).toBeCloseTo(pos.y, 0)
  await tap()
  await expect(month.locator(".note-entry").first()).toBeInViewport()
  await expect(page).toHaveURL(/\/notes\/2026-07\/$/u)
})
