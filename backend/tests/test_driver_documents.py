import io
import zipfile
import unittest
from datetime import date

from cryptography.fernet import Fernet

from app.services.driver_documents import (
    decrypt_document,
    encrypt_document,
    validate_document,
    validate_driver_dates,
)


class DriverDocumentValidationTests(unittest.TestCase):
    def setUp(self):
        self.key = Fernet.generate_key().decode("ascii")

    def test_pdf_is_accepted_and_encrypted_at_rest(self):
        content = b"%PDF-1.7\n1 0 obj<</Type/Catalog>>endobj\n%%EOF"
        metadata = validate_document("california-driver-pack.pdf", "application/pdf", content)
        encrypted = encrypt_document(content, self.key)
        self.assertNotEqual(encrypted, content)
        self.assertEqual(decrypt_document(encrypted, self.key), content)
        self.assertEqual(metadata.content_type, "application/pdf")
        self.assertEqual(metadata.size, len(content))

    def test_docx_container_is_accepted(self):
        stream = io.BytesIO()
        with zipfile.ZipFile(stream, "w", zipfile.ZIP_DEFLATED) as archive:
            archive.writestr("[Content_Types].xml", "<Types/>")
            archive.writestr("word/document.xml", "<document/>")
        metadata = validate_document(
            "driver-documents.docx",
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            stream.getvalue(),
        )
        self.assertEqual(metadata.content_type, "application/vnd.openxmlformats-officedocument.wordprocessingml.document")

    def test_active_pdf_content_is_rejected(self):
        content = b"%PDF-1.7\n/JavaScript (app.alert('x'))\n%%EOF"
        with self.assertRaisesRegex(ValueError, "active content"):
            validate_document("unsafe.pdf", "application/pdf", content)

    def test_legacy_word_and_oversize_files_are_rejected(self):
        with self.assertRaisesRegex(ValueError, "PDF or Word"):
            validate_document("driver.doc", "application/msword", b"not-a-document")
        with self.assertRaisesRegex(ValueError, "10 MB"):
            validate_document("large.pdf", "application/pdf", b"x" * (10 * 1024 * 1024 + 1))

    def test_minimum_age_is_20_on_pickup_date(self):
        self.assertEqual(
            validate_driver_dates(date(2006, 12, 3), date(2027, 1, 1), date(2027, 1, 1), date(2026, 12, 3), 20),
            20,
        )
        with self.assertRaisesRegex(ValueError, "minimum age"):
            validate_driver_dates(date(2006, 12, 4), date(2027, 1, 1), date(2027, 1, 1), date(2026, 12, 3), 20)

    def test_documents_must_remain_valid_through_return(self):
        pickup = date(2026, 12, 3)
        return_date = date(2026, 12, 10)
        with self.assertRaisesRegex(ValueError, "identity document"):
            validate_driver_dates(date(1990, 1, 1), date(2026, 12, 9), date(2027, 1, 1), pickup, 20, return_date)
        with self.assertRaisesRegex(ValueError, "driver's license"):
            validate_driver_dates(date(1990, 1, 1), date(2027, 1, 1), date(2026, 12, 9), pickup, 20, return_date)


if __name__ == "__main__":
    unittest.main()
