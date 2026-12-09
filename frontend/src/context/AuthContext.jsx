/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
    createUserWithEmailAndPassword,
    deleteUser,
    onAuthStateChanged,
    reload,
    sendEmailVerification,
    sendPasswordResetEmail,
    signInWithEmailAndPassword,
    getRedirectResult,
    signInWithRedirect,
    signInWithPopup,
    linkWithPopup,
    linkWithPhoneNumber,
    signOut,
    RecaptchaVerifier,
    signInWithPhoneNumber,
} from "firebase/auth";
import { auth, firebaseConfigured, googleProvider, appCheck, missing } from "../services/firebase";
import { getToken } from "firebase/app-check";
import { useApp } from "./AppContext";

const AuthContext = createContext(null);
const API = import.meta.env.PROD ? "/api/v1" : (import.meta.env.VITE_API_BASE_URL || "http://localhost:8000/api/v1");
const TAB_AUTH_MARKER = "ecofusion-tab-auth";
const GOOGLE_REDIRECT_PENDING = "ecofusion-google-redirect-pending";
const GOOGLE_REDIRECT_MODE = "ecofusion-google-redirect-mode";

class ApiRequestError extends Error {
    constructor(message, status, data = {}) {
        super(message);
        this.name = "ApiRequestError";
        this.status = status;
        this.code = data?.code || "";
        this.data = data;
    }
}

async function req(path, options = {}) {
    const { headers: optionHeaders = {}, ...requestOptions } = options;
    const headers = { "Content-Type": "application/json", ...optionHeaders };
    if (appCheck) {
        try {
            const token = await getToken(appCheck, false);
            if (token?.token) headers["X-Firebase-AppCheck"] = token.token;
        } catch {
            // App Check remains optional until production enforcement is enabled.
        }
    }

    const response = await fetch(`${API}${path}`, {
        ...requestOptions,
        credentials: "include",
        headers,
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
        const detail = data?.detail;
        const detailMessage = typeof detail === "string" ? detail : detail?.message;
        const code = detail?.code || data?.code || "";
        const internalDetail = /sql|database|mysql|sqlite|postgres|traceback|exception|stack|internal server|not configured|connection|constraint|table|column|firebase|square|persona|webhook|redis|backend|api/i;
        const firebaseExchange = path === "/auth/firebase";
        const message = firebaseExchange && response.status === 401
            ? "No pudimos completar tu inicio de sesión. Vuelve a intentarlo; si el problema continúa, contacta al equipo de soporte."
            : firebaseExchange && response.status >= 500
                ? "No pudimos completar tu inicio de sesión en este momento. Inténtalo de nuevo más tarde."
                : response.status >= 500 || (detailMessage && internalDetail.test(detailMessage))
                    ? "No pudimos completar la operación. Inténtalo de nuevo más tarde."
            : response.status === 429
                ? "Has realizado demasiadas solicitudes. Espera un momento y vuelve a intentarlo."
                : response.status === 401
                    ? "Tu sesión no está activa. Inicia sesión para continuar."
                    : ["ACCOUNT_EXISTS", "ACCOUNT_AMBIGUOUS", "EMAIL_NOT_VERIFIED", "PHONE_NOT_VERIFIED", "EMAIL_CODE_NOT_VERIFIED", "CONSENT_VERSION_MISMATCH", "REGISTRATION_REQUIRED"].includes(code) && detailMessage
                    ? detailMessage
                    : response.status === 403
                        ? "No tienes permiso para realizar esta acción."
                        : detailMessage || "No se pudo completar la solicitud.";
        throw new ApiRequestError(
            message,
            response.status,
            typeof detail === "object" ? { ...detail, code } : { ...data, code },
        );
    }

    return data;
}

function csrf() {
    return document.cookie.split("; ").find((x) => x.startsWith("ef_csrf="))?.split("=")[1] || "";
}

function firebaseError(error, t) {
    const map = {
        "auth/email-already-in-use": t.account.authErrors.emailExists,
        "auth/account-exists-with-different-credential": t.account.authErrors.accountExists || t.account.authErrors.emailExists,
        "ACCOUNT_EXISTS": t.account.authErrors.accountExists || t.account.authErrors.emailExists,
        "ACCOUNT_AMBIGUOUS": t.account.authErrors.accountExists || t.account.authErrors.emailExists,
        "EMAIL_NOT_VERIFIED": t.account.authErrors.emailNotVerified || "Verifica tu correo electrónico antes de continuar.",
        "PHONE_NOT_VERIFIED": t.account.authErrors.phoneNotVerified || "Verifica tu número de teléfono antes de continuar.",
        "auth/invalid-credential": t.account.authErrors.invalidCredential,
        "auth/wrong-password": t.account.authErrors.invalidCredential,
        "auth/user-not-found": t.account.authErrors.invalidCredential,
        "auth/popup-closed-by-user": t.account.authErrors.googleClosed,
        "auth/popup-blocked": t.account.authErrors.popupBlocked,
        "auth/operation-not-allowed": t.account.authErrors.providerDisabled,
        "auth/too-many-requests": t.account.authErrors.tooMany,
        "auth/unauthorized-domain": t.account.authErrors.unauthorizedDomain || "This domain is not authorized in Firebase Authentication.",
        "auth/operation-not-supported-in-this-environment": t.account.authErrors.environment || "Google sign-in is not supported in this browser environment.",
        "auth/invalid-api-key": t.account.authErrors.invalidApiKey || "The Firebase API key is invalid.",
        "auth/network-request-failed": t.account.authErrors.network || "Network error while contacting Firebase.",
        "auth/invalid-phone-number": t.account.authErrors.invalidPhone,
        "auth/quota-exceeded": t.account.authErrors.quota,
        "auth/invalid-verification-code": t.account.authErrors.invalidCode,
        // These two errors are phone-linking errors. The old project text
        // incorrectly described them as Google-linking errors.
        "auth/credential-already-in-use": "Este número de teléfono ya está vinculado a otra cuenta.",
        "auth/provider-already-linked": "Este número de teléfono ya está vinculado a esta cuenta.",
        "auth/requires-recent-login": t.account.authErrors.recentLogin || "Por seguridad, vuelve a iniciar sesión antes de cambiar el acceso de la cuenta.",
        "auth/code-expired": t.account.authErrors.codeExpired || "El código ha expirado. Solicita uno nuevo.",
        "auth/captcha-check-failed": t.account.authErrors.captchaFailed || "No pudimos completar la verificación de seguridad. Inténtalo de nuevo.",
        "auth/missing-phone-number": t.account.authErrors.invalidPhone || "Introduce un número de teléfono válido.",
    };
    return map[error?.code] || (error?.code ? `${t.account.authErrors.generic} (${error.code})` : error?.message || t.account.authErrors.generic);
}

async function exchangeFirebaseSession(firebaseUser, profileName = "", mode = "login") {
    if (!firebaseUser) throw new Error("Authentication was not completed.");
    const idToken = await firebaseUser.getIdToken(true);
    const data = await req("/auth/firebase", {
        method: "POST",
        body: JSON.stringify({
            id_token: idToken,
            profile_name: profileName || "",
            mode,
        }),
    });
    return data.user;
}

async function checkFirebaseRegistration(firebaseUser) {
    if (!firebaseUser) throw new Error("Authentication was not completed.");
    const idToken = await firebaseUser.getIdToken(true);
    return req("/auth/firebase", {
        method: "POST",
        body: JSON.stringify({ id_token: idToken, mode: "check" }),
    });
}

function createRegistrationDraft(firebaseUser) {
    const provider = firebaseUser?.providerData?.[0]?.providerId || "unknown";
    const phone = firebaseUser?.phoneNumber || "";
    let savedName = "";
    try { savedName = sessionStorage.getItem("ecofusion-registration-name") || ""; } catch { /* Best-effort cleanup when browser storage or the SDK is unavailable. */ }
    return {
        id: null,
        name: firebaseUser?.displayName || savedName,
        email: firebaseUser?.email || "",
        phone,
        phoneVerified: Boolean(phone),
        role: "client",
        provider,
        registrationStatus: "registration_required",
        registrationRequired: true,
        registrationDraft: true,
        accountActive: false,
        customerStatus: "",
        profileRequired: true,
    };
}

export function AuthProvider({ children }) {
    const { language, translations: t } = useApp();
    const [user, setUser] = useState(null);
    const [firebaseUser, setFirebaseUser] = useState(null);
    const [loading, setLoading] = useState(true);
    const [authError, setAuthError] = useState("");

    const userRef = useRef(null);
    const sessionOwnedRef = useRef(false);

    useEffect(() => {
        if (auth) auth.languageCode = language;
    }, [language]);

    useEffect(() => {
        userRef.current = user;
    }, [user]);

    const latestTranslations = useRef(t);
    useEffect(() => {
        latestTranslations.current = t;
    }, [t]);

    const recaptchaRef = useRef(null);
    const confirmationRef = useRef(null);
    const phoneVerificationNumberRef = useRef("");
    const exchangePromisesRef = useRef(new Map());
    const googleBusyRef = useRef(false);
    const googleFlowRef = useRef(false);
    const explicitAuthFlowRef = useRef(false);
    const googleAttemptRef = useRef(null);
    const registerGoogleAttemptRef = useRef(null);
    const phoneFlowRef = useRef(false);

    const clearRecaptcha = useCallback(() => {
        try {
            if (recaptchaRef.current) recaptchaRef.current.clear();
        } catch { /* Best-effort cleanup when browser storage or the SDK is unavailable. */ }
        recaptchaRef.current = null;
    }, []);

    const exchangeOnce = useCallback((nextFirebaseUser, profileName = "", mode = "login") => {
        const uid = nextFirebaseUser?.uid;
        if (!uid) return Promise.reject(new Error("Authentication was not completed."));

        const key = `${uid}:${mode}`;
        const existing = exchangePromisesRef.current.get(key);
        if (existing) return existing;

        const promise = exchangeFirebaseSession(nextFirebaseUser, profileName, mode).finally(() => {
            exchangePromisesRef.current.delete(key);
        });
        exchangePromisesRef.current.set(key, promise);
        return promise;
    }, []);

    const activateRegistrationDraft = useCallback((firebaseAccount) => {
        const draft = createRegistrationDraft(firebaseAccount);
        sessionOwnedRef.current = false;
        try { sessionStorage.removeItem(TAB_AUTH_MARKER); } catch { /* Best-effort cleanup when browser storage or the SDK is unavailable. */ }
        setFirebaseUser(firebaseAccount);
        userRef.current = draft;
        setUser(draft);
        setAuthError("");
        return draft;
    }, []);

    const ensureConfigured = () => {
        if (!firebaseConfigured) {
            throw new Error(`Firebase is not configured. Missing: ${missing.join(", ")}`);
        }
    };

    const markTabAuthenticated = useCallback(() => {
        sessionOwnedRef.current = true;
        try {
            sessionStorage.setItem(TAB_AUTH_MARKER, "1");
        } catch { /* Best-effort cleanup when browser storage or the SDK is unavailable. */ }
    }, []);

    const completeGoogleExchange = useCallback(async (firebaseAccount, mode) => {
        let backendUser;
        if (mode === "register") {
            await checkFirebaseRegistration(firebaseAccount);
            backendUser = activateRegistrationDraft(firebaseAccount);
            return backendUser;
        }

        try {
            backendUser = await exchangeOnce(firebaseAccount, "", "login");
        } catch (exchangeError) {
            if (exchangeError?.code !== "REGISTRATION_REQUIRED") throw exchangeError;
            backendUser = activateRegistrationDraft(firebaseAccount);
            return backendUser;
        }

        markTabAuthenticated();
        setFirebaseUser(firebaseAccount);
        userRef.current = backendUser;
        setUser(backendUser);
        setAuthError("");
        return backendUser;
    }, [activateRegistrationDraft, exchangeOnce, markTabAuthenticated]);

    const startGoogleRedirect = useCallback(async (mode) => {
        sessionStorage.setItem("ecofusion-auth-return", window.location.pathname + window.location.search);
        sessionStorage.setItem(GOOGLE_REDIRECT_MODE, mode);
        sessionStorage.setItem(GOOGLE_REDIRECT_PENDING, "1");
        await signInWithRedirect(auth, googleProvider);
        return { redirecting: true };
    }, []);

    useEffect(() => {
        if (!firebaseConfigured || !auth) return undefined;

        let mounted = true;
        let pending = false;
        let mode = "login";
        try {
            pending = sessionStorage.getItem(GOOGLE_REDIRECT_PENDING) === "1";
            mode = sessionStorage.getItem(GOOGLE_REDIRECT_MODE) || "login";
        } catch { /* Best-effort cleanup when browser storage or the SDK is unavailable. */ }
        if (!pending) return undefined;

        googleFlowRef.current = true;
        explicitAuthFlowRef.current = true;

        const restoreGoogleSession = async () => {
            try {
                const credential = await getRedirectResult(auth);
                const firebaseAccount = credential?.user || auth.currentUser;
                if (!firebaseAccount) {
                    throw new Error(latestTranslations.current.account.authErrors.generic);
                }

                await completeGoogleExchange(firebaseAccount, mode);
                if (!mounted) return;
            } catch (error) {
                if (!mounted) return;
                await signOut(auth).catch(() => undefined);
                sessionOwnedRef.current = false;
                setFirebaseUser(null);
                userRef.current = null;
                setUser(null);
                setAuthError(
                    error?.code === "ACCOUNT_EXISTS"
                        ? latestTranslations.current.account.authErrors.accountExists
                        : firebaseError(error, latestTranslations.current),
                );
            } finally {
                try {
                    sessionStorage.removeItem(GOOGLE_REDIRECT_PENDING);
                    sessionStorage.removeItem(GOOGLE_REDIRECT_MODE);
                } catch { /* Best-effort cleanup when browser storage or the SDK is unavailable. */ }
                googleFlowRef.current = false;
                explicitAuthFlowRef.current = false;
                if (mounted) setLoading(false);
            }
        };

        restoreGoogleSession();
        return () => { mounted = false; };
    }, [completeGoogleExchange]);

    useEffect(() => {
        if (!firebaseConfigured || !auth) {
            // The standalone administrator session is server-owned and does not require Firebase.
            let mounted = true;
            const restoreAdminSession = async () => {
                try {
                    const server = await req("/auth/me");
                    if (mounted && server?.authenticated && server.user?.role === "admin") {
                        userRef.current = server.user;
                        setUser(server.user);
                        markTabAuthenticated();
                    }
                } catch {
                    // A missing or expired admin session simply leaves the portal at its login screen.
                } finally {
                    if (mounted) setLoading(false);
                }
            };
            restoreAdminSession();
            return () => { mounted = false; };
        }

        let mounted = true;

        const finish = async (nextFirebaseUser) => {
            if (!mounted) return;

            // Explicit login/register/phone flows own their state transition.
            // Firebase may emit intermediate auth events while those operations settle.
            let googleRedirectPending = false;
            try {
                googleRedirectPending = sessionStorage.getItem(GOOGLE_REDIRECT_PENDING) === "1";
            } catch { /* Best-effort cleanup when browser storage or the SDK is unavailable. */ }
            if (googleRedirectPending) {
                if (nextFirebaseUser) setFirebaseUser(nextFirebaseUser);
                return;
            }
            if (explicitAuthFlowRef.current || googleFlowRef.current || phoneFlowRef.current) {
                if (nextFirebaseUser) setFirebaseUser(nextFirebaseUser);
                setLoading(false);
                return;
            }

            // EcoFusion's backend session is the source of truth for whether the
            // account is signed in. On a page reload, Firebase and React state may
            // briefly be empty even though the HTTP-only ef_session cookie is still
            // valid. Restore that session instead of logging the user out.
            try {
                const server = await req("/auth/me");
                if (mounted && server?.authenticated && server.user) {
                    if (nextFirebaseUser) setFirebaseUser(nextFirebaseUser);
                    userRef.current = server.user;
                    setUser(server.user);
                    markTabAuthenticated();
                    setLoading(false);
                    return;
                }
            } catch { /* Best-effort cleanup when browser storage or the SDK is unavailable. */ }

            // There is no active EcoFusion session. If Firebase also has no user,
            // this is a genuine signed-out state. Do not call /auth/logout here:
            // refreshing the page must never revoke a valid session.
            if (!nextFirebaseUser) {
                userRef.current = null;
                setUser(null);
                setFirebaseUser(null);
                setLoading(false);
                return;
            }

            // Firebase still has a user but EcoFusion does not have a live server
            // session (for example, an expired/revoked cookie). Exchange the Firebase
            // ID token once to establish a fresh EcoFusion session.
            setFirebaseUser(nextFirebaseUser);
            try {
                const backendUser = await exchangeOnce(nextFirebaseUser);
                if (mounted) {
                    markTabAuthenticated();
                    userRef.current = backendUser;
                    setUser(backendUser);
                }
            } catch (error) {
                if (mounted) {
                    if (error?.code === "REGISTRATION_REQUIRED" && nextFirebaseUser) {
                        activateRegistrationDraft(nextFirebaseUser);
                    } else {
                        userRef.current = null;
                        setUser(null);
                        setAuthError(firebaseError(error, latestTranslations.current));
                    }
                }
            } finally {
                if (mounted) setLoading(false);
            }
        };

        const unsubscribe = onAuthStateChanged(auth, finish);
        return () => {
            mounted = false;
            unsubscribe();
        };
    }, [activateRegistrationDraft, exchangeOnce, markTabAuthenticated]);

    const login = useCallback(async (email, password) => {
        ensureConfigured();
        setAuthError("");
        explicitAuthFlowRef.current = true;

        try {
            const credential = await signInWithEmailAndPassword(auth, email.trim(), password);
            if (!credential.user.emailVerified) {
                await signOut(auth);
                throw new Error("Please verify your email before signing in.");
            }

            const backendUser = await exchangeOnce(credential.user);
            markTabAuthenticated();
            userRef.current = backendUser;
            setUser(backendUser);
            return backendUser;
        } catch (error) {
            if (error?.code === "REGISTRATION_REQUIRED" && auth?.currentUser) {
                const draft = activateRegistrationDraft(auth.currentUser);
                return {
                    registrationRequired: true,
                    email: draft.email || email.trim(),
                    user: draft,
                };
            }

            // Firebase's user-not-found case means no provisional identity exists.
            // Send the visitor to the registration form without creating any record.
            if (error?.code === "auth/user-not-found" || error?.code === "auth/account-not-found") {
                await signOut(auth).catch(() => undefined);
                setFirebaseUser(null);
                userRef.current = null;
                setUser(null);
                return {
                    registrationRequired: true,
                    email: email.trim(),
                };
            }
            throw new Error(firebaseError(error, latestTranslations.current), { cause: error });
        } finally {
            explicitAuthFlowRef.current = false;
        }
    }, [activateRegistrationDraft, exchangeOnce, markTabAuthenticated]);

    const register = useCallback(async (name, email, password) => {
        ensureConfigured();
        setAuthError("");
        explicitAuthFlowRef.current = true;

        const saveRegistrationDraftDetails = () => {
            try {
                sessionStorage.setItem("ecofusion-registration-name", name.trim());
                sessionStorage.setItem("ecofusion-registration-email", email.trim());
            } catch { /* Best-effort cleanup when browser storage or the SDK is unavailable. */ }
        };

        try {
            let firebaseAccount;
            let resumed = false;
            try {
                const credential = await createUserWithEmailAndPassword(auth, email.trim(), password);
                firebaseAccount = credential.user;
            } catch (creationError) {
                if (creationError?.code !== "auth/email-already-in-use") throw creationError;
                try {
                    // An abandoned Firebase-only identity is not yet a FRANKEY
                    // customer. Let its owner resume onboarding with the password.
                    const existing = await signInWithEmailAndPassword(auth, email.trim(), password);
                    firebaseAccount = existing.user;
                    resumed = true;
                } catch (signInError) {
                    if (["auth/invalid-credential", "auth/wrong-password", "auth/user-not-found"].includes(signInError?.code)) {
                        const duplicate = new Error("ACCOUNT_EXISTS");
                        duplicate.code = "ACCOUNT_EXISTS";
                        throw duplicate;
                    }
                    throw signInError;
                }
            }

            saveRegistrationDraftDetails();

            // The FRANKEY email OTP is sent in the next onboarding step.
            // Firebase remains authenticated so the verified six-digit challenge
            // can be tied to this exact UID before the customer record is created.
            const draft = await completeGoogleExchange(firebaseAccount, "register");
            return {
                registrationRequired: true,
                registrationResumed: resumed,
                user: draft,
            };
        } catch (error) {
            if (["ACCOUNT_EXISTS", "ACCOUNT_AMBIGUOUS"].includes(error?.code)) {
                const duplicate = new Error(firebaseError(error, latestTranslations.current), { cause: error });
                duplicate.code = "ACCOUNT_EXISTS";
                throw duplicate;
            }
            throw new Error(firebaseError(error, latestTranslations.current), { cause: error });
        } finally {
            explicitAuthFlowRef.current = false;
        }
    }, [completeGoogleExchange]);

    const loginGoogle = useCallback(async () => {
        ensureConfigured();
        if (googleAttemptRef.current) return googleAttemptRef.current;

        googleBusyRef.current = true;
        googleFlowRef.current = true;
        explicitAuthFlowRef.current = true;
        setAuthError("");

        const attempt = (async () => {
            try {
                try {
                    const credential = await signInWithPopup(auth, googleProvider);
                    return await completeGoogleExchange(credential.user, "login");
                } catch (error) {
                    const popupUnavailable = ["auth/popup-blocked", "auth/operation-not-supported-in-this-environment", "auth/web-storage-unsupported"].includes(error?.code);
                    if (!popupUnavailable) throw error;
                    return await startGoogleRedirect("login");
                }
            } catch (error) {
                googleFlowRef.current = false;
                explicitAuthFlowRef.current = false;
                throw new Error(firebaseError(error, latestTranslations.current), { cause: error });
            } finally {
                googleBusyRef.current = false;
                googleAttemptRef.current = null;
            }
        })();

        googleAttemptRef.current = attempt;
        return attempt;
    }, [completeGoogleExchange, startGoogleRedirect]);

    const registerGoogle = useCallback(async () => {
        ensureConfigured();
        if (registerGoogleAttemptRef.current) return registerGoogleAttemptRef.current;

        setAuthError("");
        explicitAuthFlowRef.current = true;
        googleFlowRef.current = true;

        const attempt = (async () => {
            try {
                await signOut(auth).catch(() => undefined);
                sessionOwnedRef.current = false;
                try { sessionStorage.removeItem(TAB_AUTH_MARKER); } catch { /* Best-effort cleanup when browser storage or the SDK is unavailable. */ }
                userRef.current = null;
                setUser(null);
                setFirebaseUser(null);

                try {
                    const credential = await signInWithPopup(auth, googleProvider);
                    const backendUser = await completeGoogleExchange(credential.user, "register");
                    return { user: backendUser };
                } catch (error) {
                    const popupUnavailable = ["auth/popup-blocked", "auth/operation-not-supported-in-this-environment", "auth/web-storage-unsupported"].includes(error?.code);
                    if (!popupUnavailable) throw error;
                    return await startGoogleRedirect("register");
                }
            } catch (error) {
                await signOut(auth).catch(() => undefined);
                setFirebaseUser(null);
                userRef.current = null;
                setUser(null);
                googleFlowRef.current = false;
                explicitAuthFlowRef.current = false;
                const wrapped = new Error(firebaseError(error, latestTranslations.current), { cause: error });
                if (["ACCOUNT_EXISTS", "ACCOUNT_AMBIGUOUS"].includes(error?.code)) wrapped.code = "ACCOUNT_EXISTS";
                throw wrapped;
            } finally {
                registerGoogleAttemptRef.current = null;
            }
        })();

        registerGoogleAttemptRef.current = attempt;
        return attempt;
    }, [completeGoogleExchange, startGoogleRedirect]);

    const linkGoogle = useCallback(async () => {
        ensureConfigured();
        const current = auth?.currentUser;
        if (!current) throw new Error("Sign in before linking Google.");
        if (current.providerData.some((item) => item.providerId === "google.com")) return current;

        try {
            const result = await linkWithPopup(current, googleProvider);
            const backendUser = await exchangeOnce(result.user);
            setFirebaseUser(result.user);
            setUser(backendUser);
            return result.user;
        } catch (error) {
            throw new Error(firebaseError(error, latestTranslations.current), { cause: error });
        }
    }, [exchangeOnce]);

    const startPhoneSignIn = useCallback(async (phoneNumber, containerId = "recaptcha-container") => {
        ensureConfigured();
        if (phoneFlowRef.current) throw new Error("La verificación telefónica ya está en curso.");

        phoneFlowRef.current = true;
        explicitAuthFlowRef.current = true;

        try {
            const container = document.getElementById(containerId);
            if (!container) throw new Error("No se encontró el contenedor de verificación telefónica.");

            clearRecaptcha();
            confirmationRef.current = null;

            recaptchaRef.current = new RecaptchaVerifier(auth, containerId, {
                size: "normal",
                callback: () => {},
                "expired-callback": () => {},
            });

            await recaptchaRef.current.render();
            confirmationRef.current = await signInWithPhoneNumber(
                auth,
                phoneNumber.trim(),
                recaptchaRef.current,
            );
            return true;
        } catch (error) {
            clearRecaptcha();
            confirmationRef.current = null;
            throw new Error(firebaseError(error, latestTranslations.current), { cause: error });
        } finally {
            phoneFlowRef.current = false;
            explicitAuthFlowRef.current = false;
        }
    }, [clearRecaptcha]);

    const startPhoneVerification = useCallback(async (phoneNumber, containerId = "recaptcha-container") => {
        ensureConfigured();
        const current = auth?.currentUser;
        if (!current) throw new Error("Authentication was not completed.");
        if (phoneFlowRef.current) throw new Error("La verificación telefónica ya está en curso.");

        phoneFlowRef.current = true;
        explicitAuthFlowRef.current = true;
        phoneVerificationNumberRef.current = phoneNumber.trim();

        try {
            const container = document.getElementById(containerId);
            if (!container) throw new Error("No se encontró el contenedor de verificación telefónica.");

            clearRecaptcha();
            confirmationRef.current = null;

            recaptchaRef.current = new RecaptchaVerifier(auth, containerId, {
                size: "normal",
                callback: () => {},
                "expired-callback": () => {},
            });

            let sendTimeout;
            try {
                const sendOperation = (async () => {
                    await recaptchaRef.current.render();
                    return linkWithPhoneNumber(
                        current,
                        phoneNumber.trim(),
                        recaptchaRef.current,
                    );
                })();
                const timeoutOperation = new Promise((_, reject) => {
                    sendTimeout = window.setTimeout(
                        () => reject(new Error("El envío del SMS está tardando demasiado. Revisa tu conexión e inténtalo otra vez.")),
                        30000,
                    );
                });
                confirmationRef.current = await Promise.race([sendOperation, timeoutOperation]);
            } finally {
                if (sendTimeout) window.clearTimeout(sendTimeout);
            }
            return true;
        } catch (error) {
            clearRecaptcha();
            confirmationRef.current = null;
            throw new Error(firebaseError(error, latestTranslations.current), { cause: error });
        } finally {
            phoneFlowRef.current = false;
            explicitAuthFlowRef.current = false;
        }
    }, [clearRecaptcha]);

    const confirmPhoneVerification = useCallback(async (code) => {
        if (!confirmationRef.current) throw new Error("Request an SMS code first.");

        explicitAuthFlowRef.current = true;
        phoneFlowRef.current = true;

        const confirmation = confirmationRef.current;
        const requestedPhone = phoneVerificationNumberRef.current;

        const syncVerifiedPhone = async (firebaseUser) => {
            await firebaseUser.getIdToken(true);

            if (userRef.current?.registrationDraft) {
                const draft = {
                    ...userRef.current,
                    phone: firebaseUser.phoneNumber || requestedPhone,
                    phoneVerified: true,
                    contactVerified: true,
                    contactVerificationMethod: "phone",
                };
                setFirebaseUser(firebaseUser);
                userRef.current = draft;
                setUser(draft);
                confirmationRef.current = null;
                phoneVerificationNumberRef.current = "";
                clearRecaptcha();
                return draft;
            }

            const data = await req("/auth/phone/verify", {
                method: "POST",
                headers: { "X-CSRF-Token": csrf() },
                body: JSON.stringify({ id_token: await firebaseUser.getIdToken(true) }),
            });
            markTabAuthenticated();
            setFirebaseUser(firebaseUser);
            userRef.current = data.user;
            setUser(data.user);
            confirmationRef.current = null;
            phoneVerificationNumberRef.current = "";
            clearRecaptcha();
            return data.user;
        };

        try {
            const credential = await confirmation.confirm(code.trim());
            return await syncVerifiedPhone(credential.user);
        } catch (error) {
            // Firebase can report provider-already-linked after the SMS code
            // has successfully established the phone credential. If the phone
            // now belongs to this same Firebase user, sync the verified state
            // with EcoFusion instead of incorrectly showing a Google error.
            if (error?.code === "auth/provider-already-linked" && auth?.currentUser) {
                try {
                    await auth.currentUser.reload();
                    const currentPhone = auth.currentUser.phoneNumber?.replace(/\D/g, "") || "";
                    const requestedDigits = requestedPhone.replace(/\D/g, "");

                    if (currentPhone && requestedDigits && currentPhone === requestedDigits) {
                        return await syncVerifiedPhone(auth.currentUser);
                    }
                } catch (syncError) {
                    throw new Error(
                        syncError instanceof ApiRequestError
                            ? syncError.message
                            : firebaseError(syncError, latestTranslations.current),
                        { cause: syncError },
                    );
                }
            }

            throw new Error(
                error instanceof ApiRequestError
                    ? error.message
                    : firebaseError(error, latestTranslations.current),
                { cause: error },
            );
        } finally {
            phoneFlowRef.current = false;
            explicitAuthFlowRef.current = false;
        }
    }, [clearRecaptcha, markTabAuthenticated]);

    const confirmPhoneCode = useCallback(async (code, profileName = "", mode = "login") => {
        if (!confirmationRef.current) throw new Error("Request an SMS code first.");

        explicitAuthFlowRef.current = true;

        try {
            const credential = await confirmationRef.current.confirm(code.trim());
            let backendUser;

            if (mode === "register") {
                await checkFirebaseRegistration(credential.user);
                if (profileName.trim()) {
                    try { sessionStorage.setItem("ecofusion-registration-name", profileName.trim()); } catch { /* Best-effort cleanup when browser storage or the SDK is unavailable. */ }
                }
                backendUser = activateRegistrationDraft(credential.user);
            } else {
                try {
                    backendUser = await exchangeOnce(credential.user, profileName, "login");
                } catch (error) {
                    if (error?.code !== "REGISTRATION_REQUIRED") throw error;
                    backendUser = activateRegistrationDraft(credential.user);
                    return {
                        registrationRequired: true,
                        email: backendUser.email || "",
                        user: backendUser,
                    };
                }
                markTabAuthenticated();
                setFirebaseUser(credential.user);
                userRef.current = backendUser;
                setUser(backendUser);
            }

            confirmationRef.current = null;
            phoneVerificationNumberRef.current = "";
            clearRecaptcha();
            return backendUser;
        } catch (error) {
            if (mode === "register" && error?.code === "ACCOUNT_EXISTS") {
                await signOut(auth).catch(() => undefined);
                setFirebaseUser(null);
                userRef.current = null;
                setUser(null);
            }
            const wrapped = new Error(firebaseError(error, latestTranslations.current), { cause: error });
            if (mode === "register" && ["ACCOUNT_EXISTS", "ACCOUNT_AMBIGUOUS"].includes(error?.code)) wrapped.code = "ACCOUNT_EXISTS";
            throw wrapped;
        } finally {
            explicitAuthFlowRef.current = false;
        }
    }, [activateRegistrationDraft, clearRecaptcha, exchangeOnce, markTabAuthenticated]);

    
    const startEmailRegistrationVerification = useCallback(async () => {
        const current = auth?.currentUser || firebaseUser;
        if (!current) throw new Error("Inicia sesión de nuevo para verificar tu correo.");
        if (current.emailVerified) return { mode: "firebase-link", alreadyVerified: true };
        const idToken = await current.getIdToken(true);
        try {
            const result = await req("/auth/registration/email-code", {
                method: "POST",
                body: JSON.stringify({ id_token: idToken }),
            });
            return { ...result, mode: "code" };
        } catch (error) {
            // Sender/Resend remains the preferred six-digit code channel.
            // If it is not configured, Firebase sends its own verified action link.
            if (!["EMAIL_PROVIDER_NOT_CONFIGURED", "EMAIL_DELIVERY_FAILED"].includes(error?.code)) throw error;
            await sendEmailVerification(current, {
                url: `${window.location.origin}/complete-account?emailVerified=1`,
                handleCodeInApp: false,
            });
            return { mode: "firebase-link", alreadyVerified: false };
        }
    }, [firebaseUser]);

    const confirmEmailRegistrationVerification = useCallback(async (code, mode = "code") => {
        const current = auth?.currentUser || firebaseUser;
        if (!current) throw new Error("Inicia sesión de nuevo para verificar tu correo.");
        if (mode === "firebase-link") {
            await reload(current);
            if (!current.emailVerified) {
                throw new Error("Aún no vemos la verificación de Firebase. Abre el enlace del correo en este mismo navegador y vuelve a pulsar «Ya verifiqué mi correo».");
            }
            await current.getIdToken(true);
        } else {
            const cleanCode = String(code || "").trim();
            if (!/^[0-9]{6}$/.test(cleanCode)) {
                throw new Error("Introduce el código de seis dígitos que enviamos a tu correo.");
            }
            const idToken = await current.getIdToken(true);
            await req("/auth/registration/email-code/verify", {
                method: "POST",
                body: JSON.stringify({ id_token: idToken, code: cleanCode }),
            });
        }

        if (userRef.current?.registrationDraft) {
            const draft = {
                ...userRef.current,
                emailVerified: true,
                contactVerified: true,
                contactVerificationMethod: "email",
            };
            setFirebaseUser(current);
            userRef.current = draft;
            setUser(draft);
            return draft;
        }

        const data = await req("/auth/me");
        if (data?.authenticated && data.user) {
            sessionOwnedRef.current = true;
            userRef.current = {
                ...data.user,
                contactVerified: true,
                contactVerificationMethod: "email",
            };
            setFirebaseUser(current);
            setUser(userRef.current);
            return userRef.current;
        }
        return null;
    }, [firebaseUser]);

    const requestPasswordReset = useCallback(async (email) => {
        ensureConfigured();
        const address = String(email || "").trim();
        if (!address) throw new Error("Escribe primero el correo de tu cuenta.");
        try {
            await sendPasswordResetEmail(auth, address, { url: `${window.location.origin}/sign-in` });
            return true;
        } catch (error) {
            if (error?.code === "auth/user-not-found") return true;
            throw new Error(firebaseError(error, latestTranslations.current), { cause: error });
        }
    }, []);

    const completeRegistration = useCallback(async ({
        profileName,
        phone,
        dateOfBirth,
        verificationMethod = "phone",
        privacyVersion,
        termsVersion,
        marketingOptIn = false,
    }) => {
        const firebaseAccount = auth?.currentUser || firebaseUser;
        if (!firebaseAccount) throw new Error("Inicia sesión de nuevo para completar el registro.");
        const idToken = await firebaseAccount.getIdToken(true);
        const data = await req("/auth/registration/complete", {
            method: "POST",
            body: JSON.stringify({
                id_token: idToken,
                profile_name: profileName,
                phone,
                date_of_birth: dateOfBirth,
                verification_method: verificationMethod,
                privacy_version: privacyVersion,
                terms_version: termsVersion,
                marketing_opt_in: Boolean(marketingOptIn),
            }),
        });
        const completedUser = data.user;
        try {
            sessionStorage.removeItem("ecofusion-registration-name");
            sessionStorage.removeItem("ecofusion-registration-email");
            sessionStorage.removeItem("ecofusion-registration-notice");
        } catch { /* Best-effort cleanup when browser storage or the SDK is unavailable. */ }
        markTabAuthenticated();
        setFirebaseUser(firebaseAccount);
        userRef.current = completedUser;
        setUser(completedUser);
        setAuthError("");
        return completedUser;
    }, [firebaseUser, markTabAuthenticated]);

    const refreshSession = useCallback(async () => {
        try {
            const data = await req("/auth/me");
            if (data?.authenticated && data.user) {
                sessionOwnedRef.current = true;
                userRef.current = data.user;
                setUser(data.user);
                return data.user;
            }
            return userRef.current || null;
        } catch {
            return userRef.current || null;
        }
    }, []);

    const logout = useCallback(async () => {
        try {
            await req("/auth/logout", {
                method: "POST",
                headers: { "X-CSRF-Token": csrf() },
            }).catch(() => undefined);

            if (auth) await signOut(auth);
        } finally {
            sessionOwnedRef.current = false;
            try {
                sessionStorage.removeItem(TAB_AUTH_MARKER);
                sessionStorage.removeItem("ecofusion-registration-name");
            } catch { /* Best-effort cleanup when browser storage or the SDK is unavailable. */ }
            userRef.current = null;
            setUser(null);
            setFirebaseUser(null);
            confirmationRef.current = null;
            phoneVerificationNumberRef.current = "";
            clearRecaptcha();
        }
    }, [clearRecaptcha]);

    const discardPendingRegistration = useCallback(async () => {
        // Only an unfinished onboarding identity is eligible for deletion.
        // Completed customer accounts and administrator credentials are never touched.
        if (!user?.registrationRequired) {
            throw new Error("Solo se pueden eliminar registros que todavía no han completado el alta.");
        }

        const provisionalIdentity = firebaseUser || auth?.currentUser || null;
        if (provisionalIdentity) {
            await deleteUser(provisionalIdentity);
        }

        await logout();
        try {
            sessionStorage.removeItem("ecofusion-registration-email");
            sessionStorage.removeItem("ecofusion-registration-notice");
            sessionStorage.removeItem("ecofusion-registration-name");
        } catch { /* Best-effort cleanup in restricted browser contexts. */ }

        return { deleted: Boolean(provisionalIdentity) };
    }, [user?.registrationRequired, firebaseUser, logout]);

    const onboarding = Boolean(user?.role === "client" && user?.registrationRequired);

    const value = useMemo(() => ({
        user,
        onboarding,
        firebaseUser,
        loading,
        authError,
        firebaseConfigured,
        login,
        register,
        loginGoogle,
        registerGoogle,
        linkGoogle,
        startPhoneSignIn,
        confirmPhoneCode,
        startPhoneVerification,
        confirmPhoneVerification,
        startEmailRegistrationVerification,
        confirmEmailRegistrationVerification,
        requestPasswordReset,
        completeRegistration,
        refreshSession,
        logout,
        discardPendingRegistration,
    }), [
        user,
        onboarding,
        firebaseUser,
        loading,
        authError,
        login,
        register,
        loginGoogle,
        registerGoogle,
        linkGoogle,
        startPhoneSignIn,
        confirmPhoneCode,
        startPhoneVerification,
        confirmPhoneVerification,
        startEmailRegistrationVerification,
        confirmEmailRegistrationVerification,
        requestPasswordReset,
        completeRegistration,
        refreshSession,
        logout,
        discardPendingRegistration,
    ]);

    return (
        <AuthContext.Provider value={value}>
            {children}
        </AuthContext.Provider>
    );
}

export function useAuth() {
    const context = useContext(AuthContext);
    if (!context) throw new Error("useAuth must be used inside AuthProvider");
    return context;
}
