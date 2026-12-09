import { test, expect, type Page } from "@playwright/test";

// Детерминированный снапшот: перехватываем Supabase RPC, реальные данные не трогаем.
const FIXTURE = {
  specialists: [
    { id: "s1", name: "Иванов И.И.", color: "#2563eb" },
    { id: "s2", name: "Петров П.П.", color: "#16a34a" },
  ],
  trips: [
    {
      id: "t1",
      specialistIds: ["s1", "s2"],
      city: "АДА",
      purpose: "ККА",
      equipment: "КП-1",
      start: "2026-12-01",
      end: "2026-12-08",
      travelPeriods: [
        { id: "tp1", start: "2026-11-30", end: "2026-12-01" },
        { id: "tp2", start: "2026-12-08", end: "2026-12-09" },
      ],
    },
  ],
  servicePeriods: [
    { id: "p1", objectId: "АДА|ККА", start: "2026-12-02", end: "2026-12-12" },
    { id: "p2", objectId: "АДА|ККА", start: "2026-12-15", end: "2026-12-20" },
  ],
  vacations: [{ id: "v1", specialistId: "s2", start: "2026-12-22", end: "2026-12-25" }],
  trainings: [{ id: "tr1", specialistId: "s1", title: "Курс повышения", start: "2026-12-14", end: "2026-12-16" }],
  archivedIds: [],
};

async function openChart(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  // generic RPC (save/logout/etc.) — раньше специфичного, специфичный имеет приоритет
  await page.route("**/rest/v1/rpc/*", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "true" })
  );
  await page.route("**/rest/v1/rpc/app_load_snapshot", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(FIXTURE) })
  );
  await page.context().addCookies([
    { name: "trip_schedule_auth", value: "authenticated", url: "http://127.0.0.1:4173" },
  ]);
  // AuthGuard проверяет localStorage-сессию (trip_auth_session) — сидируем валидную сессию
  await page.addInitScript(() => {
    localStorage.setItem(
      "trip_auth_session",
      JSON.stringify({ token: "smoke-token", username: "smoke", isAdmin: false, expires: Date.now() + 30 * 864e5 })
    );
  });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("./");
  await expect(page.getByTestId("trip-bar")).toHaveCount(1);
  // даём авто-скроллу к «сегодня» успокоиться
  await page.waitForTimeout(900);
  return errors;
}

test("график рендерит все типы плашек без JS-ошибок", async ({ page }) => {
  const errors = await openChart(page);
  await expect(page.getByTestId("trip-bar")).toHaveCount(1);
  await expect(page.getByTestId("travel-bar")).toHaveCount(2);
  await expect(page.getByTestId("service-bar")).toHaveCount(2);
  await expect(page.getByTestId("training-bar")).toHaveCount(1);
  await expect(page.getByTestId("vacation-bar")).toHaveCount(1);
  expect(errors).toEqual([]);
});

test("геометрия: одна строка, низ плашек на общей линии, высота дороги 95% от командировки", async ({ page }) => {
  await openChart(page);
  const trip = page.getByTestId("trip-bar").first();
  const travel = page.getByTestId("travel-bar").first();
  await trip.scrollIntoViewIfNeeded();
  const tb = await trip.boundingBox();
  const vb = await travel.boundingBox();
  expect(tb).not.toBeNull();
  expect(vb).not.toBeNull();
  // высоты: командировка 28, дорога 27 (95%)
  expect(tb!.height).toBeCloseTo(28, 0);
  expect(vb!.height).toBeCloseTo(27, 0);
  // выравнивание по НИЗУ: нижние границы совпадают
  expect(vb!.y + vb!.height).toBeCloseTo(tb!.y + tb!.height, 0);
  // одна строка: общий родитель высотой 40, без второй дорожки
  const rowHeights = await travel.evaluate((el) => ({
    travelRow: (el.parentElement as HTMLElement).offsetHeight,
    tripRow: (document.querySelector('[data-testid="trip-bar"]')!.parentElement as HTMLElement).offsetHeight,
    sameRow: el.parentElement === document.querySelector('[data-testid="trip-bar"]')!.parentElement,
  }));
  expect(rowHeights.travelRow).toBe(40);
  expect(rowHeights.tripRow).toBe(40);
  expect(rowHeights.sameRow).toBe(true);
});

test("полоса «в дороге»: оливковая как командировка, без обводки и теней, hover расширяет", async ({ page }) => {
  await openChart(page);
  const travel = page.getByTestId("travel-bar").first();
  const styles = await travel.evaluate((el) => {
    const cs = getComputedStyle(el);
    return {
      backgroundColor: cs.backgroundColor,
      backgroundImage: cs.backgroundImage,
      borderTopStyle: cs.borderTopStyle,
      boxShadow: cs.boxShadow,
      backdropFilter: cs.backdropFilter,
      color: cs.color,
    };
  });
  expect(styles.backgroundColor).toBe("rgb(107, 142, 35)"); // #6b8e23 оливковый
  expect(styles.backgroundImage).toBe("none"); // сплошная плашка, как командировка
  expect(styles.borderTopStyle).toBe("none"); // без обводки
  expect(styles.boxShadow).toBe("none"); // без теней
  expect(["none", ""]).toContain(styles.backdropFilter);
  expect(styles.color).toBe("rgb(255, 255, 255)"); // белый текст, как у командировки
  // hover: расширяется scale(1.02) и темнеет — поведение плашки командировки
  await travel.scrollIntoViewIfNeeded();
  await travel.hover();
  await page.waitForTimeout(250); // transition 0.15s
  const hovered = await travel.evaluate((el) => {
    const cs = getComputedStyle(el);
    return { backgroundColor: cs.backgroundColor, transform: cs.transform };
  });
  expect(hovered.backgroundColor).toBe("rgb(85, 107, 47)"); // #556b2f
  expect(hovered.transform).toBe("matrix(1.02, 0, 0, 1.02, 0, 0)");
});

test("тултип командировки: полные даты «день месяц год», без имён едущих", async ({ page }) => {
  await openChart(page);
  const title = await page.getByTestId("trip-bar").first().getAttribute("title");
  expect(title).toContain("Командировка: 1 декабря 2026 — 8 декабря 2026");
  expect(title).toContain("В дороге: 30 ноября 2026 — 1 декабря 2026 (2 дня)");
  expect(title).toContain("8 декабря 2026 — 9 декабря 2026 (2 дня)");
  expect(title).not.toContain("Иванов");
  expect(title).not.toContain("Петров");
});

test("тултип периодов услуг: все периоды, нумерация, текущий выделен", async ({ page }) => {
  await openChart(page);
  const sp = page.getByTestId("service-bar").first();
  await sp.scrollIntoViewIfNeeded();
  const box = await sp.boundingBox();
  // наводим на правый край полосы — там её не перекрывают плашки командировки/дороги
  await sp.hover({ position: { x: box!.width - 10, y: box!.height / 2 } });
  const tip = page.locator("text=Периоды оказания услуг").first();
  await expect(tip).toBeVisible();
  const tipRoot = page.locator("div").filter({ hasText: "Периоды оказания услуг" }).filter({ hasText: "◀ текущий" }).last();
  await expect(page.locator("text=◀ текущий")).toHaveCount(1);
  await expect(tipRoot).toContainText("2 декабря 2026 — 12 декабря 2026");
  await expect(tipRoot).toContainText("15 декабря 2026 — 20 декабря 2026");
  // нумерация 1 и 2 присутствует
  await expect(tipRoot.locator("span", { hasText: /^1$/ }).first()).toBeVisible();
  await expect(tipRoot.locator("span", { hasText: /^2$/ }).first()).toBeVisible();
});

test("человечек идёт (меньше ракеты), дорога уходит под ним", async ({ page }) => {
  await openChart(page);
  const bar = page.getByTestId("travel-bar").first();
  const svg = bar.locator("svg").first();
  // меньше ракеты (была 14×22)
  expect(await svg.getAttribute("width")).toBe("12");
  expect(await svg.getAttribute("height")).toBe("14");
  const leg = bar.locator("svg .tsa-leg-a");
  const road = bar.locator("svg .tsa-road");
  await expect(leg).toHaveCount(1);
  await expect(road).toHaveCount(1);
  expect(await leg.evaluate((el) => getComputedStyle(el).animationName)).toBe("tsa-leg-a");
  expect(await road.evaluate((el) => getComputedStyle(el).animationName)).toBe("tsa-road");
});
