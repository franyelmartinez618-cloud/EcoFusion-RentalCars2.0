import { useEffect, useState } from "react";
import PageShell from "../../components/PageShell/PageShell";
import { useApp } from "../../context/AppContext";
import { useAuth } from "../../context/AuthContext";
import { Link, navigate } from "../../utils/router";
import { PHONE_COUNTRIES, normalizePhoneNumber, validatePhoneNumber } from "../../utils/phone";
import "../SimplePages.css";

function GoogleMark() {
    return (
        <span className="google-mark" aria-hidden="true">
            <svg viewBox="0 0 24 24" role="img">
                <path d="M21.35 12.2c0-.67-.06-1.31-.18-1.92H12v3.63h5.24a4.47 4.47 0 0 1-1.94 2.93v2.43h3.14c1.84-1.69 2.91-4.18 2.91-7.07Z" fill="#4285F4"/>
                <path d="M12 21.8c2.64 0 4.85-.87 6.46-2.35l-3.14-2.43c-.87.58-1.97.92-3.32.92-2.55 0-4.71-1.72-5.49-4.04H3.27v2.5A9.75 9.75 0 0 0 12 21.8Z" fill="#34A853"/>
                <path d="M6.51 13.9A5.86 5.86 0 0 1 6.2 12c0-.66.11-1.3.31-1.9V7.6H3.27A9.75 9.75 0 0 0 2.25 12c0 1.57.38 3.06 1.02 4.4l3.24-2.5Z" fill="#FBBC05"/>
                <path d="M12 6.06c1.45 0 2.76.5 3.79 1.49l2.84-2.84C16.85 3.1 14.64 2.2 12 2.2A9.75 9.75 0 0 0 3.27 7.6l3.24 2.5C7.29 7.78 9.45 6.06 12 6.06Z" fill="#EA4335"/>
            </svg>
        </span>
    );
}

export default function Register() {
    const { translations: t } = useApp();
    const { user: currentUser, register, registerGoogle, startPhoneSignIn, confirmPhoneCode, requestPasswordReset, authError, firebaseConfigured } = useAuth();
    const [method, setMethod] = useState("email");
    const [name, setName] = useState("");
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [phone, setPhone] = useState("");
    const [phoneCountry, setPhoneCountry] = useState("US");
    const [code, setCode] = useState("");
    const [codeSent, setCodeSent] = useState(false);
    const [message, setMessage] = useState("");
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    const [showAccountExists, setShowAccountExists] = useState(false);
    const [resetBusy, setResetBusy] = useState(false);
    const [resetMessage, setResetMessage] = useState("");


    useEffect(() => {
        if (currentUser?.role === "client") {
            if (currentUser.registrationRequired) {
                sessionStorage.setItem("ecofusion-onboarding-route", "1");
                navigate("/complete-account");
            } else {
                navigate("/account");
            }
        }
    }, [currentUser]);
    useEffect(() => {
        try {
            const rememberedEmail = sessionStorage.getItem("ecofusion-registration-email");
            const registrationNotice = sessionStorage.getItem("ecofusion-registration-notice");
            if (rememberedEmail) {
                setEmail(rememberedEmail);
                sessionStorage.removeItem("ecofusion-registration-email");
            }
            if (registrationNotice) {
                setMessage(registrationNotice);
                sessionStorage.removeItem("ecofusion-registration-notice");
            }
        } catch {}
    }, []);

    const finishGoogle = async () => {
        setBusy(true);
        setError("");
        setMessage("");
        try {
            const result = await registerGoogle();
            if (result?.redirecting) return;
            const account = result?.user;
            if (!account || account.role !== "client") throw new Error(t.account.clientOnly);
        } catch (err) {
            if (["ACCOUNT_EXISTS", "ACCOUNT_AMBIGUOUS"].includes(err?.code)) {
                setShowAccountExists(true);
                setError("");
            } else {
                setError(err.message || t.account.authErrors.generic);
            }
        } finally {
            setBusy(false);
        }
    };

    const submit = async (event) => {
        event.preventDefault();
        setBusy(true);
        setError("");
        setMessage("");
        try {
            const result = await register(name, email, password);
            if (result?.needsVerification) setMessage(t.account.emailVerificationNotice);
        } catch (err) {
            if (["ACCOUNT_EXISTS", "ACCOUNT_AMBIGUOUS"].includes(err?.code)) {
                setShowAccountExists(true);
                setError("");
            } else {
                setError(err.message || t.account.authErrors.generic);
            }
        } finally {
            setBusy(false);
        }
    };

    const phoneSubmit = async (event) => {
        event.preventDefault();
        setBusy(true);
        setError("");
        setMessage("");
        try {
            if (!codeSent) {
                if (!validatePhoneNumber(phone, phoneCountry)) {
                    throw new Error(t.account.authErrors.invalidPhone);
                }
                await startPhoneSignIn(normalizePhoneNumber(phone, phoneCountry));
                setCodeSent(true);
            } else {
                const account = await confirmPhoneCode(code, name, "register");
                if (account.role !== "client") throw new Error(t.account.clientOnly);
            }
        } catch (err) {
            if (["ACCOUNT_EXISTS", "ACCOUNT_AMBIGUOUS"].includes(err?.code)) {
                setShowAccountExists(true);
                setError("");
            } else {
                setError(err.message || t.account.authErrors.generic);
            }
        } finally {
            setBusy(false);
        }
    };

    const sendResetLink = async () => {
        if (!email.trim()) return;
        setResetBusy(true);
        setResetMessage("");
        try {
            await requestPasswordReset(email);
            setResetMessage(t.account.passwordResetSent);
        } catch (err) {
            setResetMessage(err.message || t.account.authErrors.generic);
        } finally {
            setResetBusy(false);
        }
    };

    return (
        <PageShell className="page-shell--register">
            <section className="page-section">
                <div className="container" style={{ maxWidth: 700 }}>
                    <article className="info-card auth-modern-card auth-entry-card">
                        <span className="page-hero__eyebrow">{t.account.authEyebrow}</span>
                        <h1>{t.account.registerTitle}</h1>
                        <p>{t.account.registerHeroDescription}</p>
                        {(!firebaseConfigured || authError) && (
                            <div className="auth-error auth-error--setup">
                                {authError || t.account.firebaseSetupError}
                            </div>
                        )}
                        <div className="auth-provider-grid auth-provider-grid--single">
                            <button type="button" className="auth-provider auth-provider--google" disabled={busy} onClick={finishGoogle}>
                                <GoogleMark />
                                {t.account.continueGoogle}
                            </button>
                        </div>
                        <div className="auth-divider"><span>{t.common.or}</span></div>
                        <div className="auth-tabs">
                            <button type="button" className={method === "email" ? "is-active" : ""} onClick={() => setMethod("email")}>{t.account.email}</button>
                            <button type="button" className={method === "phone" ? "is-active" : ""} onClick={() => setMethod("phone")}>{t.account.phone}</button>
                        </div>
                        {method === "email" ? (
                            <form className="simple-form" onSubmit={submit}>
                                <label>{t.account.fullName}<input value={name} onChange={(event) => setName(event.target.value)} required autoComplete="name"/></label>
                                <label>{t.account.email}<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} required autoComplete="email"/></label>
                                <label>{t.account.password}<input type="password" minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} required autoComplete="new-password"/></label>
                                {error && <p className="auth-error">{error}</p>}
                                {message && <p className="auth-success">{message}</p>}
                                <button type="submit" disabled={busy}>{busy ? t.account.creating : t.account.createAccount}</button>
                            </form>
                        ) : (
                            <form className="simple-form" onSubmit={phoneSubmit}>
                                <label>{t.account.fullName}<input value={name} onChange={(event) => setName(event.target.value)} required autoComplete="name"/></label>
                                <label>{t.homeUi.phoneCountryLabel}
                                    <select value={phoneCountry} onChange={(event) => setPhoneCountry(event.target.value)}>
                                        {Object.entries(PHONE_COUNTRIES).map(([key, config]) => <option key={key} value={key}>{config.label}</option>)}
                                    </select>
                                </label>
                                <label>{t.account.phone}<input type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} required autoComplete="tel" placeholder={t.homeUi.phonePlaceholder}/></label>
                                {codeSent && <label>{t.account.verificationCode}<input inputMode="numeric" maxLength={6} value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))} required autoComplete="one-time-code"/></label>}
                                <div id="recaptcha-container"/>
                                {error && <p className="auth-error">{error}</p>}
                                <button type="submit" disabled={busy}>{busy ? (codeSent ? t.account.verifying : t.account.sending) : (codeSent ? t.account.verifyCreate : t.account.sendCode)}</button>
                            </form>
                        )}
                        <div className="registration-steps">
                            <strong>{t.account.registrationStepsTitle}</strong>
                            <span>{t.account.registrationStepsDescription}</span>
                        </div>
                        <div className="auth-entry-links">
                            <span>{t.account.alreadyAccount}</span>
                            <Link to="/sign-in" className="text-link">{t.account.signIn}</Link>
                        </div>
                    </article>
                </div>
            </section>
            {showAccountExists && (
                <div className="account-exists-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowAccountExists(false); }}>
                    <section className="account-exists-dialog" role="dialog" aria-modal="true" aria-labelledby="account-exists-title">
                        <button type="button" className="account-exists-close" onClick={() => setShowAccountExists(false)} aria-label={t.common.close}>×</button>
                        <span className="page-hero__eyebrow">{t.account.authEyebrow}</span>
                        <h2 id="account-exists-title">{t.account.accountExistsModalTitle}</h2>
                        <p>{t.account.accountExistsModalText}</p>
                        {resetMessage && <p className="auth-success" role="status">{resetMessage}</p>}
                        <div className="account-exists-actions">
                            <Link to="/sign-in" className="button-primary" onClick={() => setShowAccountExists(false)}>{t.account.signIn}</Link>
                            {email.trim() && <button type="button" className="button-secondary" onClick={sendResetLink} disabled={resetBusy}>{resetBusy ? t.account.sending : t.account.resetPasswordAction}</button>}
                            <button type="button" className="account-exists-dismiss" onClick={() => setShowAccountExists(false)}>{t.common.close}</button>
                        </div>
                    </section>
                </div>
            )}
        </PageShell>
    );
}

