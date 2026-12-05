import unittest
from datetime import datetime
from decimal import Decimal
from types import SimpleNamespace

from sqlalchemy import create_engine, inspect, text
from fastapi import HTTPException

import main
from main import (
    DemoPaymentDecision,
    calculate_rental_quote,
    demo_payment_token_hash,
    ensure_payment_demo_columns,
)


class RentalQuoteTests(unittest.TestCase):
    def test_quote_applies_vehicle_offer_before_tax(self):
        vehicle = SimpleNamespace(
            price_per_day=Decimal("100.00"),
            metadata_json={"offer_enabled": True, "offer_discount_percent": 10},
        )
        quote = calculate_rental_quote(
            vehicle,
            datetime(2026, 12, 10, 10, 0),
            datetime(2026, 12, 13, 10, 0),
        )

        self.assertEqual(quote["days"], 3)
        self.assertEqual(quote["baseSubtotal"], Decimal("300.00"))
        self.assertEqual(quote["discountAmount"], Decimal("30.00"))
        self.assertEqual(quote["subtotal"], Decimal("270.00"))
        self.assertEqual(quote["taxes"], Decimal("23.63"))
        self.assertEqual(quote["fees"], Decimal("0.00"))
        self.assertEqual(quote["total"], Decimal("293.63"))

    def test_quote_uses_one_minimum_day_and_zero_fees_when_none_are_configured(self):
        vehicle = SimpleNamespace(
            price_per_day=Decimal("85.00"),
            metadata_json={"offer_enabled": False, "offer_discount_percent": 50},
        )
        quote = calculate_rental_quote(
            vehicle,
            datetime(2026, 12, 10, 10, 0),
            datetime(2026, 12, 10, 11, 0),
        )

        self.assertEqual(quote["days"], 1)
        self.assertEqual(quote["dailyRate"], Decimal("85.00"))
        self.assertEqual(quote["discountPercent"], 0)
        self.assertEqual(quote["taxes"], Decimal("7.44"))
        self.assertEqual(quote["total"], Decimal("92.44"))
        self.assertEqual(quote["fees"], Decimal("0.00"))

    def test_quote_rejects_return_before_pickup(self):
        vehicle = SimpleNamespace(price_per_day=Decimal("100.00"), metadata_json={})
        with self.assertRaises(HTTPException):
            calculate_rental_quote(
                vehicle,
                datetime(2026, 12, 11, 10, 0),
                datetime(2026, 12, 10, 10, 0),
            )


class DemoPaymentSafetyTests(unittest.TestCase):
    def test_demo_token_is_stored_as_sha256_hash_not_plain_text(self):
        token = "this-is-a-long-random-demo-token-value-123456"
        digest = demo_payment_token_hash(token)
        self.assertEqual(len(digest), 64)
        self.assertNotEqual(digest, token)
        self.assertEqual(digest, demo_payment_token_hash(token))

    def test_demo_decision_only_accepts_known_simulated_methods_and_outcomes(self):
        approved = DemoPaymentDecision(decision="APPROVED", method="card")
        declined = DemoPaymentDecision(decision="DECLINED", method="wallet")
        self.assertEqual(approved.decision, "APPROVED")
        self.assertEqual(declined.decision, "DECLINED")
        with self.assertRaises(Exception):
            DemoPaymentDecision(decision="CAPTURE_REAL_CARD", method="card")
        with self.assertRaises(Exception):
            DemoPaymentDecision(decision="APPROVED", method="real_card")

    def test_demo_payment_schema_migration_is_idempotent(self):
        engine = create_engine("sqlite:///:memory:")
        try:
            with engine.begin() as connection:
                connection.execute(text("CREATE TABLE payments (id INTEGER PRIMARY KEY)"))
            ensure_payment_demo_columns(engine)
            ensure_payment_demo_columns(engine)
            columns = {column["name"] for column in inspect(engine).get_columns("payments")}
            indexes = {index.get("name") for index in inspect(engine).get_indexes("payments")}
            self.assertIn("demo_token_hash", columns)
            self.assertIn("ix_payments_demo_token_hash", indexes)
        finally:
            engine.dispose()


if __name__ == "__main__":
    unittest.main()
