import { useCallback, useEffect, useState } from "react";
import { apiClient } from "../../services/api";
import "../NotificationInbox/NotificationInbox.css";

function decodeApplicationServerKey(value) {
    const normalized = String(value || "").replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized + "=".repeat((4 - normalized.length % 4) % 4);
    const binary = window.atob(padded);
    return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

export default function DevicePushPrompt({ language = "es", compact = false }) {
    const es = language === "es";
    const [state, setState] = useState("checking");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    const activate = useCallback(async (requestPermission = false) => {
        if (!("serviceWorker" in navigator) || !("PushManager" in window) || typeof Notification === "undefined") {
            setState("unsupported");
            return;
        }

        setBusy(true);
        setError("");
        try {
            const config = await apiClient.devicePushConfig();
            if (!config?.enabled || !config.publicKey) {
                setState("unconfigured");
                return;
            }

            let permission = Notification.permission;
            if (permission === "default" && requestPermission) {
                permission = await Notification.requestPermission();
            }
            if (permission !== "granted") {
                setState(permission === "denied" ? "denied" : "ready");
                return;
            }

            const registration = await navigator.serviceWorker.register("/push-sw.js", { scope: "/" });
            await registration.update().catch(() => undefined);
            const readyRegistration = await navigator.serviceWorker.ready;
            const activeRegistration = readyRegistration.scope === registration.scope ? readyRegistration : registration;
            if (!activeRegistration.active) {
                throw new Error(es
                    ? "El servicio de notificaciones aún se está activando. Recarga la página e inténtalo de nuevo."
                    : "The notification service is still activating. Reload the page and try again.");
            }
            let subscription = await activeRegistration.pushManager.getSubscription();
            if (!subscription) {
                subscription = await activeRegistration.pushManager.subscribe({
                    userVisibleOnly: true,
                    applicationServerKey: decodeApplicationServerKey(config.publicKey),
                });
            }
            await apiClient.saveDevicePushSubscription(subscription.toJSON());
            setState("enabled");
        } catch (err) {
            setError(err?.message || (es ? "No pudimos activar los avisos en este dispositivo." : "We could not enable alerts on this device."));
            setState("error");
        } finally {
            setBusy(false);
        }
    }, [es]);

    useEffect(() => {
        let active = true;
        Promise.resolve().then(async () => {
            if (typeof Notification !== "undefined" && Notification.permission === "granted") {
                await activate(false);
            } else if (!("serviceWorker" in navigator) || !("PushManager" in window) || typeof Notification === "undefined") {
                if (active) setState("unsupported");
            } else if (active) {
                setState(Notification.permission === "denied" ? "denied" : "ready");
            }
        });
        return () => { active = false; };
    }, [activate]);

    if (["checking", "enabled", "unsupported"].includes(state)) return null;

    return (
        <section className={"device-push-prompt" + (compact ? " device-push-prompt--compact" : "")} aria-live="polite">
            {state === "ready" && <>
                <div>
                    <strong>{es ? "Recibe avisos en este dispositivo" : "Get alerts on this device"}</strong>
                    <p>{es ? "Reservas, pagos y revisiones llegarán como notificaciones del sistema, incluso con la página cerrada." : "Reservations, payments and reviews can arrive as system notifications, even while this page is closed."}</p>
                </div>
                <button type="button" onClick={() => activate(true)} disabled={busy}>
                    {busy ? (es ? "Activando…" : "Enabling…") : (es ? "Activar una vez" : "Enable once")}
                </button>
            </>}
            {state === "unconfigured" && <p>{es ? "Las notificaciones del sistema aún no están configuradas en el servidor. Los avisos seguirán guardándose dentro de tu cuenta." : "System notifications are not configured on the server yet. Alerts will still be saved in your account."}</p>}
            {state === "denied" && <p>{es ? "En Chrome o Brave: pulsa el icono de controles a la izquierda de la dirección → Configuración del sitio → Notificaciones → Permitir. Después recarga la página. La web no puede cambiar un permiso denegado por el navegador." : "In Chrome or Brave: click the site controls icon left of the address → Site settings → Notifications → Allow. Then reload this page. A webpage cannot override a browser-denied permission."}</p>}
            {error && <p className="device-push-prompt__error" role="alert">{error}</p>}
            {state === "error" && <button type="button" onClick={() => activate(false)} disabled={busy}>{es ? "Reintentar" : "Retry"}</button>}
        </section>
    );
}
