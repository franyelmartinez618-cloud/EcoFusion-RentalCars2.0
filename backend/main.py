import base64
import hashlib
import hmac
import html as html_lib
import json
import logging
import os
import secrets
import time
import uuid
import threading
import re
import unicodedata
from pathlib import Path
from urllib.parse import quote, urlparse
from datetime import date, datetime, timezone, timedelta
from decimal import Decimal
from typing import Literal, Optional
from zoneinfo import ZoneInfo

import httpx
import jwt
from dotenv import load_dotenv

load_dotenv(Path(__file__).with_name(".env"))

from fastapi import FastAPI, Request, Response, HTTPException, Depends, BackgroundTasks, Query, UploadFile, File, Form
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from pydantic import BaseModel, Field
from sqlalchemy import (
    create_engine,
    event,
    inspect,
    text,
    String,
    Text,
    Integer,
    BigInteger,
    Boolean,
    Date,
    DateTime,
    Numeric,
    ForeignKey,
    JSON,
    LargeBinary,
    UniqueConstraint,
    select,
    and_,
    or_,
    func,
)
from sqlalchemy.dialects.mysql import BIGINT, MEDIUMBLOB
from cryptography.fernet import Fernet, InvalidToken
from legal_documents import render_signed_rental_packet_pdf

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import (
    DeclarativeBase,
    Mapped,
    mapped_column,
    relationship,
    sessionmaker,
    Session as DBSession,
)

# Preserve MySQL's unsigned BIGINT while allowing SQLite's INTEGER rowid
# behavior for autoincrement primary keys in local development/tests.
DB_BIGINT = BIGINT(unsigned=True).with_variant(Integer, "sqlite")

try:
    import firebase_admin
    from firebase_admin import auth as firebase_auth, credentials, app_check as firebase_app_check
except Exception:
    firebase_admin = None
    firebase_auth = None
    credentials = None
    firebase_app_check = None

try:
    from pywebpush import WebPushException, webpush
except Exception:
    WebPushException = Exception
    webpush = None

logger = logging.getLogger(__name__)


# ============================================================
# CONFIGURATION
# ============================================================

ENV = os.getenv("ENVIRONMENT", "development").strip().lower() or "development"

FRONTEND_ORIGINS = [
    x.strip()
    for x in os.getenv(
        "FRONTEND_ORIGINS",
        os.getenv("FRONTEND_ORIGIN", "http://localhost:5173"),
    ).split(",")
    if x.strip()
]
# Vite may fall back from port 5173 to 5174 if 5173 is already occupied.
# Allow only these explicit localhost origins in development; production still
# requires an exact configured origin list.
if ENV.strip().lower() in {"development", "dev", "local", "test"}:
    local_dev_origins = {
        "http://localhost:5173", "http://localhost:5174",
        "http://127.0.0.1:5173", "http://127.0.0.1:5174",
    }
    if any(origin in local_dev_origins for origin in FRONTEND_ORIGINS):
        FRONTEND_ORIGINS = list(dict.fromkeys([*FRONTEND_ORIGINS, *sorted(local_dev_origins)]))
FRONTEND_ORIGIN = FRONTEND_ORIGINS[0] if FRONTEND_ORIGINS else "http://localhost:5173"
FIREBASE_PROJECT_ID = os.getenv("FIREBASE_PROJECT_ID", "ecofusion-rentalcars").strip()
EDGE_GATE_SECRET = os.getenv("EDGE_GATE_SECRET", "").strip()

TRUSTED_HOSTS = [
    x.strip()
    for x in os.getenv(
        "TRUSTED_HOSTS",
        "localhost,127.0.0.1",
    ).split(",")
    if x.strip()
]
# The public Cloudflare Worker proxies API requests through this Render hostname.
# Trust the fixed backend host even when TRUSTED_HOSTS is not explicitly configured.
if "ecofusion-rentalcars2-0.onrender.com" not in TRUSTED_HOSTS:
    TRUSTED_HOSTS.append("ecofusion-rentalcars2-0.onrender.com")

SESSION_TTL = int(os.getenv("SESSION_TTL_SECONDS", "28800"))
FIREBASE_APPCHECK_REQUIRED = os.getenv("FIREBASE_APPCHECK_REQUIRED", "false").strip().lower() in {"1", "true", "yes", "on"}

PRIVACY_VERSION = os.getenv("PRIVACY_POLICY_VERSION", "2026-09-16").strip() or "2026-09-16"
TERMS_VERSION = os.getenv("TERMS_VERSION", "2026-09-16").strip() or "2026-09-16"

MAX_BODY_BYTES = 1024 * 1024
MAX_IDENTITY_DOCUMENT_BYTES = 10 * 1024 * 1024
IDENTITY_DOCUMENT_ENCRYPTION_KEY = os.getenv("IDENTITY_DOCUMENT_ENCRYPTION_KEY", "").strip()
IDENTITY_DOCUMENT_UPLOAD_TYPES = {"driver_license", "driver_license_front", "driver_license_back", "government_id", "government_id_front", "government_id_back", "passport"}


def identity_documents_are_complete(document_types: set[str]) -> bool:
    """Require both license sides plus an ID card (both sides) or passport data page."""
    has_license_front = bool({"driver_license", "driver_license_front"} & document_types)
    has_license_back = "driver_license_back" in document_types
    has_id_card = {"government_id_front", "government_id_back"}.issubset(document_types)
    has_passport = "passport" in document_types
    return has_license_front and has_license_back and (has_id_card or has_passport)
IDENTITY_DOCUMENT_BLOB = LargeBinary().with_variant(MEDIUMBLOB(), "mysql")

ADMIN_SESSION_TTL = max(900, min(SESSION_TTL, int(os.getenv("ADMIN_SESSION_TTL_SECONDS", "900"))))
ADMIN_BOOTSTRAP_TOKEN = os.getenv("ADMIN_BOOTSTRAP_TOKEN", "").strip()
MAX_ADMIN_ACCOUNTS = 5
SENDER_API_TOKEN = os.getenv("SENDER_API_TOKEN", "").strip()
SENDER_FROM_EMAIL = os.getenv("SENDER_FROM_EMAIL", "").strip()
SENDER_FROM_NAME = os.getenv("SENDER_FROM_NAME", "Frankey RentalsCars").strip() or "Frankey RentalsCars"
BREVO_API_KEY = os.getenv("BREVO_API_KEY", "").strip()
BREVO_FROM_EMAIL = os.getenv("BREVO_FROM_EMAIL", "").strip()
BREVO_FROM_NAME = os.getenv("BREVO_FROM_NAME", "Frankey RentalsCars").strip() or "Frankey RentalsCars"
RESEND_API_KEY = os.getenv("RESEND_API_KEY", "").strip()
RESEND_FROM_EMAIL = os.getenv("RESEND_FROM_EMAIL", "").strip()
RESEND_FROM_NAME = os.getenv("RESEND_FROM_NAME", "Frankey RentalsCars").strip() or "Frankey RentalsCars"
ADMIN_NOTIFICATION_EMAILS = [
    item.strip().lower()
    for item in os.getenv("ADMIN_NOTIFICATION_EMAILS", "").split(",")
    if item.strip()
]
ADMIN_CONSOLE_ORIGIN = os.getenv(
    "ADMIN_CONSOLE_ORIGIN",
    "https://frankey-rentals-admin.frankeyrcs.workers.dev",
).strip().rstrip("/")
VAPID_PUBLIC_KEY = os.getenv("VAPID_PUBLIC_KEY", "").strip()
VAPID_PRIVATE_KEY = os.getenv("VAPID_PRIVATE_KEY", "").strip()
VAPID_SUBJECT = os.getenv("VAPID_SUBJECT", "https://frankey-rentals-admin.frankeyrcs.workers.dev").strip()


# ============================================================
# DATABASE
# ============================================================

DATABASE_URL = os.getenv(
    "MYSQL_URL",
    "sqlite:///./ecofusion_dev.sqlite3",
).strip()

# Railway normalmente entrega mysql://...
# SQLAlchemy + PyMySQL necesita mysql+pymysql://...
if DATABASE_URL.startswith("mysql://"):
    DATABASE_URL = DATABASE_URL.replace(
        "mysql://",
        "mysql+pymysql://",
        1,
    )

connect_args = (
    {"check_same_thread": False}
    if DATABASE_URL.startswith("sqlite")
    else {}
)

engine = create_engine(
    DATABASE_URL,
    pool_pre_ping=True,
    future=True,
    connect_args=connect_args,
)

SessionLocal = sessionmaker(
    bind=engine,
    autoflush=False,
    autocommit=False,
    future=True,
)


# ============================================================
# EXTERNAL SERVICES
# ============================================================

# Square is the customer-facing provider. A live deployment never defaults to a fake checkout.
PAYMENT_MODE = os.getenv("PAYMENT_MODE", "square").strip().lower()
if PAYMENT_MODE not in {"demo", "square"}:
    PAYMENT_MODE = "square"

SQUARE_TOKEN = os.getenv("SQUARE_ACCESS_TOKEN", "").strip()
SQUARE_ENV = os.getenv("SQUARE_ENVIRONMENT", "sandbox").strip().lower()
SQUARE_LOCATION_ID = os.getenv("SQUARE_LOCATION_ID", "").strip()
SQUARE_WEBHOOK_KEY = os.getenv(
    "SQUARE_WEBHOOK_SIGNATURE_KEY",
    "",
).strip()
SQUARE_WEBHOOK_URL = os.getenv(
    "SQUARE_WEBHOOK_NOTIFICATION_URL",
    "",
).strip()

SQUARE_BASE = (
    "https://connect.squareup.com"
    if SQUARE_ENV == "production"
    else "https://connect.squareupsandbox.com"
)

GOOGLE_PLACES_API_KEY = os.getenv("GOOGLE_PLACES_API_KEY", "").strip()

PERSONA_API_KEY = os.getenv("PERSONA_API_KEY", "").strip()
PERSONA_TEMPLATE_ID = os.getenv(
    "PERSONA_INQUIRY_TEMPLATE_ID",
    "",
).strip()
PERSONA_WEBHOOK_SECRET = os.getenv(
    "PERSONA_WEBHOOK_SECRET",
    "",
).strip()

PERSONA_BASE = "https://api.withpersona.com/api/v1"
PERSONA_IDENTITY_EVENT_STATUS = {
    "inquiry.completed": "pending",
    "inquiry.approved": "verified",
    "inquiry.declined": "failed",
    "inquiry.marked-for-review": "review",
}

PERSONA_API_VERSION = "2026-09-29"


def persona_one_time_link(response_data: dict) -> str:
    """Return only a secure one-time verification link hosted by Persona."""
    meta = response_data.get("meta") if isinstance(response_data, dict) else {}
    if not isinstance(meta, dict):
        return ""

    for key in ("one-time-link", "one-time-link-short"):
        candidate = str(meta.get(key) or "").strip()
        if not candidate:
            continue
        parsed = urlparse(candidate)
        host = (parsed.hostname or "").lower()
        allowed_host = (
            host == "withpersona.com"
            or host.endswith(".withpersona.com")
            or host == "perso.na"
            or host.endswith(".perso.na")
        )
        if parsed.scheme == "https" and allowed_host:
            return candidate
    return ""


def persona_inquiry_id_from_event(event_data: dict) -> str:
    """Extract an Inquiry ID from a Persona event, never mistaking evt_ for inq_."""
    event_data = event_data if isinstance(event_data, dict) else {}
    attrs = event_data.get("attributes") if isinstance(event_data.get("attributes"), dict) else {}
    nested_payload = attrs.get("payload") if isinstance(attrs.get("payload"), dict) else {}
    nested_data = nested_payload.get("data") if isinstance(nested_payload.get("data"), dict) else {}
    candidates = (
        nested_data.get("id"),
        attrs.get("inquiry-id"),
        (attrs.get("inquiry") or {}).get("id") if isinstance(attrs.get("inquiry"), dict) else "",
        event_data.get("id"),
    )
    for candidate in candidates:
        value = str(candidate or "").strip()
        if value.startswith("inq_"):
            return value
    return ""

REQUIRE_IDENTITY_FOR_REGISTRATION = os.getenv(
    "REQUIRE_IDENTITY_FOR_REGISTRATION",
    "false",
).strip().lower() in {"1", "true", "yes", "on"}


# ============================================================
# FIREBASE TOKEN VERIFICATION
# ============================================================

FIREBASE_ISSUER = f"https://securetoken.google.com/{FIREBASE_PROJECT_ID}"
FIREBASE_JWKS_URL = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com"
_firebase_jwk_client = jwt.PyJWKClient(FIREBASE_JWKS_URL, cache_jwk_set=True, lifespan=3600)

def verify_firebase_id_token(id_token: str):
    # When the Admin SDK is initialized, revocation failures are final. Never
    # fall back to signature-only JWT verification after a revoked/disabled token.
    if firebase_auth is not None and firebase_admin is not None and firebase_admin._apps:
        return firebase_auth.verify_id_token(id_token, check_revoked=True)

    signing_key = _firebase_jwk_client.get_signing_key_from_jwt(id_token).key
    return jwt.decode(
        id_token,
        signing_key,
        algorithms=["RS256"],
        audience=FIREBASE_PROJECT_ID,
        issuer=FIREBASE_ISSUER,
        options={"require": ["exp", "iat", "sub", "aud", "iss"]},
    )


def verify_firebase_app_check(request: Request):
    """Optionally require a valid Firebase App Check token for custom backend calls."""
    if not FIREBASE_APPCHECK_REQUIRED:
        return None
    token = request.headers.get("X-Firebase-AppCheck", "").strip()
    if not token or firebase_app_check is None:
        raise HTTPException(401, "App verification required")
    try:
        return firebase_app_check.verify_token(token)
    except Exception as exc:
        raise HTTPException(401, "App verification failed") from exc


# ============================================================
# MODELS
# ============================================================

class Base(DeclarativeBase):
    pass


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(
        DB_BIGINT,
        primary_key=True,
        autoincrement=True,
    )

    firebase_uid: Mapped[str] = mapped_column(
        String(191),
        unique=True,
        index=True,
    )

    name: Mapped[str] = mapped_column(
        String(160),
        default="",
    )

    email: Mapped[str] = mapped_column(
        String(254),
        default="",
        index=True,
    )

    phone: Mapped[str] = mapped_column(
        String(40),
        default="",
    )

    phone_verified: Mapped[bool] = mapped_column(
        Boolean,
        default=False,
    )

    contact_verified: Mapped[bool] = mapped_column(Boolean, default=False)
    contact_verification_method: Mapped[str] = mapped_column(String(20), default="")

    role: Mapped[str] = mapped_column(
        String(20),
        default="client",
        index=True,
    )

    provider: Mapped[str] = mapped_column(
        String(50),
        default="",
    )

    active: Mapped[bool] = mapped_column(
        Boolean,
        default=True,
    )

    identity_status: Mapped[str] = mapped_column(
        String(30),
        default="not_started",
    )

    identity_provider: Mapped[str] = mapped_column(
        String(40),
        default="",
    )

    identity_inquiry_id: Mapped[Optional[str]] = mapped_column(
        String(191),
        nullable=True,
        unique=True,
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime,
        default=lambda: datetime.now(timezone.utc),
    )

    last_login_at: Mapped[datetime] = mapped_column(
        DateTime,
        default=lambda: datetime.now(timezone.utc),
    )


class UserIdentity(Base):
    __tablename__ = "user_identities"

    id: Mapped[int] = mapped_column(
        DB_BIGINT,
        primary_key=True,
        autoincrement=True,
    )

    user_id: Mapped[int] = mapped_column(
        DB_BIGINT,
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
    )

    firebase_uid: Mapped[str] = mapped_column(
        String(191),
        unique=True,
        index=True,
    )

    provider: Mapped[str] = mapped_column(
        String(50),
        default="",
    )

    email: Mapped[str] = mapped_column(
        String(254),
        default="",
        index=True,
    )

    phone: Mapped[str] = mapped_column(
        String(40),
        default="",
    )

    verified: Mapped[bool] = mapped_column(
        Boolean,
        default=False,
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime,
        default=lambda: datetime.now(timezone.utc),
    )

    last_seen_at: Mapped[datetime] = mapped_column(
        DateTime,
        default=lambda: datetime.now(timezone.utc),
    )


class UserSession(Base):
    __tablename__ = "user_sessions"

    id: Mapped[str] = mapped_column(
        String(96),
        primary_key=True,
    )

    user_id: Mapped[int] = mapped_column(
        DB_BIGINT,
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
    )

    csrf_token: Mapped[str] = mapped_column(
        String(96),
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime,
        default=lambda: datetime.now(timezone.utc),
    )

    expires_at: Mapped[datetime] = mapped_column(
        DateTime,
    )

    revoked_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime,
        nullable=True,
    )


class AdminCredential(Base):
    """Dedicated local admin credentials; never linked to Firebase email login."""

    __tablename__ = "admin_credentials"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(
        DB_BIGINT,
        ForeignKey("users.id", ondelete="CASCADE"),
        unique=True,
        index=True,
    )
    username: Mapped[str] = mapped_column(String(80), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(256))
    recovery_code_hash: Mapped[str] = mapped_column(String(256))
    failed_attempts: Mapped[int] = mapped_column(Integer, default=0)
    locked_until: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    recovery_failed_attempts: Mapped[int] = mapped_column(Integer, default=0)
    recovery_locked_until: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc))
    password_changed_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc))
    last_login_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)


class Vehicle(Base):
    __tablename__ = "vehicles"

    id: Mapped[int] = mapped_column(
        DB_BIGINT,
        primary_key=True,
        autoincrement=True,
    )

    public_id: Mapped[str] = mapped_column(
        String(64),
        unique=True,
        index=True,
    )

    name: Mapped[str] = mapped_column(
        String(160),
    )

    slug: Mapped[str] = mapped_column(
        String(180),
        unique=True,
        index=True,
    )

    category: Mapped[str] = mapped_column(
        String(80),
        default="",
    )

    transmission: Mapped[str] = mapped_column(
        String(40),
        default="Automatic",
    )

    fuel: Mapped[str] = mapped_column(
        String(40),
        default="",
    )

    seats: Mapped[int] = mapped_column(
        Integer,
        default=5,
    )

    price_per_day: Mapped[Decimal] = mapped_column(
        Numeric(12, 2),
        default=0,
    )

    location: Mapped[str] = mapped_column(
        String(120),
        default="",
    )

    status: Mapped[str] = mapped_column(
        String(30),
        default="ACTIVE",
        index=True,
    )

    image_url: Mapped[str] = mapped_column(
        Text,
        default="",
    )

    metadata_json: Mapped[dict] = mapped_column(
        JSON,
        default=dict,
    )


class Location(Base):
    __tablename__ = "locations"

    id: Mapped[int] = mapped_column(DB_BIGINT, primary_key=True, autoincrement=True)
    code: Mapped[str] = mapped_column(String(40), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(120))
    city: Mapped[str] = mapped_column(String(100), default="")
    state_region: Mapped[str] = mapped_column(String(100), default="")
    country_code: Mapped[str] = mapped_column(String(2), default="US")
    address: Mapped[str] = mapped_column(String(250), default="")
    category: Mapped[str] = mapped_column(String(40), default="service_area", index=True)
    keywords: Mapped[str] = mapped_column(Text, default="")
    phone: Mapped[str] = mapped_column(String(40), default="")
    timezone: Mapped[str] = mapped_column(String(64), default="America/Los_Angeles")
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc))


class UserConsent(Base):
    __tablename__ = "user_consents"

    id: Mapped[int] = mapped_column(DB_BIGINT, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(DB_BIGINT, ForeignKey("users.id", ondelete="CASCADE"), unique=True, index=True)
    privacy_version: Mapped[str] = mapped_column(String(40), default=PRIVACY_VERSION)
    terms_version: Mapped[str] = mapped_column(String(40), default=TERMS_VERSION)
    marketing_opt_in: Mapped[bool] = mapped_column(Boolean, default=False)
    accepted_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc))
    ip: Mapped[str] = mapped_column(String(64), default="")
    user_agent: Mapped[str] = mapped_column(String(500), default="")


class Customer(Base):
    __tablename__ = "customers"

    id: Mapped[int] = mapped_column(
        DB_BIGINT,
        primary_key=True,
        autoincrement=True,
    )

    user_id: Mapped[int] = mapped_column(
        DB_BIGINT,
        ForeignKey("users.id", ondelete="CASCADE"),
        unique=True,
        index=True,
    )

    first_name: Mapped[str] = mapped_column(
        String(100),
        default="",
    )

    last_name: Mapped[str] = mapped_column(
        String(100),
        default="",
    )

    email: Mapped[str] = mapped_column(
        String(254),
        default="",
        index=True,
    )

    phone: Mapped[str] = mapped_column(
        String(40),
        default="",
    )

    # Date of birth is used only for the rental minimum-age policy.
    # Identity document numbers and images remain with the verification provider.
    date_of_birth: Mapped[Optional[date]] = mapped_column(Date, nullable=True)

    status: Mapped[str] = mapped_column(
        String(30),
        default="ACTIVE",
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime,
        default=lambda: datetime.now(timezone.utc),
    )

    updated_at: Mapped[datetime] = mapped_column(
        DateTime,
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )


class Reservation(Base):
    __tablename__ = "reservations"

    id: Mapped[int] = mapped_column(
        DB_BIGINT,
        primary_key=True,
        autoincrement=True,
    )

    public_id: Mapped[str] = mapped_column(
        String(64),
        unique=True,
        index=True,
    )

    customer_id: Mapped[int] = mapped_column(
        DB_BIGINT,
        ForeignKey("customers.id", ondelete="RESTRICT"),
        index=True,
    )

    vehicle_id: Mapped[int] = mapped_column(
        DB_BIGINT,
        ForeignKey("vehicles.id", ondelete="RESTRICT"),
        index=True,
    )

    pickup_location_id: Mapped[Optional[int]] = mapped_column(
        DB_BIGINT, ForeignKey("locations.id", ondelete="SET NULL"), nullable=True, index=True
    )

    return_location_id: Mapped[Optional[int]] = mapped_column(
        DB_BIGINT, ForeignKey("locations.id", ondelete="SET NULL"), nullable=True, index=True
    )

    # Google Places permits long-term storage of Place IDs, not its returned
    # place names/addresses. These IDs are resolved again during booking.
    pickup_place_id: Mapped[Optional[str]] = mapped_column(String(256), nullable=True)
    return_place_id: Mapped[Optional[str]] = mapped_column(String(256), nullable=True)

    pickup_at: Mapped[datetime] = mapped_column(
        DateTime,
        index=True,
    )

    return_at: Mapped[datetime] = mapped_column(
        DateTime,
        index=True,
    )

    status: Mapped[str] = mapped_column(
        String(30),
        default="PENDING",
        index=True,
    )

    currency: Mapped[str] = mapped_column(
        String(3),
        default="USD",
    )

    subtotal: Mapped[Decimal] = mapped_column(
        Numeric(12, 2),
        default=0,
    )

    taxes: Mapped[Decimal] = mapped_column(
        Numeric(12, 2),
        default=0,
    )

    fees: Mapped[Decimal] = mapped_column(
        Numeric(12, 2),
        default=0,
    )

    total: Mapped[Decimal] = mapped_column(
        Numeric(12, 2),
        default=0,
    )

    notes: Mapped[str] = mapped_column(
        Text,
        default="",
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime,
        default=lambda: datetime.now(timezone.utc),
    )


class Payment(Base):
    __tablename__ = "payments"

    id: Mapped[int] = mapped_column(
        DB_BIGINT,
        primary_key=True,
        autoincrement=True,
    )

    public_id: Mapped[str] = mapped_column(
        String(64),
        unique=True,
        index=True,
    )

    reservation_id: Mapped[int] = mapped_column(
        DB_BIGINT,
        ForeignKey("reservations.id", ondelete="RESTRICT"),
        index=True,
    )

    provider: Mapped[str] = mapped_column(
        String(40),
        default="square",
    )

    status: Mapped[str] = mapped_column(
        String(30),
        default="PENDING",
        index=True,
    )

    amount: Mapped[Decimal] = mapped_column(
        Numeric(12, 2),
        default=0,
    )

    currency: Mapped[str] = mapped_column(
        String(3),
        default="USD",
    )

    square_order_id: Mapped[str] = mapped_column(
        String(191),
        default="",
        index=True,
    )

    square_payment_link_id: Mapped[str] = mapped_column(
        String(191),
        default="",
    )

    checkout_url: Mapped[str] = mapped_column(
        Text,
        default="",
    )

    # SHA-256 of a high-entropy demo checkout token. The raw token is never
    # stored in this column; it is present only in the shareable checkout URL.
    demo_token_hash: Mapped[Optional[str]] = mapped_column(
        String(64),
        nullable=True,
        unique=True,
        index=True,
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime,
        default=lambda: datetime.now(timezone.utc),
    )

    updated_at: Mapped[datetime] = mapped_column(
        DateTime,
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )


class PaymentWebhookEvent(Base):
    __tablename__ = "payment_webhook_events"

    id: Mapped[int] = mapped_column(
        DB_BIGINT,
        primary_key=True,
        autoincrement=True,
    )

    provider: Mapped[str] = mapped_column(
        String(40),
        index=True,
    )

    event_id: Mapped[str] = mapped_column(
        String(191),
        unique=True,
        index=True,
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime,
        default=lambda: datetime.now(timezone.utc),
    )


class Invoice(Base):
    __tablename__ = "invoices"

    id: Mapped[int] = mapped_column(
        DB_BIGINT,
        primary_key=True,
        autoincrement=True,
    )

    public_id: Mapped[str] = mapped_column(
        String(64),
        unique=True,
        index=True,
    )

    reservation_id: Mapped[int] = mapped_column(
        DB_BIGINT,
        ForeignKey("reservations.id", ondelete="RESTRICT"),
        index=True,
    )

    status: Mapped[str] = mapped_column(
        String(30),
        default="ISSUED",
    )

    currency: Mapped[str] = mapped_column(
        String(3),
        default="USD",
    )

    subtotal: Mapped[Decimal] = mapped_column(
        Numeric(12, 2),
        default=0,
    )

    taxes: Mapped[Decimal] = mapped_column(
        Numeric(12, 2),
        default=0,
    )

    total: Mapped[Decimal] = mapped_column(
        Numeric(12, 2),
        default=0,
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime,
        default=lambda: datetime.now(timezone.utc),
    )


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id: Mapped[int] = mapped_column(
        DB_BIGINT,
        primary_key=True,
        autoincrement=True,
    )

    user_id: Mapped[Optional[int]] = mapped_column(
        DB_BIGINT,
        nullable=True,
        index=True,
    )

    action: Mapped[str] = mapped_column(
        String(120),
    )

    entity: Mapped[str] = mapped_column(
        String(120),
    )

    entity_id: Mapped[str] = mapped_column(
        String(120),
        default="",
    )

    ip: Mapped[str] = mapped_column(
        String(64),
        default="",
    )

    details: Mapped[dict] = mapped_column(
        JSON,
        default=dict,
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime,
        default=lambda: datetime.now(timezone.utc),
    )


# ============================================================

class UserNotification(Base):
    __tablename__ = "user_notifications"

    id: Mapped[int] = mapped_column(DB_BIGINT, primary_key=True, autoincrement=True)
    public_id: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    user_id: Mapped[int] = mapped_column(DB_BIGINT, ForeignKey("users.id", ondelete="CASCADE"), index=True)
    kind: Mapped[str] = mapped_column(String(40), default="general")
    title: Mapped[str] = mapped_column(String(140))
    message: Mapped[str] = mapped_column(String(500))
    link: Mapped[str] = mapped_column(String(240), default="")
    is_read: Mapped[bool] = mapped_column(Boolean, default=False, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc), index=True)


class RegistrationEmailCode(Base):
    __tablename__ = "registration_email_codes"

    id: Mapped[int] = mapped_column(DB_BIGINT, primary_key=True, autoincrement=True)
    firebase_uid: Mapped[str] = mapped_column(String(191), unique=True, index=True)
    email: Mapped[str] = mapped_column(String(254), index=True)
    code_hash: Mapped[str] = mapped_column(String(64))
    code_salt: Mapped[str] = mapped_column(String(64))
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    sent_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc))
    expires_at: Mapped[datetime] = mapped_column(DateTime)
    verified_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc))


class IdentityDocument(Base):
    __tablename__ = "identity_documents"
    __table_args__ = (
        UniqueConstraint("user_id", "document_type", name="uq_identity_documents_user_type"),
    )

    id: Mapped[int] = mapped_column(DB_BIGINT, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(DB_BIGINT, ForeignKey("users.id", ondelete="CASCADE"), index=True)
    document_type: Mapped[str] = mapped_column(String(40), index=True)
    file_name: Mapped[str] = mapped_column(String(180), default="")
    content_type: Mapped[str] = mapped_column(String(80), default="application/pdf")
    file_size: Mapped[int] = mapped_column(Integer, default=0)
    sha256_hash: Mapped[str] = mapped_column(String(64), default="")
    encrypted_content: Mapped[bytes] = mapped_column(IDENTITY_DOCUMENT_BLOB)
    status: Mapped[str] = mapped_column(String(20), default="PENDING", index=True)
    review_reason: Mapped[str] = mapped_column(String(500), default="")
    reviewed_by: Mapped[Optional[int]] = mapped_column(DB_BIGINT, nullable=True)
    reviewed_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc), index=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc))


class RentalAgreement(Base):
    __tablename__ = "rental_agreements"
    __table_args__ = (UniqueConstraint("reservation_id", name="uq_rental_agreements_reservation"),)

    id: Mapped[int] = mapped_column(DB_BIGINT, primary_key=True, autoincrement=True)
    reservation_id: Mapped[int] = mapped_column(DB_BIGINT, ForeignKey("reservations.id", ondelete="RESTRICT"), index=True)
    user_id: Mapped[int] = mapped_column(DB_BIGINT, ForeignKey("users.id", ondelete="RESTRICT"), index=True)
    version: Mapped[str] = mapped_column(String(48))
    agreement_hash: Mapped[str] = mapped_column(String(64))
    agreement_json: Mapped[dict] = mapped_column(JSON)
    status: Mapped[str] = mapped_column(String(20), default="PENDING", index=True)
    signer_name: Mapped[str] = mapped_column(String(160), default="")
    signature_method: Mapped[str] = mapped_column(String(40), default="")
    signature_intent: Mapped[bool] = mapped_column(Boolean, default=False)
    signed_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    signer_ip: Mapped[str] = mapped_column(String(64), default="")
    signer_user_agent: Mapped[str] = mapped_column(String(300), default="")
    signature_paths: Mapped[list] = mapped_column(JSON, default=list)
    signature_hash: Mapped[str] = mapped_column(String(64), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc))
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc))


class RentalPrivacyAcknowledgement(Base):
    __tablename__ = "rental_privacy_acknowledgements"
    __table_args__ = (UniqueConstraint("reservation_id", "version", name="uq_rental_privacy_reservation_version"),)
    id: Mapped[int] = mapped_column(DB_BIGINT, primary_key=True, autoincrement=True)
    reservation_id: Mapped[int] = mapped_column(DB_BIGINT, ForeignKey("reservations.id", ondelete="RESTRICT"), index=True)
    user_id: Mapped[int] = mapped_column(DB_BIGINT, ForeignKey("users.id", ondelete="RESTRICT"), index=True)
    version: Mapped[str] = mapped_column(String(64))
    notice_hash: Mapped[str] = mapped_column(String(64))
    notice_json: Mapped[dict] = mapped_column(JSON)
    status: Mapped[str] = mapped_column(String(20), default="PENDING", index=True)
    signer_name: Mapped[str] = mapped_column(String(160), default="")
    signature_method: Mapped[str] = mapped_column(String(40), default="")
    signature_intent: Mapped[bool] = mapped_column(Boolean, default=False)
    signature_paths: Mapped[list] = mapped_column(JSON, default=list)
    signature_hash: Mapped[str] = mapped_column(String(64), default="")
    signed_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    signer_ip: Mapped[str] = mapped_column(String(64), default="")
    signer_user_agent: Mapped[str] = mapped_column(String(300), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc))
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc))


class RentalAgreementDelivery(Base):
    __tablename__ = "rental_agreement_deliveries"
    id: Mapped[int] = mapped_column(DB_BIGINT, primary_key=True, autoincrement=True)
    agreement_id: Mapped[int] = mapped_column(DB_BIGINT, ForeignKey("rental_agreements.id", ondelete="CASCADE"), unique=True, index=True)
    user_id: Mapped[int] = mapped_column(DB_BIGINT, ForeignKey("users.id", ondelete="RESTRICT"), index=True)
    recipient: Mapped[str] = mapped_column(String(254), default="")
    status: Mapped[str] = mapped_column(String(24), default="PENDING", index=True)
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    provider_message_id: Mapped[str] = mapped_column(String(180), default="")
    last_error: Mapped[str] = mapped_column(String(500), default="")
    sent_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc))
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc))


class AdminPushSubscription(Base):
    __tablename__ = "admin_push_subscriptions"

    id: Mapped[int] = mapped_column(DB_BIGINT, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(DB_BIGINT, ForeignKey("users.id", ondelete="CASCADE"), index=True)
    endpoint: Mapped[str] = mapped_column(Text)
    endpoint_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    p256dh: Mapped[str] = mapped_column(String(256))
    auth: Mapped[str] = mapped_column(String(256))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc))


class UserPushSubscription(Base):
    __tablename__ = "user_push_subscriptions"

    id: Mapped[int] = mapped_column(DB_BIGINT, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(DB_BIGINT, ForeignKey("users.id", ondelete="CASCADE"), index=True)
    endpoint: Mapped[str] = mapped_column(Text)
    endpoint_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    p256dh: Mapped[str] = mapped_column(String(256))
    auth: Mapped[str] = mapped_column(String(256))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc))


class AdminRecoveryEmail(Base):
    __tablename__ = "admin_recovery_emails"

    user_id: Mapped[int] = mapped_column(DB_BIGINT, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    email: Mapped[str] = mapped_column(String(254), unique=True, index=True)
    verified_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc))
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc))


class AdminRecoveryChallenge(Base):
    __tablename__ = "admin_recovery_challenges"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(DB_BIGINT, ForeignKey("users.id", ondelete="CASCADE"), unique=True, index=True)
    email: Mapped[str] = mapped_column(String(254))
    code_hash: Mapped[str] = mapped_column(String(64))
    code_salt: Mapped[str] = mapped_column(String(64))
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    sent_at: Mapped[datetime] = mapped_column(DateTime)
    expires_at: Mapped[datetime] = mapped_column(DateTime)


class PersonaWebhookReceipt(Base):
    __tablename__ = "persona_webhook_receipts"

    event_id: Mapped[str] = mapped_column(String(96), primary_key=True)
    received_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc))


class ContactInquiry(Base):
    __tablename__ = "contact_inquiries"

    id: Mapped[int] = mapped_column(DB_BIGINT, primary_key=True, autoincrement=True)
    public_id: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(160))
    email: Mapped[str] = mapped_column(String(254), default="")
    phone: Mapped[str] = mapped_column(String(40), default="")
    message: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(30), default="PENDING", index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc), index=True)


class VehicleMaintenance(Base):
    __tablename__ = "vehicle_maintenance"

    id: Mapped[int] = mapped_column(DB_BIGINT, primary_key=True, autoincrement=True)
    vehicle_id: Mapped[int] = mapped_column(DB_BIGINT, ForeignKey("vehicles.id", ondelete="RESTRICT"), index=True)
    start_at: Mapped[datetime] = mapped_column(DateTime, index=True)
    end_at: Mapped[datetime] = mapped_column(DateTime, index=True)
    reason: Mapped[str] = mapped_column(String(240), default="")
    status: Mapped[str] = mapped_column(String(20), default="ACTIVE", index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc), index=True)


class SiteConfiguration(Base):
    __tablename__ = "site_configuration"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, default=1)
    content_json: Mapped[dict] = mapped_column(JSON, default=dict)
    settings_json: Mapped[dict] = mapped_column(JSON, default=dict)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc))


class CustomerReview(Base):
    """A real customer rating tied to one completed rental, moderated before publication."""

    __tablename__ = "customer_reviews"

    id: Mapped[int] = mapped_column(DB_BIGINT, primary_key=True, autoincrement=True)
    public_id: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    user_id: Mapped[int] = mapped_column(DB_BIGINT, ForeignKey("users.id", ondelete="CASCADE"), index=True)
    reservation_id: Mapped[int] = mapped_column(DB_BIGINT, ForeignKey("reservations.id", ondelete="CASCADE"), unique=True, index=True)
    rating: Mapped[int] = mapped_column(Integer)
    quote: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(20), default="PENDING", index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc), index=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc))


# DEDICATED ADMIN CREDENTIAL SECURITY
# ============================================================

ADMIN_PBKDF2_ITERATIONS = 600_000
_ADMIN_IP_WINDOW_SECONDS = 15 * 60
_ADMIN_IP_MAX_ATTEMPTS = 20
_ADMIN_IP_ATTEMPTS: dict[str, list[float]] = {}
_ADMIN_IP_LOCK = threading.Lock()
_ADMIN_BOOTSTRAP_LOCK = threading.Lock()
_CONTACT_IP_WINDOW_SECONDS = 15 * 60
_CONTACT_IP_MAX_ATTEMPTS = 8
_CONTACT_IP_ATTEMPTS: dict[str, list[float]] = {}
_CONTACT_IP_LOCK = threading.Lock()


def hash_admin_secret(secret: str) -> str:
    """PBKDF2-SHA256 with a unique random salt; the raw secret is never stored."""
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256", secret.encode("utf-8"), salt, ADMIN_PBKDF2_ITERATIONS, dklen=32
    )
    return f"pbkdf2_sha256${ADMIN_PBKDF2_ITERATIONS}${salt.hex()}${digest.hex()}"


def verify_admin_secret(secret: str, encoded: str) -> bool:
    try:
        algorithm, iterations_text, salt_hex, expected_hex = encoded.split("$", 3)
        iterations = int(iterations_text)
        if algorithm != "pbkdf2_sha256" or iterations < 100_000 or iterations > 2_000_000:
            return False
        expected = bytes.fromhex(expected_hex)
        salt = bytes.fromhex(salt_hex)
        actual = hashlib.pbkdf2_hmac(
            "sha256", secret.encode("utf-8"), salt, iterations, dklen=len(expected)
        )
        return hmac.compare_digest(actual, expected)
    except (ValueError, TypeError, UnicodeError):
        return False


# Equal-work hash for unknown usernames/recovery attempts, to reduce timing leaks.
_ADMIN_DUMMY_HASH = hash_admin_secret("FRANKEY-invalid-admin-credential-dummy-value")


def enforce_contact_ip_rate_limit(request: Request) -> None:
    ip = (request.headers.get("CF-Connecting-IP") or (request.client.host if request.client else "unknown"))[:64]
    current = time.monotonic()
    with _CONTACT_IP_LOCK:
        attempts = [stamp for stamp in _CONTACT_IP_ATTEMPTS.get(ip, []) if current - stamp < _CONTACT_IP_WINDOW_SECONDS]
        if len(attempts) >= _CONTACT_IP_MAX_ATTEMPTS:
            _CONTACT_IP_ATTEMPTS[ip] = attempts
            raise HTTPException(429, "Demasiadas consultas. Inténtalo más tarde.")
        attempts.append(current)
        _CONTACT_IP_ATTEMPTS[ip] = attempts
        if len(_CONTACT_IP_ATTEMPTS) > 5000:
            for old_ip in list(_CONTACT_IP_ATTEMPTS)[:1000]:
                if not _CONTACT_IP_ATTEMPTS[old_ip] or current - _CONTACT_IP_ATTEMPTS[old_ip][-1] >= _CONTACT_IP_WINDOW_SECONDS:
                    _CONTACT_IP_ATTEMPTS.pop(old_ip, None)


def enforce_admin_ip_rate_limit(request: Request) -> None:
    ip = (request.headers.get("CF-Connecting-IP") or (request.client.host if request.client else "unknown"))[:64]
    current = time.monotonic()
    with _ADMIN_IP_LOCK:
        attempts = [stamp for stamp in _ADMIN_IP_ATTEMPTS.get(ip, []) if current - stamp < _ADMIN_IP_WINDOW_SECONDS]
        if len(attempts) >= _ADMIN_IP_MAX_ATTEMPTS:
            _ADMIN_IP_ATTEMPTS[ip] = attempts
            raise HTTPException(429, "Demasiados intentos. Espera 15 minutos y vuelve a intentarlo.")
        attempts.append(current)
        _ADMIN_IP_ATTEMPTS[ip] = attempts
        # Keep this process-local table bounded.
        if len(_ADMIN_IP_ATTEMPTS) > 5000:
            for old_ip in list(_ADMIN_IP_ATTEMPTS)[:1000]:
                if not _ADMIN_IP_ATTEMPTS[old_ip] or current - _ADMIN_IP_ATTEMPTS[old_ip][-1] >= _ADMIN_IP_WINDOW_SECONDS:
                    _ADMIN_IP_ATTEMPTS.pop(old_ip, None)


# ============================================================
# DATABASE INITIALIZATION
# ============================================================

Base.metadata.create_all(engine)


def ensure_contact_verification_columns(target_engine=None):
    """Idempotently upgrade legacy users columns required by the active auth model."""
    target_engine = target_engine or engine
    columns = {column["name"] for column in inspect(target_engine).get_columns("users")}
    with target_engine.begin() as connection:
        if "phone_verified" not in columns:
            connection.execute(text("ALTER TABLE users ADD COLUMN phone_verified BOOLEAN NOT NULL DEFAULT 0"))
        if "contact_verified" not in columns:
            connection.execute(text("ALTER TABLE users ADD COLUMN contact_verified BOOLEAN NOT NULL DEFAULT 0"))
        if "contact_verification_method" not in columns:
            connection.execute(text("ALTER TABLE users ADD COLUMN contact_verification_method VARCHAR(20) NOT NULL DEFAULT ''"))
        connection.execute(text("UPDATE users SET contact_verified = 1 WHERE phone_verified = 1"))


def ensure_customer_profile_columns(target_engine=None):
    """Add non-document customer profile fields without replacing existing data."""
    target_engine = target_engine or engine
    columns = {column["name"] for column in inspect(target_engine).get_columns("customers")}
    with target_engine.begin() as connection:
        if "date_of_birth" not in columns:
            connection.execute(text("ALTER TABLE customers ADD COLUMN date_of_birth DATE NULL"))


def ensure_reservation_location_columns(target_engine=None):
    """Upgrade existing reservations tables without replacing production data."""
    target_engine = target_engine or engine
    columns = {column["name"] for column in inspect(target_engine).get_columns("reservations")}
    index_columns = {
        tuple(index.get("column_names") or [])
        for index in inspect(target_engine).get_indexes("reservations")
    }
    column_type = "BIGINT UNSIGNED" if target_engine.dialect.name == "mysql" else "INTEGER"
    with target_engine.begin() as connection:
        if "pickup_location_id" not in columns:
            connection.execute(text(
                f"ALTER TABLE reservations ADD COLUMN pickup_location_id {column_type} NULL"
            ))
        if "return_location_id" not in columns:
            connection.execute(text(
                f"ALTER TABLE reservations ADD COLUMN return_location_id {column_type} NULL"
            ))
        if "pickup_place_id" not in columns:
            connection.execute(text("ALTER TABLE reservations ADD COLUMN pickup_place_id VARCHAR(256) NULL"))
        if "return_place_id" not in columns:
            connection.execute(text("ALTER TABLE reservations ADD COLUMN return_place_id VARCHAR(256) NULL"))
        if ("pickup_location_id",) not in index_columns:
            connection.execute(text(
                "CREATE INDEX ix_reservations_pickup_location_id ON reservations (pickup_location_id)"
            ))
        if ("return_location_id",) not in index_columns:
            connection.execute(text(
                "CREATE INDEX ix_reservations_return_location_id ON reservations (return_location_id)"
            ))


def ensure_payment_demo_columns(target_engine=None):
    """Add a private token hash for demo checkout links to existing payment tables."""
    target_engine = target_engine or engine
    columns = {column["name"] for column in inspect(target_engine).get_columns("payments")}
    indexes = {index.get("name") for index in inspect(target_engine).get_indexes("payments")}
    with target_engine.begin() as connection:
        if "demo_token_hash" not in columns:
            connection.execute(text("ALTER TABLE payments ADD COLUMN demo_token_hash VARCHAR(64) NULL"))
        if "ix_payments_demo_token_hash" not in indexes:
            connection.execute(text(
                "CREATE UNIQUE INDEX ix_payments_demo_token_hash ON payments (demo_token_hash)"
            ))


def ensure_location_search_columns(target_engine=None):
    """Add local catalogue metadata without replacing existing location records."""
    target_engine = target_engine or engine
    columns = {column["name"] for column in inspect(target_engine).get_columns("locations")}
    with target_engine.begin() as connection:
        if "category" not in columns:
            connection.execute(text("ALTER TABLE locations ADD COLUMN category VARCHAR(40) NOT NULL DEFAULT 'service_area'"))
        if "keywords" not in columns:
            connection.execute(text("ALTER TABLE locations ADD COLUMN keywords TEXT NULL"))
        connection.execute(text(
            "UPDATE locations SET category = 'county' WHERE code LIKE 'CA-COUNTY-%' AND (category IS NULL OR category = '' OR category = 'service_area')"
        ))
        connection.execute(text("UPDATE locations SET keywords = COALESCE(keywords, '') WHERE keywords IS NULL"))


ensure_contact_verification_columns()
ensure_customer_profile_columns()
ensure_reservation_location_columns()
ensure_payment_demo_columns()
ensure_location_search_columns()


def ensure_california_service_areas():
    """Seed airports, city hubs and all 58 counties as searchable California locations."""
    locations = []

    airports = [
        ("LAX", "Los Angeles International Airport (LAX)", "Los Angeles", "Terminals 1–8 / Tom Bradley International", "los angeles lax airport terminal tom bradley"),
        ("SFO", "San Francisco International Airport (SFO)", "San Francisco", "Terminals 1, 2, 3 and International", "san francisco sfo airport terminal bay area"),
        ("SAN", "San Diego International Airport (SAN)", "San Diego", "Terminals 1 and 2", "san diego san airport terminal"),
        ("SJC", "San José Mineta International Airport (SJC)", "San Jose", "Terminals A and B / Silicon Valley", "san jose sjc airport terminal silicon valley"),
        ("OAK", "Oakland International Airport (OAK)", "Oakland", "Terminals 1 and 2 / East Bay", "oakland oak airport terminal east bay"),
        ("SNA", "John Wayne Airport — Orange County (SNA)", "Santa Ana", "Terminals A, B and C", "john wayne orange county santa ana sna airport terminal"),
        ("SMF", "Sacramento International Airport (SMF)", "Sacramento", "Terminals A and B", "sacramento smf airport terminal"),
        ("BUR", "Hollywood Burbank Airport (BUR)", "Burbank", "Terminals A and B / Los Angeles area", "hollywood burbank bur airport terminal"),
        ("ONT", "Ontario International Airport (ONT)", "Ontario", "Terminals 2 and 4 / Inland Empire", "ontario ont airport terminal inland empire"),
        ("LGB", "Long Beach Airport (LGB)", "Long Beach", "Main terminal", "long beach lgb airport terminal"),
        ("PSP", "Palm Springs International Airport (PSP)", "Palm Springs", "Main terminal / Coachella Valley", "palm springs psp airport terminal coachella"),
        ("FAT", "Fresno Yosemite International Airport (FAT)", "Fresno", "Main terminal / Central Valley", "fresno yosemite fat airport terminal"),
        ("SBA", "Santa Barbara Airport (SBA)", "Santa Barbara", "Main terminal", "santa barbara sba airport terminal"),
        ("MRY", "Monterey Regional Airport (MRY)", "Monterey", "Main terminal", "monterey mry airport terminal"),
        ("STS", "Charles M. Schulz Sonoma County Airport (STS)", "Santa Rosa", "Sonoma County", "sonoma santa rosa sts airport terminal"),
        ("BFL", "Meadows Field Airport (BFL)", "Bakersfield", "Kern County", "bakersfield bfl airport kern"),
        ("SBP", "San Luis Obispo County Regional Airport (SBP)", "San Luis Obispo", "Central Coast", "san luis obispo sbp airport terminal"),
        ("RDD", "Redding Regional Airport (RDD)", "Redding", "Northern California", "redding rdd airport north california"),
        ("ACV", "California Redwood Coast–Humboldt County Airport (ACV)", "Arcata", "Arcata / Eureka", "arcata eureka acv airport humboldt"),
    ]
    for code, name, city, description, keywords in airports:
        locations.append({
            "code": f"CA-AIRPORT-{code}", "name": name, "city": city,
            "category": "airport",
            "keywords": f"{keywords} {code} aeropuerto airport terminal",
            "address": description,
        })

    city_hubs = [
        ("LA", "Los Angeles — Downtown / Union Station", "Los Angeles", "Downtown / Union Station", "los angeles downtown union station terminal ciudad"),
        ("SMO", "Santa Monica / Venice Beach", "Santa Monica", "West Los Angeles coast", "santa monica venice beach sector"),
        ("BH", "Beverly Hills / West Hollywood", "Beverly Hills", "Los Angeles area", "beverly hills west hollywood los angeles sector"),
        ("PAS", "Pasadena / Glendale", "Pasadena", "San Gabriel Valley", "pasadena glendale san gabriel"),
        ("ANA", "Anaheim / Disneyland Resort", "Anaheim", "Orange County", "anaheim disneyland resort orange county"),
        ("IRV", "Irvine / Newport Beach / Costa Mesa", "Irvine", "Orange County", "irvine newport beach costa mesa orange county"),
        ("SF", "San Francisco — Union Square / Fisherman's Wharf", "San Francisco", "Downtown / ferry terminal", "san francisco union square fishermans wharf ferry terminal"),
        ("SV", "Palo Alto / Mountain View / Cupertino", "Palo Alto", "Silicon Valley", "palo alto mountain view cupertino silicon valley"),
        ("SD", "San Diego — Downtown / Gaslamp / Harbor", "San Diego", "Downtown / cruise terminal", "san diego downtown gaslamp harbor port terminal"),
        ("LJ", "La Jolla / Del Mar", "La Jolla", "North San Diego County", "la jolla del mar north county"),
        ("CLD", "Carlsbad / Oceanside", "Carlsbad", "North County San Diego", "carlsbad oceanside north san diego"),
        ("SAC", "Sacramento — Downtown / Capitol", "Sacramento", "State capital", "sacramento downtown capitol city terminal"),
        ("NAP", "Napa / Sonoma / Santa Rosa", "Napa", "Wine Country", "napa sonoma santa rosa wine country"),
        ("TVL", "South Lake Tahoe / Truckee", "South Lake Tahoe", "Sierra Nevada", "south lake tahoe truckee sierra"),
        ("SCZ", "Santa Cruz / Capitola", "Santa Cruz", "North Monterey Bay", "santa cruz capitola"),
        ("CRM", "Carmel-by-the-Sea / Big Sur", "Carmel", "Central Coast", "carmel by the sea big sur"),
        ("MAL", "Malibu / Calabasas", "Malibu", "North Los Angeles coast", "malibu calabasas los angeles"),
        ("RIV", "Riverside / San Bernardino", "Riverside", "Inland Empire", "riverside san bernardino inland empire"),
        ("TEM", "Temecula / Murrieta", "Temecula", "Temecula Valley", "temecula murrieta valley"),
        ("SCK", "Stockton / Modesto", "Stockton", "Central Valley", "stockton modesto central valley"),
        ("YOS", "Visalia / Merced / Mariposa", "Visalia", "Access to Yosemite and Sequoia", "visalia merced mariposa yosemite sequoia"),
    ]
    for code, name, city, description, keywords in city_hubs:
        locations.append({
            "code": f"CA-CITY-{code}", "name": name, "city": city,
            "category": "city",
            "keywords": f"{keywords} ciudad city sector terminal",
            "address": description,
        })

    california_counties = [
        "Alameda", "Alpine", "Amador", "Butte", "Calaveras", "Colusa",
        "Contra Costa", "Del Norte", "El Dorado", "Fresno", "Glenn",
        "Humboldt", "Imperial", "Inyo", "Kern", "Kings", "Lake", "Lassen",
        "Los Angeles", "Madera", "Marin", "Mariposa", "Mendocino", "Merced",
        "Modoc", "Mono", "Monterey", "Napa", "Nevada", "Orange", "Placer",
        "Plumas", "Riverside", "Sacramento", "San Benito", "San Bernardino",
        "San Diego", "San Francisco", "San Joaquin", "San Luis Obispo",
        "San Mateo", "Santa Barbara", "Santa Clara", "Santa Cruz", "Shasta",
        "Sierra", "Siskiyou", "Solano", "Sonoma", "Stanislaus", "Sutter",
        "Tehama", "Trinity", "Tulare", "Tuolumne", "Ventura", "Yolo", "Yuba",
    ]
    for county in california_counties:
        slug = "-".join(county.upper().split())
        label = f"{county} County"
        locations.append({
            "code": f"CA-COUNTY-{slug}", "name": label, "city": label,
            "category": "county",
            "keywords": f"{county} county condado counties area de servicio",
            "address": "California, United States",
        })

    # Preserve earlier service-area codes to avoid breaking existing reservations.
    legacy_areas = [
        ("CA-LA", "Los Angeles service area", "Los Angeles"),
        ("CA-OC", "Orange County service area", "Irvine"),
        ("CA-SD", "San Diego service area", "San Diego"),
        ("CA-SF", "San Francisco service area", "San Francisco"),
        ("CA-SJ", "San Jose service area", "San Jose"),
        ("CA-SAC", "Sacramento service area", "Sacramento"),
        ("CA-LB", "Long Beach service area", "Long Beach"),
        ("CA-ANA", "Anaheim service area", "Anaheim"),
        ("CA-SB", "Santa Barbara service area", "Santa Barbara"),
        ("CA-PS", "Palm Springs service area", "Palm Springs"),
    ]
    for code, name, city in legacy_areas:
        locations.append({
            "code": code, "name": name, "city": city,
            "category": "service_area",
            "keywords": f"{city} california location service area",
            "address": "",
        })

    with SessionLocal() as session:
        catalogue_codes = {item["code"] for item in locations}
        existing = {
            row.code: row
            for row in session.query(Location).filter(Location.code.in_(catalogue_codes)).all()
        }
        for item in locations:
            row = existing.get(item["code"])
            if row is None:
                session.add(Location(
                    code=item["code"],
                    name=item["name"][:120],
                    city=item["city"][:100],
                    category=item["category"],
                    keywords=item["keywords"][:1000],
                    state_region="California",
                    country_code="US",
                    address=item["address"][:250],
                    timezone="America/Los_Angeles",
                    active=True,
                ))
            else:
                # These reserved catalogue codes have canonical names and search
                # aliases; refreshing them never changes customer reservation IDs.
                row.name = item["name"][:120]
                row.city = item["city"][:100]
                row.category = item["category"]
                row.keywords = item["keywords"][:1000]
                row.state_region = "California"
                row.country_code = "US"
                row.address = item["address"][:250]
                row.timezone = "America/Los_Angeles"

        for row in session.query(Location).filter_by(state_region="California", country_code="US").all():
            if row.code not in catalogue_codes and not row.category:
                row.category = "service_area"
        session.commit()




ensure_california_service_areas()


def hide_default_sample_vehicles():
    sample_slugs = (
        "toyota-prius", "toyota-rav4", "toyota-corolla",
        "toyota-camry", "toyota-highlander", "toyota-sienna",
    )
    with SessionLocal() as session:
        rows = session.query(Vehicle).filter(
            Vehicle.slug.in_(sample_slugs),
            Vehicle.status == "ACTIVE",
        ).all()
        for vehicle in rows:
            vehicle.status = "HIDDEN"
        if rows:
            session.commit()


hide_default_sample_vehicles()


def bootstrap_admin_from_environment():
    """One-time admin provisioning guarded by private Render environment values."""
    if os.getenv("ADMIN_BOOTSTRAP_ON_START", "").strip() != "1":
        return

    token = os.getenv("ADMIN_BOOTSTRAP_TOKEN", "").strip()
    username = os.getenv("ADMIN_BOOTSTRAP_USERNAME", "").strip().casefold()
    password = os.getenv("ADMIN_BOOTSTRAP_PASSWORD", "")
    recovery_code = os.getenv("ADMIN_BOOTSTRAP_RECOVERY_CODE", "")

    if (
        len(token) < 32
        or not re.fullmatch(r"[A-Za-z0-9._-]{3,80}", username)
        or len(password) < 14
        or len(password) > 128
        or len(recovery_code) < 20
        or len(recovery_code) > 160
    ):
        raise RuntimeError("Admin bootstrap was requested but its private values are incomplete or invalid.")

    session = SessionLocal()
    try:
        # Add only the explicitly requested username. Existing administrators
        # remain untouched; an exact username collision is a no-op.
        if session.query(AdminCredential).count() >= MAX_ADMIN_ACCOUNTS:
            print("Admin bootstrap skipped: the five administrator seats are already occupied.")
            return
        if session.query(AdminCredential).filter_by(username=username).first():
            print(f"One-time admin bootstrap skipped: username {username} is already configured.")
            return
        if session.query(User).filter_by(firebase_uid=f"local-admin:{username}").first():
            print(f"One-time admin bootstrap skipped: identity for {username} already exists.")
            return

        clock = datetime.now(timezone.utc).replace(tzinfo=None)
        user = User(
            firebase_uid=f"local-admin:{username}",
            name=username,
            email="",
            phone="",
            phone_verified=False,
            role="admin",
            provider="local_password",
            active=True,
            identity_status="not_started",
            identity_provider="",
            created_at=clock,
            last_login_at=clock,
        )
        session.add(user)
        session.flush()
        session.add(AdminCredential(
            user_id=user.id,
            username=username,
            password_hash=hash_admin_secret(password),
            recovery_code_hash=hash_admin_secret(recovery_code),
            failed_attempts=0,
            recovery_failed_attempts=0,
            created_at=clock,
            password_changed_at=clock,
        ))
        session.commit()
        print(f"One-time admin bootstrap completed for username: {username}")
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()


bootstrap_admin_from_environment()


# ============================================================
# FASTAPI APP
# ============================================================

app = FastAPI(
    title="FRANKEY Rentals Car API",
    version="4.0.0",
    docs_url=None,
    redoc_url=None,
    openapi_url=None,
)

app.add_middleware(
    TrustedHostMiddleware,
    allowed_hosts=TRUSTED_HOSTS,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=FRONTEND_ORIGINS,
    allow_credentials=True,
    allow_methods=[
        "GET",
        "POST",
        "PATCH",
        "DELETE",
    ],
    allow_headers=[
        "Content-Type",
        "X-CSRF-Token",
        "X-Firebase-AppCheck",
    ],
)


# ============================================================
# SECURITY HEADERS
# ============================================================

EDGE_GATE_PUBLIC_PATHS = frozenset({
    "/api/v1/health",
    "/api/v1/webhooks/square",
    "/api/v1/webhooks/persona",
})


def api_requires_edge_key(path: str) -> bool:
    return path.startswith("/api/") and path not in EDGE_GATE_PUBLIC_PATHS


@app.middleware("http")
async def require_cloudflare_origin(request: Request, call_next):
    """Reject direct access to the public API origin; signed webhooks stay public."""
    if ENV == "production" and EDGE_GATE_SECRET:
        path = request.url.path
        if api_requires_edge_key(path):
            supplied = request.headers.get("X-Frankey-Edge-Key", "")
            if not hmac.compare_digest(supplied, EDGE_GATE_SECRET):
                return Response(
                    content=json.dumps({"detail": "Direct API origin access is disabled."}),
                    status_code=403,
                    media_type="application/json",
                    headers={
                        "Cache-Control": "no-store",
                        "X-Content-Type-Options": "nosniff",
                    },
                )
    return await call_next(request)


@app.middleware("http")
async def security_headers(request: Request, call_next):
    cl = request.headers.get("content-length")

    path = request.url.path
    request_limit = MAX_IDENTITY_DOCUMENT_BYTES + 256 * 1024 if path == "/api/v1/account/identity/documents" else MAX_BODY_BYTES
    if cl and int(cl) > request_limit:
        return Response(
            status_code=413,
            content="Request body too large",
        )

    response = await call_next(request)

    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = (
        "strict-origin-when-cross-origin"
    )
    response.headers["Permissions-Policy"] = (
        "camera=(self), microphone=(), geolocation=()"
    )

    response.headers["Cache-Control"] = (
        "no-store"
        if request.url.path.startswith("/api/")
        else "no-cache"
    )

    if ENV == "production":
        response.headers["Strict-Transport-Security"] = (
            "max-age=31536000; includeSubDomains"
        )
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; "
            "frame-ancestors 'none'; "
            "base-uri 'self'; "
            "object-src 'none'"
        )

    return response


# ============================================================
# HELPERS
# ============================================================

def db():
    s = SessionLocal()

    try:
        yield s
    finally:
        s.close()


def now():
    return datetime.now(timezone.utc).replace(tzinfo=None)


def firebase_ready():
    return (
        firebase_admin is not None
        and bool(firebase_admin._apps)
    )


def init_firebase():
    if firebase_admin is None or firebase_admin._apps:
        return

    raw = os.getenv(
        "FIREBASE_SERVICE_ACCOUNT_JSON",
        "",
    ).strip()

    path = os.getenv(
        "FIREBASE_SERVICE_ACCOUNT_PATH",
        "",
    ).strip()

    if raw:
        firebase_admin.initialize_app(
            credentials.Certificate(
                json.loads(raw)
            )
        )

    elif path and os.path.exists(path):
        firebase_admin.initialize_app(
            credentials.Certificate(path)
        )


try:
    init_firebase()
except Exception:
    pass


def new_session(
    s: DBSession,
    user_id: int,
    ttl_seconds: Optional[int] = None,
):
    sid = secrets.token_urlsafe(48)
    csrf = secrets.token_urlsafe(32)

    s.add(
        UserSession(
            id=sid,
            user_id=user_id,
            csrf_token=csrf,
            created_at=now(),
            expires_at=(
                now()
                + __import__("datetime").timedelta(
                    seconds=(ttl_seconds or SESSION_TTL)
                )
            ),
        )
    )

    # SessionLocal uses autoflush=False. Flush the INSERT before returning
    # so the session row is persisted consistently before the transaction
    # continues and downstream code can query it safely.
    s.flush()

    return sid, csrf


def set_cookies(
    response: Response,
    sid: str,
    csrf: str,
    max_age: Optional[int] = None,
):
    secure = ENV == "production"
    cookie_ttl = max_age or SESSION_TTL

    response.set_cookie(
        "ef_session",
        sid,
        httponly=True,
        secure=secure,
        samesite=("none" if secure else "lax"),
        max_age=cookie_ttl,
        path="/",
    )

    response.set_cookie(
        "ef_csrf",
        csrf,
        httponly=False,
        secure=secure,
        samesite=("none" if secure else "lax"),
        max_age=cookie_ttl,
        path="/",
    )


def current_session(
    request: Request,
    s: DBSession,
):
    sid = request.cookies.get("ef_session")

    if not sid:
        return None

    row = (
        s.query(UserSession, User)
        .join(
            User,
            User.id == UserSession.user_id,
        )
        .filter(
            UserSession.id == sid,
            UserSession.revoked_at.is_(None),
            User.active.is_(True),
        )
        .first()
    )

    if not row:
        return None

    sess, user = row

    if sess.expires_at < now():
        return None

    # Customer sessions are tied to a live Firebase identity. If the identity
    # was deleted or disabled in Firebase, invalidate every server session and
    # deactivate the local customer record on the next authenticated request.
    # Rental, payment and audit history is intentionally retained.
    if user.role != "admin" and user.firebase_uid and firebase_auth is not None and firebase_admin is not None and firebase_admin._apps:
        try:
            firebase_record = firebase_auth.get_user(user.firebase_uid)
            if getattr(firebase_record, "disabled", False):
                raise firebase_auth.UserNotFoundError("Firebase account is disabled")
        except firebase_auth.UserNotFoundError:
            revoked_at = now()
            s.query(UserSession).filter(
                UserSession.user_id == user.id,
                UserSession.revoked_at.is_(None),
            ).update(
                {UserSession.revoked_at: revoked_at},
                synchronize_session=False,
            )
            user.active = False
            customer = s.query(Customer).filter_by(user_id=user.id).first()
            if customer:
                customer.status = "INACTIVE"
            s.commit()
            return None
        except Exception:
            # If Firebase cannot confirm the account status, fail closed rather
            # than treating a stale local cookie as a valid customer session.
            logger.warning("Firebase account status check failed; session denied", exc_info=True)
            return None

    # Legacy/Firebase admins are not allowed into the console. Only users with
    # a separate local admin credential may hold an administrator session.
    if user.role == "admin" and s.query(AdminCredential).filter_by(user_id=user.id).first() is None:
        return None

    return sess, user


def require_auth(
    request: Request,
    s: DBSession,
    role: Optional[str] = None,
):
    pair = current_session(request, s)

    if not pair:
        raise HTTPException(
            401,
            "Authentication required",
        )

    sess, user = pair

    if role and user.role != role:
        raise HTTPException(
            403,
            "Forbidden",
        )

    if role == "admin" and s.query(AdminCredential).filter_by(user_id=user.id).first() is None:
        raise HTTPException(403, "Administrator credentials are not configured for this account")

    return sess, user


def require_csrf(
    request: Request,
    sess: UserSession,
):
    token = request.headers.get(
        "X-CSRF-Token",
        "",
    )

    if (
        not token
        or not hmac.compare_digest(
            token,
            sess.csrf_token,
        )
    ):
        raise HTTPException(
            403,
            "Invalid CSRF token",
        )


def california_today() -> date:
    """Use California's calendar day for the rental age and DOB policy."""
    return datetime.now(ZoneInfo("America/Los_Angeles")).date()


def customer_age_on(date_of_birth: Optional[date], reference_date: Optional[date] = None) -> Optional[int]:
    """Calculate age in completed years without rounding up birthdays."""
    if not date_of_birth:
        return None
    today = reference_date or california_today()
    if date_of_birth > today:
        return None
    return today.year - date_of_birth.year - (
        (today.month, today.day) < (date_of_birth.month, date_of_birth.day)
    )


def require_rental_ready(
    request: Request,
    s: DBSession,
    sess: UserSession,
    u: User,
):
    customer = s.query(Customer).filter_by(user_id=u.id).first()
    if not customer:
        raise HTTPException(409, "Complete your FRANKEY registration before making a reservation.")
    if customer.status != "ACTIVE":
        raise HTTPException(403, "Your account verification must be completed before making a reservation.")
    if not user_contact_is_verified(u):
        raise HTTPException(403, "Verify your current phone number or email before making a reservation.")
    age = customer_age_on(customer.date_of_birth)
    if age is None:
        raise HTTPException(409, "Add a valid date of birth to your rental profile before making a reservation.")
    if age < 20:
        raise HTTPException(403, "Frankey RentalsCars requires drivers to be at least 20 years old.")
    if u.identity_status != "verified":
        raise HTTPException(403, "Identity verification is required before making a reservation.")
    require_csrf(request, sess)
    return customer


def audit(
    s,
    request,
    user_id,
    action,
    entity,
    entity_id="",
    details=None,
):
    s.add(
        AuditLog(
            user_id=user_id,
            action=action,
            entity=entity,
            entity_id=str(entity_id),
            ip=(
                request.client.host
                if request.client
                else ""
            ),
            details=details or {},
        )
    )


def notify_user(s, user_id, kind, title, message, link=""):
    """Queue an in-app notification in the same transaction as its event."""
    s.add(UserNotification(
        public_id=f"NTF-{uuid.uuid4().hex[:14].upper()}",
        user_id=int(user_id),
        kind=str(kind)[:40],
        title=str(title).strip()[:140],
        message=str(message).strip()[:500],
        link=str(link or "")[:240],
        is_read=False,
        created_at=now(),
    ))
    # Dispatch native browser/device push only after the database transaction commits.
    s.info.setdefault("_pending_device_push", []).append({
        "user_id": int(user_id),
        "title": str(title).strip()[:140],
        "message": str(message).strip()[:240],
        "link": str(link or "")[:240],
    })


def notify_admins(s, kind, title, message, link=""):
    admin_ids = (
        s.query(User.id)
        .join(AdminCredential, AdminCredential.user_id == User.id)
        .filter(User.role == "admin", User.active.is_(True))
        .all()
    )
    for (admin_id,) in admin_ids:
        notify_user(s, admin_id, kind, title, message, link)



def email_delivery_provider() -> str:
    # Prefer Resend when it is explicitly configured; Brevo remains a fallback
    # for the already verified Frankey sender, while Sender is text-only here.
    if RESEND_API_KEY and RESEND_FROM_EMAIL:
        return "resend"
    if BREVO_API_KEY and BREVO_FROM_EMAIL:
        return "brevo"
    if SENDER_API_TOKEN and SENDER_FROM_EMAIL:
        return "sender"
    return ""


def send_transactional_email(to_email: str, subject: str, html: str, text_body: str = "", *, required: bool = False, attachments: Optional[list[dict]] = None) -> bool:
    """Send one transactional email through Brevo, Sender or Resend, never a marketing list."""
    provider = email_delivery_provider()
    if not provider:
        if required:
            raise HTTPException(
                503,
                {
                    "code": "EMAIL_PROVIDER_NOT_CONFIGURED",
                    "message": "El correo transaccional todavía no está conectado. Completa la conexión de correo y verifica la dirección remitente para habilitar los códigos.",
                },
            )
        return False

    if attachments and provider not in {"brevo", "resend"}:
        if required:
            raise HTTPException(503, {
                "code": "EMAIL_ATTACHMENT_PROVIDER_UNSUPPORTED",
                "message": "El proveedor de correo configurado no admite adjuntar el expediente PDF. Configura Brevo o Resend.",
            })
        return False
    try:
        if provider == "brevo":
            result = httpx.post(
                "https://api.brevo.com/v3/smtp/email",
                headers={
                    "Accept": "application/json",
                    "Content-Type": "application/json",
                    "api-key": BREVO_API_KEY,
                },
                json={
                    "sender": {"name": BREVO_FROM_NAME, "email": BREVO_FROM_EMAIL},
                    "to": [{"email": to_email}],
                    "subject": subject[:180],
                    "htmlContent": html,
                    "textContent": text_body[:10000],
                    **({"attachment": attachments[:2]} if attachments else {}),
                },
                timeout=12.0,
            )
        elif provider == "sender":
            result = httpx.post(
                "https://api.sender.net/v2/message/send",
                headers={
                    "Accept": "application/json",
                    "Content-Type": "application/json",
                    "Authorization": f"Bearer {SENDER_API_TOKEN}",
                },
                json={
                    "from": {"email": SENDER_FROM_EMAIL, "name": SENDER_FROM_NAME},
                    "to": {"email": to_email},
                    "subject": subject[:180],
                    "html": html,
                    "text": text_body[:10000],
                },
                timeout=12.0,
            )
        else:
            result = httpx.post(
                "https://api.resend.com/emails",
                headers={
                    "Accept": "application/json",
                    "Content-Type": "application/json",
                    "Authorization": f"Bearer {RESEND_API_KEY}",
                    "User-Agent": "Frankey-RentalsCars/1.0",
                },
                json={
                    "from": f"{RESEND_FROM_NAME} <{RESEND_FROM_EMAIL}>",
                    "to": [to_email],
                    "subject": subject[:180],
                    "html": html,
                    "text": text_body[:10000],
                    **({
                        "attachments": [
                            {
                                "filename": str(item.get("filename") or item.get("name") or "document.pdf")[:180],
                                "content": item.get("content", ""),
                            }
                            for item in attachments[:2]
                        ]
                    } if attachments else {}),
                },
                timeout=12.0,
            )
        result.raise_for_status()
        return True
    except httpx.HTTPStatusError as exc:
        response = exc.response
        provider_code = ""
        provider_message = ""
        try:
            response_data = response.json()
            if isinstance(response_data, dict):
                provider_code = str(response_data.get("code") or "")[:80]
                provider_message = str(response_data.get("message") or "")[:240]
        except Exception:
            response_data = {}
        provider_message = re.sub(r"[\r\n\t]+", " ", provider_message).strip()
        logger.warning(
            "Transactional email via %s was rejected (HTTP %s, provider_code=%s, provider_message=%s)",
            provider, response.status_code, provider_code or "none", provider_message or "none",
        )
        if required:
            if response.status_code == 401:
                message = "Brevo no aceptó la API key (HTTP 401). Revisa que la clave copiada sea la API key v3 activa y que tenga permiso para correos transaccionales."
            elif response.status_code == 403:
                message = "Brevo bloqueó el envío (HTTP 403). Revisa el permiso de correos transaccionales y el estado de la cuenta."
            elif response.status_code == 400:
                message = "Brevo rechazó los datos del mensaje (HTTP 400). Revisa el remitente activo y la dirección de destino."
            else:
                message = f"Brevo rechazó el mensaje (HTTP {response.status_code}). Revisa el remitente y la configuración de correo."
            raise HTTPException(
                502,
                {"code": "EMAIL_DELIVERY_REJECTED", "message": message, "providerCode": provider_code},
            ) from exc
        return False
    except Exception as exc:
        logger.warning("Transactional email delivery via %s failed (%s)", provider, type(exc).__name__)
        if required:
            raise HTTPException(
                502,
                {
                    "code": "EMAIL_DELIVERY_FAILED",
                    "message": "No se pudo conectar con el proveedor de correo. Revisa la conexión del servicio e inténtalo de nuevo.",
                },
            ) from exc
        return False


def identity_document_cipher():
    if not IDENTITY_DOCUMENT_ENCRYPTION_KEY:
        raise HTTPException(503, "La carga segura de documentos no está habilitada.")
    try:
        return Fernet(IDENTITY_DOCUMENT_ENCRYPTION_KEY.encode("ascii"))
    except (ValueError, TypeError, UnicodeEncodeError) as exc:
        logger.error("Identity document encryption key is invalid")
        raise HTTPException(503, "La carga segura de documentos no está disponible.") from exc


def inspect_identity_document(data: bytes) -> str:
    if data.startswith(b"%PDF-"):
        return "application/pdf"
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    raise HTTPException(415, "Sube un archivo PDF, JPG o PNG válido.")


def send_admin_notification_email(s: DBSession, title: str, message: str, link: str = "") -> None:
    recipients = set(ADMIN_NOTIFICATION_EMAILS)
    for (email,) in (
        s.query(User.email)
        .join(AdminCredential, AdminCredential.user_id == User.id)
        .filter(User.role == "admin", User.active.is_(True), User.email != "")
        .all()
    ):
        if email:
            recipients.add(email.strip().lower())

    # Local administrator accounts may keep recovery addresses separately
    # from their immutable login identity.
    for (email,) in (
        s.query(AdminRecoveryEmail.email)
        .join(AdminCredential, AdminCredential.user_id == AdminRecoveryEmail.user_id)
        .join(User, User.id == AdminCredential.user_id)
        .filter(User.role == "admin", User.active.is_(True))
        .all()
    ):
        if email:
            recipients.add(email.strip().lower())

    for email in sorted(recipients)[:MAX_ADMIN_ACCOUNTS]:
        safe_title = html_lib.escape(str(title)[:140])
        safe_message = html_lib.escape(str(message)[:500])
        safe_link = str(link or "")[:240]
        html = (
            "<div style='font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#17231b'>"
            "<h2>Frankey RentalsCars</h2>"
            f"<h3>{safe_title}</h3><p>{safe_message}</p>"
            + (f"<p><a href='{ADMIN_CONSOLE_ORIGIN}{safe_link}'>Abrir panel</a></p>" if safe_link.startswith("/") else "")
            + "</div>"
        )
        send_transactional_email(
            email,
            f"Frankey RentalsCars · {safe_title}",
            html,
            f"{safe_title}\n{safe_message}",
        )


def send_customer_notification_email(s: DBSession, user_id: int, title: str, message: str, link: str = "") -> None:
    customer_user = s.get(User, int(user_id))
    if not customer_user or not customer_user.email:
        return
    safe_link = str(link or "")[:240]
    safe_title = html_lib.escape(str(title)[:140])
    safe_message = html_lib.escape(str(message)[:500])
    html = (
        "<div style='font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#17231b'>"
        "<h2>Frankey RentalsCars</h2>"
        f"<h3>{safe_title}</h3><p>{safe_message}</p>"
        + (f"<p><a href='{FRONTEND_ORIGIN.rstrip('/')}{safe_link}'>Ver mi cuenta</a></p>" if safe_link.startswith("/") else "")
        + "</div>"
    )
    send_transactional_email(
        customer_user.email,
        f"Frankey RentalsCars · {str(title)[:140]}",
        html,
        f"{str(title)[:140]}\n{str(message)[:500]}",
    )


def send_admin_push_notifications(s: DBSession, title: str, message: str, link: str = "") -> None:
    """Deliver admin alerts to subscriptions created by either legacy or unified device settings."""
    if not (webpush and VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY):
        return

    subscriptions = []
    legacy_rows = (
        s.query(AdminPushSubscription)
        .join(User, User.id == AdminPushSubscription.user_id)
        .join(AdminCredential, AdminCredential.user_id == User.id)
        .filter(User.role == "admin", User.active.is_(True))
        .limit(MAX_ADMIN_ACCOUNTS * 5)
        .all()
    )
    subscriptions.extend(("legacy", row) for row in legacy_rows)

    unified_rows = (
        s.query(UserPushSubscription)
        .join(User, User.id == UserPushSubscription.user_id)
        .join(AdminCredential, AdminCredential.user_id == User.id)
        .filter(User.role == "admin", User.active.is_(True))
        .limit(MAX_ADMIN_ACCOUNTS * 5)
        .all()
    )
    subscriptions.extend(("unified", row) for row in unified_rows)

    payload = json.dumps({
        "title": str(title)[:140],
        "body": str(message)[:240],
        "url": link if isinstance(link, str) and link.startswith("/") else "/panel?section=notifications",
    })
    removed = False
    seen_endpoints = set()
    for source, subscription in subscriptions:
        if subscription.endpoint in seen_endpoints:
            continue
        seen_endpoints.add(subscription.endpoint)
        try:
            webpush(
                subscription_info={
                    "endpoint": subscription.endpoint,
                    "keys": {"p256dh": subscription.p256dh, "auth": subscription.auth},
                },
                data=payload,
                vapid_private_key=VAPID_PRIVATE_KEY,
                vapid_claims={"sub": VAPID_SUBJECT},
                ttl=3600,
                timeout=5,
            )
        except WebPushException as exc:
            status = getattr(getattr(exc, "response", None), "status_code", None)
            logger.warning("Admin push delivery failed (%s)", status or type(exc).__name__)
            if status in {404, 410}:
                s.delete(subscription)
                removed = True
        except Exception as exc:
            logger.warning("Admin push delivery failed (%s)", type(exc).__name__)
    if removed:
        s.commit()


 
def send_user_device_push_notifications(s: DBSession, user_id: int, title: str, message: str, link: str = "") -> None:
    """Deliver native push to every opted-in device belonging to a user."""
    if not (webpush and VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY):
        return

    subscriptions = s.query(UserPushSubscription).filter_by(user_id=int(user_id)).limit(12).all()
    removed = False
    payload = json.dumps({
        "title": str(title)[:140],
        "body": str(message)[:240],
        "url": link if isinstance(link, str) and link.startswith("/") else "/account?tab=notifications",
    })
    for subscription in subscriptions:
        try:
            webpush(
                subscription_info={
                    "endpoint": subscription.endpoint,
                    "keys": {"p256dh": subscription.p256dh, "auth": subscription.auth},
                },
                data=payload,
                vapid_private_key=VAPID_PRIVATE_KEY,
                vapid_claims={"sub": VAPID_SUBJECT},
                ttl=3600,
                timeout=5,
            )
        except WebPushException as exc:
            status = getattr(getattr(exc, "response", None), "status_code", None)
            logger.warning("Device push delivery failed (%s)", status or type(exc).__name__)
            if status in {404, 410}:
                s.delete(subscription)
                removed = True
        except Exception as exc:
            logger.warning("Device push delivery failed (%s)", type(exc).__name__)
    if removed:
        s.commit()


@event.listens_for(DBSession, "after_commit")
def dispatch_pending_user_device_push(session):
    pending = session.info.pop("_pending_device_push", [])
    if not pending:
        return
    for item in pending:
        push_session = SessionLocal()
        try:
            send_user_device_push_notifications(
                push_session,
                item["user_id"],
                item["title"],
                item["message"],
                item["link"],
            )
        except Exception as exc:
            logger.warning("Device push dispatch failed (%s)", type(exc).__name__)
        finally:
            push_session.close()


@event.listens_for(DBSession, "after_rollback")
def clear_pending_user_device_push(session):
    session.info.pop("_pending_device_push", None)


def dispatch_admin_notification(
    title: str,
    email_message: str,
    push_message: str,
    link: str = "",
) -> None:
    """Deliver external admin alerts after the source request has already returned."""
    session = SessionLocal()
    try:
        send_admin_notification_email(session, title, email_message, link)
        send_admin_push_notifications(session, title, push_message, link)
    except Exception as exc:
        logger.warning("Admin notification dispatch failed (%s)", type(exc).__name__)
    finally:
        session.close()


def dispatch_customer_notification_email(
    user_id: int,
    title: str,
    message: str,
    link: str = "",
) -> None:
    session = SessionLocal()
    try:
        send_customer_notification_email(session, user_id, title, message, link)
    except Exception as exc:
        logger.warning("Customer notification dispatch failed (%s)", type(exc).__name__)
    finally:
        session.close()


REGISTRATION_EMAIL_CODE_HASH_ITERATIONS = 300_000


def registration_email_code_hash(firebase_uid: str, salt: str, code: str) -> str:
    salt_bytes = bytes.fromhex(salt)
    digest = hashlib.pbkdf2_hmac(
        "sha256",
        f"{firebase_uid}:{code}".encode("utf-8"),
        salt_bytes,
        REGISTRATION_EMAIL_CODE_HASH_ITERATIONS,
        dklen=32,
    )
    return digest.hex()


_AUTH_IP_WINDOW_SECONDS = 15 * 60
_AUTH_IP_MAX_ATTEMPTS = 20
_AUTH_IP_ATTEMPTS: dict[str, list[float]] = {}
_AUTH_IP_LOCK = threading.Lock()


def enforce_auth_ip_rate_limit(request: Request) -> None:
    ip = (request.headers.get("CF-Connecting-IP") or (request.client.host if request.client else "unknown"))[:64]
    current = time.monotonic()
    with _AUTH_IP_LOCK:
        attempts = [stamp for stamp in _AUTH_IP_ATTEMPTS.get(ip, []) if current - stamp < _AUTH_IP_WINDOW_SECONDS]
        if len(attempts) >= _AUTH_IP_MAX_ATTEMPTS:
            _AUTH_IP_ATTEMPTS[ip] = attempts
            raise HTTPException(429, "Demasiados intentos de acceso. Espera 15 minutos.")
        attempts.append(current)
        _AUTH_IP_ATTEMPTS[ip] = attempts
        if len(_AUTH_IP_ATTEMPTS) > 5000:
            for old_ip in list(_AUTH_IP_ATTEMPTS)[:1000]:
                if not _AUTH_IP_ATTEMPTS[old_ip] or current - _AUTH_IP_ATTEMPTS[old_ip][-1] >= _AUTH_IP_WINDOW_SECONDS:
                    _AUTH_IP_ATTEMPTS.pop(old_ip, None)


# ============================================================
# SCHEMAS
# ============================================================

class FirebaseExchange(BaseModel):
    id_token: str = Field(
        min_length=20,
        max_length=5000,
    )

    # "register" is retained for compatibility with older clients but is now
    # read-only. New FRANKEY customer records are created only by the final
    # registration-complete endpoint after every required onboarding step.
    mode: Literal["login", "register", "check"] = "login"

    profile_name: str = Field(
        default="",
        max_length=160,
    )

    website: str = Field(default="", max_length=200)


class RegistrationCompletePayload(BaseModel):
    id_token: str = Field(min_length=20, max_length=5000)
    profile_name: str = Field(min_length=2, max_length=160)
    phone: str = Field(min_length=8, max_length=40)
    date_of_birth: date
    verification_method: Literal["phone", "email"] = "phone"
    privacy_version: str = Field(min_length=1, max_length=40)
    terms_version: str = Field(min_length=1, max_length=40)
    marketing_opt_in: bool = False


class AdminLoginPayload(BaseModel):
    username: str = Field(
        min_length=3,
        max_length=80,
        pattern=r"^[A-Za-z0-9._-]{3,80}$",
    )
    password: str = Field(min_length=14, max_length=128)
    website: str = Field(default="", max_length=200)


class AdminBootstrapPayload(BaseModel):
    username: str = Field(min_length=3, max_length=80, pattern=r"^[A-Za-z0-9._-]{3,80}$")
    password: str = Field(min_length=14, max_length=128)


class RegistrationEmailCodeRequest(BaseModel):
    id_token: str = Field(min_length=20, max_length=5000)


class RegistrationEmailCodeVerify(RegistrationEmailCodeRequest):
    code: str = Field(min_length=6, max_length=6, pattern=r"^[0-9]{6}$")


class IdentityDocumentReviewPayload(BaseModel):
    status: Literal["verified", "failed"]
    reason: str = Field(default="", max_length=500)


class RentalPrivacyNoticeSignPayload(BaseModel):
    version: str = Field(min_length=8, max_length=64)
    notice_hash: str = Field(min_length=64, max_length=64, pattern=r"^[0-9a-f]{64}$")
    signer_name: str = Field(min_length=2, max_length=160)
    signature_intent: bool
    signature_paths: list[str] = Field(min_length=1, max_length=20)


class RentalAgreementSignPayload(BaseModel):
    agreement_hash: str = Field(min_length=64, max_length=64, pattern=r"^[0-9a-f]{64}$")
    signer_name: str = Field(min_length=2, max_length=160)
    signature_intent: bool
    signature_paths: list[str] = Field(min_length=1, max_length=20)


class AdminPushSubscriptionPayload(BaseModel):
    endpoint: str = Field(min_length=20, max_length=2048)
    keys: dict = Field()


class AdminRecoveryPayload(BaseModel):
    username: str = Field(
        min_length=3,
        max_length=80,
        pattern=r"^[A-Za-z0-9._-]{3,80}$",
    )
    recovery_code: str = Field(min_length=20, max_length=160)
    new_password: str = Field(min_length=14, max_length=128)


class AdminRecoveryEmailStartPayload(BaseModel):
    username: str = Field(min_length=3, max_length=80, pattern=r"^[A-Za-z0-9._-]{3,80}$")
    recovery_code: str = Field(min_length=20, max_length=160)


class AdminRecoveryEmailBindStartPayload(BaseModel):
    email: str = Field(min_length=5, max_length=254, pattern=r"^[^\s@]+@[^\s@]+\.[^\s@]{2,}$")


class AdminRecoveryEmailBindCompletePayload(BaseModel):
    code: str = Field(min_length=6, max_length=6, pattern=r"^[0-9]{6}$")

class AdminRecoveryEmailCompletePayload(BaseModel):
    username: str = Field(min_length=3, max_length=80, pattern=r"^[A-Za-z0-9._-]{3,80}$")
    code: str = Field(min_length=6, max_length=6, pattern=r"^[0-9]{6}$")
    new_password: str = Field(min_length=14, max_length=128)


class LocationResolvePayload(BaseModel):
    place_id: str = Field(min_length=10, max_length=256)


class ContactInquiryCreate(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    email: str = Field(default="", max_length=254)
    phone: str = Field(default="", max_length=40)
    message: str = Field(min_length=10, max_length=2000)
    website: str = Field(default="", max_length=200)


class ContactInquiryStatusPatch(BaseModel):
    status: Literal["PENDING", "IN_PROGRESS", "RESOLVED"]


class MaintenanceCreate(BaseModel):
    vehicle_id: int = Field(gt=0)
    start_at: datetime
    end_at: datetime
    reason: str = Field(min_length=3, max_length=240)


class MaintenanceStatusPatch(BaseModel):
    status: Literal["ACTIVE", "CANCELLED"]


class SiteConfigurationPatch(BaseModel):
    content: Optional[dict] = None
    settings: Optional[dict] = None


class LocationAdminPayload(BaseModel):
    code: str = Field(min_length=2, max_length=40, pattern=r"^[A-Za-z0-9_-]{2,40}$")
    name: str = Field(min_length=2, max_length=120)
    city: str = Field(default="", max_length=100)
    state_region: str = Field(default="", max_length=100)
    country_code: str = Field(default="US", min_length=2, max_length=2, pattern=r"^[A-Za-z]{2}$")
    address: str = Field(default="", max_length=250)
    phone: str = Field(default="", max_length=40)
    timezone: str = Field(default="America/Los_Angeles", min_length=3, max_length=64)
    active: bool = True


class CustomerReviewCreate(BaseModel):
    reservation_id: str = Field(min_length=4, max_length=64)
    rating: int = Field(ge=1, le=5)
    quote: str = Field(min_length=10, max_length=1200)


class ReviewStatusPatch(BaseModel):
    status: Literal["PUBLISHED", "HIDDEN", "REJECTED"]


class ReservationStatusPatch(BaseModel):
    status: Literal["PENDING", "CONFIRMED", "REJECTED", "CANCELLED", "ACTIVE", "COMPLETED"]
    reason: str = Field(default="", max_length=500)


class VehicleIn(BaseModel):
    name: str = Field(
        min_length=2,
        max_length=160,
    )

    slug: str = Field(
        min_length=2,
        max_length=180,
    )

    category: str = ""
    transmission: str = "Automatic"
    fuel: str = ""

    seats: int = Field(
        default=5,
        ge=1,
        le=20,
    )

    price_per_day: Decimal = Field(
        default=0,
        ge=0,
    )

    location: str = ""
    status: str = "ACTIVE"
    image_url: str = ""
    metadata_json: dict = {}


class ReservationIn(BaseModel):
    vehicle_id: int = Field(gt=0)
    pickup_at: datetime
    return_at: datetime
    pickup_location_id: Optional[int] = Field(default=None, gt=0)
    return_location_id: Optional[int] = Field(default=None, gt=0)
    pickup_place_id: Optional[str] = Field(default=None, min_length=10, max_length=256, pattern=r"^[A-Za-z0-9_-]+$")
    return_place_id: Optional[str] = Field(default=None, min_length=10, max_length=256, pattern=r"^[A-Za-z0-9_-]+$")
    notes: str = Field(default="", max_length=1000)
    currency: Literal["USD"] = "USD"


class DemoPaymentDecision(BaseModel):
    decision: Literal["APPROVED", "DECLINED"] = "APPROVED"
    method: Literal["card", "bank", "wallet"] = "card"


class ProfilePatch(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    phone: str = Field(min_length=8, max_length=40)
    date_of_birth: Optional[date] = None


class PhoneVerificationPayload(BaseModel):
    id_token: str = Field(min_length=20, max_length=5000)


class ConsentPayload(BaseModel):
    privacy_version: str = Field(default=PRIVACY_VERSION, min_length=1, max_length=40)
    terms_version: str = Field(default=TERMS_VERSION, min_length=1, max_length=40)
    marketing_opt_in: bool = False


class IdentityStart(BaseModel):
    pass


# ============================================================
# HEALTH
# ============================================================

@app.post("/api/v1/contact")
def create_contact_inquiry(
    payload: ContactInquiryCreate,
    request: Request,
    background_tasks: BackgroundTasks,
    s: DBSession = Depends(db),
):
    enforce_contact_ip_rate_limit(request)
    if payload.website.strip():
        return {"ok": True}
    email = payload.email.strip().lower()
    phone = payload.phone.strip()
    if not email and not phone:
        raise HTTPException(422, "Provide an email address or phone number")
    if email and not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email):
        raise HTTPException(422, "Enter a valid email address")
    name = payload.name.strip()
    message = payload.message.strip()
    if len(name) < 2 or len(message) < 10:
        raise HTTPException(422, "Name and message are required")
    row = ContactInquiry(public_id=f"INQ-{uuid.uuid4().hex[:12].upper()}", name=name, email=email, phone=phone, message=message, status="PENDING")
    s.add(row)
    s.flush()
    notify_admins(s, "inquiry", "Nueva consulta de contacto", f"{name}: {message[:180]}", "/panel?section=support")
    s.commit()
    background_tasks.add_task(
        dispatch_admin_notification,
        "Nueva consulta de contacto",
        f"{name}: {message[:180]}",
        "Abre el panel para revisar la nueva consulta.",
        "/panel?section=support",
    )
    return {"ok": True, "id": row.public_id, "status": row.status}


@app.get("/api/v1/site-config")
def public_site_configuration(s: DBSession = Depends(db)):
    row = s.get(SiteConfiguration, 1)
    return {"content": row.content_json or {}, "settings": row.settings_json or {}} if row else {"content": {}, "settings": {}}


@app.get("/api/v1/health")
def health():
    # Public health is intentionally minimal; integration and database details
    # remain available only through authenticated administrator diagnostics.
    return {"ok": True}

# ============================================================
# AUTH
# ============================================================

def user_contact_is_verified(u: User) -> bool:
    """Treat the recorded phone or email verification method as the account's contact proof."""
    return bool(getattr(u, "contact_verified", False) or getattr(u, "phone_verified", False))


def _user_registration_state(s: DBSession, u: User):
    customer = (
        s.query(Customer)
        .filter_by(user_id=u.id)
        .first()
    )
    consent_row = (
        s.query(UserConsent)
        .filter_by(user_id=u.id)
        .first()
    )

    privacy_required = (
        consent_row is None
        or consent_row.privacy_version != PRIVACY_VERSION
        or consent_row.terms_version != TERMS_VERSION
    )

    # A customer can verify either their phone or their email as the
    # registration contact channel. The original phone_verified flag remains
    # specific to phone and is never set by an email code.
    profile_required = (
        not u.name.strip()
        or (not u.email.strip() and u.provider != "phone")
        or not u.phone.strip()
        or not customer
        or not customer.date_of_birth
    )
    contact_verified = user_contact_is_verified(u)
    phone_required = bool(u.phone.strip()) and not contact_verified

    if not customer:
        status = "registration_required"
    elif profile_required:
        status = "profile_required"
    elif phone_required:
        status = "phone_verification_required"
    elif privacy_required:
        status = "consent_required"
    elif REQUIRE_IDENTITY_FOR_REGISTRATION and u.identity_status != "verified":
        status = "identity_required"
    else:
        status = "active"

    return customer, consent_row, privacy_required, profile_required, status


def _auth_user_payload(s: DBSession, u: User):
    customer, consent_row, privacy_required, profile_required, registration_status = _user_registration_state(s, u)
    return {
        "id": u.id,
        "name": u.name,
        "email": u.email,
        "phone": u.phone,
        "dateOfBirth": customer.date_of_birth.isoformat() if customer and customer.date_of_birth else "",
        "phoneVerified": bool(u.phone_verified),
        "contactVerified": bool(getattr(u, "contact_verified", False) or u.phone_verified),
        "contactVerificationMethod": getattr(u, "contact_verification_method", "") or ("phone" if u.phone_verified else ""),
        "role": u.role,
        "provider": u.provider,
        "identityStatus": u.identity_status,
        "identityProvider": u.identity_provider,
        "privacyRequired": privacy_required,
        "privacyVersion": consent_row.privacy_version if consent_row else "",
        "termsVersion": consent_row.terms_version if consent_row else "",
        "registrationStatus": registration_status,
        "registrationRequired": (
            u.role == "client"
            and registration_status != "active"
        ),
        "accountActive": registration_status == "active",
        "customerStatus": customer.status if customer else "",
        "profileRequired": profile_required,
    }


@app.get("/api/v1/auth/me")
def me(
    request: Request,
    s: DBSession = Depends(db),
):
    pair = current_session(request, s)

    if not pair:
        return {
            "authenticated": False,
            "user": None,
        }

    _, u = pair

    return {
        "authenticated": True,
        "user": _auth_user_payload(s, u),
    }


def _find_user_for_firebase_identity(
    s: DBSession,
    uid: str,
    email: str,
    phone: str,
    identity_verified: bool,
):
    identity = (
        s.query(UserIdentity)
        .filter_by(firebase_uid=uid)
        .first()
    )
    if identity:
        user = s.get(User, identity.user_id)
        return user, identity, "identity"

    user = (
        s.query(User)
        .filter_by(firebase_uid=uid)
        .first()
    )
    if user:
        identity = UserIdentity(
            user_id=user.id,
            firebase_uid=uid,
            provider=user.provider or "unknown",
            email=email or user.email,
            phone=phone or user.phone,
            verified=identity_verified,
            created_at=now(),
            last_seen_at=now(),
        )
        s.add(identity)
        s.flush()
        return user, identity, "legacy_uid"

    candidates = []
    if email and identity_verified:
        candidates = (
            s.query(User)
            .filter(func.lower(User.email) == email)
            .all()
        )
    elif phone and identity_verified:
        candidates = (
            s.query(User)
            .filter(User.phone == phone)
            .all()
        )

    if len(candidates) > 1:
        raise HTTPException(
            409,
            {
                "code": "ACCOUNT_EXISTS",
                "message": "Ya hay una cuenta de FRANKEY vinculada con los datos que verificaste. Inicia sesión o recupera el acceso para continuar.",
            },
        )

    if candidates:
        user = candidates[0]
        identity = UserIdentity(
            user_id=user.id,
            firebase_uid=uid,
            provider="",
            email=email or user.email,
            phone=phone or user.phone,
            verified=identity_verified,
            created_at=now(),
            last_seen_at=now(),
        )
        s.add(identity)
        s.flush()
        return user, identity, "linked"

    return None, None, "none"


def _verified_registration_candidate(
    s: DBSession,
    uid: str,
    email: str,
    phone: str,
) -> Optional[User]:
    """Read-only lookup used before creating an account; never links or writes identities."""
    candidates: dict[int, User] = {}

    direct = s.query(User).filter_by(firebase_uid=uid).first()
    if direct:
        candidates[direct.id] = direct

    identity_matches = (
        s.query(User)
        .join(UserIdentity, UserIdentity.user_id == User.id)
        .filter(UserIdentity.firebase_uid == uid)
        .all()
    )
    for match in identity_matches:
        candidates[match.id] = match

    if email:
        email_matches = s.query(User).filter(func.lower(User.email) == email).all()
        for match in email_matches:
            candidates[match.id] = match
        identity_email_matches = (
            s.query(User)
            .join(UserIdentity, UserIdentity.user_id == User.id)
            .filter(func.lower(UserIdentity.email) == email)
            .all()
        )
        for match in identity_email_matches:
            candidates[match.id] = match

    if phone:
        phone_matches = s.query(User).filter(User.phone == phone).all()
        for match in phone_matches:
            candidates[match.id] = match
        identity_phone_matches = (
            s.query(User)
            .join(UserIdentity, UserIdentity.user_id == User.id)
            .filter(UserIdentity.phone == phone)
            .all()
        )
        for match in identity_phone_matches:
            candidates[match.id] = match

    if len(candidates) > 1:
        raise HTTPException(
            409,
            {
                "code": "ACCOUNT_EXISTS",
                "message": "Ya hay una cuenta de FRANKEY vinculada con los datos que verificaste. Inicia sesión o recupera el acceso para continuar.",
            },
        )
    return next(iter(candidates.values()), None)


@app.post("/api/v1/auth/firebase")
def exchange_firebase(
    payload: FirebaseExchange,
    request: Request,
    response: Response,
    s: DBSession = Depends(db),
):
    enforce_auth_ip_rate_limit(request)
    if payload.website.strip():
        raise HTTPException(401, "No se pudo validar la identidad.")
    verify_firebase_app_check(request)
    try:
        decoded = verify_firebase_id_token(payload.id_token)
    except Exception as exc:
        raise HTTPException(
            401,
            "Invalid or expired Firebase identity token",
        ) from exc

    uid = decoded.get("uid") or decoded.get("sub")
    email = (decoded.get("email") or "").lower().strip()
    phone = (decoded.get("phone_number") or "").strip()
    provider = (
        decoded.get("firebase", {})
        .get("sign_in_provider")
        or "unknown"
    )
    email_verified = bool(decoded.get("email_verified"))
    identity_verified = email_verified or provider == "phone"

    if not uid:
        raise HTTPException(401, "Firebase token has no user identity")

    # Registration checks are deliberately read-only. They only detect an
    # already completed FRANKEY account; they do not insert a User, Customer,
    # identity, consent, audit record or session.
    if payload.mode in {"register", "check"}:
        if provider == "password" and not email_verified and payload.mode == "check":
            raise HTTPException(
                403,
                {
                    "code": "EMAIL_NOT_VERIFIED",
                    "message": "Verifica tu correo electrónico antes de continuar.",
                },
            )
        candidate = _verified_registration_candidate(
            s,
            uid,
            email if email_verified else "",
            phone if identity_verified else "",
        )
        if candidate is not None:
            if candidate.role == "admin":
                raise HTTPException(
                    403,
                    "Administrator accounts must use the separate administrator sign-in.",
                )
            customer, _, _, _, registration_status = _user_registration_state(s, candidate)
            if customer and customer.status == "ACTIVE" and registration_status == "active":
                raise HTTPException(
                    409,
                    {
                        "code": "ACCOUNT_EXISTS",
                        "message": "Ya existe una cuenta registrada con este correo. Inicia sesión para continuar.",
                    },
                )
        return {
            "registrationRequired": True,
            "email": email,
            "profileName": decoded.get("name") or "",
            "provider": provider,
        }

    if provider == "password" and not email_verified:
        raise HTTPException(
            403,
            {
                "code": "EMAIL_NOT_VERIFIED",
                "message": "Verifica tu correo electrónico antes de iniciar sesión.",
            },
        )

    # Resolve the verified identity without writes first. Incomplete legacy
    # customers are sent back through onboarding without adding a provider link
    # or opening a server session before the final registration transaction.
    login_candidate = _verified_registration_candidate(
        s,
        uid,
        email if identity_verified else "",
        phone if identity_verified else "",
    )
    if login_candidate is None:
        raise HTTPException(
            409,
            {
                "code": "REGISTRATION_REQUIRED",
                "message": "Completa el registro de FRANKEY antes de continuar.",
                "email": email,
            },
        )
    if login_candidate.role == "admin":
        raise HTTPException(
            403,
            "Administrator accounts must use the separate administrator sign-in.",
        )
    if not login_candidate.active:
        raise HTTPException(403, "Esta cuenta está desactivada. Contacta con soporte.")
    login_customer, _, _, _, login_registration_status = _user_registration_state(s, login_candidate)
    if (
        login_customer is None
        or login_customer.status != "ACTIVE"
        or login_registration_status != "active"
    ):
        raise HTTPException(
            409,
            {
                "code": "REGISTRATION_REQUIRED",
                "message": "Completa todos los pasos del registro de FRANKEY antes de iniciar sesión.",
                "email": email,
            },
        )

    u, identity, match_type = _find_user_for_firebase_identity(
        s,
        uid,
        email,
        phone,
        identity_verified,
    )

    if u is not None and u.role == "admin":
        raise HTTPException(
            403,
            "Administrator accounts must use the separate administrator sign-in.",
        )

    if u is None:
        raise HTTPException(
            409,
            {
                "code": "REGISTRATION_REQUIRED",
                "message": "Completa el registro de FRANKEY antes de continuar.",
                "email": email,
            },
        )

    if not u.active:
        raise HTTPException(403, "Esta cuenta está desactivada. Contacta con soporte.")

    u.last_login_at = now()
    if identity:
        identity.provider = provider
        identity.email = email or identity.email
        identity.phone = phone or identity.phone
        identity.verified = identity.verified or identity_verified
        identity.last_seen_at = now()

    sid, csrf = new_session(s, u.id)
    audit(
        s,
        request,
        u.id,
        "login",
        "users",
        u.id,
        {"provider": provider, "matchType": match_type},
    )
    s.commit()
    set_cookies(response, sid, csrf)
    return {
        "user": _auth_user_payload(s, u),
        "sessionCreated": True,
        "requiresVerification": False,
    }



@app.get("/api/v1/auth/registration/options")
def registration_options():
    return {"emailCodeEnabled": bool(email_delivery_provider()), "emailLinkVerificationAvailable": True, "emailCodeLength": 6, "emailCodeExpirySeconds": 600}


@app.post("/api/v1/auth/registration/email-code")
def send_registration_email_code(
    payload: RegistrationEmailCodeRequest,
    request: Request,
    s: DBSession = Depends(db),
):
    enforce_auth_ip_rate_limit(request)
    verify_firebase_app_check(request)
    try:
        decoded = verify_firebase_id_token(payload.id_token)
    except Exception as exc:
        raise HTTPException(401, "La sesión de registro expiró. Inicia sesión de nuevo.") from exc

    uid = decoded.get("uid") or decoded.get("sub")
    email = (decoded.get("email") or "").strip().lower()
    provider = decoded.get("firebase", {}).get("sign_in_provider") or "unknown"
    if not uid or not email or provider not in {"password", "google.com"}:
        raise HTTPException(422, "Esta cuenta no tiene un correo compatible con la verificación.")
    if not email_delivery_provider():
        raise HTTPException(
            503,
            {
                "code": "EMAIL_PROVIDER_NOT_CONFIGURED",
                "message": "La verificación por código no está habilitada. El cliente puede usar el enlace de verificación de Firebase.",
            },
        )

    challenge = (
        s.query(RegistrationEmailCode)
        .filter_by(firebase_uid=uid)
        .with_for_update()
        .first()
    )
    clock = now()
    if challenge and challenge.verified_at and challenge.expires_at > clock:
        return {"ok": True, "alreadyVerified": True}
    if challenge and challenge.sent_at > clock - __import__("datetime").timedelta(seconds=45):
        raise HTTPException(429, "Espera 45 segundos antes de solicitar otro código.")
    if challenge and challenge.attempts >= 5 and challenge.expires_at > clock:
        raise HTTPException(429, "Se agotaron los intentos. Solicita un nuevo código más tarde.")

    code = f"{secrets.randbelow(1_000_000):06d}"
    salt = secrets.token_hex(16)
    expires_at = clock + timedelta(minutes=10)
    if challenge is None:
        challenge = RegistrationEmailCode(
            firebase_uid=uid,
            email=email,
            code_hash=registration_email_code_hash(uid, salt, code),
            code_salt=salt,
            attempts=0,
            sent_at=clock,
            expires_at=expires_at,
            created_at=clock,
        )
        s.add(challenge)
    else:
        challenge.email = email
        challenge.code_hash = registration_email_code_hash(uid, salt, code)
        challenge.code_salt = salt
        challenge.attempts = 0
        challenge.sent_at = clock
        challenge.expires_at = expires_at
        challenge.verified_at = None

    html = (
        "<div style='font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#17231b'>"
        "<h2>Frankey RentalsCars</h2><p>Usa este código para confirmar tu correo y completar tu cuenta:</p>"
        f"<div style='font-size:32px;font-weight:800;letter-spacing:8px;padding:18px;background:#f1f5f2;border-radius:12px'>{code}</div>"
        "<p>El código vence en 10 minutos. No lo compartas con nadie.</p>"
        "</div>"
    )
    try:
        send_transactional_email(
            email,
            "Tu código de verificación · Frankey RentalsCars",
            html,
            f"Tu código de verificación es {code}. Vence en 10 minutos. No lo compartas.",
            required=True,
        )
        s.commit()
    except Exception:
        s.rollback()
        raise
    return {"ok": True, "expiresInSeconds": 600}


@app.post("/api/v1/auth/registration/email-code/verify")
def verify_registration_email_code(
    payload: RegistrationEmailCodeVerify,
    request: Request,
    s: DBSession = Depends(db),
):
    enforce_auth_ip_rate_limit(request)
    verify_firebase_app_check(request)
    try:
        decoded = verify_firebase_id_token(payload.id_token)
    except Exception as exc:
        raise HTTPException(401, "La sesión de registro expiró. Inicia sesión de nuevo.") from exc

    uid = decoded.get("uid") or decoded.get("sub")
    email = (decoded.get("email") or "").strip().lower()
    if not uid or not email:
        raise HTTPException(401, "No pudimos identificar el correo de esta cuenta.")

    challenge = (
        s.query(RegistrationEmailCode)
        .filter_by(firebase_uid=uid, email=email)
        .with_for_update()
        .first()
    )
    clock = now()
    if not challenge:
        raise HTTPException(409, "Solicita primero un código de verificación.")
    if challenge.verified_at:
        return {"ok": True, "emailVerified": True}
    if challenge.expires_at <= clock:
        raise HTTPException(410, "El código venció. Solicita uno nuevo.")
    if challenge.attempts >= 5:
        raise HTTPException(429, "Se agotaron los intentos. Solicita un código nuevo.")

    expected = registration_email_code_hash(uid, challenge.code_salt, payload.code.strip())
    if not hmac.compare_digest(expected, challenge.code_hash):
        challenge.attempts += 1
        s.commit()
        raise HTTPException(400, "El código no es válido. Revisa el mensaje e inténtalo otra vez.")

    challenge.verified_at = clock
    challenge.expires_at = clock + __import__("datetime").timedelta(hours=24)
    s.commit()
    return {"ok": True, "emailVerified": True}


@app.post("/api/v1/auth/registration/complete")
def complete_customer_registration(
    payload: RegistrationCompletePayload,
    request: Request,
    response: Response,
    s: DBSession = Depends(db),
):
    """Atomically create/activate a FRANKEY customer after verified onboarding."""
    enforce_auth_ip_rate_limit(request)
    verify_firebase_app_check(request)

    try:
        decoded = verify_firebase_id_token(payload.id_token)
    except Exception as exc:
        raise HTTPException(401, "Invalid or expired Firebase identity token") from exc

    uid = decoded.get("uid") or decoded.get("sub")
    email = (decoded.get("email") or "").lower().strip()
    provider = (
        decoded.get("firebase", {}).get("sign_in_provider")
        or "unknown"
    )
    email_verified = bool(decoded.get("email_verified"))
    verified_phone = (
        decoded.get("phone_number")
        or (
            decoded.get("firebase", {})
            .get("identities", {})
            .get("phone", [None])[0]
        )
        or ""
    ).strip()
    submitted_phone = payload.phone.strip()
    name = " ".join(payload.profile_name.split())[:160]
    verification_method = payload.verification_method

    if not uid:
        raise HTTPException(401, "Firebase token has no user identity")
    if len(name) < 2:
        raise HTTPException(422, "Introduce tu nombre completo.")
    if payload.date_of_birth > california_today():
        raise HTTPException(422, "Introduce una fecha de nacimiento válida.")
    registration_age = customer_age_on(payload.date_of_birth)
    if registration_age is None or registration_age < 20:
        raise HTTPException(403, "Frankey RentalsCars requires customers to be at least 20 years old to rent a vehicle.")
    if provider == "password" and not email:
        raise HTTPException(403, "No pudimos identificar el correo de esta cuenta.")
    if provider == "google.com" and (not email or not email_verified):
        raise HTTPException(403, "No se pudo verificar el correo de Google.")

    if verification_method == "phone":
        if not verified_phone:
            raise HTTPException(
                403,
                {
                    "code": "PHONE_NOT_VERIFIED",
                    "message": "Verifica tu teléfono por SMS o elige la confirmación por correo.",
                },
            )
        if re.sub(r"\D", "", verified_phone) != re.sub(r"\D", "", submitted_phone):
            raise HTTPException(403, "El teléfono verificado no coincide con el número del perfil.")
        phone = verified_phone[:40]
    else:
        if not email:
            raise HTTPException(403, "No pudimos identificar el correo de esta cuenta.")
        if not email_verified:
            email_challenge = (
                s.query(RegistrationEmailCode)
                .filter_by(firebase_uid=uid, email=email)
                .with_for_update()
                .first()
            )
            if not email_challenge or not email_challenge.verified_at or email_challenge.expires_at <= now():
                raise HTTPException(
                    403,
                    {
                        "code": "EMAIL_CODE_NOT_VERIFIED",
                        "message": "Verifica el correo con el enlace de Firebase o con el código enviado antes de continuar.",
                    },
                )
        phone = submitted_phone[:40]

    if payload.privacy_version != PRIVACY_VERSION or payload.terms_version != TERMS_VERSION:
        raise HTTPException(
            409,
            {
                "code": "CONSENT_VERSION_MISMATCH",
                "message": "Los documentos legales cambiaron. Actualiza la página y vuelve a aceptar los términos.",
            },
        )

    candidate_phone = verified_phone if verification_method == "phone" else ""
    candidate = _verified_registration_candidate(s, uid, email, candidate_phone)
    if candidate is not None and candidate.role == "admin":
        raise HTTPException(403, "Administrator accounts must use the separate administrator sign-in.")
    if candidate is not None:
        existing_customer, _, _, _, candidate_registration_status = _user_registration_state(s, candidate)
        if (
            existing_customer
            and existing_customer.status == "ACTIVE"
            and candidate_registration_status == "active"
        ):
            s.rollback()
            raise HTTPException(
                409,
                {
                    "code": "ACCOUNT_EXISTS",
                    "message": "Ya existe una cuenta registrada con este correo. Inicia sesión para continuar.",
                },
            )
        if not candidate.active:
            s.rollback()
            raise HTTPException(403, "Esta cuenta está desactivada. Contacta con soporte.")
        user = candidate
    else:
        user = User(
            firebase_uid=uid,
            name=name,
            email=email,
            phone=phone,
            phone_verified=verification_method == "phone",
            contact_verified=True,
            contact_verification_method=verification_method,
            role="client",
            provider=provider,
            active=True,
            identity_status="not_started",
            created_at=now(),
            last_login_at=now(),
        )
        s.add(user)
        s.flush()

    # Only this final step persists a new customer profile. Before this point,
    # the Firebase identity is provisional and no FRANKEY customer row exists.
    user.name = name
    user.email = email or user.email
    user.phone = phone
    user.phone_verified = bool(user.phone_verified or verification_method == "phone")
    user.contact_verified = True
    user.contact_verification_method = verification_method
    user.provider = provider
    user.last_login_at = now()
    if not user.firebase_uid:
        user.firebase_uid = uid

    identity = s.query(UserIdentity).filter_by(firebase_uid=uid).first()
    if identity is None:
        identity = UserIdentity(
            user_id=user.id,
            firebase_uid=uid,
            provider=provider,
            email=email,
            phone=(phone if verification_method == "phone" or user.phone_verified else ""),
            verified=True,
            created_at=now(),
            last_seen_at=now(),
        )
        s.add(identity)
    else:
        if identity.user_id != user.id:
            s.rollback()
            raise HTTPException(409, {"code": "ACCOUNT_EXISTS", "message": "Ya existe una cuenta con estos datos verificados. Inicia sesión para continuar."})
        identity.provider = provider
        identity.email = email or identity.email
        identity.phone = phone if verification_method == "phone" or user.phone_verified else identity.phone
        identity.verified = True
        identity.last_seen_at = now()

    parts = name.split(" ", 1)
    customer = s.query(Customer).filter_by(user_id=user.id).first()
    if customer is None:
        customer = Customer(
            user_id=user.id,
            first_name=parts[0],
            last_name=parts[1] if len(parts) > 1 else "",
            email=email,
            phone=phone,
            date_of_birth=payload.date_of_birth,
            status="PENDING_REGISTRATION",
        )
        s.add(customer)
    customer.first_name = parts[0]
    customer.last_name = parts[1] if len(parts) > 1 else ""
    customer.email = email
    customer.phone = phone
    customer.date_of_birth = payload.date_of_birth
    customer.status = "PENDING_REGISTRATION" if REQUIRE_IDENTITY_FOR_REGISTRATION and user.identity_status != "verified" else "ACTIVE"

    consent = s.query(UserConsent).filter_by(user_id=user.id).first()
    if consent is None:
        consent = UserConsent(user_id=user.id)
        s.add(consent)
    consent.privacy_version = payload.privacy_version
    consent.terms_version = payload.terms_version
    consent.marketing_opt_in = bool(payload.marketing_opt_in)
    consent.accepted_at = now()
    consent.ip = request.client.host if request.client else ""
    consent.user_agent = request.headers.get("user-agent", "")[:500]

    sid, csrf = new_session(s, user.id)
    audit(
        s,
        request,
        user.id,
        "registration_completed",
        "users",
        user.id,
        {
            "provider": provider,
            "emailVerified": bool(email_verified),
            "phoneVerified": bool(user.phone_verified),
            "contactVerificationMethod": verification_method,
        },
    )
    s.commit()
    set_cookies(response, sid, csrf)
    return {
        "user": _auth_user_payload(s, user),
        "sessionCreated": True,
        "registrationCompleted": True,
        "contactVerified": True,
        "contactVerificationMethod": verification_method,
        "phoneVerified": bool(user.phone_verified),
    }


@app.post("/api/v1/auth/phone/verify")
def verify_phone(
    payload: PhoneVerificationPayload,
    request: Request,
    s: DBSession = Depends(db),
):
    sess, u = require_auth(request, s)
    require_csrf(request, sess)

    try:
        decoded = verify_firebase_id_token(payload.id_token)
    except Exception as exc:
        raise HTTPException(401, "Invalid or expired Firebase phone verification token") from exc

    uid = decoded.get("uid") or decoded.get("sub")
    phone = (decoded.get("phone_number") or "").strip()
    if not uid or not phone:
        raise HTTPException(400, "Verified Firebase account does not contain a phone number")

    linked = (
        s.query(UserIdentity)
        .filter_by(firebase_uid=uid, user_id=u.id)
        .first()
    )
    if linked is None and uid != u.firebase_uid:
        raise HTTPException(403, "This phone identity is not linked to the current FRANKEY account")

    u.phone = phone[:40]
    u.phone_verified = True

    if linked is not None:
        linked.phone = u.phone
        linked.verified = True
        linked.last_seen_at = now()

    customer = s.query(Customer).filter_by(user_id=u.id).first()
    if customer:
        customer.phone = u.phone
        customer.email = u.email

    audit(s, request, u.id, "phone_verified", "users", u.id, {"phone": u.phone})
    s.commit()

    return {"ok": True, "user": _auth_user_payload(s, u)}


@app.post("/api/v1/auth/consent")
def accept_consent(
    payload: ConsentPayload,
    request: Request,
    s: DBSession = Depends(db),
):
    sess, u = require_auth(request, s)
    require_csrf(request, sess)
    existing = s.query(UserConsent).filter_by(user_id=u.id).first()
    if existing is None:
        existing = UserConsent(user_id=u.id)
        s.add(existing)
    existing.privacy_version = payload.privacy_version
    existing.terms_version = payload.terms_version
    existing.marketing_opt_in = bool(payload.marketing_opt_in)
    existing.accepted_at = now()
    existing.ip = request.client.host if request.client else ""
    existing.user_agent = request.headers.get("user-agent", "")[:500]
    u.last_login_at = now()

    customer = s.query(Customer).filter_by(user_id=u.id).first()
    if (
        customer
        and customer.date_of_birth
        and u.name.strip()
        and u.phone.strip()
        and user_contact_is_verified(u)
        and (
            not REQUIRE_IDENTITY_FOR_REGISTRATION
            or u.identity_status == "verified"
        )
    ):
        customer.status = "ACTIVE"
    audit(s, request, u.id, "privacy_consent", "user_consents", u.id, {"privacyVersion": payload.privacy_version, "termsVersion": payload.terms_version, "marketingOptIn": bool(payload.marketing_opt_in)})
    s.commit()
    return {"ok": True, "privacyRequired": False, "privacyVersion": existing.privacy_version, "termsVersion": existing.terms_version}


@app.post("/api/v1/auth/logout")
def logout(
    request: Request,
    response: Response,
    s: DBSession = Depends(db),
):
    pair = current_session(
        request,
        s,
    )

    if pair:
        sess, u = pair

        require_csrf(
            request,
            sess,
        )

        sess.revoked_at = now()

        audit(
            s,
            request,
            u.id,
            "logout",
            "users",
            u.id,
        )

        s.commit()

    response.delete_cookie(
        "ef_session",
        path="/",
    )

    response.delete_cookie(
        "ef_csrf",
        path="/",
    )

    return {
        "ok": True,
    }


@app.patch("/api/v1/auth/profile")
def profile(
    payload: ProfilePatch,
    request: Request,
    s: DBSession = Depends(db),
):
    sess, u = require_auth(
        request,
        s,
    )

    require_csrf(
        request,
        sess,
    )

    u.name = " ".join(payload.name.strip().split())
    if payload.date_of_birth and payload.date_of_birth > california_today():
        raise HTTPException(422, "Introduce una fecha de nacimiento válida.")
    if payload.date_of_birth and (customer_age_on(payload.date_of_birth) or 0) < 20:
        raise HTTPException(403, "Frankey RentalsCars requires customers to be at least 20 years old.")
    next_phone = payload.phone.strip()[:40]
    if next_phone != (u.phone or ""):
        u.phone_verified = False
        if getattr(u, "contact_verification_method", "") == "phone":
            u.contact_verified = False
            u.contact_verification_method = ""
    u.phone = next_phone
    customer = s.query(Customer).filter_by(user_id=u.id).first()
    if customer:
        parts = u.name.split(" ", 1)
        customer.first_name = parts[0]
        customer.last_name = parts[1] if len(parts) > 1 else ""
        customer.phone = u.phone
        customer.email = u.email
        if payload.date_of_birth is not None:
            customer.date_of_birth = payload.date_of_birth

    s.commit()

    return {
        "ok": True,
        "name": u.name,
        "phone": u.phone,
        "dateOfBirth": customer.date_of_birth.isoformat() if customer and customer.date_of_birth else "",
    }


# ============================================================
# ADMIN
# ============================================================

@app.post("/api/v1/admin/auth/bootstrap")
def admin_auth_bootstrap(
    payload: AdminBootstrapPayload,
    request: Request,
    s: DBSession = Depends(db),
):
    """One-time, token-protected admin creation for plans without a shell."""
    if not ADMIN_BOOTSTRAP_TOKEN:
        raise HTTPException(404, "Not found")
    supplied_token = request.headers.get("X-Admin-Bootstrap-Token", "")
    if not hmac.compare_digest(supplied_token, ADMIN_BOOTSTRAP_TOKEN):
        enforce_admin_ip_rate_limit(request)
        raise HTTPException(404, "Not found")

    with _ADMIN_BOOTSTRAP_LOCK:
        if s.query(AdminCredential).count() >= MAX_ADMIN_ACCOUNTS:
            raise HTTPException(409, "El panel ya tiene sus cinco accesos administrativos configurados.")
        if s.query(AdminCredential).first():
            raise HTTPException(409, "An administrator is already configured.")
        username = payload.username.strip().casefold()
        if s.query(AdminCredential).filter_by(username=username).first():
            raise HTTPException(409, "That administrator username is already in use.")

        clock = now()
        user = User(
            firebase_uid=f"local-admin:{username}",
            name=username,
            email="",
            phone="",
            phone_verified=False,
            role="admin",
            provider="local_password",
            active=True,
            identity_status="not_started",
            identity_provider="",
            created_at=clock,
            last_login_at=clock,
        )
        s.add(user)
        s.flush()
        recovery_code = secrets.token_urlsafe(32)
        credential = AdminCredential(
            user_id=user.id,
            username=username,
            password_hash=hash_admin_secret(payload.password),
            recovery_code_hash=hash_admin_secret(recovery_code),
            failed_attempts=0,
            recovery_failed_attempts=0,
            created_at=clock,
            password_changed_at=clock,
        )
        s.add(credential)
        s.commit()
        return {"ok": True, "username": username, "recoveryCode": recovery_code}


@app.post("/api/v1/admin/auth/login")
def admin_auth_login(
    payload: AdminLoginPayload,
    request: Request,
    response: Response,
    s: DBSession = Depends(db),
):
    """Separate username/password login; no Firebase or email-provider login."""
    enforce_admin_ip_rate_limit(request)
    if payload.website.strip():
        raise HTTPException(401, "Usuario o contraseña incorrectos.")
    username = payload.username.strip().casefold()
    credential = s.query(AdminCredential).filter_by(username=username).first()
    clock = now()

    if credential and credential.locked_until and credential.locked_until > clock:
        verify_admin_secret(payload.password, credential.password_hash)
        raise HTTPException(429, "Acceso temporalmente bloqueado. Inténtalo más tarde.")

    password_ok = verify_admin_secret(
        payload.password,
        credential.password_hash if credential else _ADMIN_DUMMY_HASH,
    )
    admin_user = s.get(User, credential.user_id) if credential else None
    if not credential or not password_ok or not admin_user or not admin_user.active or admin_user.role != "admin":
        if credential:
            if credential.locked_until and credential.locked_until <= clock:
                credential.failed_attempts = 0
                credential.locked_until = None
            credential.failed_attempts = (credential.failed_attempts or 0) + 1
            if credential.failed_attempts >= 5:
                credential.locked_until = clock + __import__("datetime").timedelta(minutes=15)
            s.commit()
        raise HTTPException(401, "Usuario o contraseña incorrectos.")

    credential.failed_attempts = 0
    credential.locked_until = None
    credential.last_login_at = clock
    admin_user.last_login_at = clock
    # Replace any previous console sessions for this admin after a fresh login.
    s.query(UserSession).filter(
        UserSession.user_id == admin_user.id,
        UserSession.revoked_at.is_(None),
    ).update({UserSession.revoked_at: clock}, synchronize_session=False)
    sid, csrf_token = new_session(s, admin_user.id, ttl_seconds=ADMIN_SESSION_TTL)
    audit(s, request, admin_user.id, "admin_login", "admin_credentials", credential.id, {"username": username})
    s.commit()
    set_cookies(response, sid, csrf_token, max_age=ADMIN_SESSION_TTL)
    return {
        "ok": True,
        "user": {"id": admin_user.id, "name": admin_user.name, "role": "admin"},
        "expiresInSeconds": ADMIN_SESSION_TTL,
    }


def admin_recovery_email_code_hash(user_id: int, salt: str, code: str) -> str:
    return hashlib.pbkdf2_hmac(
        "sha256",
        f"admin-recovery:{int(user_id)}:{code}".encode("utf-8"),
        bytes.fromhex(salt),
        150_000,
        dklen=32,
    ).hex()


@app.post("/api/v1/admin/auth/recovery/email/start")
def admin_auth_recovery_email_start(
    payload: AdminRecoveryEmailStartPayload,
    request: Request,
    s: DBSession = Depends(db),
):
    """Verify the offline recovery secret, then deliver a one-time code to the email being linked."""
    enforce_admin_ip_rate_limit(request)
    username = payload.username.strip().casefold()
    credential = s.query(AdminCredential).filter_by(username=username).first()
    clock = now()
    stored_hash = credential.recovery_code_hash if credential else _ADMIN_DUMMY_HASH

    if credential and credential.recovery_locked_until and credential.recovery_locked_until > clock:
        verify_admin_secret(payload.recovery_code, stored_hash)
        raise HTTPException(429, "La recuperación está bloqueada temporalmente. Inténtalo más tarde.")

    code_ok = verify_admin_secret(payload.recovery_code.strip(), stored_hash)
    admin_user = s.get(User, credential.user_id) if credential else None
    if not credential or not code_ok or not admin_user or not admin_user.active or admin_user.role != "admin":
        if credential:
            credential.recovery_failed_attempts = (credential.recovery_failed_attempts or 0) + 1
            if credential.recovery_failed_attempts >= 5:
                credential.recovery_locked_until = clock + timedelta(minutes=30)
            s.commit()
        raise HTTPException(400, "No se pudieron verificar los datos de recuperación.")

    bound_email = s.query(AdminRecoveryEmail).filter_by(user_id=admin_user.id).first()
    destination = bound_email.email if bound_email else ""
    if not destination:
        raise HTTPException(
            409,
            {
                "code": "RECOVERY_EMAIL_NOT_LINKED",
                "message": "Este administrador todavía no tiene un correo vinculado. Inicia sesión y configúralo en Seguridad dentro del panel.",
            },
        )

    challenge = s.query(AdminRecoveryChallenge).filter_by(user_id=admin_user.id).with_for_update().first()
    if challenge and (clock - challenge.sent_at).total_seconds() < 60:
        raise HTTPException(429, "Espera un minuto antes de solicitar otro código.")
    
    code = f"{secrets.randbelow(1_000_000):06d}"
    salt = secrets.token_hex(16)
    subject = "Código de recuperación · Frankey RentalsCars"
    safe_email = html_lib.escape(destination)
    html = (
        "<div style='font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#1b2a3a'>"
        "<h2>Frankey RentalsCars · Acceso administrativo</h2>"
        "<p>Se solicitó vincular este correo y recuperar una cuenta administrativa.</p>"
        f"<p>El código de un solo uso para <strong>{safe_email}</strong> es:</p>"
        f"<p style='font-size:30px;font-weight:800;letter-spacing:7px'>{code}</p>"
        "<p>Vence en 10 minutos. Si no solicitaste este cambio, ignora este correo.</p>"
        "</div>"
    )
    send_transactional_email(
        destination,
        subject,
        html,
        f"Código de recuperación: {code}. Vence en 10 minutos.",
        required=True,
    )

    if challenge is None:
        challenge = AdminRecoveryChallenge(
            user_id=admin_user.id,
            email=destination,
            code_hash=admin_recovery_email_code_hash(admin_user.id, salt, code),
            code_salt=salt,
            attempts=0,
            sent_at=clock,
            expires_at=clock + __import__("datetime").timedelta(minutes=10),
        )
        s.add(challenge)
    else:
        challenge.email = destination
        challenge.code_hash = admin_recovery_email_code_hash(admin_user.id, salt, code)
        challenge.code_salt = salt
        challenge.attempts = 0
        challenge.sent_at = clock
        challenge.expires_at = clock + __import__("datetime").timedelta(minutes=10)
    s.commit()
    masked = destination[:2] + "•••@" + destination.split("@", 1)[1]
    return {"ok": True, "sent": True, "email": masked, "expiresInSeconds": 600}


@app.post("/api/v1/admin/security/recovery-email/start")
def admin_security_recovery_email_start(
    payload: AdminRecoveryEmailBindStartPayload,
    request: Request,
    s: DBSession = Depends(db),
):
    sess, admin_user = require_auth(request, s, "admin")
    require_csrf(request, sess)

    destination = payload.email.strip().lower()
    if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]{2,}", destination) or len(destination) > 254:
        raise HTTPException(422, "Introduce un correo electrónico válido.")

    other_binding = s.query(AdminRecoveryEmail).filter(
        AdminRecoveryEmail.email == destination,
        AdminRecoveryEmail.user_id != admin_user.id,
    ).first()
    if other_binding:
        raise HTTPException(409, "Ese correo ya está vinculado a otro administrador.")

    challenge = s.query(AdminRecoveryChallenge).filter_by(user_id=admin_user.id).with_for_update().first()
    clock = now()
    if challenge and (clock - challenge.sent_at).total_seconds() < 60:
        raise HTTPException(429, "Espera un minuto antes de solicitar otro código.")

    code = f"{secrets.randbelow(1_000_000):06d}"
    salt = secrets.token_hex(16)
    html = (
        "<div style='font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#1b2a3a'>"
        "<h2>Frankey RentalsCars · Seguridad administrativa</h2>"
        "<p>Confirma el correo que deseas vincular a tu panel administrativo.</p>"
        f"<p>Tu código de verificación es <strong style='font-size:28px;letter-spacing:6px'>{code}</strong>.</p>"
        "<p>Vence en 10 minutos. Si no solicitaste el cambio, ignora este mensaje.</p>"
        "</div>"
    )
    send_transactional_email(
        destination,
        "Vincular correo de seguridad · Frankey RentalsCars",
        html,
        f"Tu código de vinculación es {code}. Vence en 10 minutos.",
        required=True,
    )

    if challenge is None:
        challenge = AdminRecoveryChallenge(
            user_id=admin_user.id,
            email=destination,
            code_hash=admin_recovery_email_code_hash(admin_user.id, salt, code),
            code_salt=salt,
            attempts=0,
            sent_at=clock,
            expires_at=clock + timedelta(minutes=10),
        )
        s.add(challenge)
    else:
        challenge.email = destination
        challenge.code_hash = admin_recovery_email_code_hash(admin_user.id, salt, code)
        challenge.code_salt = salt
        challenge.attempts = 0
        challenge.sent_at = clock
        challenge.expires_at = clock + timedelta(minutes=10)

    audit(s, request, admin_user.id, "admin_recovery_email_requested", "admin_security", admin_user.id, {})
    s.commit()
    masked = destination[:2] + "•••@" + destination.split("@", 1)[1]
    return {"ok": True, "sent": True, "email": masked, "expiresInSeconds": 600}


@app.post("/api/v1/admin/security/recovery-email/complete")
def admin_security_recovery_email_complete(
    payload: AdminRecoveryEmailBindCompletePayload,
    request: Request,
    s: DBSession = Depends(db),
):
    sess, admin_user = require_auth(request, s, "admin")
    require_csrf(request, sess)

    challenge = s.query(AdminRecoveryChallenge).filter_by(user_id=admin_user.id).with_for_update().first()
    clock = now()
    if not challenge:
        raise HTTPException(400, "Solicita un código nuevo desde Seguridad.")
    if challenge.expires_at <= clock:
        s.delete(challenge)
        s.commit()
        raise HTTPException(410, "El código venció. Solicita uno nuevo.")
    if challenge.attempts >= 5:
        raise HTTPException(429, "Has superado los intentos. Solicita un código nuevo.")

    expected = admin_recovery_email_code_hash(admin_user.id, challenge.code_salt, payload.code.strip())
    if not hmac.compare_digest(expected, challenge.code_hash):
        challenge.attempts += 1
        s.commit()
        raise HTTPException(400, "El código de seis dígitos no es válido.")

    other_binding = s.query(AdminRecoveryEmail).filter(
        AdminRecoveryEmail.email == challenge.email,
        AdminRecoveryEmail.user_id != admin_user.id,
    ).first()
    if other_binding:
        raise HTTPException(409, "Ese correo ya está vinculado a otro administrador.")

    binding = s.query(AdminRecoveryEmail).filter_by(user_id=admin_user.id).with_for_update().first()
    if binding is None:
        binding = AdminRecoveryEmail(user_id=admin_user.id, email=challenge.email, verified_at=clock, updated_at=clock)
        s.add(binding)
    else:
        binding.email = challenge.email
        binding.verified_at = clock
        binding.updated_at = clock

    audit(s, request, admin_user.id, "admin_recovery_email_bound", "admin_security", admin_user.id, {"email": binding.email})
    s.delete(challenge)
    s.commit()
    return {"ok": True, "email": binding.email}


@app.post("/api/v1/admin/auth/recovery/email/complete")
def admin_auth_recovery_email_complete(
    payload: AdminRecoveryEmailCompletePayload,
    request: Request,
    s: DBSession = Depends(db),
):
    """Complete the second factor, bind the verified address, and rotate both secrets."""
    enforce_admin_ip_rate_limit(request)
    username = payload.username.strip().casefold()
    credential = s.query(AdminCredential).filter_by(username=username).first()
    admin_user = s.get(User, credential.user_id) if credential else None
    challenge = s.query(AdminRecoveryChallenge).filter_by(user_id=admin_user.id).with_for_update().first() if admin_user else None
    clock = now()

    if not credential or not admin_user or admin_user.role != "admin" or not admin_user.active or not challenge:
        raise HTTPException(400, "No se pudo completar la recuperación. Solicita un código nuevo.")
    if challenge.expires_at <= clock:
        s.delete(challenge)
        s.commit()
        raise HTTPException(410, "El código venció. Solicita uno nuevo.")
    if challenge.attempts >= 5:
        raise HTTPException(429, "Has superado los intentos. Solicita un código nuevo.")

    expected = admin_recovery_email_code_hash(admin_user.id, challenge.code_salt, payload.code.strip())
    if not hmac.compare_digest(expected, challenge.code_hash):
        challenge.attempts += 1
        s.commit()
        raise HTTPException(400, "El código enviado al correo no es válido.")

    other_binding = s.query(AdminRecoveryEmail).filter(
        AdminRecoveryEmail.email == challenge.email,
        AdminRecoveryEmail.user_id != admin_user.id,
    ).first()
    if other_binding:
        raise HTTPException(409, "Ese correo ya está vinculado a otro administrador.")

    binding = s.query(AdminRecoveryEmail).filter_by(user_id=admin_user.id).with_for_update().first()
    if binding is None:
        binding = AdminRecoveryEmail(user_id=admin_user.id, email=challenge.email, verified_at=clock, updated_at=clock)
        s.add(binding)
    else:
        binding.email = challenge.email
        binding.verified_at = clock
        binding.updated_at = clock

    new_recovery_code = secrets.token_urlsafe(32)
    credential.password_hash = hash_admin_secret(payload.new_password)
    credential.recovery_code_hash = hash_admin_secret(new_recovery_code)
    credential.password_changed_at = clock
    credential.failed_attempts = 0
    credential.locked_until = None
    credential.recovery_failed_attempts = 0
    credential.recovery_locked_until = None
    s.query(UserSession).filter(
        UserSession.user_id == admin_user.id,
        UserSession.revoked_at.is_(None),
    ).update({UserSession.revoked_at: clock}, synchronize_session=False)
    audit(s, request, admin_user.id, "admin_password_recovery_email", "admin_credentials", credential.id, {"recovery_email": binding.email})
    s.delete(challenge)
    s.commit()
    return {"ok": True, "recovery_code": new_recovery_code, "email": binding.email}


@app.post("/api/v1/admin/auth/recover")
def admin_auth_recover(
    payload: AdminRecoveryPayload,
    request: Request,
    s: DBSession = Depends(db),
):
    """The previous offline-only reset is disabled; recovery now requires the email second factor."""
    raise HTTPException(
        410,
        {
            "code": "EMAIL_RECOVERY_REQUIRED",
            "message": "La recuperación ahora requiere verificar el código de un solo uso enviado al correo vinculado.",
        },
    )


@app.get("/api/v1/admin/ping")
def admin_ping(
    request: Request,
    s: DBSession = Depends(db),
):
    _, u = require_auth(
        request,
        s,
        "admin",
    )

    return {
        "ok": True,
        "user": {
            "id": u.id,
            "name": u.name,
            "email": u.email,
            "role": u.role,
        },
    }


@app.post("/api/v1/admin/auth/activity")
def admin_auth_activity(request: Request, response: Response, s: DBSession = Depends(db)):
    sess, user = require_auth(request, s, "admin")
    require_csrf(request, sess)
    sess.expires_at = now() + __import__("datetime").timedelta(seconds=ADMIN_SESSION_TTL)
    s.commit()
    set_cookies(response, sess.id, sess.csrf_token, max_age=ADMIN_SESSION_TTL)
    return {"ok": True, "expiresInSeconds": ADMIN_SESSION_TTL}



@app.get("/api/v1/admin/push/config")
def admin_push_config(request: Request, s: DBSession = Depends(db)):
    require_auth(request, s, "admin")
    return {
        "enabled": bool(VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY and webpush),
        "publicKey": VAPID_PUBLIC_KEY if VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY and webpush else "",
    }


@app.post("/api/v1/admin/push/subscriptions")
def save_admin_push_subscription(
    payload: AdminPushSubscriptionPayload,
    request: Request,
    s: DBSession = Depends(db),
):
    sess, user = require_auth(request, s, "admin")
    require_csrf(request, sess)
    if not (VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY and webpush):
        raise HTTPException(503, "Las notificaciones de navegador no están configuradas.")
    endpoint = payload.endpoint.strip()
    keys = payload.keys if isinstance(payload.keys, dict) else {}
    p256dh = str(keys.get("p256dh") or "").strip()
    auth_key = str(keys.get("auth") or "").strip()
    if not endpoint.startswith("https://") or not p256dh or not auth_key:
        raise HTTPException(422, "La suscripción del navegador no es válida.")

    endpoint_hash = hashlib.sha256(endpoint.encode("utf-8")).hexdigest()
    subscription = s.query(AdminPushSubscription).filter_by(endpoint_hash=endpoint_hash).with_for_update().first()
    if subscription is None:
        subscription = AdminPushSubscription(
            user_id=user.id,
            endpoint=endpoint,
            endpoint_hash=endpoint_hash,
            p256dh=p256dh[:256],
            auth=auth_key[:256],
            created_at=now(),
        )
        s.add(subscription)
    else:
        subscription.user_id = user.id
        subscription.p256dh = p256dh[:256]
        subscription.auth = auth_key[:256]
    s.commit()
    return {"ok": True}


@app.delete("/api/v1/admin/push/subscriptions")
def remove_admin_push_subscription(
    payload: AdminPushSubscriptionPayload,
    request: Request,
    s: DBSession = Depends(db),
):
    sess, user = require_auth(request, s, "admin")
    require_csrf(request, sess)
    endpoint_hash = hashlib.sha256(payload.endpoint.strip().encode("utf-8")).hexdigest()
    s.query(AdminPushSubscription).filter_by(user_id=user.id, endpoint_hash=endpoint_hash).delete(synchronize_session=False)
    s.commit()
    return {"ok": True}


@app.get("/api/v1/notifications/push/config")
def user_push_config(request: Request, s: DBSession = Depends(db)):
    require_auth(request, s)
    return {
        "enabled": bool(VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY and webpush),
        "publicKey": VAPID_PUBLIC_KEY if VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY and webpush else "",
    }


@app.post("/api/v1/notifications/push/subscriptions")
def save_user_push_subscription(
    payload: AdminPushSubscriptionPayload,
    request: Request,
    s: DBSession = Depends(db),
):
    sess, user = require_auth(request, s)
    require_csrf(request, sess)
    if not (VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY and webpush):
        raise HTTPException(503, "Las notificaciones del dispositivo todavía no están configuradas.")
    endpoint = payload.endpoint.strip()
    keys = payload.keys if isinstance(payload.keys, dict) else {}
    p256dh = str(keys.get("p256dh") or "").strip()
    auth_key = str(keys.get("auth") or "").strip()
    if not endpoint.startswith("https://") or not p256dh or not auth_key:
        raise HTTPException(422, "La suscripción del dispositivo no es válida.")

    endpoint_hash = hashlib.sha256(endpoint.encode("utf-8")).hexdigest()
    subscription = s.query(UserPushSubscription).filter_by(endpoint_hash=endpoint_hash).with_for_update().first()
    if subscription is None:
        subscription = UserPushSubscription(
            user_id=user.id,
            endpoint=endpoint,
            endpoint_hash=endpoint_hash,
            p256dh=p256dh[:256],
            auth=auth_key[:256],
            created_at=now(),
        )
        s.add(subscription)
    else:
        subscription.user_id = user.id
        subscription.p256dh = p256dh[:256]
        subscription.auth = auth_key[:256]
    s.commit()
    return {"ok": True}


@app.delete("/api/v1/notifications/push/subscriptions")
def remove_user_push_subscription(
    payload: AdminPushSubscriptionPayload,
    request: Request,
    s: DBSession = Depends(db),
):
    sess, user = require_auth(request, s)
    require_csrf(request, sess)
    endpoint_hash = hashlib.sha256(payload.endpoint.strip().encode("utf-8")).hexdigest()
    s.query(UserPushSubscription).filter_by(user_id=user.id, endpoint_hash=endpoint_hash).delete(synchronize_session=False)
    s.commit()
    return {"ok": True}


@app.get("/api/v1/notifications")
def list_notifications(request: Request, s: DBSession = Depends(db)):
    _, user = require_auth(request, s)
    rows = (
        s.query(UserNotification)
        .filter(UserNotification.user_id == user.id)
        .order_by(UserNotification.created_at.desc())
        .limit(40)
        .all()
    )
    unread = s.query(UserNotification.id).filter(
        UserNotification.user_id == user.id,
        UserNotification.is_read.is_(False),
    ).count()
    return {
        "items": [{
            "id": row.public_id,
            "kind": row.kind,
            "title": row.title,
            "message": row.message,
            "link": row.link,
            "isRead": row.is_read,
            "createdAt": row.created_at.isoformat(),
        } for row in rows],
        "unreadCount": unread,
    }


@app.patch("/api/v1/notifications/{notification_id}")
def mark_notification_read(notification_id: str, request: Request, s: DBSession = Depends(db)):
    sess, user = require_auth(request, s)
    require_csrf(request, sess)
    row = s.query(UserNotification).filter(
        UserNotification.public_id == notification_id,
        UserNotification.user_id == user.id,
    ).with_for_update().first()
    if not row:
        raise HTTPException(404, "Notification not found")
    row.is_read = True
    s.commit()
    return {"ok": True, "id": row.public_id}


@app.post("/api/v1/notifications/read-all")
def mark_all_notifications_read(request: Request, s: DBSession = Depends(db)):
    sess, user = require_auth(request, s)
    require_csrf(request, sess)
    s.query(UserNotification).filter(
        UserNotification.user_id == user.id,
        UserNotification.is_read.is_(False),
    ).update({UserNotification.is_read: True}, synchronize_session=False)
    s.commit()
    return {"ok": True}


@app.get("/api/v1/admin/security")
def admin_security(
    request: Request,
    s: DBSession = Depends(db),
):
    _, admin_user = require_auth(request, s, "admin")
    recovery_binding = s.query(AdminRecoveryEmail).filter_by(user_id=admin_user.id).first()

    return {
        "recoveryEmail": recovery_binding.email if recovery_binding else "",
        "emailDeliveryConfigured": bool(email_delivery_provider()),
        "emailDeliveryProvider": email_delivery_provider() or "not_configured",
        "sessionTtlSeconds": ADMIN_SESSION_TTL,
        "csrf": True,
        "parameterizedSql": True,
        "trustedHosts": TRUSTED_HOSTS,
        "corsOrigin": FRONTEND_ORIGIN,
        "squareConfigured": bool(
            SQUARE_TOKEN
            and SQUARE_LOCATION_ID
        ),
        "squareWebhookConfigured": bool(
            SQUARE_WEBHOOK_KEY
            and SQUARE_WEBHOOK_URL
        ),
        "firebaseConfigured": firebase_ready(),
        "identityProvider": (
            "persona"
            if PERSONA_API_KEY
            and PERSONA_TEMPLATE_ID
            else "not_configured"
        ),
    }


# ============================================================
# VEHICLES
# ============================================================

@app.get("/api/v1/vehicles")
def list_vehicles(
    status: str = "ACTIVE",
    location: str = "",
    s: DBSession = Depends(db),
):
    q = s.query(Vehicle)

    if status:
        q = q.filter(
            Vehicle.status == status
        )

    if location:
        q = q.filter(
            Vehicle.location == location
        )

    return [
        {
            "id": v.id,
            "publicId": v.public_id,
            "name": v.name,
            "slug": v.slug,
            "category": v.category,
            "transmission": v.transmission,
            "fuel": v.fuel,
            "seats": v.seats,
            "pricePerDay": float(
                v.price_per_day
            ),
            "location": v.location,
            "status": v.status,
            "imageUrl": v.image_url,
            "metadata": v.metadata_json,
        }
        for v in q.order_by(
            Vehicle.id.desc()
        ).all()
    ]


@app.get("/api/v1/locations")
def list_locations(s: DBSession = Depends(db)):
    rows = (
        s.query(Location)
        .filter(
            Location.active.is_(True),
            Location.country_code == "US",
            Location.state_region == "California",
        )
        .order_by(Location.city.asc(), Location.name.asc())
        .all()
    )
    return [
        {
            "id": row.id,
            "code": row.code,
            "name": row.name,
            "category": row.category or "service_area",
            "keywords": row.keywords or "",
            "city": row.city,
            "region": row.state_region,
            "countryCode": row.country_code,
            "address": row.address,
            "timezone": row.timezone,
        }
        for row in rows
    ]


def normalize_california_search(value: str) -> str:
    return "".join(
        character for character in unicodedata.normalize("NFKD", str(value or "").casefold())
        if not unicodedata.combining(character)
    )


@app.get("/api/v1/locations/search")
async def search_california_locations(
    query: str = Query(min_length=1, max_length=120),
    s: DBSession = Depends(db),
):
    normalized_query = normalize_california_search(query).strip()
    rows = (
        s.query(Location)
        .filter(
            Location.active.is_(True),
            Location.country_code == "US",
            Location.state_region == "California",
        )
        .order_by(Location.category.asc(), Location.city.asc(), Location.name.asc())
        .all()
    )

    # The seeded catalogue is small (airports, hubs and 58 counties), so this
    # local scan remains fast and still works when Google Places is offline.
    def searchable_text(row):
        return normalize_california_search(" ".join((
            row.name or "", row.city or "", row.code or "", row.address or "",
            row.category or "", row.keywords or "",
        )))

    # Keywords like "terminal", "aeropuerto" and "condado" are part of the
    # seeded metadata, so the same query can find categories as well as names.
    local_rows = [row for row in rows if normalized_query in searchable_text(row)]
    local = [
        {
            "id": row.id,
            "code": row.code,
            "name": row.name,
            "city": row.city,
            "region": row.state_region,
            "countryCode": row.country_code,
            "category": row.category or "service_area",
            "keywords": row.keywords or "",
            "address": row.address,
            "timezone": row.timezone,
        }
        for row in local_rows[:18]
    ]

    suggestions = []
    # Google is a fallback for street-level addresses only, not the main catalogue.
    if not local_rows and len(normalized_query) >= 3 and GOOGLE_PLACES_API_KEY:
        body = {
            "input": query.strip(),
            "includedRegionCodes": ["us"],
            "locationRestriction": {
                "rectangle": {
                    "low": {"latitude": 32.5343, "longitude": -124.4096},
                    "high": {"latitude": 42.0095, "longitude": -114.1312},
                }
            },
            "languageCode": "en",
            "sessionToken": secrets.token_urlsafe(18),
        }
        try:
            async with httpx.AsyncClient(timeout=4) as client:
                response = await client.post(
                    "https://places.googleapis.com/v1/places:autocomplete",
                    headers={
                        "Content-Type": "application/json",
                        "X-Goog-Api-Key": GOOGLE_PLACES_API_KEY,
                        "X-Goog-FieldMask": (
                            "suggestions.placePrediction.placeId,"
                            "suggestions.placePrediction.text.text"
                        ),
                    },
                    json=body,
                )
            if response.status_code < 300:
                for item in response.json().get("suggestions") or []:
                    place = item.get("placePrediction") or {}
                    place_id = str(place.get("placeId") or "").strip()
                    description = str((place.get("text") or {}).get("text") or "").strip()
                    if place_id and description:
                        suggestions.append({"placeId": place_id, "description": description})
        except Exception as exc:
            logger.warning("Google Places autocomplete failed (%s)", type(exc).__name__)

    return {
        "configured": bool(GOOGLE_PLACES_API_KEY),
        "locations": local,
        "suggestions": suggestions[:5],
    }

def verify_california_google_place(place_id: str) -> dict:
    """Resolve a Place ID and verify it belongs to California; retain no Google content."""
    place_id = str(place_id or "").strip()
    if not GOOGLE_PLACES_API_KEY:
        raise HTTPException(503, "La búsqueda de direcciones de California aún no está configurada.")
    if not re.fullmatch(r"[A-Za-z0-9_-]{10,256}", place_id):
        raise HTTPException(422, "La ubicación seleccionada no es válida.")

    try:
        response = httpx.get(
            f"https://places.googleapis.com/v1/places/{quote(place_id, safe='')}",
            headers={
                "X-Goog-Api-Key": GOOGLE_PLACES_API_KEY,
                "X-Goog-FieldMask": "id,displayName,formattedAddress,addressComponents,location",
            },
            timeout=8,
        )
        if response.status_code >= 300:
            raise HTTPException(502, "Google no pudo verificar la dirección seleccionada.")
        details = response.json()
    except HTTPException:
        raise
    except Exception as exc:
        logger.warning("Google Places details failed (%s)", type(exc).__name__)
        raise HTTPException(502, "No pudimos verificar la dirección seleccionada.") from exc

    components = details.get("addressComponents") or []
    component_by_type = {}
    for component in components:
        for component_type in component.get("types") or []:
            component_by_type[component_type] = component
    country = component_by_type.get("country") or {}
    state = component_by_type.get("administrative_area_level_1") or {}
    if country.get("shortText") != "US" or state.get("shortText") != "CA":
        raise HTTPException(422, "Solo se aceptan ubicaciones dentro de California, Estados Unidos.")

    coordinates = details.get("location") or {}
    latitude = float(coordinates.get("latitude") or 0)
    longitude = float(coordinates.get("longitude") or 0)
    if not (32.50 <= latitude <= 42.02 and -124.50 <= longitude <= -114.10):
        raise HTTPException(422, "La dirección no se encuentra dentro de California.")

    city = ""
    for candidate_type in ("locality", "postal_town", "sublocality", "administrative_area_level_2"):
        candidate = component_by_type.get(candidate_type) or {}
        city = str(candidate.get("longText") or candidate.get("shortText") or "").strip()
        if city:
            break

    # Names, formatted addresses and components are returned only for this
    # short-lived selection UI. They are never persisted in the database.
    return {
        "id": f"google:{place_id}",
        "placeId": place_id,
        "name": str((details.get("displayName") or {}).get("text") or "").strip(),
        "city": city,
        "region": "California",
        "countryCode": "US",
        "address": str(details.get("formattedAddress") or "").strip(),
        "timezone": "America/Los_Angeles",
        "active": True,
    }


@app.post("/api/v1/locations/resolve")
def resolve_california_location(payload: LocationResolvePayload):
    return verify_california_google_place(payload.place_id)




@app.get("/api/v1/admin/locations")
def admin_locations(request: Request, s: DBSession = Depends(db)):
    require_auth(request, s, "admin")
    rows = s.query(Location).order_by(Location.country_code.asc(), Location.city.asc(), Location.name.asc()).all()
    return [{
        "id": row.id,
        "code": row.code,
        "name": row.name,
        "city": row.city,
        "region": row.state_region,
        "countryCode": row.country_code,
        "address": row.address,
        "phone": row.phone,
        "timezone": row.timezone,
        "status": "ACTIVE" if row.active else "INACTIVE",
        "active": row.active,
    } for row in rows]


@app.post("/api/v1/admin/locations")
def create_admin_location(payload: LocationAdminPayload, request: Request, s: DBSession = Depends(db)):
    sess, user = require_auth(request, s, "admin")
    require_csrf(request, sess)
    code = payload.code.strip().upper()
    if s.query(Location).filter(Location.code == code).first():
        raise HTTPException(409, "Location code already exists")
    row = Location(
        code=code,
        name=payload.name.strip(),
        city=payload.city.strip(),
        state_region=payload.state_region.strip(),
        country_code=payload.country_code.upper(),
        address=payload.address.strip(),
        phone=payload.phone.strip(),
        timezone=payload.timezone.strip(),
        active=payload.active,
    )
    s.add(row)
    s.flush()
    audit(s, request, user.id, "create", "locations", row.id)
    s.commit()
    return {"ok": True, "id": row.id, "code": row.code}


@app.patch("/api/v1/admin/locations/{location_id}")
def update_admin_location(location_id: int, payload: LocationAdminPayload, request: Request, s: DBSession = Depends(db)):
    sess, user = require_auth(request, s, "admin")
    require_csrf(request, sess)
    row = s.query(Location).filter(Location.id == location_id).with_for_update().first()
    if not row:
        raise HTTPException(404, "Location not found")
    code = payload.code.strip().upper()
    duplicate = s.query(Location.id).filter(Location.code == code, Location.id != row.id).first()
    if duplicate:
        raise HTTPException(409, "Location code already exists")
    row.code = code
    row.name = payload.name.strip()
    row.city = payload.city.strip()
    row.state_region = payload.state_region.strip()
    row.country_code = payload.country_code.upper()
    row.address = payload.address.strip()
    row.phone = payload.phone.strip()
    row.timezone = payload.timezone.strip()
    row.active = payload.active
    audit(s, request, user.id, "update", "locations", row.id)
    s.commit()
    return {"ok": True, "id": row.id, "status": "ACTIVE" if row.active else "INACTIVE"}


@app.get("/api/v1/admin/vehicles")
def admin_list_vehicles(request: Request, s: DBSession = Depends(db)):
    require_auth(request, s, "admin")
    rows = s.query(Vehicle).order_by(Vehicle.id.desc()).all()
    return [{
        "id": v.id,
        "publicId": v.public_id,
        "name": v.name,
        "slug": v.slug,
        "category": v.category,
        "transmission": v.transmission,
        "fuel": v.fuel,
        "seats": v.seats,
        "pricePerDay": float(v.price_per_day),
        "location": v.location,
        "status": v.status,
        "imageUrl": v.image_url,
        "metadata": v.metadata_json or {},
        "year": (v.metadata_json or {}).get("year"),
        "color": (v.metadata_json or {}).get("color", ""),
        "luggage": (v.metadata_json or {}).get("luggage"),
        "description": (v.metadata_json or {}).get("description", ""),
        "features": (v.metadata_json or {}).get("features", []),
        "gallery": (v.metadata_json or {}).get("gallery", []),
        "offerEnabled": bool((v.metadata_json or {}).get("offer_enabled", False)),
        "offerTitle": (v.metadata_json or {}).get("offer_title", ""),
        "offerDiscountPercent": int((v.metadata_json or {}).get("offer_discount_percent") or 0),
    } for v in rows]


@app.post("/api/v1/admin/vehicles")
def create_vehicle(
    payload: VehicleIn,
    request: Request,
    s: DBSession = Depends(db),
):
    sess, u = require_auth(
        request,
        s,
        "admin",
    )

    require_csrf(
        request,
        sess,
    )

    if (
        s.query(Vehicle)
        .filter(
            or_(
                Vehicle.slug == payload.slug,
                Vehicle.name == payload.name,
            )
        )
        .first()
    ):
        raise HTTPException(
            409,
            "Vehicle already exists",
        )

    v = Vehicle(
        public_id=f"VEH-{uuid.uuid4().hex[:10].upper()}",
        **payload.model_dump(),
    )

    s.add(v)
    s.flush()

    audit(
        s,
        request,
        u.id,
        "create",
        "vehicles",
        v.id,
    )

    s.commit()

    return {
        "id": v.id,
        "publicId": v.public_id,
    }


@app.patch("/api/v1/admin/vehicles/{vehicle_id}")
def update_vehicle(
    vehicle_id: int,
    payload: VehicleIn,
    request: Request,
    s: DBSession = Depends(db),
):
    sess, u = require_auth(
        request,
        s,
        "admin",
    )

    require_csrf(
        request,
        sess,
    )

    v = s.get(
        Vehicle,
        vehicle_id,
    )

    if not v:
        raise HTTPException(
            404,
            "Vehicle not found",
        )

    for k, val in payload.model_dump().items():
        setattr(v, k, val)

    audit(
        s,
        request,
        u.id,
        "update",
        "vehicles",
        v.id,
    )

    s.commit()

    return {
        "ok": True,
    }


@app.delete("/api/v1/admin/vehicles/{vehicle_id}")
def delete_vehicle(
    vehicle_id: int,
    request: Request,
    s: DBSession = Depends(db),
):
    sess, u = require_auth(
        request,
        s,
        "admin",
    )

    require_csrf(
        request,
        sess,
    )

    v = s.get(
        Vehicle,
        vehicle_id,
    )

    if not v:
        raise HTTPException(
            404,
            "Vehicle not found",
        )

    v.status = "DELETED"

    audit(
        s,
        request,
        u.id,
        "delete",
        "vehicles",
        vehicle_id,
    )

    s.commit()

    return {
        "ok": True,
    }


# ============================================================
# RESERVATIONS
# ============================================================

@app.get("/api/v1/account/reservations")
def my_reservations(
    request: Request,
    s: DBSession = Depends(db),
):
    _, u = require_auth(
        request,
        s,
        "client",
    )

    c = (
        s.query(Customer)
        .filter_by(user_id=u.id)
        .first()
    )

    if not c:
        return []

    rows = (
        s.query(Reservation, Vehicle)
        .join(
            Vehicle,
            Vehicle.id == Reservation.vehicle_id,
        )
        .filter(
            Reservation.customer_id == c.id
        )
        .order_by(
            Reservation.pickup_at.desc()
        )
        .all()
    )

    reservation_ids = [r.id for r, _ in rows]
    agreements = {
        item.reservation_id: item
        for item in s.query(RentalAgreement).filter(RentalAgreement.reservation_id.in_(reservation_ids)).all()
    } if reservation_ids else {}
    return [
        {
            "id": r.public_id,
            "vehicle": v.name,
            "pickupAt": r.pickup_at.isoformat(),
            "returnAt": r.return_at.isoformat(),
            "status": r.status,
            "total": float(r.total),
            "currency": r.currency,
            "identityStatus": u.identity_status,
            "agreementStatus": agreements[r.id].status if r.id in agreements else "NOT_STARTED",
            "agreementSignedAt": agreements[r.id].signed_at.isoformat() if r.id in agreements and agreements[r.id].signed_at else None,
        }
        for r, v in rows
    ]



RENTAL_AGREEMENT_VERSION = "FRANKEY-CA-RENTAL-2026-12-08-V2"
RENTAL_PRIVACY_NOTICE_VERSION = "FRANKEY-CA-PRIVACY-2026-12-09-V3"


def _agreement_canonical_json(payload: dict) -> str:
    return json.dumps(payload, sort_keys=True, ensure_ascii=False, separators=(",", ":"), default=str)


def build_rental_privacy_notice_payload(s: DBSession, reservation: Reservation, customer: Customer, user: User, locale: str = "es") -> dict:
    config_row = s.get(SiteConfiguration, 1)
    settings = (config_row.settings_json or {}) if config_row else {}
    company = {
        "tradeName": str(settings.get("companyName") or "Frankey RentalsCars").strip()[:160],
        "legalEntityName": str(settings.get("legalEntityName") or "").strip()[:200],
        "businessAddress": str(settings.get("businessAddress") or "").strip()[:500],
        "businessPhone": str(settings.get("businessPhone") or "").strip()[:40],
        "businessEmail": str(settings.get("businessEmail") or "").strip()[:254],
        "businessLicenseNumber": str(settings.get("businessLicenseNumber") or "").strip()[:100],
    }
    en = str(locale or "es").lower().startswith("en")
    version = f"{RENTAL_PRIVACY_NOTICE_VERSION}-{'EN' if en else 'ES'}"
    renter_name = (f"{customer.first_name} {customer.last_name}").strip() or user.name or "Customer"
    if en:
        intro = "This notice is provided at or before the point where identity documents are collected and again for review before you sign the rental agreement. It explains the categories collected, purposes, retention criteria and privacy rights."
        sections = [
            {"title": "1. Notice at collection — identity and rental information", "body": "Before you upload a driver's licence, government ID or passport, the categories collected include account and contact identifiers; document images and identification numbers; identity and driver-eligibility results; reservation, vehicle, pickup and return details; payment references and status; and technical data such as IP address, browser/device details and security logs. Purposes include account authentication, identity and driver-eligibility review, reservation and rental administration, payment reconciliation, fraud prevention, and legal, insurance and safety compliance. This application workflow does not use identity-document images for advertising. Google Maps Platform/Places may receive location-search terms and selected Place IDs to validate California pickup and return locations. Whether any provider disclosure constitutes a sale or sharing under the CCPA depends on actual provider contracts and settings; the operator must verify those arrangements and provide any required notice and opt-out before enabling a practice that triggers those duties. Original identity files are kept through identity review and any linked rental, and longer only for a documented incident, claim, insurance requirement or legal hold; they should be securely deleted or de-identified when those needs end. Reservation, contract, payment, receipt and tax records are retained for applicable statutory, accounting, insurance and claims periods. CCPA/CPRA rights below apply only when the business and consumer fall within that law's scope."},
            {"title": "2. Information collected", "body": "We may process your name, email, telephone number, account and profile details, date of birth where supplied, driver's licence and identity-document images/details, reservation dates and locations, vehicle and rental records, payment references and status, customer-service communications, IP address, browser or device information, and security or audit records. Where the California Consumer Privacy Act applies, driver's licence and state identification numbers are sensitive personal information."},
            {"title": "3. Identity and eligibility documents", "body": "A driver's licence, state or government identification, or passport data page may be requested to verify identity, driving eligibility and fraud prevention. Original files are encrypted at rest in the application database and can be opened only by authorized administrators reviewing the application. Do not email identity documents."},
            {"title": "4. Purposes of processing", "body": "Information is used to create and protect accounts, verify contact details, assess and manage reservations, confirm driver eligibility, prepare rental documents, process or reconcile payments, arrange pickup and return, provide customer support, prevent fraud and abuse, maintain records, and comply with legal obligations."},
            {"title": "5. Service providers and disclosures", "body": "Technology providers may process information for their specific roles: Firebase for authentication; Google Maps Platform/Places for location search and validation of selected pickup/return places; Cloudflare for delivery and security; Render for application hosting and the rental database; Square for payments when enabled; Persona only if external identity verification is activated; and Brevo, Resend or Sender only when configured for transactional email. An email provider may process the recipient address and signed rental PDF, but identity-document image files are not attached to these emails. Providers may operate systems outside California or the United States."},
            {"title": "6. Sale, sharing and advertising", "body": "This application workflow does not use identity-document images for advertising, and the frontend source reviewed contains no configured advertising-pixel integration. Google Maps Platform/Places receives location-search terms and selected Place IDs for pickup/return lookup. Whether any other provider disclosure constitutes a sale or sharing under the CCPA depends on actual vendor contracts and service settings; the operator must verify those arrangements and provide any required notice and opt-out before enabling a practice that triggers those duties."},
            {"title": "7. Retention and security", "body": "Account and contact details are retained while the account is active and for the time reasonably needed to close, protect or investigate its use. Original identity-document files are retained through identity review and linked rentals, and longer only where a documented incident, claim, insurance requirement or legal hold requires it; when those needs end, files should be securely deleted or de-identified. Reservation, agreement, payment, receipt and tax records are retained for applicable statutory, accounting, insurance and claims periods. Security logs are kept while needed to investigate incidents, resolve requests and preserve evidence. Access is restricted to authorized personnel. No Internet system can guarantee absolute security."},
            {"title": "8. Privacy rights", "body": "Where the California Consumer Privacy Act, as amended by the CPRA, applies to the business and consumer, rights may include access, correction or deletion, information about certain disclosures, opt-out of sale or sharing, and limits on certain uses of sensitive personal information. The law has thresholds, scope and exceptions. Submit a request through the website Contact form and include 'PRIVACY REQUEST' in the message. Do not include passwords or identity-document files."},
            {"title": "9. No waiver or marketing consent", "body": "Signing this receipt confirms only that you received and had an opportunity to review this notice. It is not consent to marketing, is not a waiver of privacy rights, does not authorize unrelated processing, and does not replace a separate consent where one is legally required. Marketing preferences remain separate and optional."},
        ]
        acknowledgement = "I confirm that I received this privacy notice and had an opportunity to review it before signing the rental agreement. This acknowledgement is not a waiver of rights or consent to marketing."
        contact = "Privacy requests: use the website Contact form and include PRIVACY REQUEST in your message. Do not include passwords or identity-document files."
    else:
        intro = "Este aviso se facilita antes o al momento de cargar documentos de identidad y nuevamente para que puedas revisarlo antes de firmar el contrato. Explica las categorías recogidas, finalidades, criterios de conservación y derechos de privacidad."
        sections = [
            {"title": "1. Aviso en el momento de la recogida — identidad y alquiler", "body": "Antes de cargar una licencia de conducir, identificación oficial o pasaporte, se recogen estas categorías: datos de cuenta y contacto; imágenes de documentos y números de identificación; resultados de verificación de identidad y elegibilidad; datos de reserva, vehículo, recogida y devolución; referencias y estados de pago; y datos técnicos como IP, navegador/dispositivo y registros de seguridad. Las finalidades son autenticar la cuenta, verificar identidad y habilitación para conducir, evaluar y gestionar reservas, preparar y administrar el alquiler, conciliar pagos, prevenir fraude y cumplir obligaciones legales, de seguro y seguridad. Este flujo no utiliza imágenes de documentos de identidad para publicidad. Google Maps Platform/Places puede recibir los términos de búsqueda de ubicación y los Place IDs seleccionados para validar los lugares de recogida y devolución en California. La calificación de cualquier divulgación a proveedores como venta o intercambio bajo la CCPA depende de los contratos y configuraciones reales; el operador debe verificar esos acuerdos y ofrecer el aviso y la opción de exclusión que correspondan antes de habilitar una práctica que active esas obligaciones. Los archivos originales de identidad se conservan durante la verificación y los alquileres vinculados, y por más tiempo solo si existe un incidente, reclamación, requisito de seguro u obligación legal documentada; cuando esas necesidades terminan, deben eliminarse o desidentificarse de forma segura. Los registros de reserva, contrato, pago, recibo e impuestos se conservan durante los plazos legales, contables, de seguro y reclamación aplicables. Los derechos CCPA/CPRA descritos abajo aplican solo cuando el negocio y el consumidor están dentro del alcance de esa ley."},
            {"title": "2. Información que se recopila", "body": "Podemos tratar tu nombre, correo electrónico, teléfono, datos de cuenta y perfil, fecha de nacimiento cuando se suministre, licencia de conducir y datos e imágenes de documentos de identidad, fechas y lugares de la reserva, datos del vehículo y del alquiler, referencias y estados de pago, comunicaciones de atención al cliente, dirección IP, información del navegador o dispositivo y registros de seguridad o auditoría. Cuando resulte aplicable la California Consumer Privacy Act, los números de licencia de conducir y de identificación estatal se consideran información personal sensible."},
            {"title": "3. Documentos de identidad y elegibilidad", "body": "Podemos solicitar licencia de conducir, identificación estatal u oficial, o la página de datos del pasaporte para verificar identidad, habilitación para conducir y prevenir fraude. Los archivos originales se cifran en la base de datos de la aplicación y solo pueden abrirlos administradores autorizados que revisan la solicitud. No envíes documentos de identidad por correo electrónico."},
            {"title": "4. Finalidades del tratamiento", "body": "La información se utiliza para crear y proteger cuentas, verificar datos de contacto, evaluar y gestionar reservas, comprobar requisitos del conductor, preparar documentos de alquiler, procesar o conciliar pagos, coordinar recogida y devolución, prestar atención al cliente, prevenir fraude y abuso, mantener registros y cumplir obligaciones legales."},
            {"title": "5. Proveedores y comunicaciones", "body": "Los proveedores tecnológicos pueden tratar información según su función: Firebase para autenticación; Google Maps Platform/Places para buscar y validar ubicaciones seleccionadas de recogida y devolución; Cloudflare para distribución y seguridad; Render para alojamiento de la aplicación y base de datos; Square para pagos cuando se habilite; Persona solo si se activa la verificación externa; y Brevo, Resend o Sender únicamente cuando estén configurados para correos transaccionales. El proveedor de correo puede procesar el correo del destinatario y el PDF del contrato firmado, pero estos mensajes no adjuntan los archivos originales de identidad. Los proveedores pueden operar sistemas fuera de California o Estados Unidos."},
            {"title": "6. Venta, intercambio y publicidad", "body": "Este flujo no utiliza imágenes de documentos de identidad para publicidad y el código frontend revisado no contiene una integración configurada de píxeles publicitarios. Google Maps Platform/Places recibe términos de búsqueda de ubicación y Place IDs seleccionados para localizar recogida/devolución. La calificación de otras divulgaciones a proveedores como venta o intercambio bajo la CCPA depende de los contratos y configuraciones reales; el operador debe verificarlos y ofrecer el aviso y la opción de exclusión que correspondan antes de habilitar una práctica que active esas obligaciones."},
            {"title": "7. Conservación y seguridad", "body": "Los datos de cuenta y contacto se conservan mientras la cuenta esté activa y durante el tiempo razonablemente necesario para cerrar, proteger o investigar su uso. Los archivos originales de identidad se conservan durante la verificación y los alquileres vinculados, y por más tiempo únicamente si existe un incidente, reclamación, requisito de seguro u obligación legal documentada; cuando esas necesidades terminan, deben eliminarse o desidentificarse de forma segura. Los registros de reservas, contratos, pagos, recibos e impuestos se conservan durante los plazos legales, contables, de seguro y reclamación aplicables. Los registros de seguridad y comunicaciones de soporte se conservan mientras sean necesarios para investigar incidentes, resolver solicitudes y preservar pruebas relevantes. El acceso se limita al personal autorizado. Ningún sistema conectado a Internet puede garantizar seguridad absoluta."},
            {"title": "8. Derechos de privacidad", "body": "Cuando la California Consumer Privacy Act, modificada por la CPRA, sea aplicable al negocio y al consumidor, los derechos pueden incluir solicitar acceso, corrección o eliminación, conocer determinadas divulgaciones, oponerse a la venta o intercambio y limitar ciertos usos de información personal sensible. La ley tiene umbrales, alcance y excepciones; este aviso no promete derechos que no resulten aplicables. Envía la solicitud mediante el formulario de Contacto e incluye «SOLICITUD DE PRIVACIDAD» en tu mensaje. No incluyas contraseñas ni archivos de identidad."},
            {"title": "9. Sin renuncia ni consentimiento comercial", "body": "La firma de esta constancia únicamente confirma que recibiste este aviso y tuviste oportunidad de revisarlo. No constituye consentimiento para recibir publicidad, no implica renuncia a derechos de privacidad, no autoriza tratamientos ajenos a las finalidades descritas y no reemplaza un consentimiento separado cuando la ley lo exija. Las preferencias de marketing son independientes y voluntarias."},
        ]
        acknowledgement = "Declaro que recibí este aviso de privacidad y tuve oportunidad de revisarlo antes de firmar el contrato de alquiler. Esta constancia no implica renuncia de derechos ni consentimiento para recibir publicidad."
        contact = "Solicitudes de privacidad: utiliza el formulario de Contacto del sitio e incluye SOLICITUD DE PRIVACIDAD en tu mensaje. No incluyas contraseñas ni archivos de identidad."
    return {
        "version": version, "title": "Privacy Notice Receipt" if en else "Constancia de recepción del aviso de privacidad",
        "locale": "en" if en else "es", "company": company,
        "legalIdentityComplete": bool(company["legalEntityName"] and company["businessAddress"]),
        "renter": {"name": renter_name, "email": customer.email or user.email},
        "reservationId": reservation.public_id, "intro": intro, "sections": sections,
        "acknowledgement": acknowledgement, "contact": contact,
        "important": "This is an acknowledgement of receipt only; it does not create marketing consent or waive legal rights." if en else "Esta es únicamente una constancia de recepción; no crea consentimiento comercial ni supone renuncia a derechos legales.",
        "legalReferences": [
            "California Civil Code §§ 1798.100, 1798.105, 1798.106, 1798.110, 1798.115, 1798.120, 1798.121 and 1798.125, where applicable",
            "11 CCR § 7012 (Notice at Collection), where the CCPA applies",
            "California Civil Code §§ 1633.7 and 1633.9 (electronic records and signatures)",
        ],
    }


def get_or_create_rental_privacy_notice(s: DBSession, reservation: Reservation, customer: Customer, user: User, locale: str = "es") -> RentalPrivacyAcknowledgement:
    payload = build_rental_privacy_notice_payload(s, reservation, customer, user, locale)
    row = s.query(RentalPrivacyAcknowledgement).filter_by(reservation_id=reservation.id, user_id=user.id, version=payload["version"]).with_for_update().first()
    if row and row.status == "SIGNED":
        return row
    digest = hashlib.sha256(_agreement_canonical_json(payload).encode("utf-8")).hexdigest()
    if row is None:
        row = RentalPrivacyAcknowledgement(reservation_id=reservation.id, user_id=user.id, version=payload["version"], notice_hash=digest, notice_json=payload, status="PENDING")
        s.add(row)
    else:
        row.notice_hash, row.notice_json, row.status, row.updated_at = digest, payload, "PENDING", now()
    s.flush()
    return row


def build_rental_agreement_payload(s: DBSession, reservation: Reservation, customer: Customer, user: User, vehicle: Vehicle) -> dict:
    config_row = s.get(SiteConfiguration, 1)
    company_settings = (config_row.settings_json or {}) if config_row else {}
    company_name = str(company_settings.get("companyName") or "FRANKEY RentalsCars").strip()[:160]
    legal_entity_name = str(company_settings.get("legalEntityName") or "").strip()[:200]
    business_address = str(company_settings.get("businessAddress") or "").strip()[:500]
    business_phone = str(company_settings.get("businessPhone") or "").strip()[:40]
    business_email = str(company_settings.get("businessEmail") or "").strip()[:254]
    business_license_number = str(company_settings.get("businessLicenseNumber") or "").strip()[:100]
    # Vehicle Code § 24010(c) requires the rental provider's name and
    # California business address in the rental agreement; a phone is useful
    # contact information but is not listed as a statutory prerequisite.
    additional_policy = str(company_settings.get("defaultRentalPolicy") or "").strip()
    # Do not permit signature over a blank policy. The business must state the
    # actual mileage, fuel, deposit, return, damage/cleaning, toll, cancellation
    # and mandatory-fee terms (or expressly say "not applicable" where true).
    rental_terms_complete = len(additional_policy) >= 80
    legal_setup_complete = bool(legal_entity_name and business_address and rental_terms_complete)
    pickup_location = s.get(Location, reservation.pickup_location_id) if reservation.pickup_location_id else None
    return_location = s.get(Location, reservation.return_location_id) if reservation.return_location_id else None
    days = max(1, (reservation.return_at.date() - reservation.pickup_at.date()).days)
    renter_name = (f"{customer.first_name} {customer.last_name}").strip() or user.name or "Arrendatario"
    return {
        "version": RENTAL_AGREEMENT_VERSION,
        "companyName": company_name,
        "company": {
            "tradeName": company_name,
            "legalEntityName": legal_entity_name,
            "businessAddress": business_address,
            "businessPhone": business_phone,
            "businessEmail": business_email,
            "businessLicenseNumber": business_license_number,
        },
        "legalSetupComplete": legal_setup_complete,
        "rentalTermsComplete": rental_terms_complete,
        "reservation": {
            "id": reservation.public_id,
            "status": reservation.status,
            "vehicle": vehicle.name,
            "pickupAt": reservation.pickup_at.isoformat(),
            "returnAt": reservation.return_at.isoformat(),
            "pickupLocation": pickup_location.name if pickup_location else "Según confirmación de recogida",
            "returnLocation": return_location.name if return_location else "Según confirmación de devolución",
            "days": days,
        },
        "renter": {"name": renter_name, "email": customer.email or user.email},
        "charges": {
            "currency": reservation.currency,
            "subtotal": float(reservation.subtotal or 0),
            "taxes": float(reservation.taxes or 0),
            "fees": float(reservation.fees or 0),
            "total": float(reservation.total or 0),
        },
        "sections": [
            {
                "title": "1. Partes, vehículo y período",
                "body": f"{legal_entity_name or company_name}, que opera bajo el nombre comercial {company_name}, y {renter_name} registran esta reserva para el vehículo {vehicle.name}. Domicilio comercial del arrendador: {business_address or 'pendiente de completar'}. Contacto: {' · '.join(value for value in [business_phone, business_email] if value) or 'según los datos de contacto publicados por el arrendador'}. El período, los puntos de recogida y devolución y el importe son los que aparecen en el resumen individual. Los horarios se interpretan en la zona horaria local de California. Para alquileres sujetos a Vehicle Code § 24010, el contrato identifica al arrendador y el domicilio comercial donde el vehículo se alquila o entrega.",
            },
            {
                "title": "2. Requisitos del conductor y conductores autorizados",
                "body": "El arrendatario declara que cuenta con una licencia de conducir vigente y que cumple el requisito mínimo de edad de FRANKEY (20 años). Solo podrán conducir el arrendatario y las personas que sean conductores autorizados conforme a la ley de California o que estén expresamente identificadas y autorizadas en el contrato individual. La definición de conductor autorizado se rige por California Civil Code § 1939.01(e). Si se aplica una tarifa por conductor adicional, FRANKEY debe respetar § 1939.19 y sus excepciones, incluidas las aplicables al cónyuge, ciertos familiares y conductores empleados o compañeros de trabajo que cumplan los requisitos legales.",
            },
            {
                "title": "3. Seguridad del vehículo y equipo obligatorio",
                "body": "El arrendador debe entregar un vehículo mecánicamente seguro y con el equipo exigido para circular por carretera. Conforme a California Vehicle Code § 24010(a) y (c), el equipo obligatorio debe proporcionarse u ofrecerse y cualquier elemento obligatorio que el arrendatario rechace debe quedar identificado en el contrato o en un anexo de entrega firmado y asociado a esta reserva. La firma electrónica previa a la recogida no presume que se haya rechazado equipo ni sustituye la constancia de entrega. Antes de entregar las llaves, el arrendador debe completar el anexo de entrega: enumerará el equipo obligatorio proporcionado u ofrecido y consignará cada elemento que el arrendatario haya rechazado; si no hubo rechazos, indicará expresamente ninguno. Se facilitará una copia al arrendatario y se conservará con el contrato. El arrendatario se compromete a usar el vehículo de forma lícita y prudente, respetar las normas de tránsito, no conducir bajo los efectos de alcohol o drogas, no participar en carreras o pruebas de velocidad, no subarrendar ni entregar el vehículo a conductores no autorizados y no remolcar ni empujar otros vehículos u objetos sin autorización escrita. Debe proteger las llaves y comunicar sin demora cualquier accidente, daño, robo, inmovilización o citación relacionada con el alquiler.",
            },
            {
                "title": "4. Accidentes, robo, daños y responsabilidad",
                "body": "En caso de accidente, el arrendatario deberá detenerse en un lugar seguro, solicitar asistencia de emergencia cuando sea necesario, informar a las autoridades cuando corresponda y avisar a FRANKEY tan pronto como sea razonablemente posible. Conforme a California Civil Code §§ 1939.03 y 1939.05, cualquier responsabilidad por colisión se limita al valor justo de mercado del vehículo y a los conceptos legales permitidos: piezas, mano de obra calculada según tarifas y tiempos admitidos, y cargos reales pagados por remolque, almacenamiento o depósito municipal. Los descuentos y ajustes recibidos deben descontarse o acreditarse. Conforme a § 1939.07, toda reclamación por daños o pérdida (salvo pérdida de uso) debe guardar relación razonable con la pérdida real; la compañía debe mitigarla y no puede cobrar daños físicos por encima del coste real de reparación o del estimado de reparación si decide no reparar, descontando descuentos y reducciones. No podrá recuperar de un conductor autorizado importes por los que ya haya obtenido compensación de otra persona. Si existe cobertura personal o empresarial del arrendatario y se confirma durante horario hábil, el arrendatario puede solicitar que la reclamación se presente a su aseguradora; seguirá siendo responsable de lo que esa póliza no cubra. La tarifa administrativa no puede exceder los límites de § 1939.05(d): no se cobra si piezas y mano de obra suman $100 o menos; el máximo es $50 si superan $100 y llegan hasta $500, $100 si superan $500 y llegan hasta $1,500, y $150 si superan $1,500. Para robo, la compañía debe probar con evidencia clara y convincente que el arrendatario o conductor autorizado no ejerció cuidado ordinario. Existe una presunción de no responsabilidad cuando el conductor devuelve la llave y presenta un reporte oficial a la policía dentro de las 24 horas de conocer el robo, coopera razonablemente y no hay evidencia que permita rebatir esa presunción por participación en el robo. El vandalismo no relacionado con robo tiene un límite legal de $500; el vandalismo ligado a robo sigue el tratamiento previsto en § 1939.03(c). Nada de esta cláusula crea responsabilidad ilimitada ni elimina protecciones legales.",
            },
            {
                "title": "5. Exención opcional por daños e seguros",
                "body": "Esta reserva no incluye ni selecciona una exención opcional por daños (damage waiver) ni un seguro adicional. California Civil Code § 1939.13 prohíbe exigir la compra de estos productos opcionales o inducirla mediante prácticas injustas o coercitivas; rechazar una exención o seguro no puede ser motivo para rechazar la reserva, limitar la disponibilidad del vehículo, exigir un depósito o bloquear una tarjeta por un importe equivalente al depósito. Si en el futuro FRANKEY ofrece una exención por un cargo adicional, deberá mostrarse de forma clara y destacada la naturaleza y alcance de la responsabilidad, el posible solapamiento con seguro personal o cobertura de tarjeta, la recomendación de consultar al asegurador, el carácter opcional y el precio o rango de precios, conforme a § 1939.09 y a los avisos que exige la ley. Una exención contratada debe eliminar la responsabilidad del arrendatario por los daños, pérdida, pérdida de uso y gastos relacionados, salvo las excepciones legales específicas permitidas en § 1939.09(b); no se pueden inventar exclusiones adicionales. Si FRANKEY ofrece seguro de alquiler, solo podrá hacerlo al cumplir los requisitos de licencia, materiales escritos, evidencia de cobertura y avisos reconocidos por California Insurance Code § 1758.86(c). El seguro puede duplicar una cobertura que el arrendatario ya tenga; FRANKEY no evalúa las pólizas personales del cliente.",
            },
            {
                "title": "6. Precio y cargos de esta reserva",
                "body": f"El desglose vinculante de esta reserva es: subtotal {reservation.subtotal or 0:.2f} {reservation.currency}; impuestos {reservation.taxes or 0:.2f} {reservation.currency}; cargos identificados {reservation.fees or 0:.2f} {reservation.currency}; total cotizado {reservation.total or 0:.2f} {reservation.currency}. No se incorporan por esta cláusula importes no mostrados en el resumen. Cualquier cargo adicional permitido deberá estar identificado, explicado y comunicado al arrendatario antes de que quede obligado a pagarlo.",
            },
            {
                "title": "7. Devolución y condiciones específicas",
                "body": "El vehículo debe devolverse en la fecha, hora y ubicación indicadas en el resumen, salvo modificación aceptada por FRANKEY. El kilometraje incluido, política de combustible, depósito, devolución tardía, limpieza, peajes, restricciones geográficas y demás condiciones particulares solo serán exigibles cuando se indiquen de forma clara en el resumen o en un anexo aceptado por el arrendatario. Esta plantilla no inventa una tarifa, límite de millas, depósito ni penalización que no haya sido informada.",
            },
            {
                "title": "8. Documentos y privacidad",
                "body": "Los documentos de identidad se procesan para verificar la identidad, la licencia y la elegibilidad de alquiler; el acceso se limita al personal autorizado y los archivos se almacenan cifrados. Cuando la California Consumer Privacy Act (CCPA/CPRA) sea aplicable, números de licencia, identificación estatal y pasaporte se consideran información personal sensible; el aviso en el punto de recopilación debe explicar las categorías, finalidades y períodos o criterios de conservación, y el cliente conserva los derechos que la ley le otorgue. Consulta el aviso de privacidad vigente de FRANKEY antes de firmar.",
            },
            {
                "title": "9. Firma electrónica e intención",
                "body": "Al escribir su nombre completo, marcar la casilla de aceptación y pulsar el botón de firma, el arrendatario adopta ese nombre como su firma electrónica y manifiesta la intención de firmar este registro electrónico. FRANKEY conserva la versión, el hash del texto mostrado, la fecha y hora, la cuenta autenticada y datos técnicos de auditoría. California Civil Code §§ 1633.7 y 1633.9 reconocen los registros y firmas electrónicas y regulan su atribución; por ello se registra la sesión autenticada, el hash del contrato, el trazo adoptado, la fecha y hora, y la declaración expresa de intención. La atribución y la intención se valoran conforme al contexto y las circunstancias de la transacción.",
            },
            {
                "title": "10. Orden de aplicación",
                "body": "Este acuerdo no limita derechos irrenunciables del consumidor ni autoriza condiciones contrarias a la ley. Si una disposición entra en conflicto con una norma obligatoria, prevalecerá la norma aplicable. Toda condición específica adicional debe constar de forma visible en el resumen de la reserva o en un anexo aceptado electrónicamente.",
            },
        ],
        "additionalPolicy": additional_policy,
        "legalReferences": [
            "California Civil Code §§ 1939.01, 1939.03, 1939.05, 1939.07, 1939.09, 1939.13 and 1939.19",
            "California Vehicle Code § 24010(a) and (c) (required equipment, vehicle safety and rental contract disclosures)",
            "California Civil Code §§ 1633.7 and 1633.9 (Uniform Electronic Transactions Act)",
            "California Insurance Code § 1758.86(c), if rental insurance is offered",
            "California Consumer Privacy Act / CPRA, including §§ 1798.100 and 1798.140, where applicable",
        ],
        "disclosures": [
            "No optional insurance or damage waiver is selected by this signature unless separately itemized and accepted.",
            "No unlisted deposit, mileage limit, fuel charge, late-return fee or other amount is created by this template.",
        ],
    }


def get_or_create_rental_agreement(s: DBSession, reservation: Reservation, customer: Customer, user: User, vehicle: Vehicle) -> RentalAgreement:
    row = s.query(RentalAgreement).filter_by(reservation_id=reservation.id).with_for_update().first()
    if row and row.status == "SIGNED":
        return row
    payload = build_rental_agreement_payload(s, reservation, customer, user, vehicle)
    canonical = _agreement_canonical_json(payload)
    digest = hashlib.sha256(canonical.encode("utf-8")).hexdigest()
    if row is None:
        row = RentalAgreement(
            reservation_id=reservation.id, user_id=user.id, version=RENTAL_AGREEMENT_VERSION,
            agreement_hash=digest, agreement_json=payload, status="PENDING",
        )
        s.add(row)
    else:
        row.user_id = user.id
        row.version = RENTAL_AGREEMENT_VERSION
        row.agreement_hash = digest
        row.agreement_json = payload
        row.status = "PENDING"
        row.updated_at = now()
    s.flush()
    return row


@app.get("/api/v1/account/reservations/{reservation_id}/privacy-notice")
def get_rental_privacy_notice(reservation_id: str, request: Request, locale: str = Query(default="es", pattern="^(es|en)$"), s: DBSession = Depends(db)):
    _, user = require_auth(request, s, "client")
    customer = s.query(Customer).filter_by(user_id=user.id).first()
    if not customer:
        raise HTTPException(404, "No encontramos el perfil del cliente.")
    reservation = s.query(Reservation).filter_by(public_id=reservation_id, customer_id=customer.id).first()
    if not reservation:
        raise HTTPException(404, "No encontramos esta reserva.")
    if reservation.status != "CONFIRMED" or user.identity_status != "verified":
        raise HTTPException(409, "La reserva debe estar aprobada y la identidad verificada antes de continuar.")
    row = get_or_create_rental_privacy_notice(s, reservation, customer, user, locale)
    s.commit()
    return {"status": row.status, "version": row.version, "noticeHash": row.notice_hash, "notice": row.notice_json,
            "signerName": row.signer_name or (f"{customer.first_name} {customer.last_name}").strip() or user.name,
            "signedAt": row.signed_at.isoformat() if row.signed_at else None, "signaturePaths": row.signature_paths or [],
            "signatureHash": row.signature_hash or ""}


@app.post("/api/v1/account/reservations/{reservation_id}/privacy-notice/sign")
def sign_rental_privacy_notice(reservation_id: str, payload: RentalPrivacyNoticeSignPayload, request: Request, s: DBSession = Depends(db)):
    session, user = require_auth(request, s, "client")
    require_csrf(request, session)
    customer = s.query(Customer).filter_by(user_id=user.id).first()
    if not customer:
        raise HTTPException(404, "No encontramos el perfil del cliente.")
    reservation = s.query(Reservation).filter_by(public_id=reservation_id, customer_id=customer.id).with_for_update().first()
    if not reservation:
        raise HTTPException(404, "No encontramos esta reserva.")
    if reservation.status != "CONFIRMED" or user.identity_status != "verified":
        raise HTTPException(409, "La reserva debe estar aprobada y la identidad verificada antes de firmar.")
    row = s.query(RentalPrivacyAcknowledgement).filter_by(
        reservation_id=reservation.id, user_id=user.id, version=payload.version
    ).with_for_update().first()
    if not row or row.status == "SIGNED" or not row.version.startswith(f"{RENTAL_PRIVACY_NOTICE_VERSION}-"):
        raise HTTPException(409, "Abre y revisa la constancia de privacidad vigente antes de firmarla.")
    if not (row.notice_json or {}).get("legalIdentityComplete"):
        raise HTTPException(409, "El administrador debe identificar al arrendador con su nombre legal y domicilio comercial en California antes de firmar la constancia de privacidad.")
    if not payload.signature_intent:
        raise HTTPException(400, "Debes confirmar que recibiste y revisaste el aviso.")
    if not payload.signature_paths or any(len(path) > 4096 or not re.fullmatch(r"[MmLlHhVvCcSsQqTtAaZz0-9,.\s+-]+", path) for path in payload.signature_paths):
        raise HTTPException(422, "Dibuja tu firma en el recuadro antes de continuar.")
    if not hmac.compare_digest(payload.notice_hash, row.notice_hash):
        raise HTTPException(409, "El aviso cambió. Vuelve a abrirlo y revisa la versión vigente.")
    expected_name = " ".join((f"{customer.first_name} {customer.last_name}".strip() or user.name).casefold().split())
    signer_name = " ".join(payload.signer_name.strip().casefold().split())
    if len(signer_name) < 2 or signer_name != expected_name:
        raise HTTPException(422, "Escribe tu nombre completo exactamente como aparece en tu perfil.")
    clock = now()
    row.status, row.signer_name, row.signature_method, row.signature_intent = "SIGNED", payload.signer_name.strip()[:160], "drawn_signature_and_explicit_acknowledgement", True
    row.signature_paths = payload.signature_paths
    row.signature_hash = hashlib.sha256(_agreement_canonical_json(payload.signature_paths).encode("utf-8")).hexdigest()
    row.signed_at = clock
    row.signer_ip = (request.headers.get("CF-Connecting-IP") or (request.client.host if request.client else ""))[:64]
    row.signer_user_agent = request.headers.get("User-Agent", "")[:300]
    row.updated_at = clock
    audit(s, request, user.id, "rental_privacy_notice_acknowledged", "rental_privacy_acknowledgements", row.id, {"reservationId": reservation.public_id, "version": row.version, "noticeHash": row.notice_hash, "signatureHash": row.signature_hash})
    s.commit()
    return {"ok": True, "status": row.status, "version": row.version, "noticeHash": row.notice_hash, "signedAt": row.signed_at.isoformat(), "signerName": row.signer_name}


def send_signed_rental_agreement_email(s: DBSession, reservation: Reservation, customer: Customer, user: User, agreement: RentalAgreement, *, force: bool = False) -> dict:
    privacy_ack = s.query(RentalPrivacyAcknowledgement).filter(
        RentalPrivacyAcknowledgement.reservation_id == reservation.id,
        RentalPrivacyAcknowledgement.user_id == user.id,
        RentalPrivacyAcknowledgement.status == "SIGNED",
    ).order_by(RentalPrivacyAcknowledgement.created_at.desc()).first()
    if not privacy_ack or agreement.status != "SIGNED":
        return {"sent": False, "status": "NOT_READY"}
    delivery = s.query(RentalAgreementDelivery).filter_by(agreement_id=agreement.id).with_for_update().first()
    if delivery and delivery.status == "SENT" and delivery.sent_at and not force:
        return {"sent": True, "status": "SENT", "recipient": delivery.recipient}
    if delivery is None:
        delivery = RentalAgreementDelivery(agreement_id=agreement.id, user_id=user.id)
        s.add(delivery)
        s.flush()
    recipient = (customer.email or user.email or "").strip().lower()
    delivery.recipient = recipient
    delivery.attempts = int(delivery.attempts or 0) + 1
    delivery.last_error = ""
    if not recipient:
        delivery.status, delivery.last_error = "NO_RECIPIENT", "El perfil no tiene un correo electrónico."
        s.commit()
        return {"sent": False, "status": delivery.status}
    provider = email_delivery_provider()
    if not provider:
        delivery.status, delivery.last_error = "NOT_CONFIGURED", "No hay proveedor transaccional configurado. Añade una API key y un remitente autorizado en Render."
        s.commit()
        return {"sent": False, "status": delivery.status, "recipient": recipient}
    if provider == "sender":
        delivery.status, delivery.last_error = "ATTACHMENT_UNSUPPORTED", "El proveedor Sender está configurado para mensajes sin adjuntos. Usa Resend o Brevo para entregar el PDF."
        s.commit()
        return {"sent": False, "status": delivery.status, "recipient": recipient, "provider": provider}
    privacy_notice, agreement_payload = privacy_ack.notice_json or {}, agreement.agreement_json or {}
    pdf_bytes = render_signed_rental_packet_pdf(agreement_payload, privacy_notice, privacy_ack, agreement)
    if len(pdf_bytes) > 4 * 1024 * 1024:
        delivery.status, delivery.last_error = "FAILED", "El PDF supera el tamaño máximo interno para adjuntos."
        s.commit()
        return {"sent": False, "status": delivery.status, "recipient": recipient}
    safe_id = re.sub(r"[^A-Za-z0-9_-]", "-", reservation.public_id)[:64] or "reservation"
    attachment = {
        "name": f"Frankey-Rental-Agreement-{safe_id}.pdf",
        "filename": f"Frankey-Rental-Agreement-{safe_id}.pdf",
        "content": base64.b64encode(pdf_bytes).decode("ascii"),
    }
    safe_name = html_lib.escape(str(customer.first_name or user.name or "Cliente")[:100])
    safe_vehicle = html_lib.escape(str((agreement_payload.get("reservation") or {}).get("vehicle") or "vehículo")[:160])
    safe_reference = html_lib.escape(str(reservation.public_id)[:64])
    html = (
        "<div style='margin:0;padding:32px 12px;background:#f3f6f3;font-family:Arial,sans-serif;color:#17231d'>"
        "<div style='max-width:620px;margin:auto;background:#fff;border:1px solid #dfe7e1;border-radius:16px;overflow:hidden'>"
        "<div style='padding:26px 30px;background:#18392c;color:#fff'><div style='font-size:12px;letter-spacing:2px'>FRANKEY RENTALSCARS</div><h1 style='font-size:22px;margin:12px 0 0'>Tu contrato está firmado</h1></div>"
        "<div style='padding:28px 30px;line-height:1.65'>"
        f"<p>Hola {safe_name},</p><p>Adjuntamos tu contrato de alquiler y la constancia de recepción del aviso de privacidad del vehículo <strong>{safe_vehicle}</strong>.</p>"
        f"<p><strong>Reserva:</strong> {safe_reference}</p><p>El PDF contiene el resumen de la reserva, las condiciones, las cláusulas sobre daños y robo y las evidencias de firma electrónica.</p>"
        "<p>Gracias por elegir Frankey RentalsCars.</p></div><div style='padding:16px 30px;background:#f7f9f7;color:#6b776f;font-size:11px'>Mensaje transaccional relacionado con una reserva. No es publicidad.</div></div></div>"
    )
    text_body = f"Hola {customer.first_name or user.name or 'Cliente'},\n\nAdjuntamos tu contrato de alquiler firmado y la constancia de recepción del aviso de privacidad.\nVehículo: {(agreement_payload.get('reservation') or {}).get('vehicle', '')}\nReserva: {reservation.public_id}\n\nConserva el PDF para tus registros.\nFrankey RentalsCars"
    sent = send_transactional_email(recipient, f"Frankey RentalsCars · Contrato firmado · {reservation.public_id}", html, text_body, attachments=[attachment])
    if sent:
        delivery.status, delivery.sent_at, delivery.last_error = "SENT", now(), ""
    else:
        delivery.status, delivery.last_error = "FAILED", f"{provider.capitalize()} no confirmó la aceptación del mensaje. Revisa la API key, el dominio/remitente autorizado y los registros del proveedor."
    s.commit()
    return {"sent": bool(sent), "status": delivery.status, "recipient": recipient, "attempts": delivery.attempts, "provider": provider}


@app.get("/api/v1/account/reservations/{reservation_id}/agreement")
def get_rental_agreement(reservation_id: str, request: Request, s: DBSession = Depends(db)):
    _, user = require_auth(request, s, "client")
    customer = s.query(Customer).filter_by(user_id=user.id).first()
    if not customer:
        raise HTTPException(404, "No encontramos el perfil del cliente.")
    reservation = s.query(Reservation).filter_by(public_id=reservation_id, customer_id=customer.id).first()
    if not reservation:
        raise HTTPException(404, "No encontramos esta reserva.")
    if reservation.status != "CONFIRMED":
        raise HTTPException(409, "El contrato estará disponible cuando la solicitud haya sido aprobada.")
    if user.identity_status != "verified":
        raise HTTPException(409, "La identidad debe estar aprobada antes de firmar el contrato.")
    privacy_ack = s.query(RentalPrivacyAcknowledgement).filter(
        RentalPrivacyAcknowledgement.reservation_id == reservation.id,
        RentalPrivacyAcknowledgement.user_id == user.id,
        RentalPrivacyAcknowledgement.status == "SIGNED",
        RentalPrivacyAcknowledgement.version.like(f"{RENTAL_PRIVACY_NOTICE_VERSION}-%"),
    ).order_by(RentalPrivacyAcknowledgement.created_at.desc()).first()
    if not privacy_ack:
        raise HTTPException(409, {"code": "PRIVACY_NOTICE_REQUIRED", "message": "Primero revisa y firma la constancia de recepción del aviso de privacidad."})
    vehicle = s.get(Vehicle, reservation.vehicle_id)
    if not vehicle:
        raise HTTPException(404, "No encontramos el vehículo de esta reserva.")
    agreement = get_or_create_rental_agreement(s, reservation, customer, user, vehicle)
    s.commit()
    return {
        "status": agreement.status,
        "version": agreement.version,
        "agreementHash": agreement.agreement_hash,
        "agreement": agreement.agreement_json,
        "signerName": agreement.signer_name or (f"{customer.first_name} {customer.last_name}").strip() or user.name,
        "signedAt": agreement.signed_at.isoformat() if agreement.signed_at else None,
        "signaturePaths": agreement.signature_paths or [],
        "signatureHash": agreement.signature_hash or "",
    }


@app.post("/api/v1/account/reservations/{reservation_id}/agreement/sign")
def sign_rental_agreement(reservation_id: str, payload: RentalAgreementSignPayload, request: Request, s: DBSession = Depends(db)):
    session, user = require_auth(request, s, "client")
    require_csrf(request, session)
    customer = s.query(Customer).filter_by(user_id=user.id).first()
    if not customer:
        raise HTTPException(404, "No encontramos el perfil del cliente.")
    reservation = s.query(Reservation).filter_by(public_id=reservation_id, customer_id=customer.id).with_for_update().first()
    if not reservation:
        raise HTTPException(404, "No encontramos esta reserva.")
    if reservation.status != "CONFIRMED" or user.identity_status != "verified":
        raise HTTPException(409, "La reserva debe estar aprobada y la identidad verificada antes de firmar.")
    privacy_ack = s.query(RentalPrivacyAcknowledgement).filter(
        RentalPrivacyAcknowledgement.reservation_id == reservation.id,
        RentalPrivacyAcknowledgement.user_id == user.id,
        RentalPrivacyAcknowledgement.status == "SIGNED",
        RentalPrivacyAcknowledgement.version.like(f"{RENTAL_PRIVACY_NOTICE_VERSION}-%"),
    ).order_by(RentalPrivacyAcknowledgement.created_at.desc()).first()
    if not privacy_ack:
        raise HTTPException(409, "Primero revisa y firma la constancia de recepción del aviso de privacidad.")
    row = s.query(RentalAgreement).filter_by(reservation_id=reservation.id, user_id=user.id).with_for_update().first()
    if not row:
        raise HTTPException(409, "Abre y revisa el contrato completo antes de firmarlo.")
    if row.status == "SIGNED":
        raise HTTPException(409, "Este contrato ya está firmado.")
    if not (row.agreement_json or {}).get("legalSetupComplete"):
        raise HTTPException(409, "El administrador debe completar el nombre legal del arrendador, el domicilio comercial en California y las condiciones reales del alquiler antes de habilitar la firma. El teléfono y correo son contactos recomendados, no requisitos legales de esta validación.")
    if not payload.signature_intent:
        raise HTTPException(400, "Debes confirmar expresamente que deseas firmar electrónicamente.")
    if not payload.signature_paths or any(
        len(path) > 4096 or not re.fullmatch(r"[MmLlHhVvQqTtCcSsAaZz0-9,.\s+-]+", path)
        for path in payload.signature_paths
    ):
        raise HTTPException(422, "Dibuja tu firma en el recuadro antes de continuar.")
    if not hmac.compare_digest(payload.agreement_hash, row.agreement_hash):
        raise HTTPException(409, "El contrato cambió. Vuelve a abrirlo y revisa la versión actualizada.")
    expected_name = " ".join((f"{customer.first_name} {customer.last_name}".strip() or user.name).casefold().split())
    signer_name = " ".join(payload.signer_name.strip().casefold().split())
    if len(signer_name) < 2 or signer_name != expected_name:
        raise HTTPException(422, "Escribe tu nombre completo exactamente como aparece en tu perfil.")
    clock = now()
    row.status = "SIGNED"
    row.signer_name = payload.signer_name.strip()[:160]
    row.signature_method = "drawn_signature_and_explicit_intent"
    row.signature_intent = True
    row.signature_paths = payload.signature_paths
    row.signature_hash = hashlib.sha256(_agreement_canonical_json(payload.signature_paths).encode("utf-8")).hexdigest()
    row.signed_at = clock
    row.signer_ip = (request.headers.get("CF-Connecting-IP") or (request.client.host if request.client else ""))[:64]
    row.signer_user_agent = request.headers.get("User-Agent", "")[:300]
    row.updated_at = clock
    audit(s, request, user.id, "rental_agreement_signed", "rental_agreements", row.id, {
        "reservationId": reservation.public_id, "version": row.version, "agreementHash": row.agreement_hash,
        "signatureMethod": row.signature_method, "signatureHash": row.signature_hash,
    })
    s.commit()
    delivery = send_signed_rental_agreement_email(s, reservation, customer, user, row)
    s.refresh(row)
    return {"ok": True, "status": row.status, "version": row.version, "agreementHash": row.agreement_hash,
            "signedAt": row.signed_at.isoformat(), "signerName": row.signer_name, "emailDelivery": delivery}


@app.get("/api/v1/account/reservations/{reservation_id}/agreement/pdf")
def download_signed_rental_agreement_pdf(reservation_id: str, request: Request, s: DBSession = Depends(db)):
    _, user = require_auth(request, s, "client")
    customer = s.query(Customer).filter_by(user_id=user.id).first()
    if not customer:
        raise HTTPException(404, "No encontramos el perfil del cliente.")
    reservation = s.query(Reservation).filter_by(public_id=reservation_id, customer_id=customer.id).first()
    if not reservation:
        raise HTTPException(404, "No encontramos esta reserva.")
    agreement = s.query(RentalAgreement).filter_by(reservation_id=reservation.id, user_id=user.id, status="SIGNED").first()
    privacy_ack = s.query(RentalPrivacyAcknowledgement).filter(
        RentalPrivacyAcknowledgement.reservation_id == reservation.id,
        RentalPrivacyAcknowledgement.user_id == user.id,
        RentalPrivacyAcknowledgement.status == "SIGNED",
    ).order_by(RentalPrivacyAcknowledgement.created_at.desc()).first()
    if not agreement or not privacy_ack:
        raise HTTPException(409, "El contrato y el aviso de privacidad deben estar firmados para descargar la copia.")
    pdf_bytes = render_signed_rental_packet_pdf(agreement.agreement_json or {}, privacy_ack.notice_json or {}, privacy_ack, agreement)
    safe_id = re.sub(r"[^A-Za-z0-9_-]", "-", reservation.public_id)[:64] or "reservation"
    return Response(content=pdf_bytes, media_type="application/pdf", headers={
        "Content-Disposition": f'attachment; filename="Frankey-Rental-Agreement-{safe_id}.pdf"',
        "Cache-Control": "private, no-store, max-age=0", "Pragma": "no-cache",
    })


@app.post("/api/v1/account/reservations/{reservation_id}/agreement/email")
def resend_signed_rental_agreement_email(reservation_id: str, request: Request, s: DBSession = Depends(db)):
    session, user = require_auth(request, s, "client")
    require_csrf(request, session)
    customer = s.query(Customer).filter_by(user_id=user.id).first()
    if not customer:
        raise HTTPException(404, "No encontramos el perfil del cliente.")
    reservation = s.query(Reservation).filter_by(public_id=reservation_id, customer_id=customer.id).first()
    if not reservation:
        raise HTTPException(404, "No encontramos esta reserva.")
    agreement = s.query(RentalAgreement).filter_by(reservation_id=reservation.id, user_id=user.id, status="SIGNED").first()
    if not agreement:
        raise HTTPException(409, "Primero debe estar firmado el contrato de alquiler.")
    delivery = send_signed_rental_agreement_email(s, reservation, customer, user, agreement, force=True)
    return {"ok": True, "emailDelivery": delivery}


@app.get("/api/v1/account/payments")
def my_payments(
    request: Request,
    s: DBSession = Depends(db),
):
    _, u = require_auth(
        request,
        s,
        "client",
    )

    c = (
        s.query(Customer)
        .filter_by(user_id=u.id)
        .first()
    )

    if not c:
        return []

    rows = (
        s.query(Payment, Reservation)
        .join(
            Reservation,
            Reservation.id == Payment.reservation_id,
        )
        .filter(
            Reservation.customer_id == c.id,
            Payment.provider == "square",
        )
        .order_by(
            Payment.created_at.desc()
        )
        .all()
    )

    return [
        {
            "id": p.public_id,
            "reservation": r.public_id,
            "amount": float(p.amount),
            "currency": p.currency,
            "status": p.status,
            "provider": p.provider,
            "checkoutUrl": p.checkout_url,
            "createdAt": p.created_at.isoformat(),
        }
        for p, r in rows
    ]


def calculate_rental_quote(vehicle: Vehicle, pickup_at: datetime, return_at: datetime) -> dict:
    """Single authoritative pricing function shared by previews and saved reservations."""
    if return_at <= pickup_at:
        raise HTTPException(422, "Return date must be after pickup date.")

    days = max(1, (return_at.date() - pickup_at.date()).days)
    metadata = vehicle.metadata_json if isinstance(vehicle.metadata_json, dict) else {}
    discount_percent = int(metadata.get("offer_discount_percent") or 0)
    if not metadata.get("offer_enabled") or discount_percent < 0 or discount_percent > 70:
        discount_percent = 0

    base_daily_rate = Decimal(str(vehicle.price_per_day or 0)).quantize(Decimal("0.01"))
    daily_rate = base_daily_rate
    if discount_percent:
        daily_rate = (base_daily_rate * Decimal(100 - discount_percent) / Decimal(100)).quantize(Decimal("0.01"))

    base_subtotal = (Decimal(days) * base_daily_rate).quantize(Decimal("0.01"))
    subtotal = (Decimal(days) * daily_rate).quantize(Decimal("0.01"))
    discount_amount = (base_subtotal - subtotal).quantize(Decimal("0.01"))
    tax_rate = Decimal("0.0875")
    taxes = (subtotal * tax_rate).quantize(Decimal("0.01"))
    fees = Decimal("0.00")
    total = (subtotal + taxes + fees).quantize(Decimal("0.01"))

    return {
        "days": days,
        "baseDailyRate": base_daily_rate,
        "dailyRate": daily_rate,
        "discountPercent": discount_percent,
        "discountAmount": discount_amount,
        "baseSubtotal": base_subtotal,
        "subtotal": subtotal,
        "taxRatePercent": tax_rate * Decimal("100"),
        "taxes": taxes,
        "fees": fees,
        "total": total,
    }


def demo_payment_token_hash(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def create_demo_payment_link(
    s: DBSession,
    reservation: Reservation,
    actor_user_id: int,
    request: Request,
):
    """Create/reuse a no-charge demo link for one approved reservation."""
    latest = (
        s.query(Payment)
        .filter(Payment.reservation_id == reservation.id)
        .order_by(Payment.id.desc())
        .first()
    )
    if latest and latest.status == "PAID":
        raise HTTPException(409, "This reservation already has a completed payment record.")
    if latest and latest.provider == "demo" and latest.status == "PENDING" and latest.checkout_url:
        return latest, True

    raw_token = secrets.token_urlsafe(32)
    checkout_url = (
        FRONTEND_ORIGIN.rstrip("/")
        + "/checkout/demo?token="
        + quote(raw_token, safe="")
    )
    payment = Payment(
        public_id=f"PAY-{uuid.uuid4().hex[:10].upper()}",
        reservation_id=reservation.id,
        provider="demo",
        status="PENDING",
        amount=reservation.total,
        currency=reservation.currency,
        checkout_url=checkout_url,
        demo_token_hash=demo_payment_token_hash(raw_token),
    )
    s.add(payment)
    s.flush()
    audit(
        s,
        request,
        actor_user_id,
        "create",
        "payments",
        payment.public_id,
        {"reservation_id": reservation.public_id, "provider": "demo", "realCharge": False},
    )
    s.commit()
    return payment, False


def demo_payment_from_token(s: DBSession, token: str, *, for_update: bool = False):
    token = str(token or "").strip()
    if len(token) < 32 or len(token) > 128:
        raise HTTPException(404, "Demo checkout link not found.")
    query = s.query(Payment).filter(
        Payment.provider == "demo",
        Payment.demo_token_hash == demo_payment_token_hash(token),
    )
    if for_update:
        query = query.with_for_update()
    payment = query.first()
    if not payment:
        raise HTTPException(404, "Demo checkout link not found or expired.")
    return payment


@app.post("/api/v1/account/reservations")
def create_reservation(
    payload: ReservationIn,
    request: Request,
    background_tasks: BackgroundTasks,
    s: DBSession = Depends(db),
):
    sess, u = require_auth(
        request,
        s,
        "client",
    )

    c = require_rental_ready(request, s, sess, u)

    if payload.return_at <= payload.pickup_at:
        raise HTTPException(
            400,
            "Return date must be after pickup date",
        )

    if payload.pickup_location_id is not None and payload.pickup_place_id:
        raise HTTPException(422, "Choose one pickup location source.")
    if payload.return_location_id is not None and payload.return_place_id:
        raise HTTPException(422, "Choose one return location source.")

    pickup_location_id = payload.pickup_location_id
    pickup_place_id = payload.pickup_place_id
    return_location_id = payload.return_location_id
    return_place_id = payload.return_place_id

    if pickup_location_id is None and not pickup_place_id:
        raise HTTPException(422, "Choose a pickup location in California.")
    if return_location_id is None and not return_place_id:
        return_location_id = pickup_location_id
        return_place_id = pickup_place_id

    if pickup_location_id is not None:
        pickup_location = s.query(Location).filter(
            Location.id == pickup_location_id,
            Location.active.is_(True),
            Location.country_code == "US",
            Location.state_region == "California",
        ).first()
        if not pickup_location:
            raise HTTPException(422, "Pickup location is not available in California.")
    if return_location_id is not None:
        return_location = s.query(Location).filter(
            Location.id == return_location_id,
            Location.active.is_(True),
            Location.country_code == "US",
            Location.state_region == "California",
        ).first()
        if not return_location:
            raise HTTPException(422, "Return location is not available in California.")

    # Revalidate Google Place IDs at booking time. Only the IDs are saved;
    # names and formatted addresses returned by Google remain transient.
    if pickup_place_id:
        verify_california_google_place(pickup_place_id)
    if return_place_id:
        verify_california_google_place(return_place_id)

    # Lock the selected vehicle row until this booking transaction commits.
    # This serializes competing reservations for the same vehicle on MySQL/TiDB.
    vehicle = (
        s.query(Vehicle)
        .filter(Vehicle.id == payload.vehicle_id)
        .with_for_update()
        .first()
    )

    if (
        not vehicle
        or vehicle.status != "ACTIVE"
    ):
        raise HTTPException(
            404,
            "Vehicle unavailable",
        )

    clash = (
        s.query(Reservation)
        .filter(
            Reservation.vehicle_id == vehicle.id,
            Reservation.status.in_(
                [
                    "PENDING",
                    "CONFIRMED",
                    "ACTIVE",
                ]
            ),
            Reservation.pickup_at < payload.return_at,
            Reservation.return_at > payload.pickup_at,
        )
        .first()
    )

    if clash:
        raise HTTPException(
            409,
            "Vehicle is already reserved for those dates",
        )

    maintenance_clash = s.query(VehicleMaintenance.id).filter(
        VehicleMaintenance.vehicle_id == vehicle.id,
        VehicleMaintenance.status == "ACTIVE",
        VehicleMaintenance.start_at < payload.return_at,
        VehicleMaintenance.end_at > payload.pickup_at,
    ).first()
    if maintenance_clash:
        raise HTTPException(409, "Vehicle is in maintenance for those dates")

    quote = calculate_rental_quote(vehicle, payload.pickup_at, payload.return_at)
    subtotal = quote["subtotal"]
    taxes = quote["taxes"]
    total = quote["total"]

    r = Reservation(
        public_id=f"RS-{uuid.uuid4().hex[:10].upper()}",
        customer_id=c.id,
        vehicle_id=vehicle.id,
        pickup_location_id=pickup_location_id,
        return_location_id=return_location_id,
        pickup_place_id=pickup_place_id,
        return_place_id=return_place_id,
        pickup_at=payload.pickup_at,
        return_at=payload.return_at,
        status="PENDING",
        currency=payload.currency,
        subtotal=subtotal,
        taxes=taxes,
        fees=Decimal("0"),
        total=total,
        notes=payload.notes,
    )

    s.add(r)
    s.flush()

    notify_user(
        s, u.id, "reservation", "Solicitud recibida",
        f"Recibimos tu solicitud {r.public_id}. Te avisaremos cuando se actualice.",
        "/account?tab=reservations",
    )
    notify_admins(
        s, "reservation", "Nueva solicitud de reserva",
        f"{vehicle.name} · {r.public_id}",
        "/panel?section=reservations",
    )
    audit(
        s,
        request,
        u.id,
        "create",
        "reservations",
        r.id,
    )

    s.commit()
    background_tasks.add_task(
        dispatch_admin_notification,
        "Nueva solicitud de reserva",
        f"{vehicle.name} · {r.public_id}",
        "Abre el panel para revisar la nueva solicitud.",
        "/panel?section=reservations",
    )

    return {
        "id": r.public_id,
        "days": quote["days"],
        "baseDailyRate": float(quote["baseDailyRate"]),
        "dailyRate": float(quote["dailyRate"]),
        "discountPercent": quote["discountPercent"],
        "discountAmount": float(quote["discountAmount"]),
        "baseSubtotal": float(quote["baseSubtotal"]),
        "subtotal": float(subtotal),
        "taxRatePercent": float(quote["taxRatePercent"]),
        "taxes": float(taxes),
        "fees": float(quote["fees"]),
        "total": float(total),
        "currency": r.currency,
    }


@app.get("/api/v1/vehicles/{vehicle_id}/price-quote")
def vehicle_price_quote(
    vehicle_id: int,
    pickup_at: datetime,
    return_at: datetime,
    s: DBSession = Depends(db),
):
    vehicle = s.query(Vehicle).filter(
        Vehicle.id == vehicle_id,
        Vehicle.status == "ACTIVE",
    ).first()
    if not vehicle:
        raise HTTPException(404, "Vehicle not found.")
    quote = calculate_rental_quote(vehicle, pickup_at, return_at)
    clash = s.query(Reservation.id).filter(
        Reservation.vehicle_id == vehicle.id,
        Reservation.status.in_(["PENDING", "CONFIRMED", "ACTIVE"]),
        Reservation.pickup_at < return_at,
        Reservation.return_at > pickup_at,
    ).first()
    maintenance_clash = s.query(VehicleMaintenance.id).filter(
        VehicleMaintenance.vehicle_id == vehicle.id,
        VehicleMaintenance.status == "ACTIVE",
        VehicleMaintenance.start_at < return_at,
        VehicleMaintenance.end_at > pickup_at,
    ).first()
    return {
        "vehicleId": vehicle.id,
        "vehicle": vehicle.name,
        "currency": "USD",
        "available": clash is None and maintenance_clash is None,
        "days": quote["days"],
        "baseDailyRate": float(quote["baseDailyRate"]),
        "dailyRate": float(quote["dailyRate"]),
        "discountPercent": quote["discountPercent"],
        "discountAmount": float(quote["discountAmount"]),
        "baseSubtotal": float(quote["baseSubtotal"]),
        "subtotal": float(quote["subtotal"]),
        "taxRatePercent": float(quote["taxRatePercent"]),
        "taxes": float(quote["taxes"]),
        "fees": float(quote["fees"]),
        "total": float(quote["total"]),
        "taxLabel": "Estimated taxes",
        "feesLabel": "No additional fees configured",
    }


@app.get("/api/v1/vehicles/available")
def list_available_vehicles(
    pickup_at: datetime,
    return_at: datetime,
    s: DBSession = Depends(db),
):
    if return_at <= pickup_at:
        raise HTTPException(400, "Invalid rental interval")

    unavailable_ids = {
        row[0]
        for row in s.query(Reservation.vehicle_id)
        .filter(
            Reservation.status.in_(["PENDING", "CONFIRMED", "ACTIVE"]),
            Reservation.pickup_at < return_at,
            Reservation.return_at > pickup_at,
        )
        .distinct()
        .all()
    }
    unavailable_ids.update(
        row[0]
        for row in s.query(VehicleMaintenance.vehicle_id)
        .filter(
            VehicleMaintenance.status == "ACTIVE",
            VehicleMaintenance.start_at < return_at,
            VehicleMaintenance.end_at > pickup_at,
        )
        .distinct()
        .all()
    )
    rows = (
        s.query(Vehicle)
        .filter(Vehicle.status == "ACTIVE")
        .order_by(Vehicle.id.desc())
        .all()
    )
    return [{
        "id": v.id,
        "publicId": v.public_id,
        "name": v.name,
        "slug": v.slug,
        "category": v.category,
        "transmission": v.transmission,
        "fuel": v.fuel,
        "seats": v.seats,
        "pricePerDay": float(v.price_per_day),
        "location": v.location,
        "status": v.status,
        "imageUrl": v.image_url,
        "metadata": v.metadata_json,
    } for v in rows if v.id not in unavailable_ids]


@app.get("/api/v1/availability")
def availability(
    vehicle_id: int,
    pickup_at: datetime,
    return_at: datetime,
    s: DBSession = Depends(db),
):
    if return_at <= pickup_at:
        raise HTTPException(
            400,
            "Invalid rental interval",
        )

    v = s.get(
        Vehicle,
        vehicle_id,
    )

    if (
        not v
        or v.status != "ACTIVE"
    ):
        return {
            "available": False,
        }

    clash = (
        s.query(Reservation)
        .filter(
            Reservation.vehicle_id == vehicle_id,
            Reservation.status.in_(
                [
                    "PENDING",
                    "CONFIRMED",
                    "ACTIVE",
                ]
            ),
            Reservation.pickup_at < return_at,
            Reservation.return_at > pickup_at,
        )
        .first()
    )
    maintenance_clash = s.query(VehicleMaintenance.id).filter(
        VehicleMaintenance.vehicle_id == vehicle_id,
        VehicleMaintenance.status == "ACTIVE",
        VehicleMaintenance.start_at < return_at,
        VehicleMaintenance.end_at > pickup_at,
    ).first()

    return {
        "available": clash is None and maintenance_clash is None,
        "vehicleId": vehicle_id,
    }


# ============================================================
# SQUARE
# ============================================================

def square_checkout_idempotency_key(reservation_public_id: str, attempt_number: int = 1) -> str:
    """Return a stable Square idempotency key for one reservation attempt."""
    attempt = max(1, int(attempt_number))
    return uuid.uuid5(
        uuid.NAMESPACE_URL,
        f"frankey-rentals-square-checkout:{reservation_public_id}:{attempt}",
    ).hex


async def square_headers():
    return {
        "Authorization": f"Bearer {SQUARE_TOKEN}",
        "Content-Type": "application/json",
        "Square-Version": "2026-08-19",
    }


@app.get("/api/v1/account/payment-options")
def account_payment_options(
    request: Request,
    s: DBSession = Depends(db),
):
    require_auth(request, s, "client")
    square_ready = bool(SQUARE_TOKEN and SQUARE_LOCATION_ID and SQUARE_WEBHOOK_KEY and SQUARE_WEBHOOK_URL)
    demo_ready = PAYMENT_MODE == "demo"
    return {
        "mode": PAYMENT_MODE,
        "provider": "demo" if demo_ready else "square",
        "squareConfigured": square_ready,
        "onlinePaymentAvailable": demo_ready or (PAYMENT_MODE == "square" and square_ready),
        "realChargesEnabled": PAYMENT_MODE == "square" and square_ready,
    }


@app.post(
    "/api/v1/account/reservations/{reservation_id}/checkout"
)
async def create_checkout(
    reservation_id: str,
    request: Request,
    s: DBSession = Depends(db),
):
    sess, u = require_auth(
        request,
        s,
        "client",
    )

    c = require_rental_ready(request, s, sess, u)

    r = (
        s.query(Reservation)
        .filter_by(
            public_id=reservation_id,
            customer_id=(
                c.id
                if c
                else -1
            ),
        )
        .with_for_update()
        .first()
    )

    if not r:
        raise HTTPException(
            404,
            "Reservation not found",
        )
    if r.status != "CONFIRMED":
        raise HTTPException(409, "Payment is available only after the rental request is approved.")

    signed_agreement = s.query(RentalAgreement).filter_by(reservation_id=r.id, user_id=u.id, status="SIGNED").first()
    if not signed_agreement:
        raise HTTPException(409, "Lee y firma el contrato de alquiler antes de continuar al pago.")

    if PAYMENT_MODE == "demo":
        payment, reused = create_demo_payment_link(s, r, u.id, request)
        return {
            "paymentId": payment.public_id,
            "checkoutUrl": payment.checkout_url,
            "provider": "demo",
            "demoMode": True,
            "reused": reused,
        }

    if not (SQUARE_TOKEN and SQUARE_LOCATION_ID and SQUARE_WEBHOOK_KEY and SQUARE_WEBHOOK_URL):
        raise HTTPException(503, "The official payment provider is not configured.")

    # Reuse an existing pending Square checkout instead of creating one on every
    # retry. The reservation row lock prevents two requests from racing here.
    latest_payment = (
        s.query(Payment)
        .filter(Payment.reservation_id == r.id)
        .order_by(Payment.id.desc())
        .first()
    )
    if latest_payment and latest_payment.status == "PAID":
        raise HTTPException(409, "Reservation has already been paid or simulated as paid")
    if (
        latest_payment
        and latest_payment.provider == "square"
        and latest_payment.status == "PENDING"
        and latest_payment.checkout_url
    ):
        return {
            "paymentId": latest_payment.public_id,
            "checkoutUrl": latest_payment.checkout_url,
            "reused": True,
        }

    amount = int(
        (
            Decimal(r.total)
            * 100
        ).quantize(
            Decimal("1")
        )
    )

    # Distinct key for each persisted payment attempt, but stable when a
    # network retry happens before this payment record is committed.
    attempt_number = latest_payment.id + 1 if latest_payment else 1
    idem = square_checkout_idempotency_key(r.public_id, attempt_number)

    body = {
        "idempotency_key": idem,
        "order": {
            "location_id": SQUARE_LOCATION_ID,
            "line_items": [
                {
                    "name": (
                        f"Vehicle rental "
                        f"{reservation_id}"
                    ),
                    "quantity": "1",
                    "base_price_money": {
                        "amount": amount,
                        "currency": r.currency,
                    },
                }
            ],
        },
        "checkout_options": {
            "redirect_url": (
                f"{FRONTEND_ORIGIN}"
                f"/account?payment="
                f"{reservation_id}"
            ),
        },
        "description": (
            "FRANKEY RentalCars reservation "
            f"{reservation_id}"
        ),
    }

    async with httpx.AsyncClient(
        timeout=20
    ) as client:
        resp = await client.post(
            f"{SQUARE_BASE}"
            "/v2/online-checkout/payment-links",
            headers=await square_headers(),
            json=body,
        )

    if resp.status_code >= 300:
        raise HTTPException(
            502,
            "Square could not create checkout",
        )

    data = resp.json()

    pl = data.get(
        "payment_link",
        {},
    )

    order_id = pl.get(
        "order_id",
        "",
    )

    p = Payment(
        public_id=f"PAY-{uuid.uuid4().hex[:10].upper()}",
        reservation_id=r.id,
        status="PENDING",
        amount=r.total,
        currency=r.currency,
        square_order_id=order_id,
        square_payment_link_id=(
            pl.get("id", "")
            or ""
        ),
        checkout_url=(
            pl.get("url")
            or pl.get("long_url")
            or ""
        ),
    )

    s.add(p)
    audit(
        s,
        request,
        u.id,
        "create",
        "payments",
        p.public_id,
        {"reservation_id": r.public_id, "provider": "square"},
    )
    s.commit()

    return {
        "paymentId": p.public_id,
        "checkoutUrl": p.checkout_url,
        "reused": False,
    }


@app.post("/api/v1/webhooks/square")
async def square_webhook(
    request: Request,
    s: DBSession = Depends(db),
):
    raw = await request.body()

    sig = request.headers.get(
        "x-square-hmacsha256-signature",
        "",
    )

    if not SQUARE_WEBHOOK_KEY:
        raise HTTPException(
            503,
            "Square webhook signing key is not configured",
        )

    notification_url = (
        SQUARE_WEBHOOK_URL
        or str(request.url)
    )

    expected = base64.b64encode(
        hmac.new(
            SQUARE_WEBHOOK_KEY.encode(),
            (
                notification_url
                + raw.decode()
            ).encode(),
            hashlib.sha256,
        ).digest()
    ).decode()

    if not hmac.compare_digest(
        expected,
        sig,
    ):
        raise HTTPException(
            401,
            "Invalid Square webhook signature",
        )

    payload = json.loads(
        raw.decode()
    )

    event_id = (
        payload.get("event_id")
        or ""
    )

    etype = payload.get(
        "type",
        "",
    )

    if not event_id:
        raise HTTPException(
            400,
            "Missing Square event_id",
        )

    if (
        s.query(PaymentWebhookEvent)
        .filter_by(event_id=event_id)
        .first()
    ):
        return {
            "ok": True,
            "duplicate": True,
        }

    s.add(
        PaymentWebhookEvent(
            provider="square",
            event_id=event_id,
            created_at=now(),
        )
    )

    if etype.startswith("payment."):
        payment_data = (
            payload.get("data") or {}
        ).get(
            "object",
            {},
        ).get(
            "payment",
            {},
        )

        square_id = payment_data.get(
            "id",
            "",
        )

        order_id = payment_data.get(
            "order_id",
            "",
        )

        status = payment_data.get(
            "status",
            "",
        )

        p = (
            s.query(Payment)
            .filter(
                Payment.provider == "square",
                or_(
                    Payment.square_order_id == order_id,
                    Payment.square_payment_link_id == square_id,
                ),
            )
            .first()
        )

        if p:
            previous_payment_status = p.status
            p.status = {
                "COMPLETED": "PAID",
                "FAILED": "FAILED",
                "CANCELED": "CANCELED",
                "PENDING": "PENDING",
            }.get(
                status,
                status or p.status,
            )

            r = s.get(
                Reservation,
                p.reservation_id,
            )
            if r and p.status != previous_payment_status:
                customer = s.query(Customer).filter(Customer.id == r.customer_id).first()
                if customer:
                    notify_user(
                        s, customer.user_id, "payment", "Actualización de pago",
                        f"El pago de tu reserva {r.public_id} cambió a {p.status}.",
                        "/account?tab=payments",
                    )
                if p.status == "PAID":
                    notify_admins(s, "payment", "Pago confirmado", f"{r.public_id} · {p.amount} {p.currency}", "/panel?section=payments")

            if (
                r
                and p.status == "PAID"
            ):
                r.status = "CONFIRMED"

                if not (
                    s.query(Invoice)
                    .filter_by(
                        reservation_id=r.id
                    )
                    .first()
                ):
                    s.add(
                        Invoice(
                            public_id=(
                                "INV-"
                                f"{uuid.uuid4().hex[:10].upper()}"
                            ),
                            reservation_id=r.id,
                            status="PAID",
                            currency=r.currency,
                            subtotal=r.subtotal,
                            taxes=r.taxes,
                            total=r.total,
                            created_at=now(),
                        )
                    )

    s.commit()

    return {
        "ok": True,
        "eventId": event_id,
    }


@app.get("/api/v1/payments/demo/{token}")
def get_demo_checkout(
    token: str,
    s: DBSession = Depends(db),
):
    payment = demo_payment_from_token(s, token)
    reservation = s.get(Reservation, payment.reservation_id)
    if not reservation:
        raise HTTPException(404, "Reservation not found.")
    vehicle = s.get(Vehicle, reservation.vehicle_id)
    customer = s.get(Customer, reservation.customer_id)
    if not vehicle or not customer:
        raise HTTPException(404, "Checkout details are unavailable.")
    return {
        "paymentId": payment.public_id,
        "reservationId": reservation.public_id,
        "vehicle": vehicle.name,
        "vehicleImage": vehicle.image_url,
        "pickupAt": reservation.pickup_at.isoformat(),
        "returnAt": reservation.return_at.isoformat(),
        "subtotal": float(reservation.subtotal),
        "taxes": float(reservation.taxes),
        "fees": float(reservation.fees),
        "total": float(payment.amount),
        "currency": payment.currency,
        "status": payment.status,
        "demoMode": True,
        "notice": "DEMO ONLY — no real charge is processed and no card details are collected.",
    }


@app.post("/api/v1/payments/demo/{token}/simulate")
def simulate_demo_payment(
    token: str,
    payload: DemoPaymentDecision,
    request: Request,
    s: DBSession = Depends(db),
):
    payment = demo_payment_from_token(s, token, for_update=True)
    reservation = s.get(Reservation, payment.reservation_id)
    if not reservation:
        raise HTTPException(404, "Reservation not found.")
    customer = s.get(Customer, reservation.customer_id)
    if not customer:
        raise HTTPException(404, "Customer not found.")
    if payment.status == "DEMO_PAID":
        return {"ok": True, "status": "DEMO_PAID", "alreadyCompleted": True}
    if payment.status != "PENDING":
        raise HTTPException(409, "This demo payment link is no longer active.")

    previous = payment.status
    payment.status = "DEMO_PAID" if payload.decision == "APPROVED" else "DEMO_DECLINED"
    payment.updated_at = now()
    audit(
        s,
        request,
        customer.user_id,
        "simulate",
        "payments",
        payment.public_id,
        {
            "provider": "demo",
            "decision": payload.decision,
            "method": payload.method,
            "realCharge": False,
        },
    )
    if payment.status == "DEMO_PAID":
        notify_user(
            s,
            customer.user_id,
            "payment",
            "Pago de demostración completado",
            f"La simulación del pago para tu reserva {reservation.public_id} finalizó correctamente. No se realizó ningún cobro real.",
            "/account?tab=payments",
        )
        notify_admins(
            s,
            "payment",
            "Pago de demostración aprobado",
            f"{reservation.public_id} · {payment.amount} {payment.currency} · sin cobro real",
            "/panel?section=payments",
        )
    else:
        notify_user(
            s,
            customer.user_id,
            "payment",
            "Pago de demostración no aprobado",
            f"La simulación del pago para tu reserva {reservation.public_id} fue rechazada. Puedes solicitar un nuevo enlace al equipo.",
            "/account?tab=payments",
        )
    s.commit()
    return {
        "ok": True,
        "paymentId": payment.public_id,
        "status": payment.status,
        "realCharge": False,
        "previousStatus": previous,
    }


@app.post("/api/v1/admin/reservations/{reservation_id}/demo-checkout")
def admin_create_demo_checkout(
    reservation_id: str,
    request: Request,
    s: DBSession = Depends(db),
):
    session, admin_user = require_auth(request, s, "admin")
    require_csrf(request, session)
    if PAYMENT_MODE != "demo":
        raise HTTPException(409, "Demo checkout is disabled while the official payment provider is active.")
    reservation = s.query(Reservation).filter(
        Reservation.public_id == reservation_id,
    ).with_for_update().first()
    if not reservation:
        raise HTTPException(404, "Reservation not found.")
    if reservation.status != "CONFIRMED":
        raise HTTPException(409, "Approve the reservation before generating its payment link.")
    payment, reused = create_demo_payment_link(s, reservation, admin_user.id, request)
    customer = s.get(Customer, reservation.customer_id)
    if customer and not reused:
        notify_user(
            s,
            customer.user_id,
            "payment",
            "Tu enlace de pago está listo",
            f"El equipo preparó el enlace de pago de demostración para {reservation.public_id}. No se realizará ningún cobro real.",
            "/account?tab=payments",
        )
        s.commit()
    return {
        "ok": True,
        "paymentId": payment.public_id,
        "reservationId": reservation.public_id,
        "checkoutUrl": payment.checkout_url,
        "provider": "demo",
        "demoMode": True,
        "reused": reused,
        "realCharge": False,
    }


# ============================================================
# PERSONA / IDENTITY
# ============================================================

@app.get("/api/v1/account/identity")
def identity_status(request: Request, s: DBSession = Depends(db)):
    _, user = require_auth(request, s, "client")
    rows = s.query(IdentityDocument).filter_by(user_id=user.id).order_by(IdentityDocument.document_type.asc()).all()
    uploaded_types = {row.document_type for row in rows if row.encrypted_content}
    missing_documents = []
    if not ({"driver_license", "driver_license_front"} & uploaded_types):
        missing_documents.append("driver_license_front")
    if "driver_license_back" not in uploaded_types:
        missing_documents.append("driver_license_back")
    has_card = {"government_id_front", "government_id_back"}.issubset(uploaded_types)
    has_passport = "passport" in uploaded_types
    if not has_card and not has_passport:
        missing_documents.extend(["government_id_front", "government_id_back"])
    documents = [{
        "id": row.id, "documentType": row.document_type, "fileName": row.file_name,
        "contentType": row.content_type, "fileSize": row.file_size, "status": row.status,
        "reviewReason": row.review_reason, "uploadedAt": row.created_at.isoformat() if row.created_at else None,
    } for row in rows]
    latest_reason = next((row.review_reason for row in reversed(rows) if row.review_reason), "")
    return {
        "status": user.identity_status, "provider": "frankey_manual_review",
        "uploadEnabled": bool(IDENTITY_DOCUMENT_ENCRYPTION_KEY), "documents": documents,
        "documentsComplete": identity_documents_are_complete(uploaded_types),
        "missingDocuments": missing_documents,
        "reviewReason": latest_reason,
    }


@app.post("/api/v1/account/identity/documents")
async def upload_identity_document(
    request: Request, document_type: str = Form(...), consent: bool = Form(False),
    file: UploadFile = File(...), s: DBSession = Depends(db),
):
    sess, user = require_auth(request, s, "client")
    require_csrf(request, sess)
    if not consent:
        raise HTTPException(400, "Debes aceptar el uso de estos documentos para verificar tu identidad.")
    if document_type not in IDENTITY_DOCUMENT_UPLOAD_TYPES:
        raise HTTPException(422, "Selecciona un tipo de documento válido.")
    if user.identity_status == "verified":
        raise HTTPException(409, "Tu identidad ya está verificada.")
    content = await file.read(MAX_IDENTITY_DOCUMENT_BYTES + 1)
    if not content:
        raise HTTPException(400, "Selecciona un archivo antes de continuar.")
    if len(content) > MAX_IDENTITY_DOCUMENT_BYTES:
        raise HTTPException(413, "El archivo supera el límite de 10 MB.")
    content_type = inspect_identity_document(content)
    if file.content_type and file.content_type not in {content_type, "application/octet-stream"}:
        raise HTTPException(415, "El formato del archivo no coincide con su contenido.")
    encrypted = identity_document_cipher().encrypt(content)
    safe_name = re.sub(r"[^A-Za-z0-9._ -]", "", os.path.basename(file.filename or "document")).strip()[:170] or "document"
    row = s.query(IdentityDocument).filter_by(user_id=user.id, document_type=document_type).with_for_update().first()
    clock = now()
    if row is None:
        row = IdentityDocument(
            user_id=user.id, document_type=document_type, file_name=safe_name, content_type=content_type,
            file_size=len(content), sha256_hash=hashlib.sha256(content).hexdigest(), encrypted_content=encrypted,
            status="PENDING", review_reason="", created_at=clock, updated_at=clock,
        )
        s.add(row)
    else:
        row.file_name = safe_name
        row.content_type = content_type
        row.file_size = len(content)
        row.sha256_hash = hashlib.sha256(content).hexdigest()
        row.encrypted_content = encrypted
        row.status = "PENDING"
        row.review_reason = ""
        row.reviewed_by = None
        row.reviewed_at = None
        row.updated_at = clock
    user.identity_status = "pending"
    user.identity_provider = "frankey_manual_review"
    user.identity_inquiry_id = None
    audit(s, request, user.id, "identity_document_uploaded", "identity_documents", row.id, {
        "documentType": document_type, "contentType": content_type, "fileSize": len(content),
    })
    notify_admins(s, "identity", "Nueva verificación de identidad", f"{user.name or user.email} cargó un documento para revisión.", "/panel?section=identity")
    s.commit()
    return {"ok": True, "status": user.identity_status, "document": {
        "id": row.id, "documentType": row.document_type, "fileName": row.file_name, "status": row.status,
    }}


@app.get("/api/v1/admin/identity/reviews")
def admin_identity_reviews(request: Request, s: DBSession = Depends(db)):
    require_auth(request, s, "admin")
    rows = (
        s.query(IdentityDocument, User).join(User, User.id == IdentityDocument.user_id)
        .filter(User.role == "client").order_by(IdentityDocument.updated_at.desc()).all()
    )
    grouped = {}
    for document, user in rows:
        item = grouped.setdefault(user.id, {
            "userId": user.id, "name": user.name, "email": user.email, "phone": user.phone,
            "identityStatus": user.identity_status, "documents": [],
        })
        item["documents"].append({
            "id": document.id, "documentType": document.document_type, "fileName": document.file_name,
            "contentType": document.content_type, "fileSize": document.file_size, "status": document.status,
            "reviewReason": document.review_reason, "uploadedAt": document.created_at.isoformat() if document.created_at else None,
            "hasFile": bool(document.encrypted_content),
        })
    return list(grouped.values())


@app.get("/api/v1/admin/identity/documents/{document_id}/file")
def admin_identity_document_file(document_id: int, request: Request, s: DBSession = Depends(db)):
    require_auth(request, s, "admin")
    row = s.get(IdentityDocument, document_id)
    if not row or not row.encrypted_content:
        raise HTTPException(404, "El documento ya no está disponible.")
    try:
        content = identity_document_cipher().decrypt(row.encrypted_content)
    except InvalidToken as exc:
        logger.error("Identity document decryption failed for document %s", document_id)
        raise HTTPException(500, "No pudimos abrir el documento de forma segura.") from exc
    suffix = {"application/pdf": ".pdf", "image/jpeg": ".jpg", "image/png": ".png"}.get(row.content_type, ".bin")
    return Response(content=content, media_type=row.content_type, headers={
        "Content-Disposition": f'inline; filename="identity-document-{row.id}{suffix}"',
        "Cache-Control": "private, no-store, max-age=0", "X-Content-Type-Options": "nosniff", "Pragma": "no-cache",
    })


@app.post("/api/v1/admin/identity/reviews/{user_id}")
def admin_review_identity(user_id: int, payload: IdentityDocumentReviewPayload, request: Request, s: DBSession = Depends(db)):
    session, admin_user = require_auth(request, s, "admin")
    require_csrf(request, session)
    user = s.query(User).filter_by(id=user_id, role="client").with_for_update().first()
    if not user:
        raise HTTPException(404, "No encontramos al cliente.")
    documents = s.query(IdentityDocument).filter_by(user_id=user.id).with_for_update().all()
    uploaded_types = {row.document_type for row in documents if row.encrypted_content}
    if payload.status == "verified" and not identity_documents_are_complete(uploaded_types):
        raise HTTPException(409, "Para aprobar, el cliente debe cargar el frente y el reverso de su licencia, más una identificación completa (frente y reverso) o la página de datos del pasaporte.")
    reason = payload.reason.strip()[:500]
    if payload.status == "failed" and len(reason) < 5:
        raise HTTPException(422, "Indica el motivo del rechazo para que el cliente pueda corregir sus documentos.")
    clock = now()
    target = "VERIFIED" if payload.status == "verified" else "REJECTED"
    for row in documents:
        row.status = target
        row.review_reason = reason
        row.reviewed_by = admin_user.id
        row.reviewed_at = clock
    user.identity_status = payload.status
    user.identity_provider = "frankey_manual_review"
    user.identity_inquiry_id = None
    if payload.status == "verified":
        customer = s.query(Customer).filter_by(user_id=user.id).first()
        if customer:
            customer.status = "ACTIVE"
    title = "Identidad verificada" if payload.status == "verified" else "Documentos de identidad requieren corrección"
    message = "Ya puedes continuar con tu reserva." if payload.status == "verified" else f"No pudimos aprobar tus documentos. Motivo: {reason}"
    notify_user(s, user.id, "identity", title, message, "/account?tab=identity")
    audit(s, request, admin_user.id, "identity_review_completed", "users", user.id, {
        "status": payload.status, "documentCount": len(documents), "reason": reason,
    })
    s.commit()
    return {"ok": True, "userId": user.id, "status": user.identity_status, "reason": reason}


@app.post("/api/v1/account/identity/start")
async def identity_start(
    request: Request,
    s: DBSession = Depends(db),
):
    sess, u = require_auth(
        request,
        s,
        "client",
    )

    require_csrf(
        request,
        sess,
    )

    if not PERSONA_API_KEY or not PERSONA_TEMPLATE_ID:
        raise HTTPException(
            503,
            {
                "code": "IDENTITY_PROVIDER_NOT_CONFIGURED",
                "message": "La verificación de identidad todavía no está disponible. Contacta al equipo de atención.",
            },
        )

    if u.identity_status == "verified":
        return {
            "status": "verified",
            "url": None,
            "approvalSyncConfigured": bool(PERSONA_WEBHOOK_SECRET),
        }

    headers = {
        "Authorization": f"Bearer {PERSONA_API_KEY}",
        "Content-Type": "application/json",
        "Persona-Version": PERSONA_API_VERSION,
    }
    inquiry_id = str(u.identity_inquiry_id or "").strip()
    response_data = {}

    async with httpx.AsyncClient(timeout=20) as client:
        if inquiry_id:
            if not re.fullmatch(r"inq_[A-Za-z0-9]+", inquiry_id):
                raise HTTPException(409, "El registro de verificación no es válido. Contacta al equipo de atención.")
        else:
            payload = {
                "data": {
                    "attributes": {
                        "inquiry-template-id": PERSONA_TEMPLATE_ID,
                        "reference-id": f"ecofusion-user-{u.id}",
                        "fields": {
                            "name-first": u.name.split(" ", 1)[0] if u.name else "",
                            "name-last": u.name.split(" ", 1)[-1] if u.name else "",
                            "email-address": u.email,
                        },
                    }
                }
            }
            create_response = await client.post(
                f"{PERSONA_BASE}/inquiries",
                headers=headers,
                json=payload,
            )
            if create_response.status_code >= 300:
                raise HTTPException(
                    502,
                    {
                        "code": "IDENTITY_PROVIDER_START_FAILED",
                        "message": "No pudimos iniciar la verificación segura. Inténtalo de nuevo.",
                    },
                )
            try:
                response_data = create_response.json()
            except ValueError as exc:
                raise HTTPException(502, "El proveedor no devolvió una respuesta válida.") from exc

            inquiry = response_data.get("data") or {}
            inquiry_id = str(inquiry.get("id") or "").strip()
            if not re.fullmatch(r"inq_[A-Za-z0-9]+", inquiry_id):
                raise HTTPException(
                    502,
                    {
                        "code": "IDENTITY_PROVIDER_INQUIRY_MISSING",
                        "message": "No pudimos crear tu proceso de verificación. Inténtalo de nuevo.",
                    },
                )

            # Save the inquiry before generating the link. If link generation
            # fails, the customer can retry against the same inquiry safely.
            u.identity_inquiry_id = inquiry_id
            u.identity_provider = "persona"
            u.identity_status = "pending"
            s.commit()

    one_time_link = persona_one_time_link(response_data)
    if not one_time_link:
        async with httpx.AsyncClient(timeout=20) as client:
            link_response = await client.post(
                f"{PERSONA_BASE}/inquiries/{inquiry_id}/generate-one-time-link",
                headers=headers,
                json={},
            )
        if link_response.status_code >= 300:
            raise HTTPException(
                502,
                {
                    "code": "IDENTITY_PROVIDER_LINK_FAILED",
                    "message": "Creamos tu proceso, pero no pudimos abrir el enlace seguro. Pulsa continuar para intentarlo otra vez.",
                },
            )
        try:
            one_time_link = persona_one_time_link(link_response.json())
        except ValueError:
            one_time_link = ""

    if not one_time_link:
        raise HTTPException(
            502,
            {
                "code": "IDENTITY_PROVIDER_LINK_MISSING",
                "message": "El proveedor no devolvió un enlace seguro. Inténtalo de nuevo.",
            },
        )

    u.identity_inquiry_id = inquiry_id
    u.identity_provider = "persona"
    u.identity_status = "pending"
    s.commit()

    return {
        "status": "pending",
        "url": one_time_link,
        "approvalSyncConfigured": bool(PERSONA_WEBHOOK_SECRET),
    }


@app.post("/api/v1/webhooks/persona")
async def persona_webhook(
    request: Request,
    s: DBSession = Depends(db),
):
    raw = await request.body()

    header = request.headers.get(
        "Persona-Signature",
        "",
    )

    if not PERSONA_WEBHOOK_SECRET:
        raise HTTPException(
            503,
            "Identity provider webhook signing secret is not configured",
        )

    valid = False

    for chunk in header.split():
        parts = dict(
            item.split("=", 1)
            for item in chunk.split(",")
            if "=" in item
        )

        ts = parts.get("t", "")
        v1 = parts.get("v1", "")

        if not ts or not v1:
            continue

        try:
            if (
                abs(
                    int(time.time())
                    - int(ts)
                )
                > 300
            ):
                continue

        except ValueError:
            continue

        expected = hmac.new(
            PERSONA_WEBHOOK_SECRET.encode(),
            (
                ts
                + "."
                + raw.decode()
            ).encode(),
            hashlib.sha256,
        ).hexdigest()

        if hmac.compare_digest(
            expected,
            v1,
        ):
            valid = True
            break

    if not valid:
        raise HTTPException(
            401,
            "Invalid Persona webhook signature",
        )

    payload = json.loads(
        raw.decode()
    )

    event = payload.get("data") or {}
    attrs = event.get("attributes") or {}
    name = attrs.get("name", "")

    # The top-level event ID is evt_...; the nested Inquiry identifier is inq_....
    inquiry_id = persona_inquiry_id_from_event(event)
    event_id = str(event.get("id") or "").strip()

    admin_notice = None
    customer_notice = None

    # Completing submission is not the same as passing identity review.
    mapping = PERSONA_IDENTITY_EVENT_STATUS

    if name not in mapping:
        return {"ok": True, "ignored": True}
    if not inquiry_id:
        raise HTTPException(422, "Persona event did not contain an Inquiry ID.")

    u = s.query(User).filter_by(identity_inquiry_id=inquiry_id).first()
    if not u:
        raise HTTPException(404, "Persona Inquiry is not linked to a customer.")

    if event_id.startswith("evt_"):
        if s.get(PersonaWebhookReceipt, event_id):
            return {"ok": True, "duplicate": True}
        s.add(PersonaWebhookReceipt(event_id=event_id, received_at=now()))

    if u:
            previous_status = u.identity_status
            next_status = mapping[name]
            # An out-of-order "completed" delivery must never undo an approval.
            if previous_status != "verified" or next_status == "verified":
                u.identity_status = next_status
            customer = s.query(Customer).filter_by(user_id=u.id).first()
            consent = s.query(UserConsent).filter_by(user_id=u.id).first()
            if (
                customer
                and next_status == "verified"
                and u.name.strip()
                and u.phone.strip()
                and consent
                and consent.privacy_version == PRIVACY_VERSION
                and consent.terms_version == TERMS_VERSION
            ):
                customer.status = "ACTIVE"

            # Notify on submission even though its state remains pending, and on
            # every genuine decision change. The event receipt prevents retries.
            should_notify = name == "inquiry.completed" or previous_status != next_status
            if should_notify:
                if name == "inquiry.completed":
                    admin_notice = (
                        "Documentos recibidos para revisión",
                        f"{u.name or 'Un cliente'} completó la captura de identidad y licencia. Revisa el resultado en Persona.",
                    )
                    customer_notice = (
                        "Documentos enviados",
                        "Recibimos tu captura. Tu identidad está pendiente de revisión; te avisaremos cuando haya un resultado.",
                    )
                elif next_status == "verified":
                    admin_notice = ("Identidad aprobada", f"La identidad de {u.name or 'un cliente'} fue aprobada por Persona.")
                    customer_notice = ("Identidad verificada", "Persona confirmó tu identidad. Ya puedes continuar con los requisitos de alquiler.")
                elif next_status == "failed":
                    admin_notice = ("Verificación no aprobada", f"Persona rechazó la verificación de {u.name or 'un cliente'}. Revisa el caso.")
                    customer_notice = ("Verificación requiere atención", "No se pudo aprobar tu verificación. Entra a tu cuenta y sigue las indicaciones para volver a intentarlo.")
                elif next_status == "review":
                    admin_notice = ("Verificación en revisión manual", f"Persona marcó la verificación de {u.name or 'un cliente'} para revisión.")
                    customer_notice = ("Verificación en revisión", "Tu documentación está en revisión manual. Te avisaremos cuando termine.")
                else:
                    admin_notice = ("Actualización de verificación", f"Persona actualizó el estado de identidad de {u.name or 'un cliente'}.")
                    customer_notice = ("Actualización de identidad", "El estado de tu verificación se actualizó.")

                notify_admins(
                    s,
                    "identity",
                    admin_notice[0],
                    admin_notice[1],
                    "/panel",
                )
                notify_user(
                    s,
                    u.id,
                    "identity",
                    customer_notice[0],
                    customer_notice[1],
                    "/account?tab=identity",
                )

    s.commit()
    if admin_notice:
        send_admin_notification_email(s, admin_notice[0], admin_notice[1], "/panel")

    return {
        "ok": True,
    }


# ============================================================
# ADMIN: RESERVATIONS
# ============================================================

@app.get("/api/v1/admin/reservations")
def admin_reservations(
    request: Request,
    s: DBSession = Depends(db),
):
    require_auth(
        request,
        s,
        "admin",
    )

    rows = (
        s.query(
            Reservation,
            Customer,
            Vehicle,
            User,
        )
        .join(
            Customer,
            Customer.id
            == Reservation.customer_id,
        )
        .join(
            Vehicle,
            Vehicle.id
            == Reservation.vehicle_id,
        )
        .join(
            User,
            User.id == Customer.user_id,
        )
        .order_by(
            Reservation.created_at.desc()
        )
        .all()
    )

    reservation_ids = [r.id for r, _, _, _ in rows]
    agreements = {
        item.reservation_id: item
        for item in s.query(RentalAgreement).filter(RentalAgreement.reservation_id.in_(reservation_ids)).all()
    } if reservation_ids else {}
    return [
        {
            "id": r.public_id,
            "customer": (
                f"{c.first_name} "
                f"{c.last_name}"
            ).strip(),
            "customerPhone": c.phone,
            "customerEmail": c.email,
            "vehicle": v.name,
            "vehicleId": r.vehicle_id,
            "status": r.status,
            "identityStatus": user.identity_status,
            "agreementStatus": agreements[r.id].status if r.id in agreements else "NOT_STARTED",
            "agreementSignedAt": agreements[r.id].signed_at.isoformat() if r.id in agreements and agreements[r.id].signed_at else None,
            "pickupAt": r.pickup_at.isoformat(),
            "returnAt": r.return_at.isoformat(),
            "total": float(r.total),
            "currency": r.currency,
        }
        for r, c, v, user in rows
    ]


# ============================================================

# ============================================================
# ADMIN: RESERVATION STATUS
# ============================================================

@app.patch("/api/v1/admin/reservations/{reservation_id}")
def update_admin_reservation_status(
    reservation_id: str,
    payload: ReservationStatusPatch,
    request: Request,
    background_tasks: BackgroundTasks,
    s: DBSession = Depends(db),
):
    sess, u = require_auth(request, s, "admin")
    require_csrf(request, sess)

    reservation = (
        s.query(Reservation)
        .filter(Reservation.public_id == reservation_id)
        .with_for_update()
        .first()
    )
    if not reservation:
        raise HTTPException(404, "Reservation not found")

    allowed_transitions = {
        "PENDING": {"CONFIRMED", "REJECTED", "CANCELLED"},
        "CONFIRMED": {"ACTIVE", "CANCELLED"},
        "ACTIVE": {"COMPLETED"},
    }
    target = payload.status
    if target == reservation.status:
        return {"ok": True, "id": reservation.public_id, "status": reservation.status}
    if target not in allowed_transitions.get(reservation.status, set()):
        raise HTTPException(409, "Reservation status transition is not allowed")
    if target == "REJECTED" and len(payload.reason.strip()) < 8:
        raise HTTPException(422, "Add a clear reason before rejecting this request.")

    customer = s.query(Customer).filter(Customer.id == reservation.customer_id).first()
    customer_user = s.get(User, customer.user_id) if customer else None
    if target in {"CONFIRMED", "ACTIVE"} and (
        not customer_user or customer_user.identity_status != "verified"
    ):
        raise HTTPException(409, "Identity documents must be approved before this reservation can be confirmed.")

    if target in {"CONFIRMED", "ACTIVE"}:
        vehicle = (
            s.query(Vehicle)
            .filter(Vehicle.id == reservation.vehicle_id)
            .with_for_update()
            .first()
        )
        if not vehicle or vehicle.status != "ACTIVE":
            raise HTTPException(409, "Vehicle is not available for confirmation")
        clash = (
            s.query(Reservation)
            .filter(
                Reservation.vehicle_id == reservation.vehicle_id,
                Reservation.id != reservation.id,
                Reservation.status.in_(["PENDING", "CONFIRMED", "ACTIVE"]),
                Reservation.pickup_at < reservation.return_at,
                Reservation.return_at > reservation.pickup_at,
            )
            .first()
        )
        if clash:
            raise HTTPException(409, "Vehicle has another overlapping reservation")

    previous_status = reservation.status
    reservation.status = target
    if customer:
        if target == "CONFIRMED":
            title = "Tu solicitud de alquiler fue aprobada"
            payment_ready = PAYMENT_MODE == "square" and bool(SQUARE_TOKEN and SQUARE_LOCATION_ID and SQUARE_WEBHOOK_KEY and SQUARE_WEBHOOK_URL)
            payment_message = "Ya puedes entrar a tu cuenta y abrir el enlace de pago seguro." if payment_ready else "El equipo te notificará cuando el pago seguro esté habilitado."
            message = f"Tu solicitud {reservation.public_id} fue aprobada. {payment_message}"
        elif target == "REJECTED":
            title = "Actualización de tu solicitud de alquiler"
            message = f"No pudimos aprobar la solicitud {reservation.public_id}. Motivo: {payload.reason.strip()}"
        else:
            title = "Actualización de tu reserva"
            message = f"Tu solicitud {reservation.public_id} cambió a {target}."
        notify_user(
            s, customer.user_id, "reservation", title, message,
            "/account?tab=reservations",
        )
    audit(
        s, request, u.id, "update", "reservations", reservation.id,
        {
            "previousStatus": previous_status,
            "status": target,
            "reviewReason": payload.reason.strip() if target == "REJECTED" else "",
        },
    )
    s.commit()
    if customer:
        background_tasks.add_task(
            dispatch_customer_notification_email,
            customer.user_id,
            title,
            message,
            "/account?tab=reservations",
        )
    return {"ok": True, "id": reservation.public_id, "previousStatus": previous_status, "status": reservation.status}
# ADMIN: PAYMENTS
# ============================================================

def validate_localized_site_copy(copy):
    copy_fields = {"heroEyebrow", "heroTitle", "heroDescription", "aboutEyebrow", "aboutTitle", "aboutDescription", "aboutMissionTitle", "aboutMissionDescription", "aboutPromiseTitle", "aboutPromiseDescription", "contactEyebrow", "contactTitle", "contactDescription", "contactSectionTitle", "contactSectionText", "contactPrimaryText", "contactAlternativeText", "contactPrivacy"}
    if not isinstance(copy, dict) or set(copy) - {"es", "en"}:
        raise HTTPException(422, "Invalid localized website copy")
    validated = {}
    for locale, values in copy.items():
        if not isinstance(values, dict) or set(values) - copy_fields:
            raise HTTPException(422, "Unsupported localized website text")
        validated[locale] = {}
        for key, value in values.items():
            if not isinstance(value, str) or len(value.strip()) > 2000:
                raise HTTPException(422, f"Invalid text for {locale}.{key}")
            validated[locale][key] = value.strip()
    return validated


@app.get("/api/v1/admin/site-config")
def admin_site_configuration(request: Request, s: DBSession = Depends(db)):
    require_auth(request, s, "admin")
    row = s.get(SiteConfiguration, 1)
    return {"content": row.content_json or {}, "settings": row.settings_json or {}} if row else {"content": {}, "settings": {}}


@app.patch("/api/v1/admin/site-config")
def update_admin_site_configuration(payload: SiteConfigurationPatch, request: Request, s: DBSession = Depends(db)):
    sess, user = require_auth(request, s, "admin")
    require_csrf(request, sess)
    allowed_content = {"heroImageUrl", "heroMediaType", "featuredImageUrl", "aboutImageUrl", "aboutMediaType", "californiaImageUrl", "offerImageUrls", "copy"}
    allowed_settings = {"companyName", "country", "currency", "lightPrimary", "lightNeonGreen", "darkPrimary", "darkNeonPurple", "defaultRentalPolicy", "legalEntityName", "businessAddress", "businessPhone", "businessEmail", "businessLicenseNumber"}
    content = dict(payload.content or {})
    settings = dict(payload.settings or {})
    if payload.content is not None and set(content) - allowed_content:
        raise HTTPException(422, "Unsupported public content field")
    if payload.settings is not None and set(settings) - allowed_settings:
        raise HTTPException(422, "Unsupported site setting")
    if "copy" in content:
        content["copy"] = validate_localized_site_copy(content["copy"])
    for media_key in ("heroMediaType", "aboutMediaType"):
        if media_key in content and content[media_key] not in {"image", "video"}:
            raise HTTPException(422, f"Unsupported media type for {media_key}")
    for key in allowed_content - {"offerImageUrls", "copy", "heroMediaType", "aboutMediaType"}:
        if key in content:
            value = str(content[key] or "").strip()
            if len(value) > 2000 or (value and not re.fullmatch(r"https://[^\s]+", value, re.IGNORECASE)):
                raise HTTPException(422, f"Invalid URL for {key}")
            content[key] = value
    if "offerImageUrls" in content:
        urls = content["offerImageUrls"]
        if not isinstance(urls, list) or len(urls) > 3 or any(len(str(url)) > 2000 or (url and not re.fullmatch(r"https://[^\s]+", str(url), re.IGNORECASE)) for url in urls):
            raise HTTPException(422, "Invalid offer image URLs")
    if "companyName" in settings and (not isinstance(settings["companyName"], str) or len(settings["companyName"].strip()) > 160):
        raise HTTPException(422, "Invalid company name")
    if "country" in settings and settings["country"] not in {"US", "CO"}:
        raise HTTPException(422, "Unsupported country")
    if "currency" in settings and settings["currency"] != "USD":
        raise HTTPException(422, "Unsupported currency")
    for key in {"lightPrimary", "lightNeonGreen", "darkPrimary", "darkNeonPurple"}:
        if key in settings and not re.fullmatch(r"#[0-9a-fA-F]{6}", str(settings[key])):
            raise HTTPException(422, f"Invalid color for {key}")
    if "defaultRentalPolicy" in settings and (not isinstance(settings["defaultRentalPolicy"], str) or len(settings["defaultRentalPolicy"]) > 3000):
        raise HTTPException(422, "Rental policy is too long")
    for key, limit in (("legalEntityName", 200), ("businessAddress", 500), ("businessPhone", 40), ("businessLicenseNumber", 100)):
        if key in settings and (not isinstance(settings[key], str) or len(settings[key].strip()) > limit):
            raise HTTPException(422, f"Invalid value for {key}")
    if "businessEmail" in settings and (not isinstance(settings["businessEmail"], str) or len(settings["businessEmail"].strip()) > 254 or (settings["businessEmail"].strip() and not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", settings["businessEmail"].strip()))):
        raise HTTPException(422, "Invalid business email")
    row = s.query(SiteConfiguration).filter(SiteConfiguration.id == 1).with_for_update().first()
    if not row:
        row = SiteConfiguration(id=1, content_json={}, settings_json={})
        s.add(row)
    if payload.content is not None:
        row.content_json = {**(row.content_json or {}), **content}
    if payload.settings is not None:
        row.settings_json = {**(row.settings_json or {}), **settings}
    audit(s, request, user.id, "update", "site_configuration", 1)
    s.commit()
    return {"ok": True, "content": row.content_json, "settings": row.settings_json}


@app.get("/api/v1/admin/maintenance")
def admin_maintenance(request: Request, s: DBSession = Depends(db)):
    require_auth(request, s, "admin")
    rows = s.query(VehicleMaintenance).order_by(VehicleMaintenance.start_at.desc()).all()
    return [{
        "id": row.id,
        "vehicleId": row.vehicle_id,
        "vehicle": s.get(Vehicle, row.vehicle_id).name if s.get(Vehicle, row.vehicle_id) else "Vehicle",
        "startAt": row.start_at.isoformat(),
        "endAt": row.end_at.isoformat(),
        "reason": row.reason,
        "status": row.status,
    } for row in rows]


@app.post("/api/v1/admin/maintenance")
def create_admin_maintenance(payload: MaintenanceCreate, request: Request, s: DBSession = Depends(db)):
    sess, user = require_auth(request, s, "admin")
    require_csrf(request, sess)
    if payload.end_at <= payload.start_at:
        raise HTTPException(422, "Maintenance end must be after its start")
    vehicle = s.query(Vehicle).filter(Vehicle.id == payload.vehicle_id).with_for_update().first()
    if not vehicle:
        raise HTTPException(404, "Vehicle not found")
    reservation = s.query(Reservation.id).filter(
        Reservation.vehicle_id == vehicle.id,
        Reservation.status.in_(["PENDING", "CONFIRMED", "ACTIVE"]),
        Reservation.pickup_at < payload.end_at,
        Reservation.return_at > payload.start_at,
    ).first()
    if reservation:
        raise HTTPException(409, "Maintenance overlaps an existing reservation")
    maintenance = s.query(VehicleMaintenance.id).filter(
        VehicleMaintenance.vehicle_id == vehicle.id,
        VehicleMaintenance.status == "ACTIVE",
        VehicleMaintenance.start_at < payload.end_at,
        VehicleMaintenance.end_at > payload.start_at,
    ).first()
    if maintenance:
        raise HTTPException(409, "Maintenance overlaps another maintenance period")
    row = VehicleMaintenance(vehicle_id=vehicle.id, start_at=payload.start_at, end_at=payload.end_at, reason=payload.reason.strip(), status="ACTIVE")
    s.add(row)
    s.flush()
    audit(s, request, user.id, "create", "vehicle_maintenance", row.id)
    s.commit()
    return {"ok": True, "id": row.id, "status": row.status}


@app.patch("/api/v1/admin/maintenance/{maintenance_id}")
def update_admin_maintenance(maintenance_id: int, payload: MaintenanceStatusPatch, request: Request, s: DBSession = Depends(db)):
    sess, user = require_auth(request, s, "admin")
    require_csrf(request, sess)
    row = s.query(VehicleMaintenance).filter(VehicleMaintenance.id == maintenance_id).with_for_update().first()
    if not row:
        raise HTTPException(404, "Maintenance record not found")
    previous = row.status
    if payload.status == "ACTIVE" and previous != "ACTIVE":
        vehicle = s.query(Vehicle).filter(Vehicle.id == row.vehicle_id).with_for_update().first()
        if not vehicle:
            raise HTTPException(404, "Vehicle not found")
        reservation = s.query(Reservation.id).filter(
            Reservation.vehicle_id == row.vehicle_id,
            Reservation.status.in_(["PENDING", "CONFIRMED", "ACTIVE"]),
            Reservation.pickup_at < row.end_at,
            Reservation.return_at > row.start_at,
        ).first()
        other_maintenance = s.query(VehicleMaintenance.id).filter(
            VehicleMaintenance.vehicle_id == row.vehicle_id,
            VehicleMaintenance.id != row.id,
            VehicleMaintenance.status == "ACTIVE",
            VehicleMaintenance.start_at < row.end_at,
            VehicleMaintenance.end_at > row.start_at,
        ).first()
        if reservation or other_maintenance:
            raise HTTPException(409, "Maintenance conflicts with a reservation or another maintenance period")
    row.status = payload.status
    audit(s, request, user.id, "update", "vehicle_maintenance", row.id)
    s.commit()
    return {"ok": True, "id": row.id, "previousStatus": previous, "status": row.status}


@app.get("/api/v1/admin/inquiries")
def admin_inquiries(request: Request, s: DBSession = Depends(db)):
    require_auth(request, s, "admin")
    rows = s.query(ContactInquiry).order_by(ContactInquiry.created_at.desc()).all()
    return [{"id": row.public_id, "name": row.name, "email": row.email, "phone": row.phone, "message": row.message, "status": row.status, "createdAt": row.created_at.isoformat()} for row in rows]


@app.patch("/api/v1/admin/inquiries/{inquiry_id}")
def update_admin_inquiry_status(inquiry_id: str, payload: ContactInquiryStatusPatch, request: Request, s: DBSession = Depends(db)):
    sess, u = require_auth(request, s, "admin")
    require_csrf(request, sess)
    row = s.query(ContactInquiry).filter(ContactInquiry.public_id == inquiry_id).with_for_update().first()
    if not row:
        raise HTTPException(404, "Inquiry not found")
    previous_status = row.status
    row.status = payload.status
    audit(s, request, u.id, "update", "contact_inquiries", row.id)
    s.commit()
    return {"ok": True, "id": row.public_id, "previousStatus": previous_status, "status": row.status}


@app.get("/api/v1/admin/payments")
def admin_payments(
    request: Request,
    s: DBSession = Depends(db),
):
    require_auth(
        request,
        s,
        "admin",
    )

    rows = (
        s.query(
            Payment,
            Reservation,
            Customer,
        )
        .join(
            Reservation,
            Reservation.id
            == Payment.reservation_id,
        )
        .join(
            Customer,
            Customer.id
            == Reservation.customer_id,
        )
        .filter(Payment.provider == "square")
        .order_by(
            Payment.created_at.desc()
        )
        .all()
    )

    return [
        {
            "id": p.public_id,
            "reservation": r.public_id,
            "customer": (
                f"{c.first_name} "
                f"{c.last_name}"
            ).strip(),
            "customerPhone": c.phone,
            "customerEmail": c.email,
            "amount": float(p.amount),
            "currency": p.currency,
            "status": p.status,
            "provider": p.provider,
            "checkoutUrl": p.checkout_url,
            "createdAt": p.created_at.isoformat(),
        }
        for p, r, c in rows
    ]


# ============================================================
# ADMIN: CUSTOMERS
# ============================================================

@app.get("/api/v1/admin/customers")
def admin_customers(
    request: Request,
    s: DBSession = Depends(db),
):
    require_auth(
        request,
        s,
        "admin",
    )

    rows = (
        s.query(Customer, User)
        .join(
            User,
            User.id == Customer.user_id,
        )
        .filter(User.role == "client")
        .filter(Customer.status != "DELETED")
        .order_by(
            Customer.id.desc()
        )
        .all()
    )

    return [
        {
            "id": c.id,
            "name": (
                f"{c.first_name} "
                f"{c.last_name}"
            ).strip(),
            "email": c.email,
            "phone": c.phone,
            "status": c.status,
            "role": u.role,
            "contactVerified": bool(getattr(u, "contact_verified", False) or u.phone_verified),
            "phoneVerified": bool(u.phone_verified),
            "ageVerified": bool(customer_age_on(c.date_of_birth) is not None and customer_age_on(c.date_of_birth) >= 20),
            "identityStatus": u.identity_status,
            "createdAt": c.created_at.isoformat(),
        }
        for c, u in rows
    ]


# Cleanup scope is restricted to the three Customer IDs and exact emails the owner named.
CUSTOMER_CLEANUP_TARGETS = {
    71409: "05franyelmar@gmail.com",
    30001: "franyelmartinez44@gmail.com",
    1: "franyelmartinez618@gmail.com",
}


def _customer_cleanup_target_status(s: DBSession, customer_id: int, expected_email: str) -> dict:
    row = (
        s.query(Customer, User)
        .join(User, User.id == Customer.user_id)
        .filter(Customer.id == customer_id)
        .first()
    )
    if not row:
        return {
            "customerId": customer_id, "expectedEmail": expected_email,
            "status": "not_found", "reason": "No existe una cuenta de cliente con ese ID.",
            "documents": 0, "reservations": 0, "payments": 0,
        }
    customer, user = row
    customer_email = (customer.email or "").strip().lower()
    user_email = (user.email or "").strip().lower()
    document_count = s.query(IdentityDocument.id).filter_by(user_id=user.id).count()
    reservation_count = s.query(Reservation.id).filter_by(customer_id=customer.id).count()
    payment_count = (
        s.query(Payment.id)
        .join(Reservation, Reservation.id == Payment.reservation_id)
        .filter(Reservation.customer_id == customer.id)
        .count()
    )
    has_admin_credential = bool(s.query(AdminCredential.id).filter_by(user_id=user.id).first())
    has_admin_recovery = bool(s.query(AdminRecoveryEmail.user_id).filter_by(user_id=user.id).first())
    if user.role != "client" or has_admin_credential or has_admin_recovery:
        status = "protected_admin"
        reason = "Este registro está vinculado a una cuenta o método de recuperación administrativa y está protegido."
    elif customer_email != expected_email or user_email != expected_email:
        status = "email_mismatch"
        reason = "El ID existe, pero los correos guardados no coinciden exactamente con el correo autorizado."
    elif reservation_count:
        status = "anonymize"
        reason = "Tiene historial de reservas. Se retirarán documentos y acceso; se conservarán reservas, pagos y contratos."
    else:
        status = "delete"
        reason = "No tiene reservas asociadas. Se puede eliminar la cuenta y sus documentos privados."
    return {
        "customerId": customer.id,
        "userId": user.id,
        "email": expected_email,
        "role": user.role,
        "status": status,
        "reason": reason,
        "documents": document_count,
        "reservations": reservation_count,
        "payments": payment_count,
    }


@app.get("/api/v1/admin/customers/cleanup-preview")
def admin_customer_cleanup_preview(request: Request, s: DBSession = Depends(db)):
    require_auth(request, s, "admin")
    return [
        _customer_cleanup_target_status(s, customer_id, expected_email)
        for customer_id, expected_email in CUSTOMER_CLEANUP_TARGETS.items()
    ]


@app.post("/api/v1/admin/customers/cleanup")
def admin_customer_cleanup(request: Request, s: DBSession = Depends(db)):
    session, admin_user = require_auth(request, s, "admin")
    require_csrf(request, session)
    results = []
    firebase_identity_actions = []
    for customer_id, expected_email in CUSTOMER_CLEANUP_TARGETS.items():
        item = _customer_cleanup_target_status(s, customer_id, expected_email)
        status = item["status"]
        if status not in {"delete", "anonymize"}:
            results.append({**item, "result": "skipped"})
            continue
        row = (
            s.query(Customer, User)
            .join(User, User.id == Customer.user_id)
            .filter(Customer.id == customer_id)
            .with_for_update()
            .first()
        )
        if not row:
            results.append({**item, "result": "skipped"})
            continue
        customer, user = row
        original_uid = user.firebase_uid
        if original_uid and firebase_auth is None:
            results.append({**item, "result": "skipped", "reason": "Firebase Admin no está disponible; no se modificó la identidad para evitar dejar una cuenta antigua activa."})
            continue
        try:
            with s.begin_nested():
                removed_documents = s.query(IdentityDocument).filter_by(user_id=user.id).delete(synchronize_session=False)
                s.query(UserSession).filter_by(user_id=user.id).delete(synchronize_session=False)
                s.query(UserIdentity).filter_by(user_id=user.id).delete(synchronize_session=False)
                s.query(UserPushSubscription).filter_by(user_id=user.id).delete(synchronize_session=False)
                s.query(UserNotification).filter_by(user_id=user.id).delete(synchronize_session=False)
                if original_uid:
                    s.query(RegistrationEmailCode).filter_by(firebase_uid=original_uid).delete(synchronize_session=False)

                if status == "delete":
                    audit(s, request, admin_user.id, "customer_account_deleted", "customers", customer.id, {
                        "removedIdentityDocuments": int(removed_documents or 0),
                        "reservations": 0,
                        "payments": 0,
                    })
                    s.delete(user)
                    result = "deleted"
                else:
                    # Preserve financial and contractual foreign keys; remove account access and PII.
                    user.firebase_uid = f"deleted-{user.id}-{uuid.uuid4().hex[:16]}"
                    user.name = "Cuenta eliminada"
                    user.email = f"deleted+{user.id}@invalid.local"
                    user.phone = ""
                    user.phone_verified = False
                    user.contact_verified = False
                    user.contact_verification_method = ""
                    user.active = False
                    user.identity_status = "not_started"
                    user.identity_provider = ""
                    user.identity_inquiry_id = None
                    customer.first_name = "Cuenta eliminada"
                    customer.last_name = ""
                    customer.email = ""
                    customer.phone = ""
                    customer.date_of_birth = None
                    customer.status = "DELETED"
                    consent = s.query(UserConsent).filter_by(user_id=user.id).first()
                    if consent:
                        consent.marketing_opt_in = False
                        consent.ip = ""
                        consent.user_agent = ""
                    audit(s, request, admin_user.id, "customer_account_anonymized", "customers", customer.id, {
                        "removedIdentityDocuments": int(removed_documents or 0),
                        "reservationsRetained": int(item["reservations"]),
                        "paymentsRetained": int(item["payments"]),
                        "contractsRetained": True,
                    })
                    result = "anonymized"
                s.flush()
            if original_uid:
                firebase_identity_actions.append((original_uid, "delete" if status == "delete" else "disable", len(results)))
            results.append({
                **item,
                "result": result,
                "documentsRemoved": int(item["documents"]),
                "financialHistoryRetained": status == "anonymize",
            })
        except IntegrityError:
            results.append({
                **item,
                "result": "skipped",
                "reason": "La base de datos detectó otro registro relacionado. No se eliminó esta cuenta.",
            })
    s.commit()
    for original_uid, action, result_index in firebase_identity_actions:
        try:
            if action == "delete":
                firebase_auth.delete_user(original_uid)
                results[result_index]["firebaseIdentity"] = "deleted"
            else:
                firebase_auth.update_user(original_uid, disabled=True)
                results[result_index]["firebaseIdentity"] = "disabled"
        except Exception as exc:
            logger.warning("Firebase identity cleanup failed (%s)", type(exc).__name__)
            results[result_index]["firebaseIdentity"] = "manual_review_required"
            results[result_index]["reason"] = (results[result_index].get("reason", "") + " No se pudo revocar Firebase automáticamente; el administrador debe revisar esa identidad en Firebase Authentication.").strip()
    return {"ok": True, "results": results}


# ============================================================
# CUSTOMER REVIEWS
# ============================================================

def _review_public_payload(review: CustomerReview, customer: Customer, reservation: Reservation, vehicle: Vehicle):
    first = (customer.first_name or "").strip()
    last_initial = (customer.last_name or "").strip()[:1]
    display_name = f"{first} {last_initial}.".strip() if last_initial else (first or "Cliente")
    return {
        "id": review.public_id,
        "name": display_name,
        "vehicle": vehicle.name,
        "rating": review.rating,
        "quote": review.quote,
        "createdAt": review.created_at.isoformat(),
    }


@app.get("/api/v1/reviews")
def public_reviews(s: DBSession = Depends(db)):
    rows = (
        s.query(CustomerReview, Customer, Reservation, Vehicle)
        .join(Customer, Customer.user_id == CustomerReview.user_id)
        .join(Reservation, Reservation.id == CustomerReview.reservation_id)
        .join(Vehicle, Vehicle.id == Reservation.vehicle_id)
        .filter(CustomerReview.status == "PUBLISHED")
        .order_by(CustomerReview.created_at.desc())
        .limit(12)
        .all()
    )
    return [_review_public_payload(review, customer, reservation, vehicle) for review, customer, reservation, vehicle in rows]


@app.get("/api/v1/account/reviews")
def my_reviews(request: Request, s: DBSession = Depends(db)):
    _, user = require_auth(request, s, "client")
    rows = (
        s.query(CustomerReview, Reservation, Vehicle)
        .join(Reservation, Reservation.id == CustomerReview.reservation_id)
        .join(Vehicle, Vehicle.id == Reservation.vehicle_id)
        .filter(CustomerReview.user_id == user.id)
        .order_by(CustomerReview.created_at.desc())
        .all()
    )
    return [{
        "id": review.public_id,
        "reservationId": reservation.public_id,
        "vehicle": vehicle.name,
        "rating": review.rating,
        "quote": review.quote,
        "status": review.status,
        "createdAt": review.created_at.isoformat(),
    } for review, reservation, vehicle in rows]


@app.post("/api/v1/account/reviews")
def create_customer_review(payload: CustomerReviewCreate, request: Request, s: DBSession = Depends(db)):
    sess, user = require_auth(request, s, "client")
    require_csrf(request, sess)
    customer = s.query(Customer).filter(Customer.user_id == user.id).first()
    if not customer:
        raise HTTPException(409, "Completa tu registro FRANKEY antes de valorar una reserva.")
    reservation = (
        s.query(Reservation)
        .filter(
            Reservation.public_id == payload.reservation_id,
            Reservation.customer_id == customer.id,
        )
        .with_for_update()
        .first()
    )
    if not reservation:
        raise HTTPException(404, "No encontramos esa reserva en tu cuenta.")
    if reservation.status != "COMPLETED":
        raise HTTPException(409, "Solo puedes valorar un viaje finalizado.")
    vehicle = s.query(Vehicle).filter(Vehicle.id == reservation.vehicle_id).first()
    if not vehicle:
        raise HTTPException(404, "El vehículo de esa reserva ya no está disponible.")
    if s.query(CustomerReview.id).filter(CustomerReview.reservation_id == reservation.id).first():
        raise HTTPException(409, "Ya enviaste una valoración para este viaje.")
    quote = payload.quote.strip()
    if len(quote) < 10:
        raise HTTPException(422, "Cuéntanos un poco más sobre tu experiencia.")
    row = CustomerReview(
        public_id=f"REV-{uuid.uuid4().hex[:12].upper()}",
        user_id=user.id,
        reservation_id=reservation.id,
        rating=payload.rating,
        quote=quote,
        status="PENDING",
    )
    s.add(row)
    s.flush()
    audit(s, request, user.id, "create", "customer_reviews", row.public_id)
    notify_admins(s, "review", "Nueva valoración pendiente", f"{payload.rating}/5 · {vehicle.name}", "/panel?section=reviews")
    s.commit()
    return {"ok": True, "id": row.public_id, "status": row.status}


@app.get("/api/v1/admin/reviews")
def admin_reviews(request: Request, s: DBSession = Depends(db)):
    require_auth(request, s, "admin")
    rows = (
        s.query(CustomerReview, Customer, Reservation, Vehicle)
        .join(Customer, Customer.user_id == CustomerReview.user_id)
        .join(Reservation, Reservation.id == CustomerReview.reservation_id)
        .join(Vehicle, Vehicle.id == Reservation.vehicle_id)
        .order_by(CustomerReview.created_at.desc())
        .all()
    )
    return [{
        "id": review.public_id,
        "name": f"{customer.first_name} {customer.last_name}".strip(),
        "email": customer.email,
        "vehicle": vehicle.name,
        "reservation": reservation.public_id,
        "rating": review.rating,
        "quote": review.quote,
        "status": review.status,
        "createdAt": review.created_at.isoformat(),
    } for review, customer, reservation, vehicle in rows]


@app.patch("/api/v1/admin/reviews/{review_id}")
def update_admin_review(review_id: str, payload: ReviewStatusPatch, request: Request, s: DBSession = Depends(db)):
    sess, user = require_auth(request, s, "admin")
    require_csrf(request, sess)
    row = s.query(CustomerReview).filter(CustomerReview.public_id == review_id).with_for_update().first()
    if not row:
        raise HTTPException(404, "Review not found")
    previous = row.status
    row.status = payload.status
    audit(s, request, user.id, "update", "customer_reviews", row.public_id, {"previousStatus": previous, "status": row.status})
    s.commit()
    return {"ok": True, "id": row.public_id, "status": row.status}


# ============================================================
# ADMIN: INVOICES
# ============================================================

@app.get("/api/v1/admin/invoices")
def admin_invoices(
    request: Request,
    s: DBSession = Depends(db),
):
    require_auth(
        request,
        s,
        "admin",
    )

    result = []

    for i in (
        s.query(Invoice)
        .order_by(
            Invoice.created_at.desc()
        )
        .all()
    ):
        r = s.get(
            Reservation,
            i.reservation_id,
        )

        result.append(
            {
                "id": i.public_id,
                "reservationId": (
                    r.public_id
                    if r
                    else ""
                ),
                "status": i.status,
                "total": float(i.total),
                "currency": i.currency,
            }
        )

    return result
