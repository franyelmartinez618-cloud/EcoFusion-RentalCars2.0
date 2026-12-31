import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";

const targets = [
  { name: "public", url: process.env.FRANKEY_PUBLIC_PREVIEW_URL || "http://127.0.0.1:4173/" },
  { name: "admin", url: process.env.FRANKEY_ADMIN_PREVIEW_URL || "http://127.0.0.1:4174/" },
];
const sizes = [
  { name: "mobile", width: 390, height: 844 },
  { name: "tablet", width: 768, height: 1024 },
  { name: "desktop", width: 1440, height: 900 },
];
const outputDir = "test-results/responsive";
await mkdir(outputDir, { recursive: true });
const browser = await chromium.launch({ headless: true });
const failures = [];
try {
  for (const target of targets) {
    for (const size of sizes) {
      const page = await browser.newPage({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: 1, reducedMotion: "reduce" });
      const pageErrors = [];
      page.on("pageerror", (error) => pageErrors.push(error.message));
      await page.route("**/api/v1/**", async (route) => {
        const pathname = new URL(route.request().url()).pathname;
        let body = {};
        if (pathname.endsWith("/vehicles") || pathname.endsWith("/locations") || pathname.endsWith("/reviews")) body = [];
        if (pathname.endsWith("/auth/me")) {
          await route.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify({ detail: "Authentication required" }) });
          return;
        }
        await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
      });
      try {
        const response = await page.goto(target.url, { waitUntil: "domcontentloaded", timeout: 30000 });
        if (!response || !response.ok()) { failures.push(target.name + "/" + size.name + ": page returned " + (response ? response.status() : "no response")); continue; }
        await page.waitForTimeout(900);
        const metrics = await page.evaluate(() => {
          const viewport = document.querySelector('meta[name="viewport"]')?.content || "";
          return { viewport, viewportWidth: window.innerWidth, documentWidth: document.documentElement.scrollWidth, bodyWidth: document.body?.scrollWidth || 0, hasRoot: Boolean(document.querySelector("#root") || document.querySelector("#app")) };
        });
        if (!metrics.viewport.includes("width=device-width")) failures.push(target.name + "/" + size.name + ": missing responsive viewport meta");
        if (metrics.documentWidth > metrics.viewportWidth + 2 || metrics.bodyWidth > metrics.viewportWidth + 2) failures.push(target.name + "/" + size.name + ": horizontal overflow (" + metrics.documentWidth + "px in " + metrics.viewportWidth + "px)");
        if (!metrics.hasRoot) failures.push(target.name + "/" + size.name + ": application root not found");
        if (pageErrors.length) failures.push(target.name + "/" + size.name + ": browser errors: " + pageErrors.join(" | "));
        await page.screenshot({ path: outputDir + "/" + target.name + "-" + size.name + ".png", fullPage: true });
        console.log(target.name + "/" + size.name + ": " + metrics.documentWidth + "/" + metrics.viewportWidth + "px");
      } catch (error) { failures.push(target.name + "/" + size.name + ": " + error.message); }
      finally { await page.close(); }
    }
  }
} finally { await browser.close(); }
if (failures.length) {
  console.error("Responsive smoke tests failed:");
  for (const failure of failures) console.error("- " + failure);
  process.exitCode = 1;
} else { console.log("Responsive smoke tests passed for public/admin at mobile, tablet and desktop sizes."); }
