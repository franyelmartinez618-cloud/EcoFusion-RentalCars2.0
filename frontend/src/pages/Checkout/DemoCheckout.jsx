import { useEffect, useState } from "react";
import { useApp } from "../../context/AppContext";
import { apiClient } from "../../services/api";
import "./DemoCheckout.css";

const methods = [
    { id: "card", icon: "▰", es: "Tarjeta de prueba", en: "Test card", detailEs: "Visa de demostración ···· 4242", detailEn: "Demo Visa ···· 4242" },
    { id: "wallet", icon: "◈", es: "Billetera digital", en: "Digital wallet", detailEs: "Simulación de billetera", detailEn: "Wallet simulation" },
    { id: "bank", icon: "⌂", es: "Transferencia", en: "Bank transfer", detailEs: "Transferencia de prueba", detailEn: "Test bank transfer" },
];

function money(value, currency, language) {
    return new Intl.NumberFormat(language === "es" ? "es-CO" : "en-US", {
        style: "currency",
        currency: currency || "USD",
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    }).format(Number(value || 0));
}

function dateLabel(value, language) {
    if (!value) return "—";
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return "—";
    return new Intl.DateTimeFormat(language === "es" ? "es-CO" : "en-US", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "America/Los_Angeles",
    }).format(parsed);
}

export default function DemoCheckout() {
    const { language } = useApp();
    const es = language === "es";
    const token = new URLSearchParams(window.location.search).get("token") || "";
    const [checkoutRequest, setCheckoutRequest] = useState(null);
    const [method, setMethod] = useState("card");
    const [submitting, setSubmitting] = useState(false);
    const [statusOverride, setStatusOverride] = useState("");
    const [actionError, setActionError] = useState("");

    const payment = checkoutRequest?.token === token ? checkoutRequest.payment : null;
    const loading = Boolean(token && checkoutRequest?.token !== token);
    const error = !token
        ? (es ? "Este enlace no contiene una referencia válida." : "This link does not contain a valid reference.")
        : checkoutRequest?.token === token ? checkoutRequest.error : "";

    useEffect(() => {
        if (!token) return undefined;
        let active = true;
        apiClient.getDemoCheckout(token)
            .then((data) => {
                if (active) setCheckoutRequest({ token, payment: data, error: "" });
            })
            .catch((requestError) => {
                if (active) setCheckoutRequest({
                    token,
                    payment: null,
                    error: requestError.message || (es ? "Este enlace no está disponible. Solicita uno nuevo al equipo." : "This link is unavailable. Ask the team for a new one."),
                });
            });
        return () => { active = false; };
    }, [token, es]);

    const submit = async (decision = "APPROVED") => {
        if (!token || !payment || submitting || payment.status !== "PENDING") return;
        setSubmitting(true);
        setActionError("");
        try {
            const result = await apiClient.simulateDemoPayment(token, decision, method);
            const nextStatus = result.status || (decision === "APPROVED" ? "DEMO_PAID" : "DEMO_DECLINED");
            setStatusOverride(nextStatus);
        } catch (requestError) {
            setActionError(requestError.message || (es ? "No pudimos completar la simulación. No se realizó ningún cobro." : "We could not complete the simulation. No charge was made."));
        } finally {
            setSubmitting(false);
        }
    };

    const status = statusOverride || payment?.status || "";
    const paid = status === "DEMO_PAID";
    const declined = status === "DEMO_DECLINED";
    const currency = payment?.currency || "USD";

    return (
        <main className="demo-checkout">
            <header className="demo-checkout__topbar">
                <a className="demo-checkout__brand" href="/" aria-label="Frankey RentalsCars home">
                    <span className="demo-checkout__brand-mark">F</span>
                    <span><strong>FRANKEY</strong><small>RENTALSCARS</small></span>
                </a>
                <div className="demo-checkout__secure-label"><span aria-hidden="true">◇</span>{es ? "PAGO DE DEMOSTRACIÓN" : "DEMO CHECKOUT"}</div>
            </header>

            <div className="demo-checkout__container">
                <div className="demo-checkout__intro">
                    <span className="demo-checkout__eyebrow">{es ? "EXPERIENCIA DE PAGO" : "PAYMENT EXPERIENCE"}</span>
                    <h1>{es ? "Completa tu pago" : "Complete your payment"}</h1>
                    <p>{es ? "Revisa el resumen del alquiler y prueba el recorrido de pago de Frankey." : "Review your rental summary and experience the Frankey checkout flow."}</p>
                </div>

                <div className="demo-checkout__demo-banner" role="status">
                    <span className="demo-checkout__demo-icon">i</span>
                    <div><strong>{es ? "Entorno de demostración · sin cobros reales" : "Demo environment · no real charges"}</strong><p>{es ? "Esta pasarela es un prototipo funcional. No ingreses números de tarjeta, CVV ni datos bancarios reales. No se realiza ningún cargo." : "This is a functional checkout prototype. Do not enter real card numbers, CVVs or bank details. No charge will be made."}</p></div>
                </div>

                {loading ? (
                    <section className="demo-checkout__loading"><span className="demo-checkout__spinner" /><strong>{es ? "Cargando resumen de pago…" : "Loading payment summary…"}</strong></section>
                ) : error && !payment ? (
                    <section className="demo-checkout__unavailable"><span>!</span><h2>{es ? "Enlace no disponible" : "Link unavailable"}</h2><p>{error}</p><a href="/">{es ? "Volver a Frankey RentalsCars" : "Back to Frankey RentalsCars"}</a></section>
                ) : payment ? (
                    <div className="demo-checkout__grid">
                        <section className="demo-checkout__main-card">
                            {paid ? (
                                <div className="demo-checkout__result demo-checkout__result--success">
                                    <div className="demo-checkout__result-icon">✓</div>
                                    <span className="demo-checkout__eyebrow">{es ? "SIMULACIÓN COMPLETADA" : "SIMULATION COMPLETE"}</span>
                                    <h2>{es ? "¡Pago de prueba aprobado!" : "Test payment approved!"}</h2>
                                    <p>{es ? "El flujo de demostración terminó correctamente. No se realizó ningún cobro ni se transmitieron datos financieros." : "The demo flow completed successfully. No charge was made and no financial details were transmitted."}</p>
                                    <div className="demo-checkout__reference"><span>{es ? "Referencia de pago" : "Payment reference"}</span><strong>{payment.paymentId}</strong></div>
                                    <a className="demo-checkout__primary-link" href="/account?tab=payments">{es ? "Ir a mi cuenta" : "Go to my account"} →</a>
                                </div>
                            ) : declined ? (
                                <div className="demo-checkout__result demo-checkout__result--declined">
                                    <div className="demo-checkout__result-icon">!</div>
                                    <span className="demo-checkout__eyebrow">{es ? "ESCENARIO DE PRUEBA" : "TEST SCENARIO"}</span>
                                    <h2>{es ? "Pago de prueba no aprobado" : "Test payment declined"}</h2>
                                    <p>{es ? "Este resultado solo prueba el flujo de rechazo. No se realizó ningún cargo. Solicita al equipo un nuevo enlace para repetir la demostración." : "This result only tests the decline flow. No charge was made. Ask the team for a new link to repeat the demo."}</p>
                                    <a className="demo-checkout__primary-link" href="/account?tab=reservations">{es ? "Volver a mis reservas" : "Back to my reservations"} →</a>
                                </div>
                            ) : (
                                <>
                                    <div className="demo-checkout__card-heading"><div><span className="demo-checkout__eyebrow">{es ? "01 · MÉTODO DE PAGO" : "01 · PAYMENT METHOD"}</span><h2>{es ? "¿Cómo deseas probar el pago?" : "How would you like to test the payment?"}</h2></div><span className="demo-checkout__step">01 / 02</span></div>
                                    <div className="demo-checkout__methods">
                                        {methods.map((item) => (
                                            <button type="button" key={item.id} className={"demo-checkout__method" + (method === item.id ? " is-selected" : "")} onClick={() => setMethod(item.id)} aria-pressed={method === item.id}>
                                                <span className="demo-checkout__method-icon">{item.icon}</span>
                                                <span className="demo-checkout__method-copy"><strong>{es ? item.es : item.en}</strong><small>{es ? item.detailEs : item.detailEn}</small></span>
                                                <span className="demo-checkout__radio">{method === item.id ? "✓" : ""}</span>
                                            </button>
                                        ))}
                                    </div>
                                    <div className="demo-checkout__no-card-data"><span>▣</span><div><strong>{es ? "No necesitas introducir datos de tarjeta" : "No card details are required"}</strong><p>{es ? "La selección anterior representa un método ficticio. Al confirmar, el servidor registra un resultado DEMO_PAID o DEMO_DECLINED." : "The options above are simulated methods. On confirmation, the server records a DEMO_PAID or DEMO_DECLINED result."}</p></div></div>
                                    {actionError && <p className="demo-checkout__error" role="alert">{actionError}</p>}
                                    <button type="button" className="demo-checkout__confirm" disabled={submitting} onClick={() => submit("APPROVED")}>{submitting ? (es ? "Procesando demostración…" : "Processing demo…") : (es ? "Confirmar pago de prueba" : "Confirm test payment")}<span>→</span></button>
                                    <details className="demo-checkout__qa"><summary>{es ? "Herramientas de prueba adicionales" : "Additional test scenarios"}</summary><p>{es ? "Permite comprobar cómo se ve un rechazo sin usar datos reales." : "Preview the declined state without using real payment details."}</p><button type="button" disabled={submitting} onClick={() => submit("DECLINED")}>{es ? "Simular pago rechazado" : "Simulate declined payment"}</button></details>
                                </>
                            )}
                        </section>

                        <aside className="demo-checkout__summary">
                            <span className="demo-checkout__eyebrow">{es ? "RESUMEN DEL ALQUILER" : "RENTAL SUMMARY"}</span>
                            <div className="demo-checkout__vehicle">
                                {payment.vehicleImage ? <img src={payment.vehicleImage} alt={payment.vehicle} /> : <div className="demo-checkout__vehicle-fallback">FR</div>}
                                <div><strong>{payment.vehicle}</strong><small>{payment.reservationId}</small></div>
                            </div>
                            <div className="demo-checkout__date-list"><div><span>{es ? "Recogida" : "Pickup"}</span><strong>{dateLabel(payment.pickupAt, language)}</strong></div><div><span>{es ? "Devolución" : "Return"}</span><strong>{dateLabel(payment.returnAt, language)}</strong></div></div>
                            <div className="demo-checkout__totals"><div><span>Subtotal</span><strong>{money(payment.subtotal, currency, language)}</strong></div><div><span>{es ? "Impuestos estimados" : "Estimated taxes"}</span><strong>{money(payment.taxes, currency, language)}</strong></div><div><span>{es ? "Cargos adicionales" : "Additional fees"}</span><strong>{money(payment.fees, currency, language)}</strong></div><div className="demo-checkout__grand-total"><span>{es ? "Total de demostración" : "Demo total"}</span><strong>{money(payment.total, currency, language)}</strong></div></div>
                            <div className="demo-checkout__summary-note"><span>✓</span>{es ? "El total coincide con el valor guardado en la reserva. No se puede modificar desde esta pantalla." : "The total matches the amount stored on the reservation. It cannot be changed from this screen."}</div>
                        </aside>
                    </div>
                ) : null}
                <footer className="demo-checkout__footer"><span>FRANKEY RENTALSCARS</span><span>{es ? "Prototipo de interfaz · no constituye una pasarela financiera" : "Interface prototype · not a financial payment processor"}</span></footer>
            </div>
        </main>
    );
}
