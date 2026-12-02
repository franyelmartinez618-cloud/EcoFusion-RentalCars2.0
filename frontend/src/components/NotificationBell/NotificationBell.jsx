import { useCallback, useEffect, useState } from "react";
import { apiClient } from "../../services/api";
import "./NotificationBell.css";

export default function NotificationBell({ language = "es", compact = false }) {
    const es = language === "es";
    const [open, setOpen] = useState(false);
    const [items, setItems] = useState([]);
    const [unread, setUnread] = useState(0);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const refresh = useCallback(async () => {
        try {
            const result = await apiClient.notifications();
            setItems(Array.isArray(result?.items) ? result.items : []);
            setUnread(Number(result?.unreadCount || 0));
            setError("");
        } catch (err) {
            setError(err.message || (es ? "No se pudieron cargar las notificaciones." : "Notifications could not be loaded."));
        }
    }, [es]);
    useEffect(() => {
        refresh();
        const timer = window.setInterval(refresh, 30000);
        return () => window.clearInterval(timer);
    }, [refresh]);
    const markRead = async (id) => {
        try {
            await apiClient.markNotificationRead(id);
            setItems((current) => current.map((item) => item.id === id ? { ...item, isRead: true } : item));
            setUnread((current) => Math.max(0, current - 1));
        } catch (err) { setError(err.message || (es ? "No se pudo actualizar." : "Could not update notification.")); }
    };
    const markAll = async () => {
        setLoading(true);
        try {
            await apiClient.markAllNotificationsRead();
            setItems((current) => current.map((item) => ({ ...item, isRead: true })));
            setUnread(0);
        } catch (err) { setError(err.message || (es ? "No se pudieron marcar como leídas." : "Could not mark as read.")); }
        finally { setLoading(false); }
    };
    return <div className={"notification-bell" + (compact ? " notification-bell--compact" : "")}>
        <button type="button" className="notification-bell__trigger" aria-label={es ? `Notificaciones, ${unread} sin leer` : `Notifications, ${unread} unread`} aria-expanded={open} onClick={() => setOpen((value) => !value)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" /></svg>
            {unread > 0 && <span className="notification-bell__count">{unread > 99 ? "99+" : unread}</span>}
        </button>
        {open && <>
            <button type="button" className="notification-bell__scrim" aria-label={es ? "Cerrar notificaciones" : "Close notifications"} onClick={() => setOpen(false)} />
            <section className="notification-bell__panel" aria-label={es ? "Notificaciones" : "Notifications"}>
                <header><div><strong>{es ? "Notificaciones" : "Notifications"}</strong><span>{unread} {es ? "sin leer" : "unread"}</span></div><button type="button" onClick={markAll} disabled={loading || unread === 0}>{es ? "Marcar todo leído" : "Mark all read"}</button></header>
                {error && <p className="notification-bell__error" role="alert">{error}</p>}
                {items.length === 0 ? <p className="notification-bell__empty">{es ? "Todavía no tienes notificaciones." : "You have no notifications yet."}</p> :
                    <div className="notification-bell__items">{items.map((item) => <article className={"notification-bell__item" + (item.isRead ? "" : " is-unread")} key={item.id}>
                        <span className={"notification-bell__icon notification-bell__icon--" + item.kind}>{item.kind === "reservation" ? "R" : item.kind === "payment" ? "$" : item.kind === "inquiry" ? "?" : item.kind === "review" ? "★" : "•"}</span>
                        <div><strong>{item.title}</strong><p>{item.message}</p><small>{item.createdAt ? new Date(item.createdAt).toLocaleString(es ? "es-CO" : "en-US") : ""}</small>
                            <div className="notification-bell__actions">{item.link && <a href={item.link} onClick={() => { if (!item.isRead) markRead(item.id); setOpen(false); }}>{es ? "Abrir" : "Open"} →</a>}{!item.isRead && <button type="button" onClick={() => markRead(item.id)}>{es ? "Marcar leída" : "Mark read"}</button>}</div>
                        </div>
                    </article>)}</div>}
                <footer><button type="button" onClick={refresh}>{es ? "Actualizar" : "Refresh"}</button></footer>
            </section>
        </>}
    </div>;
}
