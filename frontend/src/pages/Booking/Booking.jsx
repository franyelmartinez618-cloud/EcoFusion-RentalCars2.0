import { useMemo, useState } from "react";
import PageShell from "../../components/PageShell/PageShell";
import { useApp } from "../../context/AppContext";
import { useAppData } from "../../context/AppDataContext";
import { useAuth } from "../../context/AuthContext";
import { apiClient } from "../../services/api";
import { getVehicleImage } from "../../utils/vehicleImage";
import { Link, navigate } from "../../utils/router";
import DriverDocumentsForm from "./DriverDocumentsForm";
import "./Booking.css";

function readSavedSearch() {
    try {
        return JSON.parse(sessionStorage.getItem("ecofusion-booking-search") || "null") || {};
    } catch {
        return {};
    }
}

function californiaToday() {
    const parts = new Intl.DateTimeFormat("en-US", {
        timeZone: "America/Los_Angeles",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).formatToParts(new Date());
    const part = (type) => parts.find((item) => item.type === type)?.value || "";
    return `${part("year")}-${part("month")}-${part("day")}`;
}

function ageOnDate(dateOfBirth, referenceDate) {
    const [birthYear, birthMonth, birthDay] = dateOfBirth.split("-").map(Number);
    const [year, month, day] = referenceDate.split("-").map(Number);
    let age = year - birthYear;
    if (month < birthMonth || (month === birthMonth && day < birthDay)) age -= 1;
    return age;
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
    const [dateOfBirth, setDateOfBirth] = useState("");
    const [identityExpiresAt, setIdentityExpiresAt] = useState("");
    const [licenseExpiresAt, setLicenseExpiresAt] = useState("");
    const [documentFile, setDocumentFile] = useState(null);
    const [documentsConsent, setDocumentsConsent] = useState(false);
    const [busy, setBusy] = useState(false);
    const [reservation, setReservation] = useState(null);
    const [error, setError] = useState("");

    const es = language === "es";
    const minimumDate = useMemo(californiaToday, []);
    const activeLocations = useMemo(
        () => (locations || []).filter((location) => location?.active !== false && location?.id != null),
        [locations],
    );
    const money = (value) => {
        const amount = Number(value);
        if (value === null || value === undefined || value === "" || !Number.isFinite(amount) || amount < 0) return es ? "Consultar precio" : "Contact for price";
        return new Intl.NumberFormat(es ? "es-CO" : "en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(amount);
    };

    const submit = async (event) => {
        event.preventDefault();
        setError("");
        setReservation(null);

        if (!vehicle || !Number.isSafeInteger(Number(vehicle.id))) {
            setError(es ? "No encontramos el vehículo seleccionado. Vuelve a elegirlo en la flota." : "We couldn't find the selected vehicle. Choose it again from the fleet.");
            return;
        }
        if (!pickupLocationId || !returnLocationId || !pickupDate || !returnDate || !pickupTime || !returnTime) {
            setError(es ? "Completa las sedes, fechas y horarios para continuar." : "Choose locations, dates and times to continue.");
            return;
        }
        if (pickupDate < minimumDate) {
            setError(es ? "La recogida debe programarse para hoy o una fecha futura en California." : "Pickup must be scheduled for today or a future date in California.");
            return;
        }
        if (`${returnDate}T${returnTime}` <= `${pickupDate}T${pickupTime}`) {
            setError(es ? "La devolución debe ser posterior a la recogida." : "Return must be after pickup.");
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
            setError(es ? "Una de las ubicaciones ya no está disponible. Actualiza la página y selecciónala de nuevo." : "One of the locations is no longer available. Refresh and choose it again.");
            return;
        }
        if (!Number.isSafeInteger(Number(pickupLocationId)) || !Number.isSafeInteger(Number(returnLocationId))) {
            setError(es ? "No pudimos confirmar estas ubicaciones. Actualiza la página e inténtalo de nuevo." : "We couldn't confirm these locations. Refresh and try again.");
            return;
        }
        if (!dateOfBirth || !identityExpiresAt || !licenseExpiresAt || !documentFile || !documentsConsent) {
            setError(es ? "Completa las fechas de tus documentos, adjunta el archivo y acepta la revisión para continuar." : "Enter your document dates, attach the file and accept the review to continue.");
            return;
        }
        if (ageOnDate(dateOfBirth, pickupDate) < 20) {
            setError(es ? "Debes tener al menos 20 años en la fecha de recogida." : "You must be at least 20 on the pickup date.");
            return;
        }
        if (identityExpiresAt < pickupDate) {
            setError(es ? "Tu identificación debe estar vigente hasta la fecha de recogida." : "Your identity document must remain valid through pickup.");
            return;
        }
        if (licenseExpiresAt < pickupDate) {
            setError(es ? "Tu licencia de conducir debe estar vigente hasta la fecha de recogida." : "Your driver's license must remain valid through pickup.");
            return;
        }
        const extension = documentFile.name.toLowerCase().split(".").pop();
        if (!["pdf", "docx"].includes(extension) || documentFile.size > 10 * 1024 * 1024) {
            setError(es ? "Adjunta un PDF o Word DOCX de máximo 10 MB." : "Attach a PDF or Word DOCX no larger than 10 MB.");
            return;
        }

        const pickupAt = `${pickupDate}T${pickupTime}:00`;
        const returnAt = `${returnDate}T${returnTime}:00`;
        setBusy(true);
        try {
            const availability = await apiClient.availability(vehicle.id, pickupAt, returnAt);
            if (!availability?.available) {
                throw new Error(es ? "Este vehículo ya no está disponible para esas fechas. Elige otras fechas o un vehículo diferente." : "This vehicle is no longer available for those dates. Choose other dates or another vehicle.");
            }

            const formData = new FormData();
            formData.append("vehicle_id", String(vehicle.id));
            formData.append("pickup_at", pickupAt);
            formData.append("return_at", returnAt);
            formData.append("pickup_location_id", pickupLocationId);
            formData.append("return_location_id", returnLocationId);
            formData.append("date_of_birth", dateOfBirth);
            formData.append("identity_expires_at", identityExpiresAt);
            formData.append("license_expires_at", licenseExpiresAt);
            formData.append("documents_consent", "true");
            formData.append("document", documentFile, documentFile.name);

            const created = await apiClient.createBookingRequest(formData);
            setReservation(created);
        } catch (requestError) {
            setError(requestError?.message || (es ? "No pudimos enviar tu solicitud. Revisa los datos e inténtalo de nuevo." : "We couldn't submit your request. Check the details and try again."));
        } finally {
            setBusy(false);
        }
    };

    return (
        <PageShell>
            <section className="booking-flow">
                <div className="container">
                    <div className="booking-flow__heading">
                        <span className="page-hero__eyebrow">{es ? "SOLICITUD DE ALQUILER" : "RENTAL REQUEST"}</span>
                        <h1>{es ? "Solicita tu vehículo" : "Request your vehicle"}</h1>
                        <p>{es ? "Enviaremos tu solicitud al equipo para revisar la identificación y la licencia antes de aprobar el alquiler. No se realizará ningún cobro durante esta etapa." : "We'll send your request to our team to review your identity document and driver's license before approving the rental. No payment is taken at this stage."}</p>
                    </div>

                    {reservation ? (
                        <section className="booking-flow__confirmation">
                            <span className="booking-flow__success">✓ {es ? "Solicitud recibida" : "Request received"}</span>
                            <h2>{es ? "Tu solicitud está en revisión" : "Your request is under review"}</h2>
                            <p>{es ? "Referencia" : "Reference"}: <strong>{reservation.id}</strong></p>
                            <p>{es ? "Total estimado" : "Estimated total"}: <strong>{money(reservation.total)}</strong></p>
                            <p>{es ? "El equipo revisará tus documentos. Te enviaremos una notificación cuando la solicitud sea aprobada o rechazada. No tienes que pagar todavía." : "Our team will review your documents. You'll receive a notification when the request is approved or declined. You don't need to pay yet."}</p>
                            <Link className="button button--primary" to="/account">{es ? "Ver mi cuenta" : "View my account"}</Link>
                        </section>
                    ) : (
                        <div className="booking-flow__grid">
                            <form className="booking-flow__form" onSubmit={submit}>
                                <div className="booking-flow__section-title">
                                    <span>01</span>
                                    <div>
                                        <h2>{es ? "Fechas y ubicaciones" : "Dates and locations"}</h2>
                                        <p>{es ? "Selecciona dónde recoges y devuelves el vehículo." : "Choose where you will pick up and return the vehicle."}</p>
                                    </div>
                                </div>
                                <label>
                                    {es ? "Lugar de recogida" : "Pickup location"}
                                    <select value={pickupLocationId} onChange={(event) => { setPickupLocationId(event.target.value); if (returnLocationId === pickupLocationId) setReturnLocationId(event.target.value); }} required>
                                        <option value="">{es ? "Selecciona una ubicación" : "Select a location"}</option>
                                        {activeLocations.map((location) => <option key={location.id} value={String(location.id)}>{[location.name, location.city, location.region, location.countryCode].filter(Boolean).join(" · ")}</option>)}
                                    </select>
                                </label>
                                <label>
                                    {es ? "Lugar de devolución" : "Return location"}
                                    <select value={returnLocationId} onChange={(event) => setReturnLocationId(event.target.value)} required>
                                        <option value="">{es ? "Selecciona una ubicación" : "Select a location"}</option>
                                        {activeLocations.map((location) => <option key={location.id} value={String(location.id)}>{[location.name, location.city, location.region, location.countryCode].filter(Boolean).join(" · ")}</option>)}
                                    </select>
                                </label>
                                <div className="booking-flow__dates">
                                    <label>{es ? "Fecha de recogida" : "Pickup date"}<input type="date" min={minimumDate} value={pickupDate} onChange={(event) => setPickupDate(event.target.value)} required /></label>
                                    <label>{es ? "Hora de recogida" : "Pickup time"}<input type="time" value={pickupTime} onChange={(event) => setPickupTime(event.target.value)} required /></label>
                                    <label>{es ? "Fecha de devolución" : "Return date"}<input type="date" min={pickupDate || minimumDate} value={returnDate} onChange={(event) => setReturnDate(event.target.value)} required /></label>
                                    <label>{es ? "Hora de devolución" : "Return time"}<input type="time" value={returnTime} onChange={(event) => setReturnTime(event.target.value)} required /></label>
                                </div>

                                <DriverDocumentsForm
                                    language={language}
                                    pickupDate={pickupDate}
                                    dateOfBirth={dateOfBirth}
                                    setDateOfBirth={setDateOfBirth}
                                    identityExpiresAt={identityExpiresAt}
                                    setIdentityExpiresAt={setIdentityExpiresAt}
                                    licenseExpiresAt={licenseExpiresAt}
                                    setLicenseExpiresAt={setLicenseExpiresAt}
                                    documentFile={documentFile}
                                    setDocumentFile={setDocumentFile}
                                    documentsConsent={documentsConsent}
                                    setDocumentsConsent={setDocumentsConsent}
                                />

                                {!user && <p className="booking-flow__notice">{es ? "Inicia sesión para enviar la solicitud." : "Sign in to submit your request."}</p>}
                                {user?.registrationRequired && <p className="booking-flow__notice">{es ? "Completa tu perfil y las verificaciones de cuenta antes de solicitar un alquiler." : "Complete your profile and account checks before requesting a rental."}</p>}
                                {!activeLocations.length && <p className="booking-flow__notice">{es ? "No hay ubicaciones disponibles para recoger el vehículo en este momento." : "No pickup locations are available right now."}</p>}
                                {error && <p className="booking-flow__error" role="alert">{error}</p>}
                                <button className="booking-flow__submit" type="submit" disabled={busy || !activeLocations.length}>
                                    {busy ? (es ? "Enviando solicitud…" : "Submitting request…") : (es ? "Enviar solicitud para revisión" : "Submit request for review")} <span>→</span>
                                </button>
                                <small className="booking-flow__fineprint">{es ? "Revisamos la edad y las fechas de vencimiento declaradas. Un miembro del equipo comprobará visualmente los documentos. La aprobación no es automática y no se cobra hasta que se apruebe la solicitud." : "We check the declared age and expiration dates. A team member will visually inspect the documents. Approval is not automatic and no payment is taken until the request is approved."}</small>
                            </form>

                            <aside className="booking-flow__vehicle">
                                {vehicle ? <img src={getVehicleImage(vehicle)} alt={vehicle.name} /> : <div className="booking-flow__empty-car">FRANKEY</div>}
                                <span>{es ? "VEHÍCULO SELECCIONADO" : "SELECTED VEHICLE"}</span>
                                <h2>{vehicle?.name || (es ? "Ningún vehículo seleccionado" : "No vehicle selected")}</h2>
                                {vehicle && <div className="booking-flow__specs"><span>{vehicle.seats !== null && vehicle.seats !== undefined && vehicle.seats !== "" ? `${vehicle.seats} ${es ? "pasajeros" : "passengers"}` : (es ? "Pasajeros no especificados" : "Passenger count not specified")}</span><span>{vehicle.transmission || (es ? "Transmisión no especificada" : "Transmission not specified")}</span><span>{vehicle.airConditioning === true ? (es ? "Aire acondicionado" : "Air conditioning") : vehicle.airConditioning === false ? (es ? "Sin aire acondicionado" : "No air conditioning") : (es ? "Confort no especificado" : "Comfort not specified")}</span></div>}
                                {vehicle && <div className="booking-flow__price"><small>{es ? "Desde" : "From"}</small><strong>{money(vehicle.price ?? vehicle.pricePerDay ?? vehicle.price_per_day)}</strong>{(vehicle.price ?? vehicle.pricePerDay ?? vehicle.price_per_day) !== null && (vehicle.price ?? vehicle.pricePerDay ?? vehicle.price_per_day) !== undefined && (vehicle.price ?? vehicle.pricePerDay ?? vehicle.price_per_day) !== "" && <span>{es ? "por día · antes de impuestos" : "per day · before taxes"}</span>}</div>}
                                <Link to="/vehicles" className="booking-flow__change">{es ? "Cambiar vehículo" : "Change vehicle"} →</Link>
                            </aside>
                        </div>
                    )}
                </div>
            </section>
        </PageShell>
    );
}

export default Booking;
