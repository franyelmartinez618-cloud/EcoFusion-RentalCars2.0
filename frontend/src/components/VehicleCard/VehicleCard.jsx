import { useEffect, useState } from "react";
import { useApp } from "../../context/AppContext";
import { useToast } from "../../context/ToastContext";
import { Link } from "../../utils/router";
import { getVehicleFallbackImage, getVehicleImage } from "../../utils/vehicleImage";
import "./VehicleCard.css";

function FeatureIcon({ kind }) {
    const common = { fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round", strokeLinejoin: "round" };
    const paths = {
        seats: <><circle cx="12" cy="7" r="3"/><path d="M5 21v-2a7 7 0 0 1 14 0v2"/></>,
        luggage: <><rect x="4" y="7" width="16" height="13" rx="2"/><path d="M9 7V5a3 3 0 0 1 6 0v2M8 11v5m8-5v5"/></>,
        transmission: <><path d="M6 4v16M18 4v16M6 8h12M6 16h12"/><circle cx="6" cy="4" r="1.5"/><circle cx="18" cy="4" r="1.5"/></>,
        air: <><path d="M12 2v20M4.9 6.1l14.2 11.8M4.9 17.9 19.1 6.1M9 4l3 3 3-3M9 20l3-3 3 3"/></>,
        fuel: <><path d="M5 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16M5 21h12M17 8h2l2 3v6a2 2 0 0 1-4 0v-4"/><path d="M8 7h6v5H8z"/></>,
    };
    return <svg className="vehicle-card__feature-icon" viewBox="0 0 24 24" aria-hidden="true" {...common}>{paths[kind] || paths.seats}</svg>;
}

function VehicleCard({ vehicle, compact = false, preview = false }) {
    const { translations: t, language } = useApp();
    const { showToast } = useToast();
    const [flipped, setFlipped] = useState(false);
    const title = vehicle.name || "Toyota";
    const slug = vehicle.slug || "vehicle";
    const key = slug.replace("toyota-", "");
    const translated = t.fleet?.[key] || {};
    const category = translated.category || vehicle.categoryLabel || vehicle.category || (language === "es" ? "Vehículo" : "Vehicle");
    const rawPrice = vehicle.price ?? vehicle.pricePerDay ?? vehicle.price_per_day;
    const basePrice = Number(rawPrice);
    const hasPrice = rawPrice !== null && rawPrice !== undefined && rawPrice !== "" && Number.isFinite(basePrice) && basePrice >= 0;
    const discountPercent = Number(vehicle.offerDiscountPercent || 0);
    const offerActive = Boolean(vehicle.offerEnabled) && Number.isFinite(discountPercent) && discountPercent > 0 && discountPercent <= 70;
    const price = hasPrice && offerActive ? basePrice * (1 - discountPercent / 100) : basePrice;
    const description = String(vehicle.description || "").trim();
    const currency = vehicle.currency || "USD";
    const image = getVehicleImage(vehicle);
    const fallback = getVehicleFallbackImage(vehicle);
    const [favorite, setFavorite] = useState(() => {
        try { return localStorage.getItem(`frankey-favorite-${vehicle.id}`) === "1"; } catch { return false; }
    });

    useEffect(() => {
        try { localStorage.setItem(`frankey-favorite-${vehicle.id}`, favorite ? "1" : "0"); } catch { /* storage is optional */ }
    }, [favorite, vehicle.id]);

    const es = language === "es";
    const features = [
        { key: "seats", label: es ? "Pasajeros" : "Passengers", value: vehicle.seats !== null && vehicle.seats !== undefined && vehicle.seats !== "" ? `${vehicle.seats} ${es ? "personas" : "people"}` : "—", kind: "seats" },
        { key: "transmission", label: es ? "Transmisión" : "Transmission", value: /automatic/i.test(vehicle.transmission || "") ? (es ? "Automática" : "Automatic") : (vehicle.transmission || "—"), kind: "transmission" },
        { key: "luggage", label: es ? "Maletas" : "Luggage", value: vehicle.luggage != null ? `${vehicle.luggage} ${es ? "maletas" : "bags"}` : "—", kind: "luggage" },
        { key: "air", label: es ? "Confort" : "Comfort", value: vehicle.airConditioning === true ? (es ? "Aire acondicionado" : "Air conditioning") : vehicle.airConditioning === false ? (es ? "Sin aire acondicionado" : "No air conditioning") : "—", kind: "air" },
        ...(vehicle.fuel ? [{ key: "fuel", label: es ? "Combustible" : "Fuel", value: vehicle.fuel, kind: "fuel" }] : []),
        ...(Array.isArray(vehicle.features) ? vehicle.features.filter((item) => typeof item === "string" && item.trim()).map((item, featureIndex) => ({ key: `extra-${featureIndex}`, label: es ? "Equipamiento" : "Equipment", value: item.trim(), kind: "seats" })) : []),
    ];
    const formatPrice = () => {
        if (!hasPrice) return es ? "Consultar" : "Contact for price";
        try {
            return new Intl.NumberFormat(es ? "es-CO" : "en-US", {
                style: "currency",
                currency,
                maximumFractionDigits: 0,
            }).format(price);
        } catch {
            return `${Math.round(price)}`;
        }
    };
    const toggleFavorite = () => {
        const next = !favorite;
        setFavorite(next);
        showToast(next
            ? `${title}: ${es ? "añadido a favoritos" : "added to favorites"}`
            : `${title}: ${es ? "eliminado de favoritos" : "removed from favorites"}`, "success");
    };

    return (
        <article data-flipped={flipped ? "true" : "false"} className={`vehicle-card ${compact ? "vehicle-card--compact" : ""} ${flipped ? "is-flipped" : ""}`}>
            <div className="vehicle-card__inner">
                <section className="vehicle-card__face vehicle-card__face--front" aria-hidden={flipped} inert={flipped}>
                    <div className="vehicle-card__header">
                        <div className="vehicle-card__heading">
                            <span className="vehicle-card__eyebrow">{category}</span>
                            <h3>{translated.name || title}</h3>
                            {description ? <p>{description}</p> : null}
                        </div>
                        <button type="button" className={`vehicle-card__favorite ${favorite ? "is-active" : ""}`} onClick={toggleFavorite} aria-pressed={favorite} aria-label={favorite ? (es ? "Quitar de favoritos" : "Remove from favorites") : (es ? "Añadir a favoritos" : "Add to favorites")}>
                            {favorite ? "♥" : "♡"}
                        </button>
                    </div>

                    <div className="vehicle-card__media">
                        <span className="vehicle-card__badge">{category}</span>
                        <img
                            src={image}
                            alt={translated.name || title}
                            loading="lazy"
                            decoding="async"
                            onError={(event) => {
                                const element = event.currentTarget;
                                if (element.dataset.fallbackApplied !== "true") {
                                    element.dataset.fallbackApplied = "true";
                                    element.src = fallback;
                                }
                            }}
                        />
                    </div>

                    <div className="vehicle-card__quick-specs">
                        {features.slice(0, 4).map((feature) => (
                            <div className="vehicle-card__quick-spec" key={feature.key}>
                                <FeatureIcon kind={feature.kind}/>
                                <span>{feature.value}</span>
                            </div>
                        ))}
                    </div>

                    <div className="vehicle-card__footer">
                        <div className="vehicle-card__price">
                            {offerActive && <span className="vehicle-card__offer-badge">{vehicle.offerTitle || (es ? "OFERTA" : "SPECIAL OFFER")} · -{discountPercent}%</span>}
                            <span>{hasPrice ? (es ? "Desde" : "From") : (es ? "Precio" : "Price")}</span>
                            {offerActive && <del>{new Intl.NumberFormat(es ? "es-CO" : "en-US", { style: "currency", currency, maximumFractionDigits: 0 }).format(basePrice)}</del>}
                            <strong>{formatPrice()}</strong>
                            {hasPrice ? <small>{t.featured?.perDay || (es ? "/ día" : "/ day")}</small> : null}
                        </div>
                        {preview ? <button type="button" className="vehicle-card__book" disabled>{es ? "Vista previa" : "Preview"}</button> : <Link to={`/book?vehicleId=${encodeURIComponent(vehicle.id)}&slug=${encodeURIComponent(slug)}`} className="vehicle-card__book">{es ? "Reservar ahora" : "Book now"} <span aria-hidden="true">→</span></Link>}
                    </div>
                    <button type="button" className="vehicle-card__details-toggle" onClick={() => setFlipped(true)} aria-expanded={flipped} aria-label={es ? `Girar tarjeta y ver detalles de ${title}` : `Flip card to view ${title} details`}>
                        {es ? "Ver detalles" : "View details"} <span aria-hidden="true">⌄</span>
                    </button>
                </section>

                <section className="vehicle-card__face vehicle-card__face--back" aria-hidden={!flipped} inert={!flipped}>
                    <div className="vehicle-card__back-heading">
                        <span className="vehicle-card__eyebrow">{es ? "DETALLES DEL VEHÍCULO" : "VEHICLE DETAILS"}</span>
                        <h3>{translated.name || title}</h3>
                        {description ? <p>{description}</p> : null}
                    </div>
                    <div className="vehicle-card__feature-list">
                        {features.map((feature) => (
                            <div className="vehicle-card__feature" key={feature.key}>
                                <FeatureIcon kind={feature.kind}/>
                                <span>{feature.label}</span>
                                <strong>{feature.value}</strong>
                            </div>
                        ))}
                    </div>
                    <div className="vehicle-card__back-footer">
                        <div className="vehicle-card__price">
                            <span>{hasPrice ? (es ? "Desde" : "From") : (es ? "Precio" : "Price")}</span>
                            <strong>{formatPrice()}</strong>
                            {hasPrice ? <small>{t.featured?.perDay || (es ? "/ día" : "/ day")}</small> : null}
                        </div>
                        {preview ? <button type="button" className="vehicle-card__book" disabled>{es ? "Vista previa" : "Preview"}</button> : <Link to={`/book?vehicleId=${encodeURIComponent(vehicle.id)}&slug=${encodeURIComponent(slug)}`} className="vehicle-card__book">{es ? "Reservar ahora" : "Book now"} <span aria-hidden="true">→</span></Link>}
                    </div>
                    <div className="vehicle-card__back-actions">
                        <button type="button" className="vehicle-card__details-toggle" onClick={() => setFlipped(false)} aria-expanded={flipped}>{es ? "Volver" : "Back"} <span aria-hidden="true">↶</span></button>
                        <Link to={`/vehicles/${slug}`} className="vehicle-card__spec-link">{es ? "Ficha completa" : "Full details"} →</Link>
                    </div>
                </section>
            </div>
        </article>
    );
}

export default VehicleCard;
