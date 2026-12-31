import unittest
from fastapi import HTTPException
from pydantic import ValidationError

from main import (
    AdminLoginPayload,
    AdminRecoveryPayload,
    AdminRecoveryEmailStartPayload,
    AdminRecoveryEmailCompletePayload,
    AdminRecoveryEmailBindStartPayload,
    AdminRecoveryEmailBindCompletePayload,
    admin_recovery_email_code_hash,
    ContactInquiryCreate,
    ContactInquiryStatusPatch,
    ReservationIn,
    MaintenanceCreate,
    MaintenanceStatusPatch,
    ReservationStatusPatch,
    LocationResolvePayload,
    app,
    validate_localized_site_copy,
    hash_admin_secret,
    square_checkout_idempotency_key,
    verify_admin_secret,
    MAX_ADMIN_ACCOUNTS,
    registration_email_code_hash,
)


class AdminCredentialSecurityTests(unittest.TestCase):
    def test_password_hash_is_salted_and_verifiable(self):
        first = hash_admin_secret("A-Strong-Test-Password-2026!")
        second = hash_admin_secret("A-Strong-Test-Password-2026!")

        self.assertNotEqual(first, second, "Each password hash must use a unique salt")
        self.assertTrue(verify_admin_secret("A-Strong-Test-Password-2026!", first))
        self.assertTrue(verify_admin_secret("A-Strong-Test-Password-2026!", second))

    def test_wrong_password_is_rejected(self):
        encoded = hash_admin_secret("A-Strong-Test-Password-2026!")
        self.assertFalse(verify_admin_secret("wrong-password", encoded))

    def test_admin_access_limit_is_five(self):
        self.assertEqual(MAX_ADMIN_ACCOUNTS, 5)

    def test_registration_email_code_hash_is_salted_to_the_firebase_identity(self):
        first = registration_email_code_hash("firebase-user-1", "11" * 16, "123456")
        same = registration_email_code_hash("firebase-user-1", "11" * 16, "123456")
        other_salt = registration_email_code_hash("firebase-user-1", "22" * 16, "123456")
        other_user = registration_email_code_hash("firebase-user-2", "11" * 16, "123456")
        self.assertEqual(first, same)
        self.assertNotEqual(first, other_salt)
        self.assertNotEqual(first, other_user)

    def test_malformed_hash_is_rejected_safely(self):
        for malformed in ("", "pbkdf2_sha256$0$bad$bad", "other$600000$00$00"):
            with self.subTest(malformed=malformed):
                self.assertFalse(verify_admin_secret("anything", malformed))

    def test_admin_recovery_requires_long_password(self):
        with self.assertRaises(ValidationError):
            AdminRecoveryPayload(
                username="operator",
                recovery_code="R" * 40,
                new_password="too-short",
            )

    def test_admin_recovery_email_code_is_bound_to_user_and_salt(self):
        first = admin_recovery_email_code_hash(21, "11" * 16, "123456")
        same = admin_recovery_email_code_hash(21, "11" * 16, "123456")
        other_user = admin_recovery_email_code_hash(22, "11" * 16, "123456")
        other_salt = admin_recovery_email_code_hash(21, "22" * 16, "123456")
        wrong_code = admin_recovery_email_code_hash(21, "11" * 16, "654321")
        self.assertEqual(first, same)
        self.assertNotEqual(first, other_user)
        self.assertNotEqual(first, other_salt)
        self.assertNotEqual(first, wrong_code)

    def test_public_recovery_payload_has_no_email_binding_field(self):
        valid = AdminRecoveryEmailStartPayload(username="operator", recovery_code="R" * 40)
        self.assertEqual(valid.username, "operator")
        self.assertFalse(hasattr(valid, "email"))
        with self.assertRaises(ValidationError):
            AdminRecoveryEmailStartPayload(username="operator", recovery_code="short")

    def test_authenticated_email_binding_payloads_validate_email_and_otp(self):
        self.assertEqual(AdminRecoveryEmailBindStartPayload(email="admin@example.com").email, "admin@example.com")
        with self.assertRaises(ValidationError):
            AdminRecoveryEmailBindStartPayload(email="not-an-email")
        with self.assertRaises(ValidationError):
            AdminRecoveryEmailBindCompletePayload(code="123")
        self.assertEqual(AdminRecoveryEmailBindCompletePayload(code="123456").code, "123456")

    def test_admin_email_recovery_complete_requires_six_digit_code_and_long_password(self):
        with self.assertRaises(ValidationError):
            AdminRecoveryEmailCompletePayload(username="operator", code="123", new_password="This-is-a-strong-password!")
        with self.assertRaises(ValidationError):
            AdminRecoveryEmailCompletePayload(username="operator", code="123456", new_password="short")

    def test_reservation_accepts_google_place_ids_but_rejects_prefixed_or_unsafe_values(self):
        valid = ReservationIn(
            vehicle_id=1,
            pickup_at="2026-12-10T10:00:00",
            return_at="2026-12-12T10:00:00",
            pickup_place_id="ChIJ12345678901234567890",
            return_place_id="ChIJabcdefghij1234567890",
        )
        self.assertEqual(valid.pickup_place_id, "ChIJ12345678901234567890")
        with self.assertRaises(ValidationError):
            ReservationIn(
                vehicle_id=1,
                pickup_at="2026-12-10T10:00:00",
                return_at="2026-12-12T10:00:00",
                pickup_place_id="google:ChIJ1234567890",
            )


    def test_google_places_resolve_accepts_a_session_token_and_rejects_invalid_tokens(self):
        token = "a1b2c3d4e5f60718293a4b5c6d7e8f90"
        payload = LocationResolvePayload(place_id="ChIJ12345678901234567890", session_token=token)
        self.assertEqual(payload.session_token, token)
        without_token = LocationResolvePayload(place_id="ChIJ12345678901234567890")
        self.assertIsNone(without_token.session_token)
        with self.assertRaises(ValidationError):
            LocationResolvePayload(place_id="ChIJ12345678901234567890", session_token="bad token")

    def test_square_checkout_idempotency_is_stable_per_attempt(self):
        first = square_checkout_idempotency_key("RS-ABC123", 1)
        retry = square_checkout_idempotency_key("RS-ABC123", 1)
        next_attempt = square_checkout_idempotency_key("RS-ABC123", 2)

        self.assertEqual(first, retry)
        self.assertNotEqual(first, next_attempt)
        self.assertEqual(len(first), 32)

    def test_public_api_docs_are_disabled(self):
        self.assertIsNone(app.openapi_url)
        self.assertIsNone(app.docs_url)
        self.assertIsNone(app.redoc_url)

    def test_admin_login_validation_rejects_weak_or_invalid_input(self):
        with self.assertRaises(ValidationError):
            AdminLoginPayload(username="bad username", password="A" * 20)
        with self.assertRaises(ValidationError):
            AdminLoginPayload(username="operator", password="short")

    def test_contact_inquiry_validates_content_and_status(self):
        inquiry = ContactInquiryCreate(name="Customer Name", email="customer@example.com", message="Please call me about a rental.")
        self.assertEqual(inquiry.name, "Customer Name")
        self.assertEqual(ContactInquiryStatusPatch(status="RESOLVED").status, "RESOLVED")
        with self.assertRaises(ValidationError):
            ContactInquiryCreate(name="A", message="short")
        with self.assertRaises(ValidationError):
            ContactInquiryStatusPatch(status="DONE")

    def test_maintenance_payload_validates_schedule_and_cancellable_status(self):
        maintenance = MaintenanceCreate(
            vehicle_id=7,
            start_at="2026-12-10T09:00:00",
            end_at="2026-12-10T12:00:00",
            reason="Scheduled service",
        )
        self.assertEqual(maintenance.vehicle_id, 7)
        self.assertEqual(MaintenanceStatusPatch(status="CANCELLED").status, "CANCELLED")
        with self.assertRaises(ValidationError):
            MaintenanceCreate(vehicle_id=0, start_at="2026-12-10T09:00:00", end_at="2026-12-10T12:00:00", reason="ok")
        with self.assertRaises(ValidationError):
            MaintenanceStatusPatch(status="DONE")

    def test_localized_site_copy_allows_supported_languages_and_limits_text(self):
        validated = validate_localized_site_copy({"es": {"aboutTitle": "  Nuestra flota  "}, "en": {"contactTitle": "Contact us"}})
        self.assertEqual(validated["es"]["aboutTitle"], "Nuestra flota")
        self.assertEqual(validated["en"]["contactTitle"], "Contact us")
        with self.assertRaises(HTTPException):
            validate_localized_site_copy({"fr": {"aboutTitle": "Bonjour"}})
        with self.assertRaises(HTTPException):
            validate_localized_site_copy({"es": {"unapprovedField": "No"}})
        with self.assertRaises(HTTPException):
            validate_localized_site_copy({"en": {"heroDescription": "x" * 2001}})

    def test_admin_reservation_status_accepts_supported_values_only(self):
        for status in ("PENDING", "CONFIRMED", "REJECTED", "CANCELLED", "ACTIVE", "COMPLETED"):
            with self.subTest(status=status):
                self.assertEqual(ReservationStatusPatch(status=status).status, status)
        with self.assertRaises(ValidationError):
            ReservationStatusPatch(status="APPROVED")

    def test_reservation_validation_rejects_invalid_vehicle_currency_and_long_notes(self):
        base = {
            "vehicle_id": 1,
            "pickup_at": "2026-11-02T10:00:00",
            "return_at": "2026-11-04T10:00:00",
        }
        with self.assertRaises(ValidationError):
            ReservationIn(**{**base, "vehicle_id": 0})
        with self.assertRaises(ValidationError):
            ReservationIn(**{**base, "currency": "EUR"})
        with self.assertRaises(ValidationError):
            ReservationIn(**{**base, "notes": "x" * 1001})


if __name__ == "__main__":
    unittest.main()
