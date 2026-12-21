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

    const resendReady = Boolean(
        settings?.emailDeliveryConfigured && settings?.emailDeliveryProvider === "resend"
    );
    const squareApiReady = Boolean(settings?.squareConfigured);
    const squareWebhookReady = Boolean(settings?.squareWebhookConfigured);
    const personaApiReady = Boolean(settings?.personaApiConfigured || settings?.identityProvider === "persona");
    const personaWebhookReady = Boolean(settings?.personaWebhookConfigured);
    const squareReady = squareApiReady && squareWebhookReady;
    const personaReady = personaApiReady && personaWebhookReady;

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
                    {status(Boolean(settings?.recoveryEmail))}
                </div>
                <div className="admin-security-body">
                    <div className="admin-security-current">
                        <span>{es ? "Correo actualmente vinculado" : "Currently linked email"}</span>
                        <strong>{settings?.recoveryEmail || (es ? "Todavía no hay un correo vinculado" : "No email linked yet")}</strong>
                        <small>{es
                            ? "El código de recuperación solo se enviará a esta dirección después de verificarla."
                            : "Recovery codes are sent only to this address after it has been verified."}</small>
                    </div>

                    {!resendReady && (
                        <div className="admin-security-provider-warning" role="status">
                            <strong>{es ? "El correo aún no está conectado" : "Email delivery is not connected yet"}</strong>
                            <p>{es
                                ? "Render aloja el backend; no es un servicio de envío de correo. En el plan gratuito, Render bloquea SMTP. FRANKEY usa Resend mediante su API HTTPS, sin SMTP. Configura RESEND_API_KEY y RESEND_FROM_EMAIL en Render; después recarga este panel."
                                : "Render hosts the backend; it is not an email-sending service. Render's free plan blocks SMTP. FRANKEY uses Resend through its HTTPS API, not SMTP. Set RESEND_API_KEY and RESEND_FROM_EMAIL in Render, then reload this panel."}</p>
                            <div className="admin-integration-links">
                                <ExternalLink href="https://resend.com/api-keys">{es ? "Crear API key de Resend" : "Create Resend API key"}</ExternalLink>
                                <ExternalLink href="https://resend.com/domains">{es ? "Verificar dominio remitente" : "Verify sender domain"}</ExternalLink>
                                <ExternalLink href={RENDER_ENV_URL}>{es ? "Abrir variables de Render" : "Open Render environment"}</ExternalLink>
                            </div>
                            <p className="admin-security-hint">{es
                                ? "Variables: RESEND_API_KEY · RESEND_FROM_EMAIL · RESEND_FROM_NAME (opcional). No pegues las claves aquí, en GitHub ni en este chat. El remitente debe pertenecer a un dominio verificado en Resend."
                                : "Variables: RESEND_API_KEY · RESEND_FROM_EMAIL · RESEND_FROM_NAME (optional). Do not paste keys here, into GitHub, or into this chat. The sender must belong to a domain verified in Resend."}</p>
                        </div>
                    )}

                    {resendReady && (!sent ? (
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
                            <button className="admin-button admin-button--primary" type="submit" disabled={busy || !email.trim()}>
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
                    ))}
                    {error && <p className="admin-security-error" role="alert">{error}</p>}
                </div>
            </section>

            <section className="admin-panel">
                <div className="admin-panel__header">
                    <div>
                        <span className="admin-kicker">{es ? "CONEXIONES EXTERNAS" : "EXTERNAL CONNECTIONS"}</span>
                        <h2>{es ? "Configurar integraciones" : "Configure integrations"}</h2>
                        <p>{es
                            ? "Cada tarjeta indica qué falta, dónde obtenerlo y qué variables guardar en Render. Las claves nunca se guardan en el navegador."
                            : "Each card shows what is missing, where to get it, and which values belong in Render. Secrets are never stored in the browser."}</p>
                    </div>
                </div>
                <div className="admin-integrations">
                    <article className="admin-integration-card">
                        <header>
                            <div><span className="admin-integration-icon" aria-hidden="true">✉</span><div><h3>{es ? "Correo transaccional · Resend" : "Transactional email · Resend"}</h3><p>{es ? "Códigos de registro y recuperación, además de contratos firmados." : "Registration and recovery codes, plus signed rental agreements."}</p></div></div>
                            {status(resendReady)}
                        </header>
                        <details>
                            <summary>{es ? "Cómo conectarlo" : "How to connect"}</summary>
                            <ol>
                                <li>{es ? "En Resend, crea una API key con permiso de envío y verifica el dominio desde el que saldrán los correos." : "In Resend, create a sending-only API key and verify the domain that will send messages."}</li>
                                <li>{es ? "En Render, agrega RESEND_API_KEY y RESEND_FROM_EMAIL. RESEND_FROM_NAME es opcional." : "In Render, add RESEND_API_KEY and RESEND_FROM_EMAIL. RESEND_FROM_NAME is optional."}</li>
                                <li>{es ? "Guarda y despliega los cambios. Regresa aquí, actualiza el panel y vincula el correo de recuperación con el código de seis dígitos." : "Save and deploy the changes. Return here, refresh the panel, and link the recovery email using the six-digit code."}</li>
                            </ol>
                            <pre>RESEND_API_KEY
RESEND_FROM_EMAIL
RESEND_FROM_NAME (optional)</pre>
                            <div className="admin-integration-links">
                                <ExternalLink href="https://resend.com/api-keys">{es ? "API keys" : "API keys"}</ExternalLink>
                                <ExternalLink href="https://resend.com/domains">{es ? "Dominios" : "Domains"}</ExternalLink>
                                <ExternalLink href={RENDER_ENV_URL}>Render · Environment</ExternalLink>
                            </div>
                        </details>
                    </article>

                    <article className="admin-integration-card">
                        <header>
                            <div><span className="admin-integration-icon" aria-hidden="true">▣</span><div><h3>{es ? "Pagos · Square" : "Payments · Square"}</h3><p>{es ? "Empieza en Sandbox para probar sin cobrar tarjetas reales." : "Start in Sandbox to test without charging real cards."}</p></div></div>
                            {status(squareReady)}
                        </header>
                        <div className="admin-integration-substatus">
                            <span>{es ? "Credenciales API" : "API credentials"} {status(squareApiReady)}</span>
                            <span>Webhook {status(squareWebhookReady)}</span>
                            <span>{es ? "Entorno actual" : "Current environment"} <strong>{settings?.squareEnvironment === "production" ? "Production" : "Sandbox"}</strong></span>
                        </div>
                        <details>
                            <summary>{es ? "Cómo conectarlo" : "How to connect"}</summary>
                            <ol>
                                <li>{es ? "Abre Square Developer Dashboard y usa las credenciales Sandbox de tu aplicación: Access Token y Location ID." : "Open Square Developer Dashboard and use your app's Sandbox credentials: Access Token and Location ID."}</li>
                                <li>{es ? "En Render agrega SQUARE_ACCESS_TOKEN, SQUARE_LOCATION_ID y SQUARE_ENVIRONMENT=sandbox." : "In Render add SQUARE_ACCESS_TOKEN, SQUARE_LOCATION_ID, and SQUARE_ENVIRONMENT=sandbox."}</li>
                                <li>{es ? "Crea una suscripción de webhook en Square, pega exactamente esta URL y copia la Signature Key a Render." : "Create a Square webhook subscription, paste this exact URL, and copy its Signature Key into Render."}</li>
                                <li>{es ? "Guarda, despliega y prueba primero en Sandbox. Solo cambia a Production con credenciales reales y después de validar los eventos." : "Save, deploy, and test in Sandbox first. Switch to Production only with live credentials and after validating webhook events."}</li>
                            </ol>
                            <div className="admin-integration-endpoint"><strong>{es ? "URL de webhook" : "Webhook URL"}</strong><code>{SQUARE_WEBHOOK_URL}</code></div>
                            <pre>SQUARE_ACCESS_TOKEN
SQUARE_LOCATION_ID
SQUARE_ENVIRONMENT=sandbox
SQUARE_WEBHOOK_SIGNATURE_KEY
SQUARE_WEBHOOK_NOTIFICATION_URL</pre>
                            <div className="admin-integration-links">
                                <ExternalLink href="https://developer.squareup.com/apps">{es ? "Square Developer Dashboard" : "Square Developer Dashboard"}</ExternalLink>
                                <ExternalLink href="https://developer.squareup.com/docs/devtools/developer-dashboard">{es ? "Guía del dashboard" : "Dashboard guide"}</ExternalLink>
                                <ExternalLink href={RENDER_ENV_URL}>Render · Environment</ExternalLink>
                            </div>
                        </details>
                    </article>

                    <article className="admin-integration-card">
                        <header>
                            <div><span className="admin-integration-icon" aria-hidden="true">▤</span><div><h3>{es ? "Verificación de identidad · Persona" : "Identity verification · Persona"}</h3><p>{es ? "Validación externa de identidad para las solicitudes de alquiler." : "External identity verification for rental applications."}</p></div></div>
                            {status(personaReady)}
                        </header>
                        <div className="admin-integration-substatus">
                            <span>{es ? "API y plantilla" : "API and template"} {status(personaApiReady)}</span>
                            <span>Webhook {status(personaWebhookReady)}</span>
                        </div>
                        <details>
                            <summary>{es ? "Cómo conectarlo" : "How to connect"}</summary>
                            <ol>
                                <li>{es ? "En el entorno Sandbox de Persona, crea una API key y publica una Inquiry Template para la verificación requerida." : "In Persona's Sandbox environment, create an API key and publish an Inquiry Template for the required verification."}</li>
                                <li>{es ? "En Render agrega PERSONA_API_KEY y PERSONA_INQUIRY_TEMPLATE_ID." : "In Render add PERSONA_API_KEY and PERSONA_INQUIRY_TEMPLATE_ID."}</li>
                                <li>{es ? "En Persona → Integration → Webhooks, crea un webhook con esta URL, activa inquiry.completed, inquiry.approved, inquiry.declined e inquiry.marked-for-review y guarda el secret en Render como PERSONA_WEBHOOK_SECRET." : "In Persona → Integration → Webhooks, create a webhook with this URL, enable inquiry.completed, inquiry.approved, inquiry.declined, and inquiry.marked-for-review, then save its secret in Render as PERSONA_WEBHOOK_SECRET."}</li>
                                <li>{es ? "Prueba con Sandbox y datos ficticios. La producción puede requerir aprobación y plan de Persona; no actives verificaciones comerciales hasta probar el webhook." : "Test with Sandbox and fictional data. Production can require Persona approval and a plan; do not enable commercial verification until the webhook is tested."}</li>
                            </ol>
                            <div className="admin-integration-endpoint"><strong>{es ? "URL de webhook" : "Webhook URL"}</strong><code>{PERSONA_WEBHOOK_URL}</code></div>
                            <pre>PERSONA_API_KEY
PERSONA_INQUIRY_TEMPLATE_ID
PERSONA_WEBHOOK_SECRET</pre>
                            <div className="admin-integration-links">
                                <ExternalLink href="https://app.withpersona.com/dashboard">{es ? "Persona Dashboard" : "Persona Dashboard"}</ExternalLink>
                                <ExternalLink href="https://docs.withpersona.com/api-keys">{es ? "API keys" : "API keys"}</ExternalLink>
                                <ExternalLink href="https://docs.withpersona.com/inquiry-templates">{es ? "Plantillas" : "Templates"}</ExternalLink>
                                <ExternalLink href="https://docs.withpersona.com/webhooks">Webhooks</ExternalLink>
                                <ExternalLink href={RENDER_ENV_URL}>Render · Environment</ExternalLink>
                            </div>
                        </details>
                    </article>
                </div>
                <p className="admin-integration-safety-note">{es
                    ? "Seguridad: introduce todas las API keys, tokens y webhook secrets directamente en Render → Environment. No los pegues en estos formularios, en mensajes ni en GitHub. Render aplica las variables al siguiente despliegue."
                    : "Security: enter all API keys, tokens, and webhook secrets directly in Render → Environment. Do not paste them into forms, messages, or GitHub. Render applies them on the next deploy."}</p>
            </section>

            <section className="admin-panel">
                <div className="admin-panel__header">
                    <div><span className="admin-kicker">{es ? "ESTADO DEL SISTEMA" : "SYSTEM STATUS"}</span><h2>{es ? "Servicios de seguridad" : "Security services"}</h2></div>
                </div>
                <div className="admin-security-status-list">
                    <div><span>{es ? "Correo de recuperación vinculado" : "Recovery email linked"}</span>{status(Boolean(settings?.recoveryEmail))}</div>
                    <div><span>{es ? "Correo Resend habilitado" : "Resend email enabled"}</span>{status(resendReady)}</div>
                    <div><span>{es ? "Sesión administrativa de 15 minutos" : "15-minute administrator session"}</span>{status(Boolean(settings?.sessionTtlSeconds && settings.sessionTtlSeconds <= 900))}</div>
                    <div><span>{es ? "Square API" : "Square API"}</span>{status(squareApiReady)}</div>
                    <div><span>{es ? "Webhook de Square" : "Square webhook"}</span>{status(squareWebhookReady)}</div>
                    <div><span>{es ? "Persona API y plantilla" : "Persona API and template"}</span>{status(personaApiReady)}</div>
                    <div><span>{es ? "Webhook de Persona" : "Persona webhook"}</span>{status(personaWebhookReady)}</div>
                </div>
            </section>
        </div>
    );
}
