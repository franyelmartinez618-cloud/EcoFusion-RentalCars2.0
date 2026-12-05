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
      setError(es ? (err.message || "No se pudo consultar la verificación de identidad.") : "We could not load identity verification. Please try again.");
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
      setError(es ? (err.message || "No se pudo iniciar la verificación.") : "We could not start identity verification. Please try again.");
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
          ? "La verificación privada todavía no está disponible. No cargues documentos en esta página; el equipo habilitará el proceso seguro antes de aceptar solicitudes."
          : "Private identity verification is not available yet. Do not upload documents on this page; the team must enable the secure provider flow before accepting requests."}
      </p>
    )}

    {canStart && !approvalSyncConfigured && !verified && (
      <p className="identity-setup-message identity-setup-message--warning" role="status">
        {es
          ? "El proceso privado puede abrirse, pero la recepción segura del resultado aún no está lista. Tu identidad no se aprobará hasta validar la respuesta oficial del proveedor."
          : "The private flow can open, but secure result delivery is not ready yet. Your identity will not be approved until the provider's signed result is validated."}
      </p>
    )}

    {error && <p className="auth-error" role="alert">{error}</p>}
    {message && <p className="auth-success" role="status">{message}</p>}

    <button type="button" className="button button--primary" onClick={start} disabled={busy || verified || !canStart}>
      {verified ? t.identity.verified : busy ? t.identity.starting : !canStart ? (es ? "Verificación no disponible" : "Verification unavailable") : status === "pending" || status === "review" ? t.identity.resume : t.identity.start}
    </button>

    {identityUrl && <a className="text-link identity-reopen-link" href={identityUrl} target="_blank" rel="noreferrer">{es ? "Abrir verificación" : "Open verification"}</a>}
    <p className="identity-privacy">
      {es
        ? "La política de alquiler exige que el conductor tenga al menos 20 años y una licencia vigente. La verificación se realiza mediante un proceso privado del proveedor; no adjuntes documentos ni introduzcas números de identificación en esta página."
        : "Rental approval requires the driver to be at least 20 years old and hold a valid driver’s license. Identity documents are reviewed through a private provider flow; do not attach documents or enter identification numbers on this page."}
      {" "}{t.identity.privacy}
    </p>
  </section>;
}
