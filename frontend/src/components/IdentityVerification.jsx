import { useCallback, useEffect, useMemo, useState } from "react";
import { apiClient } from "../services/api";
import { useApp } from "../context/AppContext";
import { Link } from "../utils/router";

const LICENSE_DOCUMENTS = [
  {
    type: "driver_license_front",
    es: "Licencia de conducir · frente",
    en: "Driver's license · front",
    descriptionEs: "Foto completa y legible de la parte frontal de tu licencia vigente.",
    descriptionEn: "A complete, readable photo of the front of your valid driver's license.",
  },
  {
    type: "driver_license_back",
    es: "Licencia de conducir · reverso",
    en: "Driver's license · back",
    descriptionEs: "Foto completa y legible de la parte posterior de la misma licencia.",
    descriptionEn: "A complete, readable photo of the back of the same driver's license.",
  },
];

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
  descriptionEs: "Sube la página que contiene tu fotografía y datos personales.",
  descriptionEn: "Upload the page containing your photo and personal details.",
};

function documentStatus(value, es) {
  const status = String(value || "").toUpperCase();
  return ({
    PENDING: es ? "Pendiente de revisión" : "Pending review",
    VERIFIED: es ? "Revisado" : "Reviewed",
    REJECTED: es ? "Necesita corrección" : "Needs correction",
  })[status] || (es ? "Sin cargar" : "Not uploaded");
}

function UploadCard({ document, saved, selectedFile, es, disabled, onSelect }) {
  return (
    <article className="identity-upload-card" key={document.type}>
      <div className="identity-upload-card__top">
        <span className="identity-upload-card__icon" aria-hidden="true">▤</span>
        <span className={`identity-document-status identity-document-status--${String(saved?.status || "missing").toLowerCase()}`}>
          {selectedFile
            ? (es ? "Listo para enviar" : "Ready to submit")
            : documentStatus(saved?.status, es)}
        </span>
      </div>
      <h3>{es ? document.es : document.en}</h3>
      <p>{es ? document.descriptionEs : document.descriptionEn}</p>
      {selectedFile
        ? <p className="identity-upload-card__filename">{selectedFile.name}</p>
        : saved?.fileName && <p className="identity-upload-card__filename">{saved.fileName}</p>}
      {saved?.reviewReason && <p className="identity-review-reason">{saved.reviewReason}</p>}
      <label className="identity-file-picker">
        <span>{selectedFile
          ? (es ? "Cambiar archivo seleccionado" : "Change selected file")
          : saved ? (es ? "Seleccionar reemplazo" : "Select replacement") : (es ? "Seleccionar foto o archivo" : "Choose photo or file")}</span>
        <input
          type="file"
          accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
          capture="environment"
          disabled={disabled}
          onChange={(event) => {
            const selected = event.target.files?.[0] || null;
            event.target.value = "";
            onSelect(document.type, selected);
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
  const [selectedFiles, setSelectedFiles] = useState({});
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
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
      return data;
    } catch (err) {
      setError(err.message || (es ? "No se pudo consultar la verificación." : "We could not load verification status."));
      return null;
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

  const selectedIdentityDocuments = idDocumentKind === "passport"
    ? [PASSPORT_DOCUMENT]
    : ID_CARD_DOCUMENTS;
  const requiredDocuments = [...LICENSE_DOCUMENTS, ...selectedIdentityDocuments];

  const savedFor = (document) => {
    if (document.type === "driver_license_front") {
      return documentsByType.get(document.type) || documentsByType.get("driver_license");
    }
    return documentsByType.get(document.type);
  };

  const selectFile = (documentType, file) => {
    setError("");
    setMessage("");
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setError(es ? "El archivo supera el límite de 10 MB." : "The file exceeds the 10 MB limit.");
      return;
    }
    setSelectedFiles((current) => ({ ...current, [documentType]: file }));
  };

  const submitDocuments = async (event) => {
    event.preventDefault();
    setError("");
    setMessage("");
    if (!uploadEnabled) {
      setError(es ? "La carga privada no está habilitada en el servidor." : "Private uploads are not enabled on the server.");
      return;
    }
    if (status === "verified") {
      setError(es ? "Tu identidad ya fue aprobada." : "Your identity has already been approved.");
      return;
    }
    if (!consent) {
      setError(es ? "Autoriza el uso de tus documentos antes de enviarlos." : "Authorize document processing before submitting.");
      return;
    }
    const missing = requiredDocuments.filter((document) => !selectedFiles[document.type] && !savedFor(document));
    if (missing.length) {
      setError(es
        ? "Completa todos los archivos: licencia por delante y por detrás, y la identificación por ambos lados o el pasaporte."
        : "Complete every required file: driver's license front and back, plus both ID-card sides or a passport data page.");
      return;
    }
    const pending = requiredDocuments.filter((document) => selectedFiles[document.type]);
    if (!pending.length) {
      setError(es ? "Selecciona los archivos que deseas enviar." : "Select the files you want to submit.");
      return;
    }
    setBusy(true);
    try {
      for (let index = 0; index < pending.length; index += 1) {
        const document = pending[index];
        setProgress(es
          ? `Enviando archivo ${index + 1} de ${pending.length}: ${document.es}…`
          : `Submitting file ${index + 1} of ${pending.length}: ${document.en}…`);
        await apiClient.uploadIdentityDocument(document.type, selectedFiles[document.type], consent);
      }
      setSelectedFiles({});
      setProgress("");
      setMessage(es
        ? "Todos los archivos seleccionados fueron enviados. El equipo revisará el frente y reverso de la licencia y tu identificación."
        : "All selected files have been submitted. The team will review both sides of your license and your official ID.");
      await refresh();
    } catch (err) {
      setError(err.message || (es ? "No se pudieron enviar todos los archivos. Revisa el estado y vuelve a intentarlo." : "Not all files could be submitted. Check the status and try again."));
      await refresh();
    } finally {
      setBusy(false);
      setProgress("");
    }
  };

  const labels = {
    verified: es ? "Identidad aprobada" : "Identity approved",
    pending: es ? "En revisión" : "Under review",
    review: es ? "Revisión manual" : "Manual review",
    failed: es ? "Necesita corrección" : "Needs correction",
    not_started: es ? "Pendiente de documentos" : "Documents required",
  };

  const selectedCount = requiredDocuments.filter((document) => selectedFiles[document.type]).length;
  const missingCount = requiredDocuments.filter((document) => !selectedFiles[document.type] && !savedFor(document)).length;
  const canSubmit = uploadEnabled && status !== "verified" && consent && selectedCount > 0 && missingCount === 0 && !busy;

  return (
    <section className="account-panel identity-panel">
      <div className="account-panel__header">
        <div>
          <span className="account-kicker">{es ? "VERIFICACIÓN DE IDENTIDAD" : "IDENTITY VERIFICATION"}</span>
          <h2>{es ? "Carga tus documentos" : "Upload your documents"}</h2>
          <p>{es
            ? "Selecciona los archivos necesarios y después pulsa «Enviar documentos». Necesitamos la licencia de conducir por delante y por detrás, y el frente y reverso de la cédula/ID o la página de datos del pasaporte."
            : "Select all required files, then press “Submit documents”. We need both sides of your driver's license and both sides of an ID card, or the passport biographical page."}</p>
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
          <button type="button" className={idDocumentKind === "card" ? "is-selected" : ""} onClick={() => { setIdDocumentKind("card"); setSelectedFiles({}); }} disabled={status === "verified" || busy}>
            {es ? "Cédula / identificación estatal" : "National ID / state ID"}
            <small>{es ? "Frente y reverso" : "Front and back"}</small>
          </button>
          <button type="button" className={idDocumentKind === "passport" ? "is-selected" : ""} onClick={() => { setIdDocumentKind("passport"); setSelectedFiles({}); }} disabled={status === "verified" || busy}>
            {es ? "Pasaporte" : "Passport"}
            <small>{es ? "Página de datos" : "Biographical page"}</small>
          </button>
        </div>
      </div>

      <form onSubmit={submitDocuments}>
        <div className="identity-notice-at-collection" role="note">
          <strong>{es ? "Aviso de privacidad antes de cargar documentos" : "Privacy notice before document upload"}</strong>
          <p>{es
            ? "Vamos a recopilar imágenes de tu licencia y de tu identificación oficial o pasaporte, además de datos de cuenta, reserva y seguridad. Se usarán para autenticarte, revisar tu identidad y elegibilidad para conducir, administrar la reserva y prevenir fraude; no para publicidad. Los archivos se cifran y solo los revisa personal administrativo autorizado."
            : "We will collect images of your driver's licence and government ID or passport, together with account, reservation and security data. They are used to authenticate you, review identity and driving eligibility, administer the rental and prevent fraud—not for advertising. Files are encrypted and reviewed only by authorized administrators."}</p>
          <p>{es
            ? "Los archivos se conservan durante la verificación y los alquileres vinculados, y más tiempo solo ante un incidente, reclamación o deber legal o de seguro documentado; después deben eliminarse o desidentificarse. El alojamiento utiliza Render; Firebase gestiona autenticación y Cloudflare la seguridad y entrega. Si se envía el contrato, Gmail mediante Apps Script o Resend pueden procesar el correo del destinatario y el PDF firmado, pero no las imágenes de identidad."
            : "Files are retained through verification and linked rentals, and longer only for a documented incident, claim or legal/insurance duty; afterwards they should be deleted or de-identified. Render hosts the service; Firebase handles authentication and Cloudflare provides delivery/security. When the agreement is emailed, Gmail through Apps Script or Resend may process the recipient email and signed PDF, but not identity images."}</p>
          <p>{es
            ? "Cuando la CCPA/CPRA resulte aplicable, pueden existir derechos de acceso, corrección, eliminación y otros derechos legales. Para una solicitud escribe «SOLICITUD DE PRIVACIDAD» en el formulario de Contacto."
            : "Where the CCPA/CPRA applies, rights may include access, correction, deletion and other statutory rights. To submit a request, write “PRIVACY REQUEST” in the Contact form."}</p>
          <Link to="/privacy#privacy-notice-at-collection">{es ? "Leer el aviso completo y la política de privacidad" : "Read the full Notice at Collection and Privacy Policy"}</Link>
        </div>
        <div className="identity-upload-grid">
          {requiredDocuments.map((document) => (
            <UploadCard
              key={document.type}
              document={document}
              saved={savedFor(document)}
              selectedFile={selectedFiles[document.type]}
              es={es}
              disabled={!uploadEnabled || status === "verified" || busy}
              onSelect={selectFile}
            />
          ))}
        </div>

        <label className="identity-upload-consent">
          <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} disabled={busy} />
          <span>{es
            ? <>Confirmo que he recibido el aviso de privacidad y autorizo a FRANKEY RentalsCars a tratar estos documentos únicamente para verificar mi identidad y elegibilidad de alquiler. Esto no autoriza publicidad ni supone renuncia de derechos. Consulta la <Link to="/privacy#privacy-notice-at-collection">Política de privacidad</Link> y las <Link to="/terms">Condiciones del servicio</Link>.</>
            : <>I confirm that I received the privacy notice and authorize FRANKEY RentalsCars to process these documents only to verify my identity and rental eligibility. This does not authorize marketing or waive rights. Review the <Link to="/privacy#privacy-notice-at-collection">Privacy policy</Link> and <Link to="/terms">Terms and conditions</Link>.</>}</span>
        </label>

        {error && <p className="auth-error" role="alert">{error}</p>}
        {message && <p className="auth-success" role="status">{message}</p>}
        {progress && <p className="identity-upload-footnote" role="status">{progress}</p>}
        {loading && <p className="identity-upload-footnote">{es ? "Consultando el estado de tus documentos…" : "Checking document status…"}</p>}
        <div className="identity-submit-row">
          <div className="identity-submit-row__count" aria-live="polite">
            <strong>{selectedCount}</strong>
            <span>{es ? "archivo(s) nuevo(s) seleccionado(s)" : "new file(s) selected"}</span>
          </div>
          <button className="button button--primary identity-submit-row__button" type="submit" disabled={!canSubmit}>
            {busy ? (es ? "Enviando documentos…" : "Submitting documents…") : (es ? "Enviar documentos" : "Submit documents")}
          </button>
        </div>
      </form>

      {documentsComplete && status !== "verified" && (
        <p className="identity-setup-message" role="status">
          {es ? "Recibimos todos los documentos requeridos. El administrador revisará los archivos y te avisará cuando haya una decisión." : "We received all required documents. An administrator will review them and notify you when a decision is made."}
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
