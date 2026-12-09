import { useEffect, useMemo, useState } from "react";
import PageShell from "../../components/PageShell/PageShell";
import { useApp } from "../../context/AppContext";
import { useAppData } from "../../context/AppDataContext";
import { useAuth } from "../../context/AuthContext";
import { apiClient } from "../../services/api";
import { getVehicleImage } from "../../utils/vehicleImage";
import LocationAutocomplete from "../../components/LocationAutocomplete/LocationAutocomplete";
import { Link, navigate } from "../../utils/router";
import "./Booking.css";

function readSavedSearch() {
    try {
        return JSON.parse(sessionStorage.getItem("ecofusion-booking-search") || "null") || {};
    } catch {
        return {};
    }
}

function Booking() {
    const { language } = useApp();
    const { vehicles, locations } = useAppData();
    const { user } = useAuth();
    const params = useMemo(() => new URLSearchParams(window.location.search), []);
    const vehicleId = params.get("vehicleId") || "";
    const slug = params.get("slug") || "";
    const vehicle = vehicles.find((item) => String(item.id) === String(vehicleId) || item.slug === slug);
    const [saved] = useState(readSavedSearch);
    const [pickupLocationId, setPickupLocationId] = useState(String(saved.pickupLocationId || ""));
    const [returnLocationId, setReturnLocationId] = useState(String(saved.returnLocationId || saved.pickupLocationId || ""));
    const [pickupDate, setPickupDate] = useState(saved.pickupDate || "");
    const [returnDate, setReturnDate] = useState(saved.returnDate || "");
    const [pickupTime, setPickupTime] = useState(saved.pickupTime || "10:00");
    const [returnTime, setReturnTime] = useState(saved.returnTime || "10:00");
    const [today] = useState(() => {
        const date = new Date();
        return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    });
    const [busy, setBusy] = useState(false);
    const [reservation, setReservation] = useState(null);
    const [quoteState, setQuoteState] = useState(null);
    const [error, setError] = useState("");
    const [identityRequired, setIdentityRequired] = useState(false);
    const [resolvedLocations, setResolvedLocations] = useState([]);

    useEffect(() => {
        let active = true;
        const placeIds = [...new Set([pickupLocationId, returnLocationId]
            .filter((value) => String(value).startsWith("google:"))
            .map((value) => String(value).slice(7)))];
        if (!placeIds.length) return undefined;
        Promise.all(placeIds.map((placeId) => apiClient.resolveCaliforniaLocation(placeId)))
            .then((rows) => {
                if (active) setResolvedLocations(rows);
            })
            .catch(() => {
                if (active) setError(language === "es"
                    ? "No pudimos volver a verificar una dirección de California. Selecciónala nuevamente."
                    : "We could not re-verify a California location. Please select it again.");
            });
        return () => { active = false; };
    }, [pickupLocationId, returnLocationId, language]);

    const activeLocations = useMemo(
        () => [...(locations || []), ...resolvedLocations]
            .filter((location) => location?.active !== false && location?.id != null && location?.countryCode === "US" && location?.region === "California")
            .filter((location, index, rows) => rows.findIndex((item) => String(item.id) === String(location.id)) === index),
        [locations, resolvedLocations],
    );
    const money = (value, currency = "USD") => {
        const amount = Number(value);
        if (value === null || value === undefined || value === "" || !Number.isFinite(amount) || amount < 0) return language === "es" ? "Consultar precio" : "Contact for price";
        return new Intl.NumberFormat(language === "es" ? "es-CO" : "en-US", { style: "currency", currency, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount);
    };

    const quoteInput = useMemo(() => {
        if (!vehicle || !pickupDate || !returnDate || !pickupTime || !returnTime || `${returnDate}T${returnTime}` <= `${pickupDate}T${pickupTime}`) return null;
        const pickupAt = `${pickupDate}T${pickupTime}:00`;
        const returnAt = `${returnDate}T${returnTime}:00`;
        return {
            key: [vehicle.id, pickupAt, returnAt].join("|"),
            vehicleId: vehicle.id,
            pickupAt,
            returnAt,
        };
    }, [vehicle, pickupDate, returnDate, pickupTime, returnTime]);

    const quote = quoteInput && quoteState?.key === quoteInput.key ? quoteState.data : null;
    const quoteError = quoteInput && quoteState?.key === quoteInput.key ? quoteState.error : "";
    const quoteLoading = Boolean(quoteInput && quoteState?.key !== quoteInput.key);

    useEffect(() => {
        if (!quoteInput) return undefined;
        let active = true;
        apiClient.vehiclePriceQuote(quoteInput.vehicleId, quoteInput.pickupAt, quoteInput.returnAt)
            .then((result) => {
                if (active) setQuoteState({ key: quoteInput.key, data: result, error: "" });
            })
            .catch((requestError) => {
                if (active) setQuoteState({
                    key: quoteInput.key,
                    data: null,
                    error: requestError.message || (language === "es" ? "No pudimos calcular el precio para estas fechas." : "We could not calculate the price for these dates."),
                });
            });
        return () => { active = false; };
    }, [quoteInput, language]);

    const submit = async (event) => {
        event.preventDefault();
        setError("");
        setIdentityRequired(false);
        setReservation(null);
        if (!vehicle || !Number.isSafeInteger(Number(vehicle.id)) || Number(vehicle.id) <= 0) {
            setError(language === "es" ? "No encontramos el vehículo seleccionado. Vuelve a elegirlo en la flota." : "We couldn't find the selected vehicle. Choose it again from the fleet.");
            return;
        }
        if (!pickupLocationId || !returnLocationId || !pickupDate || !returnDate || !pickupTime || !returnTime) {
            setError(language === "es" ? "Completa las sedes y las fechas para continuar." : "Choose locations and dates to continue.");
            return;
        }
        if (`${returnDate}T${returnTime}` <= `${pickupDate}T${pickupTime}`) {
            setError(language === "es" ? "La devolución debe ser posterior a la recogida." : "Return must be after pickup.");
            return;
        }
        if (!quoteInput || quoteLoading || !quote) {
            setError(quoteError || (language === "es"
                ? "Estamos calculando el precio en el servidor. Espera a que aparezca el desglose antes de enviar la solicitud."
                : "The server is calculating the price. Wait for the breakdown before submitting the request."));
            return;
        }
        if (!quote.available) {
            setError(language === "es"
                ? "El vehículo no está disponible para esas fechas. Cambia las fechas o selecciona otro vehículo."
                : "This vehicle is not available for those dates. Change the dates or choose another vehicle.");
            return;
        }
        if (!user) {
            sessionStorage.setItem("ecofusion-auth-return", window.location.pathname + window.location.search);
            navigate("/sign-in");
            return;
        }
        if (user.registrationRequired) {
            navigate("/complete-account");
            return;
        }
        if (!activeLocations.some((item) => String(item.id) === pickupLocationId) || !activeLocations.some((item) => String(item.id) === returnLocationId)) {
            setError(language === "es" ? "Una de las sedes ya no está disponible. Actualiza la página y selecciona otra." : "One of the locations is no longer available. Refresh and choose another.");
            return;
        }

        const pickupAt = `${pickupDate}T${pickupTime}:00`;
        const returnAt = `${returnDate}T${returnTime}:00`;
        const pickupUsesGoogle = pickupLocationId.startsWith("google:");
        const returnUsesGoogle = returnLocationId.startsWith("google:");
        const pickupLocation = activeLocations.find((item) => String(item.id) === pickupLocationId);
        const returnLocation = activeLocations.find((item) => String(item.id) === returnLocationId);
        setBusy(true);
        try {
            const identity = await apiClient.identityStatus();
            if (identity?.status !== "verified") {
                setIdentityRequired(true);
                setBusy(false);
                return;
            }
            const check = await apiClient.availability(vehicle.id, pickupAt, returnAt);
            if (!check?.available) {
                throw new Error(language === "es" ? "Este vehículo no está disponible para esas fechas. Elige otras fechas o un vehículo diferente." : "This vehicle is not available for those dates. Choose other dates or another vehicle.");
            }
            const needsCatalogRefresh = (!pickupUsesGoogle && !Number.isSafeInteger(Number(pickupLocationId)))
                || (!returnUsesGoogle && !Number.isSafeInteger(Number(returnLocationId)));
            const latestLocations = needsCatalogRefresh ? await apiClient.locations() : activeLocations;
            const resolveCatalogId = (value, selected) => {
                if (value.startsWith("google:")) return null;
                if (Number.isSafeInteger(Number(value))) return Number(value);
                const code = selected?.code || value.replace(/^LOC-/, "");
                const match = latestLocations.find((item) => item.code === code);
                if (!match || !Number.isSafeInteger(Number(match.id))) {
                    throw new Error(language === "es"
                        ? "No pudimos actualizar esa sede de California. Comprueba tu conexión y vuelve a seleccionarla."
                        : "We could not refresh that California location. Check your connection and select it again.");
                }
                return Number(match.id);
            };
            const resolvedPickupId = resolveCatalogId(pickupLocationId, pickupLocation);
            const resolvedReturnId = resolveCatalogId(returnLocationId, returnLocation);

            const created = await apiClient.createReservation({
                vehicle_id: Number(vehicle.id),
                pickup_at: pickupAt,
                return_at: returnAt,
                pickup_location_id: pickupUsesGoogle ? null : resolvedPickupId,
                return_location_id: returnUsesGoogle ? null : resolvedReturnId,
                pickup_place_id: pickupUsesGoogle ? (pickupLocation?.placeId || pickupLocationId.slice(7)) : null,
                return_place_id: returnUsesGoogle ? (returnLocation?.placeId || returnLocationId.slice(7)) : null,
                currency: "USD",
                notes: "",
            });
            setReservation(created);
        } catch (requestError) {
            setError(requestError?.message || (language === "es" ? "No pudimos completar la reserva." : "We couldn't complete the reservation."));
        } finally {
            setBusy(false);
        }
    };

    return (
        <PageShell>
            <section className="booking-flow">
                <div className="container">
                    <div className="booking-flow__heading">
                        <span className="page-hero__eyebrow">{language === "es" ? "RESERVA SEGURA" : "SECURE BOOKING"}</span>
                        <h1>{language === "es" ? "Completa tu reserva" : "Complete your booking"}</h1>
                        <p>{language === "es" ? "Confirma el vehículo, las sedes y las fechas para enviar tu solicitud de alquiler." : "Confirm your vehicle, locations and dates to submit your rental request."}</p>
                    </div>

                    {reservation ? (
                        <section className="booking-flow__confirmation">
                            <span className="booking-flow__success">✓ {language === "es" ? "Reserva creada" : "Reservation created"}</span>
                            <h2>{language === "es" ? "Tu solicitud está en revisión" : "Your request is under review"}</h2>
                            <p>{language === "es" ? "Referencia" : "Reference"}: <strong>{reservation.id}</strong></p>
                            <p>{language === "es"
                                ? "La solicitud quedó registrada como pendiente. Todavía no tienes que firmar ni pagar: el equipo debe aprobar la reserva. Después, en Mi cuenta → Mis reservas, aparecerá «Revisar aviso y contrato» para leer y dibujar tus firmas. El enlace de prueba de pago aparecerá únicamente después de firmar."
                                : "Your request is now pending. You do not sign or pay yet: the team must approve the reservation. Then, in My Account → My reservations, you will see “Review notice and agreement” to read and draw your signatures. The demo payment link appears only after signing."}</p>
                            <div className="booking-flow__quote-breakdown">
                                <div><span>{language === "es" ? "Días de alquiler" : "Rental days"}</span><strong>{reservation.days || quote?.days || 1}</strong></div>
                                <div><span>{language === "es" ? "Tarifa diaria aplicada" : "Applied daily rate"}</span><strong>{money(reservation.dailyRate ?? quote?.dailyRate, reservation.currency)}</strong></div>
                                {Number(reservation.discountAmount ?? quote?.discountAmount) > 0 && <div><span>{language === "es" ? "Descuento" : "Discount"}</span><strong>−{money(reservation.discountAmount ?? quote?.discountAmount, reservation.currency)}</strong></div>}
                                <div><span>{language === "es" ? "Subtotal" : "Subtotal"}</span><strong>{money(reservation.subtotal, reservation.currency)}</strong></div>
                                <div><span>{language === "es" ? "Impuestos estimados" : "Estimated taxes"}</span><strong>{money(reservation.taxes, reservation.currency)}</strong></div>
                                <div><span>{language === "es" ? "Cargos adicionales" : "Additional fees"}</span><strong>{money(reservation.fees, reservation.currency)}</strong></div>
                                <div className="booking-flow__quote-total"><span>{language === "es" ? "Total estimado" : "Estimated total"}</span><strong>{money(reservation.total, reservation.currency)}</strong></div>
                            </div>
                            {error && <p className="booking-flow__notice">{error}</p>}
                            <Link className="button button--primary" to="/account?tab=reservations">{language === "es" ? "Ver mis reservas y próximos pasos" : "View my reservations and next steps"}</Link>
                        </section>
                    ) : (
                        <div className="booking-flow__grid">
                            <form className="booking-flow__form" onSubmit={submit}>
                                <div className="booking-flow__section-title"><span>01</span><div><h2>{language === "es" ? "Fechas y ubicaciones" : "Dates and locations"}</h2><p>{language === "es" ? "Selecciona dónde recoges y devuelves el vehículo." : "Choose where you will pick up and return the vehicle."}</p></div></div>
                                <LocationAutocomplete
                                    id="booking-pickup-location"
                                    label={language === "es" ? "Lugar de recogida" : "Pickup location"}
                                    locations={activeLocations}
                                    value={pickupLocationId}
                                    onChange={(value) => {
                                        setPickupLocationId(value);
                                        if (returnLocationId === pickupLocationId) setReturnLocationId(value);
                                    }}
                                    onResolved={(location) => setResolvedLocations((current) => [...current.filter((item) => String(item.id) !== String(location.id)), location])}
                                    language={language}
                                    placeholder={language === "es" ? "Busca una ciudad, zona o dirección de California" : "Search a California city, area or address"}
                                />
                                <LocationAutocomplete
                                    id="booking-return-location"
                                    label={language === "es" ? "Lugar de devolución" : "Return location"}
                                    locations={activeLocations}
                                    value={returnLocationId}
                                    onChange={setReturnLocationId}
                                    onResolved={(location) => setResolvedLocations((current) => [...current.filter((item) => String(item.id) !== String(location.id)), location])}
                                    language={language}
                                    placeholder={language === "es" ? "Busca una ciudad, zona o dirección de California" : "Search a California city, area or address"}
                                />
                                <div className="booking-flow__dates">
                                    <label>{language === "es" ? "Fecha de recogida" : "Pickup date"}<input type="date" min={today} value={pickupDate} onChange={(event) => { setPickupDate(event.target.value); if (returnDate && event.target.value > returnDate) setReturnDate(""); }} required /></label>
                                    <label>{language === "es" ? "Hora de recogida" : "Pickup time"}<input type="time" value={pickupTime} onChange={(event) => setPickupTime(event.target.value)} required /></label>
                                    <label>{language === "es" ? "Fecha de devolución" : "Return date"}<input type="date" min={pickupDate || today} value={returnDate} onChange={(event) => setReturnDate(event.target.value)} required /></label>
                                    <label>{language === "es" ? "Hora de devolución" : "Return time"}<input type="time" value={returnTime} onChange={(event) => setReturnTime(event.target.value)} required /></label>
                                </div>
                                {!user && <p className="booking-flow__notice">{language === "es" ? "Tendrás que iniciar sesión para confirmar la reserva." : "You must sign in to confirm this booking."}</p>}
                                {user?.registrationRequired && <p className="booking-flow__notice">{language === "es" ? "Completa tu perfil y verificaciones para poder reservar." : "Complete your profile and verifications before booking."}</p>}
                                {identityRequired && <div className="booking-flow__notice" role="alert"><strong>{language === "es" ? "Verificación de identidad pendiente" : "Identity verification required"}</strong><p>{language === "es" ? "Antes de solicitar un vehículo debes verificar tu documento de identidad y tu licencia vigente mediante nuestro proveedor seguro. La política de alquiler exige tener al menos 20 años." : "Before requesting a vehicle, verify your identity document and valid driver's license through our secure provider. Rental policy requires a minimum age of 20."}</p><Link to="/account?tab=identity" className="button button--primary">{language === "es" ? "Verificar mis documentos" : "Verify my documents"} →</Link></div>}
                                {!activeLocations.length && <p className="booking-flow__notice">{language === "es" ? "No hay puntos de recogida activos disponibles. Contacta al equipo para recibir ayuda." : "No active pickup locations are available. Contact the team for assistance."}</p>}
                                {error && <p className="booking-flow__error" role="alert">{error}</p>}
                                <button className="booking-flow__submit" type="submit" disabled={busy || !activeLocations.length || !quoteInput || quoteLoading || !quote || !quote.available || !Number.isSafeInteger(Number(vehicle?.id))}>{busy ? (language === "es" ? "Comprobando disponibilidad…" : "Checking availability…") : (language === "es" ? "Consultar disponibilidad y reservar" : "Check availability and reserve")} <span>→</span></button>
                                <small className="booking-flow__fineprint">{language === "es" ? "Primero se envía una solicitud sin cobro. Después de aprobar la identidad y la reserva, revisarás y firmarás los documentos; el pago se habilita al final." : "First, you submit a request with no charge. After identity and reservation approval, you review and sign the documents; payment is enabled last."}</small>
                            </form>

                            <aside className="booking-flow__vehicle">
                                {vehicle ? <img src={getVehicleImage(vehicle)} alt={vehicle.name} /> : <div className="booking-flow__empty-car">FRANKEY</div>}
                                <span>{language === "es" ? "VEHÍCULO SELECCIONADO" : "SELECTED VEHICLE"}</span>
                                <h2>{vehicle?.name || (language === "es" ? "Ningún vehículo seleccionado" : "No vehicle selected")}</h2>
                                {vehicle && <div className="booking-flow__specs"><span>{vehicle.seats !== null && vehicle.seats !== undefined && vehicle.seats !== "" ? `${vehicle.seats} ${language === "es" ? "pasajeros" : "passengers"}` : (language === "es" ? "Pasajeros no especificados" : "Passenger count not specified")}</span><span>{vehicle.transmission || (language === "es" ? "Transmisión no especificada" : "Transmission not specified")}</span><span>{vehicle.airConditioning === true ? (language === "es" ? "Aire acondicionado" : "Air conditioning") : vehicle.airConditioning === false ? (language === "es" ? "Sin aire acondicionado" : "No air conditioning") : (language === "es" ? "Confort no especificado" : "Comfort not specified")}</span></div>}
                                {vehicle && <div className="booking-flow__price"><small>{language === "es" ? "DESDE POR DÍA" : "FROM PER DAY"}</small><strong>{money(vehicle.price ?? vehicle.pricePerDay ?? vehicle.price_per_day)}</strong><span>{language === "es" ? "Tarifa base antes de ofertas e impuestos" : "Base rate before offers and taxes"}</span></div>}
                                {pickupDate && returnDate && pickupTime && returnTime && (
                                    <div className="booking-flow__quote-card" aria-live="polite">
                                        <div className="booking-flow__quote-heading"><strong>{language === "es" ? "Desglose de tu alquiler" : "Your rental breakdown"}</strong><span>{quoteLoading ? "…" : quote ? (language === "es" ? "Calculado" : "Calculated") : (language === "es" ? "Pendiente" : "Pending")}</span></div>
                                        {quoteLoading && <p>{language === "es" ? "Calculando tarifa, oferta e impuestos…" : "Calculating rate, offer and taxes…"}</p>}
                                        {quoteError && <p className="booking-flow__quote-error">{quoteError}</p>}
                                        {quote && <>
                                            <div><span>{language === "es" ? "Duración" : "Duration"}</span><strong>{quote.days} {language === "es" ? (quote.days === 1 ? "día" : "días") : (quote.days === 1 ? "day" : "days")}</strong></div>
                                            <div><span>{language === "es" ? "Tarifa diaria" : "Daily rate"}</span><strong>{money(quote.dailyRate, quote.currency)}</strong></div>
                                            {Number(quote.discountAmount) > 0 && <div className="booking-flow__quote-discount"><span>{language === "es" ? `Descuento aplicado · ${quote.discountPercent}%` : `Applied discount · ${quote.discountPercent}%`}</span><strong>−{money(quote.discountAmount, quote.currency)}</strong></div>}
                                            <div><span>{language === "es" ? "Subtotal" : "Subtotal"}</span><strong>{money(quote.subtotal, quote.currency)}</strong></div>
                                            <div><span>{language === "es" ? `Impuestos estimados · ${quote.taxRatePercent}%` : `Estimated taxes · ${quote.taxRatePercent}%`}</span><strong>{money(quote.taxes, quote.currency)}</strong></div>
                                            <div><span>{language === "es" ? "Cargos adicionales" : "Additional fees"}</span><strong>{money(quote.fees, quote.currency)}</strong></div>
                                            <div className="booking-flow__quote-total"><span>{language === "es" ? "Total estimado" : "Estimated total"}</span><strong>{money(quote.total, quote.currency)}</strong></div>
                                            <p className={quote.available ? "booking-flow__quote-availability" : "booking-flow__quote-unavailable"}>{quote.available ? (language === "es" ? "✓ Vehículo disponible para estas fechas" : "✓ Vehicle available for these dates") : (language === "es" ? "Este vehículo tiene un cruce de fechas o mantenimiento" : "Vehicle has a date conflict or maintenance")}</p>
                                        </>}
                                        {!quote && !quoteLoading && !quoteError && <p>{language === "es" ? "Selecciona fechas para calcular el total." : "Select dates to calculate the total."}</p>}
                                        <small>{language === "es" ? "El servidor vuelve a validar el importe al enviar la solicitud. Esta acción no realiza ningún cobro." : "The server validates the amount again when the request is submitted. This step does not charge you."}</small>
                                    </div>
                                )}
                                <Link to="/vehicles" className="booking-flow__change">{language === "es" ? "Cambiar vehículo" : "Change vehicle"} →</Link>
                            </aside>
                        </div>
                    )}
                </div>
            </section>
        </PageShell>
    );
}

export default Booking;
