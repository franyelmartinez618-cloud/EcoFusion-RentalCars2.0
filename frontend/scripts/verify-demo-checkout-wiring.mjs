import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
const api = readFileSync(new URL("../src/services/api.js", import.meta.url), "utf8");
const checkout = readFileSync(new URL("../src/pages/Checkout/DemoCheckout.jsx", import.meta.url), "utf8");

assert.ok(
  app.includes('import DemoCheckout from "./pages/Checkout/DemoCheckout";'),
  "The public app must import the demo checkout page.",
);
assert.ok(
  app.includes('if (path === "/checkout/demo") return <DemoCheckout />;'),
  "The public router must serve /checkout/demo.",
);
assert.ok(
  api.includes('getDemoCheckout: (token) => api(`/payments/demo/${encodeURIComponent(token)}`),'),
  "The API client must load a demo checkout using its token.",
);
assert.ok(
  api.includes('simulateDemoPayment: (token, decision, method) => api(`/payments/demo/${encodeURIComponent(token)}/simulate`, { method: "POST", body: JSON.stringify({ decision, method }) }),'),
  "The API client must submit the no-charge demo decision.",
);
assert.ok(
  checkout.includes("apiClient.getDemoCheckout(token)"),
  "The demo page must load the backend payment summary.",
);
assert.ok(
  checkout.includes("apiClient.simulateDemoPayment(token, decision, method)"),
  "The demo page must submit the payment simulation.",
);

console.log("FRANKEY demo checkout wiring verified.");
