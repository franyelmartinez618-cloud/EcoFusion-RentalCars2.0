import React from "react";

function DriverDocumentsForm({
    language,
    pickupDate,
    returnDate,
    dateOfBirth,
    setDateOfBirth,
    identityExpiresAt,
    setIdentityExpiresAt,
    licenseExpiresAt,
    setLicenseExpiresAt,
    documentFile,
    setDocumentFile,
    documentsConsent,
    setDocumentsConsent,
}) {
    const es = language === "es";
    return (
        <section className="booking-driver-documents">
            <div className="booking-flow__section-title">
                <span>02</span>
                <div>
                    <h2>{es ? "Verificación del conductor" : "Driver verification"}</h2>
                    <p>{es ? "Adjunta en un solo archivo tu identificación oficial de California y tu licencia de conducir." : "Upload your California government ID and driver's license together in one file."}</p>
                </div>
            </div>
            <div className="booking-driver-documents__requirements">
                <strong>{es ? "Requisitos para alquilar" : "Rental requirements"}</strong>
                <ul>
                    <li>{es ? "Tener al menos 20 años en la fecha de recogida." : "Be at least 20 on the pickup date."}</li>
                    <li>{es ? "La identificación y la licencia deben estar vigentes durante todo el alquiler." : "Your identity document and driver's license must remain valid throughout the rental."}</li>
                    <li>{es ? "La licencia debe permitir conducir legalmente en California." : "Your driver's license must authorize you to drive in California."}</li>
                </ul>
                <p>{es ? "Una tarjeta de identificación estatal por sí sola no sustituye una licencia de conducir. El equipo revisará visualmente la documentación antes de aprobar la solicitud." : "A state identification card does not replace a driver's license. Our team will visually review the documents before approving the request."}</p>
            </div>
            <div className="booking-driver-documents__dates">
                <label>
                    {es ? "Fecha de nacimiento" : "Date of birth"}
                    <input type="date" value={dateOfBirth} max={pickupDate || undefined} onChange={(event) => setDateOfBirth(event.target.value)} required />
                </label>
                <label>
                    {es ? "Vencimiento de la identificación" : "Identity document expiration"}
                    <input type="date" value={identityExpiresAt} min={returnDate || pickupDate || undefined} onChange={(event) => setIdentityExpiresAt(event.target.value)} required />
                </label>
                <label>
                    {es ? "Vencimiento de la licencia" : "Driver's license expiration"}
                    <input type="date" value={licenseExpiresAt} min={returnDate || pickupDate || undefined} onChange={(event) => setLicenseExpiresAt(event.target.value)} required />
                </label>
            </div>
            <label className="booking-driver-documents__upload">
                <span>{es ? "Documento combinado (PDF o Word DOCX)" : "Combined document (PDF or Word DOCX)"}</span>
                <input
                    type="file"
                    accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                    onChange={(event) => setDocumentFile(event.target.files?.[0] || null)}
                    required
                />
                <small>{es ? "Máximo 10 MB. Incluye imágenes claras de tu identificación y licencia; ambas caras cuando corresponda. No se aceptan archivos DOC antiguos, DOCM ni enlaces externos." : "Maximum 10 MB. Include clear images of your identity document and license, both sides where applicable. Legacy DOC, DOCM and external links are not accepted."}</small>
                {documentFile && <span className="booking-driver-documents__file" role="status">✓ {documentFile.name} · {(documentFile.size / (1024 * 1024)).toFixed(1)} MB</span>}
            </label>
            <label className="booking-driver-documents__consent">
                <input type="checkbox" checked={documentsConsent} onChange={(event) => setDocumentsConsent(event.target.checked)} required />
                <span>{es ? "Autorizo a FRANKEY a revisar estos documentos exclusivamente para validar los requisitos de mi solicitud de alquiler." : "I authorize FRANKEY to review these documents solely to verify the requirements for my rental request."}</span>
            </label>
        </section>
    );
}

export default DriverDocumentsForm;
