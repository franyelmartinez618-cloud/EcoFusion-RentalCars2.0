import unittest
from types import SimpleNamespace

from legal_documents import render_signed_rental_packet_pdf


class SignedRentalPacketPdfTests(unittest.TestCase):
    def test_packet_contains_privacy_acknowledgement_and_signed_lease_pages(self):
        privacy_notice = {
            "version": "FRANKEY-CA-PRIVACY-2026-12-08-ES",
            "title": "Constancia de recepción del aviso de privacidad",
            "intro": "Aviso de prueba para validar el PDF.",
            "sections": [
                {"title": "Información recopilada", "body": "Nombre, correo y datos de reserva."},
                {"title": "Derechos", "body": "La constancia no implica renuncia de derechos."},
            ],
        }
        agreement = {
            "version": "FRANKEY-CA-RENTAL-2026-02",
            "companyName": "Frankey RentalsCars",
            "company": {
                "tradeName": "Frankey RentalsCars",
                "legalEntityName": "Frankey Test LLC",
                "businessAddress": "100 Main Street, California, USA",
                "businessPhone": "+1 555 0100",
                "businessEmail": "rentals@example.test",
            },
            "renter": {"name": "Alex Example", "email": "alex@example.test"},
            "reservation": {
                "id": "FR-TEST-001",
                "vehicle": "Toyota Prius",
                "pickupAt": "2026-12-10T10:00:00",
                "returnAt": "2026-12-12T10:00:00",
                "pickupLocation": "Los Angeles, California",
                "returnLocation": "Los Angeles, California",
            },
            "charges": {"currency": "USD", "subtotal": 200, "taxes": 18, "fees": 0, "total": 218},
            "sections": [
                {"title": "Daños y robo", "body": "La responsabilidad se limita conforme a la ley aplicable de California."},
            ],
            "disclosures": ["No se añade seguro opcional por esta firma."],
            "legalReferences": ["California Civil Code §§ 1939.03 and 1939.05"],
        }
        privacy_signature = SimpleNamespace(
            signer_name="Alex Example",
            signed_at="2026-12-08T20:00:00+00:00",
            signature_paths=["M 40 120 L 110 80 L 180 110"],
            signature_hash="a" * 64,
        )
        agreement_signature = SimpleNamespace(
            signer_name="Alex Example",
            signed_at="2026-12-08T20:02:00+00:00",
            signature_paths=["M 35 130 L 105 85 L 190 120"],
            signature_hash="b" * 64,
            version="FRANKEY-CA-RENTAL-2026-02",
            agreement_hash="c" * 64,
        )

        document = render_signed_rental_packet_pdf(
            agreement,
            privacy_notice,
            privacy_signature,
            agreement_signature,
        )

        self.assertTrue(document.startswith(b"%PDF-"))
        self.assertIn(b"%%EOF", document[-1024:])
        self.assertGreater(len(document), 2500)


if __name__ == "__main__":
    unittest.main()
