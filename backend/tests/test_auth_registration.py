import unittest
from datetime import date
from types import SimpleNamespace
from unittest.mock import Mock, patch

import main
from main import (
    Customer,
    UserConsent,
    PRIVACY_VERSION,
    TERMS_VERSION,
    REQUIRE_IDENTITY_FOR_REGISTRATION,
    PERSONA_IDENTITY_EVENT_STATUS,
    _user_registration_state,
    customer_age_on,
    user_contact_is_verified,
)


class FakeQuery:
    def __init__(self, value):
        self.value = value

    def filter_by(self, **_kwargs):
        return self

    def first(self):
        return self.value


class FakeSession:
    def __init__(self, *, customer=None, consent=None):
        self.values = {
            Customer: customer,
            UserConsent: consent,
        }

    def query(self, model):
        return FakeQuery(self.values[model])


def make_user(*, provider="password", email="customer@example.com", name="Jane Customer", phone="+14155552671", phone_verified=True, contact_verified=False):
    return SimpleNamespace(
        id=42,
        name=name,
        email=email,
        phone=phone,
        phone_verified=phone_verified,
        contact_verified=contact_verified,
        contact_verification_method="email" if contact_verified else "",
        provider=provider,
        identity_status="verified" if REQUIRE_IDENTITY_FOR_REGISTRATION else "not_started",
    )


def make_customer(status="ACTIVE", date_of_birth=date(2000, 4, 10)):
    return Customer(user_id=42, status=status, date_of_birth=date_of_birth)


def make_consent():
    return UserConsent(
        user_id=42,
        privacy_version=PRIVACY_VERSION,
        terms_version=TERMS_VERSION,
        marketing_opt_in=False,
    )


class CustomerRegistrationStateTests(unittest.TestCase):
    def test_account_without_customer_record_is_not_registered(self):
        user = make_user()
        customer, consent, privacy_required, profile_required, status = _user_registration_state(
            FakeSession(), user
        )

        self.assertIsNone(customer)
        self.assertIsNone(consent)
        self.assertTrue(privacy_required)
        self.assertTrue(profile_required)
        self.assertEqual(status, "registration_required")

    def test_phone_only_customer_can_be_ready_after_phone_and_consent(self):
        user = make_user(provider="phone", email="")
        customer, consent, privacy_required, profile_required, status = _user_registration_state(
            FakeSession(customer=make_customer(), consent=make_consent()), user
        )

        self.assertIsNotNone(customer)
        self.assertIsNotNone(consent)
        self.assertFalse(privacy_required)
        self.assertFalse(profile_required)
        self.assertEqual(status, "active")

    def test_password_customer_without_email_remains_incomplete(self):
        user = make_user(provider="password", email="")
        _, _, _, profile_required, status = _user_registration_state(
            FakeSession(customer=make_customer(), consent=make_consent()), user
        )

        self.assertTrue(profile_required)
        self.assertEqual(status, "profile_required")

    def test_customer_with_unverified_phone_cannot_be_active(self):
        user = make_user(phone_verified=False)
        _, _, _, profile_required, status = _user_registration_state(
            FakeSession(customer=make_customer(), consent=make_consent()), user
        )

        self.assertFalse(profile_required)
        self.assertEqual(status, "phone_verification_required")



    def test_customer_without_birth_date_must_complete_the_rental_profile(self):
        user = make_user()
        _, _, _, profile_required, status = _user_registration_state(
            FakeSession(customer=make_customer(date_of_birth=None), consent=make_consent()), user
        )
        self.assertTrue(profile_required)
        self.assertEqual(status, "profile_required")

    def test_minimum_age_is_calculated_on_the_actual_birthday(self):
        self.assertEqual(customer_age_on(date(2006, 12, 6), date(2026, 12, 5)), 19)
        self.assertEqual(customer_age_on(date(2006, 12, 5), date(2026, 12, 5)), 20)
        self.assertIsNone(customer_age_on(date(2027, 1, 1), date(2026, 12, 5)))

    def test_california_local_calendar_date_is_used_by_default(self):
        with patch.object(main, "california_today", return_value=date(2026, 12, 5)):
            self.assertEqual(customer_age_on(date(2006, 12, 5)), 20)
            self.assertEqual(customer_age_on(date(2006, 12, 6)), 19)
    def test_revoked_firebase_token_does_not_fall_back_to_jwt_only_validation(self):
        firebase_auth_stub = SimpleNamespace(
            verify_id_token=Mock(side_effect=ValueError("Firebase token revoked"))
        )
        firebase_admin_stub = SimpleNamespace(_apps=[object()])

        with patch.object(main, "firebase_auth", firebase_auth_stub), \
             patch.object(main, "firebase_admin", firebase_admin_stub), \
             patch.object(main._firebase_jwk_client, "get_signing_key_from_jwt") as jwks:
            with self.assertRaisesRegex(ValueError, "revoked"):
                main.verify_firebase_id_token("revoked-token")

            jwks.assert_not_called()

    def test_persona_submission_is_not_identity_approval(self):
        self.assertEqual(PERSONA_IDENTITY_EVENT_STATUS["inquiry.completed"], "pending")
        self.assertEqual(PERSONA_IDENTITY_EVENT_STATUS["inquiry.approved"], "verified")
        self.assertNotEqual(PERSONA_IDENTITY_EVENT_STATUS["inquiry.completed"], "verified")

    def test_email_contact_verification_is_accepted_without_phone_claim(self):
        user = make_user(phone_verified=False, contact_verified=True)

        self.assertTrue(user_contact_is_verified(user))
        self.assertFalse(user.phone_verified)

    def test_email_verified_contact_can_be_active_without_claiming_phone_verification(self):
        user = make_user(phone_verified=False, contact_verified=True)
        _, _, privacy_required, profile_required, status = _user_registration_state(
            FakeSession(customer=make_customer(), consent=make_consent()), user
        )

        self.assertFalse(privacy_required)
        self.assertFalse(profile_required)
        self.assertFalse(user.phone_verified)
        self.assertEqual(status, "active")



if __name__ == "__main__":
    unittest.main()
