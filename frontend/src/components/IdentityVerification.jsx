import { useEffect, useState } from "react";
import { apiClient } from "../services/api";
import { useApp } from "../context/AppContext";

export default function IdentityVerification() {
  const { translations: t, language } = useApp();
  const es = language === "es";
  const [status, setStatus] = useState("not_started");
  const [configured, setConfigured] = useState(false);
  const [identityUrl, setIdentityUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const refresh = async () => {
    try {
      const data = await apiClient.identityStatus();
      setStatus(data.status || "not_started");
      setConfigured(Boolean(data.configured));
    } catch (err) {
      setError(err.message || "No se pudo consultar la verificación de identidad.");
    }
  };

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => refresh()).catch(() => {});
    const timer = window.setInterval(() => {
      if (active) refresh().catch(() => {});
    }, 8000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  const start = async () => {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const data = await apiClient.identityStart();
      setStatus(data.status || "pending");
      setIdentityUrl(data.url || "");
      if (data.url) {
        setMessage("Abriendo la verificación segura…");
        window.location.assign(data.url);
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

    {!configured && !verified && (
      <p className="identity-privacy">{es ? "La verificación de identidad y la licencia vigente son requisitos para aprobar el alquiler. La captura se realizará en un proceso privado; no adjuntes documentos aquí ni los envíes por correo." : "Identity verification and a valid driver’s license are required for rental approval. Document capture takes place in a private process; do not attach files here or send them by email."}</p>
    )}

    {error && <p className="auth-error">{error}</p>}
    {message && <p className="auth-success">{message}</p>}

    <button type="button" className="button button--primary" onClick={start} disabled={busy || verified || !configured}>
      {verified ? t.identity.verified : busy ? t.identity.starting : status === "pending" || status === "review" ? t.identity.resume : t.identity.start}
    </button>

    {identityUrl && <a className="text-link identity-reopen-link" href={identityUrl} target="_blank" rel="noreferrer">Abrir verificación</a>}
    <p className="identity-privacy">Sube o captura las imágenes de tu identificación y licencia directamente en el proceso seguro del proveedor. No envíes documentos por correo ni adjuntes archivos Word/PDF en esta página. La política de alquiler exige mínimo 20 años y licencia vigente; la aprobación final depende de la revisión de identidad.</p>
    <p className="identity-privacy">{t.identity.privacy}</p>
  </section>;
}
