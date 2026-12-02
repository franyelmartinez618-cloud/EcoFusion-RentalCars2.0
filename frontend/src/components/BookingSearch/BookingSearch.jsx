import { useMemo, useState } from "react";
import { useApp } from "../../context/AppContext";
import { useAppData } from "../../context/AppDataContext";
import { navigate } from "../../utils/router";
import { useToast } from "../../context/ToastContext";
import LocationAutocomplete from "../LocationAutocomplete/LocationAutocomplete";
import "./BookingSearch.css";

function BookingSearch() {
    const { translations:t, language } = useApp();
    const { locations = [] } = useAppData();
    const { showToast } = useToast();
    const [sameLocation, setSameLocation] = useState(true);
    const [resolvedLocations, setResolvedLocations] = useState([]);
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

    const locationOptions = useMemo(
        () => [...locations, ...resolvedLocations]
            .filter((location) => location && location.id && location.name && location.active !== false && location.countryCode === "US" && location.region === "California")
            .filter((location, index, rows) => rows.findIndex((item) => String(item.id) === String(location.id)) === index),
        [locations, resolvedLocations],
    );
    const onResolvedLocation = (location) => setResolvedLocations((current) => [...current.filter((item) => String(item.id) !== String(location.id)), location]);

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
            <LocationAutocomplete id="pickup-location" label={t.booking.pickupLocation} locations={locationOptions} value={pickupLocation} onChange={setPickupLocation} onResolved={onResolvedLocation} language={language} placeholder={language === "es" ? "Busca una ciudad o dirección en California" : "Search a California city or address"} emptyMessage={language === "es" ? "No encontramos ese lugar en California" : "No California location matched"} />
            <LocationAutocomplete id="return-location" label={t.booking.returnLocation} locations={locationOptions} value={sameLocation ? pickupLocation : returnLocation} onChange={setReturnLocation} onResolved={onResolvedLocation} disabled={sameLocation} language={language} placeholder={language === "es" ? "Busca una ciudad o dirección en California" : "Search a California city or address"} emptyMessage={language === "es" ? "No encontramos ese lugar en California" : "No California location matched"} />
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
