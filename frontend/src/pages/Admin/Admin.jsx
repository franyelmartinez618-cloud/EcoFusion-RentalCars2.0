import { useEffect, useRef, useState } from "react";
import { vehicles as seedVehicles } from "../../data";
import { useApp } from "../../context/AppContext";
import { useAppData } from "../../context/AppDataContext";
import { useAuth } from "../../context/AuthContext";
import { apiClient } from "../../services/api";
import AdminNotificationConsent from "../../components/AdminNotificationConsent/AdminNotificationConsent";
import MediaEmbed from "../../components/MediaEmbed/MediaEmbed";
import AdminSecuritySettings from "../../components/AdminSecuritySettings/AdminSecuritySettings";
import AdminVehicleEditor from "../../components/AdminVehicleEditor/AdminVehicleEditor";

import NotificationInbox from "../../components/NotificationInbox/NotificationInbox";
import "./Admin.css";

const PUBLIC_SITE_URL = "https://frankey-rentalscars.frankeyrcs.workers.dev/";

const moduleDefs = [
    ["overview", "◫"], ["vehicles", "▣"], ["reservations", "□"], ["customers", "♙"], ["identity", "✓"], ["payments", "$"],
    ["reviews", "★"], ["content", "▤"], ["support", "?"], ["maintenance", "⚙"], ["security", "⌑"], ["notifications", "◉"],
];

const collectionFields = {
    vehicles: ["id", "name", "slug", "category", "pricePerDay", "seats", "transmission", "fuel", "color", "year", "luggage", "description", "features", "gallery", "location", "status", "imageUrl", "offerEnabled", "offerTitle", "offerDiscountPercent"],
    reservations: ["id", "customer", "vehicle", "pickupAt", "returnAt", "identityStatus", "agreementStatus", "status", "total", "currency"],
    customers: ["id", "name", "email", "phone", "status", "contactVerified", "phoneVerified", "ageVerified", "identityStatus", "createdAt"],
    payments: ["id", "reservation", "customer", "amount", "status", "method", "date", "squareStatus"],
    reviews: ["id", "name", "email", "vehicle", "rating", "status", "quote", "createdAt"],
    support: ["id", "name", "email", "phone", "message", "status", "createdAt"],
    maintenance: ["id", "vehicle", "startAt", "endAt", "reason", "status"],
};

function labelize(value) { return value.replace(/([A-Z])/g, " $1").replace(/[_.]/g, " ").replace(/^./, (c) => c.toUpperCase()); }
function valueType(field) { return ["price", "pricePerDay", "total", "rating", "reservations", "seats", "luggage", "year", "mileage", "stock", "vehicleId", "offerDiscountPercent"].includes(field) ? "number" : field === "date" ? "date" : ["startAt", "endAt"].includes(field) ? "datetime-local" : "text"; }

function CRUDTable({ t, title, rows = [], type, onAdd, onEdit, onDelete, allowDelete = true, allowEdit = true, language = "es" }) {
    const [query, setQuery] = useState("");
    const fields = collectionFields[type] || Object.keys(rows[0] || { id: "", status: "", notes: "" });
    const es = language === "es";
    const identityStatusLabels = es
        ? { verified: "Verificada", pending: "En revisión", review: "Revisión manual", failed: "No aprobada", not_started: "Sin iniciar" }
        : { verified: "Verified", pending: "In review", review: "Manual review", failed: "Not approved", not_started: "Not started" };
    const customerFieldLabels = es
        ? { id: "ID", name: "Nombre", email: "Correo electrónico", phone: "Teléfono", status: "Estado", contactVerified: "Contacto verificado", phoneVerified: "Teléfono verificado", ageVerified: "Edad mínima cumplida", identityStatus: "Estado de identidad", createdAt: "Fecha de creación" }
        : { id: "ID", name: "Name", email: "Email", phone: "Phone", status: "Status", contactVerified: "Contact verified", phoneVerified: "Phone verified", ageVerified: "Minimum age met", identityStatus: "Identity status", createdAt: "Created at" };
    const agreementLabels = es
        ? { SIGNED: "Contrato firmado", PENDING: "Pendiente de firma", NOT_STARTED: "Sin iniciar" }
        : { SIGNED: "Agreement signed", PENDING: "Awaiting signature", NOT_STARTED: "Not started" };
    const yesNo = (value) => value ? (es ? "Sí" : "Yes") : (es ? "No" : "No");
    const filtered = rows.filter((row) => !query.trim() || Object.values(row).some((value) => String(value).toLowerCase().includes(query.toLowerCase())));

    if (type === "vehicles") {
        const es = language === "es";
        const statusLabels = {
            ACTIVE: es ? "Publicado" : "Published",
            HIDDEN: es ? "No publicado" : "Unpublished",
            MAINTENANCE: es ? "En mantenimiento" : "In maintenance",
        };
        return <section className="admin-panel">
            <div className="admin-panel__header">
                <div><span className="admin-kicker">{t.admin.crudKicker}</span><h2>{title}</h2><p>{es ? "Una ficha clara por vehículo. Abre Editar para modificar todos sus datos, fotografías, características y ofertas." : "One clear card per vehicle. Open Edit to update its details, photos, features and offers."}</p></div>
                {onAdd && <button className="admin-button admin-button--primary" type="button" onClick={onAdd}>+ {t.common.addRecord}</button>}
            </div>
            <div className="admin-toolbar">
                <label className="admin-search">⌕<input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t.admin.searchPlaceholder} /></label>
                <span>{filtered.length} {t.common.records}</span>
            </div>
            <div className="admin-vehicle-list">
                {filtered.length === 0 && <div className="admin-vehicle-list__empty">{es ? "No hay vehículos que coincidan con la búsqueda." : "No vehicles match this search."}</div>}
                {filtered.map((row) => {
                    const image = row.imageUrl || row.image_url || row.image || "";
                    const rawPrice = row.pricePerDay ?? row.price_per_day ?? row.price;
                    const amount = Number(rawPrice);
                    const price = Number.isFinite(amount) ? new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(amount) : (es ? "Consultar precio" : "Price on request");
                    const status = String(row.status || "HIDDEN").toUpperCase();
                    const isOffer = row.offerEnabled === true || row.offer_enabled === true || row.offerEnabled === "true" || row.offer_enabled === "true";
                    const category = row.categoryLabel || row.category || (es ? "Vehículo" : "Vehicle");
                    const description = String(row.description || "").trim();
                    const featureCount = Array.isArray(row.features) ? row.features.length : 0;
                    return <article className="admin-vehicle-row" key={row.id ?? row.slug}>
                        <div className="admin-vehicle-row__image">
                            {image ? <img src={image} alt={row.name || "Vehicle"} loading="lazy" decoding="async" /> : <span aria-hidden="true">FR</span>}
                        </div>
                        <div className="admin-vehicle-row__content">
                            <div className="admin-vehicle-row__title">
                                <div><strong>{row.name || (es ? "Vehículo sin nombre" : "Unnamed vehicle")}</strong><span>{category}{row.year ? " · " + row.year : ""}</span></div>
                                <span className={"admin-vehicle-status admin-vehicle-status--" + status.toLowerCase()}>{statusLabels[status] || status}</span>
                            </div>
                            {description && <p>{description.length > 150 ? description.slice(0, 147) + "…" : description}</p>}
                            <div className="admin-vehicle-row__meta">
                                <strong>{price}<small> / {es ? "día" : "day"}</small></strong>
                                {row.seats != null && <span>{row.seats} {es ? "asientos" : "seats"}</span>}
                                {row.transmission && <span>{row.transmission}</span>}
                                {featureCount > 0 && <span>{featureCount} {es ? "características" : "features"}</span>}
                                {isOffer && <span className="admin-vehicle-offer-tag">{row.offerTitle || (es ? "Oferta activa" : "Active offer")}{Number(row.offerDiscountPercent || row.offer_discount_percent) > 0 ? " · -" + Number(row.offerDiscountPercent || row.offer_discount_percent) + "%" : ""}</span>}
                            </div>
                        </div>
                        <div className="admin-vehicle-row__actions">
                            {allowEdit && <button type="button" className="admin-vehicle-edit" onClick={() => onEdit(row)}>{t.common.edit}</button>}
                            {allowDelete && <button type="button" className="admin-vehicle-delete" onClick={() => onDelete(row.id)}>{t.common.delete}</button>}
                        </div>
                    </article>;
                })}
            </div>
        </section>;
    }

    return <section className="admin-panel">
        <div className="admin-panel__header"><div><span className="admin-kicker">{t.admin.crudKicker}</span><h2>{title}</h2></div>{onAdd && <button className="admin-button admin-button--primary" type="button" onClick={onAdd}>+ {t.common.addRecord}</button>}</div>
        <div className="admin-toolbar"><label className="admin-search">⌕<input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t.admin.searchPlaceholder} /></label><span>{filtered.length} {t.common.records}</span></div>
        <div className="admin-table-wrap"><div className={`admin-table-scroll admin-table-scroll--${type}`} role="region" tabIndex={0} aria-label={type === "customers" ? (es ? "Tabla de clientes. Desliza horizontalmente para ver todas las columnas." : "Customer table. Scroll horizontally to view all columns.") : title}><table><thead><tr>{fields.map((field) => <th key={field}>{type === "customers" ? (customerFieldLabels[field] || labelize(field)) : labelize(field)}</th>)}{(allowEdit || allowDelete) && <th>{t.admin.actions}</th>}</tr></thead><tbody>
            {filtered.length === 0 && <tr><td colSpan={fields.length + (allowEdit || allowDelete ? 1 : 0)} className="admin-table-empty">{type === "customers" ? (es ? "Todavía no hay cuentas de clientes registradas." : "No customer accounts have been registered yet.") : (es ? "No se encontraron registros." : "No records found.")}</td></tr>}
            {filtered.map((row) => <tr key={row.id}>{fields.map((field) => <td key={field}>{field === "rating" ? `${row[field]}/5` : field === "identityStatus" ? (identityStatusLabels[String(row[field] || "not_started")] || identityStatusLabels.not_started) : field === "agreementStatus" ? (agreementLabels[String(row[field] || "NOT_STARTED").toUpperCase()] || String(row[field] || "—")) : type === "customers" && ["contactVerified","phoneVerified","ageVerified"].includes(field) ? yesNo(row[field]) : type === "customers" && field === "status" ? ({ACTIVE: es ? "Activa" : "Active", PENDING_REGISTRATION: es ? "Registro pendiente" : "Registration pending", INACTIVE: es ? "Inactiva" : "Inactive", DELETED: es ? "Eliminada" : "Deleted"}[String(row[field] || "").toUpperCase()] || String(row[field] || "—")) : type === "customers" && field === "role" ? (row[field] === "admin" ? (es ? "Administración" : "Administrator") : (es ? "Cliente" : "Customer")) : ["price","total","amount"].includes(field) ? `${row[field]}` : String(row[field] ?? "—")}</td>)}{(allowEdit || allowDelete) && <td><div className="admin-row-actions">{allowEdit && <button type="button" onClick={() => onEdit(row)}>{t.common.edit}</button>}{allowDelete && <button type="button" onClick={() => onDelete(row.id)}>{t.common.delete}</button>}</div></td>}</tr>)}
        </tbody></table></div>{type === "customers" && <p className="admin-table-scroll-hint">{es ? "Desliza la barra inferior hacia los lados para consultar Email, Teléfono, verificación y fecha de creación." : "Use the horizontal scrollbar below to view email, phone, verification and creation date."}</p>}</div>
    </section>;
}
function Editor({ t, type, row, onCancel, onSave, vehicles = [], language }) {
    const fields = type === "maintenance" ? ["vehicleId", "startAt", "endAt", "reason", "status"] : type === "reservations" ? [...collectionFields.reservations, "reviewReason"] : collectionFields[type] || ["id", "status", "notes"];
    const [draft, setDraft] = useState({ ...row });
    const set = (key, value) => setDraft((current) => ({ ...current, [key]: value }));
    const save = (event) => { event.preventDefault(); onSave(draft); };
    return <div className="admin-modal-backdrop" role="presentation"><div className="admin-modal" role="dialog" aria-modal="true"><div className="admin-modal__header"><div><span className="admin-kicker">{type === "content" ? t.admin.visualContent : t.admin.crudEditor}</span><h2>{row.__new ? t.admin.add : `${t.admin.editRecord} ${row.id || t.admin.editContent}`}</h2></div><button type="button" onClick={onCancel} aria-label={t.common.close}>×</button></div><form className="admin-modal__form" onSubmit={save}>
        {fields.map((field) => <label key={field}>{labelize(field)}{type === "vehicles" && field === "offerEnabled" ? <span className="admin-switch-field"><input type="checkbox" checked={draft[field] === true || draft[field] === "true"} onChange={(event) => set(field, event.target.checked)} />{language === "es" ? "Activar promoción para este vehículo" : "Enable this vehicle offer"}</span> : type === "vehicles" && field === "status" ? <select value={draft[field] || "HIDDEN"} onChange={(event) => set(field, event.target.value)}><option value="ACTIVE">{language === "es" ? "Publicado / activo" : "Published / active"}</option><option value="HIDDEN">{language === "es" ? "Oculto / no publicado" : "Hidden / unpublished"}</option><option value="MAINTENANCE">{language === "es" ? "En mantenimiento" : "Under maintenance"}</option></select> : type === "reservations" && field === "status" ? <select value={draft[field] ?? "PENDING"} onChange={(event) => set(field, event.target.value)}><option value="PENDING">{language === "es" ? "Pendiente de revisión" : "Awaiting review"}</option><option value="CONFIRMED">{language === "es" ? "Aprobar solicitud" : "Approve request"}</option><option value="REJECTED">{language === "es" ? "Rechazar solicitud" : "Reject request"}</option><option value="CANCELLED">{language === "es" ? "Cancelar" : "Cancel"}</option><option value="ACTIVE">{language === "es" ? "En curso" : "Active"}</option><option value="COMPLETED">{language === "es" ? "Completada" : "Completed"}</option></select> : type === "support" && field === "status" ? <select value={draft[field] ?? "PENDING"} onChange={(event) => set(field, event.target.value)}><option value="PENDING">Pending</option><option value="IN_PROGRESS">In progress</option><option value="RESOLVED">Resolved</option></select> : type === "maintenance" && field === "status" ? <select value={draft[field] ?? "ACTIVE"} onChange={(event) => set(field, event.target.value)}><option value="ACTIVE">{language === "es" ? "Activo" : "Active"}</option><option value="CANCELLED">{language === "es" ? "Cancelado" : "Cancelled"}</option></select> : type === "reviews" && field === "status" ? <select value={draft[field] ?? "PENDING"} onChange={(event) => set(field, event.target.value)}><option value="PENDING">PENDING</option><option value="PUBLISHED">PUBLISHED</option><option value="HIDDEN">HIDDEN</option><option value="REJECTED">REJECTED</option></select> : type === "reservations" && field === "reviewReason" ? <textarea rows={3} maxLength={500} placeholder={language === "es" ? "Obligatorio al rechazar: explica qué debe corregir el cliente." : "Required when rejecting: explain what the customer needs to correct."} value={draft[field] ?? ""} onChange={(event) => set(field, event.target.value)} /> : (type === "reviews" || (type === "reservations" && field !== "status" && field !== "reviewReason")) ? <input readOnly value={draft[field] ?? ""} /> : type === "maintenance" && field === "vehicleId" ? <select required value={draft[field] ?? ""} onChange={(event) => set(field, Number(event.target.value))}><option value="">{language === "es" ? "Selecciona un vehículo" : "Select a vehicle"}</option>{vehicles.map((vehicle) => <option key={vehicle.id} value={vehicle.id}>{vehicle.name} · #{vehicle.id}</option>)}</select> : type === "vehicles" && ["description", "features", "gallery"].includes(field) ? <textarea rows={field === "description" ? 4 : 3} placeholder={field === "features" ? (language === "es" ? "Una característica por línea" : "One feature per line") : field === "gallery" ? (language === "es" ? "Una URL segura https por línea" : "One https URL per line") : ""} value={Array.isArray(draft[field]) ? draft[field].join("\n") : draft[field] ?? ""} onChange={(event) => set(field, ["features", "gallery"].includes(field) ? event.target.value.split(/[,\n]/).map((item) => item.trim()).filter(Boolean) : event.target.value)} /> : type === "support" ? <textarea readOnly rows={field === "message" ? 6 : 2} value={draft[field] ?? ""} /> : <input required={type === "vehicles" ? ["id", "name", "slug", "seats", "transmission", "pricePerDay"].includes(field) : type === "maintenance" ? ["vehicleId", "startAt", "endAt", "reason"].includes(field) : field === "id" || field === "name"} type={valueType(field)} min={field === "offerDiscountPercent" ? 1 : undefined} max={field === "offerDiscountPercent" ? 70 : undefined} step={field === "offerDiscountPercent" ? 1 : undefined} value={valueType(field) === "datetime-local" ? String(draft[field] ?? "").slice(0, 16) : draft[field] ?? (field === "offerEnabled" ? false : "")} onChange={(event) => set(field, valueType(field) === "number" ? Number(event.target.value) : event.target.value)} />}</label>)}
        <div className="admin-modal__actions"><button className="admin-button" type="button" onClick={onCancel}>{t.common.cancel}</button><button className="admin-button admin-button--primary" type="submit">{t.common.save}</button></div>
    </form></div></div>;
}


function Overview({ t, remote, remoteErrors = [], onModule, language, now }) {
    const pendingReservations = remote.reservations.filter((row) => row.status === "PENDING").length;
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
    const es = language === "es";
    const [row, setRow] = useState({ ...app.content });
    const [locale, setLocale] = useState(language);
    const [group, setGroup] = useState("home");
    const [legalSettings, setLegalSettings] = useState({ companyName: "FRANKEY RentalsCars" });
    const [legalSettingsLoading, setLegalSettingsLoading] = useState(true);
    const [legalSettingsError, setLegalSettingsError] = useState("");

    useEffect(() => {
        let active = true;
        apiClient.adminSiteConfiguration()
            .then((result) => {
                if (active) setLegalSettings(result?.settings || {});
            })
            .catch((error) => {
                if (active) setLegalSettingsError(error.message || (es ? "No se pudieron cargar los datos legales." : "Could not load legal business details."));
            })
            .finally(() => { if (active) setLegalSettingsLoading(false); });
        return () => { active = false; };
    }, [es]);
    const fieldGroups = {
        home: [
            ["heroEyebrow", es ? "Texto pequeño sobre el título" : "Small text above the headline", false],
            ["heroTitle", es ? "Título principal grande" : "Main headline", false],
            ["heroDescription", es ? "Descripción que aparece debajo del título" : "Description below the headline", true],
        ],
        about: [],
        contact: [
            ["contactEyebrow", es ? "Texto pequeño sobre Contacto" : "Small Contact label", false],
            ["contactTitle", es ? "Título principal de Contacto" : "Contact headline", false],
            ["contactDescription", es ? "Texto de presentación de Contacto" : "Contact introduction", true],
            ["contactPrivacy", es ? "Aviso de privacidad" : "Privacy notice", true],
        ],
    };
    const groups = [["home", es ? "Inicio" : "Home"], ["about", es ? "Nosotros" : "About us"], ["contact", es ? "Contacto" : "Contact"], ["legal", es ? "Contrato" : "Rental agreement"]];
    const media = group === "home"
        ? { urlKey: "heroImageUrl", typeKey: "heroMediaType", title: es ? "Imagen o vídeo principal" : "Homepage image or video", empty: es ? "Todavía no hay contenido visual vinculado. Cuando guardes una URL válida, aparecerá aquí y en la página pública." : "No visual content is linked yet. After you save a valid URL, it will appear here and on the public page." }
        : group === "about"
            ? { urlKey: "aboutImageUrl", typeKey: "aboutMediaType", title: es ? "Imagen o vídeo de Nosotros" : "About section image or video", empty: es ? "Este espacio está vacío. Añade una imagen o vídeo y guárdalo para publicarlo." : "This space is empty. Add an image or video URL and save to publish it." }
            : null;

    const updateCopy = (key, value) => setRow((current) => ({
        ...current,
        copy: {
            ...(current.copy || {}),
            [locale]: { ...(current.copy?.[locale] || {}), [key]: value },
        },
    }));

    const save = async () => {
        try {
            const next = { ...row };
            await apiClient.adminUpdateSiteConfiguration({ content: next, settings: legalSettings });
            app.setContent(next);
            flash(es ? "Contenido y datos del contrato guardados." : "Website and agreement details saved.");
        } catch (error) {
            flash(error.message || t.admin.saveFailed || "Save failed");
        }
    };

    const mediaUrl = media ? String(row[media.urlKey] || "") : "";
    const mediaType = media ? (row[media.typeKey] === "video" ? "video" : "image") : "image";

    return <section className="admin-panel admin-content-panel">
        <div className="admin-panel__header">
            <div>
                <span className="admin-kicker">{es ? "CONTENIDO DEL SITIO" : "WEBSITE CONTENT"}</span>
                <h2>{es ? "Textos y contenido visual" : "Website text and media"}</h2>
                <p>{es ? "Edita el texto que aparece en Inicio, Nosotros y Contacto. Los vehículos y las ofertas se administran en sus propios módulos." : "Edit the copy shown on Home, About and Contact. Vehicles and offers are managed in their own modules."}</p>
            </div>
            <button className="admin-button admin-button--primary" type="button" onClick={save}>{es ? "Guardar cambios" : "Save changes"}</button>
        </div>
        <div className="admin-content-tabs" role="group" aria-label={es ? "Idioma" : "Language"}>
            <button type="button" className={locale === "es" ? "is-active" : ""} onClick={() => setLocale("es")}>Español</button>
            <button type="button" className={locale === "en" ? "is-active" : ""} onClick={() => setLocale("en")}>English</button>
        </div>
        <div className="admin-content-tabs" role="tablist" aria-label={es ? "Secciones" : "Sections"}>
            {groups.map(([key, label]) => <button type="button" role="tab" aria-selected={group === key} className={group === key ? "is-active" : ""} key={key} onClick={() => setGroup(key)}>{label}</button>)}
        </div>
        {group === "about" ? (
            <p className="admin-about-template-note">{es ? "La sección Nosotros utiliza la presentación visual de FRANKEY. Aquí solo puedes cambiar su imagen o vídeo; los cuadros de texto se han retirado para simplificar el panel." : "The About section uses the FRANKEY branded layout. You can change its image or video here; the copy fields have been removed to keep the panel simple."}</p>
        ) : group === "legal" ? (
            <div className="admin-copy-fields admin-legal-settings">
                {[
                    ["companyName", es ? "Nombre comercial" : "Trade name", "text", 160],
                    ["legalEntityName", es ? "Nombre legal del arrendador (obligatorio)" : "Rental operator's legal name (required)", "text", 200],
                    ["businessAddress", es ? "Domicilio físico en California donde se alquila o entrega el vehículo (obligatorio)" : "California business address where the vehicle is rented or delivered (required)", "text", 500],
                    ["businessPhone", es ? "Teléfono comercial (recomendado)" : "Business phone (recommended)", "tel", 40],
                    ["businessEmail", es ? "Correo comercial (recomendado)" : "Business email (recommended)", "email", 254],
                    ["businessLicenseNumber", es ? "Licencia comercial local: número y ciudad/condado (si aplica)" : "Local business licence: number and city/county (if applicable)", "text", 100],
                    ["defaultRentalPolicy", es ? "Condiciones reales del alquiler (obligatorias para firmar)" : "Actual rental terms (required before signing)", "textarea", 3000],
                ].map(([key, label, type, maxLength]) => (
                    <label key={key} className="admin-copy-field">
                        <span>{label}</span>
                        {type === "textarea"
                            ? <textarea rows={5} maxLength={maxLength} value={legalSettings[key] || ""} onChange={(event) => setLegalSettings((current) => ({ ...current, [key]: event.target.value }))} />
                            : <input type={type} maxLength={maxLength} value={legalSettings[key] || ""} onChange={(event) => setLegalSettings((current) => ({ ...current, [key]: event.target.value }))} />}
                    </label>
                ))}
                <p className="admin-about-template-note">
                    {legalSettingsLoading
                        ? (es ? "Cargando datos legales…" : "Loading legal details…")
                        : legalSettingsError
                            ? legalSettingsError
                            : (legalSettings.legalEntityName && legalSettings.businessAddress && String(legalSettings.defaultRentalPolicy || "").trim().length >= 80
                                ? (es ? "Identidad y condiciones completas: nombre legal del arrendador, domicilio físico de California y condiciones reales del alquiler. Teléfono y correo son contactos recomendados. Confirma que cada cláusula describe exactamente la operación y que los cargos obligatorios aparecen en el presupuesto. Esta revisión técnica no es una opinión jurídica emitida por un abogado autorizado." : "Identity and rental terms complete: legal rental operator name, California business address and actual rental terms. Phone and email are recommended contacts. Ensure every clause matches the real operation and mandatory charges appear in the quote. This technical review is not a legal opinion issued by a licensed attorney.")
                                : (es ? "La firma permanece bloqueada hasta completar el nombre legal, el domicilio físico de California y al menos 80 caracteres de condiciones reales del alquiler. Indica millas, combustible, depósito, devolución, limpieza, peajes, cancelación y cargos; escribe «No aplica» cuando sea cierto. No inventes datos. Teléfono y correo no son requisitos de este bloqueo." : "Signing stays blocked until the legal name, California business address and at least 80 characters of actual rental terms are entered. State mileage, fuel, deposit, returns, cleaning, tolls, cancellation and fees; write 'Not applicable' where true. Do not invent values. Phone and email are not prerequisites."))}
                </p>
                <p className="admin-about-template-note">{es
                    ? "Campo obligatorio (mínimo 80 caracteres). Indica millas incluidas por día o por reserva y precio por milla adicional; nivel de combustible al devolver y método de reposición; importe del depósito y plazo normal de liberación; minutos de tolerancia y tarifa exacta por retraso; criterios/cargos de limpieza; peajes; cancelación/reembolso; y todo cargo obligatorio. Escribe «No aplica» donde sea cierto. No inventes importes ni plazos."
                    : "Required field (minimum 80 characters). State miles included per day or reservation and over-mileage rate; required fuel level and refuelling calculation; deposit and release timing; return grace period and exact late fee; cleaning criteria/fees; tolls; cancellations/refunds; and every mandatory charge. Write 'Not applicable' where true. Do not invent amounts or timing."}</p>
            </div>
        ) : <div className="admin-copy-fields">
            {fieldGroups[group].map(([key, label, multiline]) => (
                <label key={key} className="admin-copy-field">
                    <span>{label}</span>
                    {multiline
                        ? <textarea rows={3} maxLength={1200} value={row.copy?.[locale]?.[key] || ""} onChange={(event) => updateCopy(key, event.target.value)} />
                        : <input maxLength={180} value={row.copy?.[locale]?.[key] || ""} onChange={(event) => updateCopy(key, event.target.value)} />}
                </label>
            ))}
        </div>}
        {media && <section className="admin-media-editor">
            <div className="admin-media-editor__heading">
                <div><span className="admin-kicker">{es ? "CONTENIDO MULTIMEDIA" : "MEDIA CONTENT"}</span><h3>{media.title}</h3><p>{es ? "Este bloque aparece en la página pública cuando el contenido queda vinculado." : "This block appears on the public site after media is linked."}</p></div>
            </div>
            <div className="admin-media-editor__grid">
                <div className="admin-media-editor__preview">
                    {mediaUrl ? (
                        <MediaEmbed url={mediaUrl} type={mediaType} alt={media.title} language={language} className="admin-media-embed" />
                    ) : (
                        <div className="admin-media-editor__empty"><span>▧</span><strong>{es ? "Espacio listo para contenido" : "Media slot ready"}</strong><small>{media.empty}</small></div>
                    )}
                </div>
                <div className="admin-media-editor__fields">
                    <label>{es ? "Tipo de contenido" : "Media type"}
                        <select value={mediaType} onChange={(event) => setRow((current) => ({ ...current, [media.typeKey]: event.target.value }))}>
                            <option value="image">{es ? "Imagen" : "Image"}</option><option value="video">{es ? "Vídeo" : "Video"}</option>
                        </select>
                    </label>
                    <label>{es ? "URL segura del archivo (HTTPS)" : "Secure media URL (HTTPS)"}
                        <input type="url" maxLength={2000} value={mediaUrl} placeholder="https://…" onChange={(event) => setRow((current) => ({ ...current, [media.urlKey]: event.target.value }))} />
                    </label>
                    <div className="admin-media-editor__formats">
                        <strong>{es ? "Formatos recomendados" : "Recommended formats"}</strong>
                        <span>Imágenes: PNG · JPG · JPEG · WebP · AVIF</span>
                        <span>{es ? "Vídeo: YouTube · TikTok · Instagram · Vimeo · MP4/WebM" : "Video: YouTube · TikTok · Instagram · Vimeo · MP4/WebM"}</span>
                        <small>{es ? "La carga directa desde el ordenador o galería se habilitará al activar Cloudflare R2 en la cuenta. Por ahora, vincula una URL HTTPS; no se simula una subida que aún no está disponible." : "Direct upload from a computer or gallery will be enabled once Cloudflare R2 is activated. For now, link an HTTPS URL; uploads are not simulated."}</small>
                    </div>
                </div>
            </div>
        </section>}
    </section>;
}

function PaymentsManager({ t, rows, language, reservations = [] }) {
    const es = language === "es";
    const paid = rows.filter((row) => String(row.status).toUpperCase() === "PAID");
    const pending = rows.filter((row) => String(row.status).toUpperCase() === "PENDING");
    const approvedReservations = reservations.filter((reservation) => String(reservation.status).toUpperCase() === "CONFIRMED");
    const totalPaid = paid.reduce((sum, row) => sum + Number(row.amount || 0), 0);
    const money = (value, currency = "USD") => new Intl.NumberFormat(es ? "es-CO" : "en-US", { style: "currency", currency, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(value || 0));
    const statusLabel = (status) => ({
        PAID: es ? "Pagado" : "Paid",
        PENDING: es ? "Pendiente" : "Pending",
        FAILED: es ? "Fallido" : "Failed",
        CANCELED: es ? "Cancelado" : "Canceled",
    }[String(status || "").toUpperCase()] || status || "—");
    const latestPayment = (reservationId) => rows.find((row) => String(row.reservation) === String(reservationId));
    const shareHref = (reservation, payment) => {
        const phone = String(payment?.customerPhone || reservation.customerPhone || "").replace(/[^0-9]/g, "");
        const message = es
            ? `Hola ${reservation.customer || payment?.customer || ""}. Tu solicitud de alquiler FRANKEY fue aprobada.\n\nVehículo: ${reservation.vehicle}\nReserva: ${reservation.id}\nImporte: ${money(reservation.total, reservation.currency)}\n\nPuedes continuar el pago seguro en este enlace:\n${payment.checkoutUrl}`
            : `Hello ${reservation.customer || payment?.customer || ""}. Your FRANKEY rental request has been approved.\n\nVehicle: ${reservation.vehicle}\nReservation: ${reservation.id}\nAmount: ${money(reservation.total, reservation.currency)}\n\nContinue to secure payment using this link:\n${payment.checkoutUrl}`;
        return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
    };
    return <section className="admin-payments">
        <div className="admin-panel">
            <div className="admin-panel__header"><div><span className="admin-kicker">{es ? "COBROS Y TRANSACCIONES" : "PAYMENTS AND TRANSACTIONS"}</span><h2>{t.admin.modules.payments}</h2><p>{es ? "El historial solo muestra transacciones notificadas y confirmadas por Square." : "The ledger shows only transactions reported and confirmed by Square."}</p></div></div>
            <div className="admin-payment-stats">
                <article><span>{es ? "Importe confirmado" : "Confirmed amount"}</span><strong>{money(totalPaid)}</strong></article>
                <article><span>{es ? "Pagos confirmados" : "Confirmed payments"}</span><strong>{paid.length}</strong></article>
                <article><span>{es ? "Transacciones pendientes" : "Pending transactions"}</span><strong>{pending.length}</strong></article>
                <article><span>{es ? "Reservas aprobadas" : "Approved reservations"}</span><strong>{approvedReservations.length}</strong></article>
            </div>
        </div>
        <div className="admin-panel">
            <div className="admin-panel__header"><div><span className="admin-kicker">{es ? "RESERVAS APROBADAS" : "APPROVED RESERVATIONS"}</span><h2>{es ? "Estado del pago" : "Payment status"}</h2><p>{es ? "Cada reserva muestra el estado de la transacción asociada. El cliente puede iniciar el pago desde su cuenta." : "Each reservation displays its linked transaction status. Customers can start checkout from their account."}</p></div><span className="admin-payment-count">{approvedReservations.length}</span></div>
            {approvedReservations.length === 0 ? <div className="admin-empty-state"><strong>{es ? "No hay reservas aprobadas" : "No approved reservations"}</strong><p>{es ? "Las reservas aprobadas aparecerán aquí." : "Approved reservations will appear here."}</p></div> :
                <div className="admin-payment-list">{approvedReservations.map((reservation) => {
                    const payment = latestPayment(reservation.id);
                    const status = String(payment?.status || "").toUpperCase();
                    return <article className="admin-payment-row admin-payment-row--reservation" key={reservation.id}>
                        <div className="admin-payment-row__main">
                            <strong>{reservation.vehicle}</strong>
                            <span>{reservation.id} · {reservation.customer || (es ? "Cliente" : "Customer")}</span>
                            <small>{reservation.customerEmail || "—"} · {reservation.customerPhone || (es ? "Sin teléfono" : "No phone")}</small>
                        </div>
                        <strong className="admin-payment-row__amount">{money(reservation.total, reservation.currency)}</strong>
                        <span className={"admin-payment-status admin-payment-status--" + (status ? status.toLowerCase() : "pending")}>{status ? statusLabel(status) : (es ? "Esperando pago del cliente" : "Awaiting customer payment")}</span>
                        {payment?.checkoutUrl && status === "PENDING" && <>
                            <a className="admin-payment-link" href={payment.checkoutUrl} target="_blank" rel="noopener noreferrer">{es ? "Abrir enlace seguro" : "Open secure link"} ↗</a>
                            <a className="admin-payment-whatsapp" href={shareHref(reservation, payment)} target="_blank" rel="noopener noreferrer">{es ? "Compartir por WhatsApp" : "Share via WhatsApp"} ↗</a>
                        </>}
                    </article>;
                })}</div>}
        </div>
        <div className="admin-panel">
            <div className="admin-panel__header"><div><span className="admin-kicker">{es ? "HISTORIAL" : "HISTORY"}</span><h2>{es ? "Transacciones Square" : "Square transactions"}</h2></div><span className="admin-payment-count">{rows.length}</span></div>
            {rows.length === 0 ? <div className="admin-empty-state"><strong>{es ? "Todavía no hay transacciones" : "No transactions yet"}</strong><p>{es ? "Aquí aparecerán los pagos cuando Square confirme una operación." : "Payments appear here after Square confirms a transaction."}</p></div> :
                <div className="admin-payment-list">{rows.map((row) => <article className="admin-payment-row" key={row.id}>
                    <div className="admin-payment-row__main"><strong>{row.reservation || row.id}</strong><span>{row.customer || (es ? "Cliente" : "Customer")} · Square</span><small>{row.customerEmail || ""}</small></div>
                    <strong className="admin-payment-row__amount">{money(row.amount, row.currency)}</strong>
                    <span className={"admin-payment-status admin-payment-status--" + String(row.status || "").toLowerCase()}>{statusLabel(row.status)}</span>
                    {row.checkoutUrl && String(row.status).toUpperCase() === "PENDING" && <a className="admin-payment-link" href={row.checkoutUrl} target="_blank" rel="noopener noreferrer">{es ? "Ver enlace" : "View link"} ↗</a>}
                </article>)}</div>}
        </div>
    </section>;
}

function IdentityReviewManager({ rows = [], language, onChanged }) {
    const es = language === "es";
    const [reasons, setReasons] = useState({});
    const [busy, setBusy] = useState("");
    const [error, setError] = useState("");
    const statusLabel = (value) => ({
        pending: es ? "Pendiente" : "Pending",
        verified: es ? "Aprobada" : "Approved",
        failed: es ? "Rechazada" : "Rejected",
        not_started: es ? "Sin iniciar" : "Not started",
    }[String(value || "not_started").toLowerCase()] || value);
    const documentName = (value) => ({
        driver_license: es ? "Licencia · frente" : "Driver's license · front",
        driver_license_front: es ? "Licencia · frente" : "Driver's license · front",
        driver_license_back: es ? "Licencia · reverso" : "Driver's license · back",
        government_id: es ? "Identificación oficial (archivo anterior)" : "Government ID (legacy upload)",
        government_id_front: es ? "Identificación · frente" : "Government ID · front",
        government_id_back: es ? "Identificación · reverso" : "Government ID · back",
        passport: es ? "Pasaporte · página de datos" : "Passport · biographical page",
    }[value] || (es ? "Documento oficial" : "Government ID"));
    const review = async (user, status) => {
        const reason = String(reasons[user.userId] || "").trim();
        if (status === "failed" && reason.length < 5) {
            setError(es ? "Escribe un motivo de rechazo de al menos 5 caracteres." : "Enter a rejection reason with at least 5 characters.");
            return;
        }
        setBusy(String(user.userId));
        setError("");
        try {
            await apiClient.adminReviewIdentity(user.userId, status, reason);
            await onChanged();
        } catch (err) {
            setError(err.message || (es ? "No se pudo guardar la revisión." : "Could not save the review."));
        } finally {
            setBusy("");
        }
    };
    return <section className="admin-identity-reviews">
        <div className="admin-panel">
            <div className="admin-panel__header">
                <div><span className="admin-kicker">{es ? "DOCUMENTOS PRIVADOS" : "PRIVATE DOCUMENTS"}</span><h2>{es ? "Revisión de identidad de clientes" : "Customer identity review"}</h2><p>{es ? "Revisa la licencia y la identificación completa. La cédula o ID estatal requiere frente y reverso; el pasaporte requiere su página de datos. Los archivos se almacenan cifrados." : "Review the complete license and ID. An ID card requires front and back; a passport requires its biographical page. Files are stored encrypted."}</p></div>
                <span className="admin-payment-count">{rows.length} {es ? "clientes" : "customers"}</span>
            </div>
            {error && <p className="admin-module-warning" role="alert">{error}</p>}
            {rows.length === 0 ? <div className="admin-empty-state"><strong>{es ? "No hay documentos pendientes de revisión" : "No documents awaiting review"}</strong><p>{es ? "Cuando un cliente cargue su licencia y su identificación, aparecerá aquí." : "Customers will appear here after uploading their license and ID."}</p></div> :
                <div className="admin-identity-list">
                    {rows.map((user) => {
                        const types = new Set((user.documents || []).map((item) => item.documentType));
                        const hasLicense = (types.has("driver_license") || types.has("driver_license_front")) && types.has("driver_license_back");
                        const complete = hasLicense && ((types.has("government_id_front") && types.has("government_id_back")) || types.has("passport"));
                        return <article className="admin-identity-card" key={user.userId}>
                            <div className="admin-identity-card__header">
                                <div><strong>{user.name || (es ? "Cliente" : "Customer")}</strong><span>{user.email || "—"} · {user.phone || (es ? "Sin teléfono" : "No phone")}</span></div>
                                <span className={"admin-vehicle-status admin-vehicle-status--" + String(user.identityStatus || "pending").toLowerCase()}>{statusLabel(user.identityStatus)}</span>
                            </div>
                            <div className="admin-identity-documents">
                                {user.documents.map((document) => <div className="admin-identity-document" key={document.id}>
                                    <div><strong>{documentName(document.documentType)}</strong><span>{document.fileName} · {(Number(document.fileSize || 0) / (1024 * 1024)).toFixed(2)} MB</span><small>{statusLabel(document.status)}</small></div>
                                    {document.hasFile && <a href={apiClient.adminIdentityDocumentUrl(document.id)} target="_blank" rel="noopener noreferrer">{es ? "Abrir archivo" : "Open file"} ↗</a>}
                                </div>)}
                            </div>
                            <label className="admin-identity-reason">{es ? "Motivo de rechazo (obligatorio para rechazar)" : "Rejection reason (required to reject)"}
                                <textarea rows={2} maxLength={500} value={reasons[user.userId] || ""} onChange={(event) => setReasons((current) => ({ ...current, [user.userId]: event.target.value }))} />
                            </label>
                            <div className="admin-identity-actions">
                                <button type="button" className="admin-button admin-button--primary" disabled={busy === String(user.userId) || !complete} onClick={() => review(user, "verified")}>{busy === String(user.userId) ? (es ? "Guardando…" : "Saving…") : (es ? "Aprobar identidad" : "Approve identity")}</button>
                                <button type="button" className="admin-button admin-button--danger" disabled={busy === String(user.userId) || !complete || String(reasons[user.userId] || "").trim().length < 5} onClick={() => review(user, "failed")}>{es ? "Rechazar y solicitar corrección" : "Reject and request changes"}</button>
                                {!complete && <small>{es ? "Falta la licencia o una cara de la identificación. Sube el frente y reverso de la cédula/ID, o la página de datos del pasaporte." : "The license or part of the ID is missing. Upload both ID-card sides or the passport biographical page."}</small>}
                            </div>
                        </article>;
                    })}
                </div>}
        </div>
    </section>;
}


function Admin() {
    const { theme, language, toggleTheme, toggleLanguage, translations: t } = useApp();
    const { user, logout } = useAuth();
    const app = useAppData();
    const [remote, setRemote] = useState({ vehicles: [], reservations: [], customers: [], payments: [], invoices: [], inquiries: [], maintenance: [], reviews: [], identityReviews: [] });
    const [serverReady, setServerReady] = useState(false);
    const [remoteErrors, setRemoteErrors] = useState([]);
    const [active, setActive] = useState(() => {
        const requested = new URLSearchParams(window.location.search).get("section") || "overview";
        return moduleDefs.some(([key]) => key === requested) ? requested : "overview";
    });
    const [editor, setEditor] = useState(null);
    const [toast, setToast] = useState("");
    const [customerCleanupPreview, setCustomerCleanupPreview] = useState(null);
    const [customerCleanupBusy, setCustomerCleanupBusy] = useState(false);
    const [customerCleanupError, setCustomerCleanupError] = useState("");
    const [currentTime] = useState(() => Date.now());
    const seedStarted = useRef(false);
    const flash = (message) => {
        setToast(message);
        window.clearTimeout(window.__efToast);
        window.__efToast = window.setTimeout(() => setToast(""), 3000);
    };
    useEffect(() => {
        let idleTimer;
        let signedOut = false;
        let lastRenewal = 0;
        const destination = () => (window.__ECOFUSION_ADMIN_STANDALONE__ === true || window.__FRANKEY_ADMIN_STANDALONE__ === true) ? "/" : (window.__ECOFUSION_ADMIN_BASE__ || "/admin/login");
        const expire = async () => {
            if (signedOut) return;
            signedOut = true;
            try { try { sessionStorage.removeItem("frankey-admin-device-push:session:" + String(user?.id || "admin")); } catch { /* Optional storage. */ } await logout(); } finally { window.location.replace(destination()); }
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
        const keys = ["vehicles", "reservations", "customers", "payments", "invoices", "inquiries", "maintenance", "site", "reviews", "identityReviews"];
        const requests = [
            apiClient.adminVehicles(), apiClient.adminReservations(), apiClient.adminCustomers(), apiClient.adminPayments(),
            apiClient.adminInvoices(), apiClient.adminInquiries(), apiClient.adminMaintenance(),
            apiClient.adminSiteConfiguration(), apiClient.adminReviews(), apiClient.adminIdentityReviews(),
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
                        catalog_seed_published: true,
                    },
                });
            });
            const seedResults = await Promise.allSettled(imports);
            const importedCount = seedResults.filter((result) => result.status === "fulfilled").length;
            const refreshedVehicles = await apiClient.adminVehicles();
            setRemote((current) => ({ ...current, vehicles: refreshedVehicles || [] }));
            if (importedCount) flash(language === "es" ? "Catálogo sincronizado y vehículos publicados." : "Catalogue synchronized and vehicles published.");
        }

        // Earlier builds imported the six public starter cars as HIDDEN. Publish only
        // exact matches from that built-in catalogue, once; later manual hide actions
        // are respected because the marker is then present.
        if (results[0].status === "fulfilled" && Array.isArray(results[0].value) && results[0].value.length) {
            const defaults = new Map(seedVehicles.map((vehicle) => [vehicle.slug, vehicle]));
            const legacySeedRows = results[0].value.filter((row) => {
                const starter = defaults.get(row.slug);
                const metadata = row.metadata || row.metadata_json || {};
                const rowPrice = Number(row.pricePerDay ?? row.price_per_day ?? row.price);
                return starter
                    && String(row.name || "") === starter.name
                    && rowPrice === Number(starter.price)
                    && String(row.status || "").toUpperCase() === "HIDDEN"
                    && metadata.catalog_seed_published !== true;
            });
            if (legacySeedRows.length) {
                const outcomes = await Promise.allSettled(legacySeedRows.map((row) => {
                    const starter = defaults.get(row.slug);
                    const metadata = row.metadata || row.metadata_json || {};
                    const imageUrl = row.imageUrl || row.image_url || (starter.imageUrl || "");
                    return apiClient.adminUpdateVehicle(Number(row.id), {
                        name: row.name,
                        slug: row.slug,
                        category: row.category || starter.category || "",
                        transmission: row.transmission || starter.transmission || "Automatic",
                        fuel: row.fuel || "",
                        seats: Number(row.seats ?? starter.seats ?? 5),
                        price_per_day: Number(row.pricePerDay ?? row.price_per_day ?? starter.price),
                        location: row.location || "",
                        status: "ACTIVE",
                        image_url: imageUrl,
                        metadata_json: {
                            ...metadata,
                            categoryLabel: metadata.categoryLabel || starter.categoryLabel || "",
                            color: metadata.color || starter.color || "",
                            luggage: metadata.luggage ?? starter.luggage ?? null,
                            efficiency: metadata.efficiency || starter.efficiency || "",
                            catalog_seed_published: true,
                        },
                    });
                }));
                const promoted = outcomes.filter((item) => item.status === "fulfilled").length;
                if (promoted) {
                    const refreshedVehicles = await apiClient.adminVehicles();
                    setRemote((current) => ({ ...current, vehicles: refreshedVehicles || [] }));
                    flash(language === "es"
                        ? String(promoted) + " vehículo(s) del catálogo público sincronizado(s) y publicado(s)."
                        : String(promoted) + " public starter vehicle(s) synchronized.");
                }
            }
        }
        return { successful, errors };
    };

    const loadCustomerCleanupPreview = async () => {
        setCustomerCleanupBusy(true);
        setCustomerCleanupError("");
        try {
            const result = await apiClient.adminCustomerCleanupPreview();
            setCustomerCleanupPreview(Array.isArray(result) ? result : []);
        } catch (error) {
            setCustomerCleanupError(error.message || (language === "es" ? "No se pudo consultar la limpieza." : "Could not load the cleanup preview."));
        } finally {
            setCustomerCleanupBusy(false);
        }
    };

    const executeCustomerCleanup = async () => {
        const eligible = (customerCleanupPreview || []).filter((item) => !item.result && ["delete", "anonymize"].includes(item.status));
        if (!eligible.length) return;
        const ids = eligible.map((item) => item.customerId).join(", ");
        const confirmation = language === "es"
            ? `Se procesarán las cuentas ${ids}. Las cuentas con historial de reservas se anonimizarán y conservarán pagos y contratos. ¿Deseas continuar?`
            : `Accounts ${ids} will be processed. Accounts with rental history will be anonymized while payments and agreements are retained. Continue?`;
        if (!window.confirm(confirmation)) return;
        setCustomerCleanupBusy(true);
        setCustomerCleanupError("");
        try {
            const result = await apiClient.adminCleanupCustomerRecords();
            setCustomerCleanupPreview(result?.results || []);
            const deleted = (result?.results || []).filter((item) => item.result === "deleted").length;
            const anonymized = (result?.results || []).filter((item) => item.result === "anonymized").length;
            flash(language === "es"
                ? `Limpieza terminada: ${deleted} eliminada(s), ${anonymized} anonimizada(s). Las cuentas protegidas se conservaron.`
                : `Cleanup complete: ${deleted} deleted, ${anonymized} anonymized. Protected accounts were kept.`);
            await refreshRemote();
        } catch (error) {
            setCustomerCleanupError(error.message || (language === "es" ? "No se pudo completar la limpieza." : "The cleanup could not be completed."));
        } finally {
            setCustomerCleanupBusy(false);
        }
    };

    useEffect(() => {
        void Promise.resolve().then(() => refreshRemote()).catch(() => { setServerReady(false); setRemoteErrors(["dashboard"]); });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const collections = {
        vehicles: remote.vehicles,
        reservations: remote.reservations,
        customers: remote.customers,
        payments: remote.payments,
        support: remote.inquiries,
        maintenance: remote.maintenance,
        reviews: remote.reviews,
    };
    const activeErrorKey = active === "content" ? "site" : active === "support" ? "inquiries" : active;
    const titles = { ...t.admin.modules, identity: language === "es" ? "Verificación de identidad" : "Identity review", security: language === "es" ? "Seguridad" : "Security", notifications: language === "es" ? "Notificaciones" : "Notifications" };
    const openEditor = (type, row) => {
        const id = type.slice(0, 3).toUpperCase() + "-" + Date.now().toString().slice(-6);
        const defaults = type === "maintenance"
            ? { vehicleId: "", startAt: "", endAt: "", reason: "", status: "ACTIVE" }
            : type === "vehicles"
                ? { id: null, status: "HIDDEN" }
                : { id, status: "PENDING" };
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
                        airConditioning: payload.airConditioning !== false,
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
                await apiClient.adminUpdateReservation(payload.id, payload.status, payload.reviewReason || "");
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
        <AdminNotificationConsent user={user} language={language} />
        <aside className="admin-sidebar">
            <div className="admin-brand" aria-label="Frankey RentalsCars — Panel administrativo"><img className="admin-brand__mark-image" src="/frankey-logo-mark.webp" alt="" aria-hidden="true" /><span className="admin-brand__label">Panel administrativo</span></div>
            <nav>{moduleDefs.map(([key, icon]) => <button key={key} className={active === key ? "is-active" : ""} type="button" onClick={() => setActive(key)}><span>{icon}</span>{titles[key] || (key === "notifications" ? (language === "es" ? "Notificaciones" : "Notifications") : key)}</button>)}</nav>
        </aside>
        <main className="admin-main">
            <header className="admin-topbar">
                <div><span>ADMIN / {String(titles[active] || (active === "notifications" ? (language === "es" ? "Notificaciones" : "Notifications") : active)).toUpperCase()}</span><h1>{titles[active] || (active === "notifications" ? (language === "es" ? "Notificaciones" : "Notifications") : active)}</h1></div>
                <div className="admin-topbar__actions">
                    <span className="admin-status"><i /> {serverReady ? (language === "es" ? "Conectado" : "Connected") : (language === "es" ? "Conexión pendiente" : "Connecting")}</span>
                    <div className="admin-controls" aria-label={t.admin.console + " controls"}>
                        <button type="button" className="admin-control" onClick={toggleLanguage} aria-label={t.common.changeLanguage || "Change language"}><span className="admin-control__label">{t.admin.language}</span><strong>{language.toUpperCase()}</strong></button>
                        <button type="button" className="admin-control admin-control--theme" onClick={toggleTheme} aria-label={t.common.changeTheme || "Change theme"}><span className="admin-control__icon">{theme === "light" ? "☾" : "☀"}</span><span>{theme === "light" ? t.admin.dark : t.admin.light}</span></button>
                    </div>
                    <button type="button" className="admin-control admin-refresh-control" onClick={() => refreshRemote()} title={language === "es" ? "Actualizar datos" : "Refresh data"}>↻</button>
                    <span className="admin-user">{user?.email}</span>
                    <button type="button" className="admin-logout" onClick={async () => { try { sessionStorage.removeItem("frankey-admin-device-push:session:" + String(user?.id || "admin")); } catch { /* Optional storage. */ } await logout(); window.location.href = (window.__ECOFUSION_ADMIN_STANDALONE__ === true || window.__FRANKEY_ADMIN_STANDALONE__ === true) ? "/" : (window.__ECOFUSION_ADMIN_BASE__ || "/admin/login"); }}>{t.common.signOut}</button>
                </div>
            </header>
            <div className="admin-content">
                {remoteErrors.includes(activeErrorKey) && <div className="admin-module-warning" role="alert">
                    <span>{language === "es" ? "No se pudieron cargar los datos de esta sección." : "This section's data could not be loaded."}</span>
                    <button type="button" onClick={() => refreshRemote()}>{language === "es" ? "Reintentar" : "Retry"}</button>
                </div>}
                {!serverReady && <div className="admin-module-warning" role="status">{language === "es" ? "Conectando con los datos del negocio…" : "Connecting to business data…"}</div>}
                {active === "overview" && <Overview t={t} remote={remote} remoteErrors={remoteErrors} onModule={setActive} language={language} now={currentTime} />}
                {active === "vehicles" && <section className="admin-vehicles-module">
                    <CRUDTable t={t} title={titles.vehicles} rows={collections.vehicles} type="vehicles" onAdd={() => openEditor("vehicles")} onEdit={(row) => openEditor("vehicles", row)} onDelete={(id) => remove("vehicles", id)} allowEdit allowDelete language={language} />
                </section>}
                {active === "reservations" && <CRUDTable t={t} title={titles.reservations} rows={collections.reservations} type="reservations" onEdit={(row) => openEditor("reservations", row)} allowEdit allowDelete={false} />}
                {active === "customers" && <section className="admin-panel admin-customers-module">
                    <div className="admin-panel__header"><div><span className="admin-kicker">{language === "es" ? "CUENTAS DE CLIENTES" : "CUSTOMER ACCOUNTS"}</span><h2>{titles.customers}</h2><p>{language === "es" ? "Consulta las cuentas de clientes. Las cuentas administrativas se excluyen de este listado y los documentos se revisan en Verificación de identidad." : "Review customer accounts. Administrator accounts are excluded from this list; identity files are reviewed in Identity verification."}</p></div></div>
                    <section className="admin-customer-cleanup">
                        <div className="admin-customer-cleanup__intro">
                            <div><strong>{language === "es" ? "Limpieza de cuentas solicitadas" : "Requested account cleanup"}</strong><p>{language === "es" ? "Revisa los IDs 71409, 30001 y 1 junto con el correo guardado, el rol y el historial antes de tomar acción. Una cuenta de administrador nunca se elimina." : "Review IDs 71409, 30001 and 1, matching emails, role and rental history before taking action. Administrator accounts are never deleted."}</p></div>
                            <button type="button" className="admin-button" onClick={loadCustomerCleanupPreview} disabled={customerCleanupBusy}>{customerCleanupBusy ? (language === "es" ? "Consultando…" : "Checking…") : (language === "es" ? "Revisar cuentas" : "Review accounts")}</button>
                        </div>
                        {customerCleanupError && <p className="admin-security-error" role="alert">{customerCleanupError}</p>}
                        {customerCleanupPreview && <div className="admin-customer-cleanup__results">
                            {customerCleanupPreview.map((item) => <article className="admin-customer-cleanup__row" key={item.customerId}>
                                <div><strong>ID {item.customerId}</strong><span>{item.email || item.expectedEmail}</span><small>{item.reason}</small></div>
                                <div className="admin-customer-cleanup__counts">
                                    <span>{language === "es" ? "Documentos" : "Documents"}: {item.documents ?? 0}</span>
                                    <span>{language === "es" ? "Reservas" : "Reservations"}: {item.reservations ?? 0}</span>
                                    <span>{language === "es" ? "Pagos" : "Payments"}: {item.payments ?? 0}</span>
                                </div>
                                <span className={`admin-cleanup-status admin-cleanup-status--${item.status || item.result || "unknown"}`}>{({
                                    delete: language === "es" ? "Lista para eliminar" : "Ready to delete",
                                    anonymize: language === "es" ? "Conservar historial · anonimizar" : "Keep history · anonymize",
                                    protected_admin: language === "es" ? "Administración protegida" : "Admin protected",
                                    email_mismatch: language === "es" ? "Correo no coincide" : "Email mismatch",
                                    not_found: language === "es" ? "No encontrada" : "Not found",
                                    deleted: language === "es" ? "Eliminada" : "Deleted",
                                    anonymized: language === "es" ? "Anonimizada · historial conservado" : "Anonymized · history retained",
                                    skipped: language === "es" ? "Sin cambios · protegida" : "Unchanged · protected",
                                })[item.result ? item.result : item.status] || item.result || item.status}</span>
                            </article>)}
                            <button type="button" className="admin-button admin-button--danger" onClick={executeCustomerCleanup} disabled={customerCleanupBusy || !customerCleanupPreview.some((item) => !item.result && ["delete", "anonymize"].includes(item.status))}>
                                {customerCleanupBusy ? (language === "es" ? "Procesando…" : "Processing…") : (language === "es" ? "Ejecutar limpieza segura" : "Run safe cleanup")}
                            </button>
                            <p className="admin-about-template-note">{language === "es" ? "Las cuentas sin reservas se eliminan con sus documentos. Las cuentas con historial pierden el acceso y los documentos privados, pero se conservan sus reservas, pagos y contratos para mantener la integridad de los registros." : "Accounts without reservations are deleted with their identity files. Accounts with rental history lose access and private identity files, while reservations, payments and agreements remain for record integrity."}</p>
                        </div>}
                    </section>
                    <CRUDTable t={t} title={titles.customers} rows={collections.customers} type="customers" allowEdit={false} allowDelete={false} language={language} />
                </section>}
                {active === "identity" && <IdentityReviewManager rows={remote.identityReviews} language={language} onChanged={async () => { await refreshRemote(); flash(language === "es" ? "Verificación actualizada." : "Verification updated."); }} />}
                {active === "payments" && <PaymentsManager t={t} rows={collections.payments} reservations={collections.reservations} language={language} />}
                {active === "notifications" && <NotificationInbox language={language} />}
                {active === "security" && <AdminSecuritySettings language={language} flash={flash} />}

                {active === "reviews" && <section className="admin-panel"><div className="admin-panel__header"><div><span className="admin-kicker">{language === "es" ? "OPINIONES DE CLIENTES" : "CUSTOMER REVIEWS"}</span><h2>{language === "es" ? "Revisión antes de publicar" : "Moderate before publishing"}</h2><p>{language === "es" ? "Las valoraciones pendientes no aparecen en la web hasta que las publiques." : "Pending reviews stay private until you publish them."}</p></div></div><CRUDTable t={t} title={titles.reviews} rows={collections.reviews} type="reviews" onEdit={(row) => openEditor("reviews", row)} allowEdit allowDelete={false}/></section>}
                {active === "support" && <section><p className="admin-notice">{language === "es" ? "Los mensajes enviados desde Contacto aparecen aquí para seguimiento. Actualiza su estado cuando los atiendas." : "Messages sent from Contact appear here for follow-up. Update the status as you handle them."}</p><CRUDTable t={t} title={titles.support} rows={collections.support} type="support" onEdit={(row) => openEditor("support", row)} allowEdit allowDelete={false}/></section>}
                {active === "maintenance" && <section><p className="admin-notice">{language === "es" ? "Programa un periodo en el que un vehículo no estará disponible. El sistema evita solaparlo con reservas activas." : "Schedule a period when a vehicle is unavailable. The system prevents overlap with active reservations."}</p><CRUDTable t={t} title={titles.maintenance} rows={collections.maintenance} type="maintenance" onAdd={() => openEditor("maintenance")} onEdit={(row) => openEditor("maintenance", row)} allowEdit allowDelete={false}/></section>}
                {active === "content" && <ContentManager t={t} app={app} flash={flash} language={language}/>}
                {toast && <div className="admin-toast" role="status">{toast}</div>}
                {editor?.type === "vehicles" && <AdminVehicleEditor row={editor.row} language={language} onCancel={() => setEditor(null)} onSave={save} />}
                {editor && editor.type !== "vehicles" && <Editor t={t} type={editor.type} row={editor.row} vehicles={remote.vehicles} language={language} onCancel={() => setEditor(null)} onSave={save}/>}
            </div>
        </main>
    </div>;
}

export default Admin;
