import { appCheck } from "./firebase";
import { getToken } from "firebase/app-check";

const API = import.meta.env.PROD ? "/api/v1" : (import.meta.env.VITE_API_BASE_URL || "http://localhost:8000/api/v1");
const PUBLIC_CACHE_PREFIX = "frankey-public-get-v1:";
const PUBLIC_CACHE_MAX_STALE_MS = 30 * 24 * 60 * 60 * 1000;
const PUBLIC_CACHE_PATHS = new Set(["/vehicles", "/locations", "/site-config", "/reviews"]);

function csrf() {
  return document.cookie.split("; ").find((v) => v.startsWith("ef_csrf="))?.split("=")[1] || "";
}

function isSafePublicGet(path, method) {
  const pathname = String(path || "").split("?")[0];
  return method === "GET" && PUBLIC_CACHE_PATHS.has(pathname);
}

function readPublicCache(key) {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const entry = JSON.parse(raw);
    if (!entry || !Number.isFinite(Number(entry.savedAt)) || !("data" in entry)) return null;
    if (Date.now() - Number(entry.savedAt) > PUBLIC_CACHE_MAX_STALE_MS) return null;
    return entry.data;
  } catch {
    return null;
  }
}

function writePublicCache(key, data) {
  try {
    window.localStorage.setItem(key, JSON.stringify({ savedAt: Date.now(), data }));
  } catch {
    // Caching is best-effort; a full/private browsing storage quota must not break the website.
  }
}

function errorFromResponse(response, data) {
  const detail = data?.detail;
  const detailMessage = typeof detail === "string" ? detail : detail?.message;
  const code = detail?.code || data?.code || "";
  const internalDetail = /sql|database|mysql|sqlite|postgres|traceback|exception|stack|internal server|not configured|connection|constraint|table|column|firebase|square|persona|webhook|redis|backend|api/i;
  const providerMessage = {
    EMAIL_PROVIDER_NOT_CONFIGURED: "El correo de recuperación todavía no está conectado. No se ha enviado ningún código.",
    EMAIL_DELIVERY_FAILED: "El servicio de correo no aceptó el mensaje. No se ha enviado ningún código; revisa la conexión del correo remitente.",
    MEDIA_STORAGE_NOT_CONFIGURED: "La carga directa de fotos todavía no está activada. El bucket R2 y sus credenciales deben configurarse primero.",
  }[code];
  const message = providerMessage
    || (response.status >= 500 || (detailMessage && internalDetail.test(detailMessage))
      ? "No pudimos completar la operación. Inténtalo de nuevo más tarde."
      : response.status === 429
        ? "Has realizado demasiadas solicitudes. Espera un momento y vuelve a intentarlo."
        : response.status === 401
          ? "Tu sesión no está activa. Inicia sesión para continuar."
          : ["ACCOUNT_EXISTS", "EMAIL_NOT_VERIFIED", "PHONE_NOT_VERIFIED", "CONSENT_VERSION_MISMATCH", "REGISTRATION_REQUIRED", "RECOVERY_EMAIL_NOT_LINKED"].includes(code) && detailMessage
            ? detailMessage
            : response.status === 403
              ? "No tienes permiso para realizar esta acción."
              : response.status === 404
                ? "No encontramos el recurso solicitado."
                : detailMessage || "No se pudo completar la solicitud.");
  const error = new Error(message);
  error.status = response.status;
  error.code = code;
  error.data = typeof detail === "object" ? detail : data;
  return error;
}

export async function api(path, options = {}) {
  const method = (options.method || "GET").toUpperCase();
  const isMultipart = typeof FormData !== "undefined" && options.body instanceof FormData;
  const headers = { ...(isMultipart ? {} : { "Content-Type": "application/json" }), ...(options.headers || {}) };
  if (!["GET", "HEAD", "OPTIONS"].includes(method)) headers["X-CSRF-Token"] = csrf();

  const cacheablePublicGet = isSafePublicGet(path, method);
  const cacheKey = cacheablePublicGet ? PUBLIC_CACHE_PREFIX + path : "";
  const cached = cacheKey ? readPublicCache(cacheKey) : null;

  // Private and mutating requests retain App Check. Public GET requests begin
  // immediately for speed and retry with an App Check token only if the server
  // enforces App Check and responds with 401.
  if (appCheck && !cacheablePublicGet) {
    try {
      const token = await getToken(appCheck, false);
      if (token?.token) headers["X-Firebase-AppCheck"] = token.token;
    } catch {
      // Optional until App Check enforcement is enabled.
    }
  }

  const controller = cacheablePublicGet && !options.signal ? new AbortController() : null;
  const timeout = controller ? window.setTimeout(() => controller.abort(), 4500) : null;
  const requestOptions = {
    credentials: "include",
    ...options,
    headers,
    ...(controller ? { signal: controller.signal } : {}),
  };

  try {
    let response = await fetch(`${API}${path}`, requestOptions);
    if (cacheablePublicGet && response.status === 401 && appCheck) {
      try {
        const token = await getToken(appCheck, false);
        if (token?.token) {
          const retryHeaders = { ...headers, "X-Firebase-AppCheck": token.token };
          response = await fetch(`${API}${path}`, { ...requestOptions, headers: retryHeaders });
        }
      } catch {
        // The response below will use the safe cached value only for server/network failures.
      }
    }
    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      if (cacheablePublicGet && response.status >= 500 && cached !== null) return cached;
      throw errorFromResponse(response, data);
    }

    if (cacheKey) writePublicCache(cacheKey, data);
    return data;
  } catch (error) {
    if (cacheablePublicGet && cached !== null && (error?.name === "AbortError" || error instanceof TypeError)) return cached;
    throw error;
  } finally {
    if (timeout) window.clearTimeout(timeout);
  }
}

async function requestPrivatePdf(path) {
  const headers = {};
  if (appCheck) {
    try {
      const token = await getToken(appCheck, false);
      if (token?.token) headers["X-Firebase-AppCheck"] = token.token;
    } catch {
      // App Check is optional until enforcement is enabled by the backend.
    }
  }
  const response = await fetch(`${API}${path}`, { method: "GET", credentials: "include", headers });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw errorFromResponse(response, data);
  }
  return response.blob();
}

export const apiClient = {
  me: () => api("/auth/me"),
  health: () => api("/health"),
  vehicles: () => api("/vehicles"),
  locations: () => api("/locations"),
  searchCaliforniaLocations: (query) => api("/locations/search?" + new URLSearchParams({ query }).toString()),
  resolveCaliforniaLocation: (placeId) => api("/locations/resolve", { method: "POST", body: JSON.stringify({ place_id: placeId }) }),
  resolveCaliforniaAddress: (address) => api("/locations/resolve-address", { method: "POST", body: JSON.stringify({ address }) }),
  resolveCaliforniaAddressToken: (addressToken) => api("/locations/resolve-address-token", { method: "POST", body: JSON.stringify({ address_token: addressToken }) }),
  myReservations: () => api("/account/reservations"),
  myPayments: () => api("/account/payments"),
  paymentOptions: () => api("/account/payment-options"),
  availableVehicles: (pickupAt, returnAt) => {
    const query = new URLSearchParams({ pickup_at: pickupAt, return_at: returnAt });
    return api(`/vehicles/available?${query.toString()}`);
  },
  availability: (vehicleId, pickupAt, returnAt) => {
    const query = new URLSearchParams({ vehicle_id: String(vehicleId), pickup_at: pickupAt, return_at: returnAt });
    return api(`/availability?${query.toString()}`);
  },
  vehiclePriceQuote: (vehicleId, pickupAt, returnAt) => {
    const query = new URLSearchParams({ pickup_at: pickupAt, return_at: returnAt });
    return api(`/vehicles/${encodeURIComponent(vehicleId)}/price-quote?${query.toString()}`);
  },
  createReservation: (payload) => api("/account/reservations", { method: "POST", body: JSON.stringify(payload) }),
  checkout: (reservationId) => api(`/account/reservations/${encodeURIComponent(reservationId)}/checkout`, { method: "POST" }),
  getDemoCheckout: (token) => api(`/payments/demo/${encodeURIComponent(token)}`),
  simulateDemoPayment: (token, decision, method) => api(`/payments/demo/${encodeURIComponent(token)}/simulate`, { method: "POST", body: JSON.stringify({ decision, method }) }),
  rentalPrivacyNotice: (reservationId, locale = "es") => api(`/account/reservations/${encodeURIComponent(reservationId)}/privacy-notice?${new URLSearchParams({ locale }).toString()}`),
  signRentalPrivacyNotice: (reservationId, payload) => api(`/account/reservations/${encodeURIComponent(reservationId)}/privacy-notice/sign`, { method: "POST", body: JSON.stringify(payload) }),
  rentalAgreement: (reservationId) => api(`/account/reservations/${encodeURIComponent(reservationId)}/agreement`),
  signRentalAgreement: (reservationId, payload) => api(`/account/reservations/${encodeURIComponent(reservationId)}/agreement/sign`, { method: "POST", body: JSON.stringify(payload) }),
  sendSignedRentalAgreementEmail: (reservationId) => api(`/account/reservations/${encodeURIComponent(reservationId)}/agreement/email`, { method: "POST", body: JSON.stringify({}) }),
  downloadSignedRentalAgreementPdf: (reservationId) => requestPrivatePdf(`/account/reservations/${encodeURIComponent(reservationId)}/agreement/pdf`),
  identityStatus: () => api("/account/identity"),
  uploadIdentityDocument: (documentType, file, consent) => {
    const form = new FormData();
    form.append("document_type", documentType);
    form.append("consent", consent ? "true" : "false");
    form.append("file", file);
    return api("/account/identity/documents", { method: "POST", body: form });
  },
  adminIdentityReviews: () => api("/admin/identity/reviews"),
  adminReviewIdentity: (userId, status, reason = "") => api(`/admin/identity/reviews/${encodeURIComponent(userId)}`, { method: "POST", body: JSON.stringify({ status, reason }) }),
  adminIdentityDocumentUrl: (documentId) => `${API}/admin/identity/documents/${encodeURIComponent(documentId)}/file`,
  identityStart: () => api("/account/identity/start", { method: "POST", body: JSON.stringify({}) }),
  adminVehicles: () => api("/admin/vehicles"),
  adminReservations: () => api("/admin/reservations"),
  submitContactInquiry: (payload) => api("/contact", { method: "POST", body: JSON.stringify(payload) }),
  adminInquiries: () => api("/admin/inquiries"),
  reviews: () => api("/reviews"),
  myReviews: () => api("/account/reviews"),
  createReview: (payload) => api("/account/reviews", { method: "POST", body: JSON.stringify(payload) }),
  adminReviews: () => api("/admin/reviews"),
  adminUpdateReview: (id, status) => api(`/admin/reviews/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ status }) }),
  adminLocations: () => api("/admin/locations"),
  adminCreateLocation: (payload) => api("/admin/locations", { method: "POST", body: JSON.stringify(payload) }),
  adminUpdateLocation: (id, payload) => api(`/admin/locations/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(payload) }),
  siteConfiguration: () => api("/site-config"),
  adminSiteConfiguration: () => api("/admin/site-config"),
  adminUpdateSiteConfiguration: (payload) => api("/admin/site-config", { method: "PATCH", body: JSON.stringify(payload) }),
  adminMaintenance: () => api("/admin/maintenance"),
  adminCreateMaintenance: (payload) => api("/admin/maintenance", { method: "POST", body: JSON.stringify(payload) }),
  adminUpdateMaintenance: (id, status) => api(`/admin/maintenance/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ status }) }),
  adminUpdateInquiryStatus: (id, status) => api(`/admin/inquiries/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ status }) }),
  adminUpdateReservation: (id, status, reason = "") => api(`/admin/reservations/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ status, reason }) }),
  adminPayments: () => api("/admin/payments"),
  adminCustomers: () => api("/admin/customers"),
  adminInvoices: () => api("/admin/invoices"),
  adminCreateVehicle: (payload) => api("/admin/vehicles", { method: "POST", body: JSON.stringify(payload) }),
  adminUploadVehicleImage: (file) => {
    const form = new FormData();
    form.append("file", file);
    return api("/admin/media", { method: "POST", body: form });
  },
  adminUpdateVehicle: (id, payload) => api(`/admin/vehicles/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(payload) }),
  adminUpdateVehicleStatus: (id, status) => api(`/admin/vehicles/${encodeURIComponent(id)}/status`, { method: "PATCH", body: JSON.stringify({ status }) }),
  adminDeleteVehicle: (id) => api(`/admin/vehicles/${encodeURIComponent(id)}`, { method: "DELETE" }),
  updateProfile: (name, phone = "", dateOfBirth = "") => api("/auth/profile", { method: "PATCH", body: JSON.stringify({ name, phone, date_of_birth: dateOfBirth || null }) }),
  consent: (payload) => api("/auth/consent", { method: "POST", body: JSON.stringify(payload) }),
  security: () => api("/admin/security"),
  adminStartRecoveryEmailBinding: (email) => api("/admin/security/recovery-email/start", { method: "POST", body: JSON.stringify({ email }) }),
  adminCompleteRecoveryEmailBinding: (code) => api("/admin/security/recovery-email/complete", { method: "POST", body: JSON.stringify({ code }) }),
  adminActivity: () => api("/admin/auth/activity", { method: "POST", body: JSON.stringify({}) }),
  registrationOptions: () => api("/auth/registration/options"),
  devicePushConfig: () => api("/notifications/push/config"),
  saveDevicePushSubscription: (subscription) => api("/notifications/push/subscriptions", { method: "POST", body: JSON.stringify(subscription) }),
  removeDevicePushSubscription: (subscription) => api("/notifications/push/subscriptions", { method: "DELETE", body: JSON.stringify(subscription) }),
  adminPushConfig: () => api("/admin/push/config"),
  adminSavePushSubscription: (subscription) => api("/admin/push/subscriptions", { method: "POST", body: JSON.stringify(subscription) }),
  adminDeletePushSubscription: (subscription) => api("/admin/push/subscriptions", { method: "DELETE", body: JSON.stringify(subscription) }),
  notifications: () => api("/notifications"),
  markNotificationRead: (id) => api(`/notifications/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({}) }),
  markAllNotificationsRead: () => api("/notifications/read-all", { method: "POST", body: JSON.stringify({}) }),
};
