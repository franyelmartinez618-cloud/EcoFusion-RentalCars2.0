import { useEffect, useRef, useState } from "react";
import { vehicles as seedVehicles } from "../../data";
import { useApp } from "../../context/AppContext";
import { useAppData } from "../../context/AppDataContext";
import { useAuth } from "../../context/AuthContext";
import { apiClient } from "../../services/api";
import "./Admin.css";

const PUBLIC_SITE_URL = "https://frankey-rentalscars.frankeyrcs.workers.dev/";

const moduleDefs = [
    ["overview", "◫"], ["vehicles", "▣"], ["reservations", "□"], ["payments", "$"],
    ["customers", "♙"], ["reviews", "★"], ["content", "▤"], ["locations", "⌖"],
    ["offers", "%"], ["support", "?"], ["maintenance", "⚙"], ["settings", "☷"],
];

const collectionFields = {
    vehicles: ["id", "name", "slug", "category", "pricePerDay", "seats", "transmission", "fuel", "color", "year", "luggage", "description", "features", "gallery", "location", "status", "imageUrl"],
    reservations: ["id", "customer", "vehicle", "pickupAt", "returnAt", "status", "total", "currency"],
    payments: ["id", "reservation", "customer", "amount", "status", "method", "date", "squareStatus"],
    customers: ["id", "name", "email", "phone", "status", "role", "identityStatus", "createdAt"],
    reviews: ["id", "name", "email", "vehicle", "rating", "status", "quote", "createdAt"],
    locations: ["id", "code", "name", "city", "region", "countryCode", "address", "timezone", "status"],
    support: ["id", "name", "email", "phone", "message", "status", "createdAt"],
    maintenance: ["id", "vehicle", "startAt", "endAt", "reason", "status"],
};

const imageFields = [
    ["heroImageUrl", "heroImage"], ["featuredImageUrl", "featuredImage"], ["aboutImageUrl", "aboutImage"],
    ["californiaImageUrl", "californiaImage"], ["offerImageUrls.0", "offerImage1"], ["offerImageUrls.1", "offerImage2"], ["offerImageUrls.2", "offerImage3"],
];

function labelize(value) { return value.replace(/([A-Z])/g, " $1").replace(/[_\.]/g, " ").replace(/^./, (c) => c.toUpperCase()); }
function valueType(field) { return ["price", "pricePerDay", "total", "rating", "reservations", "seats", "luggage", "year", "mileage", "stock", "vehicleId"].includes(field) ? "number" : field === "date" ? "date" : ["startAt", "endAt"].includes(field) ? "datetime-local" : "text"; }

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
    const fields = type === "content" ? imageFields.map(([key]) => key) : type === "maintenance" ? ["vehicleId", "startAt", "endAt", "reason", "status"] : type === "locations" ? ["code", "name", "city", "region", "countryCode", "address", "phone", "timezone", "status"] : collectionFields[type] || ["id", "status", "notes"];
    const [draft, setDraft] = useState({ ...row });
    const set = (key, value) => setDraft((current) => ({ ...current, [key]: value }));
    const save = (event) => { event.preventDefault(); onSave(draft); };
    return <div className="admin-modal-backdrop" role="presentation"><div className="admin-modal" role="dialog" aria-modal="true"><div className="admin-modal__header"><div><span className="admin-kicker">{type === "content" ? t.admin.visualContent : t.admin.crudEditor}</span><h2>{row.__new ? t.admin.add : `${t.admin.editRecord} ${row.id || t.admin.editContent}`}</h2></div><button type="button" onClick={onCancel} aria-label={t.common.close}>×</button></div><form className="admin-modal__form" onSubmit={save}>
        {type === "content" ? fields.map((field) => { const imageKey = imageFields.find(([key]) => key === field)?.[1]; return <label key={field}>{imageKey ? t.admin[imageKey] : labelize(field)}<input type="url" placeholder="https://..." value={draft[field] ?? ""} onChange={(event) => set(field, event.target.value)} />{draft[field] && <span className="admin-image-preview"><img src={draft[field]} alt={t.admin.imagePreviewAlt} onError={(event) => { event.currentTarget.style.display = "none"; }} /></span>}</label>; }) : fields.map((field) => <label key={field}>{labelize(field)}{type === "reservations" && field === "status" ? <select value={draft[field] ?? "PENDING"} onChange={(event) => set(field, event.target.value)}><option value="PENDING">Pending</option><option value="CONFIRMED">Confirmed</option><option value="REJECTED">Rejected</option><option value="CANCELLED">Cancelled</option><option value="ACTIVE">Active</option><option value="COMPLETED">Completed</option></select> : type === "support" && field === "status" ? <select value={draft[field] ?? "PENDING"} onChange={(event) => set(field, event.target.value)}><option value="PENDING">Pending</option><option value="IN_PROGRESS">In progress</option><option value="RESOLVED">Resolved</option></select> : type === "maintenance" && field === "status" ? <select value={draft[field] ?? "ACTIVE"} onChange={(event) => set(field, event.target.value)}><option value="ACTIVE">{language === "es" ? "Activo" : "Active"}</option><option value="CANCELLED">{language === "es" ? "Cancelado" : "Cancelled"}</option></select> : type === "locations" && field === "status" ? <select value={draft[field] ?? "ACTIVE"} onChange={(event) => set(field, event.target.value)}><option value="ACTIVE">ACTIVE</option><option value="INACTIVE">INACTIVE</option></select> : type === "reviews" && field === "status" ? <select value={draft[field] ?? "PENDING"} onChange={(event) => set(field, event.target.value)}><option value="PENDING">PENDING</option><option value="PUBLISHED">PUBLISHED</option><option value="HIDDEN">HIDDEN</option><option value="REJECTED">REJECTED</option></select> : type === "reviews" ? <input readOnly value={draft[field] ?? ""} /> : type === "maintenance" && field === "vehicleId" ? <select required value={draft[field] ?? ""} onChange={(event) => set(field, Number(event.target.value))}><option value="">{language === "es" ? "Selecciona un vehículo" : "Select a vehicle"}</option>{vehicles.map((vehicle) => <option key={vehicle.id} value={vehicle.id}>{vehicle.name} · #{vehicle.id}</option>)}</select> : type === "vehicles" && ["description", "features", "gallery"].includes(field) ? <textarea rows={field === "description" ? 4 : 3} placeholder={field === "features" ? (language === "es" ? "Una característica por línea" : "One feature per line") : field === "gallery" ? (language === "es" ? "Una URL segura https por línea" : "One https URL per line") : ""} value={Array.isArray(draft[field]) ? draft[field].join("\n") : draft[field] ?? ""} onChange={(event) => set(field, ["features", "gallery"].includes(field) ? event.target.value.split(/[,\n]/).map((item) => item.trim()).filter(Boolean) : event.target.value)} /> : type === "support" ? <textarea readOnly rows={field === "message" ? 6 : 2} value={draft[field] ?? ""} /> : <input required={type === "vehicles" ? ["id", "name", "slug", "seats", "transmission", "pricePerDay"].includes(field) : type === "maintenance" ? ["vehicleId", "startAt", "endAt", "reason"].includes(field) : type === "locations" ? ["code", "name"].includes(field) : field === "id" || field === "name"} type={valueType(field)} value={valueType(field) === "datetime-local" ? String(draft[field] ?? "").slice(0, 16) : draft[field] ?? ""} onChange={(event) => set(field, valueType(field) === "number" ? Number(event.target.value) : event.target.value)} />}</label>)}
        <div className="admin-modal__actions"><button className="admin-button" type="button" onClick={onCancel}>{t.common.cancel}</button><button className="admin-button admin-button--primary" type="submit">{t.common.save}</button></div>
    </form></div></div>;
}


function Overview({ t, remote, serverReady, onModule, language }) {
    if (!serverReady) return <section className="admin-panel"><div className="admin-panel__header"><div><span className="admin-kicker">{t.admin.modules.overview}</span><h2>{t.admin.serverConnected || "Backend unavailable"}</h2><p>{t.admin.localMode || "Live dashboard data could not be loaded."}</p></div></div></section>;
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
        ["vehicles", remote.vehicles.length, "vehicles"],
        [language === "es" ? "Disponibles" : "Available", available, "vehicles"],
        [language === "es" ? "Reservados" : "Reserved", confirmedIds.size, "reservations"],
        [language === "es" ? "En mantenimiento" : "In maintenance", maintenanceIds.size, "maintenance"],
        [language === "es" ? "No publicados" : "Hidden", remote.vehicles.filter((row) => row.status !== "ACTIVE").length, "vehicles"],
        [language === "es" ? "Reservas pendientes" : "Pending reservations", pendingReservations, "reservations"],
        [t.admin.modules.customers, remote.customers.length, "customers"],
        [language === "es" ? "Consultas pendientes" : "Pending inquiries", pendingInquiries, "support"],
    ];
    return <div className="admin-stat-grid">{cards.map(([label, value, module]) => <button className="admin-stat" key={label} type="button" onClick={() => onModule(module)}><span>{label}</span><strong>{value}</strong><small>{t.admin.manage} →</small></button>)}</div>;
}

function ContentManager({ t, app, flash, language }) {
    const [row, setRow] = useState({ ...app.content });
    const [locale, setLocale] = useState(language);
    const [group, setGroup] = useState("home");
    const fieldGroups = {
        home: [
            ["heroEyebrow", "Etiqueta principal", false],
            ["heroTitle", "Título principal", false],
            ["heroDescription", "Descripción principal", true],
        ],
        about: [
            ["aboutEyebrow", "Etiqueta institucional", false],
            ["aboutTitle", "Título institucional", false],
            ["aboutDescription", "Descripción institucional", true],
            ["aboutMissionTitle", "Título de misión", false],
            ["aboutMissionDescription", "Descripción de misión", true],
            ["aboutPromiseTitle", "Título de propuesta", false],
            ["aboutPromiseDescription", "Descripción de propuesta", true],
        ],
        contact: [
            ["contactEyebrow", "Etiqueta de contacto", false],
            ["contactTitle", "Título de contacto", false],
            ["contactDescription", "Descripción de contacto", true],
            ["contactPrivacy", "Aviso de privacidad", true],
        ],
    };
    const groups = [
        ["home", locale === "es" ? "Inicio" : "Home"],
        ["about", locale === "es" ? "Nosotros" : "About us"],
        ["contact", locale === "es" ? "Contacto" : "Contact"],
    ];
    const save = async () => {
        const patch = { ...row };
        const offerImageUrls = [patch["offerImageUrls.0"] ?? row.offerImageUrls?.[0] ?? "", patch["offerImageUrls.1"] ?? row.offerImageUrls?.[1] ?? "", patch["offerImageUrls.2"] ?? row.offerImageUrls?.[2] ?? ""];
        delete patch["offerImageUrls.0"];
        delete patch["offerImageUrls.1"];
        delete patch["offerImageUrls.2"];
        patch.offerImageUrls = offerImageUrls;
        try {
            await apiClient.adminUpdateSiteConfiguration({ content: patch });
            app.setContent(patch);
            flash(t.admin.visualSaved);
        } catch (error) {
            flash(error.message || t.admin.saveFailed || "Save failed");
        }
    };
    return <section className="admin-panel">
        <div className="admin-panel__header">
            <div><span className="admin-kicker">{t.admin.visualKicker}</span><h2>{locale === "es" ? "Contenido de la página" : "Page content"}</h2><p>{locale === "es" ? "Edita solo los textos visibles de Inicio, Nosotros y Contacto." : "Edit only the visible copy on Home, About us and Contact."}</p></div>
            <button className="admin-button admin-button--primary" type="button" onClick={save}>{t.admin.saveVisuals}</button>
        </div>
        <div className="admin-content-tabs" role="group" aria-label={locale === "es" ? "Idioma" : "Language"}>
            <button type="button" className={locale === "es" ? "is-active" : ""} onClick={() => setLocale("es")}>Español</button>
            <button type="button" className={locale === "en" ? "is-active" : ""} onClick={() => setLocale("en")}>English</button>
        </div>
        <div className="admin-content-tabs" role="tablist" aria-label={locale === "es" ? "Secciones" : "Sections"}>
            {groups.map(([key, label]) => <button type="button" role="tab" aria-selected={group === key} className={group === key ? "is-active" : ""} key={key} onClick={() => setGroup(key)}>{label}</button>)}
        </div>
        <div className="settings-grid admin-copy-fields">
            {fieldGroups[group].map(([key, label, multiline]) => <label key={key}>{label}{multiline
                ? <textarea rows={3} maxLength={1200} value={row.copy?.[locale]?.[key] || ""} onChange={(event) => setRow((current) => ({ ...current, copy: { ...(current.copy || {}), [locale]: { ...(current.copy?.[locale] || {}), [key]: event.target.value } } }))} />
                : <input maxLength={200} value={row.copy?.[locale]?.[key] || ""} onChange={(event) => setRow((current) => ({ ...current, copy: { ...(current.copy || {}), [locale]: { ...(current.copy?.[locale] || {}), [key]: event.target.value } } }))} />}
            </label>)}
        </div>
        <details className="admin-image-details"><summary>{locale === "es" ? "Imágenes de la página" : "Page images"}</summary>
            <div className="content-image-grid">{imageFields.map(([key, labelKey]) => {
                const value = key.startsWith("offerImageUrls.") ? row[key] ?? row.offerImageUrls?.[Number(key.split(".")[1])] ?? "" : row[key] ?? "";
                return <label key={key}>{t.admin[labelKey]}<input type="url" placeholder="https://…" value={value} onChange={(event) => setRow((current) => ({ ...current, [key]: event.target.value }))} />{value && <img src={value} alt={t.admin.imagePreviewAlt} onError={(event) => { event.currentTarget.style.display = "none"; }} />}</label>;
            })}</div>
        </details>
    </section>;
}

function OffersManager({ t, app, flash, language }) {
    const [offers, setOffers] = useState(() => Array.isArray(app.content.offers) ? app.content.offers : []);
    const [draft, setDraft] = useState(null);
    const es = language === "es";
    const save = async (next) => {
        try {
            await apiClient.adminUpdateSiteConfiguration({ content: { offers: next } });
            app.setContent({ offers: next });
            setOffers(next);
            setDraft(null);
            flash(es ? "Ofertas guardadas y visibles en Inicio." : "Offers saved and visible on Home.");
        } catch (error) { flash(error.message || t.admin.saveFailed || "Save failed"); }
    };
    const edit = (offer) => setDraft({ ...offer });
    const update = (key, value) => setDraft((current) => ({ ...current, [key]: value }));
    return <section className="admin-panel">
        <div className="admin-panel__header"><div><span className="admin-kicker">{es ? "PROMOCIONES" : "PROMOTIONS"}</span><h2>{es ? "Ofertas de la página" : "Website offers"}</h2><p>{es ? "Las ofertas activas aparecen en Inicio. No cambian automáticamente el precio de una reserva." : "Active offers appear on Home. They do not automatically change a booking price."}</p></div><button className="admin-button admin-button--primary" type="button" onClick={() => edit({ id: "OFF-" + Date.now(), title: "", description: "", badge: "", active: true })}>{es ? "Añadir oferta" : "Add offer"}</button></div>
        {draft && <form className="admin-offer-editor" onSubmit={(event) => { event.preventDefault(); const next = offers.some((item) => item.id === draft.id) ? offers.map((item) => item.id === draft.id ? draft : item) : [draft, ...offers]; save(next); }}>
            <label>{es ? "Título" : "Title"}<input required maxLength={100} value={draft.title || ""} onChange={(event) => update("title", event.target.value)} /></label>
            <label>{es ? "Descripción" : "Description"}<textarea required rows={3} maxLength={500} value={draft.description || ""} onChange={(event) => update("description", event.target.value)} /></label>
            <label>{es ? "Etiqueta (opcional)" : "Badge (optional)"}<input maxLength={32} value={draft.badge || ""} onChange={(event) => update("badge", event.target.value)} /></label>
            <label className="admin-offer-active"><input type="checkbox" checked={draft.active !== false} onChange={(event) => update("active", event.target.checked)} />{es ? "Mostrar en Inicio" : "Show on Home"}</label>
            <div className="admin-modal__actions"><button className="admin-button" type="button" onClick={() => setDraft(null)}>{t.common.cancel}</button><button className="admin-button admin-button--primary" type="submit">{t.common.save}</button></div>
        </form>}
        <div className="admin-offer-list">{offers.map((offer) => <article key={offer.id}><div><strong>{offer.title}</strong><p>{offer.description}</p><small>{offer.active === false ? (es ? "Oculta" : "Hidden") : (es ? "Visible en Inicio" : "Visible on Home")}</small></div><div className="admin-row-actions"><button type="button" onClick={() => edit(offer)}>{t.common.edit}</button><button type="button" onClick={() => save(offers.filter((item) => item.id !== offer.id))}>{t.common.delete}</button></div></article>)}</div>
    </section>;
}

function Settings({ t, settings, setSettings, flash }) {
    const [draft, setDraft] = useState(settings);
    const save = async () => {
        try { await apiClient.adminUpdateSiteConfiguration({ settings: draft }); setSettings(draft); flash(t.admin.settingsSaved); }
        catch (error) { flash(error.message || t.admin.saveFailed || "Save failed"); }
    };
    return <section className="admin-panel"><div className="admin-panel__header"><div><span className="admin-kicker">{t.admin.settingsKicker}</span><h2>{t.admin.appearance}</h2><p>{t.admin.settingsText}</p></div></div>
        <div className="settings-grid">
            <label>{t.admin.companyName}<input value={draft.companyName} onChange={(event) => setDraft({ ...draft, companyName: event.target.value })} /></label>
            <label>{t.admin.country}<select value={draft.country} onChange={(event) => setDraft({ ...draft, country: event.target.value })}><option value="US">{t.admin.unitedStates}</option><option value="CO">{t.admin.colombia}</option></select></label>
            <label>{t.admin.currency}<select value={draft.currency} onChange={(event) => setDraft({ ...draft, currency: event.target.value })}><option>USD</option></select></label>
            <label>{t.admin.rentalPolicy}<input value={draft.defaultRentalPolicy} onChange={(event) => setDraft({ ...draft, defaultRentalPolicy: event.target.value })} /></label>
        </div>
        <div className="settings-actions"><button className="admin-button admin-button--primary" type="button" onClick={save}>{t.admin.saveSettings}</button></div>
    </section>;
}

function Admin() {
    const { theme, language, toggleTheme, toggleLanguage, translations: t } = useApp();
    const { user, logout } = useAuth();
    const app = useAppData();
    const [remote, setRemote] = useState({ vehicles: [], reservations: [], payments: [], customers: [], invoices: [], inquiries: [], maintenance: [], locations: [] });
    const [serverReady, setServerReady] = useState(false);
    const [active,setActive]=useState("overview");
    const [editor,setEditor]=useState(null);
    const [toast,setToast]=useState("");
    const refreshRemote = async () => {
        const [v,r,p,c,i,q,m,site,locations] = await Promise.all([apiClient.adminVehicles(), apiClient.adminReservations(), apiClient.adminPayments(), apiClient.adminCustomers(), apiClient.adminInvoices(), apiClient.adminInquiries(), apiClient.adminMaintenance(), apiClient.adminSiteConfiguration(), apiClient.locations()]);
        setRemote({ vehicles:v||[], reservations:r||[], payments:p||[], customers:c||[], invoices:i||[], inquiries:q||[], maintenance:m||[], locations:locations||[] });
        if (site) { if (site.content) app.setContent(site.content); if (site.settings) app.setSettings(site.settings); }
        setServerReady(true);
    };
    useEffect(() => { refreshRemote().catch(() => setServerReady(false)); }, []);
    const flash=(message)=>{setToast(message);window.clearTimeout(window.__efToast);window.__efToast=window.setTimeout(()=>setToast(""),2400);};
    const collections={vehicles:serverReady?remote.vehicles:[],reservations:serverReady?remote.reservations:[],payments:serverReady?remote.payments:[],customers:serverReady?remote.customers:[],locations:serverReady?remote.locations:[],support:serverReady?remote.inquiries:[],maintenance:serverReady?remote.maintenance:[]};
    const titles=t.admin.modules;
    const openEditor=(type,row)=>setEditor({type,row:row?{...row}:{id:`${type.slice(0,3).toUpperCase()}-${Date.now().toString().slice(-6)}`,vehicleId:"",startAt:"",endAt:"",reason:"",status:"ACTIVE",__new:true}});
    const save=async(row)=>{const type=editor.type;const isNew=Boolean(row.__new);const payload={...row};delete payload.__new;try{if(type==="vehicles"){const serverPayload={name:payload.name||"Vehicle",slug:payload.slug||`vehicle-${Date.now()}`,category:payload.category||"",transmission:payload.transmission?.trim()||"",fuel:payload.fuel?.trim()||"",seats:Number(payload.seats),price_per_day:Number(payload.pricePerDay??payload.price),location:payload.location||"",status:payload.generalStatus||payload.status||"HIDDEN",image_url:payload.imageUrl||"",metadata_json:{...(payload.metadata||{}),year:payload.year??payload.metadata?.year,color:payload.color??payload.metadata?.color,luggage:payload.luggage??payload.metadata?.luggage,description:payload.description||"",features:Array.isArray(payload.features)?payload.features:String(payload.features||"").split(/[\n,]/).map((item)=>item.trim()).filter(Boolean),gallery:Array.isArray(payload.gallery)?payload.gallery:String(payload.gallery||"").split(/[\n,]/).map((item)=>item.trim()).filter(Boolean)}}; if(payload.id && !String(payload.id).startsWith("VEH-") && Number.isFinite(Number(payload.id))){await apiClient.adminUpdateVehicle(Number(payload.id),serverPayload)}else{await apiClient.adminCreateVehicle(serverPayload)} await refreshRemote();}else if(type==="maintenance"){if(isNew){await apiClient.adminCreateMaintenance({vehicle_id:Number(payload.vehicleId),start_at:payload.startAt,end_at:payload.endAt,reason:payload.reason});}else{await apiClient.adminUpdateMaintenance(payload.id,payload.status);}await refreshRemote();}else if(type==="reservations"){await apiClient.adminUpdateReservation(payload.id,payload.status);await refreshRemote();}else if(type==="support"){await apiClient.adminUpdateInquiryStatus(payload.id,payload.status);await refreshRemote();}else{app.updateRecord(type,payload.id,payload);}setEditor(null);flash(`${t.admin.saved} ${titles[type]||type}.`);}catch(error){flash(error.message||t.admin.saveFailed||"Save failed");}};
    const remove=async(type,id)=>{try{if(type==="vehicles" && Number.isFinite(Number(id))){await apiClient.adminDeleteVehicle(Number(id));await refreshRemote();}else{app.deleteRecord(type,id);}flash(`${t.admin.deleted} ${id} ${serverReady?"":"local"}`);}catch(error){flash(error.message||"Delete failed");}};
    return <div className="admin-app"><aside className="admin-sidebar"><div className="admin-brand"><img src="/frankey-rentalscars-logo.webp?v=4" alt="Frankey RentalsCars" width={900} height={180} style={{ width: "min(100%, 200px)", height: "auto", maxHeight: "none", aspectRatio: "900 / 180", objectFit: "contain", flex: "0 1 auto" }}/><div><small>{t.admin.console}</small></div></div><nav>{moduleDefs.map(([key,icon])=><button key={key} className={active===key?"is-active":""} type="button" onClick={()=>setActive(key)}><span>{icon}</span>{titles[key]}</button>)}</nav><a className="admin-back" href={PUBLIC_SITE_URL}>← {t.common.backToWebsite}</a></aside>
        <main className="admin-main"><header className="admin-topbar"><div><span>ADMIN / {String(titles[active]||active).toUpperCase()}</span><h1>{titles[active]||active}</h1></div><div className="admin-topbar__actions"><span className="admin-status"><i /> {t.admin.status}</span><div className="admin-controls" aria-label={`${t.admin.console} controls`}><button type="button" className="admin-control" onClick={toggleLanguage} aria-label={t.common.changeLanguage || "Change language"}><span className="admin-control__label">{t.admin.language}</span><strong>{language.toUpperCase()}</strong></button><button type="button" className="admin-control admin-control--theme" onClick={toggleTheme} aria-label={t.common.changeTheme || "Change theme"}><span className="admin-control__icon">{theme==="light"?"☾":"☀"}</span><span>{theme==="light"?t.admin.dark:t.admin.light}</span></button></div><span className="admin-user">{user?.email}</span><button type="button" className="admin-logout" onClick={async()=>{await logout(); window.location.href=(window.__ECOFUSION_ADMIN_STANDALONE__ === true || window.__FRANKEY_ADMIN_STANDALONE__ === true) ? "/" : (window.__ECOFUSION_ADMIN_BASE__ || "/admin/login");}}>{t.common.signOut}</button><a href={PUBLIC_SITE_URL}>{t.common.viewSite}</a></div></header><div className="admin-content"><div className="admin-notice"><strong>{t.admin.noticeTitle}</strong><span>{serverReady ? (t.admin.serverConnected || "Connected to backend") : (t.admin.localMode || "Backend data unavailable; local view shown")}</span></div>
            {active==="overview"&&<Overview t={t} remote={remote} serverReady={serverReady} onModule={setActive} language={language}/>} {["reviews","offers","gps"].includes(active)&&<section className="admin-panel"><div className="admin-panel__header"><div><span className="admin-kicker">{titles[active]}</span><h2>{language==="es"?"No conectado":"Not connected"}</h2><p>{language==="es"?"Este módulo heredado no tiene una API operativa. No se ofrecen acciones locales que aparenten guardar cambios.":"This legacy module has no operational API. Local actions that could look persistent are disabled."}</p></div></div></section>} {active==="locations"&&<p className="admin-notice">{language==="es"?"Ubicaciones en modo de solo lectura. El backend no ofrece operaciones administrativas para editarlas.":"Locations are read-only because the backend has no administrative write endpoint."}</p>} {collections[active]&&<CRUDTable t={t} title={titles[active]} rows={collections[active]} type={active} onAdd={["vehicles","maintenance"].includes(active)?()=>openEditor(active):undefined} allowDelete={active==="vehicles"} allowEdit={["vehicles","reservations","support","maintenance"].includes(active)} onEdit={(row)=>openEditor(active,row)} onDelete={(id)=>remove(active,id)}/>} {active==="content"&&<ContentManager t={t} app={app} flash={flash} language={language}/>} {active==="settings"&&<Settings t={t} settings={app.settings} setSettings={app.setSettings} flash={flash}/>} {toast&&<div className="admin-toast">{toast}</div>} {editor&&<Editor t={t} type={editor.type} row={editor.row} vehicles={remote.vehicles} language={language} onCancel={()=>setEditor(null)} onSave={save}/>}        </div></main></div>;
}

export default Admin;
