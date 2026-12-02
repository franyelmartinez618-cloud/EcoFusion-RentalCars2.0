import { useEffect, useState } from "react";
import { useAuth } from "../../context/AuthContext";
import { useApp } from "../../context/AppContext";
import { api } from "../../services/api";
import { navigate } from "../../utils/router";
import "../SimplePages.css";

const PUBLIC_SITE_URL = "https://frankey-rentalscars.frankeyrcs.workers.dev/";

// Use the panel route on the independent host, while preserving the legacy private route.
function adminPanelPath() {
    return (window.__ECOFUSION_ADMIN_STANDALONE__ === true || window.__FRANKEY_ADMIN_STANDALONE__ === true) ? "/panel" : "/admin";
}

export default function AdminLogin() {
    const { translations: t } = useApp();
    const { user, refreshSession, logout } = useAuth();
    const [mode, setMode] = useState("login");
    const [username, setUsername] = useState("");
    const [password, setPassword] = useState("");
    const [recoveryCode, setRecoveryCode] = useState("");
    const [recoveryEmail, setRecoveryEmail] = useState("");
    const [emailCode, setEmailCode] = useState("");
    const [emailDestination, setEmailDestination] = useState("");
    const [codeSent, setCodeSent] = useState(false);
    const [newPassword, setNewPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");
    const [rotatedRecoveryCode, setRotatedRecoveryCode] = useState("");
    const [busy, setBusy] = useState(false);
    const [website, setWebsite] = useState("");

    useEffect(() => {
        if (user?.role === "admin") navigate(adminPanelPath());
    }, [user]);

    const submitLogin = async (event) => {
        event.preventDefault();
        setError("");
        setNotice("");
        setBusy(true);
        try {
            // Ensure a customer/Firebase identity cannot carry over into the admin session.
            await logout();
            await api("/admin/auth/login", {
                method: "POST",
                body: JSON.stringify({ username: username.trim(), password, website }),
            });
            const loggedInUser = await refreshSession();
            if (loggedInUser?.role !== "admin") {
                throw new Error("No se pudo confirmar una sesión administrativa válida.");
            }
            navigate(adminPanelPath());
        } catch (err) {
            setError(err?.message || "No se pudo iniciar sesión. Revisa tus datos.");
        } finally {
            setBusy(false);
        }
    };

    const startRecovery = async (event) => {
        event.preventDefault();
        setError("");
        setNotice("");
        setRotatedRecoveryCode("");
        setBusy(true);
        try {
            const result = await api("/admin/auth/recovery/email/start", {
                method: "POST",
                body: JSON.stringify({
                    username: username.trim(),
                    recovery_code: recoveryCode.trim(),
                    email: recoveryEmail.trim(),
                }),
            });
            if (!result?.ok || !result?.sent) throw new Error("No pudimos enviar el código de recuperación.");
            setEmailDestination(result.email || "");
            setEmailCode("");
            setCodeSent(true);
            setNotice("Enviamos un código de un solo uso a " + (result.email || "tu correo") + ". Vence en 10 minutos.");
        } catch (err) {
            setError(err?.message || "No se pudo enviar el código de recuperación.");
        } finally {
            setBusy(false);
        }
    };

    const submitRecovery = async (event) => {
        event.preventDefault();
        setError("");
        setNotice("");
        setRotatedRecoveryCode("");
        if (!/^[0-9]{6}$/.test(emailCode.trim())) {
            setError("Introduce el código de seis dígitos que enviamos a tu correo.");
            return;
        }
        if (newPassword.length < 14) {
            setError("La nueva contraseña debe tener al menos 14 caracteres.");
            return;
        }
        if (newPassword !== confirmPassword) {
            setError("Las contraseñas no coinciden.");
            return;
        }
        setBusy(true);
        try {
            const result = await api("/admin/auth/recovery/email/complete", {
                method: "POST",
                body: JSON.stringify({
                    username: username.trim(),
                    code: emailCode.trim(),
                    new_password: newPassword,
                }),
            });
            if (!result?.ok || !result?.recovery_code) throw new Error("No se pudieron verificar el código y la recuperación.");
            setRotatedRecoveryCode(result.recovery_code);
            setNotice("Contraseña actualizada y correo vinculado. El código de recuperación anterior ya no sirve. Guarda este nuevo código en un lugar seguro.");
            setPassword("");
            setRecoveryCode("");
            setRecoveryEmail("");
            setEmailCode("");
            setNewPassword("");
            setConfirmPassword("");
            setCodeSent(false);
        } catch (err) {
            setError(err?.message || "No se pudo recuperar el acceso.");
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="auth-screen">
            <div className="auth-card admin-login-card">
                <div className="auth-brand">
                    <img
                        className="admin-login-logo"
                        src="/frankey-selected-logo.webp?v=2"
                        alt="Frankey RentalsCars"
                        width={640}
                        height={213}
                        style={{ width: "min(100%, 200px)", height: "auto", maxHeight: "none", aspectRatio: "640 / 213", objectFit: "contain" }}
                    />
                    <div><small>Acceso privado de administración</small></div>
                </div>
                <span className="page-hero__eyebrow">PANEL PROTEGIDO</span>
                <h1>{mode === "login" ? "Acceso administrativo" : "Recuperar acceso"}</h1>
                <p>
                    {mode === "login"
                        ? "Usa las credenciales privadas creadas directamente en el servidor. Este acceso no utiliza Google ni el correo de clientes."
                        : "Primero validamos tu código de recuperación y enviamos otro código aleatorio al correo que vincules. Después podrás cambiar la contraseña."}
                </p>

                <div className="admin-auth-tabs" role="group" aria-label="Tipo de acceso">
                    <button type="button" className={mode === "login" ? "is-active" : ""} onClick={() => { setMode("login"); setError(""); setNotice(""); setRotatedRecoveryCode(""); }} disabled={busy}>Iniciar sesión</button>
                    <button type="button" className={mode === "recovery" ? "is-active" : ""} onClick={() => { setMode("recovery"); setError(""); setNotice(""); setRotatedRecoveryCode(""); }} disabled={busy}>Recuperar acceso</button>
                </div>

                {mode === "login" ? (
                    <form className="simple-form" onSubmit={submitLogin}>
                        <label className="admin-login-honeypot" aria-hidden="true" tabIndex={-1}>Website
                            <input name="website" tabIndex={-1} autoComplete="off" value={website} onChange={(event) => setWebsite(event.target.value)} />
                        </label>
                        <label>Usuario administrador
                            <input value={username} onChange={(event) => setUsername(event.target.value)} autoComplete="username" minLength={3} maxLength={80} required />
                        </label>
                        <label>Contraseña privada
                            <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" maxLength={128} required />
                        </label>
                        {error && <p className="auth-error" role="alert">{error}</p>}
                        <button type="submit" disabled={busy}>{busy ? "Verificando acceso…" : "Entrar al panel"}</button>
                    </form>
                ) : (
                    {!codeSent ? (
                        <form className="simple-form" onSubmit={startRecovery}>
                            <label>Usuario administrador
                                <input value={username} onChange={(event) => setUsername(event.target.value)} autoComplete="username" minLength={3} maxLength={80} required />
                            </label>
                            <label>Código de recuperación de emergencia
                                <input value={recoveryCode} onChange={(event) => setRecoveryCode(event.target.value)} autoComplete="off" spellCheck="false" minLength={20} maxLength={160} required />
                            </label>
                            <label>Correo que quieres vincular
                                <input type="email" value={recoveryEmail} onChange={(event) => setRecoveryEmail(event.target.value)} autoComplete="email" maxLength={254} placeholder="admin@tudominio.com" />
                                <small className="admin-recovery-hint">La primera vez se vincula después de confirmar el código. Si ya vinculaste un correo, déjalo vacío para usarlo.</small>
                            </label>
                            {error && <p className="auth-error" role="alert">{error}</p>}
                            <button type="submit" disabled={busy}>{busy ? "Enviando código…" : "Enviar código al correo"}</button>
                        </form>
                    ) : (
                        <form className="simple-form" onSubmit={submitRecovery}>
                            <p className="admin-recovery-destination">Código enviado a <strong>{emailDestination}</strong>. Comprueba también la carpeta de correo no deseado.</p>
                            <label>Código de seis dígitos
                                <input inputMode="numeric" autoComplete="one-time-code" value={emailCode} onChange={(event) => setEmailCode(event.target.value.replace(/\D/g, "").slice(0, 6))} minLength={6} maxLength={6} required />
                            </label>
                            <label>Nueva contraseña (mínimo 14 caracteres)
                                <input type="password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} autoComplete="new-password" minLength={14} maxLength={128} required />
                            </label>
                            <label>Confirmar nueva contraseña
                                <input type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} autoComplete="new-password" minLength={14} maxLength={128} required />
                            </label>
                            {error && <p className="auth-error" role="alert">{error}</p>}
                            <button type="submit" disabled={busy}>{busy ? "Verificando código…" : "Verificar y restablecer contraseña"}</button>
                            <button type="button" className="admin-recovery-back" onClick={() => { setCodeSent(false); setEmailCode(""); setError(""); setNotice(""); }} disabled={busy}>Usar otro correo o código</button>
                        </form>
                    )}
                )}

                {notice && <p className="admin-recovery-notice" role="status">{notice}</p>}
                {rotatedRecoveryCode && (
                    <div className="admin-recovery-code" role="alert">
                        <strong>Nuevo código de recuperación — se muestra una sola vez</strong>
                        <code>{rotatedRecoveryCode}</code>
                        <p>Cópialo ahora a un gestor de contraseñas o guárdalo impreso en un lugar seguro. No lo compartas ni lo dejes en este dispositivo.</p>
                        <button type="button" onClick={() => { navigator.clipboard?.writeText(rotatedRecoveryCode).catch(() => {}); }}>Copiar código</button>
                    </div>
                )}
                <p className="auth-footer"><a href={PUBLIC_SITE_URL}>← {t.common.viewSite}</a></p>
            </div>
        </div>
    );
}
