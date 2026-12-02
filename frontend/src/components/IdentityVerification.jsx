import { useEffect, useState } from "react";
import { apiClient } from "../services/api";
import { useApp } from "../context/AppContext";

export default function IdentityVerification() {
  const { translations: t, language } = useApp();
  const es = language === "es";
  const [status, setStatus] = useState("not_started");
  const [canStart, setCanStart] = useState(false);
  const [approvalSyncConfigured, setApprovalSyncConfigured] = useState(false);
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
          ? "El proceso privado de verificación aún no está conectado. No adjuntes documentos aquí ni los envíes por correo."
          : "The private verification process is not connected yet. Do not attach documents here or send them by email."}
      </p>
    )}

    {canStart && !approvalSyncConfigured && !verified && (
      <p className="identity-setup-message identity-setup-message--warning" role="status">
        {es
          ? "Puedes iniciar la captura segura. La aprobación solo se reflejará cuando el proveedor pueda enviar su resultado firmado al sistema."
          : "You can start secure document capture. Approval will only appear after the provider can send its signed result to the system."}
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
        ? "La política de alquiler exige mínimo 20 años y licencia vigente. Sube o captura tu identificación y licencia únicamente en el proceso seguro del proveedor."
        : "Rental approval requires a minimum age of 20 and a valid driver’s license. Upload or capture your ID and license only in the provider’s secure process."}
      {" "}{t.identity.privacy}
    </p>
  </section>;
}
