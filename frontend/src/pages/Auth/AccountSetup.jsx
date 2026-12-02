import { useEffect, useRef, useState } from "react";
import PageShell from "../../components/PageShell/PageShell";
import { Link, navigate } from "../../utils/router";
import { useAuth } from "../../context/AuthContext";
import { apiClient } from "../../services/api";
import { useApp } from "../../context/AppContext";
import { PHONE_COUNTRIES, getPhoneCountryFromNumber, normalizePhoneNumber, validatePhoneNumber } from "../../utils/phone";
import "../SimplePages.css";
import "./AccountSetup.css";

export default function AccountSetup() {
  const { user, firebaseUser, refreshSession, logout, startPhoneVerification, confirmPhoneVerification } = useAuth();
  const { translations: t } = useApp();
  const [step, setStep] = useState(1);
  const [name, setName] = useState(user?.name || firebaseUser?.displayName || "");
  const [phone, setPhone] = useState(user?.phone || "");
  const [phoneCountry, setPhoneCountry] = useState("US");
  const [verificationCode, setVerificationCode] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [privacy, setPrivacy] = useState(false);
  const [terms, setTerms] = useState(false);
  const [marketing, setMarketing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
   