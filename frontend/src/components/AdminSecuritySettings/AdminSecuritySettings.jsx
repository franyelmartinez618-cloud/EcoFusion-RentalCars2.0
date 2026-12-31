import { useCallback, useEffect, useState } from "react";
import { apiClient } from "../../services/api";
import "./AdminSecuritySettings.css";

const RENDER_ENV_URL = "https://dashboard.render.com/web/srv-db5f5j0473hc73auempg/env";
const BACKEND_URL = "https://ecofusion-rentalcars2-0.onrender.com";
const SQUARE_WEBHOOK_URL = `${BACKEND_URL}/api/v1/webhooks/square`;
const PERSONA_WEBHOOK_URL = `${BACKEND_URL}/api/v1/webhooks/persona`;

function ExternalLink({ href, children }) {
    return <a href={href} target="_blank" rel="noopener noreferrer">{children} ↗</a>;
}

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
            setEmail(result?.email || email.trim());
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
    const squareApiReady = Boolean(settings?.squareConfigured);
    const squareWebhookReady = Boolean(settings?.squareWebhookConfigured);
    const squareReady = squareApiReady && squareWebhookReady;
    const personaApiReady = Boolean(settings?.personaApiConfigured || settings?.identityProvider === "persona");
    const personaWebhookReady = Boolean(settings?.personaWebhookConfigured);
    const personaReady = personaApiReady && personaWebhookReady;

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
                            <strong>{es ? "El correo todavía no está conectado" : "Email is not connected yet"}</strong>
                            <p>{es
                                ? "FRANKEY enviará los códigos y contratos mediante Resend. Para enviar a clientes, primero verifica en Resend un dominio que controles y configura su dirección remitente. Después agrega la clave de envío y el correo remitente en Render."
                                : "FRANKEY will send codes and agreements through Resend. To email customers, first verify a domain you control in Resend and configure its sender address. Then add the sending key and sender email in Render."}</p>
                            <div className="admin-integration-links">
                                <ExternalLink href="https://resend.com/domains">{es ? "Verificar dominio en Resend" : "Verify a domain in Resend"}</ExternalLink>
                                <ExternalLink href="https://resend.com/api-keys">{es ? "Crear clave de envío" : "Create a sending key"}</ExternalLink>
                                <ExternalLink href={RENDER_ENV_URL}>Render · Environment</ExternalLink>
                            </div>
                        </div>
                    )}
                    {emailReady && (!sent ? (
                        <form className="admin-security-form" onSubmit={requestCode}>
                            <label>
                                {settings?.recoveryEmail ? (es ? "Cambiar correo" : "Change email") : (es ? "Correo para vincular" : "Email to link")}
                                <input type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} maxLength={254} placeholder="admin@example.com" required />
                            </label>
                            <button className="admin-button admin-button--primary" type="submit" disabled={busy || !email.trim()}>
                                {busy ? (es ? "Enviando…" : "Sending…") : (es ? "Enviar código" : "Send code")}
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
                        <span className="admin-kicker">{es ? "PRUEBAS Y CONEXIONES" : "TESTING AND CONNECTIONS"}</span>
                        <h2>{es ? "Pagos y verificación" : "Payments and identity checks"}</h2>
                        <p>{es ? "Primero puedes probar FRANKEY sin conectar proveedores externos ni realizar cobros." : "You can test FRANKEY without external providers or real charges first."}</p>
                    </div>
                </div>
                <div className="admin-integrations admin-integrations--simple">
                    <article className="admin-integration-card">
                        <header>
                            <div><span className="admin-integration-icon" aria-hidden="true">🧪</span><div><h3>{es ? "Pagos de prueba de FRANKEY" : "FRANKEY test payments"}</h3><p>{es ? "Simula el checkout y los estados del pago sin procesar dinero real." : "Simulate checkout and payment states without processing real money."}</p></div></div>
                            {status(demoMode, es ? "Pruebas activas" : "Tests active", es ? "No activas" : "Not active")}
                        </header>
                        <p className="admin-integration-plain">{demoMode
                            ? (es ? "El modo de prueba está activo. Las simulaciones no cobran tarjetas ni envían dinero." : "Test mode is active. Simulations do not charge cards or transfer money.")
                            : (es ? "Activa PAYMENT_MODE=demo en Render para probar el recorrido sin cargos reales." : "Set PAYMENT_MODE=demo in Render to test the flow without real charges.")}</p>
                        <details>
                            <summary>{es ? "Square Sandbox (opcional)" : "Square Sandbox (optional)"}</summary>
                            <p className="admin-integration-plain">{es
                                ? "Solo necesitas Square cuando quieras probar el checkout real del proveedor. Crea una aplicación Sandbox y copia su Access Token y Location ID; el resto se valida con el webhook."
                                : "You only need Square when you want to test the provider's own checkout. Create a Sandbox app and copy its Access Token and Location ID; the webhook validates the events."}</p>
                            <div className="admin-integration-endpoint"><strong>{es ? "Webhook de Square" : "Square webhook"}</strong><code>{SQUARE_WEBHOOK_URL}</code></div>
                            <pre>SQUARE_ACCESS_TOKEN
SQUARE_LOCATION_ID
SQUARE_ENVIRONMENT=sandbox
SQUARE_WEBHOOK_SIGNATURE_KEY
SQUARE_WEBHOOK_NOTIFICATION_URL</pre>
                            <div className="admin-integration-links">
                                <ExternalLink href="https://developer.squareup.com/apps">{es ? "Abrir Square Sandbox" : "Open Square Sandbox"}</ExternalLink>
                                <ExternalLink href={RENDER_ENV_URL}>Render · Environment</ExternalLink>
                            </div>
                            <p className="admin-integration-plain">{es
                                ? "No pegues claves aquí. Mientras PAYMENT_MODE=demo, FRANKEY seguirá usando el simulador interno y no cobrará."
                                : "Do not paste keys here. While PAYMENT_MODE=demo, FRANKEY continues using its internal simulator and will not charge."}</p>
                        </details>
                        {squareReady && <p className="admin-integration-ready">{es ? "Square está conectado con sus credenciales y webhook." : "Square credentials and webhook are connected."}</p>}
                    </article>

                    <article className="admin-integration-card">
                        <header>
                            <div><span className="admin-integration-icon" aria-hidden="true">🪪</span><div><h3>{es ? "Revisión de identidad manual" : "Manual identity review"}</h3><p>{es ? "El cliente carga los documentos y el administrador los aprueba desde Verificación de identidad." : "Customers upload documents and the administrator approves them in Identity verification."}</p></div></div>
                            {status(true, es ? "Disponible" : "Available")}
                        </header>
                        <p className="admin-integration-plain">{es
                            ? "Esta revisión ya funciona dentro de FRANKEY. No necesitas Persona ni configurar webhooks para probar la carga, revisión, aprobación o rechazo de documentos."
                            : "This review already works inside FRANKEY. You do not need Persona or webhooks to test document upload, review, approval, or rejection."}</p>
                        <details>
                            <summary>{personaReady ? (es ? "Persona conectada" : "Persona connected") : (es ? "Persona automática (opcional)" : "Automatic Persona check (optional)")}</summary>
                            <p className="admin-integration-plain">{es
                                ? "Persona es una integración externa opcional. Solo conéctala si necesitas automatizar la verificación; la revisión manual del panel seguirá disponible."
                                : "Persona is an optional external integration. Connect it only if you need automated verification; manual review remains available."}</p>
                            <div className="admin-integration-endpoint"><strong>{es ? "Webhook de Persona" : "Persona webhook"}</strong><code>{PERSONA_WEBHOOK_URL}</code></div>
                            <pre>PERSONA_API_KEY
PERSONA_INQUIRY_TEMPLATE_ID
PERSONA_WEBHOOK_SECRET</pre>
                            <div className="admin-integration-links">
                                <ExternalLink href="https://app.withpersona.com/dashboard">{es ? "Abrir Persona" : "Open Persona"}</ExternalLink>
                                <ExternalLink href={RENDER_ENV_URL}>Render · Environment</ExternalLink>
                            </div>
                        </details>
                        {personaReady && personaWebhookReady && <p className="admin-integration-ready">{es ? "Persona automática está conectada." : "Automatic Persona verification is connected."}</p>}
                    </article>

                    <article className="admin-integration-card">
                        <header>
                            <div><span className="admin-integration-icon" aria-hidden="true">✉</span><div><h3>{es ? "Correo de la aplicación" : "Application email"}</h3><p>{es ? "Códigos de registro, recuperación y contratos." : "Registration codes, recovery codes, and agreements."}</p></div></div>
                            {status(emailReady)}
                        </header>
                        <p className="admin-integration-plain">{emailReady
                            ? (es ? "Resend está conectado para códigos, notificaciones y contratos firmados." : "Resend is connected for codes, notifications, and signed agreements.")
                            : (es ? "Conecta Resend con un dominio verificado para enviar mensajes a clientes. El remitente de prueba de Resend solo sirve para pruebas de tu propia cuenta." : "Connect Resend with a verified domain to email customers. Resend's test sender is only for testing with your own account.")}</p>
                        {!emailReady && <div className="admin-integration-links">
                            <ExternalLink href="https://resend.com/domains">{es ? "Verificar dominio remitente" : "Verify sending domain"}</ExternalLink>
                            <ExternalLink href="https://resend.com/api-keys">{es ? "Crear clave Sending access" : "Create a Sending access key"}</ExternalLink>
                            <ExternalLink href={RENDER_ENV_URL}>Render · Environment</ExternalLink>
                            <ExternalLink href="https://github.com/franyelmartinez618-cloud/EcoFusion-RentalCars2.0/blob/main/docs/RESEND_EMAIL_SETUP.md">{es ? "Guía de configuración" : "Setup guide"}</ExternalLink>
                        </div>}
                        {!emailReady && <details>
                            <summary>{es ? "Variables de Resend para Render" : "Resend variables for Render"}</summary>
                            <pre>RESEND_API_KEY
RESEND_FROM_EMAIL
RESEND_FROM_NAME=Frankey RentalsCars</pre>
                            <p className="admin-integration-plain">{es ? "Guarda RESEND_API_KEY como variable secreta en Render. No la pegues en este panel, en el chat ni en GitHub. El correo remitente debe pertenecer exactamente al dominio verificado en Resend." : "Save RESEND_API_KEY as a secret in Render. Do not paste it into this panel, chat, or GitHub. The sender email must belong to the exact domain verified in Resend."}</p>
                        </details>}
                    </article>
                </div>
            </section>

            <section className="admin-panel">
                <div className="admin-panel__header">
                    <div><span className="admin-kicker">{es ? "ESTADO DEL SISTEMA" : "SYSTEM STATUS"}</span><h2>{es ? "Servicios" : "Services"}</h2></div>
                </div>
                <div className="admin-security-status-list">
                    <div><span>{es ? "Correo de recuperación vinculado" : "Recovery email linked"}</span>{status(Boolean(settings?.recoveryEmail))}</div>
                    <div><span>{es ? "Correo transaccional" : "Transactional email"}</span>{status(emailReady, "Resend", es ? "Pendiente" : "Pending")}</div>
                    <div><span>{es ? "Sesión administrativa" : "Administrator session"}</span>{status(Boolean(settings?.sessionTtlSeconds && settings.sessionTtlSeconds <= 900))}</div>
                    <div><span>{es ? "Pagos de prueba sin cobro" : "No-charge test payments"}</span>{status(demoMode, es ? "Activo" : "Active")}</div>
                    <div><span>{es ? "Square Sandbox externo" : "External Square Sandbox"}</span>{status(squareReady, es ? "Conectado" : "Connected", es ? "Opcional" : "Optional")}</div>
                    <div><span>{es ? "Revisión manual de identidad" : "Manual identity review"}</span>{status(true, es ? "Disponible" : "Available")}</div>
                    <div><span>{es ? "Persona automática" : "Automatic Persona verification"}</span>{status(personaReady, es ? "Conectada" : "Connected", es ? "Opcional" : "Optional")}</div>
                </div>
            </section>
        </div>
    );
}
