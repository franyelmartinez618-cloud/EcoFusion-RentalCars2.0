import { useEffect, useMemo, useState } from "react";
import PageShell from "../../components/PageShell/PageShell";
import { useApp } from "../../context/AppContext";
import { useAppData } from "../../context/AppDataContext";
import { Link, navigate } from "../../utils/router";
import { useAuth } from "../../context/AuthContext";
import "./Account.css";
import IdentityVerification from "../../components/IdentityVerification";
import DevicePushPrompt from "../../components/DevicePushPrompt/DevicePushPrompt";
import NotificationInbox from "../../components/NotificationInbox/NotificationInbox";
import { apiClient } from "../../services/api";

const ACCOUNT_TAB_KEYS = ["overview", "reservations", "payments", "reviews", "profile", "identity", "notifications"];

function statusClass(status = "") { return `account-status account-status--${status.toLowerCase().replace(/[^a-z]+/g, "-")}`; }

function Avatar({ name = "Usuario", photoURL = "" }) { const [failed,setFailed] = useState(false); const initials = name.trim().split(/\s+/).slice(0,2).map((x)=>x[0]).join("").toUpperCase() || "US"; return photoURL && !failed ? <img className="account-avatar account-avatar--photo" src={photoURL} alt="Foto de perfil" referrerPolicy="no-referrer" onError={()=>setFailed(true)} /> : <div className="account-avatar">{initials}</div>; }

function Account() {
    const { translations: t, language } = useApp();
    const { user, logout, firebaseUser, linkGoogle, refreshSession } = useAuth();
    const { account, reservations: cachedReservations, payments: cachedPayments, vehicles } = useAppData();
    const [serverReservations, setServerReservations] = useState([]);
    const [serverPayments, setServerPayments] = useState([]);
    const [paymentAvailable, setPaymentAvailable] = useState(false);
    const [paymentMode, setPaymentMode] = useState("demo");
    const [serverLoading, setServerLoading] = useState(true);
    useEffect(() => {
        let active = true;
        Promise.all([apiClient.myReservations(), apiClient.myPayments(), apiClient.paymentOptions().catch(() => ({ onlinePaymentAvailable: false }))]).then(([rs, ps, options]) => {
            if (active) {
                setServerReservations(rs || []);
                setServerPayments(ps || []);
                setPaymentAvailable(Boolean(options?.onlinePaymentAvailable));
                setPaymentMode(options?.mode === "square" ? "square" : "demo");
            }
        }).catch(() => {
            if (active) { setServerReservations([]); setServerPayments([]); }
        }).finally(() => active && setServerLoading(false));
        return () => { active = false; };
    }, [user?.id]);
    const [active, setActive] = useState(() => {
        const params = new URLSearchParams(window.location.search);
        const requested = params.get("tab");
        return ACCOUNT_TAB_KEYS.includes(requested) ? requested : (params.has("payment") ? "payments" : "overview");
    });
    useEffect(() => {
        const syncTabFromUrl = () => {
            const requested = new URLSearchParams(window.location.search).get("tab");
            if (ACCOUNT_TAB_KEYS.includes(requested)) setActive(requested);
        };
        window.addEventListener("popstate", syncTabFromUrl);
        return () => window.removeEventListener("popstate", syncTabFromUrl);
    }, []);
    const selectTab = (tab) => {
        setActive(tab);
        const url = new URL(window.location.href);
        if (tab === "overview") url.searchParams.delete("tab");
        else url.searchParams.set("tab", tab);
        window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
    };
    const profile = user || account.currentUser || { name: "Customer", email: "", phone: "" };
    const tabs = [["overview", t.accountPage.overview], ["reservations", t.accountPage.reservations], ["payments", t.accountPage.payments], ["reviews", t.accountPage.reviews], ["profile", t.accountPage.profile], ["identity", t.identity.title], ["notifications", t.accountPage.notifications]];
    const myReservations = useMemo(() => serverLoading ? cachedReservations.filter((r) => r.customer === profile.name) : serverReservations, [serverLoading, cachedReservations, serverReservations, profile.name]);
    const myPayments = useMemo(() => serverLoading ? cachedPayments.filter((p) => p.customer === profile.name) : serverPayments, [serverLoading, cachedPayments, serverPayments, profile.name]);
    const next = myReservations.find((r) => ["CONFIRMED", "ACTIVE", "PAYMENT_PENDING"].includes(r.status));
    return <PageShell>
        <section className="account-page"><div className="container">
            <div className="account-hero"><div><span className="page-hero__eyebrow">{t.accountPage.eyebrow}</span><h1>{t.accountPage.accountTitle}</h1><p>{t.accountPage.description}</p></div><Link className="button button--primary" to="/vehicles">{t.accountPage.bookAnother} <span>→</span></Link></div>
            {profile.registrationRequired && <div className="account-setup-reminder"><div><strong>{language === "es" ? "Termina de configurar tu cuenta" : "Finish setting up your account"}</strong><p>{language === "es" ? "Puedes consultar tu cuenta ahora. Para reservar debes completar el perfil, verificar el teléfono y aceptar los términos." : "You can use your account now. To book, complete your profile, verify your phone and accept the terms."}</p></div><Link className="button button--primary" to="/complete-account">{language === "es" ? "Completar registro" : "Complete registration"} →</Link></div>}
            <div className="account-layout">
                <aside className="account-sidebar"><div className="account-profile"><Avatar name={profile.name} photoURL={firebaseUser?.photoURL} /><strong>{profile.name}</strong><span>{profile.email}</span><button type="button" className="account-link-button" onClick={async()=>{await logout();navigate("/sign-in")}}>{t.common.signOut}</button></div><nav aria-label={language === "es" ? "Menú de cuenta" : "Account menu"}>{tabs.map(([key,label]) => <button key={key} className={active===key?"is-active":""} type="button" role="tab" aria-selected={active===key} onClick={()=>selectTab(key)}>{label}<span aria-hidden="true">→</span></button>)}</nav></aside>
                <main className="account-main">
                    {active === "overview" && <Overview t={t} language={language} user={profile} next={next} payments={myPayments} reservations={myReservations} serverLoading={serverLoading} paymentMode={paymentMode} />}
                    {active === "reservations" && <Reservations t={t} reservations={myReservations} payments={myPayments} vehicles={vehicles} language={language} paymentAvailable={paymentAvailable} paymentMode={paymentMode} />}
                    {active === "payments" && <Payments t={t} payments={myPayments} language={language} paymentMode={paymentMode} />}
                    {active === "reviews" && <CustomerReviews reservations={myReservations} language={language} />}
                    {active === "profile" && <Profile t={t} user={profile} firebaseUser={firebaseUser} linkGoogle={linkGoogle} refreshSession={refreshSession} />}
                    {active === "identity" && <IdentityVerification />}
                    {active === "notifications" && <><DevicePushPrompt language={language} /><NotificationInbox language={language} /></>}
                </main>
            </div>
        </div></section>
    </PageShell>;
}


function CustomerReviews({ reservations, language }) {
    const es = language === "es";
    const [reviews, setReviews] = useState([]);
    const [drafts, setDrafts] = useState({});
    const [loading, setLoading] = useState(true);
    const [sending, setSending] = useState("");
    const [notice, setNotice] = useState({});
    useEffect(() => {
        let active = true;
        apiClient.myReviews()
            .then((rows) => active && setReviews(Array.isArray(rows) ? rows : []))
            .catch(() => active && setNotice({ error: es ? "No pudimos cargar tus valoraciones." : "Your reviews could not be loaded." }))
            .finally(() => active && setLoading(false));
        return () => { active = false; };
    }, [es]);
    const completed = reservations.filter((reservation) => reservation.status === "COMPLETED");
    const existing = new Map(reviews.map((review) => [String(review.reservationId), review]));
    const submit = async (reservation) => {
        const draft = drafts[reservation.id] || { rating: 5, quote: "" };
        setNotice({});
        setSending(reservation.id);
        try {
            await apiClient.createReview({ reservation_id: reservation.id, rating: Number(draft.rating), quote: draft.quote });
            const rows = await apiClient.myReviews();
            setReviews(Array.isArray(rows) ? rows : []);
            setNotice({ success: es ? "Valoración enviada. Aparecerá en Inicio cuando sea aprobada." : "Review sent. It will appear on Home after approval." });
            setDrafts((current) => ({ ...current, [reservation.id]: { rating: 5, quote: "" } }));
        } catch (error) {
            setNotice({ error: error.message || (es ? "No pudimos enviar tu valoración." : "We could not submit your review.") });
        } finally {
            setSending("");
        }
    };
    return <section className="account-panel">
        <div className="account-panel__header"><div><span className="account-kicker">{es ? "OPINIONES" : "CUSTOMER FEEDBACK"}</span><h2>{es ? "Valora tus viajes" : "Rate your trips"}</h2></div></div>
        <p className="account-review-intro">{es ? "Después de que una reserva quede finalizada, podrás dejar una valoración. Todas las opiniones se revisan antes de publicarse en Inicio." : "After a reservation is completed, you can leave a review. Every review is moderated before it appears on Home."}</p>
        {loading && <p role="status">{es ? "Cargando valoraciones…" : "Loading reviews…"}</p>}
        {!loading && completed.length === 0 && <p className="account-review-empty">{es ? "Todavía no tienes viajes finalizados. Cuando completes tu primer alquiler, aquí aparecerá la opción para valorarlo." : "You have no completed trips yet. After your first rental is completed, you can review it here."}</p>}
        <div className="account-review-list">
            {completed.map((reservation) => {
                const review = existing.get(String(reservation.id));
                const draft = drafts[reservation.id] || { rating: 5, quote: "" };
                return <article className="account-review-item" key={reservation.id}>
                    <div className="account-review-item__head"><div><strong>{reservation.vehicle}</strong><span>{reservation.id}</span></div>{review && <span className={statusClass(review.status)}>{review.status === "PUBLISHED" ? (es ? "Publicada" : "Published") : review.status === "PENDING" ? (es ? "En revisión" : "Pending review") : (es ? "No publicada" : "Not published")}</span>}</div>
                    {review ? <><div className="account-review-item__stars">{"★".repeat(review.rating)}{"☆".repeat(5 - review.rating)}</div><p>{review.quote}</p></> : <>
                        <label className="account-review-rating">{es ? "Tu puntuación" : "Your rating"}
                            <select value={draft.rating} onChange={(event) => setDrafts((current) => ({ ...current, [reservation.id]: { ...draft, rating: Number(event.target.value) } }))}>
                                {[5,4,3,2,1].map((value) => <option key={value} value={value}>{value} {es ? (value === 1 ? "estrella" : "estrellas") : (value === 1 ? "star" : "stars")}</option>)}
                            </select>
                        </label>
                        <label className="account-review-comment">{es ? "Cuéntanos cómo fue tu experiencia" : "Tell us about your experience"}
                            <textarea minLength={10} maxLength={1200} rows={4} value={draft.quote} onChange={(event) => setDrafts((current) => ({ ...current, [reservation.id]: { ...draft, quote: event.target.value } }))} placeholder={es ? "Comparte tu opinión sobre el vehículo y el servicio…" : "Share your experience with the vehicle and service…"} />
                        </label>
                        <button type="button" className="button button--primary" disabled={sending === reservation.id || draft.quote.trim().length < 10} onClick={() => submit(reservation)}>{sending === reservation.id ? (es ? "Enviando…" : "Sending…") : (es ? "Enviar valoración" : "Submit review")}</button>
                    </>}
                </article>;
            })}
        </div>
        {notice.error && <p className="auth-error" role="alert">{notice.error}</p>}
        {notice.success && <p className="auth-success" role="status">{notice.success}</p>}
    </section>;
}

function Overview({ t, language = "es", user, next, payments, reservations, serverLoading, paymentMode = "demo" }) {
    const paid = payments.filter((p) => p.status === "PAID").reduce((sum,p)=>sum+p.amount,0);
    return <>
        <DevicePushPrompt language={language} />
        <div className="account-stat-grid">{serverLoading && <div className="account-loading" role="status">{t.accountPage.loading || "Loading..."}</div>}<article><span>{t.accountPage.upcoming}</span><strong>{next?"1":"0"}</strong><small>{t.accountPage.activeBooking}</small></article><article><span>{t.accountPage.trips}</span><strong>{reservations.length}</strong><small>{t.accountPage.reservationsCount}</small></article><article><span>{t.accountPage.paid}</span><strong>${paid}</strong><small>{t.accountPage.lifetimeDemoTotal}</small></article></div>
        <section className="account-panel account-next"><div className="account-panel__header"><div><span className="account-kicker">{t.accountPage.nextReservation}</span><h2>{next?next.vehicle:t.accountPage.noUpcoming}</h2></div>{next&&<span className={statusClass(next.status)}>{next.status.replaceAll("_"," ")}</span>}</div>{next?<><div className="reservation-meta"><span>{next.dates}</span><strong>${next.total}</strong></div><p>{t.accountPage.reservationReady}</p></>:<p>{t.accountPage.bookToSee}</p>}<Link className="text-link" to="/vehicles">{t.accountPage.browseVehicles} →</Link></section>
        <section className="account-panel"><div className="account-panel__header"><div><span className="account-kicker">{t.accountPage.recentPayments}</span><h2>{t.accountPage.latestTransactions}</h2></div></div><PaymentRows t={t} payments={payments.slice(0,3)} language={language}/></section>
        <section className="account-panel account-security"><span className="account-kicker">{t.accountPage.paymentSecurity}</span><h2>{t.accountPage.squareHandled}</h2><p>{t.accountPage.squareDescription}</p>{paymentMode === "demo" && <p className="account-demo-status-note">{language === "es" ? "El prototipo no captura datos financieros ni procesa cargos reales." : "The prototype does not collect financial details or process real charges."}</p>}</section>
        <p className="account-note">{t.accountPage.signedInAs} <strong>{user.email || user.phone || "Customer"}</strong></p>
    </>;
}
function Reservations({ t, reservations, payments = [], language = "es", paymentAvailable = false, paymentMode = "demo" }) {
    const es = language === "es";
    const [payingId, setPayingId] = useState("");
    const [paymentError, setPaymentError] = useState("");
    const [paymentInfo, setPaymentInfo] = useState("");
    const startCheckout = async (reservation) => {
        setPayingId(reservation.id);
        setPaymentError("");
        setPaymentInfo("");
        try {
            const result = await apiClient.checkout(reservation.id);
            if (!result?.checkoutUrl) throw new Error(es ? "No pudimos abrir tu enlace de pago. No se ha realizado ningún cobro." : "We could not open your payment link. No charge has been made.");
            window.location.assign(result.checkoutUrl);
        } catch (error) {
            setPaymentError(error.status === 503
                ? (es ? "No pudimos habilitar el pago en este momento. No se ha realizado ningún cobro; contacta al equipo para continuar." : "We could not start the payment right now. No charge has been made; contact the team to continue.")
                : error.status === 409
                    ? (es ? "Esta reserva ya está pagada o no admite otro pago." : "This reservation is already paid or cannot accept another payment.")
                    : (error.message || (es ? "No pudimos abrir el pago. Inténtalo de nuevo." : "We could not open checkout. Please try again.")));
            setPayingId("");
        }
    };
    const formatDate = (value) => value ? new Date(value).toLocaleDateString(es ? "es-CO" : "en-US", { year: "numeric", month: "short", day: "numeric" }) : "";
    const money = (value, currency = "USD") => new Intl.NumberFormat(es ? "es-CO" : "en-US", { style: "currency", currency, maximumFractionDigits: 2 }).format(Number(value || 0));
    return <section className="account-panel">
        <div className="account-panel__header"><div><span className="account-kicker">{t.accountPage.reservationsKicker}</span><h2>{t.accountPage.reservations}</h2><p>{es ? "Revisa el estado de tus solicitudes. Al aprobarse el alquiler, se habilita el enlace de pago ligado a esta reserva." : "Review your requests. Once the rental is approved, its linked checkout becomes available."}</p></div><Link className="button button--primary" to="/vehicles">{t.accountPage.bookVehicle}</Link></div>
        {paymentMode === "demo" && <div className="account-demo-payment-note"><strong>{es ? "Pasarela de demostración activa" : "Demo checkout active"}</strong><span>{es ? "El prototipo no realiza cobros reales ni solicita datos de tarjeta." : "The prototype does not process real charges or request card details."}</span></div>}
        {paymentError && <p className="account-checkout-message account-checkout-message--error" role="alert">{paymentError}</p>}
        {paymentInfo && <p className="account-checkout-message" role="status">{paymentInfo}</p>}
        {reservations.length === 0 ? <p className="account-review-empty">{es ? "Todavía no tienes reservas." : "You have no reservations yet."}</p> :
            <div className="account-list">{reservations.map((r) => {
                const status = String(r.status || "").toUpperCase();
                const payment = payments.find((item) => String(item.reservation) === String(r.id));
                const paymentStatus = String(payment?.status || "").toUpperCase();
                const paymentCompleted = paymentStatus === "PAID" || paymentStatus === "DEMO_PAID";
                const canPay = status === "CONFIRMED" && paymentAvailable && !paymentCompleted;
                const dateRange = r.dates || [formatDate(r.pickupAt), formatDate(r.returnAt)].filter(Boolean).join(" – ");
                return <article className="account-list-row account-reservation-row" key={r.id}>
                    <div><strong>{r.vehicle}</strong><span>{r.id} · {dateRange}</span></div>
                    <div className="account-reservation-row__total"><strong>{money(r.total, r.currency)}</strong><span className={statusClass(r.status)}>{status.replaceAll("_", " ")}</span>{paymentCompleted && <small className="account-demo-status-note">{paymentStatus === "DEMO_PAID" ? (es ? "Pago simulado · sin cobro real" : "Demo payment · no real charge") : (es ? "Pago confirmado" : "Payment confirmed")}</small>}</div>
                    {canPay && <button type="button" className="button button--primary account-pay-now" disabled={payingId === r.id} onClick={() => startCheckout(r)}>{payingId === r.id ? (es ? "Abriendo pago…" : "Opening checkout…") : (es ? "Pagar ahora" : "Pay now")} →</button>}
                    {status === "CONFIRMED" && !paymentAvailable && <p className="account-checkout-message">{es ? "Tu solicitud fue aprobada. Te avisaremos cuando el enlace de pago seguro esté disponible." : "Your request was approved. We will notify you when your secure payment link is available."}</p>}
                </article>;
            })}</div>}
    </section>;
}
function Payments({ t, payments, language = "es", paymentMode = "demo" }) {
    const es = language === "es";
    return <section className="account-panel">
        <div className="account-panel__header"><div><span className="account-kicker">{t.accountPage.paymentsKicker}</span><h2>{t.accountPage.paymentHistory}</h2><p>{es ? "Cada transacción queda ligada a su reserva y muestra el estado reportado por el proveedor activo." : "Every transaction is linked to its reservation and shows the status reported by the active provider."}</p></div></div>
        {paymentMode === "demo" && <div className="account-demo-payment-note"><strong>{es ? "Modo de demostración" : "Demo mode"}</strong><span>{es ? "DEMO_PAID es un resultado simulado, no dinero recibido." : "DEMO_PAID is a simulated result, not money received."}</span></div>}
        <PaymentRows payments={payments} language={language} />
    </section>;
}
function PaymentRows({ payments, language = "es" }) {
    const es = language === "es";
    const statusLabels = { PAID: es ? "Pagado" : "Paid", PENDING: es ? "Pendiente" : "Pending", FAILED: es ? "Fallido" : "Failed", CANCELED: es ? "Cancelado" : "Canceled", DEMO_PAID: es ? "Pago simulado" : "Demo payment", DEMO_DECLINED: es ? "Prueba rechazada" : "Demo declined" };
    return <div className={"account-list" + (payments.length === 0 ? " account-list--empty" : "")}>{payments.length === 0 ? <p className="account-review-empty">{es ? "Todavía no hay transacciones." : "No transactions yet."}</p> : payments.map((p) => <article className="account-list-row" key={p.id}>
        <div><strong>{p.id}</strong><span>{p.reservation} · {p.provider === "demo" ? (es ? "Demostración" : "Demo") : (p.provider || p.method || "Payment provider")}</span></div>
        <div><strong>{new Intl.NumberFormat(es ? "es-CO" : "en-US", { style: "currency", currency: p.currency || "USD", maximumFractionDigits: 2 }).format(Number(p.amount || 0))}</strong><span className={statusClass(p.status)}>{statusLabels[String(p.status || "").toUpperCase()] || String(p.status || "—").replaceAll("_", " ")}</span>
            {String(p.status).toUpperCase() === "DEMO_PAID" && <small className="account-demo-status-note">{es ? "No representa dinero recibido" : "Not real money received"}</small>}
            {p.checkoutUrl && String(p.status).toUpperCase() === "PENDING" && <a className="account-pay-link" href={p.checkoutUrl} target="_blank" rel="noopener noreferrer">{es ? "Continuar pago" : "Continue payment"} →</a>}
        </div>
    </article>)}</div>;
}
function californiaTodayParts() {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const value = Object.fromEntries(parts.filter((part) => part.type !== "literal").map((part) => [part.type, Number(part.value)]));
  return { year: value.year, month: value.month, day: value.day };
}

function calculateAccountAge(dateValue) {
    const match = String(dateValue || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return null;
    const [, yearText, monthText, dayText] = match;
    const year = Number(yearText), month = Number(monthText), day = Number(dayText);
    const dob = new Date(year, month - 1, day);
    if (dob.getFullYear() !== year || dob.getMonth() !== month - 1 || dob.getDate() !== day) return null;
    const today = californiaTodayParts();
    if (year > today.year || (year === today.year && (month > today.month || (month === today.month && day > today.day)))) return null;
    return today.year - year - ((today.month < month || (today.month === month && today.day < day)) ? 1 : 0);
}

function Profile({ t, user, firebaseUser, linkGoogle, refreshSession }) {
    const [name, setName] = useState(user.name || "");
    const [phone, setPhone] = useState(user.phone || "");
    const [dateOfBirth, setDateOfBirth] = useState(user.dateOfBirth || "");
    const [saving, setSaving] = useState(false);
    const [linking, setLinking] = useState(false);
    const [profileNotice, setProfileNotice] = useState("");
    const [profileError, setProfileError] = useState("");
    const [linkMessage, setLinkMessage] = useState("");
    const [linkError, setLinkError] = useState("");
    const providers = firebaseUser?.providerData?.map((item) => item.providerId) || [];
    const googleLinked = providers.includes("google.com");
    const emailVerified = Boolean(firebaseUser?.emailVerified);
    const handleSaveProfile = async (event) => {
        event.preventDefault();
        setProfileNotice("");
        setProfileError("");
        if (!name.trim() || !phone.trim() || !dateOfBirth) {
            setProfileError(t.accountPage.profileSaveError);
            return;
        }
        const age = calculateAccountAge(dateOfBirth);
        if (age === null || age < 20) {
            setProfileError(t.accountPage.profileAgeMinimum);
            return;
        }
        setSaving(true);
        try {
            await apiClient.updateProfile(name.trim(), phone.trim(), dateOfBirth);
            await refreshSession();
            setProfileNotice(t.accountPage.profileSaved);
        } catch (error) {
            setProfileError(error.message || t.accountPage.profileSaveError);
        } finally {
            setSaving(false);
        }
    };
    const handleLinkGoogle = async () => {
        setLinking(true); setLinkMessage(""); setLinkError("");
        try { await linkGoogle(); setLinkMessage(t.accountPage.linkGoogleSuccess); }
        catch (error) { setLinkError(error.message || t.accountPage.linkGoogleError); }
        finally { setLinking(false); }
    };
    return <>
      <section className="account-panel">
        <div className="account-panel__header"><div><span className="account-kicker">{t.accountPage.profileKicker}</span><h2>{t.accountPage.rentalProfile}</h2><p>{t.accountPage.profileEditHelp}</p></div></div>
        <form className="profile-grid account-profile-form" onSubmit={handleSaveProfile}>
          <label>{t.accountPage.fullName}<input value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" minLength={2} maxLength={160} required /></label>
          <label>{t.account.email}<input value={user.email || ""} readOnly /></label>
          <label>{t.accountPage.phone}<input type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} autoComplete="tel" maxLength={40} /></label>
          <label>{t.accountPage.dateOfBirth}<input type="date" value={dateOfBirth} onChange={(event) => setDateOfBirth(event.target.value)} max={new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date())} autoComplete="bday" required /></label>
          <div className="account-profile-form__actions">
            <button className="button button--primary" type="submit" disabled={saving}>{saving ? t.accountPage.savingProfile : t.accountPage.saveProfile}</button>
            {profileNotice && <p className="auth-success" role="status">{profileNotice}</p>}
            {profileError && <p className="auth-error" role="alert">{profileError}</p>}
          </div>
        </form>
        <p className="account-profile-note">{t.accountPage.ageRuleNotice}</p>
        <p className="account-profile-note">{t.accountPage.identityDocumentsSecure}</p>
        {user.contactVerified === false && !user.phoneVerified && <p className="identity-setup-message" role="status">{t.accountPage.contactVerificationRequired} <Link to="/complete-account">{t.nav.completeRegistration} →</Link></p>}
      </section>
      <section className="account-panel account-security account-security--profile">
        <span className="account-kicker">{t.accountPage.securityKicker}</span><h2>{t.accountPage.securityTitle}</h2>
        <div className="security-status-grid"><div><strong>{t.accountPage.emailStatus}</strong><span>{emailVerified ? t.accountPage.verified : t.accountPage.unverified}</span></div><div><strong>{t.accountPage.providerStatus}</strong><span>{googleLinked ? t.accountPage.googleLinked : t.accountPage.googleNotLinked}</span></div></div>
        {!googleLinked && <button type="button" className="button button--primary" onClick={handleLinkGoogle} disabled={linking}>{linking ? t.accountPage.linkingGoogle : t.accountPage.linkGoogle}</button>}
        {linkError && <p className="auth-error">{linkError}</p>}
        {linkMessage && <p className="auth-success">{linkMessage}</p>}
        <p>{t.accountPage.securityDescription}</p>
      </section>
    </>;
}
export default Account;
