import { useEffect, useMemo, useRef, useState } from "react";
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

const ACCOUNT_TAB_KEYS = ["overview", "reservations", "agreements", "payments", "reviews", "profile", "identity", "notifications"];

function statusClass(status = "") { return `account-status account-status--${status.toLowerCase().replace(/[^a-z]+/g, "-")}`; }

function Avatar({ name = "Usuario", photoURL = "" }) { const [failed,setFailed] = useState(false); const initials = name.trim().split(/\s+/).slice(0,2).map((x)=>x[0]).join("").toUpperCase() || "US"; return photoURL && !failed ? <img className="account-avatar account-avatar--photo" src={photoURL} alt="Foto de perfil" referrerPolicy="no-referrer" onError={()=>setFailed(true)} /> : <div className="account-avatar">{initials}</div>; }

function Account() {
    const { translations: t, language } = useApp();
    const { user, logout, firebaseUser, linkGoogle, refreshSession } = useAuth();
    const { account, reservations: cachedReservations, payments: cachedPayments, vehicles } = useAppData();
    const [serverReservations, setServerReservations] = useState([]);
    const [serverPayments, setServerPayments] = useState([]);
    const [paymentAvailable, setPaymentAvailable] = useState(false);
    const [paymentMode, setPaymentMode] = useState("square");
    const [serverLoading, setServerLoading] = useState(true);
    useEffect(() => {
        let active = true;
        Promise.all([apiClient.myReservations(), apiClient.myPayments(), apiClient.paymentOptions().catch(() => ({ onlinePaymentAvailable: false }))]).then(([rs, ps, options]) => {
            if (active) {
                setServerReservations(rs || []);
                setServerPayments(ps || []);
                setPaymentAvailable(Boolean(options?.onlinePaymentAvailable));
                setPaymentMode(options?.mode || "square");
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
    const tabs = [["overview", t.accountPage.overview], ["reservations", t.accountPage.reservations], ["agreements", language === "es" ? "Contratos y firma digital" : "Agreements & digital signature"], ["payments", t.accountPage.payments], ["reviews", t.accountPage.reviews], ["profile", t.accountPage.profile], ["identity", t.identity.title], ["notifications", t.accountPage.notifications]];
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
                    {active === "overview" && <Overview t={t} language={language} user={profile} next={next} payments={myPayments} reservations={myReservations} serverLoading={serverLoading} />}
                    {active === "reservations" && <Reservations t={t} reservations={myReservations} payments={myPayments} vehicles={vehicles} language={language} paymentAvailable={paymentAvailable} paymentMode={paymentMode} />}
                    {active === "agreements" && <Agreements reservations={myReservations} language={language} />}
                    {active === "payments" && <Payments t={t} payments={myPayments} language={language} />}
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

function Overview({ t, language = "es", user, next, payments, reservations, serverLoading }) {
    const paid = payments.filter((p) => p.status === "PAID").reduce((sum,p)=>sum+p.amount,0);
    return <>
        <DevicePushPrompt language={language} />
        <div className="account-stat-grid">{serverLoading && <div className="account-loading" role="status">{t.accountPage.loading || "Loading..."}</div>}<article><span>{t.accountPage.upcoming}</span><strong>{next?"1":"0"}</strong><small>{t.accountPage.activeBooking}</small></article><article><span>{t.accountPage.trips}</span><strong>{reservations.length}</strong><small>{t.accountPage.reservationsCount}</small></article><article><span>{t.accountPage.paid}</span><strong>${paid}</strong><small>{t.accountPage.lifetimeDemoTotal}</small></article></div>
        <section className="account-panel account-next"><div className="account-panel__header"><div><span className="account-kicker">{t.accountPage.nextReservation}</span><h2>{next?next.vehicle:t.accountPage.noUpcoming}</h2></div>{next&&<span className={statusClass(next.status)}>{next.status.replaceAll("_"," ")}</span>}</div>{next?<><div className="reservation-meta"><span>{next.dates}</span><strong>${next.total}</strong></div><p>{t.accountPage.reservationReady}</p></>:<p>{t.accountPage.bookToSee}</p>}<Link className="button button--primary account-vehicle-cta" to="/vehicles">{t.accountPage.browseVehicles} →</Link></section>
        <section className="account-panel"><div className="account-panel__header"><div><span className="account-kicker">{t.accountPage.recentPayments}</span><h2>{t.accountPage.latestTransactions}</h2></div></div><PaymentRows t={t} payments={payments.slice(0,3)} language={language}/></section>
        <section className="account-panel account-security"><span className="account-kicker">{t.accountPage.paymentSecurity}</span><h2>{t.accountPage.squareHandled}</h2><p>{t.accountPage.squareDescription}</p></section>
        <p className="account-note">{t.accountPage.signedInAs} <strong>{user.email || user.phone || "Customer"}</strong></p>
    </>;
}
function RentalAgreementCard({ reservation, language, onSigned }) {
    const es = language === "es";
    const [opened, setOpened] = useState(false);
    const [loading, setLoading] = useState(false);
    const [signing, setSigning] = useState(false);
    const [privacySigning, setPrivacySigning] = useState(false);
    const [agreementData, setAgreementData] = useState(null);
    const [privacyData, setPrivacyData] = useState(null);
    const [error, setError] = useState("");
    const [signerName, setSignerName] = useState("");
    const [intent, setIntent] = useState(false);
    const [readAll, setReadAll] = useState(false);
    const [paths, setPaths] = useState([]);
    const [privacyPaths, setPrivacyPaths] = useState([]);
    const [privacyRead, setPrivacyRead] = useState(false);
    const [privacyIntent, setPrivacyIntent] = useState(false);
    const [emailSending, setEmailSending] = useState(false);
    const [emailFeedback, setEmailFeedback] = useState("");
    const [pdfDownloading, setPdfDownloading] = useState(false);
    const drawing = useRef(false);
    const privacyDrawing = useRef(false);
    const money = (value, currency = "USD") => new Intl.NumberFormat(es ? "es-CO" : "en-US", { style: "currency", currency, maximumFractionDigits: 2 }).format(Number(value || 0));

    const loadAgreement = async () => {
        if (opened) {
            setOpened(false);
            return;
        }
        if (agreementData && privacyData?.status === "SIGNED") {
            setOpened(true);
            return;
        }
        setLoading(true);
        setError("");
        try {
            const notice = await apiClient.rentalPrivacyNotice(reservation.id, es ? "es" : "en");
            setPrivacyData(notice);
            setSignerName(notice.signerName || "");
            setPrivacyPaths(notice.signaturePaths || []);
            setOpened(true);
            if (notice.status === "SIGNED") {
                const result = await apiClient.rentalAgreement(reservation.id);
                setAgreementData(result);
                setSignerName(result.signerName || notice.signerName || "");
                setPaths(result.signaturePaths || []);
            }
        } catch (requestError) {
            setError(requestError.message || (es ? "No se pudo cargar el documento." : "The document could not be loaded."));
        } finally {
            setLoading(false);
        }
    };

    const pointFromEvent = (event) => {
        const rect = event.currentTarget.getBoundingClientRect();
        const x = Math.max(0, Math.min(600, ((event.clientX - rect.left) / rect.width) * 600));
        const y = Math.max(0, Math.min(200, ((event.clientY - rect.top) / rect.height) * 200));
        return [x.toFixed(1), y.toFixed(1)];
    };

    const startPrivacyStroke = (event) => {
        if (privacySigning) return;
        event.preventDefault();
        event.currentTarget.setPointerCapture?.(event.pointerId);
        privacyDrawing.current = true;
        const [x, y] = pointFromEvent(event);
        setPrivacyPaths((current) => [...current, "M" + x + " " + y]);
    };
    const continuePrivacyStroke = (event) => {
        if (!privacyDrawing.current || privacySigning) return;
        event.preventDefault();
        const [x, y] = pointFromEvent(event);
        setPrivacyPaths((current) => {
            if (!current.length) return ["M" + x + " " + y];
            const next = [...current];
            next[next.length - 1] += " L" + x + " " + y;
            return next;
        });
    };
    const startStroke = (event) => {
        if (agreementData?.status === "SIGNED" || signing) return;
        event.preventDefault();
        event.currentTarget.setPointerCapture?.(event.pointerId);
        drawing.current = true;
        const [x, y] = pointFromEvent(event);
        setPaths((current) => [...current, "M" + x + " " + y]);
    };
    const continueStroke = (event) => {
        if (!drawing.current || agreementData?.status === "SIGNED" || signing) return;
        event.preventDefault();
        const [x, y] = pointFromEvent(event);
        setPaths((current) => {
            if (!current.length) return ["M" + x + " " + y];
            const next = [...current];
            next[next.length - 1] += " L" + x + " " + y;
            return next;
        });
    };
    const stopStroke = () => {
        drawing.current = false;
        privacyDrawing.current = false;
    };

    const signPrivacyNotice = async (event) => {
        event.preventDefault();
        if (!privacyData || privacyData.status === "SIGNED") return;
        if (!privacyRead || !privacyIntent) {
            setError(es ? "Confirma que recibiste y revisaste el aviso. La constancia no renuncia a tus derechos." : "Confirm that you received and reviewed the notice. This acknowledgement does not waive your rights.");
            return;
        }
        if (!privacyPaths.length || !privacyPaths.some((path) => /L/.test(path))) {
            setError(es ? "Dibuja tu firma para dejar constancia de recepción." : "Draw your signature to acknowledge receipt.");
            return;
        }
        setPrivacySigning(true);
        setError("");
        try {
            await apiClient.signRentalPrivacyNotice(reservation.id, {
                version: privacyData.version,
                notice_hash: privacyData.noticeHash,
                signer_name: signerName,
                signature_intent: true,
                signature_paths: privacyPaths,
            });
            setPrivacyData((current) => ({ ...current, status: "SIGNED", signerName }));
            const result = await apiClient.rentalAgreement(reservation.id);
            setAgreementData(result);
            setSignerName(result.signerName || signerName);
            setPaths(result.signaturePaths || []);
            setReadAll(false);
            setIntent(false);
        } catch (requestError) {
            setError(requestError.message || (es ? "No se pudo guardar la constancia." : "The acknowledgement could not be saved."));
        } finally {
            setPrivacySigning(false);
        }
    };

    const sign = async (event) => {
        event.preventDefault();
        if (!agreementData || agreementData.status === "SIGNED") return;
        if (!readAll || !intent) {
            setError(es ? "Confirma que leíste el contrato y aceptas firmarlo electrónicamente." : "Confirm that you read the agreement and agree to sign it electronically.");
            return;
        }
        if (!paths.length || !paths.some((path) => /L/.test(path))) {
            setError(es ? "Dibuja tu firma en el recuadro." : "Draw your signature in the box.");
            return;
        }
        setSigning(true);
        setError("");
        try {
            const result = await apiClient.signRentalAgreement(reservation.id, {
                agreement_hash: agreementData.agreementHash,
                signer_name: signerName,
                signature_intent: true,
                signature_paths: paths,
            });
            setAgreementData((current) => ({ ...current, status: "SIGNED", signerName: result.signerName, signedAt: result.signedAt, signaturePaths: paths }));
            const delivery = result.emailDelivery || {};
            setEmailFeedback(delivery.status === "SENT"
                ? (es ? `El proveedor ${delivery.provider || "de correo"} aceptó el envío del PDF al correo de tu cuenta.` : `${delivery.provider || "The email provider"} accepted the PDF agreement email for your account address.`)
                : (es ? "La firma quedó guardada. El correo todavía está pendiente de configurar; puedes descargar el PDF desde aquí." : "Your signature was saved. Email delivery still needs configuration; you can download the PDF here."));
            onSigned?.(reservation.id);
        } catch (requestError) {
            setError(requestError.message || (es ? "No se pudo guardar la firma." : "The signature could not be saved."));
        } finally {
            setSigning(false);
        }
    };

    const downloadPdf = async () => {
        setPdfDownloading(true);
        setError("");
        try {
            const blob = await apiClient.downloadSignedRentalAgreementPdf(reservation.id);
            const url = window.URL.createObjectURL(blob);
            const anchor = document.createElement("a");
            anchor.href = url;
            anchor.download = `Frankey-Rental-Agreement-${String(reservation.id).replace(/[^A-Za-z0-9_-]/g, "-")}.pdf`;
            document.body.appendChild(anchor);
            anchor.click();
            anchor.remove();
            window.URL.revokeObjectURL(url);
        } catch (requestError) {
            setError(requestError.message || (es ? "No se pudo descargar el PDF." : "The PDF could not be downloaded."));
        } finally {
            setPdfDownloading(false);
        }
    };

    const resendEmail = async () => {
        setEmailSending(true);
        setError("");
        setEmailFeedback("");
        try {
            const result = await apiClient.sendSignedRentalAgreementEmail(reservation.id);
            const delivery = result.emailDelivery || {};
            setEmailFeedback(delivery.status === "SENT"
                ? (es ? `El proveedor ${delivery.provider || "de correo"} aceptó el envío del contrato al correo registrado.` : `${delivery.provider || "The email provider"} accepted the agreement email for the registered address.`)
                : (es ? "El PDF está firmado, pero el envío sigue pendiente. Revisa la API key y el remitente verificado del proveedor configurado en el servidor." : "The PDF is signed, but email delivery is still pending. Check the configured provider's API key and verified sender on the server."));
        } catch (requestError) {
            setError(requestError.message || (es ? "No se pudo solicitar el envío." : "Could not request the email."));
        } finally {
            setEmailSending(false);
        }
    };

    const signed = agreementData?.status === "SIGNED" || reservation.agreementStatus === "SIGNED";
    const privacySigned = privacyData?.status === "SIGNED";

    return (
        <div className="rental-agreement">
            {reservation.status === "CONFIRMED" && (
                <button type="button" className="rental-agreement__toggle" onClick={loadAgreement} disabled={loading || reservation.identityStatus !== "verified"}>
                    {loading ? (es ? "Cargando documentos…" : "Loading documents…") : signed ? (es ? "Ver documentos firmados" : "View signed documents") : (es ? "Revisar aviso y contrato" : "Review notice and agreement")}
                    <span>{opened ? "−" : "＋"}</span>
                </button>
            )}
            {reservation.status === "CONFIRMED" && reservation.identityStatus !== "verified" && (
                <p className="account-checkout-message">{es ? "Primero completa la verificación de identidad y espera la aprobación para habilitar los documentos." : "Complete identity verification and wait for approval before opening the documents."}</p>
            )}
            {error && <p className="account-checkout-message account-checkout-message--error" role="alert">{error}</p>}
            {opened && privacyData && !privacySigned && (
                <div className="rental-agreement__body rental-privacy">
                    <div className="rental-agreement__heading">
                        <span>{es ? "DOCUMENTO 1 · PRIVACIDAD Y SEGURIDAD" : "DOCUMENT 1 · PRIVACY AND SECURITY"}</span>
                        <strong>{privacyData.version}</strong>
                    </div>
                    <div className="rental-privacy__document">
                        <h3>{privacyData.notice?.title}</h3>
                        <div className="rental-agreement__company">
                            <strong>{es ? "Responsable del alquiler" : "Rental operator"}</strong>
                            <span>{privacyData.notice?.company?.legalEntityName || (es ? "Razón social pendiente de configurar" : "Legal entity not configured")}</span>
                            <small>{privacyData.notice?.company?.tradeName}</small>
                            <span>{privacyData.notice?.company?.businessAddress || (es ? "Domicilio pendiente de configurar" : "Business address pending")}</span>
                            <span>{privacyData.notice?.company?.businessPhone || (es ? "Teléfono pendiente de configurar" : "Business phone pending")}{privacyData.notice?.company?.businessEmail ? " · " + privacyData.notice.company.businessEmail : ""}</span>
                        </div>
                        <p>{privacyData.notice?.intro}</p>
                        <div className="rental-agreement__sections">
                            {(privacyData.notice?.sections || []).map((section, index) => (
                                <section key={section.title || index}>
                                    <h4>{section.title}</h4>
                                    <p>{section.body}</p>
                                </section>
                            ))}
                        </div>
                        <p className="rental-privacy__important">{privacyData.notice?.important}</p>
                        <p className="rental-privacy__contact">{privacyData.notice?.contact}</p>
                        <Link to="/privacy">{es ? "Consultar la política de privacidad completa" : "Read the full privacy policy"}</Link>
                    </div>
                    {privacyData.notice?.legalIdentityComplete ? (
                    <form className="rental-agreement__sign-form" onSubmit={signPrivacyNotice}>
                        <label className="rental-agreement__read">
                            <input type="checkbox" checked={privacyRead} onChange={(event) => setPrivacyRead(event.target.checked)} />
                            <span>{es ? "Confirmo que recibí el aviso y tuve oportunidad de leerlo completo." : "I confirm that I received this notice and had an opportunity to read it."}</span>
                        </label>
                        <label className="rental-agreement__name">
                            {es ? "Nombre completo del titular de la reserva" : "Full name of the reservation holder"}
                            <input value={signerName} onChange={(event) => setSignerName(event.target.value)} maxLength={160} autoComplete="name" required />
                        </label>
                        <div className="rental-agreement__signature-header">
                            <strong>{es ? "Firma de recepción del aviso" : "Privacy notice acknowledgement signature"}</strong>
                            <button type="button" onClick={() => setPrivacyPaths([])} disabled={privacySigning || privacyPaths.length === 0}>{es ? "Borrar firma" : "Clear signature"}</button>
                        </div>
                        <svg className="rental-signature-pad" viewBox="0 0 600 200" role="img" aria-label={es ? "Área para firmar la recepción del aviso" : "Area to sign the privacy notice acknowledgement"} onPointerDown={startPrivacyStroke} onPointerMove={continuePrivacyStroke} onPointerUp={stopStroke} onPointerCancel={stopStroke} onPointerLeave={stopStroke}>
                            <line x1="18" y1="174" x2="582" y2="174" />
                            {privacyPaths.map((path, index) => <path key={index} d={path} />)}
                        </svg>
                        <label className="rental-agreement__intent">
                            <input type="checkbox" checked={privacyIntent} onChange={(event) => setPrivacyIntent(event.target.checked)} />
                            <span>{privacyData.notice?.acknowledgement}</span>
                        </label>
                        <button className="button button--primary rental-agreement__submit" type="submit" disabled={privacySigning || !privacyRead || !privacyIntent || !signerName.trim() || !privacyPaths.some((path) => /L/.test(path))}>
                            {privacySigning ? (es ? "Guardando constancia…" : "Saving acknowledgement…") : (es ? "Firmar constancia y continuar" : "Sign acknowledgement and continue")}
                        </button>
                        <p className="rental-agreement__footnote">{es ? "Esta firma registra únicamente la recepción del aviso; no autoriza publicidad, no elimina derechos legales y no sustituye otros consentimientos exigidos por ley." : "This signature records receipt only; it does not authorize marketing, remove legal rights or replace any consent required by law."}</p>
                    </form>
                    ) : (
                        <p className="identity-setup-message identity-setup-message--warning">{es ? "Puedes leer el aviso, pero la constancia no se podrá firmar hasta que el administrador complete el nombre legal del arrendador y su domicilio comercial en California." : "You can read the notice, but its receipt cannot be signed until the administrator completes the rental operator's legal name and California business address."}</p>
                    )}
                </div>
            )}
            {opened && privacySigned && agreementData && (
                <div className="rental-agreement__body">
                    <div className="rental-agreement__heading">
                        <span>{es ? "DOCUMENTO 2 · CONTRATO DE ALQUILER" : "DOCUMENT 2 · RENTAL AGREEMENT"}</span>
                        <strong>{agreementData.version}</strong>
                        <button type="button" className="rental-agreement__print" onClick={() => window.print()}>{es ? "Imprimir" : "Print"}</button>
                    </div>
                    <div className="rental-agreement__company">
                        <strong>{es ? "Arrendador" : "Rental company"}</strong>
                        <span>{agreementData.agreement?.company?.legalEntityName || (es ? "Razón social pendiente de configurar" : "Legal entity not configured")}</span>
                        <small>{agreementData.agreement?.company?.tradeName}</small>
                        <span>{agreementData.agreement?.company?.businessAddress}</span>
                        <span>{agreementData.agreement?.company?.businessPhone} {agreementData.agreement?.company?.businessEmail ? " · " + agreementData.agreement.company.businessEmail : ""}</span>
                        {agreementData.agreement?.company?.businessLicenseNumber && <small>{es ? "Licencia comercial" : "Business license"}: {agreementData.agreement.company.businessLicenseNumber}</small>}
                    </div>
                    <div className="rental-agreement__summary">
                        <div><span>{es ? "Arrendatario" : "Renter"}</span><strong>{agreementData.agreement?.renter?.name}</strong></div>
                        <div><span>{es ? "Vehículo" : "Vehicle"}</span><strong>{agreementData.agreement?.reservation?.vehicle}</strong></div>
                        <div><span>{es ? "Recogida" : "Pickup"}</span><strong>{new Date(agreementData.agreement?.reservation?.pickupAt).toLocaleString(es ? "es-CO" : "en-US")}</strong></div>
                        <div><span>{es ? "Devolución" : "Return"}</span><strong>{new Date(agreementData.agreement?.reservation?.returnAt).toLocaleString(es ? "es-CO" : "en-US")}</strong></div>
                    </div>
                    <div className="rental-agreement__charges">
                        <span>{es ? "Total de esta reserva" : "Reservation total"}</span>
                        <strong>{money(agreementData.agreement?.charges?.total, agreementData.agreement?.charges?.currency || "USD")}</strong>
                    </div>
                    <div className="rental-agreement__sections">
                        {(agreementData.agreement?.sections || []).map((section, index) => (
                            <section key={section.title || index}><h4>{section.title}</h4><p>{section.body}</p></section>
                        ))}
                        {agreementData.agreement?.additionalPolicy && (
                            <section><h4>{es ? "Condiciones particulares" : "Additional rental terms"}</h4><p>{agreementData.agreement.additionalPolicy}</p></section>
                        )}
                    </div>
                    <div className="rental-agreement__disclosures">
                        <strong>{es ? "Avisos importantes" : "Important disclosures"}</strong>
                        {(agreementData.agreement?.disclosures || []).map((item) => <p key={item}>{item}</p>)}
                        <strong>{es ? "Referencias legales" : "Legal references"}</strong>
                        {(agreementData.agreement?.legalReferences || []).map((item) => <p key={item}>{item}</p>)}
                    </div>
                    {signed ? (
                        <div className="rental-agreement__signed" role="status">
                            <strong>{es ? "Contrato firmado electrónicamente" : "Agreement electronically signed"}</strong>
                            <span>{agreementData.signerName || agreementData.agreement?.renter?.name} · {agreementData.signedAt ? new Date(agreementData.signedAt).toLocaleString(es ? "es-CO" : "en-US") : ""}</span>
                            {(agreementData.signaturePaths || []).length > 0 && (
                                <svg className="rental-signature-preview" viewBox="0 0 600 200" role="img" aria-label={es ? "Firma del contrato" : "Agreement signature"}>
                                    {(agreementData.signaturePaths || []).map((path, index) => <path key={index} d={path} />)}
                                </svg>
                            )}
                            {emailFeedback && <p className="rental-privacy__email-note" role="status">{emailFeedback}</p>}
                            <div className="rental-privacy__actions">
                                <button type="button" className="button button--primary" disabled={pdfDownloading} onClick={downloadPdf}>{pdfDownloading ? (es ? "Preparando PDF…" : "Preparing PDF…") : (es ? "Descargar expediente PDF" : "Download signed PDF packet")}</button>
                                <button type="button" className="rental-agreement__print" disabled={emailSending} onClick={resendEmail}>{emailSending ? (es ? "Solicitando envío…" : "Requesting email…") : (es ? "Enviar copia a mi correo" : "Email me another copy")}</button>
                            </div>
                        </div>
                    ) : agreementData.agreement?.legalSetupComplete ? (
                        <form className="rental-agreement__sign-form" onSubmit={sign}>
                            <label className="rental-agreement__read">
                                <input type="checkbox" checked={readAll} onChange={(event) => setReadAll(event.target.checked)} />
                                <span>{es ? "Declaro que he leído el contrato completo y los avisos antes de firmar." : "I confirm that I have read the complete agreement and disclosures before signing."} <Link to="/terms">{es ? "Condiciones" : "Terms"}</Link> · <Link to="/privacy">{es ? "Política de privacidad" : "Privacy policy"}</Link></span>
                            </label>
                            <label className="rental-agreement__name">
                                {es ? "Nombre completo del arrendatario" : "Renter's full name"}
                                <input value={signerName} onChange={(event) => setSignerName(event.target.value)} maxLength={160} autoComplete="name" required />
                            </label>
                            <div className="rental-agreement__signature-header">
                                <strong>{es ? "Firma del contrato con el dedo o el mouse" : "Sign the agreement with your finger or mouse"}</strong>
                                <button type="button" onClick={() => setPaths([])} disabled={signing || paths.length === 0}>{es ? "Borrar firma" : "Clear signature"}</button>
                            </div>
                            <svg className="rental-signature-pad" viewBox="0 0 600 200" role="img" aria-label={es ? "Área para firmar el contrato de alquiler" : "Draw the rental agreement signature"} onPointerDown={startStroke} onPointerMove={continueStroke} onPointerUp={stopStroke} onPointerCancel={stopStroke} onPointerLeave={stopStroke}>
                                <line x1="18" y1="174" x2="582" y2="174" />
                                {paths.map((path, index) => <path key={index} d={path} />)}
                            </svg>
                            <label className="rental-agreement__intent">
                                <input type="checkbox" checked={intent} onChange={(event) => setIntent(event.target.checked)} />
                                <span>{es ? "Acepto realizar esta transacción y recibir el contrato por medios electrónicos, confirmo que la información de la reserva es correcta y adopto la firma dibujada como mi firma electrónica para este acuerdo. Podré guardar o imprimir una copia." : "I agree to conduct this transaction and receive this agreement electronically, confirm the reservation details and adopt the drawn signature as my electronic signature for this agreement. I can save or print a copy."}</span>
                            </label>
                            <button className="button button--primary rental-agreement__submit" type="submit" disabled={signing || !readAll || !intent || !signerName.trim() || !paths.some((path) => /L/.test(path))}>
                                {signing ? (es ? "Guardando firma…" : "Saving signature…") : (es ? "Firmar contrato de alquiler" : "Sign rental agreement")}
                            </button>
                            <p className="rental-agreement__footnote">{es ? "Se guardan la versión del contrato, el hash del texto, la constancia de privacidad, ambas firmas, la cuenta autenticada y la fecha y hora de aceptación." : "The agreement version, document hash, privacy acknowledgement, both signatures, authenticated account and acceptance timestamp are recorded."}</p>
                        </form>
                    ) : (
                        <p className="identity-setup-message identity-setup-message--warning">{es ? "La firma permanece bloqueada hasta que el administrador complete el nombre legal del arrendador, el domicilio físico en California y las condiciones reales del alquiler (millas, combustible, depósito, devolución, cargos y cancelación) en Panel administrativo → Contenido del sitio → Contrato. El teléfono y correo son contactos recomendados, no requisitos legales de esta validación." : "Signing remains blocked until the administrator completes the rental operator's legal name, California business address and actual rental terms (mileage, fuel, deposit, returns, fees and cancellations) in Admin → Website content → Rental agreement. Phone and email are recommended contacts, not legal prerequisites for this check."}</p>
                    )}
                </div>
            )}
        </div>
    );
}
function Reservations({ t, reservations, payments = [], language = "es", paymentAvailable = false, paymentMode = "square" }) {
    const es = language === "es";
    const [payingId, setPayingId] = useState("");
    const [paymentError, setPaymentError] = useState("");
    const [paymentInfo, setPaymentInfo] = useState("");
    const [signedIds, setSignedIds] = useState([]);
    const startCheckout = async (reservation) => {
        setPayingId(reservation.id);
        setPaymentError("");
        setPaymentInfo("");
        try {
            const result = await apiClient.checkout(reservation.id);
            if (!result?.checkoutUrl) throw new Error(es ? "No pudimos abrir tu enlace de pago." : "We could not open your payment link.");
            window.location.assign(result.checkoutUrl);
        } catch (error) {
            setPaymentError(error.message || (es ? "No pudimos abrir el pago. Inténtalo de nuevo." : "We could not open checkout. Please try again."));
            setPayingId("");
        }
    };
    const formatDate = (value) => value ? new Date(value).toLocaleDateString(es ? "es-CO" : "en-US", { year: "numeric", month: "short", day: "numeric" }) : "";
    const money = (value, currency = "USD") => new Intl.NumberFormat(es ? "es-CO" : "en-US", { style: "currency", currency, maximumFractionDigits: 2 }).format(Number(value || 0));
    return <section className="account-panel">
        <div className="account-panel__header"><div><span className="account-kicker">{t.accountPage.reservationsKicker}</span><h2>{t.accountPage.reservations}</h2><p>{es ? "Tras aprobarse tu identidad y la reserva, podrás leer y firmar el contrato antes de pagar." : "After your identity and reservation are approved, read and sign the rental agreement before paying."}</p></div><Link className="button button--primary" to="/vehicles">{t.accountPage.bookVehicle}</Link></div>
        {paymentError && <p className="account-checkout-message account-checkout-message--error" role="alert">{paymentError}</p>}
        {paymentInfo && <p className="account-checkout-message" role="status">{paymentInfo}</p>}
        {reservations.length === 0 ? <p className="account-review-empty">{es ? "Todavía no tienes reservas." : "You have no reservations yet."} </p> :
            <div className="account-list">{reservations.map((r) => {
                const status = String(r.status || "").toUpperCase();
                const payment = payments.find((item) => String(item.reservation) === String(r.id));
                const paymentStatus = String(payment?.status || "").toUpperCase();
                const paymentCompleted = paymentStatus === "PAID" || paymentStatus === "DEMO_PAID";
                const agreementStatus = signedIds.includes(r.id) ? "SIGNED" : String(r.agreementStatus || "NOT_STARTED").toUpperCase();
                const canPay = status === "CONFIRMED" && agreementStatus === "SIGNED" && paymentAvailable && !paymentCompleted;
                const dateRange = r.dates || [formatDate(r.pickupAt), formatDate(r.returnAt)].filter(Boolean).join(" – ");
                return <article className="account-list-row account-reservation-row" key={r.id}>
                    <div><strong>{r.vehicle}</strong><span>{r.id} · {dateRange}</span></div>
                    <div className="account-reservation-row__total"><strong>{money(r.total, r.currency)}</strong><span className={statusClass(r.status)}>{status.replaceAll("_", " ")}</span>{paymentCompleted && <small>{es ? "Pago confirmado por Square" : "Payment confirmed by Square"}</small>}</div>
                    <div className="account-reservation-row__actions">
                        {status === "PENDING" && (
                            <div className="account-reservation-next-step" role="status">
                                <strong>{es ? "Paso 1 de 3 · Solicitud recibida, pendiente de aprobación" : "Step 1 of 3 · Request received, awaiting approval"}</strong>
                                <p>{es
                                    ? "Todavía no hay contrato para firmar ni enlace de pago. El equipo debe aprobar la solicitud. Después podrás revisar y firmar el aviso de privacidad y el contrato."
                                    : "There is no agreement to sign or payment link yet. The team must approve the request first. Then you can review and sign the privacy notice and rental agreement."}</p>
                                {String(r.identityStatus || "").toLowerCase() !== "verified"
                                    ? <Link to="/account?tab=identity" className="button button--primary">{es ? "Completar verificación de identidad" : "Complete identity verification"} →</Link>
                                    : <span className="account-reservation-next-step__complete">{es ? "✓ Identidad aprobada" : "✓ Identity approved"}</span>}
                            </div>
                        )}
                        {status === "CONFIRMED" && String(r.identityStatus || "").toLowerCase() !== "verified" && (
                            <div className="account-reservation-next-step">
                                <strong>{es ? "Paso 2 · Verificación de identidad" : "Step 2 · Identity verification"}</strong>
                                <p>{es ? "La reserva fue aprobada, pero falta aprobar tu identidad. El contrato se habilitará después." : "The reservation is approved, but your identity still needs approval. The agreement will unlock afterwards."}</p>
                                <Link to="/account?tab=identity" className="button button--primary">{es ? "Verificar identidad" : "Verify identity"} →</Link>
                            </div>
                        )}
                        {status === "CONFIRMED" && (
                            <>
                                <RentalAgreementCard reservation={r} language={language} onSigned={(id) => setSignedIds((current) => current.includes(id) ? current : [...current, id])} />
                                {agreementStatus === "SIGNED" && <span className="account-agreement-status">{es ? "Contrato firmado" : "Agreement signed"}</span>}
                                {canPay && <button type="button" className="button button--primary account-pay-now" disabled={payingId === r.id} onClick={() => startCheckout(r)}>{payingId === r.id ? (es ? "Abriendo pago…" : "Opening payment…") : (paymentMode === "demo" ? (es ? "Probar pago · sin cobro real" : "Test checkout · no real charge") : (es ? "Pagar con Square" : "Pay with Square"))} →</button>}
                                {!paymentAvailable && agreementStatus === "SIGNED" && <p className="account-checkout-message">{paymentMode === "demo"
                                    ? (es ? "El modo de prueba está activo, pero todavía no se ha podido generar el enlace. Inténtalo de nuevo."
                                        : "Demo mode is enabled, but the checkout link could not be created. Try again.")
                                    : (es ? "El contrato está firmado, pero Square todavía no está conectado. Aún no existe un enlace de cobro. La conexión de Square y sus comisiones por transacción se configuran por separado."
                                        : "The agreement is signed, but Square is not connected yet. No payment link exists. Square setup and transaction fees are separate.")}</p>}
                                {canPay && paymentMode === "demo" && <small className="account-checkout-message">{es ? "Prueba de flujo únicamente: no se solicitan tarjetas ni se realiza ningún cobro." : "Flow test only: no card details are collected and no charge is made."}</small>}
                                {paymentAvailable && agreementStatus !== "SIGNED" && <p className="account-checkout-message">{es ? "Firma primero el contrato para habilitar el pago." : "Sign the rental agreement to unlock checkout."}</p>}
                            </>
                        )}
                    </div>
                </article>;
            })}</div>}
    </section>;
}
function Agreements({ reservations, language = "es" }) {
    const es = language === "es";
    const confirmed = reservations.filter((reservation) => String(reservation.status || "").toUpperCase() === "CONFIRMED");
    return (
        <section className="account-panel account-agreements-panel">
            <div className="account-panel__header">
                <div>
                    <span className="account-kicker">{es ? "CONTRATOS Y DOCUMENTOS" : "AGREEMENTS AND DOCUMENTS"}</span>
                    <h2>{es ? "Firma digital de tu alquiler" : "Digital rental signature"}</h2>
                    <p>{es
                        ? "Aquí puedes abrir cada contrato confirmado, leer sus condiciones, dibujar tu firma con el dedo y guardar una copia."
                        : "Open each confirmed agreement here, read its terms, sign with your finger and save a copy."}</p>
                </div>
            </div>
            {confirmed.length === 0 ? (
                <div className="account-agreements-empty">
                    <strong>{es ? "Todavía no hay contratos disponibles para firmar" : "No agreements are ready to sign yet"}</strong>
                    <p>{reservations.length === 0
                        ? (es ? "Cuando tengas una reserva confirmada, su contrato aparecerá aquí automáticamente." : "When you have a confirmed reservation, its agreement will appear here automatically.")
                        : (es ? "Tu solicitud todavía está pendiente. El equipo debe aprobar la reserva; después abre Mis reservas para revisar el aviso de privacidad, dibujar la firma de recepción y firmar el contrato." : "Your request is still pending. The team must approve the reservation; then open My reservations to review the privacy notice, draw the acknowledgement signature and sign the agreement.")}</p>
                    {reservations.length > 0 && <Link to="/account?tab=reservations" className="button button--primary">{es ? "Ver mis reservas y pasos" : "View my reservations and steps"} →</Link>}
                </div>
            ) : (
                <div className="account-agreements-list">
                    {confirmed.map((reservation) => (
                        <article className="account-agreement-item" key={reservation.id}>
                            <div className="account-agreement-item__meta">
                                <strong>{reservation.vehicle || (es ? "Vehículo reservado" : "Reserved vehicle")}</strong>
                                <span>{reservation.id}</span>
                                <small>{reservation.dates || ""}</small>
                            </div>
                            <RentalAgreementCard reservation={reservation} language={language} />
                        </article>
                    ))}
                </div>
            )}
            <p className="account-agreements-legal">
                {es ? "Antes de firmar, lee las " : "Before signing, read the "}
                <Link to="/terms">{es ? "Condiciones del servicio" : "Terms and conditions"}</Link>
                {es ? " y la " : " and the "}
                <Link to="/privacy">{es ? "Política de privacidad" : "Privacy policy"}</Link>.
            </p>
        </section>
    );
}

function Payments({ t, payments, language = "es" }) {
    const es = language === "es";
    return <section className="account-panel">
        <div className="account-panel__header"><div><span className="account-kicker">{t.accountPage.paymentsKicker}</span><h2>{t.accountPage.paymentHistory}</h2><p>{es ? "Cada transacción queda ligada a su reserva y muestra el estado reportado por el proveedor activo." : "Every transaction is linked to its reservation and shows the status reported by the active provider."}</p></div></div>
        <PaymentRows payments={payments} language={language} />
    </section>;
}
function PaymentRows({ payments, language = "es" }) {
    const es = language === "es";
    const statusLabels = { PAID: es ? "Pagado" : "Paid", DEMO_PAID: es ? "Prueba completada · sin cobro" : "Demo completed · no charge", DEMO_DECLINED: es ? "Prueba rechazada · sin cobro" : "Demo declined · no charge", PENDING: es ? "Pendiente" : "Pending", FAILED: es ? "Fallido" : "Failed", CANCELED: es ? "Cancelado" : "Canceled" };
    return <div className={"account-list" + (payments.length === 0 ? " account-list--empty" : "")}>{payments.length === 0 ? <p className="account-review-empty">{es ? "Todavía no hay transacciones." : "No transactions yet."}</p> : payments.map((p) => <article className="account-list-row" key={p.id}>
        <div><strong>{p.id}</strong><span>{p.reservation} · {p.provider === "demo" ? (es ? "Prueba sin cobro" : "No-charge demo") : (p.provider || "Square")}</span></div>
        <div><strong>{new Intl.NumberFormat(es ? "es-CO" : "en-US", { style: "currency", currency: p.currency || "USD", maximumFractionDigits: 2 }).format(Number(p.amount || 0))}</strong><span className={statusClass(p.status)}>{statusLabels[String(p.status || "").toUpperCase()] || String(p.status || "—").replaceAll("_", " ")}</span>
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
