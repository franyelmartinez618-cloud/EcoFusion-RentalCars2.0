"""Render auditable, signed rental-document packets for Frankey RentalsCars."""
from __future__ import annotations

import re
from html import escape
from io import BytesIO
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import LETTER
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import Flowable, PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle


def _safe_paragraph(value: object) -> str:
    text = escape(str(value or ""))
    return text.replace("\n", "<br/>")


class _SignatureFlowable(Flowable):
    def __init__(self, label: str, signer: str, signed_at: str, paths: list[str], digest: str):
        super().__init__()
        self.label = label
        self.signer = signer
        self.signed_at = signed_at
        self.paths = paths or []
        self.digest = digest
        self.width = 7.0 * inch
        self.height = 94

    def draw(self):
        c = self.canv
        c.setStrokeColor(colors.HexColor("#CBD5D0"))
        c.roundRect(0, 0, self.width, self.height, 7, stroke=1, fill=0)
        c.setFillColor(colors.HexColor("#52615A"))
        c.setFont("Helvetica-Bold", 8)
        c.drawString(12, self.height - 16, self.label[:100])
        c.setStrokeColor(colors.HexColor("#1F3B30"))
        c.setLineWidth(1.35)
        for raw in self.paths[:20]:
            path = c.beginPath()
            started = False
            for command, x_text, y_text in re.findall(r"([ML])\s*([0-9.]+)\s+([0-9.]+)", str(raw)):
                x = max(0.0, min(600.0, float(x_text))) / 600.0 * (self.width - 28) + 14
                y = self.height - 42 - (max(0.0, min(200.0, float(y_text))) / 200.0 * 30)
                if command == "M" or not started:
                    path.moveTo(x, y)
                    started = True
                else:
                    path.lineTo(x, y)
            c.drawPath(path, stroke=1, fill=0)
        c.setFillColor(colors.HexColor("#17231D"))
        c.setFont("Helvetica-Bold", 9)
        c.drawString(12, 23, ("Firmante: " if "privacy" in self.label.lower() or "privacidad" in self.label.lower() else "Signed by: ") + self.signer[:100])
        c.setFont("Helvetica", 7)
        c.setFillColor(colors.HexColor("#52615A"))
        c.drawString(12, 11, f"Fecha: {self.signed_at}  |  SHA-256 de la firma: {self.digest[:24]}...")


def render_signed_rental_packet_pdf(
    agreement: dict,
    privacy_notice: dict,
    privacy_acknowledgement: object,
    rental_agreement: object,
) -> bytes:
    """Return one customer-ready PDF containing the privacy notice and signed lease."""
    buffer = BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=LETTER,
        rightMargin=0.66 * inch,
        leftMargin=0.66 * inch,
        topMargin=0.62 * inch,
        bottomMargin=0.62 * inch,
        title="Frankey RentalsCars - Signed Rental Agreement",
        author="Frankey RentalsCars",
        subject="Signed rental agreement and privacy notice acknowledgement",
    )
    styles = getSampleStyleSheet()
    styles.add(ParagraphStyle(name="FrankeyTitle", parent=styles["Title"], fontName="Helvetica-Bold", fontSize=19, leading=23, textColor=colors.HexColor("#18392C"), alignment=TA_CENTER, spaceAfter=5))
    styles.add(ParagraphStyle(name="FrankeySub", parent=styles["Normal"], fontName="Helvetica", fontSize=8, leading=11, textColor=colors.HexColor("#68756E"), alignment=TA_CENTER, spaceAfter=16))
    styles.add(ParagraphStyle(name="FrankeyH1", parent=styles["Heading1"], fontName="Helvetica-Bold", fontSize=13, leading=16, textColor=colors.HexColor("#18392C"), spaceBefore=10, spaceAfter=7))
    styles.add(ParagraphStyle(name="FrankeyH2", parent=styles["Heading2"], fontName="Helvetica-Bold", fontSize=9, leading=12, textColor=colors.HexColor("#18392C"), spaceBefore=8, spaceAfter=3))
    styles.add(ParagraphStyle(name="FrankeyBody", parent=styles["BodyText"], fontName="Helvetica", fontSize=8, leading=11.2, textColor=colors.HexColor("#27342D"), spaceAfter=5))
    styles.add(ParagraphStyle(name="FrankeySmall", parent=styles["BodyText"], fontName="Helvetica", fontSize=7, leading=9, textColor=colors.HexColor("#68756E"), spaceAfter=3))
    story = []

    company = agreement.get("company") or {}
    reservation = agreement.get("reservation") or {}
    renter = agreement.get("renter") or {}
    charges = agreement.get("charges") or {}
    currency = str(charges.get("currency") or "USD")
    story.extend([
        Paragraph("FRANKEY RENTALSCARS", styles["FrankeyTitle"]),
        Paragraph("DOCUMENTOS DE ALQUILER · COPIA ELECTRÓNICA FIRMADA", styles["FrankeySub"]),
        Paragraph("Identificación del arrendador", styles["FrankeyH1"]),
        Paragraph(_safe_paragraph(company.get("legalEntityName") or "Razón social pendiente de configuración"), styles["FrankeyBody"]),
        Paragraph(_safe_paragraph(company.get("tradeName") or agreement.get("companyName") or "Frankey RentalsCars"), styles["FrankeyBody"]),
        Paragraph(_safe_paragraph(company.get("businessAddress") or "Domicilio comercial pendiente de configurar"), styles["FrankeyBody"]),
        *([Paragraph(_safe_paragraph("Teléfono: " + str(company.get("businessPhone"))), styles["FrankeyBody"])] if company.get("businessPhone") else []),
        *([Paragraph(_safe_paragraph("Correo: " + str(company.get("businessEmail"))), styles["FrankeyBody"])] if company.get("businessEmail") else []),
        *([Paragraph(_safe_paragraph("Licencia comercial: " + str(company.get("businessLicenseNumber"))), styles["FrankeyBody"])] if company.get("businessLicenseNumber") else []),
        Paragraph("RESUMEN DE LA RESERVA", styles["FrankeyH1"]),
    ])
    rows = [
        ["Reserva", str(reservation.get("id") or "—")],
        ["Cliente", str(renter.get("name") or "—")],
        ["Correo", str(renter.get("email") or "—")],
        ["Vehículo", str(reservation.get("vehicle") or "—")],
        ["Recogida", str(reservation.get("pickupAt") or "—")],
        ["Devolución", str(reservation.get("returnAt") or "—")],
        ["Lugar de recogida", str(reservation.get("pickupLocation") or "—")],
        ["Lugar de devolución", str(reservation.get("returnLocation") or "—")],
        ["Subtotal", f'{float(charges.get("subtotal") or 0):.2f} {currency}'],
        ["Impuestos", f'{float(charges.get("taxes") or 0):.2f} {currency}'],
        ["Cargos identificados", f'{float(charges.get("fees") or 0):.2f} {currency}'],
        ["TOTAL", f'{float(charges.get("total") or 0):.2f} {currency}'],
    ]
    table = Table([[Paragraph(_safe_paragraph(a), styles["FrankeySmall"]), Paragraph(_safe_paragraph(b), styles["FrankeySmall"])] for a, b in rows], colWidths=[1.55 * inch, 5.0 * inch])
    table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#F5F7F5")),
        ("TEXTCOLOR", (0, 0), (0, -1), colors.HexColor("#52615A")),
        ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
        ("LINEBELOW", (0, 0), (-1, -1), 0.35, colors.HexColor("#DDE5DF")),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 8),
        ("RIGHTPADDING", (0, 0), (-1, -1), 8),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
    ]))
    story.extend([table, Spacer(1, 10), Paragraph("AVISO DE PRIVACIDAD · CONSTANCIA DE RECEPCIÓN", styles["FrankeyH1"])])
    story.append(Paragraph(_safe_paragraph(privacy_notice.get("intro") or ""), styles["FrankeyBody"]))
    for section in privacy_notice.get("sections") or []:
        story.append(Paragraph(_safe_paragraph(section.get("title") or ""), styles["FrankeyH2"]))
        story.append(Paragraph(_safe_paragraph(section.get("body") or ""), styles["FrankeyBody"]))
    story.extend([
        Paragraph("La firma de esta constancia acredita la recepción y oportunidad de leer el aviso. No constituye una renuncia a derechos de privacidad, no autoriza marketing y no sustituye cualquier consentimiento específico que la ley exija.", styles["FrankeySmall"]),
        _SignatureFlowable(
            "Firma de recepción del aviso de privacidad",
            str(getattr(privacy_acknowledgement, "signer_name", "") or ""),
            str(getattr(privacy_acknowledgement, "signed_at", "") or ""),
            getattr(privacy_acknowledgement, "signature_paths", []) or [],
            str(getattr(privacy_acknowledgement, "signature_hash", "") or ""),
        ),
        PageBreak(),
        Paragraph("CONTRATO DE ALQUILER DE VEHÍCULO", styles["FrankeyTitle"]),
        Paragraph("TÉRMINOS DE ESTA RESERVA Y CONDICIONES APLICABLES EN CALIFORNIA", styles["FrankeySub"]),
    ])
    for section in agreement.get("sections") or []:
        story.append(Paragraph(_safe_paragraph(section.get("title") or ""), styles["FrankeyH2"]))
        story.append(Paragraph(_safe_paragraph(section.get("body") or ""), styles["FrankeyBody"]))
    if agreement.get("additionalPolicy"):
        story.extend([
            Paragraph("Condiciones particulares del arrendador", styles["FrankeyH2"]),
            Paragraph(_safe_paragraph(agreement["additionalPolicy"]), styles["FrankeyBody"]),
        ])
    for item in agreement.get("disclosures") or []:
        story.append(Paragraph("• " + _safe_paragraph(item), styles["FrankeyBody"]))
    story.extend([
        Paragraph("REFERENCIAS LEGALES CITADAS", styles["FrankeyH1"]),
    ])
    for reference in agreement.get("legalReferences") or []:
        story.append(Paragraph("• " + _safe_paragraph(reference), styles["FrankeySmall"]))
    story.extend([
        Spacer(1, 9),
        _SignatureFlowable(
            "Firma electrónica del contrato de alquiler",
            str(getattr(rental_agreement, "signer_name", "") or ""),
            str(getattr(rental_agreement, "signed_at", "") or ""),
            getattr(rental_agreement, "signature_paths", []) or [],
            str(getattr(rental_agreement, "signature_hash", "") or ""),
        ),
        Spacer(1, 8),
        Paragraph(
            "Registro de auditoría: versión " + _safe_paragraph(getattr(rental_agreement, "version", ""))
            + " · SHA-256 del contrato " + _safe_paragraph(getattr(rental_agreement, "agreement_hash", ""))
            + " · Aviso de privacidad " + _safe_paragraph(privacy_notice.get("version") or ""),
            styles["FrankeySmall"],
        ),
        Paragraph(
            "Este documento refleja los datos y condiciones que se presentaron al firmante. Las referencias legales se incluyen para orientar la lectura y no sustituyen la revisión de un abogado autorizado en California.",
            styles["FrankeySmall"],
        ),
    ])

    story.extend([
        PageBreak(),
        Paragraph("ANEXO DE ENTREGA DEL VEHÍCULO · EQUIPO OBLIGATORIO", styles["FrankeyTitle"]),
        Paragraph("COMPLETAR EN LA ENTREGA FÍSICA, ANTES DE ENTREGAR LAS LLAVES", styles["FrankeySub"]),
        Paragraph(
            "California Vehicle Code § 24010 exige que el vehículo sea mecánicamente seguro y que el equipo necesario para circular se proporcione u ofrezca. Este anexo debe completarse en el momento de la entrega, junto con el arrendatario. La firma electrónica anterior del contrato no sustituye este registro de entrega.",
            styles["FrankeyBody"],
        ),
        Paragraph("Reserva: " + _safe_paragraph(reservation.get("id") or "—") + " · Vehículo: " + _safe_paragraph(reservation.get("vehicle") or "—"), styles["FrankeyBody"]),
        Paragraph("Fecha y hora real de entrega: ___________________________________________________________", styles["FrankeyBody"]),
        Paragraph("Lugar de entrega: ______________________________________________________________________", styles["FrankeyBody"]),
        Paragraph("Empleado que entrega el vehículo: _______________________________________________________", styles["FrankeyBody"]),
        Paragraph("1. Equipo obligatorio proporcionado u ofrecido al arrendatario (describir cada elemento):", styles["FrankeyH2"]),
        Paragraph("____________________________________________________________________________________", styles["FrankeyBody"]),
        Paragraph("____________________________________________________________________________________", styles["FrankeyBody"]),
        Paragraph("____________________________________________________________________________________", styles["FrankeyBody"]),
        Paragraph("2. Equipo obligatorio que el arrendatario rechazó (identificar cada elemento; escribir NINGUNO si no hubo rechazo):", styles["FrankeyH2"]),
        Paragraph("____________________________________________________________________________________", styles["FrankeyBody"]),
        Paragraph("____________________________________________________________________________________", styles["FrankeyBody"]),
        Paragraph("____________________________________________________________________________________", styles["FrankeyBody"]),
        Paragraph(
            "El empleado confirma que ofreció o proporcionó el equipo descrito y el arrendatario confirma que revisó esta declaración. No se debe marcar o firmar este anexo por anticipado ni completar hechos que no ocurrieron.",
            styles["FrankeySmall"],
        ),
        Spacer(1, 14),
        Paragraph("Firma del arrendatario en la entrega: __________________________________  Fecha/hora: __________________", styles["FrankeyBody"]),
        Paragraph("Firma del empleado: _________________________________________________  Fecha/hora: __________________", styles["FrankeyBody"]),
        Spacer(1, 10),
        Paragraph(
            "Este anexo debe completarse, entregarse al arrendatario y conservarse junto con el contrato. Si no hubo equipo obligatorio rechazado, escriba expresamente NINGUNO. No deje el apartado ambiguo o en blanco.",
            styles["FrankeySmall"],
        ),
    ])

    def footer(canvas, document):
        canvas.saveState()
        canvas.setStrokeColor(colors.HexColor("#DDE5DF"))
        canvas.line(0.66 * inch, 0.48 * inch, 7.84 * inch, 0.48 * inch)
        canvas.setFont("Helvetica", 7)
        canvas.setFillColor(colors.HexColor("#68756E"))
        canvas.drawString(0.66 * inch, 0.31 * inch, "Frankey RentalsCars · Copia electrónica del cliente")
        canvas.drawRightString(7.84 * inch, 0.31 * inch, f"Página {document.page}")
        canvas.restoreState()

    doc.build(story, onFirstPage=footer, onLaterPages=footer)
    return buffer.getvalue()
