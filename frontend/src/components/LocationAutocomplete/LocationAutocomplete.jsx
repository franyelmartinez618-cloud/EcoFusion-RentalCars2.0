import { useEffect, useMemo, useState } from "react";
import { apiClient } from "../../services/api";
import "./LocationAutocomplete.css";

function normalize(value) {
    return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

function displayLocation(location) {
    return [location.city || location.name, location.region || "California", location.countryCode || "US"]
        .filter(Boolean)
        .join(" · ");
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
    const [googleConfigured, setGoogleConfigured] = useState(true);
    const [loading, setLoading] = useState(false);
    const [activeIndex, setActiveIndex] = useState(0);
    const [error, setError] = useState("");
    const selected = locations.find((location) => String(location.id) === String(value));
    const visibleRemote = query.trim().length >= 2 ? remote : [];

    const localMatches = useMemo(() => {
        const needle = normalize(query);
        const california = locations.filter((location) =>
            location?.countryCode === "US" &&
            String(location?.region || "").toLowerCase() === "california" &&
            location?.active !== false
        );
        if (!needle) return california.slice(0, 12);
        return california.filter((location) =>
            normalize([location.name, location.city, location.address, location.region].join(" ")).includes(needle)
        ).slice(0, 12);
    }, [locations, query]);

    useEffect(() => {
        let active = true;
        if (!open || query.trim().length < 2) return undefined;
        const timer = window.setTimeout(async () => {
            setLoading(true);
            setRemote([]);
            setError("");
            try {
                const result = await apiClient.searchCaliforniaLocations(query.trim());
                if (active) {
                    setRemote(Array.isArray(result?.suggestions) ? result.suggestions : []);
                    setGoogleConfigured(Boolean(result?.configured));
                }
            } catch (requestError) {
                if (active) {
                    setRemote([]);
                    setError(requestError.message || (es ? "No se pudo buscar en California." : "California search is unavailable."));
                }
            } finally {
                if (active) setLoading(false);
            }
        }, 260);
        return () => {
            active = false;
            window.clearTimeout(timer);
        };
    }, [query, open, es]);

    const chooseLocal = (location) => {
        onChange(String(location.id));
        setQuery(displayLocation(location));
        setOpen(false);
        setActiveIndex(0);
        setError("");
    };

    const chooseRemote = async (place) => {
        setLoading(true);
        setError("");
        try {
            const location = await apiClient.resolveCaliforniaLocation(place.placeId);
            onResolved?.(location);
            onChange(String(location.id));
            setQuery(displayLocation(location));
            setOpen(false);
            setRemote([]);
            setActiveIndex(0);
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
                            setOpen(true);
                        }
                    }}
                    onBlur={() => window.setTimeout(() => setOpen(false), 140)}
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
                        {localMatches.map((location, index) => (
                            <button
                                type="button"
                                role="option"
                                aria-selected={String(location.id) === String(value)}
                                className={index === activeIndex ? "is-active" : ""}
                                key={"local-" + location.id}
                                onMouseDown={(event) => event.preventDefault()}
                                onClick={() => chooseLocal(location)}
                            >
                                <strong>{location.name || location.city}</strong>
                                <small>{displayLocation(location)}</small>
                            </button>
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
                                <strong>{place.description}</strong>
                                <small>{es ? "Verificar dirección en California" : "Verify California address"}</small>
                            </button>
                        ))}
                        {loading && <p className="location-autocomplete__status">{es ? "Buscando ubicaciones…" : "Searching locations…"}</p>}
                        {!loading && !localMatches.length && !visibleRemote.length && <p className="location-autocomplete__status">{googleConfigured ? emptyMessage : (es ? "La búsqueda de direcciones no está configurada. Por ahora solo aparecen las sedes existentes de California." : "Live address search is not configured. Only existing California service areas are available for now.")}</p>}
                        {error && <p className="location-autocomplete__error" role="alert">{error}</p>}
                        {visibleRemote.length > 0 && <div className="location-autocomplete__google">Powered by Google</div>}
                    </div>
                )}
            </div>
            <small className="location-autocomplete__hint">{selected?.placeId ? "Powered by Google" : (es ? "Solo direcciones verificadas de California, Estados Unidos." : "Verified locations in California, United States only.")}</small>
        </div>
    );
}
