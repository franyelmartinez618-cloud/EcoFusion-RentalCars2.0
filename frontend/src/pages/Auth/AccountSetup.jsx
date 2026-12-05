import { useEffect, useState } from "react";
import PageShell from "../../components/PageShell/PageShell";
import { Link, navigate } from "../../utils/router";
import { useAuth } from "../../context/AuthContext";
import { apiClient } from "../../services/api";
import { useApp } from "../../context/AppContext";
import { PHONE_COUNTRIES, getPhoneCountryFromNumber, normalizePhoneNumber, validatePhoneNumber } from "../../utils/phone";
import "../SimplePages.css";
import "./AccountSetup.css";

function californiaTodayParts() {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const value = Object.fromEntries(parts.filter((part) => part.type !== "literal").map((part) => [part.type, Number(part.value)]));
  return { year: value.year, month: value.month, day: value.day };
}

function calculateAge(dateValue) {
  const parts = String(dateValue || "").split("-").map(Number);
  if (parts.length !== 3 || parts.some((part) => !Number.isFinite(part) || part < 1)) return null;
  const [year, month, day] = parts;
  const dob = new Date(year, month - 1, day);
  if (dob.getFullYear() !== year || dob.getMonth() !== month - 1 || dob.getDate() !== day) return null;
  const today = californiaTodayParts();
  if (year > today.year || (year === today.year && (month > today.month || (month === today.month && day > today.day)))) return null;
  return today.year - year - ((today.month < month || (today.month === month && today.day < day)) ? 1 : 0);
}

export default function AccountSetup() {
  const {
    user,
    firebaseUser,
    refreshSession,
    logout,
    discardPendingRegistration,
    startPhoneVerification,
    confirmPhoneVerification,
    startEmailRegistrationVerification,
    confirmEmailRegistrationVerification,
    completeRegistration,
  } = useAuth();
  const { translations: t, language } = useApp();
  const [step, setStep] = useState(1);
  const [name, setName] = useState(() => {
    let savedName = "";
    try { savedName = sessionStorage.getItem("ecofusion-registration-name") || ""; } catch { /* Session storage may be unavailable in restricted browser contexts. */ }
    return user?.name || firebaseUser?.displayName || savedName;
  });
  const [phone, setPhone] = useState(user?.phone || firebaseUser?.phoneNumber || "");
  const [dateOfBirth, setDateOfBirth] = useState(user?.dateOfBirth || "");
  const [phoneCountry, setPhoneCountry] = useState(getPhoneCountryFromNumber(user?.phone || firebaseUser?.phoneNumber || "") || "US");
  const isDraftRegistration = Boolean(user?.registrationDraft);
  const [verificationCode, setVerificationCode] = useState("");
  const [verificationMethod, setVerificationMethod] = useState("phone");
  const [emailCodeAvailable, setEmailCodeAvailable] = useState(false);
  const [codeSent, setCodeSent] = useState(false);
  const [privacy, setPrivacy] = useState(false);
  const [terms, setTerms] = useState(false);
  const [marketing, setMarketing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  useEffect(() => {
    let active = true;
    apiClient.registrationOptions()
      .then((options) => { if (active) setEmailCodeAvailable(Boolean(options?.emailCodeEnabled)); })
      .catch(() => { if (active) setEmailCodeAvailable(false); });
    return () => { active = false; };
  }, []);

  const saveProfile = async () => {
    setError("");
    if (name.trim().length < 2) {
      setError(t.homeUi.setupNameError);
      return false;
    }
    if (!dateOfBirth || calculateAge(dateOfBirth) === null) {
      setError(t.homeUi.setupBirthDateError);
      return false;
    }
    if (calculateAge(dateOfBirth) < 20) {
      setError(t.homeUi.setupAgeMinimumError);
      return false;
    }
    if (!validatePhoneNumber(phone, phoneCountry)) {
      setError(t.homeUi.setupPhoneError);
      return false;
    }
    if (!isDraftRegistration) {
      await apiClient.updateProfile(name, normalizePhoneNumber(phone, phoneCountry), dateOfBirth);
      await refreshSession();
    }
    // New registrations keep profile fields only in this form until the final
    // step. Nothing is written to the FRANKEY customer database yet.
    return true;
  };

  const startPhone = async () => {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const normalized = normalizePhoneNumber(phone, phoneCountry);
      await startPhoneVerification(normalized);
      setCodeSent(true);
      setMessage(t.homeUi.phoneCodeSent);
    } catch (err) {
      setError(err.message || t.homeUi.phoneVerificationFailure);
    } finally {
      setBusy(false);
    }
  };

  const startEmail = async () => {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await startEmailRegistrationVerification();
      if (result?.alreadyVerified) {
        setCodeSent(false);
        setStep(3);
        setMessage(language === "es" ? "Tu correo ya está verificado. Continúa con las condiciones." : "Your email is already verified. Continue to the terms.");
        return;
      }
      setCodeSent(true);
      setMessage(language === "es" ? "Te enviamos un código de seis dígitos a tu correo." : "We sent a six-digit code to your email.");
    } catch (err) {
      setError(err.message || (language === "es" ? "No pudimos enviar el código al correo." : "We could not send the email code."));
    } finally {
      setBusy(false);
    }
  };

  const verifyContact = async () => {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      if (!/^[0-9]{6}$/.test(verificationCode.trim())) {
        setError(t.homeUi.phoneCodeInvalid);
        return;
      }
      if (verificationMethod === "email") {
        await confirmEmailRegistrationVerification(verificationCode);
      } else {
        await confirmPhoneVerification(verificationCode);
      }
      setCodeSent(false);
      setVerificationCode("");
      setMessage(language === "es" ? "Medio de contacto verificado correctamente." : "Your contact method was verified.");
      setStep(3);
    } catch (err) {
      setError(err.message || t.homeUi.phoneVerificationFailure);
    } finally {
      setBusy(false);
    }
  };

  const saveConsent = async () => {
    if (!privacy || !terms) {
      setError(t.homeUi.setupInvalidConsent);
      return false;
    }
    if (isDraftRegistration) {
      // The final endpoint verifies the Firebase email/Google identity and the
      // phone claim, then atomically creates the customer, consent and session.
      await completeRegistration({
        profileName: name.trim(),
        phone: normalizePhoneNumber(phone, phoneCountry),
        dateOfBirth,
        verificationMethod,
        privacyVersion: "2026-09-16",
        termsVersion: "2026-09-16",
        marketingOptIn: marketing,
      });
      return true;
    }
    await apiClient.consent({
      privacy_version: "2026-09-16",
      terms_version: "2026-09-16",
      marketing_opt_in: marketing,
    });
    await refreshSession();
    return true;
  };

  const nextFromProfile = async () => {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      if (await saveProfile()) {
        if (isDraftRegistration && (user?.contactVerified || user?.phoneVerified || firebaseUser?.phoneNumber)) {
          setPhone(firebaseUser?.phoneNumber || phone);
          setStep(3);
        } else {
          setStep(2);
        }
      }
    } catch (err) {
      setError(err.message || t.homeUi.setupFailure);
    } finally {
      setBusy(false);
    }
  };

  const nextFromConsent = async () => {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      if (await saveConsent()) {
        if (isDraftRegistration) await refreshSession();
        navigate("/account");
      }
    } catch (err) {
      setError(err.message || t.homeUi.setupFailure);
    } finally {
      setBusy(false);
    }
  };

  const exitRegistration = async () => {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      if (user?.registrationRequired) {
        await discardPendingRegistration();
      } else {
        await logout();
      }
      navigate("/");
    } catch (err) {
      setError(err?.message || (language === "es"
        ? "No pudimos cancelar el registro pendiente. Inténtalo nuevamente."
        : "We could not cancel the pending registration. Please try again."));
    } finally {
      setBusy(false);
    }
  };

  const stepLabels = [
    t.homeUi.registrationStepProfile,
    t.homeUi.registrationStepPhone,
    t.homeUi.registrationStepConsent,
  ];

  return (
    <PageShell className="page-shell--account-setup">
      <section className="page-section">
        <div className="container" style={{ maxWidth: 900 }}>
          <article className="info-card account-setup-card account-setup-card--pro">
            <div className="account-setup-heading">
              <span className="page-hero__eyebrow">{t.homeUi.setupEyebrow}</span>
              <h1>{t.homeUi.setupTitle}</h1>
              <p>{t.homeUi.setupDescription}</p>
              <button type="button" className="registration-exit" onClick={exitRegistration} disabled={busy}>Cancelar y eliminar registro pendiente</button>
            </div>

            <div className="registration-progress" aria-label={t.homeUi.registrationProgressLabel}>
              {[1, 2, 3].map((item) => (
                <div key={item} className={`registration-progress__item ${step === item ? "is-active" : ""} ${step > item ? "is-done" : ""}`}>
                  <span>{item}</span>
                  <strong>{stepLabels[item - 1]}</strong>
                </div>
              ))}
            </div>

            {step === 1 && (
              <section className="registration-panel">
                <span className="registration-panel__kicker">01</span>
                <h2>{t.homeUi.registrationStepProfile}</h2>
                <p>{t.homeUi.registrationProfileDescription}</p>
                <form className="simple-form" onSubmit={(e) => { e.preventDefault(); nextFromProfile(); }}>
                  <label>{t.homeUi.setupFullName}<input value={name} onChange={e => setName(e.target.value)} autoComplete="name" required /></label>
                  <label>{t.homeUi.emailLabel}<input value={user?.email || firebaseUser?.email || ""} readOnly /></label>
                  <label>{t.homeUi.setupBirthDate}<input type="date" value={dateOfBirth} onChange={e => setDateOfBirth(e.target.value)} max={new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date())} autoComplete="bday" required /></label>
                  <p className="registration-field-note">{t.homeUi.setupAgePolicy}</p>
                  <label>{t.homeUi.phoneCountryLabel}
                    <select value={phoneCountry} onChange={e => setPhoneCountry(e.target.value)}>
                      {Object.entries(PHONE_COUNTRIES).map(([code, config]) => <option key={code} value={code}>{config.label}</option>)}
                    </select>
                  </label>
                  <label>{t.homeUi.phoneLabel}<input type="tel" value={phone} onChange={e => setPhone(e.target.value)} autoComplete="tel" placeholder={t.homeUi.phonePlaceholder} required /></label>
                  {error && <p className="auth-error">{error}</p>}
                  <button type="submit" disabled={busy}>{busy ? t.homeUi.savingProfile : t.homeUi.continueRegistration}</button>
                </form>
              </section>
            )}

            {step === 2 && (
              <section className="registration-panel">
                <span className="registration-panel__kicker">02</span>
                <h2>{language === "es" ? "Verificar medio de contacto" : "Verify a contact method"}</h2>
                <p>{language === "es" ? "Confirma que tienes acceso a tu teléfono o correo. Puedes elegir el canal que te resulte más cómodo." : "Confirm that you can access your phone or email. Choose whichever contact method is more convenient."}</p>
                <div className="registration-profile-summary">
                  <strong>{name}</strong>
                  <span>{user?.email || firebaseUser?.email}</span>
                  <span>{normalizePhoneNumber(phone, phoneCountry)}</span>
                </div>

                <div className="registration-contact-methods" role="group" aria-label={language === "es" ? "Método de verificación" : "Verification method"}>
                  <button
                    type="button"
                    className={verificationMethod === "phone" ? "registration-contact-method is-selected" : "registration-contact-method"}
                    onClick={() => { setVerificationMethod("phone"); setCodeSent(false); setVerificationCode(""); setError(""); setMessage(""); }}
                    disabled={busy}
                  >
                    <strong>{language === "es" ? "SMS al teléfono" : "SMS to phone"}</strong>
                    <span>{normalizePhoneNumber(phone, phoneCountry)}</span>
                  </button>
                  <button
                    type="button"
                    className={verificationMethod === "email" ? "registration-contact-method is-selected" : "registration-contact-method"}
                    onClick={() => { setVerificationMethod("email"); setCodeSent(false); setVerificationCode(""); setError(""); setMessage(""); }}
                    disabled={busy || !isDraftRegistration}
                    aria-describedby="email-verification-availability"
                  >
                    <strong>{language === "es" ? "Código por correo" : "Email code"}</strong>
                    <span>{user?.email || firebaseUser?.email}</span>
                  </button>
                </div>
                {!emailCodeAvailable && (
                  <p id="email-verification-availability" className="registration-hint">
                    {language === "es" ? "La opción de correo ya está preparada, pero falta conectar el proveedor de correo transaccional." : "Email verification is ready in the app, but the transactional email provider still needs to be connected."}
                  </p>
                )}
                {verificationMethod === "email" && !isDraftRegistration && (
                  <p className="registration-hint">
                    {language === "es" ? "Este método está disponible para registros nuevos." : "This method is available for new registrations."}
                  </p>
                )}
                {verificationMethod === "phone" && <div id="recaptcha-container" className="registration-recaptcha" />}

                {!codeSent ? (
                  <div className="registration-actions">
                    <button type="button" className="button-secondary" onClick={() => setStep(1)} disabled={busy}>{t.homeUi.backRegistration}</button>
                    <button
                      type="button"
                      onClick={verificationMethod === "email" ? startEmail : startPhone}
                      disabled={busy || (verificationMethod === "email" && (!emailCodeAvailable || !isDraftRegistration))}
                    >
                      {busy
                        ? (verificationMethod === "email" ? (language === "es" ? "Enviando correo…" : "Sending email…") : t.homeUi.sendingPhoneCode)
                        : (verificationMethod === "email" ? (language === "es" ? "Enviar código por correo" : "Send email code") : t.homeUi.sendPhoneCode)}
                    </button>
                  </div>
                ) : (
                  <form className="simple-form" onSubmit={(e) => { e.preventDefault(); verifyContact(); }}>
                    <label>{t.account.verificationCode}<input inputMode="numeric" maxLength={6} value={verificationCode} onChange={e => setVerificationCode(e.target.value.replace(/\D/g, ""))} autoComplete="one-time-code" required /></label>
                    <p className="registration-hint">{language === "es" ? "El código tiene seis dígitos y caduca en diez minutos." : "The code has six digits and expires in ten minutes."}</p>
                    <div className="registration-actions">
                      <button type="button" className="button-secondary" onClick={() => { setCodeSent(false); setVerificationCode(""); setError(""); setMessage(""); }} disabled={busy}>{language === "es" ? "Cambiar método" : "Change method"}</button>
                      <button type="submit" disabled={busy}>{busy ? t.homeUi.verifyingPhone : t.homeUi.verifyPhone}</button>
                    </div>
                  </form>
                )}
                {error && <p className="auth-error" role="alert">{error}</p>}
                {message && <p className="auth-success" role="status">{message}</p>}
              </section>
            )}

            {step === 3 && (
              <section className="registration-panel">
                <span className="registration-panel__kicker">03</span>
                <h2>{t.homeUi.registrationStepConsent}</h2>
                <p>{t.homeUi.registrationConsentDescription}</p>
                <div className="registration-profile-summary">
                  <strong>{name}</strong>
                  <span>{user?.email || firebaseUser?.email}</span>
                  <span>{normalizePhoneNumber(phone, phoneCountry)}</span>
                </div>
                <div className="registration-consents">
                  <label className="consent-check"><input type="checkbox" checked={privacy} onChange={e=>setPrivacy(e.target.checked)} /> <span>{t.homeUi.setupPrivacy} <Link to="/privacy" className="text-link">{t.account.privacyPolicy}</Link></span></label>
                  <label className="consent-check"><input type="checkbox" checked={terms} onChange={e=>setTerms(e.target.checked)} /> <span>{t.homeUi.setupTerms} <Link to="/terms" className="text-link">{t.account.termsAndConditions}</Link></span></label>
                  <label className="consent-check consent-check--optional"><input type="checkbox" checked={marketing} onChange={e=>setMarketing(e.target.checked)} /> <span>{t.homeUi.setupMarketing}</span></label>
                </div>
                {error && <p className="auth-error">{error}</p>}
                {message && <p className="auth-success">{message}</p>}
                <div className="registration-actions">
                  <button type="button" className="button-secondary" onClick={() => setStep(2)} disabled={busy}>{t.homeUi.backRegistration}</button>
                  <button type="button" onClick={nextFromConsent} disabled={busy}>{busy ? t.homeUi.savingConsent : t.homeUi.continueRegistration}</button>
                </div>
              </section>
            )}

          </article>
        </div>
      </section>
    </PageShell>
  );
}


