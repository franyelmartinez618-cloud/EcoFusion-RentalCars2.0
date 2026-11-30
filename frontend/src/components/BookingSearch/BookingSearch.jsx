import { useMemo, useState } from "react";
import { useApp } from "../../context/AppContext";
import { useAppData } from "../../context/AppDataContext";
import { navigate } from "../../utils/router";
import { useToast } from "../../context/ToastContext";
import "./BookingSearch.css";

function BookingSearch() {
    const { translations:t } = useApp();
    const { locations = [] } = useAppData();
    const { showToast } = useToast();
    const [sameLocation, setSameLocation] = useState(true);
    const [pickupLocation, setPickupLocation] = useState("");
    const [returnLocation, setReturnLocation] = useState("");
    const [pickupDate, setPickupDate] = useState("");
    const [returnDate, setReturnDate] = useState("");

    const locationOptions = useMemo(() => locations.filter((location) => location && location.id && location.name), [locations]);

    const submit = (event) => {
        event.preventDefault();
        if (!locationOptions.length) {
            showToast("No hay puntos de recogida activos configurados. Contacta al administrador.", "error");
            return;
        }
        if (!pickupLocation || (!sameLocation && !returnLocation) || !pickupDate || !returnDate) {
            showToast(t.homeUi.bookingInvalid, "error");
            return;
        }
        if (new Date(returnDate) <= new Date(pickupDate)) {
            showToast(t.homeUi.bookingDateError, "error");
            return;
        }
        const selectedPickup = locationOptions.find((location) => String(location.id) === String(pickupLocation));
        const selectedReturn = locationOptions.find((location) => String(location.id) === String(sameLocation ? pickupLocation : returnLocation));
        const search = {
            pickupLocationId: Number(pickupLocation),
            returnLocationId: Number(sameLocation ? pickupLocation : returnLocation),
            pickupLocationName: selectedPickup?.name || "",
            returnLocationName: selectedReturn?.name || "",
            pickupDate,
            returnDate,
        };
        sessionStorage.setItem("ecofusion-booking-search", JSON.stringify(search));
        navigate("/vehicles");
    };

    return <section className="booking-search">
        <div className="booking-search__heading">
            <div><span>{t.homeUi.bookingSearchKicker}</span><h2>{t.booking.title}</h2><p>{t.booking.subtitle}</p></div>
        </div>

        <form className="booking-search__form" onSubmit={submit}>
            <label className="booking-field booking-field--location"><span>{t.booking.pickupLocation}</span><select value={pickupLocation} onChange={(e)=>setPickupLocation(e.target.value)}><option value="">{locationOptions.length ? t.booking.selectLocation : "No hay sedes activas configuradas"}</option>{locationOptions.map((location)=><option key={location.id} value={String(location.id)}>{[location.name, location.city, location.region, location.countryCode].filter(Boolean).join(" · ")}</option>)}</select></label>
            <label className="booking-field booking-field--location"><span>{t.booking.returnLocation}</span><select value={sameLocation ? pickupLocation : returnLocation} disabled={sameLocation} onChange={(e)=>setReturnLocation(e.target.value)}><option value="">{t.booking.selectLocation}</option><option value={pickupLocation}>{t.booking.sameLocation}</option>{locationOptions.map((location)=><option key={location.id} value={String(location.id)}>{[location.name, location.city, location.region, location.countryCode].filter(Boolean).join(" · ")}</option>)}</select></label>
            <label className="booking-field"><span>{t.booking.pickupDate}</span><input type="date" value={pickupDate} onChange={(e)=>setPickupDate(e.target.value)} /></label>
            <label className="booking-field"><span>{t.booking.returnDate}</span><input type="date" value={returnDate} onChange={(e)=>setReturnDate(e.target.value)} /></label>
            <button className="booking-search__button" type="submit">{t.booking.search}<span>→</span></button>
        </form>

        <div className="booking-search__meta">
            <label><input type="checkbox" checked={sameLocation} onChange={(e)=>setSameLocation(e.target.checked)} /><span>{t.booking.sameLocation}</span></label>
            <button type="button" className="booking-search__fleet-link" onClick={()=>navigate("/vehicles")}>{t.bookingSearch.browseFleet} <span>→</span></button>
        </div>
    </section>
}
export default BookingSearch;
