import { useEffect, useRef, useState } from "react";
import { vehicles as seedVehicles } from "../../data";
import { useApp } from "../../context/AppContext";
import { useAppData } from "../../context/AppDataContext";
import { useAuth } from "../../context/AuthContext";
import { apiClient } from "../../services/api";
import NotificationBell from "../../components/NotificationBell/NotificationBell";
import "./Admin.css";

const PUBLIC_SITE_URL = "https://frankey-rentalscars.frankeyrcs.workers.dev/";

const moduleDefs = [
    ["overview", "◫"], ["vehicles", "▣"], ["reservations", "□"], ["payments", "$"],
    ["reviews", "★"], ["content", "▤"], ["support", "?"], ["maintenance", "⚙"], ["settings", "☷"],
];

const collectionFields = {
    vehicles: ["id", "name", "slug", "category", "pricePerDay", "seats", "transmission", "fuel", "color", "year", "luggage", "description", "features", "gallery", "location", "status", "imageUrl", "offerEnabled", "offerTitle", "offerDiscountPercent"],
    reservations: ["id", "customer", "vehicle", "pickupAt", "returnAt", "status", "total", "currency"],
    payments: ["id", "reservation", "customer", "amount", "status", "method", "date", "squareStatus"],
    reviews: ["id", "name", "email", "vehicle", "rating", "status", "quote", "createdAt"],
    support: ["id", "name", "email", "phone", "message", "status", "createdAt"],
    maintenance: ["id", "vehicle", "startAt", "endAt", "reason", "status"],
};

function labelize(value) { return value.replace(/([A-Z])/g, " $1").replace(/[_\.]/g, " ").replace(/^./, (c) => c.toUpperCase()); }
function valueType(field) { return ["price", "pricePerDay", "total", "rating", "reservations", "seats", "luggage", "year", "mileage", "stock", "vehicleId", "offerDiscountPercent"].includes(field) ? "number" : field === "date" ? "date" : ["startAt", "endAt"].includes(field) ? "datetime-local" : "text"; }

function CRUDTable({ t, title, rows = [], type, onAdd, onEdit, onDelete, allowDelete = true, allowEdit = true }) {
    const [query, setQuery] = useState("");
    const fields = collectionFields[type] || Object.keys(rows[0] || { id: "", status: "", notes: "" });
    const filtered = rows.filter((row) => !query.trim() || Object.values(row).some((value) => String(value).toLowerCase().includes(query.toLowerCase())));
    return <section className="admin-panel">
        <div className="admin-panel__header"><div><span className="admin-kicker">{t.admin.crudKicker}</span><h2>{title}</h2></div>{onAdd && <button className="admin-button admin-button--primary" type="button" onClick={onAdd}>+ {t.common.addRecord}</button>}</div>
        <div className="admin-toolbar"><label className="admin-search">⌕<input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t.admin.searchPlaceholder} /></label><span>{filtered.length} {t.common.records}</span></div>
        <div className="admin-table-wrap"><div className="admin-table-scroll"><table><thead><tr>{fields.map((field) => <th key={field}>{labelize(field)}</th>)}<th>{t.admin.actions}</th></tr></thead><tbody>{filtered.map((row) => <tr key={row.id}>{fields.map((field) => <td key={field}>{field === "rating" ? `${row[field]}/5` : ["price","total","amount"].includes(field) ? `$${row[field]}` : String(row[field] ?? "—")}</td>)}<td><div className="admin-row-actions">{allowEdit && <button type="button" onClick={() => onEdit(row)}>{t.common.edit}</button>}{allowDelete && <button type="button" onClick={() => onDelete(row.id)}>{t.common.delete}</button>}</div></td></tr>)}</tbody></table></div></div>
    </section>;
}

function Editor({ t, type, row, onCancel, onSave, vehicles = [], language }) {
    const fields = type === "maintenance" ? ["vehicleId", "startAt", "endAt", "reason", "status"] : collectionFields[type] || ["id", "status", "notes"];
    const [draft, setDraft] = useState({ ...row });
    const set = (key, value) => setDraft((current) => ({ ...current, [key]: value }));
    const save = (event) => { event.preventDefault(); onSave(draft); };
    return <div className="admin-modal-backdrop" role="presentation"><div className="admin-modal" role="dialog" aria-modal="true"><div className="admin-modal__header"><div><span className="admin-kicker">{type === "content" ? t.admin.visualContent : t.admin.crudEditor}</span><h2>{row.__new ? t.admin.add : `${t.admin.editRecord} ${row.id || t.admin.editContent}`}</h2></div><button type="button" onClick={onCancel} aria-label={t.common.close}>×</button></div><form className="admin-modal__form" onSubmit={save}>
        {fields.map((field) => <label key={field}>{labelize(field)}{type === "vehicles" && field === "offerEnabled" ? <span className="admin-switch-field"><input type="checkbox" checked={draft[field] === true || draft[field] === "true"} onChange={(event) => set(field, event.target.checked)} />{language === "es" ? "Activar promoción para este vehículo" : "Enable this vehicle offer"}</span> : type === "reservations" && field === "status" ? <select value={draft[field] ?? "PENDING"} onChange={(event) => set(field, event.target.value)}><option value="PENDING">Pending</option><option value="CONFIRMED">Confirmed</option><option value="REJECTED">Rejected</option><option value="CANCELLED">Cancelled</option><option value="ACTIVE">Active</option><option value="COMPLETED">Completed</option></select> : type === "support" && field === "status" ? <select value={draft[field] ?? "PENDING"} onChange={(event) => set(field, event.target.value)}><option value="PENDING">Pending</option><option value="IN_PROGRESS">In progress</option><option value="RESOLVED">Resolved</option></select> : type === "maintenance" && field === "status" ? <select value={draft[field] ?? "ACTIVE"} onChange={(event) => set(field, event.target.value)}><option value="ACTIVE">{language === "es" ? "Activo" : "Active"}</option><option value="CANCELLED">{language === "es" ? "Cancelado" : "Cancelled"}</option></select> : type === "reviews" && field === "status" ? <select value={draft[field] ?? "PENDING"} onChange={(event) => set(field, event.target.value)}><option value="PENDING">PENDING</option><option value="PUBLISHED">PUBLISHED</option><option value="HIDDEN">HIDDEN</option><option value="REJECTED">REJECTED</option></select> : (type === "reviews" || (type === "reservations" && field !== "status")) ? <input readOnly value={draft[field] ?? ""} /> : type === "maintenance" && field === "vehicleId" ? <select required value={draft[field] ?? ""} onChange={(event) => set(field, Number(event.target.value))}><option value="">{language === "es" ? "Selecciona un vehículo" : "Select a vehicle"}</option>{vehicles.map((vehicle) => <option key={vehicle.id} value={vehicle.id}>{vehicle.name} · #{vehicle.id}</option>)}</select> : type === "vehicles" && ["description", "features", "gallery"].includes(field) ? <textarea rows={field === "description" ? 4 : 3} placeholder={field === "features" ? (language === "es" ? "Una característica por línea" : "One feature per line") : field === "gallery" ? (language === "es" ? "Una URL segura https por línea" : "One https URL per line") : ""} value={Array.isArray(draft[field]) ? draft[field].join("\n") : draft[field] ?? ""} onChange={(event) => set(field, ["features", "gallery"].includes(field) ? event.target.value.split(/[,\n]/).map((item) => item.trim()).filter(Boolean) : event.target.value)} /> : type === "support" ? <textarea readOnly rows={field === "message" ? 6 : 2} value={draft[field] ?? ""} /> : <input required={type === "vehicles" ? ["id", "name", "slug", "seats", "transmission", "pricePerDay"].includes(field) : type === "maintenance" ? ["vehicleId", "startAt", "endAt", "reason"].includes(field) : field === "id" || field === "name"} type={valueType(field)} min={field === "offerDiscountPercent" ? 1 : undefined} max={field === "offerDiscountPercent" ? 70 : undefined} step={field === "offerDiscountPercent" ? 1 : undefined} value={valueType(field) === "datetime-local" ? String(draft[field] ?? "").slice(0, 16) : draft[field] ?? (field === "offerEnabled" ? false : "")} onChange={(event) => set(field, valueType(field) === "number" ? Number(event.target.value) : event.target.value)} />}</label>)}
        <div className="admin-modal__actions"><button className="admin-button" type="button" onClick={onCancel}>{t.common.cancel}</button><button className="admin-button admin-button--primary" type="submit">{t.common.save}</button></div>
    </form></div></div>;
}


function Overview({ t, remote, remoteErrors = [], onModule, language }) {
    const pendingReservations = remote.reservations.filter((row) => row.status === "PENDING").length;
    const now = Date.now();
    const overlapsNow = (start, end) => {
        const from = Date.parse(start || "");
        const until = Date.parse(end || "");
        return Number.isFinite(from) && Number.isFinite(until) && from <= now && until > now;
    };
    const currentReservations = remote.reservations.filter((row) => ["PENDING", "CONFIRMED", "ACTIVE"].includes(row.status) && overlapsNow(row.pickupAt || row.pickup_at, row.returnAt || row.return_at));
    const confirmedIds = new Set(currentReservations.filter((row) => ["CONFIRMED", "ACTIVE"].includes(row.status)).map((row) => String(row.vehicleId ?? row.vehicle_id ?? "")));
    const unavailableIds = new Set(currentReservations.map((row) => String(row.vehicleId ?? row.vehicle_id ?? "")));
    const maintenanceIds = new Set(remote.maintenance.filter((row) => row.status === "ACTIVE" && overlapsNow(row.startAt, row.endAt)).map((row) => String(row.vehicleId ?? "")));
    const activeVehicles = remote.vehicles.filter((row) => row.status === "ACTIVE");
    const available = activeVehicles.filter((row) => !unavailableIds.has(String(row.id)) && !maintenanceIds.has(String(row.id))).length;
    const pendingInquiries = remote.inquiries.filter((row) => row.status === "PENDING").length;
    const cards = [
        ["vehicles", remote.vehicles.length, "vehicles", remoteErrors.includes("vehicles")],
        [language === "es" ? "Disponibles" : "Available", available, "vehicles", ["vehicles", "reservations", "maintenance"].some((key) => remoteErrors.includes(key))],
        [language === "es" ? "Reservados" : "Reserved", confirmedIds.size, "reservations", remoteErrors.includes("reservations")],
        [language === "es" ? "En mantenimiento" : "In maintenance", maintenanceIds.size, "maintenance", remoteErrors.includes("maintenance")],
        [language === "es" ? "No publicados" : "Hidden", remote.vehicles.filter((row) => row.status !== "ACTIVE").length, "vehicles", remoteErrors.includes("vehicles")],
        [language === "es" ? "Reservas pendientes" : "Pending reservations", pendingReservations, "reservations", remoteErrors.includes("reservations")],
        [language === "es" ? "Consultas pendientes" : "Pending inquiries", pendingInquiries, "support", remoteErrors.includes("inquiries")],
    ];
    return <div className="admin-stat-grid">{cards.map(([label, value, module, failed]) => <button className={"admin-stat" + (failed ? " admin-stat--unavailable" : "")} key={label} type="button" onClick={() => onModule(module)}><span>{label}</span><strong>{failed ? "—" : value}</strong><small>{failed ? (language === "es" ? "No disponible · Reintentar" : "Unavailable · Retry") : t.admin.manage + " →"}</small></button>)}</div>;
}

function ContentManager({ t, app, flash, language }) {
    const [row, setRow] = useState({ ...app.content });
    const [locale, setLocale] = useState(language);
    const [group, setGroup] = useState("home");
    const fieldGroups = {
        home: [["heroEyebrow", "Etiqueta principal", false], ["heroTitle", "Título principal", false], ["heroDescription", "Descripción principal", true]],
        about: [["aboutEyebrow", "Etiqueta institucional", false], ["aboutTitle", "Título institucional", false], ["aboutDescription", "Descripción institucional", true], ["aboutMissionTitle", "Misión", false], ["aboutMissionDescription", "Descripción de misión", true]],
        contact: [["contactEyebrow", "Etiqueta de contacto", false], ["contactTitle", "Título de contacto", false], ["contactDescription", "Descripción de contacto", true], ["contactPrivacy", "Aviso de privacidad", true]],
    };
    const groups = [["home", locale === "es" ? "Inicio" : "Home"], ["about", locale === "es" ? "Nosotros" : "About us"], ["contact", locale === "es" ? "Contacto" : "Contact"]];
    const save = async () => {
        try {
            const next = { ...row };
            delete next.offers;
            delete next.offerImageUrls;
            delete next.heroImageUrl;
            delete next.featuredImageUrl;
            delete next.aboutImageUrl;
            delete next.californiaImageUrl;
            await apiClient.adminUpdateSiteConfiguration({ content: next });
            app.setContent(next);
            flash(language === "es" ? "Textos guardados." : "Copy saved.");
        } catch (error) { flash(error.message || t.admin.saveFailed || "Save failed"); }
    };
    return <section className="admin-panel admin-content-panel">
        <div className="admin-panel__header"><div><span className="admin-kicker">{t.admin.visualKicker}</span><h2>{locale === "es" ? "Textos de la página" : "Website copy"}</h2><p>{locale === "es" ? "Unos pocos textos por sección e idioma. Las imágenes, ofertas y datos de vehículos se administran en sus módulos." : "A few copy fields by section and language. Images, offers and vehicle data live in their own modules."}</p></div><button className="admin-button admin-button--primary" type="button" onClick={save}>{t.admin.saveVisuals}</button></div>
        <div className="admin-content-tabs" role="group" aria-label={locale === "es" ? "Idioma" : "Language"}>
            <button type="button" className={locale === "es" ? "is-active" : ""} onClick={() => setLocale("es")}>Español</button>
            <button type="button" className={locale === "en" ? "is-active" : ""} onClick={() => setLocale("en")}>English</button>
        </div>
        <div className="admin-content-tabs" role="tablist" aria-label={locale === "es" ? "Secciones" : "Sections"}>
            {groups.map(([key, label]) => <button type="button" role="tab" aria-selected={group === key} className={group === key ? "is-active" : ""} key={key} onClick={() => setGroup(key)}>{label}</button>)}
        </div>
        <div className="settings-grid admin-copy-fields">
            {fieldGroups[group].map(([key, label, multiline]) => <label key={key}>{label}{multiline
                ? <textarea rows={3} maxLength={800} value={row.copy?.[locale]?.[key] || ""} onChange={(event) => setRow((current) => ({ ...current, copy: { ...(current.copy || {}), [locale]: { ...(current.copy?.[locale] || {}), [key]: event.target.value } } }))} />
                : <input maxLength={140} value={row.copy?.[locale]?.[key] || ""} onChange={(event) => setRow((current) => ({ ...current, copy: { ...(current.copy || {}), [locale]: { ...(current.copy?.[locale] || {}), [key]: event.target.value } } }))} />}
            </label>)}
        </div>
    </section>;
}

function Settings({ t, settings, setSettings, flash, language }) {
    const [draft, setDraft] = useState(settings);
    useEffect(() => setDraft(settings), [settings]);
    const save = async () => {
        try {
            await apiClient.adminUpdateSiteConfiguration({ settings: draft });
            setSettings(draft);
            flash(language === "es" ? "Preferencias guardadas." : "Preferences saved.");
        } catch (error) { flash(error.message || t.admin.saveFailed || "Save failed"); }
    };
    return <section className="admin-panel">
        <div className="admin-panel__header"><div><span className="admin-kicker">{t.admin.settingsKicker}</span><h2>{language === "es" ? "Preferencias generales" : "General preferences"}</h2><p>{language === "es" ? "Nombre comercial, país, moneda y política general. La paleta visual de la web no se administra desde aquí." : "Company name, country, currency and general policy. Website colors are not managed here."}</p></div></div>
        <div className="settings-grid">
            <label>{t.admin.companyName}<input value={draft.companyName || ""} onChange={(event) => setDraft({ ...draft, companyName: event.target.value })} /></label>
            <label>{t.admin.country}<select value={draft.country || "US"} onChange={(event) => setDraft({ ...draft, country: event.target.value })}><option value="US">{t.admin.unitedStates}</option><option value="CO">{t.admin.colombia}</option></select></label>
            <label>{t.admin.currency}<select value={draft.currency || "USD"} onChange={(event) => setDraft({ ...draft, currency: event.target.value })}><option>USD</option></select></label>
            <label>{t.admin.rentalPolicy}<input value={draft.defaultRentalPolicy || ""} onChange={(event) => setDraft({ ...draft, defaultRentalPolicy: event.target.value })} /></label>
        </div>
        <div className="settings-actions"><button className="admin-button admin-button--primary" type="button" onClick={save}>{t.admin.saveSettings}</button></div>
    </section>;
}

function PaymentsManager({ t, rows, language }) {
    const [squareConfigured, setSquareConfigured] = useState(null);
    const [squareWebhookConfigured, setSquareWebhookConfigured] = useState(false);
    const [checking, setChecking] = useState(true);
    const es = language === "es";
    useEffect(() => {
        let active = true;
        apiClient.security()
            .then((status) => {
                if (!active) return;
                setSquareConfigured(Boolean(status?.squareConfigured));
                setSquareWebhookConfigured(Boolean(status?.squareWebhookConfigured));
            })
            .catch(() => active && setSquareConfigured(false))
            .finally(() => active && setChecking(false));
        return () => { active = false; };
    }, []);
    const paid = rows.filter((row) => String(row.status).toUpperCase() === "PAID");
    const pending = rows.filter((row) => String(row.status).toUpperCase() === "PENDING");
    const totalPaid = paid.reduce((sum, row) => sum + Number(row.amount || 0), 0);
    const money = (value) => new Intl.NumberFormat(es ? "es-CO" : "en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(Number(value || 0));
    const statusLabel = (status) => ({ PAID: es ? "Pagado" : "Paid", PENDING: es ? "Pendiente" : "Pending", FAILED: es ? "Fallido" : "Failed", CANCELED: es ? "Cancelado" : "Canceled" }[String(status || "").toUpperCase()] || status || "—");
    return <section className="admin-payments">
        <div className="admin-panel">
            <div className="admin-panel__header"><div><span className="admin-kicker">{es ? "COBROS Y TRANSACCIONES" : "CHECKOUT AND TRANSACTIONS"}</span><h2>{t.admin.modules.payments}</h2><p>{es ? "Consulta los pagos creados por reservas. El estado final se actualiza mediante la confirmación firmada de Square." : "Review payments created from reservations. Final status is updated by Square's signed webhook."}</p></div></div>
            <div className="admin-payment-stats">
                <article><span>{es ? "Total recibido" : "Total received"}</span><strong>{money(totalPaid)}</strong></article>
                <article><span>{es ? "Pagos confirmados" : "Confirmed payments"}</span><strong>{paid.length}</strong></article>
                <article><span>{es ? "Pendientes" : "Pending"}</span><strong>{pending.length}</strong></article>
            </div>
            <div className={squareConfigured && squareWebhookConfigured ? "admin-payment-connection is-ready" : "admin-payment-connection"}>
                <span className="admin-payment-connection__dot" />
                <div><strong>{checking ? (es ? "Comprobando Square…" : "Checking Square…") : !squareConfigured ? (es ? "Checkout no configurado" : "Checkout not configured") : squareWebhookConfigured ? (es ? "Checkout y webhook configurados" : "Checkout and webhook configured") : (es ? "Falta configurar webhook" : "Webhook setup incomplete")}</strong>
                    <p>{!squareConfigured
                        ? (es ? "Faltan el Access Token y el Location ID privados de Square. No se pueden crear cobros en línea." : "Square's private Access Token and Location ID are missing. Online checkout cannot be created.")
                        : !squareWebhookConfigured
                            ? (es ? "El checkout puede crearse, pero falta la clave de firma o la URL del webhook. Los pagos no se confirmarán automáticamente hasta completar esa configuración." : "Checkout can be created, but the webhook signature key or notification URL is missing. Payments will not be confirmed automatically until configured.")
                            : (es ? "Checkout y webhook aparecen configurados. Square notifica cada resultado a la API para confirmar pagos y generar facturas." : "Checkout and webhook appear configured. Square notifies the API of each result to confirm payments and create invoices.")}</p>
                </div>
            </div>
            <div className="admin-payment-flow"><strong>{es ? "Flujo de pago" : "Payment flow"}</strong><span>{es ? "1. El cliente crea una reserva." : "1. Customer creates a reservation."}</span><span>{es ? "2. Desde su cuenta pulsa Pagar ahora y abre el checkout seguro de Square." : "2. From their account they select Pay now and open Square's secure checkout."}</span><span>{es ? "3. Square notifica el resultado; el sistema confirma la reserva y genera la factura." : "3. Square sends the result; the system confirms the reservation and creates the invoice."}</span></div>
        </div>
        <div className="admin-panel">
            <div className="admin-panel__header"><div><span className="admin-kicker">{es ? "HISTORIAL" : "HISTORY"}</span><h2>{es ? "Transacciones" : "Transactions"}</h2></div><span className="admin-payment-count">{rows.length} {es ? "registros" : "records"}</span></div>
            {rows.length === 0 ? <div className="admin-empty-state"><strong>{es ? "Todavía no hay pagos" : "No payments yet"}</strong><p>{es ? "Los pagos aparecen cuando un cliente inicia el checkout de una reserva." : "Payments appear when a customer starts checkout for a reservation."}</p></div> :
                <div className="admin-payment-list">{rows.map((row) => <article className="admin-payment-row" key={row.id}>
                    <div className="admin-payment-row__main"><strong>{row.reservation || row.id}</strong><span>{row.customer || (es ? "Cliente" : "Customer")} · {row.provider || "Square"}</span></div>
                    <strong className="admin-payment-row__amount">{money(row.amount)}</strong>
                    <span className={"admin-payment-status admin-payment-status--" + String(row.status || "").toLowerCase()}>{statusLabel(row.status)}</span>
                    {row.checkoutUrl && String(row.status).toUpperCase() === "PENDING" && <a className="admin-payment-link" href={row.checkoutUrl} target="_blank" rel="noopener noreferrer">{es ? "Ver checkout" : "View checkout"} ↗</a>}
                </article>)}</div>}
        </div>
    </section>;
}

function Admin() {
    const { theme, language, toggleTheme, toggleLanguage, translations: t } = useApp();
    const { user, logout } = useAuth();
    const app = useAppData();
    const [remote, setRemote] = useState({ vehicles: [], reservations: [], payments: [], invoices: [], inquiries: [], maintenance: [], reviews: [] });
    const [serverReady, setServerReady] = useState(false);
    const [remoteErrors, setRemoteErrors] = useState([]);
    const [active, setActive] = useState(() => new URLSearchParams(window.location.search).get("section") || "overview");
    const [editor, setEditor] = useState(null);
    const [toast, setToast] = useState("");
    const seedStarted = useRef(false);
    useEffect(() => {
        let idleTimer;
        let signedOut = false;
        let lastRenewal = 0;
        const destination = () => (window.__ECOFUSION_ADMIN_STANDALONE__ === true || window.__FRANKEY_ADMIN_STANDALONE__ === true) ? "/" : (window.__ECOFUSION_ADMIN_BASE__ || "/admin/login");
        const expire = async () => {
            if (signedOut) return;
            signedOut = true;
            try { await logout(); } finally { window.location.replace(destination()); }
        };
        const recordActivity = () => {
            window.clearTimeout(idleTimer);
            idleTimer = window.setTimeout(expire, 15 * 60 * 1000);
            if (Date.now() - lastRenewal >= 60 * 1000) {
                lastRenewal = Date.now();
                apiClient.adminActivity().catch((error) => {
                    if ([401, 403].includes(Number(error?.status))) expire();
                });
            }
        };
        const events = ["pointerdown", "keydown", "scroll", "touchstart", "click"];
        events.forEach((name) => window.addEventListener(name, recordActivity, { passive: true }));
        recordActivity();
        return () => {
            window.clearTimeout(idleTimer);
            events.forEach((name) => window.removeEventListener(name, recordActivity));
        };
    }, [logout]);


    const refreshRemote = async () => {
        const keys = ["vehicles", "reservations", "payments", "invoices", "inquiries", "maintenance", "site", "reviews"];
        const requests = [
            apiClient.adminVehicles(), apiClient.adminReservations(), apiClient.adminPayments(),
            apiClient.adminInvoices(), apiClient.adminInquiries(), apiClient.adminMaintenance(),
            apiClient.adminSiteConfiguration(), apiClient.adminReviews(),
        ];
        const results = await Promise.allSettled(requests);
        const next = {};
        const errors = [];
        let successful = 0;
        results.forEach((result, index) => {
            const key = keys[index];
            if (result.status === "fulfilled") {
                successful += 1;
                if (key === "site") {
                    const site = result.value || {};
                    if (site.content) app.setContent(site.content);
                    if (site.settings) app.setSettings(site.settings);
                } else {
                    next[key] = Array.isArray(result.value) ? result.value : [];
                }
            } else errors.push(key);
        });
        if (Object.keys(next).length) setRemote((current) => ({ ...current, ...next }));
        setServerReady(successful > 0);
        setRemoteErrors(errors);

        // Persist the six vehicles already displayed by the public catalogue into the real database,
        // but only when the backend is reachable and has no vehicle records yet.
        if (results[0].status === "fulfilled" && Array.isArray(results[0].value) && results[0].value.length === 0 && !seedStarted.current) {
            seedStarted.current = true;
            const imports = seedVehicles.map((vehicle) => {
                let imageUrl = vehicle.imageUrl || "";
                if (!imageUrl && vehicle.image) {
                    try { imageUrl = new URL(vehicle.image, PUBLIC_SITE_URL).href; } catch { imageUrl = ""; }
                }
                return apiClient.adminCreateVehicle({
                    name: vehicle.name,
                    slug: vehicle.slug,
                    category: vehicle.category || "",
                    transmission: vehicle.transmission || "",
                    fuel: "",
                    seats: Number(vehicle.seats),
                    price_per_day: Number(vehicle.price),
                    location: "",
                    status: "ACTIVE",
                    image_url: imageUrl,
                    metadata_json: {
                        categoryLabel: vehicle.categoryLabel || "",
                        color: vehicle.color || "",
                        luggage: vehicle.luggage ?? null,
                        efficiency: vehicle.efficiency || "",
                        description: "",
                        features: [],
                        gallery: [],
                    },
                });
            });
            const seedResults = await Promise.allSettled(imports);
            const importedCount = seedResults.filter((result) => result.status === "fulfilled").length;
            const refreshedVehicles = await apiClient.adminVehicles();
            setRemote((current) => ({ ...current, vehicles: refreshedVehicles || [] }));
            if (importedCount) flash(language === "es" ? "Catálogo sincronizado con la base de datos." : "Vehicle catalogue synchronized with the database.");
        }
        return { successful, errors };
    };

    useEffect(() => {
        refreshRemote().catch(() => { setServerReady(false); setRemoteErrors(["dashboard"]); });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const flash = (message) => {
        setToast(message);
        window.clearTimeout(window.__efToast);
        window.__efToast = window.setTimeout(() => setToast(""), 3000);
    };
    const collections = {
        vehicles: remote.vehicles,
        reservations: remote.reservations,
        payments: remote.payments,
        support: remote.inquiries,
        maintenance: remote.maintenance,
        reviews: remote.reviews,
    };
    const activeErrorKey = active === "content" ? "site" : active === "support" ? "inquiries" : active;
    const titles = t.admin.modules;
    const openEditor = (type, row) => {
        const defaults = type === "maintenance"
            ? { vehicleId: "", startAt: "", endAt: "", reason: "", status: "ACTIVE" }
            : { id: type.slice(0, 3).toUpperCase() + "-" + Date.now().toString().slice(-6), status: "PENDING" };
        setEditor({ type, row: row ? { ...row } : { ...defaults, __new: true } });
    };

    const save = async (row) => {
        const type = editor.type;
        const isNew = Boolean(row.__new);
        const payload = { ...row };
        delete payload.__new;
        try {
            if (type === "vehicles") {
                const discount = Math.max(0, Math.min(70, Number(payload.offerDiscountPercent || 0)));
                const serverPayload = {
                    name: payload.name || "Vehicle",
                    slug: payload.slug || "vehicle-" + Date.now(),
                    category: payload.category || "",
                    transmission: payload.transmission?.trim() || "",
                    fuel: payload.fuel?.trim() || "",
                    seats: Number(payload.seats),
                    price_per_day: Number(payload.pricePerDay ?? payload.price),
                    location: payload.location || "",
                    status: payload.status || "HIDDEN",
                    image_url: payload.imageUrl || "",
                    metadata_json: {
                        ...(payload.metadata || {}),
                        year: payload.year ?? payload.metadata?.year ?? null,
                        color: payload.color ?? payload.metadata?.color ?? "",
                        luggage: payload.luggage ?? payload.metadata?.luggage ?? null,
                        description: payload.description || "",
                        features: Array.isArray(payload.features) ? payload.features : String(payload.features || "").split(/[\n,]/).map((item) => item.trim()).filter(Boolean),
                        gallery: Array.isArray(payload.gallery) ? payload.gallery : String(payload.gallery || "").split(/[\n,]/).map((item) => item.trim()).filter(Boolean),
                        offer_enabled: Boolean(payload.offerEnabled) && discount > 0,
                        offer_title: String(payload.offerTitle || "").trim().slice(0, 80),
                        offer_discount_percent: discount,
                    },
                };
                if (!isNew && Number.isFinite(Number(payload.id))) await apiClient.adminUpdateVehicle(Number(payload.id), serverPayload);
                else await apiClient.adminCreateVehicle(serverPayload);
            } else if (type === "maintenance") {
                if (isNew) await apiClient.adminCreateMaintenance({ vehicle_id: Number(payload.vehicleId), start_at: payload.startAt, end_at: payload.endAt, reason: payload.reason });
                else await apiClient.adminUpdateMaintenance(payload.id, payload.status);
            } else if (type === "reservations") {
                await apiClient.adminUpdateReservation(payload.id, payload.status);
            } else if (type === "support") {
                await apiClient.adminUpdateInquiryStatus(payload.id, payload.status);
            } else if (type === "reviews") {
                await apiClient.adminUpdateReview(payload.id, payload.status);
            }
            await refreshRemote();
            setEditor(null);
            flash((t.admin.saved || "Saved") + " " + (titles[type] || type) + ".");
        } catch (error) {
            flash(error.message || t.admin.saveFailed || "Save failed");
        }
    };

    const remove = async (type, id) => {
        try {
            if (type === "vehicles" && Number.isFinite(Number(id))) {
                await apiClient.adminDeleteVehicle(Number(id));
                await refreshRemote();
                flash((language === "es" ? "Vehículo eliminado: " : "Vehicle deleted: ") + id);
            } else if (type === "reviews") {
                await apiClient.adminUpdateReview(id, "HIDDEN");
                await refreshRemote();
            }
        } catch (error) {
            flash(error.message || (language === "es" ? "No se pudo completar la operación." : "The operation could not be completed."));
        }
    };

    return <div className="admin-app">
        <aside className="admin-sidebar">
            <div className="admin-brand"><img src="/frankey-selected-logo.webp?v=2" alt="Frankey RentalsCars" width={640} height={213} style={{ width: "min(100%, 200px)", height: "auto", maxHeight: "none", aspectRatio: "640 / 213", objectFit: "contain", flex: "0 1 auto" }}/><div><small>{t.admin.console}</small></div></div>
            <nav>{moduleDefs.map(([key, icon]) => <button key={key} className={active === key ? "is-active" : ""} type="button" onClick={() => setActive(key)}><span>{icon}</span>{titles[key]}</button>)}</nav>
            <a className="admin-back" href={PUBLIC_SITE_URL}>← {t.common.backToWebsite}</a>
        </aside>
        <main className="admin-main">
            <header className="admin-topbar">
                <div><span>ADMIN / {String(titles[active] || active).toUpperCase()}</span><h1>{titles[active] || active}</h1></div>
                <div className="admin-topbar__actions">
                    <span className="admin-status"><i /> {serverReady ? (language === "es" ? "Conectado" : "Connected") : (language === "es" ? "Conexión pendiente" : "Connecting")}</span>
                    <div className="admin-controls" aria-label={t.admin.console + " controls"}>
                        <button type="button" className="admin-control" onClick={toggleLanguage} aria-label={t.common.changeLanguage || "Change language"}><span className="admin-control__label">{t.admin.language}</span><strong>{language.toUpperCase()}</strong></button>
                        <button type="button" className="admin-control admin-control--theme" onClick={toggleTheme} aria-label={t.common.changeTheme || "Change theme"}><span className="admin-control__icon">{theme === "light" ? "☾" : "☀"}</span><span>{theme === "light" ? t.admin.dark : t.admin.light}</span></button>
                    </div>
                    <NotificationBell language={language} compact pushAdmin />
                    <button type="button" className="admin-control admin-refresh-control" onClick={() => refreshRemote()} title={language === "es" ? "Actualizar datos" : "Refresh data"}>↻</button>
                    <span className="admin-user">{user?.email}</span>
                    <button type="button" className="admin-logout" onClick={async () => { await logout(); window.location.href = (window.__ECOFUSION_ADMIN_STANDALONE__ === true || window.__FRANKEY_ADMIN_STANDALONE__ === true) ? "/" : (window.__ECOFUSION_ADMIN_BASE__ || "/admin/login"); }}>{t.common.signOut}</button>
                    <a href={PUBLIC_SITE_URL}>{t.common.viewSite}</a>
                </div>
            </header>
            <div className="admin-content">
                {remoteErrors.includes(activeErrorKey) && <div className="admin-module-warning" role="alert">
                    <span>{language === "es" ? "No se pudieron cargar los datos de esta sección." : "This section's data could not be loaded."}</span>
                    <button type="button" onClick={() => refreshRemote()}>{language === "es" ? "Reintentar" : "Retry"}</button>
                </div>}
                {!serverReady && <div className="admin-module-warning" role="status">{language === "es" ? "Conectando con los datos del negocio…" : "Connecting to business data…"}</div>}
                {active === "overview" && <Overview t={t} remote={remote} remoteErrors={remoteErrors} onModule={setActive} language={language} />}
                {active === "vehicles" && <CRUDTable t={t} title={titles.vehicles} rows={collections.vehicles} type="vehicles" onAdd={() => openEditor("vehicles")} onEdit={(row) => openEditor("vehicles", row)} onDelete={(id) => remove("vehicles", id)} allowEdit allowDelete />}
                {active === "reservations" && <CRUDTable t={t} title={titles.reservations} rows={collections.reservations} type="reservations" onEdit={(row) => openEditor("reservations", row)} allowEdit allowDelete={false} />}
                {active === "payments" && <PaymentsManager t={t} rows={collections.payments} language={language} />}

                {active === "reviews" && <section className="admin-panel"><div className="admin-panel__header"><div><span className="admin-kicker">{language === "es" ? "OPINIONES DE CLIENTES" : "CUSTOMER REVIEWS"}</span><h2>{language === "es" ? "Revisión antes de publicar" : "Moderate before publishing"}</h2><p>{language === "es" ? "Las valoraciones pendientes no aparecen en la web hasta que las publiques." : "Pending reviews stay private until you publish them."}</p></div></div><CRUDTable t={t} title={titles.reviews} rows={collections.reviews} type="reviews" onEdit={(row) => openEditor("reviews", row)} allowEdit allowDelete={false}/></section>}
                {active === "support" && <section><p className="admin-notice">{language === "es" ? "Los mensajes enviados desde Contacto aparecen aquí para seguimiento. Actualiza su estado cuando los atiendas." : "Messages sent from Contact appear here for follow-up. Update the status as you handle them."}</p><CRUDTable t={t} title={titles.support} rows={collections.support} type="support" onEdit={(row) => openEditor("support", row)} allowEdit allowDelete={false}/></section>}
                {active === "maintenance" && <section><p className="admin-notice">{language === "es" ? "Programa un periodo en el que un vehículo no estará disponible. El sistema evita solaparlo con reservas activas." : "Schedule a period when a vehicle is unavailable. The system prevents overlap with active reservations."}</p><CRUDTable t={t} title={titles.maintenance} rows={collections.maintenance} type="maintenance" onAdd={() => openEditor("maintenance")} onEdit={(row) => openEditor("maintenance", row)} allowEdit allowDelete={false}/></section>}
                {active === "content" && <ContentManager t={t} app={app} flash={flash} language={language}/>}
                {active === "settings" && <Settings t={t} settings={app.settings} setSettings={app.setSettings} flash={flash}/>}
                {toast && <div className="admin-toast" role="status">{toast}</div>}
                {editor && <Editor t={t} type={editor.type} row={editor.row} vehicles={remote.vehicles} language={language} onCancel={() => setEditor(null)} onSave={save}/>}
            </div>
        </main>
    </div>;
}

export default Admin;
