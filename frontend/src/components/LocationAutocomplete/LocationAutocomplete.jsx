import { useEffect, useMemo, useState } from "react";
import { apiClient } from "../../services/api";
import "./LocationAutocomplete.css";

function createPlacesSessionToken() {
    if (window.crypto?.randomUUID) return window.crypto.randomUUID().replace(/-/g, "");
    const bytes = new Uint8Array(16);
    window.crypto.getRandomValues(bytes);
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function normalize(value) {
    return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

function displayLocation(location) {
    if (location.address) return location.address;
    return [location.city || location.name, location.region || "California", location.countryCode || "US"]
        .filter(Boolean)
        .join(" · ");
}

function categoryKey(location) {
    if (location.category === "airport" || String(location.code || "").startsWith("CA-AIRPORT-")) return "airport";
    if (location.category === "county" || String(location.code || "").startsWith("CA-COUNTY-")) return "county";
    if (location.category === "city" || String(location.code || "").startsWith("CA-CITY-")) return "city";
    return "service";
}

function airportCode(location) {
    const code = String(location.code || "");
    return code.startsWith("CA-AIRPORT-") ? code.slice("CA-AIRPORT-".length) : "";
}

function popularRank(location) {
    const code = airportCode(location);
    const airportOrder = ["LAX", "SFO", "SAN", "SJC", "OAK", "SNA", "SMF", "BUR", "ONT", "LGB", "PSP", "FAT"];
    if (code) return airportOrder.indexOf(code) < 0 ? 50 : airportOrder.indexOf(code);
    const cityOrder = ["CA-CITY-LA", "CA-CITY-SF", "CA-CITY-SD", "CA-CITY-ANA", "CA-CITY-SV", "CA-CITY-NAP"];
    const cityIndex = cityOrder.indexOf(location.code);
    return cityIndex < 0 ? 100 : 20 + cityIndex;
}

export default function LocationAutocomplete({
    id,
    label,
    locations = [],
    value,
    onChange,
    onResolved,
    disabled = false,
    placeholder = "Search a California location",
    emptyMessage = "No California location matched your search",
    language = "es",
}) {
    const es = language === "es";
    const [query, setQuery] = useState("");
    const [open, setOpen] = useState(false);
    const [remote, setRemote] = useState([]);
    const [loading, setLoading] = useState(false);
    const [activeIndex, setActiveIndex] = useState(0);
    const [error, setError] = useState("");
    const [placesSessionToken, setPlacesSessionToken] = useState(createPlacesSessionToken);
    const selected = locations.find((location) => String(location.id) === String(value));

    const localMatches = useMemo(() => {
        const needle = normalize(query);
        const california = locations.filter((location) =>
            location?.countryCode === "US" &&
            String(location?.region || "").toLowerCase() === "california" &&
            location?.active !== false
        );
        if (!needle) {
            return [...california]
                .sort((a, b) => popularRank(a) - popularRank(b) || String(a.name).localeCompare(String(b.name)))
                .slice(0, 15);
        }
        return california.filter((location) =>
            normalize([
                location.name, location.city, location.address, location.region,
                location.code, location.category, location.keywords,
            ].join(" ")).includes(needle)
        ).slice(0, 90);
    }, [locations, query]);

    const visibleRemote = query.trim().length >= 3 && localMatches.length === 0 ? remote : [];

    const groups = useMemo(() => {
        const definitions = [
            { key: "airport", label: es ? "Aeropuertos y terminales" : "Airports & terminals" },
            { key: "city", label: es ? "Ciudades y zonas destacadas" : "Cities & key districts" },
            { key: "county", label: es ? "Los 58 condados de California" : "California's 58 counties" },
            { key: "service", label: es ? "Otras sedes de servicio" : "Other service areas" },
        ];
        return definitions.map((definition) => ({
            ...definition,
            items: localMatches.filter((location) => categoryKey(location) === definition.key),
        })).filter((group) => group.items.length > 0);
    }, [localMatches, es]);

    useEffect(() => {
        let active = true;
        if (!open || query.trim().length < 3 || localMatches.length) return undefined;
        const timer = window.setTimeout(async () => {
            setLoading(true);
            setRemote([]);
            setError("");
            try {
                const result = await apiClient.searchCaliforniaLocations(query.trim(), placesSessionToken);
                if (active) {
                    setRemote(Array.isArray(result?.suggestions) ? result.suggestions : []);
                }
            } catch (requestError) {
                if (active) {
                    setRemote([]);
                    setError(requestError.message || (es ? "No se pudo buscar la dirección. Las ubicaciones guardadas siguen disponibles." : "Address search is unavailable. Saved California locations remain available."));
                }
            } finally {
                if (active) setLoading(false);
            }
        }, 320);
        return () => {
            active = false;
            window.clearTimeout(timer);
        };
    }, [query, open, localMatches.length, es, placesSessionToken]);

    const chooseLocal = (location) => {
        onChange(String(location.id));
        setQuery(displayLocation(location));
        setOpen(false);
        setActiveIndex(0);
        setError("");
        setPlacesSessionToken(createPlacesSessionToken());
    };

    const resolveTypedAddress = async () => {
        setLoading(true);
        setError("");
        try {
            const location = await apiClient.resolveCaliforniaAddress(query.trim());
            onResolved?.(location);
            onChange(String(location.id));
            setQuery(displayLocation(location));
            setOpen(false);
            setRemote([]);
            setActiveIndex(0);
        } catch (requestError) {
            setError(requestError.message || (es
                ? "No pudimos validar esta dirección. Comprueba el número, la calle, la ciudad y el ZIP."
                : "We could not validate this address. Check the street number, street, city and ZIP."));
        } finally {
            setLoading(false);
        }
    };

    const chooseRemote = async (place) => {
        setLoading(true);
        setError("");
        try {
            const location = await apiClient.resolveCaliforniaLocation(place.placeId, placesSessionToken);
            onResolved?.(location);
            onChange(String(location.id));
            setQuery(displayLocation(location));
            setOpen(false);
            setRemote([]);
            setActiveIndex(0);
            setPlacesSessionToken(createPlacesSessionToken());
        } catch (requestError) {
            setError(requestError.message || (es ? "No pudimos validar esa dirección. Prueba con otra." : "We could not verify that address. Try another."));
        } finally {
            setLoading(false);
        }
    };

    const handleKeyDown = (event) => {
        const total = localMatches.length + visibleRemote.length;
        if (event.key === "ArrowDown") {
            event.preventDefault();
            setOpen(true);
            setActiveIndex((current) => Math.min(current + 1, Math.max(total - 1, 0)));
        } else if (event.key === "ArrowUp") {
            event.preventDefault();
            setOpen(true);
            setActiveIndex((current) => Math.max(current - 1, 0));
        } else if (event.key === "Enter" && open && total) {
            event.preventDefault();
            if (activeIndex < localMatches.length) chooseLocal(localMatches[activeIndex]);
            else void chooseRemote(visibleRemote[activeIndex - localMatches.length]);
        } else if (event.key === "Escape") {
            setOpen(false);
            setQuery(selected ? displayLocation(selected) : "");
        }
    };

    return (
        <div className="location-autocomplete">
            <label htmlFor={id}>{label}</label>
            <div className="location-autocomplete__control">
                <input
                    id={id}
                    type="search"
                    role="combobox"
                    aria-autocomplete="list"
                    aria-expanded={open && !disabled}
                    aria-controls={id + "-options"}
                    aria-label={label}
                    autoComplete="off"
                    disabled={disabled}
                    placeholder={placeholder}
                    value={open || !selected ? query : displayLocation(selected)}
                    onFocus={() => {
                        if (!disabled) {
                            setQuery("");
                            setPlacesSessionToken(createPlacesSessionToken());
                            setOpen(true);
                        }
                    }}
                    onBlur={() => window.setTimeout(() => setOpen(false), 160)}
                    onChange={(event) => {
                        setQuery(event.target.value);
                        setActiveIndex(0);
                        setOpen(true);
                        setError("");
                        if (selected && normalize(displayLocation(selected)) !== normalize(event.target.value)) onChange("");
                    }}
                    onKeyDown={handleKeyDown}
                />
                {open && !disabled && (
                    <div className="location-autocomplete__options" id={id + "-options"} role="listbox" aria-label={label}>
                        {!query.trim() && <p className="location-autocomplete__intro">{es ? "Destinos frecuentes. Escribe ciudad, aeropuerto, código o condado para filtrar." : "Popular destinations. Search by city, airport, code or county."}</p>}
                        {groups.map((group) => (
                            <div className="location-autocomplete__group" key={group.key}>
                                <div className="location-autocomplete__group-title">{group.label}</div>
                                {group.items.map((location) => {
                                    const index = localMatches.indexOf(location);
                                    const code = airportCode(location) || (group.key === "county" ? "COUNTY" : "");
                                    return (
                                        <button
                                            type="button"
                                            role="option"
                                            aria-selected={String(location.id) === String(value)}
                                            className={index === activeIndex ? "is-active" : ""}
                                            key={"local-" + location.id}
                                            onMouseDown={(event) => event.preventDefault()}
                                            onClick={() => chooseLocal(location)}
                                        >
                                            <span className="location-autocomplete__item-copy">
                                                <strong>{location.name || location.city}</strong>
                                                <small>{location.address ? location.address + " · " : ""}{displayLocation(location)}</small>
                                            </span>
                                            {code && <span className={"location-autocomplete__tag" + (group.key === "airport" ? " is-airport" : "")}>{code}</span>}
                                        </button>
                                    );
                                })}
                            </div>
                        ))}
                        {visibleRemote.map((place, index) => (
                            <button
                                type="button"
                                role="option"
                                aria-selected="false"
                                className={localMatches.length + index === activeIndex ? "is-active" : ""}
                                key={"place-" + place.placeId}
                                onMouseDown={(event) => event.preventDefault()}
                                onClick={() => void chooseRemote(place)}
                            >
                                <span className="location-autocomplete__item-copy">
                                    <strong>{place.description}</strong>
                                    <small>{es ? "Dirección en California · verificar antes de reservar" : "California address · verify before booking"}</small>
                                </span>
                                <span className="location-autocomplete__tag">{es ? "DIRECCIÓN" : "ADDRESS"}</span>
                            </button>
                        ))}
                        {loading && <p className="location-autocomplete__status">{es ? "Buscando dirección…" : "Searching address…"}</p>}
                        {!loading && !groups.length && !visibleRemote.length && (
                            <p className="location-autocomplete__status">
                                {emptyMessage}
                            </p>
                        )}
                        {!groups.length && !visibleRemote.length && query.trim().length >= 12 && /\d/.test(query) && (
                            <button
                                className="location-autocomplete__address-action"
                                type="button"
                                disabled={loading}
                                onClick={() => void resolveTypedAddress()}
                            >
                                {es ? "Validar dirección completa en California" : "Validate full California address"}
                            </button>
                        )}
                        {error && <p className="location-autocomplete__error" role="alert">{error}</p>}
                        {visibleRemote.length > 0 && <div className="location-autocomplete__google">Powered by Google</div>}
                    </div>
                )}
            </div>
            <small className="location-autocomplete__hint">
                {selected?.source === "census"
                    ? (es ? "Dirección contrastada con el geocodificador del Censo de EE. UU." : "Address checked with the U.S. Census Geocoder")
                    : selected?.placeId
                        ? "Powered by Google"
                        : (es ? "California, Estados Unidos · búsqueda local instantánea" : "California, United States · instant local search")}
            </small>
        </div>
    );
}
