import { useEffect, useState } from "react";
import { apiClient } from "../services/api";
import { useApp } from "../context/AppContext";

export default function IdentityVerification() {
  const { translations: t, language } = useApp();
  const es = language === "es";
  const [status, setStatus] = useState("not_started");
  const [canStart, setCanStart] = useState(false);
  const [approvalSyncConfigured, setApprovalSyncConfigured] = useState(false);
  const [missingConfiguration, setMissingConfiguration] = useState([]);
  const [identityUrl, setIdentityUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const refresh = async () => {
    try {
      const data = await apiClient.identityStatus();
      setStatus(data.status || "not_started");
      setCanStart(Boolean(data.canStart ?? data.configured));
      setApprovalSyncConfigured(Boolean(data.approvalSyncConfigured ?? data.webhookConfigured ?? data.configured));
      setMissingConfiguration(Array.isArray(data.missingConfiguration) ? data.missingConfiguration : []);
    } catch (err) {
      setError(err.message || "No se pudo consultar la verificación de identidad.");
    }
  };

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => refresh()).catch(() => {});
    const timer = window.setInterval(() => {
      if (active) refresh().catch(() => {});
    }, 30000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  const start = async () => {
    setError("");
    setMessage("");
    if (!canStart) {
      setError(es
        ? "La verificación todavía no está conectada. Contacta al equipo de atención para habilitarla; no envíes documentos por esta página."
        : "Identity verification is not connected yet. Contact the support team to enable it; do not send documents through this page.");
      return;
    }
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const data = await apiClient.identityStart();
      setStatus(data.status || "pending");
      setIdentityUrl(data.url || "");
      if (data.url) {
        setMessage(es ? "Abriendo el proceso seguro…" : "Opening the secure process…");
        window.location.assign(data.url);
      } else if (data.status !== "verified") {
        throw new Error(es
          ? "El proveedor no devolvió un enlace de verificación. No se ha enviado ningún documento; inténtalo de nuevo."
          : "The provider did not return a verification link. No document was submitted; please try again.");
      }
    } catch (err) {
      setError(err.message || "No se pudo iniciar la verificación.");
    } finally {
      setBusy(false);
    }
  };

  const label = t.identity?.statuses?.[status] || status;
  const verified = status === "verified";

  return <section className="account-panel identity-panel">
    <div className="account-panel__header">
      <div>
        <span className="account-kicker">{t.identity.kicker}</span>
        <h2>{t.identity.title}</h2>
        <p>{t.identity.description}</p>
      </div>
      <span className={`account-status account-status--${status.replace(/_/g, "-")}`}>{label}</span>
    </div>

    <div className="identity-checklist">
      <div><span>✓</span><strong>{t.identity.document}</strong><small>{t.identity.documentHelp}</small></div>
      <div><span>✓</span><strong>{t.identity.selfie}</strong><small>{t.identity.selfieHelp}</small></div>
      <div><span>✓</span><strong>{t.identity.liveness}</strong><small>{t.identity.livenessHelp}</small></div>
    </div>

    {!canStart && !verified && (
      <p className="identity-setup-message" role="status">
        {es
          ? `Persona aún no está conectado. Configuración pendiente: ${missingConfiguration.length ? missingConfiguration.join(", ") : "credenciales y plantilla del proveedor"}. No adjuntes documentos en esta página.`
          : `Persona is not connected yet. Missing configuration: ${missingConfiguration.length ? missingConfiguration.join(", ") : "provider credentials and template"}. Do not attach documents here.`}
      </p>
    )}

    {canStart && !approvalSyncConfigured && !verified && (
      <p className="identity-setup-message identity-setup-message--warning" role="status">
        {es
          ? "La captura segura puede iniciarse, pero falta configurar PERSONA_WEBHOOK_SECRET y su webhook. La aprobación no se reflejará hasta recibir el resultado firmado."
          : "Secure capture can start, but PERSONA_WEBHOOK_SECRET and its webhook must be configured. Approval will not appear until the signed result arrives."}
      </p>
    )}

    {error && <p className="auth-error" role="alert">{error}</p>}
    {message && <p className="auth-success" role="status">{message}</p>}

    <button type="button" className="button button--primary" onClick={start} disabled={busy || verified}>
      {verified ? t.identity.verified : busy ? t.identity.starting : status === "pending" || status === "review" ? t.identity.resume : t.identity.start}
    </button>

    {identityUrl && <a className="text-link identity-reopen-link" href={identityUrl} target="_blank" rel="noreferrer">{es ? "Abrir verificación" : "Open verification"}</a>}
    <p className="identity-privacy">
      {es
        ? "La política de alquiler exige mínimo 20 años y licencia vigente. El proceso de Persona podrá ofrecer cámara o galería según la plantilla habilitada. La revisión automática de brillo, nitidez y validez debe estar activada en el módulo de documentos de Persona."
        : "Rental approval requires a minimum age of 20 and a valid driver’s license. Persona can offer camera or gallery access according to the enabled template. Automatic brightness, sharpness and document checks must be enabled in Persona’s document module."}
      {" "}{t.identity.privacy}
    </p>
  </section>;
}
