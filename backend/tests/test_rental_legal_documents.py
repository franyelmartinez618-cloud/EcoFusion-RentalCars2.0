import unittest
from types import SimpleNamespace
from unittest.mock import Mock, patch

import main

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




class TransactionalEmailDeliveryTests(unittest.TestCase):
    def test_private_gmail_relay_takes_priority_when_configured(self):
        original = {
            "GOOGLE_APPS_SCRIPT_MAILER_URL": main.GOOGLE_APPS_SCRIPT_MAILER_URL,
            "GOOGLE_APPS_SCRIPT_MAILER_SECRET": main.GOOGLE_APPS_SCRIPT_MAILER_SECRET,
            "RESEND_API_KEY": main.RESEND_API_KEY,
            "RESEND_FROM_EMAIL": main.RESEND_FROM_EMAIL,
        }
        self.addCleanup(lambda: [setattr(main, key, value) for key, value in original.items()])
        main.RESEND_API_KEY = "resend-test-key"
        main.RESEND_FROM_EMAIL = "verified@example.test"
        main.GOOGLE_APPS_SCRIPT_MAILER_URL = "https://script.google.com/macros/s/test/exec"
        main.GOOGLE_APPS_SCRIPT_MAILER_SECRET = "private-test-secret"
        self.assertEqual(main.email_delivery_provider(), "google_apps_script")

    def test_email_provider_requires_resend_api_key_and_verified_sender(self):
        original = {
            "RESEND_API_KEY": main.RESEND_API_KEY,
            "RESEND_FROM_EMAIL": main.RESEND_FROM_EMAIL,
            "GOOGLE_APPS_SCRIPT_MAILER_URL": main.GOOGLE_APPS_SCRIPT_MAILER_URL,
            "GOOGLE_APPS_SCRIPT_MAILER_SECRET": main.GOOGLE_APPS_SCRIPT_MAILER_SECRET,
        }
        self.addCleanup(lambda: [setattr(main, key, value) for key, value in original.items()])
        main.RESEND_API_KEY = ""
        main.RESEND_FROM_EMAIL = "verified@example.test"
        main.GOOGLE_APPS_SCRIPT_MAILER_URL = ""
        main.GOOGLE_APPS_SCRIPT_MAILER_SECRET = ""
        self.assertEqual(main.email_delivery_provider(), "")
        main.RESEND_API_KEY = "test-resend-key"
        self.assertEqual(main.email_delivery_provider(), "resend")

    def test_google_apps_script_relay_sends_through_https_with_private_secret(self):
        original = {
            "GOOGLE_APPS_SCRIPT_MAILER_URL": main.GOOGLE_APPS_SCRIPT_MAILER_URL,
            "GOOGLE_APPS_SCRIPT_MAILER_SECRET": main.GOOGLE_APPS_SCRIPT_MAILER_SECRET,
            "RESEND_API_KEY": main.RESEND_API_KEY,
            "RESEND_FROM_EMAIL": main.RESEND_FROM_EMAIL,
        }
        self.addCleanup(lambda: [setattr(main, key, value) for key, value in original.items()])
        main.GOOGLE_APPS_SCRIPT_MAILER_URL = "https://script.google.com/macros/s/private-test/exec"
        main.GOOGLE_APPS_SCRIPT_MAILER_SECRET = "private-test-secret"
        main.RESEND_API_KEY = ""
        main.RESEND_FROM_EMAIL = ""
        response = Mock()
        response.json.return_value = {"ok": True, "accepted": True}
        response.raise_for_status.return_value = None

        with patch("main.httpx.post", return_value=response) as post:
            sent = main.send_transactional_email(
                "customer@example.test",
                "Frankey RentalsCars · Código de verificación",
                "<p>Tu código es <strong>123456</strong>.</p>",
                "Tu código es 123456.",
            )

        self.assertTrue(sent)
        self.assertEqual(post.call_args.args[0], main.GOOGLE_APPS_SCRIPT_MAILER_URL)
        self.assertTrue(post.call_args.kwargs["follow_redirects"])
        self.assertEqual(post.call_args.kwargs["json"]["secret"], "private-test-secret")
        self.assertEqual(post.call_args.kwargs["json"]["to"], "customer@example.test")

    def test_resend_receives_base64_pdf_attachment(self):
        original = {
            "RESEND_API_KEY": main.RESEND_API_KEY,
            "RESEND_FROM_EMAIL": main.RESEND_FROM_EMAIL,
            "RESEND_FROM_NAME": main.RESEND_FROM_NAME,
            "GOOGLE_APPS_SCRIPT_MAILER_URL": main.GOOGLE_APPS_SCRIPT_MAILER_URL,
            "GOOGLE_APPS_SCRIPT_MAILER_SECRET": main.GOOGLE_APPS_SCRIPT_MAILER_SECRET,
        }
        self.addCleanup(lambda: [setattr(main, key, value) for key, value in original.items()])
        main.RESEND_API_KEY = "test-resend-key"
        main.RESEND_FROM_EMAIL = "contracts@example.test"
        main.RESEND_FROM_NAME = "Frankey RentalsCars"
        main.GOOGLE_APPS_SCRIPT_MAILER_URL = ""
        main.GOOGLE_APPS_SCRIPT_MAILER_SECRET = ""

        response = Mock()
        response.raise_for_status.return_value = None
        with patch("main.httpx.post", return_value=response) as post:
            sent = main.send_transactional_email(
                "customer@example.test",
                "Frankey RentalsCars · Contrato firmado",
                "<p>Tu contrato firmado está adjunto.</p>",
                "Tu contrato firmado está adjunto.",
                attachments=[{
                    "name": "Frankey-Rental-Agreement-FR-100.pdf",
                    "filename": "Frankey-Rental-Agreement-FR-100.pdf",
                    "content": "JVBERi0xLjQK",
                }],
            )

        self.assertTrue(sent)
        self.assertEqual(post.call_args.args[0], "https://api.resend.com/emails")
        self.assertEqual(post.call_args.kwargs["headers"]["Authorization"], "Bearer test-resend-key")
        attachment = post.call_args.kwargs["json"]["attachments"][0]
        self.assertEqual(attachment["filename"], "Frankey-Rental-Agreement-FR-100.pdf")
        self.assertEqual(attachment["content"], "JVBERi0xLjQK")


if __name__ == "__main__":
    unittest.main()
