import { appCheck } from "./firebase";
import { getToken } from "firebase/app-check";

const API = import.meta.env.PROD ? "/api/v1" : (import.meta.env.VITE_API_BASE_URL || "http://localhost:8000/api/v1");

function csrf() {
  return document.cookie.split("; ").find((v) => v.startsWith("ef_csrf="))?.split("=")[1] || "";
}

export async function api(path, options = {}) {
  const method = (options.method || "GET").toUpperCase();
  const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
  if (!["GET", "HEAD", "OPTIONS"].includes(method)) headers["X-CSRF-Token"] = csrf();
  if (appCheck) {
    try {
      const token = await getToken(appCheck, false);
      if (token?.token) headers["X-Firebase-AppCheck"] = token.token;
    } catch {
      // Optional until App Check enforcement is enabled.
    }
  }
  const response = await fetch(`${API}${path}`, { credentials: "include", ...options, headers });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = data?.detail;
    const detailMessage = typeof detail === "string" ? detail : detail?.message;
    const code = detail?.code || data?.code || "";
    const internalDetail = /sql|database|mysql|sqlite|postgres|traceback|exception|stack|internal server|not configured|connection|constraint|table|column|firebase|square|persona|webhook|redis|backend|api/i;
    const message = response.status >= 500 || (detailMessage && internalDetail.test(detailMessage))
      ? "No pudimos completar la operación. Inténtalo de nuevo más tarde."
      : response.status === 429
        ? "Has realizado demasiadas solicitudes. Espera un momento y vuelve a intentarlo."
        : response.status === 401
          ? "Tu sesión no está activa. Inicia sesión para continuar."
          : ["ACCOUNT_EXISTS", "EMAIL_NOT_VERIFIED", "PHONE_NOT_VERIFIED", "CONSENT_VERSION_MISMATCH", "REGISTRATION_REQUIRED"].includes(code) && detailMessage
            ? detailMessage
            : response.status === 403
              ? "No tienes permiso para realizar esta acción."
              : response.status === 404
                ? "No encontramos el recurso solicitado."
                : detailMessage || "No se pudo completar la solicitud.";
    const error = new Error(message);
    error.status = response.status;
    error.code = code;
    error.data = typeof detail === "object" ? detail : data;
    throw error;
  }
  return data;
}

export const apiClient = {
  me: () => api("/auth/me"),
  health: () => api("/health"),
  vehicles: () => api("/vehicles"),
  locations: () => api("/locations"),
  searchCaliforniaLocations: (query) => api("/locations/search?" + new URLSearchParams({ query }).toString()),
  resolveCaliforniaLocation: (placeId) => api("/locations/resolve", { method: "POST", body: JSON.stringify({ place_id: placeId }) }),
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
  createReservation: (payload) => api("/account/reservations", { method: "POST", body: JSON.stringify(payload) }),
  checkout: (reservationId) => api(`/account/reservations/${encodeURIComponent(reservationId)}/checkout`, { method: "POST" }),
  identityStatus: () => api("/account/identity"),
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
  adminUpdateVehicle: (id, payload) => api(`/admin/vehicles/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(payload) }),
  adminDeleteVehicle: (id) => api(`/admin/vehicles/${encodeURIComponent(id)}`, { method: "DELETE" }),
  updateProfile: (name, phone="") => api("/auth/profile", { method: "PATCH", body: JSON.stringify({ name, phone }) }),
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
