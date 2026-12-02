import { useEffect, useState } from "react";
import { apiClient } from "../../services/api";

function formatDate(value, language) {
    if (!value) return "—";
    const date = new Date(value);
    return Number.isNaN(date.getTime())
        ? value
        : date.toLocaleString(language === "es" ? "es-CO" : "en-US", { dateStyle: "medium", timeStyle: "short" });
}

function formatDay(value, language) {
    if (!value) return "—";
    const date = new Date(`${value}T12:00:00`);
    return Number.isNaN(date.getTime())
        ? value
        : date.toLocaleDateString(language === "es" ? "es-CO" : "en-US", { dateStyle: "medium" });
}

function BookingReview({ language = "es", flash, onChanged }) {
    const es = language === "es";
    const [requests, setRequests] = useState([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState("");
    const [notes, setNotes] = useState({});
    const [working, setWorking] = useState("");
    const [tab, setTab] = useState("PENDING");

    const refresh = async (quiet = false) => {
        if (quiet) setRefreshing(true);
        else setLoading(true);
        setError("");
        try {
            const rows = await apiClient.adminBookingRequests();
            setRequests(Array.isArray(rows) ? rows : []);
        } catch (requestError) {
            setError(requestError?.message || (es ? "No pudimos cargar las solicitudes." : "We couldn't load the requests."));
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    };

    useEffect(() => {
        refresh();
        // The queue is loaded once on entry; refresh is user-triggered afterwards.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const pending = requests.filter((item) => item.reviewStatus === "PENDING");
    const history = requests.filter((item) => item.reviewStatus !== "PENDING");
    const visible = tab === "PENDING" ? pending : history;

    const openDocument = async (item) => {
        setWorking(`${item.id}:document`);
        setError("");
        try {
            const blob = await apiClient.adminBookingDocument(item.id);
            const url = URL.createObjectURL(blob);
            const anchor = document.createElement("a");
            anchor.href = url;
            anchor.download = item.filename || "driver-documents";
            document.body.appendChild(anchor);
            anchor.click();
            anchor.remove();
            window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
        } catch (requestError) {
            setError(requestError?.message || (es ? "No pudimos abrir el archivo." : "We couldn't open the file."));
        } finally {
            setWorking("");
        }
    };

    const decide = async (item, decision) => {
        const customerMessage = String(notes[item.id] || "").trim();
        if (decision === "REJECT" && customerMessage.length < 8) {
            setError(es ? "Escribe un motivo de al menos 8 caracteres para informar al cliente." : "Enter a reason of at least 8 characters for the customer.");
            return;
        }
        setWorking(item.id);
        setError("");
        try {
            await apiClient.adminDecideBookingRequest(item.id, {
                decision,
                customer_message: customerMessage,
            });
            flash?.(decision === "APPROVE"
                ? (es ? "Solicitud aprobada. Se notificó al cliente." : "Request approved. The customer was notified.")
                : (es ? "Solicitud rechazada. Se notificó al cliente." : "Request declined. The customer was notified."));
            setNotes((current) => ({ ...current, [item.id]: "" }));
            await refresh(true);
            onChanged?.();
        } catch (requestError) {
            setError(requestError?.message || (es ? "No pudimos guardar la decisión." : "We couldn't save the decision."));
        } finally {
            setWorking("");
        }
    };

    const statusLabel = (item) => item.reviewStatus === "APPROVED"
        ? (es ? "Aprobada" : "Approved")
        : item.reviewStatus === "REJECTED"
            ? (es ? "No aprobada" : "Declined")
            : (es ? "Pendiente de revisión" : "Awaiting review");

    return (
        <section className="booking-review">
            <div className="admin-panel">
                <div className="admin-panel__header">
                    <div>
                        <span className="admin-kicker">{es ? "CONTROL DE CONDUCTORES" : "DRIVER CHECKS"}</span>
                        <h2>{es ? "Revisión de solicitudes" : "Request review"}</h2>
                        <p>{es ? "Comprueba visualmente la identificación y la licencia antes de aprobar un alquiler. Los documentos se eliminan después de registrar la decisión." : "Visually check the identity document and driver's license before approving a rental. Files are deleted after a decision is recorded."}</p>
                    </div>
                    <button type="button" className="admin-button" onClick={() => refresh(true)} disabled={refreshing}>
                        {refreshing ? (es ? "Actualizando…" : "Refreshing…") : (es ? "Actualizar" : "Refresh")}
                    </button>
                </div>
                <div className="booking-review__summary">
                    <article><span>{es ? "Pendientes" : "Pending"}</span><strong>{pending.length}</strong></article>
                    <article><span>{es ? "Historial" : "History"}</span><strong>{history.length}</strong></article>
                    <article><span>{es ? "Edad mínima" : "Minimum age"}</span><strong>20+</strong></article>
                </div>
                <div className="booking-review__notice">
                    {es
                        ? "La revisión automática solo comprueba las fechas declaradas y el tipo de archivo. La autenticidad, legibilidad, identidad y correspondencia de la licencia deben comprobarse por una persona. Al aprobar, el enlace de pago seguro se genera si el servicio de cobros está disponible."
                        : "Automated checks only validate the entered dates and file format. A person must verify authenticity, legibility, identity and license eligibility. On approval, a secure payment link is created when payments are available."}
                </div>
                <div className="booking-review__tabs" role="tablist" aria-label={es ? "Solicitudes" : "Requests"}>
                    <button type="button" role="tab" aria-selected={tab === "PENDING"} className={tab === "PENDING" ? "is-active" : ""} onClick={() => setTab("PENDING")}>{es ? "Pendientes" : "Pending"} <span>{pending.length}</span></button>
                    <button type="button" role="tab" aria-selected={tab === "HISTORY"} className={tab === "HISTORY" ? "is-active" : ""} onClick={() => setTab("HISTORY")}>{es ? "Historial" : "History"} <span>{history.length}</span></button>
                </div>
                {error && <p className="booking-review__error" role="alert">{error}</p>}
                {loading ? <p className="booking-review__empty" role="status">{es ? "Cargando solicitudes…" : "Loading requests…"}</p>
                    : visible.length === 0 ? <div className="booking-review__empty"><strong>{tab === "PENDING" ? (es ? "No hay solicitudes pendientes" : "No pending requests") : (es ? "Todavía no hay decisiones" : "No decisions yet")}</strong><span>{es ? "Las nuevas solicitudes aparecerán aquí." : "New requests will appear here."}</span></div>
                        : <div className="booking-review__list">
                            {visible.map((item) => (
                                <article className="booking-review__card" key={item.id}>
                                    <div className="booking-review__card-head">
                                        <div>
                                            <span className="booking-review__reference">{item.id}</span>
                                            <h3>{item.customer || (es ? "Cliente" : "Customer")}</h3>
                                            <p>{item.email} {item.phone ? `· ${item.phone}` : ""}</p>
                                        </div>
                                        <span className={`booking-review__status booking-review__status--${String(item.reviewStatus || "PENDING").toLowerCase()}`}>{statusLabel(item)}</span>
                                    </div>
                                    <div className="booking-review__vehicle">
                                        <strong>{item.vehicle}</strong>
                                        <span>{es ? "Total estimado" : "Estimated total"}: {new Intl.NumberFormat(es ? "es-CO" : "en-US", { style: "currency", currency: item.currency || "USD", maximumFractionDigits: 2 }).format(Number(item.total || 0))}</span>
                                    </div>
                                    <div className="booking-review__facts">
                                        <div><span>{es ? "Recogida" : "Pickup"}</span><strong>{formatDate(item.pickupAt, language)}</strong><small>{item.pickupLocation || "—"}</small></div>
                                        <div><span>{es ? "Devolución" : "Return"}</span><strong>{formatDate(item.returnAt, language)}</strong><small>{item.returnLocation || "—"}</small></div>
                                        <div><span>{es ? "Edad al recoger" : "Age at pickup"}</span><strong>{item.ageAtPickup} {es ? "años" : "years"}</strong><small>{es ? "Nacimiento" : "Date of birth"}: {formatDay(item.dateOfBirth, language)}</small></div>
                                        <div><span>{es ? "Vencimiento de identificación" : "ID expiration"}</span><strong>{formatDay(item.identityExpiresAt, language)}</strong></div>
                                        <div><span>{es ? "Vencimiento de licencia" : "License expiration"}</span><strong>{formatDay(item.licenseExpiresAt, language)}</strong></div>
                                        <div><span>{es ? "Archivo recibido" : "File received"}</span><strong>{item.filename}</strong><small>{(Number(item.fileSize || 0) / (1024 * 1024)).toFixed(2)} MB · {item.contentType}</small></div>
                                    </div>
                                    {item.documentAvailable && item.reviewStatus === "PENDING" && <button type="button" className="booking-review__document" disabled={working === `${item.id}:document`} onClick={() => openDocument(item)}>
                                        {working === `${item.id}:document` ? (es ? "Preparando archivo…" : "Preparing file…") : (es ? "Descargar documento protegido" : "Download protected document")} ↓
                                    </button>}
                                    {item.reviewNote && <div className="booking-review__decision-note"><strong>{es ? "Nota de revisión" : "Review note"}</strong><p>{item.reviewNote}</p></div>}
                                    {item.reviewStatus === "PENDING" && (
                                        <>
                                            <label className="booking-review__message">
                                                {es ? "Mensaje para el cliente (obligatorio al rechazar)" : "Message to customer (required when declining)"}
                                                <textarea rows={3} maxLength={500} value={notes[item.id] || ""} onChange={(event) => setNotes((current) => ({ ...current, [item.id]: event.target.value }))} placeholder={es ? "Explica qué debe corregir o añade una nota de aprobación…" : "Explain what needs to be corrected or add an approval note…"} />
                                            </label>
                                            <div className="booking-review__actions">
                                                <button type="button" className="admin-button booking-review__reject" disabled={working === item.id} onClick={() => decide(item, "REJECT")}>{es ? "Rechazar solicitud" : "Decline request"}</button>
                                                <button type="button" className="admin-button admin-button--primary" disabled={working === item.id || !item.documentAvailable} onClick={() => decide(item, "APPROVE")}>{working === item.id ? (es ? "Guardando…" : "Saving…") : (es ? "Aprobar y preparar pago" : "Approve and prepare payment")}</button>
                                            </div>
                                        </>
                                    )}
                                </article>
                            ))}
                        </div>}
            </div>
        </section>
    );
}

export default BookingReview;
