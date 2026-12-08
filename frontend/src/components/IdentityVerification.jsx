import { useCallback, useEffect, useMemo, useState } from "react";
import { apiClient } from "../services/api";
import { useApp } from "../context/AppContext";

const DOCUMENTS = [
  { type: "driver_license", es: "Licencia de conducir", en: "Driver's license", descriptionEs: "Carga una foto clara del frente de tu licencia vigente.", descriptionEn: "Upload a clear photo of the front of your valid driver's license." },
  { type: "government_id", es: "Documento oficial", en: "Documento oficial", descriptionEs: "Pasaporte, identificación estatal u otro documento oficial con foto.", descriptionEn: "Passport, state ID or another official photo identification document." },
];

function documentStatus(value, es) {
  const status = String(value || "").toUpperCase();
  return ({
    PENDING: es ? "Pendiente de revisión" : "Pending review",
    VERIFIED: es ? "Revisado" : "Reviewed",
    REJECTED: es ? "Necesita corrección" : "Needs correction",
  })[status] || (es ? "Sin cargar" : "Not uploaded");
}

export default function IdentityVerification() {
  const { language } = useApp();
  const es = language === "es";
  const [status, setStatus] = useState("not_started");
  const [documents, setDocuments] = useState([]);
  const [uploadEnabled, setUploadEnabled] = useState(false);
  const [documentsComplete, setDocumentsComplete] = useState(false);
  const [consent, setConsent] = useState(false);
  const [busyType, setBusyType] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [reviewReason, setReviewReason] = useState("");

  const refresh = useCallback(async () => {
    try {
      const data = await apiClient.identityStatus();
      setStatus(data.status || "not_started");
      setDocuments(Array.isArray(data.documents) ? data.documents : []);
      setUploadEnabled(Boolean(data.uploadEnabled));
      setDocumentsComplete(Boolean(data.documentsComplete));
      setReviewReason(data.reviewReason || "");
      setError("");
    } catch (err) {
      setError(err.message || (es ? "No se pudo consultar la verificación." : "We could not load verification status."));
    } finally {
      setLoading(false);
    }
  }, [es]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const data = await apiClient.identityStatus();
        if (!active) return;
        setStatus(data.status || "not_started");
        setDocuments(Array.isArray(data.documents) ? data.documents : []);
        setUploadEnabled(Boolean(data.uploadEnabled));
        setDocumentsComplete(Boolean(data.documentsComplete));
        setReviewReason(data.reviewReason || "");
        setError("");
      } catch (err) {
        if (active) setError(err.message || (es ? "No se pudo consultar la verificación." : "We could not load verification status."));
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    const timer = window.setInterval(() => { if (active) void load(); }, 30000);
    return () => { active = false; window.clearInterval(timer); };
  }, [es]);

  const documentsByType = useMemo(
    () => new Map(documents.map((item) => [item.documentType, item])),
    [documents],
  );

  const upload = async (documentType, file) => {
    if (!file) return;
    setError("");
    setMessage("");
    if (file.size > 10 * 1024 * 1024) {
      setError(es ? "El archivo supera el límite de 10 MB." : "The file exceeds the 10 MB limit.");
      return;
    }
    setBusyType(documentType);
    try {
      await apiClient.uploadIdentityDocument(documentType, file, consent);
      setMessage(es ? "Documento recibido de forma segura. El equipo lo revisará desde el panel administrativo." : "Document received securely. The team will review it from the administrator panel.");
      await refresh();
    } catch (err) {
      setError(err.message || (es ? "No se pudo cargar el documento." : "We could not upload the document."));
    } finally {
      setBusyType("");
    }
  };

  const labels = {
    verified: es ? "Identidad aprobada" : "Identity approved",
    pending: es ? "En revisión" : "Under review",
    review: es ? "Revisión manual" : "Manual review",
    failed: es ? "Necesita corrección" : "Needs correction",
    not_started: es ? "Pendiente de documentos" : "Documents required",
  };

  return (
    <section className="account-panel identity-panel">
      <div className="account-panel__header">
        <div>
          <span className="account-kicker">{es ? "VERIFICACIÓN DE IDENTIDAD" : "IDENTITY VERIFICATION"}</span>
          <h2>{es ? "Carga tus documentos" : "Upload your documents"}</h2>
          <p>{es ? "Para reservar, necesitamos revisar tu licencia vigente y un documento oficial. Los archivos se guardan cifrados y solo el equipo autorizado puede abrirlos." : "Before booking, we need to review your valid driver's license and an official ID. Files are encrypted at rest and can only be opened by authorized staff."}</p>
        </div>
        <span className={`account-status account-status--${String(status).replace(/_/g, "-")}`}>{labels[status] || status}</span>
      </div>

      {!uploadEnabled && (
        <p className="identity-setup-message" role="status">
          {es ? "La carga privada está esperando que el almacenamiento cifrado quede habilitado. No envíes documentos por WhatsApp ni por correo." : "Private upload is waiting for encrypted storage to be enabled. Do not send documents by WhatsApp or email."}
        </p>
      )}

      <div className="identity-upload-grid">
        {DOCUMENTS.map((document) => {
          const saved = documentsByType.get(document.type);
          const label = es ? document.es : document.en;
          return (
            <article className="identity-upload-card" key={document.type}>
              <div className="identity-upload-card__top">
                <span className="identity-upload-card__icon">▤</span>
                <span className={`identity-document-status identity-document-status--${String(saved?.status || "missing").toLowerCase()}`}>{documentStatus(saved?.status, es)}</span>
              </div>
              <h3>{label}</h3>
              <p>{es ? document.descriptionEs : document.descriptionEn}</p>
              {saved?.fileName && <p className="identity-upload-card__filename">{saved.fileName}</p>}
              {saved?.reviewReason && <p className="identity-review-reason">{saved.reviewReason}</p>}
              <label className="identity-file-picker">
                <span>{busyType === document.type ? (es ? "Cargando…" : "Uploading…") : saved ? (es ? "Reemplazar archivo" : "Replace file") : (es ? "Seleccionar archivo" : "Choose file")}</span>
                <input
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                  disabled={!uploadEnabled || busyType !== ""}
                  onChange={(event) => {
                    const selected = event.target.files?.[0];
                    event.target.value = "";
                    void upload(document.type, selected);
                  }}
                />
              </label>
            </article>
          );
        })}
      </div>

      <label className="identity-upload-consent">
        <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} />
        <span>{es ? "Autorizo a FRANKEY RentalsCars a tratar estos documentos únicamente para verificar mi identidad y elegibilidad de alquiler." : "I authorize FRANKEY RentalsCars to process these documents solely to verify my identity and rental eligibility."}</span>
      </label>

      {error && <p className="auth-error" role="alert">{error}</p>}
      {message && <p className="auth-success" role="status">{message}</p>}
      {loading && <p className="identity-upload-footnote">{es ? "Consultando el estado de tus documentos…" : "Checking document status…"}</p>}
      {documentsComplete && status !== "verified" && (
        <p className="identity-setup-message" role="status">
          {es ? "Recibimos los dos documentos. El administrador revisará la licencia y la identificación; podrás reservar cuando se apruebe la verificación." : "Both documents have been received. An administrator will review them; booking becomes available after approval."}
        </p>
      )}
      {status === "verified" && <p className="identity-verified-message" role="status">{es ? "Tu identidad fue aprobada. Ya puedes continuar con tu reserva." : "Your identity has been approved. You can continue with your booking."}</p>}
      {reviewReason && status === "failed" && <p className="identity-review-reason">{reviewReason}</p>}

      <p className="identity-upload-footnote">{es ? "Formatos permitidos: PDF, JPG o PNG. Máximo 10 MB por archivo. No escribas números de identificación en los formularios." : "Accepted files: PDF, JPG or PNG. Maximum 10 MB per file. Do not type ID numbers into any form."}</p>
    </section>
  );
}
