import unittest
from unittest.mock import patch

from pydantic import ValidationError

from sqlalchemy import create_engine, inspect, text

from main import (
    api_requires_edge_key,
    identity_documents_are_complete,
    ensure_contact_verification_columns,
    ensure_reservation_location_columns,
    ensure_location_search_columns,
    normalize_california_search,
    persona_one_time_link,
    persona_inquiry_id_from_event,
    encode_census_address_token,
    decode_census_address_token,
    LocationResolvePayload,
    reservation_location_label,
)


class ProductionMigrationTests(unittest.TestCase):
    def test_contact_columns_are_added_and_existing_verified_phone_is_preserved(self):
        engine = create_engine("sqlite://")
        try:
            with engine.begin() as connection:
                connection.execute(text(
                    "CREATE TABLE users (id INTEGER PRIMARY KEY, phone_verified BOOLEAN NOT NULL DEFAULT 0)"
                ))
                connection.execute(text(
                    "INSERT INTO users (id, phone_verified) VALUES (1, 1)"
                ))

            ensure_contact_verification_columns(engine)
            ensure_contact_verification_columns(engine)

            columns = {item["name"] for item in inspect(engine).get_columns("users")}
            self.assertIn("phone_verified", columns)
            self.assertIn("contact_verified", columns)
            self.assertIn("contact_verification_method", columns)
            with engine.connect() as connection:
                row = connection.execute(text(
                    "SELECT phone_verified, contact_verified, contact_verification_method FROM users WHERE id = 1"
                )).one()
            self.assertEqual(bool(row.phone_verified), True)
            self.assertEqual(bool(row.contact_verified), True)
        finally:
            engine.dispose()

    def test_location_search_columns_are_added_without_removing_existing_locations(self):
        engine = create_engine("sqlite://")
        try:
            with engine.begin() as connection:
                connection.execute(text(
                    "CREATE TABLE locations (id INTEGER PRIMARY KEY, code VARCHAR(40) NOT NULL, name VARCHAR(120) NOT NULL)"
                ))
                connection.execute(text(
                    "INSERT INTO locations (id, code, name) VALUES (1, 'CA-COUNTY-LOS-ANGELES', 'Old Los Angeles entry')"
                ))

            ensure_location_search_columns(engine)
            ensure_location_search_columns(engine)

            columns = {item["name"] for item in inspect(engine).get_columns("locations")}
            self.assertIn("category", columns)
            self.assertIn("keywords", columns)
            with engine.connect() as connection:
                row = connection.execute(text(
                    "SELECT code, name, category, keywords FROM locations WHERE id = 1"
                )).one()
            self.assertEqual(row.code, "CA-COUNTY-LOS-ANGELES")
            self.assertEqual(row.name, "Old Los Angeles entry")
            self.assertEqual(row.category, "county")
        finally:
            engine.dispose()


    def test_identity_document_rules_require_license_and_complete_id_or_passport(self):
        self.assertTrue(identity_documents_are_complete({"driver_license_front", "driver_license_back", "government_id_front", "government_id_back"}))
        self.assertTrue(identity_documents_are_complete({"driver_license_front", "driver_license_back", "passport"}))
        self.assertFalse(identity_documents_are_complete({"driver_license_front", "government_id_front", "government_id_back"}))
        self.assertFalse(identity_documents_are_complete({"driver_license_front", "driver_license_back", "government_id_front"}))
        self.assertFalse(identity_documents_are_complete({"driver_license", "government_id_front", "government_id_back"}))
        self.assertFalse(identity_documents_are_complete({"driver_license_front", "driver_license_back", "government_id"}))

    def test_census_reservation_location_label_decrypts_the_selected_address(self):
        address = "123 Main Street, San Jose, CA 95112"
        with patch("main.EDGE_GATE_SECRET", "test-edge-gate-secret-with-at-least-32-characters"):
            token = "census_" + encode_census_address_token(address)
            self.assertEqual(
                reservation_location_label(None, None, token, "Pending"),
                address,
            )
            self.assertEqual(
                reservation_location_label(None, None, "census_invalid", "Pending"),
                "Pending",
            )

    def test_google_places_resolve_accepts_session_token_and_rejects_invalid_tokens(self):
        token = "a1b2c3d4e5f60718293a4b5c6d7e8f90"
        payload = LocationResolvePayload(place_id="ChIJ12345678901234567890", session_token=token)
        self.assertEqual(payload.session_token, token)
        without_token = LocationResolvePayload(place_id="ChIJ12345678901234567890")
        self.assertIsNone(without_token.session_token)
        with self.assertRaises(ValidationError):
            LocationResolvePayload(place_id="ChIJ12345678901234567890", session_token="bad token")

    def test_california_search_normalizes_accents_and_case(self):
        self.assertEqual(normalize_california_search("San José"), "san jose")
        self.assertEqual(normalize_california_search("LOS ÁNGELES"), "los angeles")
        self.assertEqual(normalize_california_search("SFO TERMINAL"), "sfo terminal")

    def test_census_address_tokens_round_trip_and_reject_bad_input(self):
        address = "123 Main Street, San Jose, CA 95112"
        with patch("main.EDGE_GATE_SECRET", "test-edge-gate-secret-with-at-least-32-characters"):
            token = encode_census_address_token(address)
            self.assertNotIn("Main Street", token)
            self.assertEqual(decode_census_address_token(token), address)
            with self.assertRaises(ValueError):
                decode_census_address_token("../../outside-california")

    def test_census_address_token_normalizes_whitespace(self):
        with patch("main.EDGE_GATE_SECRET", "test-edge-gate-secret-with-at-least-32-characters"):
            token = encode_census_address_token("  123 Main Street,   San Jose, CA 95112 ")
            self.assertEqual(decode_census_address_token(token), "123 Main Street, San Jose, CA 95112")


    def test_reservation_location_columns_are_added_idempotently(self):
        engine = create_engine("sqlite://")
        try:
            with engine.begin() as connection:
                connection.execute(text(
                    "CREATE TABLE reservations (id INTEGER PRIMARY KEY)"
                ))

            ensure_reservation_location_columns(engine)
            ensure_reservation_location_columns(engine)

            columns = {item["name"] for item in inspect(engine).get_columns("reservations")}
            self.assertIn("pickup_location_id", columns)
            self.assertIn("return_location_id", columns)
            self.assertIn("pickup_place_id", columns)
            self.assertIn("return_place_id", columns)
            indexes = {
                tuple(item.get("column_names") or [])
                for item in inspect(engine).get_indexes("reservations")
            }
            self.assertIn(("pickup_location_id",), indexes)
            self.assertIn(("return_location_id",), indexes)
        finally:
            engine.dispose()


    def test_persona_one_time_link_accepts_official_https_hosts(self):
        self.assertEqual(
            persona_one_time_link({"meta": {"one-time-link": "https://inquiry.withpersona.com/verify?code=abc"}}),
            "https://inquiry.withpersona.com/verify?code=abc",
        )
        self.assertEqual(
            persona_one_time_link({"meta": {"one-time-link-short": "https://perso.na/verify?code=abc"}}),
            "https://perso.na/verify?code=abc",
        )

    def test_persona_one_time_link_rejects_non_persona_or_insecure_urls(self):
        self.assertEqual(
            persona_one_time_link({"meta": {"one-time-link": "http://withpersona.com/verify?code=abc"}}),
            "",
        )
        self.assertEqual(
            persona_one_time_link({"meta": {"one-time-link": "https://example.com/verify?code=abc"}}),
            "",
        )
        self.assertEqual(persona_one_time_link({}), "")

    def test_persona_webhook_extracts_inquiry_id_not_event_id(self):
        event = {
            "id": "evt_123456789",
            "attributes": {
                "name": "inquiry.approved",
                "payload": {
                    "data": {
                        "id": "inq_987654321",
                        "type": "inquiry",
                    }
                },
            },
        }
        self.assertEqual(persona_inquiry_id_from_event(event), "inq_987654321")

    def test_persona_webhook_never_treats_event_id_as_inquiry_id(self):
        event = {"id": "evt_123456789", "attributes": {"name": "inquiry.completed"}}
        self.assertEqual(persona_inquiry_id_from_event(event), "")


    def test_direct_api_paths_require_private_edge_header_except_health_and_signed_webhooks(self):
        self.assertTrue(api_requires_edge_key("/api/v1/auth/me"))
        self.assertTrue(api_requires_edge_key("/api/v1/account/reservations"))
        self.assertTrue(api_requires_edge_key("/api/v1/admin/auth/login"))
        self.assertFalse(api_requires_edge_key("/api/v1/health"))
        self.assertFalse(api_requires_edge_key("/api/v1/webhooks/square"))
        self.assertFalse(api_requires_edge_key("/api/v1/webhooks/persona"))
        self.assertFalse(api_requires_edge_key("/"))


if __name__ == "__main__":
    unittest.main()
