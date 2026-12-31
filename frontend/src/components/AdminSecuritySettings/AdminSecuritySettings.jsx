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
    const emailReady = Boolean(settings?.emailDeliveryConfigured && ["google_apps_script", "resend"].includes(emailProvider));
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
                                ? "Conecta el Gmail que utilizará FRANKEY mediante su Apps Script privado. La autorización se realiza una sola vez en tu cuenta Google; Render solo recibe la URL y la clave privada del servicio. No necesitas SMTP, DNS ni comprar un dominio."
                                : "Connect the Gmail account FRANKEY will use through its private Apps Script. Authorize it once in your Google account; Render only receives the service URL and private key. No SMTP, DNS, or purchased domain is needed."}</p>
                            <div className="admin-integration-links">
                                <ExternalLink href="https://script.google.com/home/projects/create">{es ? "Crear remitente Gmail privado" : "Create private Gmail sender"}</ExternalLink>
                                <ExternalLink href="https://github.com/franyelmartinez618-cloud/EcoFusion-RentalCars2.0/blob/main/docs/GMAIL_APPS_SCRIPT_MAILER.md">{es ? "Guía paso a paso" : "Step-by-step guide"}</ExternalLink>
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
                            ? (emailProvider === "google_apps_script"
                                ? (es ? "El remitente privado de Gmail está conectado." : "The private Gmail sender is connected.")
                                : (es ? "Resend está disponible para enviar correos transaccionales." : "Resend is available for transactional email."))
                            : (es ? "Recomendado sin dominio propio: conecta el Gmail del negocio mediante un Apps Script privado. No necesita DNS, servidor SMTP ni comprar un dominio." : "Recommended without your own domain: connect the business Gmail account through a private Apps Script. No DNS, SMTP server, or purchased domain is needed.")}</p>
                        {!emailReady && <div className="admin-integration-links">
                            <ExternalLink href="https://script.google.com/home/projects/create">{es ? "Crear remitente Gmail privado" : "Create private Gmail sender"}</ExternalLink>
                            <ExternalLink href="https://github.com/franyelmartinez618-cloud/EcoFusion-RentalCars2.0/blob/main/docs/GMAIL_APPS_SCRIPT_MAILER.md">{es ? "Guía paso a paso" : "Step-by-step guide"}</ExternalLink>
                            <ExternalLink href="https://github.com/franyelmartinez618-cloud/EcoFusion-RentalCars2.0/tree/main/backend/scripts/google_apps_script_mailer">{es ? "Abrir código del remitente" : "Open mailer source"}</ExternalLink>
                            <ExternalLink href={RENDER_ENV_URL}>Render · Environment</ExternalLink>
                        </div>}
                        {!emailReady && <details>
                            <summary>{es ? "Los dos datos que se agregan a Render" : "The two values to add in Render"}</summary>
                            <pre>GOOGLE_APPS_SCRIPT_MAILER_URL
GOOGLE_APPS_SCRIPT_MAILER_SECRET</pre>
                            <p className="admin-integration-plain">{es ? "El secreto se genera dentro del proyecto Apps Script y se copia directamente a Render. No lo envíes por aquí ni lo subas a GitHub." : "Generate the secret inside the Apps Script project and copy it directly into Render. Do not send it here or commit it to GitHub."}</p>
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
                    <div><span>{es ? "Correo transaccional" : "Transactional email"}</span>{status(emailReady, emailProvider === "google_apps_script" ? "Gmail privado" : (es ? "Conectado" : "Connected"))}</div>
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
