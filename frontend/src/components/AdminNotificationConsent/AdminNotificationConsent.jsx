import { useCallback, useEffect, useState } from "react";
import { apiClient } from "../../services/api";
import "./AdminNotificationConsent.css";

const STORAGE_PREFIX = "frankey-admin-device-push";

function decodeApplicationServerKey(value) {
    const normalized = String(value || "").replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized + "=".repeat((4 - normalized.length % 4) % 4);
    const binary = window.atob(padded);
    return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function readStorage(key, fallback = "") {
    try { return window.localStorage.getItem(key) ?? fallback; } catch { return fallback; }
}

function writeStorage(key, value) {
    try { window.localStorage.setItem(key, value); } catch { /* Browser storage is optional. */ }
}

export default function AdminNotificationConsent({ user, language = "es" }) {
    const es = language === "es";
    const [open, setOpen] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [supported, setSupported] = useState(true);
    const [permissionDenied, setPermissionDenied] = useState(typeof Notification !== "undefined" && Notification.permission === "denied");

    const userKey = String(user?.id || "admin");
    const acceptedKey = `${STORAGE_PREFIX}:accepted:${userKey}`;
    const decisionKey = `${STORAGE_PREFIX}:decision:${userKey}`;
    const reminderKey = `${STORAGE_PREFIX}:reminders:${userKey}`;
    const sessionKey = `${STORAGE_PREFIX}:session:${userKey}`;
    const label = user?.email || user?.name || (es ? "tu cuenta administrativa" : "your admin account");

    const subscribeDevice = useCallback(async (askPermission) => {
        if (!("serviceWorker" in navigator) || !("PushManager" in window) || typeof Notification === "undefined") {
            setSupported(false);
            throw new Error(es
                ? "Este navegador no admite notificaciones web en este dispositivo."
                : "This browser does not support web push notifications on this device.");
        }

        let permission = Notification.permission;
        if (permission === "default" && askPermission) permission = await Notification.requestPermission();
        setPermissionDenied(permission === "denied");
        if (permission === "denied") {
            throw new Error(es
                ? "El navegador bloqueó las notificaciones. Abre los permisos del sitio junto a la dirección, entra en Notificaciones, selecciona Permitir y vuelve a cargar el panel."
                : "Your browser blocked notifications. Open the site permissions next to the address bar, set Notifications to Allow, then reload the admin panel.");
        }
        if (permission !== "granted") {
            throw new Error(es
                ? "No se concedió el permiso. Puedes activarlo en los ajustes de notificaciones del navegador."
                : "Permission was not granted. You can enable it in the browser notification settings.");
        }

        const config = await apiClient.adminPushConfig();
        if (!config?.enabled || !config.publicKey) {
            throw new Error(es
                ? "Las notificaciones del servidor todavía no están configuradas. Los avisos seguirán apareciendo dentro del panel."
                : "Server push notifications are not configured yet. Alerts will still appear inside the admin panel.");
        }

        const registration = await navigator.serviceWorker.register("/admin-push-sw.js", { scope: "/" });
        await registration.update().catch(() => undefined);
        const readyRegistration = await navigator.serviceWorker.ready;
        const activeRegistration = readyRegistration.scope === registration.scope ? readyRegistration : registration;
        if (!activeRegistration.active) {
            throw new Error(es
                ? "El servicio de notificaciones aún se está activando. Recarga el panel e inténtalo de nuevo."
                : "The notification service is still activating. Reload the admin panel and try again.");
        }
        let subscription = await activeRegistration.pushManager.getSubscription();
        if (!subscription) {
            subscription = await activeRegistration.pushManager.subscribe({
                userVisibleOnly: true,
                applicationServerKey: decodeApplicationServerKey(config.publicKey),
            });
        }
        await apiClient.adminSavePushSubscription(subscription.toJSON());
    }, [es]);

    useEffect(() => {
        if (!user?.id) return undefined;
        let active = true;

        const evaluateConsent = async () => {
            // Count only one login per tab/session. Refreshing the panel does not
            // consume another reminder; logging out clears this marker.
            let alreadyCounted = false;
            try { alreadyCounted = sessionStorage.getItem(sessionKey) === "yes"; } catch { /* Optional. */ }
            if (alreadyCounted) return;
            try { sessionStorage.setItem(sessionKey, "yes"); } catch { /* Optional. */ }

            if (readStorage(acceptedKey) === "yes") {
                if (active) setOpen(false);
                return;
            }

            if (typeof Notification !== "undefined" && Notification.permission === "granted") {
                try {
                    await subscribeDevice(false);
                    if (active) {
                        writeStorage(acceptedKey, "yes");
                        writeStorage(decisionKey, "accepted");
                        setOpen(false);
                    }
                } catch (requestError) {
                    if (active) {
                        setError(requestError?.message || "");
                        setOpen(true);
                    }
                }
                return;
            }

            const decision = readStorage(decisionKey);
            if (!decision) {
                if (active) setOpen(true);
            } else {
                const nextCount = Number(readStorage(reminderKey, "0")) + 1;
                writeStorage(reminderKey, String(nextCount));
                if (nextCount >= 5 && active) setOpen(true);
            }
        };

        void evaluateConsent();
        return () => { active = false; };
    }, [user?.id, acceptedKey, decisionKey, reminderKey, sessionKey, subscribeDevice]);

    const decline = () => {
        writeStorage(decisionKey, "declined");
        writeStorage(reminderKey, "0");
        setError("");
        setOpen(false);
    };

    const accept = async () => {
        setBusy(true);
        setError("");
        try {
            await subscribeDevice(true);
            writeStorage(acceptedKey, "yes");
            writeStorage(decisionKey, "accepted");
            writeStorage(reminderKey, "0");
            setOpen(false);
        } catch (requestError) {
            setError(requestError?.message || (es
                ? "No pudimos activar las notificaciones en este dispositivo."
                : "We could not enable notifications on this device."));
        } finally {
            setBusy(false);
        }
    };

    if (!open) return null;

    return (
        <div className="admin-push-consent-backdrop" role="presentation">
            <section className="admin-push-consent" role="dialog" aria-modal="true" aria-labelledby="admin-push-consent-title">
                <button type="button" className="admin-push-consent__close" onClick={decline} aria-label={es ? "Cerrar" : "Close"}>×</button>
                <span className="admin-push-consent__icon" aria-hidden="true">♧</span>
                <span className="admin-push-consent__eyebrow">{es ? "PANEL FRANKEY · AVISOS DEL ADMINISTRADOR" : "FRANKEY CONSOLE · ADMIN ALERTS"}</span>
                <h2 id="admin-push-consent-title">{es ? "¿Activar notificaciones en este dispositivo?" : "Enable notifications on this device?"}</h2>
                <p>
                    {es
                        ? <>Hola, <strong>{label}</strong>. Puedes recibir avisos de nuevas reservas, pagos, consultas y verificaciones directamente en este equipo, aunque el panel esté cerrado.</>
                        : <>Hello, <strong>{label}</strong>. Receive new reservation, payment, inquiry and identity alerts on this device, even when the admin panel is closed.</>}
                </p>
                {!supported && <p className="admin-push-consent__error">{es ? "Tu navegador no admite notificaciones web." : "Your browser does not support web notifications."}</p>}
                {permissionDenied && <div className="admin-push-consent__error" role="alert">
                    <strong>{es ? "Permiso bloqueado por el navegador" : "Permission blocked by the browser"}</strong>
                    <p>{es
                        ? "En Chrome o Brave: pulsa el icono de controles a la izquierda de la dirección web → Configuración del sitio → Notificaciones → Permitir. Después vuelve a cargar este panel. La página no puede cambiar un permiso que el navegador haya denegado."
                        : "In Chrome or Brave: click the site controls icon to the left of the address → Site settings → Notifications → Allow. Then reload this panel. A webpage cannot override a permission denied by the browser."}</p>
                    <button type="button" onClick={() => window.location.reload()} disabled={busy}>{es ? "Ya lo permití · Recargar panel" : "I allowed it · Reload panel"}</button>
                </div>}
                {error && <p className="admin-push-consent__error" role="alert">{error}</p>}
                <div className="admin-push-consent__actions">
                    <button type="button" className="admin-push-consent__decline" onClick={decline} disabled={busy}>
                        {es ? "Ahora no" : "Not now"}
                    </button>
                    <button type="button" className="admin-push-consent__accept" onClick={accept} disabled={busy || !supported || permissionDenied}>
                        {busy ? (es ? "Activando…" : "Enabling…") : (es ? "Sí, activar avisos" : "Yes, enable alerts")}
                    </button>
                </div>
                <small>{es ? "Si eliges «Ahora no», volveremos a preguntarte después de cinco inicios de sesión. Tu elección se guarda en este dispositivo." : "If you choose “Not now”, we will ask again after five logins. Your choice is stored on this device."}</small>
            </section>
        </div>
    );
}
