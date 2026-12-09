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
        setEmail(result?.recoveryEmail || "");
    }, []);

    useEffect(() => {
        let active = true;
        apiClient.security().then((result) => {
            if (!active) return;
            setSettings(result || {});
            setEmail(result?.recoveryEmail || "");
        }).catch((requestError) => {
            if (active) setError(requestError?.message || (es ? "No se pudo cargar la configuración de seguridad." : "Security settings could not be loaded."));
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
            flash?.(es ? "Código enviado. Revisa tu correo." : "Verification code sent. Check your inbox.");
        } catch (requestError) {
            setError(requestError?.message || (es ? "No se pudo enviar el código." : "Could not send the verification code."));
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
            setEmail(result?.email || email.trim());
            setSent(false);
            setCode("");
            setDestination("");
            flash?.(es ? "Correo de recuperación vinculado correctamente." : "Recovery email successfully linked.");
            await refresh();
        } catch (requestError) {
            setError(requestError?.message || (es ? "No se pudo verificar el código." : "The code could not be verified."));
        } finally {
            setBusy(false);
        }
    };

    const status = (value) => value
        ? <span className="security-status is-ready">{es ? "Configurado" : "Configured"}</span>
        : <span className="security-status is-pending">{es ? "Pendiente" : "Pending"}</span>;

    return (
        <div className="admin-security-layout">
            <section className="admin-panel">
                <div className="admin-panel__header">
                    <div>
                        <span className="admin-kicker">{es ? "PROTECCIÓN DEL ADMINISTRADOR" : "ADMINISTRATOR PROTECTION"}</span>
                        <h2>{es ? "Correo de recuperación" : "Recovery email"}</h2>
                        <p>{es
                            ? "Vincula aquí el correo que recibirá el código de seis dígitos cuando recuperes el acceso. Este ajuste solo está disponible después de iniciar sesión."
                            : "Link the email that receives your six-digit recovery code. This setting is only available after signing in."}</p>
                    </div>
                </div>
                <div className="admin-security-body">
                    <div className="admin-security-current">
                        <span>{es ? "Correo actualmente vinculado" : "Currently linked email"}</span>
                        <strong>{settings?.recoveryEmail || (es ? "Todavía no hay un correo vinculado" : "No email linked yet")}</strong>
                        <small>{es
                            ? "El login de recuperación solo podrá enviar códigos a esta dirección verificada."
                            : "The recovery login can only send codes to this verified address."}</small>
                    </div>

                    {settings && !settings.emailDeliveryConfigured && (
                        <div className="admin-security-provider-warning" role="status">
                            <strong>{es ? "El correo de recuperación aún no está activo" : "Recovery email is not active yet"}</strong>
                            <p>{es
                                ? "No se enviará un código hasta que el servicio de correo de FRANKEY esté conectado y la dirección remitente haya sido verificada. Así evitamos dejarte esperando un mensaje que no puede salir."
                                : "We will not send a code until FRANKEY's email service is connected and its sender address is verified. This prevents you from waiting for a message that cannot be delivered."}</p>
                            <a href="https://app.brevo.com/" target="_blank" rel="noopener noreferrer">{es ? "Abrir configuración del correo" : "Open email service settings"} ↗</a>
                        </div>
                    )}
                    {settings?.emailDeliveryConfigured && (!sent ? (
                        <form className="admin-security-form" onSubmit={requestCode}>
                            <label>
                                {settings?.recoveryEmail ? (es ? "Cambiar correo de recuperación" : "Change recovery email") : (es ? "Correo para vincular" : "Email to link")}
                                <input
                                    type="email"
                                    autoComplete="email"
                                    value={email}
                                    onChange={(event) => setEmail(event.target.value)}
                                    maxLength={254}
                                    placeholder="admin@tudominio.com"
                                    required
                                />
                            </label>
                            <button className="admin-button admin-button--primary" type="submit" disabled={busy || !email.trim() || settings?.emailDeliveryConfigured === false}>
                                {busy ? (es ? "Enviando código…" : "Sending code…") : (es ? "Enviar código de verificación" : "Send verification code")}
                            </button>
                        </form>
                    ) : (
                        <form className="admin-security-form" onSubmit={verifyCode}>
                            <p className="admin-security-destination">
                                {es ? "Enviamos un código a" : "We sent a code to"} <strong>{destination}</strong>. {es ? "Vence en 10 minutos." : "It expires in 10 minutes."}
                            </p>
                            <label>
                                {es ? "Código de seis dígitos" : "Six-digit code"}
                                <input
                                    inputMode="numeric"
                                    autoComplete="one-time-code"
                                    value={code}
                                    onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                                    minLength={6}
                                    maxLength={6}
                                    required
                                />
                            </label>
                            <div className="admin-security-actions">
                                <button type="button" className="admin-button admin-button--danger" onClick={() => { setSent(false); setCode(""); setError(""); }} disabled={busy}>
                                    {es ? "Cancelar" : "Cancel"}
                                </button>
                                <button className="admin-button admin-button--primary" type="submit" disabled={busy || code.length !== 6}>
                                    {busy ? (es ? "Verificando…" : "Verifying…") : (es ? "Verificar y vincular" : "Verify and link")}
                                </button>
                            </div>
                        </form>
                    ) : null}
                    {error && <p className="admin-security-error" role="alert">{error}</p>}
                </div>
            </section>

            <section className="admin-panel">
                <div className="admin-panel__header">
                    <div><span className="admin-kicker">{es ? "ESTADO DEL SISTEMA" : "SYSTEM STATUS"}</span><h2>{es ? "Servicios de seguridad" : "Security services"}</h2></div>
                </div>
                <div className="admin-security-status-list">
                    <div><span>{es ? "Correo de recuperación" : "Recovery email"}</span>{status(Boolean(settings?.recoveryEmail))}</div>
                    <div><span>{es ? "Correo transaccional habilitado" : "Transactional email enabled"}</span>{status(Boolean(settings?.emailDeliveryConfigured))}</div>
                    {settings?.emailDeliveryProvider && settings.emailDeliveryProvider !== "not_configured" && <div><span>{es ? "Proveedor de correo" : "Email provider"}</span><strong>{settings.emailDeliveryProvider === "brevo" ? "Brevo" : settings.emailDeliveryProvider === "resend" ? "Resend" : "Sender"}</strong></div>}
                    <div><span>{es ? "Sesión administrativa de 15 minutos" : "15-minute administrator session"}</span>{status(Boolean(settings?.sessionTtlSeconds && settings.sessionTtlSeconds <= 900))}</div>
                    <div><span>Square</span>{status(Boolean(settings?.squareConfigured))}</div>
                    <div><span>{es ? "Webhook de pagos" : "Payments webhook"}</span>{status(Boolean(settings?.squareWebhookConfigured))}</div>
                    <div><span>{es ? "Verificación de identidad Persona" : "Persona identity verification"}</span>{status(settings?.identityProvider === "persona")}</div>
                </div>
            </section>
        </div>
    );
}
