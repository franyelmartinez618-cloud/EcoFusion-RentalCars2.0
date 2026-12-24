import { useEffect, useMemo, useState } from "react";
import PageShell from "../../components/PageShell/PageShell";
import VehicleCard from "../../components/VehicleCard/VehicleCard";
import { useApp } from "../../context/AppContext";
import { useAppData } from "../../context/AppDataContext";
import { apiClient } from "../../services/api";
import "../SimplePages.css";
import "./Vehicles.css";

function Vehicles() {
    const { translations: t, language } = useApp();
    const { vehicles } = useAppData();
    const [category, setCategory] = useState("all");
    const [search, setSearch] = useState("");
    const [transmission, setTransmission] = useState("all");
    const [fuel, setFuel] = useState("all");
    const [maxPrice, setMaxPrice] = useState(300);
    const [filtersOpen, setFiltersOpen] = useState(false);
    const [availability, setAvailability] = useState({ key: "", status: "idle", ids: null });
    const [bookingSearch] = useState(() => {
        try { return JSON.parse(sessionStorage.getItem("ecofusion-booking-search") || "null") || {}; }
        catch { return {}; }
    });
    const pickupAt = bookingSearch.pickupDate ? `${bookingSearch.pickupDate}T${bookingSearch.pickupTime || "10:00"}:00` : "";
    const returnAt = bookingSearch.returnDate ? `${bookingSearch.returnDate}T${bookingSearch.returnTime || "10:00"}:00` : "";
    const hasBookingSearch = Boolean(pickupAt && returnAt);
    const availabilityKey = `${pickupAt}|${returnAt}`;
    const availabilityIsCurrent = availability.key === availabilityKey;
    const availabilityStatus = !hasBookingSearch ? "idle" : availabilityIsCurrent ? availability.status : "loading";
    const availableIds = availabilityIsCurrent ? availability.ids : null;

    useEffect(() => {
        if (!hasBookingSearch) return undefined;
        let active = true;
        apiClient.availableVehicles(pickupAt, returnAt).then((rows) => {
            if (!active) return;
            setAvailability({ key: availabilityKey, ids: new Set((Array.isArray(rows) ? rows : []).map((vehicle) => String(vehicle.id))), status: "ready" });
        }).catch(() => {
            if (active) setAvailability({ key: availabilityKey, ids: null, status: "error" });
        });
        return () => { active = false; };
    }, [hasBookingSearch, pickupAt, returnAt, availabilityKey]);

    const filtered = useMemo(() => {
        const query = search.trim().toLowerCase();
        return vehicles.filter((vehicle) => {
            if (hasBookingSearch && (availabilityStatus !== "ready" || !availableIds?.has(String(vehicle.id)))) return false;
            const categoryMatch = category === "all" || vehicle.category === category;
            const transmissionMatch = transmission === "all" || vehicle.transmission === transmission;
            const actualFuel = vehicle.fuel || "";
            const fuelMatch = fuel === "all" || actualFuel === fuel;
            const rawPrice = vehicle.price ?? vehicle.pricePerDay ?? vehicle.price_per_day;
            const hasPrice = rawPrice !== null && rawPrice !== undefined && rawPrice !== "" && Number.isFinite(Number(rawPrice));
            const priceMatch = hasPrice ? Number(rawPrice) <= maxPrice : maxPrice === 300;
            const searchMatch = !query || `${vehicle.name || ""} ${vehicle.categoryLabel || ""} ${vehicle.color || ""} ${actualFuel}`.toLowerCase().includes(query);
            return categoryMatch && transmissionMatch && fuelMatch && priceMatch && searchMatch;
        });
    }, [category, search, transmission, fuel, maxPrice, vehicles, hasBookingSearch, availabilityStatus, availableIds]);

    const categories = [
        ["all", t.fleet.categories.all],
        ["compact", t.fleet.categories.compact],
        ["sedan", t.fleet.categories.sedan],
        ["suv", t.fleet.categories.suv],
        ["premium", t.fleet.categories.premium],
    ];

    return (
        <PageShell>
            <section className="vehicles-page">
                <div className="container">
                    {/* Compact fleet heading keeps the filters and available cars in view without a second hero. */}
                    <header className="vehicles-page__heading">
                        <div>
                            <span className="page-hero__eyebrow">{language === "es" ? "DISPONIBLES PARA TU VIAJE" : "READY FOR YOUR TRIP"}</span>
                            <h1>{language === "es" ? "Vehículos disponibles" : "Available vehicles"}</h1>
                        </div>
                        <span className="vehicles-page__count">{filtered.length} {language === "es" ? "vehículos" : "vehicles"}</span>
                    </header>

                    <div className="vehicles-toolbar">
                        <div className="vehicle-filters" role="tablist" aria-label={t.vehiclesPage.categoriesLabel}>
                            {categories.map(([value, label]) => (
                                <button key={value} type="button" role="tab" aria-selected={category === value} className={category === value ? "is-active" : ""} onClick={() => setCategory(value)}>{label}</button>
                            ))}
                            <button type="button" className={`vehicle-filter-toggle ${filtersOpen ? "is-active" : ""}`} onClick={() => setFiltersOpen((open) => !open)} aria-expanded={filtersOpen}>{t.vehiclesPage.filters} <span>⌄</span></button>
                        </div>
                        <label className="vehicles-search">
                            <span>⌕</span>
                            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t.vehiclesPage.searchPlaceholder} />
                        </label>
                    </div>

                    {filtersOpen && (
                        <div className="vehicles-advanced-filters reveal" aria-label={t.vehiclesPage.advancedFiltersLabel}>
                            <label><span>{t.vehiclesPage.transmission}</span><select value={transmission} onChange={(event) => setTransmission(event.target.value)}><option value="all">{t.common.any}</option><option value="Automatic">{t.vehiclesPage.automatic}</option><option value="Manual">{t.vehiclesPage.manual}</option></select></label>
                            <label><span>{t.vehiclesPage.fuel}</span><select value={fuel} onChange={(event) => setFuel(event.target.value)}><option value="all">{t.common.any}</option><option value="Hybrid">{t.vehiclesPage.hybrid}</option><option value="Gasoline">{t.vehiclesPage.gasoline}</option><option value="Electric">{t.vehiclesPage.electric}</option></select></label>
                            <label className="vehicles-price-filter"><span>{t.vehiclesPage.priceUpTo} <strong>${maxPrice}{t.vehiclesPage.perDay}</strong></span><input type="range" min="60" max="300" step="10" value={maxPrice} onChange={(event) => setMaxPrice(Number(event.target.value))} /></label>
                        </div>
                    )}

                    {(category !== "all" || transmission !== "all" || fuel !== "all" || maxPrice !== 300 || search) && (
                        <div className="active-filter-chips" aria-label={t.vehiclesPage.activeFilters}>
                            {category !== "all" && <button type="button" onClick={() => setCategory("all")}>{categories.find(([value]) => value === category)?.[1]} ×</button>}
                            {transmission !== "all" && <button type="button" onClick={() => setTransmission("all")}>{transmission} ×</button>}
                            {fuel !== "all" && <button type="button" onClick={() => setFuel("all")}>{fuel} ×</button>}
                            {maxPrice !== 300 && <button type="button" onClick={() => setMaxPrice(300)}>${maxPrice}{t.vehiclesPage.perDay} ×</button>}
                            {search && <button type="button" onClick={() => setSearch("")}>“{search}” ×</button>}
                        </div>
                    )}

                    {hasBookingSearch && availabilityStatus === "loading" && <p role="status" className="vehicles-availability-notice">{language === "es" ? "Comprobando disponibilidad real para tus fechas y horarios…" : "Checking live availability for your dates and times…"}</p>}
                    {hasBookingSearch && availabilityStatus === "error" && <p role="alert" className="vehicles-availability-notice">{language === "es" ? "No pudimos consultar la disponibilidad. Vuelve a intentarlo o selecciona un vehículo y lo verificaremos antes de crear la solicitud." : "Availability could not be checked. Try again or select a vehicle; we will verify it before creating the request."}</p>}
                    {hasBookingSearch && availabilityStatus === "ready" && <p className="vehicles-availability-notice">{language === "es" ? `Disponibles para ${bookingSearch.pickupDate} ${bookingSearch.pickupTime || "10:00"} – ${bookingSearch.returnDate} ${bookingSearch.returnTime || "10:00"}` : `Available for ${bookingSearch.pickupDate} ${bookingSearch.pickupTime || "10:00"} – ${bookingSearch.returnDate} ${bookingSearch.returnTime || "10:00"}`}</p>}
                    <div className="vehicles-grid">
                        {filtered.map((vehicle, index) => <VehicleCard key={vehicle.id} vehicle={vehicle} index={index} />)}
                    </div>

                    {!filtered.length && availabilityStatus !== "loading" && availabilityStatus !== "error" && (
                        <div className="vehicles-empty" role="status">
                            <strong>{vehicles.length === 0
                                ? (language === "es" ? "Estamos preparando nuestra flota para ti." : "We are preparing our fleet for you.")
                                : (hasBookingSearch
                                    ? (language === "es" ? "No hay vehículos disponibles para esas fechas." : "No vehicles are available for those dates.")
                                    : (language === "es" ? "No encontramos vehículos con esos criterios." : "No vehicles match those search criteria."))}</strong>
                            <p>{vehicles.length === 0
                                ? (language === "es" ? "Vuelve pronto para descubrir los vehículos disponibles de Frankey RentalsCars." : "Check back soon to discover the vehicles available from Frankey RentalsCars.")
                                : (hasBookingSearch
                                    ? (language === "es" ? "Prueba con otras fechas u horarios para encontrar opciones disponibles." : "Try different dates or times to find available options.")
                                    : (language === "es" ? "Prueba con otra búsqueda o selecciona diferentes características." : "Try another search or choose different vehicle features."))}</p>
                        </div>
                    )}
                </div>
            </section>
        </PageShell>
    );
}

export default Vehicles;
