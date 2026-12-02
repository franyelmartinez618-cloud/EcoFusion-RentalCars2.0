"""Secure intake helpers for customer driver-document review.

The original PDF/DOCX is never stored in plaintext. A private Fernet key must be
provisioned in the backend environment before accepting documents.
"""
from __future__ import annotations

import io
import re
import zipfile
from datetime import date
from pathlib import PurePath
from typing import NamedTuple

from cryptography.fernet import Fernet, InvalidToken


MAX_DRIVER_DOCUMENT_BYTES = 10 * 1024 * 1024
ALLOWED_DOCUMENTS = {
    ".pdf": "application/pdf",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
}


class DocumentMetadata(NamedTuple):
    filename: str
    content_type: str
    size: int
    sha256: str


def _cipher_from_key(key: str | None = None) -> Fernet:
    import os

    value = (key or os.getenv("DRIVER_DOCUMENT_FERNET_KEY", "")).strip()
    if not value:
        raise RuntimeError("Driver document encryption is not configured.")
    try:
        return Fernet(value.encode("ascii"))
    except (ValueError, UnicodeError) as exc:
        raise RuntimeError("Driver document encryption key is invalid.") from exc


def encrypt_document(data: bytes, key: str | None = None) -> bytes:
    if not data or len(data) > MAX_DRIVER_DOCUMENT_BYTES:
        raise ValueError("The uploaded document size is invalid.")
    return _cipher_from_key(key).encrypt(data)


def decrypt_document(token: bytes, key: str | None = None) -> bytes:
    try:
        return _cipher_from_key(key).decrypt(token)
    except InvalidToken as exc:
        raise ValueError("The stored document could not be decrypted.") from exc


def _safe_filename(filename: str) -> str:
    value = PurePath(str(filename or "")).name.replace("\\", "_")
    value = re.sub(r"[^A-Za-z0-9._-]", "_", value)[:120]
    if not value or value in {".", ".."}:
        raise ValueError("Choose a valid PDF or Word document.")
    return value


def validate_document(filename: str, content_type: str, data: bytes) -> DocumentMetadata:
    """Validate file container/signature, reject active content, and return safe metadata."""
    if not data or len(data) > MAX_DRIVER_DOCUMENT_BYTES:
        raise ValueError("The document must be no larger than 10 MB.")

    safe_name = _safe_filename(filename)
    extension = PurePath(safe_name).suffix.lower()
    expected_type = ALLOWED_DOCUMENTS.get(extension)
    if not expected_type:
        raise ValueError("Upload one PDF or Word (.docx) file containing both documents.")
    supplied_type = (content_type or "").split(";", 1)[0].strip().lower()
    if supplied_type and supplied_type not in {expected_type, "application/octet-stream"}:
        raise ValueError("The file format does not match its extension.")

    if extension == ".pdf":
        if not data.startswith(b"%PDF-") or b"%%EOF" not in data[-2048:]:
            raise ValueError("The PDF file is incomplete or invalid.")
        # Block common active PDF features. This is a hardening check, not an AV scan.
        active_pdf_pattern = re.compile(
            rb"/(?:JavaScript|JS|Launch|EmbeddedFile|OpenAction|AA|RichMedia|SubmitForm|ImportData)\b",
            re.IGNORECASE,
        )
        if active_pdf_pattern.search(data):
            raise ValueError("This PDF contains active content and cannot be uploaded.")
    else:
        try:
            with zipfile.ZipFile(io.BytesIO(data)) as archive:
                names = archive.namelist()
                if (
                    len(names) > 500
                    or "[Content_Types].xml" not in names
                    or "word/document.xml" not in names
                    or any(name.lower().endswith("vbaproject.bin") for name in names)
                ):
                    raise ValueError("The Word document is not a supported DOCX file.")
                total_uncompressed = sum(item.file_size for item in archive.infolist())
                if total_uncompressed > 30 * 1024 * 1024 or archive.testzip() is not None:
                    raise ValueError("The Word document is damaged or exceeds the allowed size.")
                for name in names:
                    if name.endswith(".rels") and b'TargetMode="External"' in archive.read(name):
                        raise ValueError("Word documents with external links are not accepted.")
        except (zipfile.BadZipFile, OSError) as exc:
            raise ValueError("The Word document is damaged or invalid.") from exc

    import hashlib

    return DocumentMetadata(
        filename=safe_name,
        content_type=expected_type,
        size=len(data),
        sha256=hashlib.sha256(data).hexdigest(),
    )


def validate_driver_dates(
    date_of_birth: date,
    identity_expires_at: date,
    license_expires_at: date,
    pickup_date: date,
    minimum_age: int = 20,
    rental_end_date: date | None = None,
) -> int:
    """Return age at pickup and require both documents to remain valid through return."""
    if date_of_birth >= pickup_date:
        raise ValueError("Enter a valid date of birth.")
    valid_through = rental_end_date or pickup_date
    if valid_through < pickup_date:
        raise ValueError("The return date cannot be before pickup.")
    if identity_expires_at < valid_through:
        raise ValueError("The identity document must remain valid through the rental return date.")
    if license_expires_at < valid_through:
        raise ValueError("The driver's license must remain valid through the rental return date.")

    age = pickup_date.year - date_of_birth.year
    if (pickup_date.month, pickup_date.day) < (date_of_birth.month, date_of_birth.day):
        age -= 1
    if age < minimum_age:
        raise ValueError(f"The minimum age to rent is {minimum_age} years on the pickup date.")
    return age
