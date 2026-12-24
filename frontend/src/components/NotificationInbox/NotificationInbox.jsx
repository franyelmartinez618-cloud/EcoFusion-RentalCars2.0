import { useCallback, useEffect, useState } from "react";
import { apiClient } from "../../services/api";
import "./NotificationInbox.css";

export default function NotificationInbox({ language = "es", onUnreadChange }) {
    const es = language === "es";
    const [items, setItems] = useState([]);
    const [unread, setUnread] = useState(0);
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);

    const refresh = useCallback(async () => {
        try {
            const result = await apiClient.notifications();
            setItems(Array.isArray(result?.items) ? result.items : []);
            const nextUnread = Math.max(0, Number(result?.unreadCount || 0));
            setUnread(nextUnread);
            onUnreadChange?.(nextUnread);
            setError("");
        } catch (err) {
            setError(err.message || (es ? "No se pudieron cargar tus notificaciones." : "Notifications could not be loaded."));
        }
    }, [es, onUnreadChange]);

    useEffect(() => {
        const initial = window.setTimeout(() => { void refresh(); }, 0);
        const timer = window.setInterval(() => { void refresh(); }, 30000);
        return () => {
            window.clearTimeout(initial);
            window.clearInterval(timer);
        };
    }, [refresh]);

    const markRead = async (id) => {
        try {
            await apiClient.markNotificationRead(id);
            setItems((current) => current.map((item) => item.id === id ? { ...item, isRead: true } : item));
            setUnread((current) => {
                const nextUnread = Math.max(0, current - 1);
                onUnreadChange?.(nextUnread);
                return nextUnread;
            });
        } catch (err) {
            setError(err.message || (es ? "No se pudo actualizar la notificación." : "Could not update notification."));
        }
    };

    const markAllRead = async () => {
        setBusy(true);
        try {
            await apiClient.markAllNotificationsRead();
            setItems((current) => current.map((item) => ({ ...item, isRead: true })));
            setUnread(0);
            onUnreadChange?.(0);
        } catch (err) {
            setError(err.message || (es ? "No se pudieron marcar como leídas." : "Could not mark as read."));
        } finally {
            setBusy(false);
        }
    };

    return (
        <section className="account-panel notification-inbox">
            <header className="account-panel__header">
                <div>
                    <span className="account-kicker">{es ? "CENTRO DE AVISOS" : "NOTIFICATION CENTER"}</span>
                    <h2>{es ? "Tus notificaciones" : "Your notifications"}</h2>
                    <p>{unread} {es ? "sin leer" : "unread"}</p>
                </div>
                <button type="button" className="notification-inbox__read-all" onClick={markAllRead} disabled={busy || unread === 0}>
                    {es ? "Marcar todo leído" : "Mark all read"}
                </button>
            </header>
            {error && <p className="notification-inbox__error" role="alert">{error}</p>}
            {!items.length ? (
                <p className="notification-inbox__empty">{es ? "Todavía no tienes notificaciones." : "You have no notifications yet."}</p>
            ) : (
                <div className="notification-inbox__list">
                    {items.map((item) => (
                        <article className={"notification-inbox__item" + (item.isRead ? "" : " is-unread")} key={item.id}>
                            <div className="notification-inbox__item-main">
                                <strong>{item.title}</strong>
                                <p>{item.message}</p>
                                <small>{item.createdAt ? new Date(item.createdAt).toLocaleString(es ? "es-CO" : "en-US") : ""}</small>
                            </div>
                            <div className="notification-inbox__item-actions">
                                {item.link && <a href={item.link}>{es ? "Abrir" : "Open"} →</a>}
                                {!item.isRead && <button type="button" onClick={() => markRead(item.id)}>{es ? "Marcar leída" : "Mark read"}</button>}
                            </div>
                        </article>
                    ))}
                </div>
            )}
        </section>
    );
}
