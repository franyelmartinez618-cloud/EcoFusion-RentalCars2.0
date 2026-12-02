import { useMemo, useState } from "react";
import { useApp } from "../../context/AppContext";
import { useAppData } from "../../context/AppDataContext";
import { navigate } from "../../utils/router";
import { useToast } from "../../context/ToastContext";
import "./BookingSearch.css";

function normalizeSearch(value) {
    return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

function formatLocation(location) {
    return [location.city || location.name?.replace(/ service area$/i, ""), location.region || "California", location.countryCode || "US"].filter(Boolean).join(" · ");
}

function LocationCombobox({ id, label, locations, value, onChange, disabled, placeholder, emptyMessage }) {
    const [query, setQuery] = useState("");
    const [open, setOpen] = useState(false);
    const [activeIndex, setActiveIndex] = useState(0);
    const selected = locations.find((location) => String(location.id) === String(value));
    const filtered = useMemo(() => {
        const needle = normalizeSearch(query);
        if (!needle) return locations.slice(0, 80);
        return locations.filter((location) => normalizeSearch(formatLocation(location)).includes(needle)).slice(0, 80);
    }, [locations, query]);

    const inputValue = open || !selected ? query : formatLocation(selected);

    const choose = (location) => {
        onChange(String(location.id));
        setQuery(formatLocation(location));
        setOpen(false);
        setActiveIndex(0);
    };

    const handleKeyDown = (event) => {
        if (event.key === "ArrowDown") {
            event.preventDefault();
            setOpen(true);
            setActiveIndex((index) => Math.min(index + 1, Math.max(filtered.length - 1, 0)));
        } else if (event.key === "ArrowUp") {
            event.preventDefault();
            setOpen(true);
            setActiveIndex((index) => Math.max(index - 1, 0));
        } else if (event.key === "Enter" && open && filtered[activeIndex]) {
            event.preventDefault();
            choose(filtered[activeIndex]);
        } else if (event.key === "Escape") {
            setOpen(false);
            setQuery(selected ? formatLocation(selected) : "");
        }
    };

    return <div className="booking-location">
        <label htmlFor={id}>{label}</label>
        <div className="booking-location__control">
            <input
                id={id}
                type="search"
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={open && !disabled}
                aria-controls={`${id}-options`}
                aria-activedescendant={open && filtered[activeIndex] ? `${id}-option-${filtered[activeIndex].id}` : undefined}
                aria-label={label}
                autoComplete="off"
                disabled={disabled}
                placeholder={placeholder}
                value={inputValue}
                onFocus={() => {
                    if (!disabled) {
                        setQuery("");
                        setOpen(true);
                    }
                }}
                onBlur={(event) => {
                    if (!event.currentTarget.parentElement.contains(event.relatedTarget)) {
                        setOpen(false);
                        setQuery(selected ? formatLocation(selected) : "");
                    }
                }}
                onChange={(event) => {
                    setQuery(event.target.value);
                    setActiveIndex(0);
                    setOpen(true);
                    if (selected && normalizeSearch(formatLocation(selected)) !== normalizeSearch(event.target.value)) onChange("");
                }}
                onKeyDown={handleKeyDown}
            />
            {open && !disabled && <div className="booking-location__options" id={`${id}-options`} role="listbox" aria-label={label}>
                {filtered.length ? filtered.map((location, index) => <button
                    id={`${id}-option-${location.id}`}
                    type="button"
                    role="option"
                    aria-selected={String(location.id) === String(value)}
                    className={index === activeIndex ? "is-active" : ""}
                    key={location.id}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => choose(location)}
                >{formatLocation(location)}</button>) : <p role="status">{emptyMessage}</p>}
            </div>}
        </div>
    </div>;
}

function BookingSearch() {
    const { translations:t, language } = useApp();
    const { locations = [] } = useAppData();
    const { showToast } = useToast();
    const [sameLocation, setSameLocation] = useState(true);
    const [pickupLocation, setPickupLocation] = useState("");
    const [returnLocation, setReturnLocation] = useState("");
    const [pickupDate, setPickupDate] = useState("");
    const [returnDate, setReturnDate] = useState("");
    const [pickupTime, setPickupTime] = useState("10:00");
    const [returnTime, setReturnTime] = useState("10:00");
    const [today] = useState(() => {
        const date = new Date();
        return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    });

    const locationOptions = useMemo(() => locations.filter((location) => location && location.id && location.name && location.active !== false), [locations]);

    const submit = (event) => {
        event.preventDefault();
        if (!locationOptions.length) {
            showToast("No hay puntos de recogida activos configurados. Contacta al administrador.", "error");
            return;
        }
        if (!pickupLocation || (!sameLocation && !returnLocation) || !pickupDate || !returnDate || !pickupTime || !returnTime) {
            showToast(t.homeUi.bookingInvalid, "error");
            return;
        }
        if (`${returnDate}T${returnTime}` <= `${pickupDate}T${pickupTime}`) {
            showToast(t.homeUi.bookingDateError, "error");
            return;
        }
        const selectedPickup = locationOptions.find((location) => String(location.id) === String(pickupLocation));
        const selectedReturn = locationOptions.find((location) => String(location.id) === String(sameLocation ? pickupLocation : returnLocation));
        const search = {
            pickupLocationId: pickupLocation,
            returnLocationId: sameLocation ? pickupLocation : returnLocation,
            pickupLocationName: selectedPickup?.name || "",
            returnLocationName: selectedReturn?.name || "",
            pickupDate,
            returnDate,
            pickupTime,
            returnTime,
        };
        sessionStorage.setItem("ecofusion-booking-search", JSON.stringify(search));
        navigate("/vehicles");
    };

    return <section className="booking-search">
        <div className="booking-search__heading">
            <div><span>{t.homeUi.bookingSearchKicker}</span><h2>{t.booking.title}</h2><p>{t.booking.subtitle}</p></div>
        </div>

        <form className="booking-search__form" onSubmit={submit}>
            <LocationCombobox id="pickup-location" label={t.booking.pickupLocation} locations={locationOptions} value={pickupLocation} onChange={setPickupLocation} placeholder={locationOptions.length ? t.booking.selectLocation : (language === "es" ? "No hay puntos activos" : "No active locations")} emptyMessage={language === "es" ? "No encontramos ese sector de California" : "No matching California location was found"} />
            <LocationCombobox id="return-location" label={t.booking.returnLocation} locations={locationOptions} value={sameLocation ? pickupLocation : returnLocation} onChange={setReturnLocation} disabled={sameLocation} placeholder={t.booking.selectLocation} emptyMessage={language === "es" ? "No encontramos ese sector de California" : "No matching California location was found"} />
            <label className="booking-field"><span>{t.booking.pickupDate}</span><input type="date" min={today} value={pickupDate} onChange={(e)=>{setPickupDate(e.target.value);if(returnDate && e.target.value > returnDate)setReturnDate("");}} required /></label>
            <label className="booking-field"><span>{t.booking.returnDate}</span><input type="date" min={pickupDate || today} value={returnDate} onChange={(e)=>setReturnDate(e.target.value)} required /></label>
            <label className="booking-field"><span>{language === "es" ? "Hora de recogida" : "Pickup time"}</span><input type="time" value={pickupTime} onChange={(e)=>setPickupTime(e.target.value)} required /></label>
            <label className="booking-field"><span>{language === "es" ? "Hora de devolución" : "Return time"}</span><input type="time" value={returnTime} onChange={(e)=>setReturnTime(e.target.value)} required /></label>
            <button className="booking-search__button" type="submit">{t.booking.search}<span>→</span></button>
        </form>

        <div className="booking-search__meta">
            <label><input type="checkbox" checked={sameLocation} onChange={(e)=>setSameLocation(e.target.checked)} /><span>{t.booking.sameLocation}</span></label>
            <button type="button" className="booking-search__fleet-link" onClick={()=>navigate("/vehicles")}>{t.bookingSearch.browseFleet} <span>→</span></button>
        </div>
    </section>
}
export default BookingSearch;
