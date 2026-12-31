import { useCallback, useEffect, useState } from "react";
import { apiClient } from "../../services/api";
import "./AdminSecuritySettings.css";

export default function AdminSecuritySettings({ language = "es", flash }) {
    const es = language === "es";
    const [settings, setSettings] = useState(null);
    const [email, setEmail] = useState("");
    const [code, setCode] = useState("");
    const [destination, setDestination] = useState("");
    const [sent, setSent] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    const refresh = useCallback(async () => {
        const result = await apiClient.security();
        setSettings(result || {});
    }, []);

    useEffect(() => {
        let active = true;
        apiClient.security().then((result) => {
            if (!active) return;
            setSettings(result || {});
        }).catch((requestError) => {
            if (active) setError(requestError?.message || (es ? "No se pudo cargar la configuración." : "Settings could not be loaded."));
        });
        return () => { active = false; };
    }, [es]);

    const requestCode = async (event) => {
        event.preventDefault();
        setBusy(true);
        setError("");
        try {
            const result = await apiClient.adminStartRecoveryEmailBinding(email.trim());
            setDestination(result?.email || "");
            setCode("");
            setSent(true);
            flash?.(es ? "Código enviado. Revisa tu correo." : "Verification code sent.");
        } catch (requestError) {
            setError(requestError?.message || (es ? "No se pudo enviar el código." : "Could not send the code."));
        } finally {
            setBusy(false);
        }
    };

    const verifyCode = async (event) => {
        event.preventDefault();
        if (!/^[0-9]{6}$/.test(code.trim())) {
            setError(es ? "Escribe el código de seis dígitos." : "Enter the six-digit code.");
            return;
        }
        setBusy(true);
        setError("");
        try {
            const result = await apiClient.adminCompleteRecoveryEmailBinding(code.trim());
            setSettings((current) => ({ ...(current || {}), recoveryEmail: result?.email || email.trim() }));
            setEmail("");
            setSent(false);
            setCode("");
            setDestination("");
            flash?.(es ? "Correo de recuperación vinculado." : "Recovery email linked.");
            await refresh();
        } catch (requestError) {
            setError(requestError?.message || (es ? "No se pudo verificar el código." : "The code could not be verified."));
        } finally {
            setBusy(false);
        }
    };

    const status = (ready, readyLabel, pendingLabel) => ready
        ? <span className="security-status is-ready">{readyLabel || (es ? "Configurado" : "Configured")}</span>
        : <span className="security-status is-pending">{pendingLabel || (es ? "Pendiente" : "Pending")}</span>;

    const emailProvider = String(settings?.emailDeliveryProvider || "not_configured");
    const emailReady = Boolean(settings?.emailDeliveryConfigured && emailProvider === "resend");
    const demoMode = settings?.paymentMode === "demo";

    return (
        <div className="admin-security-layout">
            <section className="admin-panel">
                <div className="admin-panel__header">
                    <div>
                        <span className="admin-kicker">{es ? "PROTECCIÓN DEL ADMINISTRADOR" : "ADMINISTRATOR PROTECTION"}</span>
                        <h2>{es ? "Correo de recuperación" : "Recovery email"}</h2>
                        <p>{es ? "Vincula el correo que recibirá el código de seis dígitos para recuperar el acceso." : "Link the email that receives your six-digit account-recovery code."}</p>
                    </div>
                    {status(Boolean(settings?.recoveryEmail))}
                </div>
                <div className="admin-security-body">
                    <div className="admin-security-current">
                        <span>{es ? "Correo vinculado" : "Linked email"}</span>
                        <strong>{settings?.recoveryEmail || (es ? "Todavía no hay un correo vinculado" : "No email linked yet")}</strong>
                    </div>
                    {!emailReady && (
                        <div className="admin-security-provider-warning" role="status">
                            <strong>{es ? "El servicio de correo necesita atención" : "Email service needs attention"}</strong>
                            <p>{es
                                ? "El envío de códigos y documentos no está disponible en este momento. Revisa el estado del servicio o contacta con soporte."
                                : "Codes and document emails are not available right now. Check the service status or contact support."}</p>
                        </div>
                    )}
                                        {emailReady && (!sent ? (
                        <form className="admin-security-form" onSubmit={requestCode}>
                            {settings?.recoveryEmail && <p className="admin-security-hint">{es
                                ? "Para cambiarlo, escribe una nueva dirección. El correo actual seguirá activo hasta que verifiques el nuevo."
                                : "To change it, enter a new address. The current email remains active until the new one is verified."}</p>}
                            <label>
                                {settings?.recoveryEmail ? (es ? "Nuevo correo de recuperación" : "New recovery email") : (es ? "Correo electrónico para vincular" : "Email address to link")}
                                <input type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} maxLength={254} placeholder="nombre@dominio.com" required />
                            </label>
                            <button className="admin-button admin-button--primary" type="submit" disabled={busy || !email.trim()}>
                                {busy ? (es ? "Enviando…" : "Sending…") : (es ? "Enviar código de verificación" : "Send verification code")}
                            </button>
                        </form>
                    ) : (
                        <form className="admin-security-form" onSubmit={verifyCode}>
                            <p className="admin-security-destination">{es ? "Código enviado a" : "Code sent to"} <strong>{destination}</strong>. {es ? "Vence en 10 minutos." : "Expires in 10 minutes."}</p>
                            <label>{es ? "Código de seis dígitos" : "Six-digit code"}
                                <input inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))} minLength={6} maxLength={6} required />
                            </label>
                            <div className="admin-security-actions">
                                <button type="button" className="admin-button admin-button--danger" onClick={() => { setSent(false); setCode(""); setError(""); }} disabled={busy}>{es ? "Cancelar" : "Cancel"}</button>
                                <button className="admin-button admin-button--primary" type="submit" disabled={busy || code.length !== 6}>{busy ? (es ? "Verificando…" : "Verifying…") : (es ? "Verificar y vincular" : "Verify and link")}</button>
                            </div>
                        </form>
                    ))}
                    {error && <p className="admin-security-error" role="alert">{error}</p>}
                </div>
            </section>

            <section className="admin-panel">
                <div className="admin-panel__header">
                    <div>
                        <span className="admin-kicker">{es ? "SERVICIOS DE FRANKEY" : "FRANKEY SERVICES"}</span>
                        <h2>{es ? "Estado de los servicios" : "Service status"}</h2>
                        <p>{es ? "Un vistazo rápido a las funciones principales de la plataforma." : "A quick overview of the platform's core features."}</p>
                    </div>
                </div>
                <div className="admin-service-grid">
                    <article className="admin-service-card">
                        <div className="admin-service-card__icon" aria-hidden="true">💳</div>
                        <div className="admin-service-card__content">
                            <h3>{es ? "Pagos de reserva" : "Reservation payments"}</h3>
                            <p>{demoMode
                                ? (es ? "El modo de prueba permite revisar el proceso de pago sin realizar cobros." : "Test mode lets you review checkout without processing charges.")
                                : (es ? "El modo de pruebas está desactivado." : "Test mode is currently disabled.")}</p>
                        </div>
                        {status(demoMode, es ? "Pruebas activas" : "Tests active", es ? "Inactivo" : "Inactive")}
                    </article>
                    <article className="admin-service-card">
                        <div className="admin-service-card__icon" aria-hidden="true">🪪</div>
                        <div className="admin-service-card__content">
                            <h3>{es ? "Verificación de identidad" : "Identity verification"}</h3>
                            <p>{es ? "Los documentos de los clientes se revisan y aprueban desde esta administración." : "Customer documents can be reviewed and approved from this admin panel."}</p>
                        </div>
                        {status(true, es ? "Disponible" : "Available")}
                    </article>
                    <article className="admin-service-card">
                        <div className="admin-service-card__icon" aria-hidden="true">✉</div>
                        <div className="admin-service-card__content">
                            <h3>{es ? "Correo de FRANKEY" : "FRANKEY email"}</h3>
                            <p>{emailReady
                                ? (es ? "Los códigos de acceso, avisos y contratos se envían desde el correo de FRANKEY." : "Access codes, notices, and agreements are sent through FRANKEY email.")
                                : (es ? "El servicio de correo necesita atención antes de enviar mensajes." : "The email service needs attention before messages can be sent.")}</p>
                        </div>
                        {status(emailReady, es ? "Activo" : "Active", es ? "Pendiente" : "Pending")}
                    </article>
                </div>
            </section>
            <section className="admin-panel">
                <div className="admin-panel__header">
                    <div><span className="admin-kicker">{es ? "ESTADO GENERAL" : "GENERAL STATUS"}</span><h2>{es ? "Seguridad de la cuenta" : "Account security"}</h2></div>
                </div>
                <div className="admin-security-status-list">
                    <div><span>{es ? "Correo de recuperación vinculado" : "Recovery email linked"}</span>{status(Boolean(settings?.recoveryEmail))}</div>
                    <div><span>{es ? "Correo de la aplicación" : "Application email"}</span>{status(emailReady, es ? "Activo" : "Active", es ? "Pendiente" : "Pending")}</div>
                    <div><span>{es ? "Pagos de prueba sin cobro" : "No-charge test payments"}</span>{status(demoMode, es ? "Activos" : "Active", es ? "Inactivos" : "Inactive")}</div>
                    <div><span>{es ? "Revisión manual de identidad" : "Manual identity review"}</span>{status(true, es ? "Disponible" : "Available")}</div>
                    <div><span>{es ? "Sesión administrativa" : "Administrator session"}</span>{status(Boolean(settings?.sessionTtlSeconds && settings.sessionTtlSeconds <= 900))}</div>
                </div>
            </section>
        </div>
    );
}
