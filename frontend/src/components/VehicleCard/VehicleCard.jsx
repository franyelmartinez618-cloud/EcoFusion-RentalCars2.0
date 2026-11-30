import { useEffect, useMemo, useState } from "react";
import { useApp } from "../../context/AppContext";
import { useToast } from "../../context/ToastContext";
import { Link } from "../../utils/router";
import { getVehicleFallbackImage, getVehicleImage } from "../../utils/vehicleImage";
import "./VehicleCard.css";

function FeatureIcon({ name }) {
    const paths = {
        seats: <><circle cx="12" cy="7" r="3"/><path d="M5 21v-2a7 7 0 0 1 14 0v2"/></>,
        luggage: <><rect x="4" y="7" width="16" height="13" rx="2"/><path d="M9 7V5a3 3 0 0 1 6 0v2M8 11v5m8-5v5"/></>,
        transmission: <><path d="M6 4v16M18 4v16M6 8h12M6 16h12"/><circle cx="6" cy="4" r="1.5"/><circle cx="18" cy="4" r="1.5"/></>,
        air: <><path d="M12 2v20M4.9 6.1l14.2 11.8M4.9 17.9 19.1 6.1"/><path d="m9 4 3 3 3-3M9 20l3-3 3 3"/></>,
        fuel: <><path d="M5 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16M5 21h12M17 8h2l2 3v6a2 2 0 0 1-4 0v-4"/><path d="M8 7h6v5H8z"/></>,
    };
    return <svg className="vehicle-card__feature-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name] || paths.seats}</svg>;
}

function VehicleCard({ vehicle, compact = false, index = 0 }) {
    const { translations: t, language } = useApp();
    const { showToast } = useToast();
    const [flipped, setFlipped] = useState(false);
    const translationKey = (vehicle.slug || "").replace("toyota-", "");
    const translated = t.fleet?.[translationKey] || {};
    const title = translated.name || vehicle.name || "Toyota";
    const category = translated.category || vehicle.categoryLabel || vehicle.category || (language === "es" ? "Vehículo" : "Vehicle");
    const favoriteKey = `frankey-favorite-${vehicle.id}`;
    const [favorite, setFavorite] = useState(() => {
        try { return localStorage.getItem(favoriteKey) === "1"; } catch { return false; }
    });
    const image = getVehicleImage(vehicle);
    const fallbackImage = getVehicleFallbackImage(vehicle);
    const price = Number(vehicle.price ?? vehicle.pricePerDay ?? 0);
    const currency = vehicle.currency || "USD";
    const features = useMemo(() => [
        { key: "seats", label: language === "es" ? "Pasajeros" : "Passengers", value: vehicle.seats ? `${vehicle.seats}` : "—", icon: "seats" },
        { key: "transmission", label: language === "es" ? "Transmisión" : "Transmission", value: /automatic/i.test(vehicle.transmission || "") ? (language === "es" ? "Automática" : "Automatic") : (vehicle.transmission || "—"), icon: "transmission" },
        { key: "luggage", label: language === "es" ? "Maletas" : "Luggage", value: vehicle.luggage != null ? `${vehicle.luggage}` : "—", icon: "luggage" },
        { key: "air", label: language === "es" ? "Confort" : "Comfort", value: vehicle.airConditioning ? (language === "es" ? "Aire acondicionado" : "Air conditioning") : (language === "es" ? "Estándar" : "Standard"), icon: "air" },
        ...(vehicle.efficiency ? [{ key: "efficiency", label: language === "es" ? "Eficiencia" : "Efficiency", value: vehicle.efficiency, icon: "fuel" }] : []),
    ], [language, vehicle.airConditioning, vehicle.efficiency, vehicle.luggage, vehicle.seats, vehicle.transmission]);

    useEffect(() => {
        try { localStorage.setItem(favoriteKey, favorite ? "1" : "0"); } catch {}
    }, [favorite, favoriteKey]);

    const toggleFavorite = () => {
        const next = !favorite;
        setFavorite(next);
        showToast(next
            ? `${title} ${t.vehiclesPage.favoriteAdded}`
            : `${title} ${t.vehiclesPage.favoriteRemoved}`, "success");
    };

    const showDetails = language === "es" ? "Ver detalles" : "View details";
    const hideDetails = language === "es" ? "Volver" : "Back";
    const reserve = language === "es" ? "Reservar ahora" : "Book now";
    const priceLabel = language === "es" ? "Desde" : "From";
    const perDay = t.featured?.perDay || (language === "es" ? "/ día" : "/ day");

    return (
        <article className={`vehicle-card reveal reveal--delay-${Math.min(index + 1, 4)} ${compact ? "vehicle-card--compact" : ""} ${flipped ? "is-flipped" : ""}`}>
            <div className="vehicle-card__inner">
                <section className="vehicle-card__face vehicle-card__face--front" aria-hidden={flipped} inert={flipped}>
                    <div className="vehicle-card__header">
                        <div className="vehicle-card__heading">
                            <span className="vehicle-card__eyebrow">{category}</span>
                            <h3>{title}</h3>
                            <p>{translated.description || t.vehiclesPage.descriptionFallback}</p>
                        </div>
                        <button
                            type="button"
                            className={`vehicle-card__favorite ${favorite ? "is-active" : ""}`}
                            onClick={toggleFavorite}
                            aria-label={favorite ? `${t.vehiclesPage.removeFavorite}: ${title}` : `${t.vehiclesPage.addFavorite}: ${title}`}
                            aria-pressed={favorite}
                        >{favorite ? "♥" : "♡"}</button>
                    </div>

                    <div className="vehicle-card__media">
                        <span className="vehicle-card__badge">{vehicle.categoryLabel || category}</span>
                        <img
                            src={image}
                            alt={title}
                            loading="lazy"
                            onError={(event) => {
                                const element = event.currentTarget;
                                if (element.dataset.fallbackApplied !== "true") {
                                    element.dataset.fallbackApplied = "true";
                                    element.src = fallbackImage;
                                }
                            }}
                        />
                    </div>

                    <div className="vehicle-card__quick-specs">
                        {features.slice(0, 4).map((feature) => (
                            <div className="vehicle-card__quick-spec" key={feature.key}>
                                <FeatureIcon name={feature.icon}/>
                                <span>{feature.key === "seats" ? `${feature.value} ${language === "es" ? "personas" : "people"}`
                                    : feature.key === "luggage" ? `${feature.value} ${language === "es" ? "maletas" : "bags"}`
                                    : feature.value}</span>
                            </div>
                        ))}
                    </div>

                    <div className="vehicle-card__footer">
                        <div className="vehicle-card__price">
                            <span>{priceLabel}</span>
                            <strong>{new Intl.NumberFormat(language === "es" ? "es-CO" : "en-US", { style: "currency", currency, maximumFractionDigits: 0 }).format(price)}</strong>
                            <small>{perDay}</small>
                        </div>
                        <Link to="/book" className="vehicle-card__book">{reserve}<span aria-hidden="true">→</span></Link>
                    </div>
                    <button type="button" className="vehicle-card__details-toggle" onClick={() => setFlipped(true)} aria-expanded="false">
                        {showDetails}<span aria-hidden="true">⌄</span>
                    </button>
                </section>

                <section className="vehicle-card__face vehicle-card__face--back" aria-hidden={!flipped} inert={!flipped}>
                    <div className="vehicle-card__back-heading">
                        <span className="vehicle-card__eyebrow">{language === "es" ? "DETALLES DEL VEHÍCULO" : "VEHICLE DETAILS"}</span>
                        <h3>{title}</h3>
                        <p>{translated.description || t.vehiclesPage.descriptionFallback}</p>
                    </div>
                    <div className="vehicle-card__feature-list">
                        {features.map((feature) => (
                            <div className="vehicle-card__feature" key={feature.key}>
                                <FeatureIcon name={feature.icon}/>
                                <span>{feature.label}</span>
                                <strong>{feature.value}</strong>
                            </div>
                        ))}
                        {vehicle.fuel && <div className="vehicle-card__feature"><FeatureIcon name="fuel"/><span>{language === "es" ? "Combustible" : "Fuel"}</span><strong>{vehicle.fuel}</strong></div>}
                    </div>
                    <div className="vehicle-card__back-footer">
                        <div className="vehicle-card__price">
                            <span>{priceLabel}</span>
                            <strong>{new Intl.NumberFormat(language === "es" ? "es-CO" : "en-US", { style: "currency", currency, maximumFractionDigits: 0 }).format(price)}</strong>
                            <small>{perDay}</small>
                        </div>
                        <Link to="/book" className="vehicle-card__book">{reserve}<span aria-hidden="true">→</span></Link>
                    </div>
                    <div className="vehicle-card__back-actions">
                        <button type="button" className="vehicle-card__details-toggle" onClick={() => setFlipped(false)} aria-expanded="true">{hideDetails}<span aria-hidden="true">↶</span></button>
                        <Link to={`/vehicles/${vehicle.slug}`} className="vehicle-card__spec-link">{language === "es" ? "Ficha completa" : "Full specs"} →</Link>
                    </div>
                </section>
            </div>
        </article>
    );
}

export default VehicleCard;
