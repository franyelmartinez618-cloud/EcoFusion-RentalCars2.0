import { useCallback, useEffect, useMemo, useState } from "react";
import { apiClient } from "../services/api";
import { useApp } from "../context/AppContext";

const LICENSE_DOCUMENT = {
  type: "driver_license",
  es: "Licencia de conducir · frente",
  en: "Driver's license · front",
  descriptionEs: "Foto clara y completa del frente de tu licencia vigente.",
  descriptionEn: "A clear, complete photo of the front of your valid driver's license.",
};

const ID_CARD_DOCUMENTS = [
  {
    type: "government_id_front",
    es: "Identificación oficial · frente",
    en: "Government ID · front",
    descriptionEs: "Frente de tu cédula o identificación estatal.",
    descriptionEn: "Front of your national or state identification card.",
  },
  {
    type: "government_id_back",
    es: "Identificación oficial · reverso",
    en: "Government ID · back",
    descriptionEs: "Reverso de la misma identificación. Debe verse completo y legible.",
    descriptionEn: "Back of the same ID card. Make sure the full side is clear and readable.",
  },
];

const PASSPORT_DOCUMENT = {
  type: "passport",
  es: "Pasaporte · página de datos",
  en: "Passport · biographical page",
  descriptionEs: "Sube la página con tu fotografía y datos personales. No necesitas una página en blanco.",
  descriptionEn: "Upload the page containing your photo and personal details. A blank page is not required.",
};

function documentStatus(value, es) {
  const status = String(value || "").toUpperCase();
  return ({
    PENDING: es ? "Pendiente de revisión" : "Pending review",
    VERIFIED: es ? "Revisado" : "Reviewed",
    REJECTED: es ? "Necesita corrección" : "Needs correction",
  })[status] || (es ? "Sin cargar" : "Not uploaded");
}

function UploadCard({ document, saved, es, busy, disabled, onUpload }) {
  const label = es ? document.es : document.en;
  return (
    <article className="identity-upload-card" key={document.type}>
      <div className="identity-upload-card__top">
        <span className="identity-upload-card__icon" aria-hidden="true">▤</span>
        <span className={`identity-document-status identity-document-status--${String(saved?.status || "missing").toLowerCase()}`}>
          {documentStatus(saved?.status, es)}
        </span>
      </div>
      <h3>{label}</h3>
      <p>{es ? document.descriptionEs : document.descriptionEn}</p>
      {saved?.fileName && <p className="identity-upload-card__filename">{saved.fileName}</p>}
      {saved?.reviewReason && <p className="identity-review-reason">{saved.reviewReason}</p>}
      <label className="identity-file-picker">
        <span>{busy ? (es ? "Cargando…" : "Uploading…") : saved ? (es ? "Reemplazar archivo" : "Replace file") : (es ? "Elegir foto o archivo" : "Choose photo or file")}</span>
        <input
          type="file"
          accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
          capture="environment"
          disabled={disabled || busy}
          onChange={(event) => {
            const selected = event.target.files?.[0];
            event.target.value = "";
            onUpload(document.type, selected);
          }}
        />
      </label>
    </article>
  );
}

export default function IdentityVerification() {
  const { language } = useApp();
  const es = language === "es";
  const [status, setStatus] = useState("not_started");
  const [documents, setDocuments] = useState([]);
  const [uploadEnabled, setUploadEnabled] = useState(false);
  const [documentsComplete, setDocumentsComplete] = useState(false);
  const [idDocumentKind, setIdDocumentKind] = useState("card");
  const [consent, setConsent] = useState(false);
  const [busyType, setBusyType] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [reviewReason, setReviewReason] = useState("");

  const applyStatus = useCallback((data) => {
    const nextDocuments = Array.isArray(data.documents) ? data.documents : [];
    const types = new Set(nextDocuments.map((item) => item.documentType));
    setStatus(data.status || "not_started");
    setDocuments(nextDocuments);
    setUploadEnabled(Boolean(data.uploadEnabled));
    setDocumentsComplete(Boolean(data.documentsComplete));
    setReviewReason(data.reviewReason || "");
    if (types.has("passport")) setIdDocumentKind("passport");
    else if (types.has("government_id_front") || types.has("government_id_back")) setIdDocumentKind("card");
  }, []);

  const refresh = useCallback(async () => {
    try {
      const data = await apiClient.identityStatus();
      applyStatus(data);
      setError("");
    } catch (err) {
      setError(err.message || (es ? "No se pudo consultar la verificación." : "We could not load verification status."));
    } finally {
      setLoading(false);
    }
  }, [applyStatus, es]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const data = await apiClient.identityStatus();
        if (active) {
          applyStatus(data);
          setError("");
        }
      } catch (err) {
        if (active) setError(err.message || (es ? "No se pudo consultar la verificación." : "We could not load verification status."));
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    const timer = window.setInterval(() => { if (active) void load(); }, 30000);
    return () => { active = false; window.clearInterval(timer); };
  }, [applyStatus, es]);

  const documentsByType = useMemo(
    () => new Map(documents.map((item) => [item.documentType, item])),
    [documents],
  );

  const upload = async (documentType, file) => {
    if (!file) return;
    setError("");
    setMessage("");
    if (!consent) {
      setError(es ? "Primero autoriza el uso de tus documentos para verificar tu identidad." : "First authorize the use of your documents for identity verification.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError(es ? "El archivo supera el límite de 10 MB." : "The file exceeds the 10 MB limit.");
      return;
    }
    setBusyType(documentType);
    try {
      await apiClient.uploadIdentityDocument(documentType, file, consent);
      setMessage(es ? "Archivo recibido de forma segura. El equipo lo revisará desde el panel administrativo." : "File received securely. The team will review it from the administrator panel.");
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

  const selectedIdentityDocuments = idDocumentKind === "passport"
    ? [PASSPORT_DOCUMENT]
    : ID_CARD_DOCUMENTS;

  return (
    <section className="account-panel identity-panel">
      <div className="account-panel__header">
        <div>
          <span className="account-kicker">{es ? "VERIFICACIÓN DE IDENTIDAD" : "IDENTITY VERIFICATION"}</span>
          <h2>{es ? "Carga tus documentos" : "Upload your documents"}</h2>
          <p>{es
            ? "Sube tu licencia vigente y elige una identificación oficial. Si usas cédula o identificación estatal, necesitamos el frente y el reverso; si usas pasaporte, basta la página de datos."
            : "Upload your valid driver's license and choose one official ID. For an ID card, upload both front and back; for a passport, upload the biographical page."}</p>
        </div>
        <span className={`account-status account-status--${String(status).replace(/_/g, "-")}`}>{labels[status] || status}</span>
      </div>

      {!uploadEnabled && (
        <p className="identity-setup-message" role="status">
          {es ? "La carga privada todavía no está habilitada. No envíes documentos por WhatsApp ni por correo." : "Private uploads are not enabled yet. Do not send documents by WhatsApp or email."}
        </p>
      )}

      <div className="identity-document-choice">
        <strong>{es ? "¿Qué documento oficial vas a presentar?" : "Which official ID will you provide?"}</strong>
        <div role="group" aria-label={es ? "Tipo de identificación" : "Identification type"}>
          <button type="button" className={idDocumentKind === "card" ? "is-selected" : ""} onClick={() => setIdDocumentKind("card")} disabled={status === "verified"}>
            {es ? "Cédula / identificación estatal" : "National ID / state ID"}
            <small>{es ? "Frente y reverso" : "Front and back"}</small>
          </button>
          <button type="button" className={idDocumentKind === "passport" ? "is-selected" : ""} onClick={() => setIdDocumentKind("passport")} disabled={status === "verified"}>
            {es ? "Pasaporte" : "Passport"}
            <small>{es ? "Página de datos" : "Biographical page"}</small>
          </button>
        </div>
      </div>

      <div className="identity-upload-grid">
        <UploadCard
          document={LICENSE_DOCUMENT}
          saved={documentsByType.get(LICENSE_DOCUMENT.type) || documentsByType.get("driver_license_front")}
          es={es}
          busy={busyType === LICENSE_DOCUMENT.type}
          disabled={!uploadEnabled || status === "verified"}
          onUpload={upload}
        />
        {selectedIdentityDocuments.map((document) => (
          <UploadCard
            key={document.type}
            document={document}
            saved={documentsByType.get(document.type)}
            es={es}
            busy={busyType === document.type}
            disabled={!uploadEnabled || status === "verified"}
            onUpload={upload}
          />
        ))}
      </div>

      <label className="identity-upload-consent">
        <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} />
        <span>{es
          ? "Autorizo a FRANKEY RentalsCars a tratar estos documentos únicamente para verificar mi identidad y elegibilidad de alquiler. Puedo consultar el aviso de privacidad para conocer su conservación y mis derechos."
          : "I authorize FRANKEY RentalsCars to process these documents only to verify my identity and rental eligibility. See the privacy notice for retention and your rights."}</span>
      </label>

      {error && <p className="auth-error" role="alert">{error}</p>}
      {message && <p className="auth-success" role="status">{message}</p>}
      {loading && <p className="identity-upload-footnote">{es ? "Consultando el estado de tus documentos…" : "Checking document status…"}</p>}
      {documentsComplete && status !== "verified" && (
        <p className="identity-setup-message" role="status">
          {es ? "Recibimos la licencia y la identificación completa. El administrador revisará los archivos y te avisará cuando haya una decisión." : "We received your license and complete ID. An administrator will review the files and notify you when a decision is made."}
        </p>
      )}
      {status === "verified" && <p className="identity-verified-message" role="status">{es ? "Tu identidad fue aprobada. Ya puedes continuar con tu reserva." : "Your identity has been approved. You can continue with your booking."}</p>}
      {reviewReason && status === "failed" && <p className="identity-review-reason">{reviewReason}</p>}

      <p className="identity-upload-footnote">
        {es
          ? "Formatos permitidos: PDF, JPG o PNG. Máximo 10 MB por archivo. Toma fotos claras, sin reflejos y con las cuatro esquinas visibles. No escribas números de identificación en los formularios."
          : "Accepted files: PDF, JPG or PNG. Maximum 10 MB per file. Use clear photos without glare and with all four corners visible. Do not type ID numbers into forms."}
      </p>
    </section>
  );
}
