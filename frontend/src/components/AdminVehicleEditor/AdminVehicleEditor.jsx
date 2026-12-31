import { useMemo, useState } from "react";
import { apiClient } from "../../services/api";
import "./AdminVehicleEditor.css";

function slugify(value) {
    return String(value || "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
}

export default function AdminVehicleEditor({ row, onCancel, onSave, language = "es" }) {
    const es = language === "es";
    const [tab, setTab] = useState("basic");
    const [draft, setDraft] = useState(() => ({
        ...row,
        name: row.name || "",
        slug: row.slug || slugify(row.name || ""),
        category: row.category || "",
        pricePerDay: row.pricePerDay ?? row.price ?? "",
        year: row.year ?? "",
        color: row.color || "",
        seats: row.seats ?? 5,
        transmission: row.transmission || "Automatic",
        fuel: row.fuel || "Gasoline",
        luggage: row.luggage ?? 3,
        airConditioning: row.airConditioning ?? true,
        description: row.description || "",
        features: Array.isArray(row.features) ? row.features : [],
        gallery: Array.isArray(row.gallery) ? row.gallery : [],
        imageUrl: row.imageUrl || "",
        location: row.location || "",
        status: row.status || "HIDDEN",
        offerEnabled: Boolean(row.offerEnabled),
        offerTitle: row.offerTitle || "",
        offerDiscountPercent: row.offerDiscountPercent ?? 0,
    }));
    const [nameTouched, setNameTouched] = useState(Boolean(row.slug));
    const [uploading, setUploading] = useState(false);
    const [uploadError, setUploadError] = useState("");
    const set = (key, value) => setDraft((current) => ({ ...current, [key]: value }));
    const uploadVehicleImages = async (files, target) => {
        const available = target === "gallery" ? Math.max(0, 12 - draft.gallery.length) : 1;
        const selectedFiles = Array.from(files || []).slice(0, available);
        if (!selectedFiles.length) return;
        setUploading(true);
        setUploadError("");
        try {
            const uploaded = [];
            for (const file of selectedFiles) {
                if (file.size > 8 * 1024 * 1024) {
                    throw new Error(es ? "Cada imagen debe pesar 8 MB o menos." : "Each image must be 8 MB or smaller.");
                }
                const result = await apiClient.adminUploadVehicleImage(file);
                if (!result?.url || !String(result.url).toLowerCase().startsWith("https://")) {
                    throw new Error(es ? "El almacenamiento no devolvió una URL segura." : "Storage did not return a secure image URL.");
                }
                uploaded.push(result.url);
            }
            if (target === "main") {
                set("imageUrl", uploaded[0]);
            } else {
                setDraft((current) => ({ ...current, gallery: [...current.gallery, ...uploaded].slice(0, 12) }));
            }
        } catch (error) {
            setUploadError(error.message || (es ? "No se pudo subir la fotografía." : "The photo could not be uploaded."));
        } finally {
            setUploading(false);
        }
    };
    const featuresText = useMemo(() => draft.features.join("\n"), [draft.features]);
    const galleryText = useMemo(() => draft.gallery.join("\n"), [draft.gallery]);
    const imageUrl = String(draft.imageUrl || "").trim();
    const isNew = Boolean(row.__new);

    const save = (event) => {
        event.preventDefault();
        const name = String(draft.name || "").trim();
        if (name.length < 2) {
            setTab("basic");
            return;
        }
        onSave({
            ...draft,
            name,
            slug: String(draft.slug || slugify(name)).trim(),
            pricePerDay: Number(draft.pricePerDay),
            seats: Number(draft.seats),
            luggage: draft.luggage === "" ? null : Number(draft.luggage),
            year: draft.year === "" ? null : Number(draft.year),
            features: featuresText.split(/[\n,]/).map((item) => item.trim()).filter(Boolean).slice(0, 24),
            gallery: galleryText.split(/[\n,]/).map((item) => item.trim()).filter((item) => /^https:\/\//i.test(item)).slice(0, 12),
            imageUrl: /^https:\/\//i.test(imageUrl) ? imageUrl : "",
            __new: isNew,
        });
    };

    return (
        <div className="admin-modal-backdrop admin-vehicle-backdrop" role="presentation">
            <section className="admin-vehicle-modal" role="dialog" aria-modal="true" aria-labelledby="admin-vehicle-editor-title">
                <header className="admin-vehicle-modal__header">
                    <div>
                        <span className="admin-kicker">{es ? "CATÁLOGO DE VEHÍCULOS" : "VEHICLE CATALOGUE"}</span>
                        <h2 id="admin-vehicle-editor-title">{isNew ? (es ? "Añadir vehículo" : "Add vehicle") : (es ? "Editar vehículo" : "Edit vehicle")}</h2>
                        <p>{es ? "Organiza la ficha por pasos. Los cambios se guardan en el catálogo cuando pulses Guardar." : "Edit each part of the vehicle. Changes are saved to the catalogue when you click Save."}</p>
                    </div>
                    <button className="admin-vehicle-modal__close" type="button" onClick={onCancel} aria-label={es ? "Cerrar" : "Close"}>×</button>
                </header>

                <nav className="admin-vehicle-tabs" role="tablist" aria-label={es ? "Datos del vehículo" : "Vehicle details"}>
                    <button type="button" role="tab" aria-selected={tab === "basic"} className={tab === "basic" ? "is-active" : ""} onClick={() => setTab("basic")}><span>01</span>{es ? "Información" : "Overview"}</button>
                    <button type="button" role="tab" aria-selected={tab === "specs"} className={tab === "specs" ? "is-active" : ""} onClick={() => setTab("specs")}><span>02</span>{es ? "Características" : "Features"}</button>
                    <button type="button" role="tab" aria-selected={tab === "media"} className={tab === "media" ? "is-active" : ""} onClick={() => setTab("media")}><span>03</span>{es ? "Fotos y oferta" : "Media & offer"}</button>
                </nav>

                <form className="admin-vehicle-editor__form" onSubmit={save}>
                    <div className="admin-vehicle-editor__body">
                        {tab === "basic" && (
                            <div className="admin-vehicle-grid">
                                <label className="span-2">{es ? "Nombre del vehículo" : "Vehicle name"}
                                    <input value={draft.name} maxLength={120} onChange={(event) => {
                                        const value = event.target.value;
                                        setDraft((current) => ({ ...current, name: value, ...(!nameTouched ? { slug: slugify(value) } : {}) }));
                                    }} required autoFocus placeholder="Toyota Corolla 2025" />
                                </label>
                                <label>{es ? "Categoría" : "Category"}
                                    <select value={draft.category} onChange={(event) => set("category", event.target.value)}>
                                        <option value="">{es ? "Selecciona categoría" : "Select category"}</option>
                                        {["Sedan","SUV","Hybrid","Compact","Minivan","Pickup","Luxury"].map((item) => <option key={item} value={item}>{item}</option>)}
                                    </select>
                                </label>
                                <label>{es ? "Precio por día (USD)" : "Daily price (USD)"}
                                    <input type="number" min="0" max="10000" step="1" value={draft.pricePerDay} onChange={(event) => set("pricePerDay", event.target.value)} required />
                                </label>
                                <label>{es ? "Año" : "Year"}
                                    <input type="number" min="1990" max="2035" value={draft.year} onChange={(event) => set("year", event.target.value)} />
                                </label>
                                <label>{es ? "Color" : "Colour"}
                                    <input value={draft.color} maxLength={60} onChange={(event) => set("color", event.target.value)} placeholder={es ? "Blanco perlado" : "Pearl white"} />
                                </label>
                                <label>{es ? "Ubicación / sede" : "Location"}
                                    <input value={draft.location} maxLength={120} onChange={(event) => set("location", event.target.value)} placeholder="California, USA" />
                                </label>
                                <label>{es ? "Estado de publicación" : "Publication status"}
                                    <select value={draft.status} onChange={(event) => set("status", event.target.value)}>
                                        <option value="HIDDEN">{es ? "Borrador / No publicado" : "Draft / Hidden"}</option>
                                        <option value="ACTIVE">{es ? "Publicado / Disponible" : "Published / Active"}</option>
                                        <option value="MAINTENANCE">{es ? "En mantenimiento" : "In maintenance"}</option>
                                    </select>
                                </label>
                                <label className="span-2">{es ? "Identificador URL (se genera con el nombre)" : "URL slug (generated from name)"}
                                    <input value={draft.slug} maxLength={140} onChange={(event) => { setNameTouched(true); set("slug", slugify(event.target.value)); }} placeholder="toyota-corolla-2025" />
                                </label>
                            </div>
                        )}

                        {tab === "specs" && (
                            <div className="admin-vehicle-grid">
                                <label>{es ? "Pasajeros" : "Passengers"}
                                    <input type="number" min="1" max="20" value={draft.seats} onChange={(event) => set("seats", event.target.value)} required />
                                </label>
                                <label>{es ? "Transmisión" : "Transmission"}
                                    <select value={draft.transmission} onChange={(event) => set("transmission", event.target.value)}>
                                        <option>Automatic</option><option>Manual</option><option>CVT</option>
                                    </select>
                                </label>
                                <label>{es ? "Combustible" : "Fuel"}
                                    <select value={draft.fuel} onChange={(event) => set("fuel", event.target.value)}>
                                        <option value="Gasoline">{es ? "Gasolina" : "Gasoline"}</option>
                                        <option value="Hybrid">{es ? "Híbrido" : "Hybrid"}</option>
                                        <option value="Electric">{es ? "Eléctrico" : "Electric"}</option>
                                        <option value="Diesel">Diesel</option>
                                    </select>
                                </label>
                                <label>{es ? "Capacidad de maletas" : "Luggage capacity"}
                                    <input type="number" min="0" max="20" value={draft.luggage} onChange={(event) => set("luggage", event.target.value)} />
                                </label>
                                <label className="admin-vehicle-switch span-2">
                                    <input type="checkbox" checked={Boolean(draft.airConditioning)} onChange={(event) => set("airConditioning", event.target.checked)} />
                                    <span>{es ? "Incluye aire acondicionado" : "Includes air conditioning"}</span>
                                </label>
                                <label className="span-2">{es ? "Descripción del vehículo" : "Vehicle description"}
                                    <textarea rows={4} maxLength={1200} value={draft.description} onChange={(event) => set("description", event.target.value)} placeholder={es ? "Describe el espacio, confort y uso recomendado…" : "Describe comfort, space and recommended use…"} />
                                </label>
                                <label className="span-2">{es ? "Características adicionales (una por línea)" : "Additional features (one per line)"}
                                    <textarea rows={6} maxLength={1800} value={featuresText} onChange={(event) => set("features", event.target.value.split(/[\n,]/).map((item) => item.trim()).filter(Boolean))} placeholder={es ? "Apple CarPlay\nCámara de reversa\nSensores de estacionamiento\nControl crucero" : "Apple CarPlay\nRear camera\nParking sensors\nCruise control"} />
                                    <small>{es ? "Las características se alinean automáticamente en la tarjeta, aunque cada vehículo tenga una cantidad distinta." : "Features are automatically aligned on the card, even when vehicles have different counts."}</small>
                                </label>
                            </div>
                        )}

                        {tab === "media" && (
                            <div className="admin-vehicle-media-layout">
                                <div className="admin-vehicle-image-preview">
                                    {imageUrl
                                        ? <img src={imageUrl} alt={draft.name || "Vehicle preview"} onError={(event) => { event.currentTarget.style.display = "none"; }} />
                                        : <div className="admin-vehicle-image-empty"><span>▧</span><strong>{es ? "Vista previa de imagen" : "Image preview"}</strong><small>{es ? "Añade una URL https para mostrar la fotografía." : "Add an https URL to preview the photo."}</small></div>}
                                </div>
                                <div className="admin-vehicle-media-fields">
                                    <label>{es ? "Subir imagen principal desde el equipo" : "Upload main image from this device"}
                                        <input type="file" accept="image/jpeg,image/png,image/webp,image/avif" disabled={uploading} onChange={(event) => { void uploadVehicleImages(event.target.files, "main"); event.target.value = ""; }} />
                                        <small>{es ? "Máximo 8 MB. También puedes pegar una URL HTTPS debajo." : "Up to 8 MB. You can also paste an HTTPS URL below."}</small>
                                    </label>
                                    <label>{es ? "Imagen principal (URL segura https)" : "Main image (secure https URL)"}
                                        <input type="url" value={draft.imageUrl} onChange={(event) => set("imageUrl", event.target.value)} placeholder="https://…" />
                                    </label>
                                    <label>{es ? "Subir fotos adicionales" : "Upload additional photos"}
                                        <input type="file" accept="image/jpeg,image/png,image/webp,image/avif" multiple disabled={uploading || draft.gallery.length >= 12} onChange={(event) => { void uploadVehicleImages(event.target.files, "gallery"); event.target.value = ""; }} />
                                        <small>{es ? "Hasta 12 fotos en la galería." : "Up to 12 gallery photos."}</small>
                                    </label>
                                    <label>{es ? "Galería (una URL https por línea)" : "Gallery (one https URL per line)"}
                                        <textarea rows={5} value={galleryText} onChange={(event) => set("gallery", event.target.value.split(/[\n,]/).map((item) => item.trim()).filter(Boolean))} placeholder={"https://…\nhttps://…"} />
                                    </label>
                                    {uploadError && <p className="admin-vehicle-upload-error" role="alert">{uploadError}</p>}
                                    <div className="admin-vehicle-upload-note">
                                        <strong>{uploading ? (es ? "Subiendo fotografías…" : "Uploading photos…") : (es ? "Formatos admitidos" : "Supported formats")}</strong>
                                        <span>JPG · PNG · WebP · AVIF</span>
                                        <small>{es ? "La carga desde el equipo utiliza el almacenamiento privado de FRANKEY y publica las imágenes mediante el Worker. Requiere que R2 esté configurado; las URL HTTPS siguen disponibles." : "Device uploads use FRANKEY storage and deliver images through the Worker. R2 must be configured first; HTTPS image URLs remain available."}</small>
                                    </div>
                                </div>
                                <div className="admin-vehicle-offer">
                                    <label className="admin-vehicle-switch"><input type="checkbox" checked={Boolean(draft.offerEnabled)} onChange={(event) => set("offerEnabled", event.target.checked)} /><span>{es ? "Activar oferta para este vehículo" : "Enable an offer for this vehicle"}</span></label>
                                    <div className="admin-vehicle-grid">
                                        <label>{es ? "Texto de oferta" : "Offer title"}<input value={draft.offerTitle} maxLength={80} onChange={(event) => set("offerTitle", event.target.value)} placeholder={es ? "Oferta especial" : "Special offer"} /></label>
                                        <label>{es ? "Descuento (%)" : "Discount (%)"}<input type="number" min="0" max="70" value={draft.offerDiscountPercent} onChange={(event) => set("offerDiscountPercent", Number(event.target.value))} /></label>
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>

                    <footer className="admin-vehicle-editor__footer">
                        <button type="button" className="admin-button admin-button--danger" onClick={onCancel}>{es ? "Cerrar sin guardar" : "Close without saving"}</button>
                        <div>
                            {tab !== "basic" && <button type="button" className="admin-button admin-button--secondary" onClick={() => setTab(tab === "media" ? "specs" : "basic")}>{es ? "Anterior" : "Previous"}</button>}
                            {tab !== "media"
                                ? <button type="button" className="admin-button admin-button--primary" onClick={() => setTab(tab === "basic" ? "specs" : "media")}>{es ? "Continuar" : "Continue"} →</button>
                                : <button type="submit" className="admin-button admin-button--primary" disabled={uploading || !draft.name.trim() || !Number.isFinite(Number(draft.pricePerDay))}>{es ? "Guardar vehículo" : "Save vehicle"}</button>}
                        </div>
                    </footer>
                </form>
            </section>
        </div>
    );
}
