import { expect, test, type Page } from "@playwright/test";

function monitorRuntimeErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  return errors;
}

test("course lessons are web-first and keep PDF companions", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Start with foundations" })).toHaveAttribute(
    "href",
    "lesson-00-foundations.html",
  );
  await expect(page.getByRole("link", { name: "Read online" })).toHaveCount(6);
  await expect(page.getByRole("link", { name: "PDF ↓" })).toHaveCount(5);
});

test("lesson chart responds to the shared engine and quiz gives feedback", async ({ page }) => {
  const errors = monitorRuntimeErrors(page);
  await page.goto("/lesson-00-foundations.html");

  const premium = page.locator("#stat-1");
  const before = await premium.textContent();
  await page.locator("#foundation-volatility").fill("55");
  await expect(premium).not.toHaveText(before ?? "");
  await expect(page.locator("#lesson-chart .chart-line")).toHaveCount(1);

  const answer = page.getByRole("button", {
    name: "An obligation to absorb downside below the strike",
  });
  await answer.click();
  await expect(page.locator(".quiz-feedback").first()).toContainText("Correct");
  await expect(page.locator(".quiz")).toHaveCount(2);

  await page.reload();
  await expect(answer).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".quiz-feedback").first()).toContainText("earlier answer");
  expect(errors).toEqual([]);
});

test("completed lessons appear on the homepage and advance the resume action", async ({ page }) => {
  const errors = monitorRuntimeErrors(page);
  await page.goto("/lesson-00-foundations.html");
  const correctAnswers = page.locator('.quiz-options button[data-correct="true"]');
  await expect(correctAnswers).toHaveCount(2);
  await correctAnswers.nth(0).click();
  await correctAnswers.nth(1).click();
  await expect(page.locator(".lesson-completion")).toContainText("Lesson complete");

  await page.goto("/");
  await expect(page.locator("#learner-progress")).toBeVisible();
  await expect(page.locator("#progress-lessons")).toHaveText("1 of 6");
  await expect(page.locator("#progress-quizzes")).toHaveText("2");
  await expect(page.locator('[data-lesson-id="foundations"] .lesson-status')).toHaveText(
    "Completed",
  );
  await expect(page.locator("#resume-link")).toHaveText("Continue with KODA & KODD");
  await expect(page.locator("#resume-link")).toHaveAttribute("href", "lesson-01-koda-kodd.html");

  await page.reload();
  await expect(page.locator("#progress-lessons")).toHaveText("1 of 6");
  expect(errors).toEqual([]);
});

test("lesson experiments expose the downside-skew toggle and gate correlation to random paths", async ({
  page,
}) => {
  const errors = monitorRuntimeErrors(page);
  await page.goto("/lesson-03-fcn-eln.html");
  const correlation = page.locator("#basket-correlation");
  await expect(correlation).toBeDisabled();
  await page.locator("#basket-scenario").selectOption("random");
  await expect(correlation).toBeEnabled();

  const worstLevel = page.locator("#stat-2");
  const before = await worstLevel.textContent();
  await page.getByLabel("Downside skew").check();
  await expect(worstLevel).not.toHaveText(before ?? "");
  expect(errors).toEqual([]);
});

test("lesson accumulator fixes daily and the lesson basket link opens fixed coupon terms", async ({
  page,
}) => {
  const errors = monitorRuntimeErrors(page);
  await page.goto("/lesson-01-koda-kodd.html");
  await expect(page.locator("#stat-2")).toHaveText("126");

  await page.goto("/lesson-03-fcn-eln.html");
  await page.getByRole("link", { name: "Open basket lab →" }).click();
  await expect(page.getByRole("button", { name: "Unconditional", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.locator('[data-control="couponLevel"]')).toBeHidden();
  await expect(page.locator("#basket-output-tenor")).toHaveText("6 months");
  expect(errors).toEqual([]);
});

test("every web lesson renders an engine-driven chart without runtime errors", async ({ page }) => {
  const errors = monitorRuntimeErrors(page);
  const lessons = [
    "lesson-00-foundations.html",
    "lesson-01-koda-kodd.html",
    "lesson-02-reverse-convertibles.html",
    "lesson-03-fcn-eln.html",
    "lesson-04-discount-bonus.html",
    "lesson-05-protection-leverage.html",
  ];
  for (const lesson of lessons) {
    await page.goto(`/${lesson}`);
    await expect(page.locator("#lesson-chart .chart-line")).not.toHaveCount(0);
    await expect(page.locator("#stat-1")).not.toHaveText("–");
    const quizzes = /lesson-0[12]/.test(lesson) ? 3 : 2;
    await expect(page.locator(".quiz")).toHaveCount(quizzes);
    await expect(page.locator(".lab-route .lab-level.core")).not.toHaveCount(0);
    await expect(page.getByRole("link", { name: /PDF/ })).toBeVisible();
  }
  expect(errors).toEqual([]);
});

test("every structured lab is reachable from a lesson", async ({ page }) => {
  const routed = new Set<string>();
  await page.goto("/");
  const lessons = await page
    .locator('a[href^="lesson-"]')
    .evaluateAll((links) => [...new Set(links.map((link) => link.getAttribute("href") ?? ""))]);
  for (const lesson of lessons) {
    await page.goto(`/${lesson}`);
    const hrefs = await page
      .locator(".lab-route a")
      .evaluateAll((links) => links.map((link) => link.getAttribute("href") ?? ""));
    hrefs.forEach((href) => routed.add(href.split(/[?#]/)[0]));
  }
  await page.goto("/structured-products.html");
  const labs = await page
    .locator(".hub-card")
    .evaluateAll((links) => links.map((link) => link.getAttribute("href") ?? ""));
  expect(labs.filter((lab) => !routed.has(lab))).toEqual([]);
});

test("lesson charts keep readable labels at phone width", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/lesson-02-reverse-convertibles.html");
  const scale = await page.locator("#lesson-chart").evaluate((element) => {
    const svg = element as unknown as SVGSVGElement;
    return svg.clientWidth / svg.viewBox.baseVal.width;
  });
  expect(scale).toBeGreaterThan(0.95);
});

test("glossary filters definitions and remains usable on mobile", async ({ page }) => {
  const errors = monitorRuntimeErrors(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/glossary.html");
  await page.locator("#glossary-search").fill("volatility");
  await expect(page.locator(".glossary-entry:visible")).toHaveCount(5);
  await expect(page.locator("#glossary-count")).toHaveText("5 terms");
  await expect(page.locator("body")).not.toHaveCSS("overflow-x", "scroll");
  expect(errors).toEqual([]);
});
