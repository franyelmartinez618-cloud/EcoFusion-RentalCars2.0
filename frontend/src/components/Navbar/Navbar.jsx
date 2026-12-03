import { useEffect, useRef, useState } from "react";
import { useApp } from "../../context/AppContext";
import { useAuth } from "../../context/AuthContext";
import { navigate, Link, useLocation } from "../../utils/router";
import NotificationBell from "../NotificationBell/NotificationBell";
import "./Navbar.css";

function Avatar({ user, mobile = false }) {
    const [failed, setFailed] = useState(false);
    const initials = (user?.name || "US")
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((x) => x[0])
        .join("")
        .toUpperCase() || "US";

    const className = mobile
        ? "navbar__avatar navbar__avatar--mobile"
        : "navbar__avatar";

    if (user?.photoURL && !failed) {
        return (
            <img
                className={className}
                src={user.photoURL}
                alt=""
                referrerPolicy="no-referrer"
                onError={() => setFailed(true)}
            />
        );
    }

    return <span className={className}>{initials}</span>;
}

export default function Navbar() {
    const { theme, language, toggleTheme, toggleLanguage, translations: t } = useApp();
    const { user, firebaseUser, logout } = useAuth();
    const [menuOpen, setMenuOpen] = useState(false);
    const [accountMenuOpen, setAccountMenuOpen] = useState(false);
    const accountMenuRef = useRef(null);
    const [scrolled, setScrolled] = useState(false);
    const path = useLocation();
    const closeMenu = () => setMenuOpen(false);
    const closeAccountMenu = () => setAccountMenuOpen(false);

    const onboarding = Boolean(user?.role === "client" && user?.registrationRequired);
    const avatarUser = user && !onboarding
        ? { ...user, photoURL: firebaseUser?.photoURL || "" }
        : null;

    const handleLogout = async () => {
        closeMenu();
        closeAccountMenu();
        await logout();
        navigate("/");
    };

    useEffect(() => {
        const fn = () => setScrolled(window.scrollY > 18);
        fn();
        window.addEventListener("scroll", fn, { passive: true });
        return () => window.removeEventListener("scroll", fn);
    }, []);
    useEffect(() => {
        const closeMenusOnNavigation = () => {
            setAccountMenuOpen(false);
            setMenuOpen(false);
        };
        window.addEventListener("popstate", closeMenusOnNavigation);
        return () => window.removeEventListener("popstate", closeMenusOnNavigation);
    }, []);

    useEffect(() => {
        if (!accountMenuOpen) return undefined;

        const handleOutsideClick = (event) => {
            if (!accountMenuRef.current?.contains(event.target)) {
                setAccountMenuOpen(false);
            }
        };
        const handleEscape = (event) => {
            if (event.key === "Escape") setAccountMenuOpen(false);
        };

        document.addEventListener("pointerdown", handleOutsideClick);
        window.addEventListener("keydown", handleEscape);
        return () => {
            document.removeEventListener("pointerdown", handleOutsideClick);
            window.removeEventListener("keydown", handleEscape);
        };
    }, [accountMenuOpen]);

    const links = [
        ["/", t.nav.home],
        ["/vehicles", t.nav.vehicles],
        ["/about", t.nav.about],
        ["/contact", t.nav.contact],
    ];

    return (
        <header className={`navbar ${scrolled ? "navbar--scrolled" : ""}`}>
            <div className="container navbar__container">
                <Link to="/" className="navbar__brand" onClick={closeMenu} aria-label="Frankey RentalsCars">
                    <img
                        src="/frankey-selected-logo.webp?v=3"
                        alt="Frankey RentalsCars"
                        className="navbar__logo-image navbar__logo-image--full"
                        width={900}
                        height={180}
                        decoding="async"
                    />
                </Link>

                <button type="button" className="navbar__mobile-toggle" onClick={() => setMenuOpen((value) => !value)} aria-label={t.common.menu} aria-expanded={menuOpen}>
                    <span /><span /><span />
                </button>

                <nav className={`navbar__nav ${menuOpen ? "navbar__nav--open" : ""}`}>
                    {links.map(([to, label]) => (
                        <Link key={to} to={to} className={path === to ? "is-active" : ""} onClick={closeMenu}>{label}</Link>
                    ))}

                    {!user ? (
                        <>
                            <Link to="/sign-in" className={path === "/sign-in" ? "is-active" : ""} onClick={closeMenu}>{t.nav.signIn}</Link>
                            <Link to="/register" className={path === "/register" ? "is-active" : ""} onClick={closeMenu}>{t.nav.register}</Link>
                        </>
                    ) : (
                        <>
                            <Link to="/account" className={`navbar__mobile-account ${path === "/account" ? "is-active" : ""}`} onClick={closeMenu}>
                                <Avatar user={avatarUser} mobile /><span>{t.nav.myAccount}</span><span aria-hidden="true">→</span>
                            </Link>
                            <div className="navbar__mobile-account-shortcuts">
                                <Link to="/account?tab=reservations" onClick={closeMenu}>{t.accountPage.reservations}</Link>
                                <Link to="/account?tab=payments" onClick={closeMenu}>{t.accountPage.payments}</Link>
                                <Link to="/account?tab=identity" onClick={closeMenu}>{t.identity.title}</Link>
                                <Link to="/account?tab=notifications" onClick={closeMenu}>{language === "es" ? "Notificaciones" : "Notifications"}</Link>
                            </div>
                            {onboarding && <Link to="/complete-account" className="navbar__mobile-account" onClick={closeMenu}><span>{t.nav.completeRegistration}</span><span aria-hidden="true">→</span></Link>}
                            <button type="button" className="navbar__mobile-logout" onClick={handleLogout}>{t.common.signOut}<span aria-hidden="true">↗</span></button>
                        </>
                    )}

                    <div className="navbar__mobile-controls">
                        <button type="button" className="navbar__control" onClick={toggleLanguage}>{language === "en" ? "ES" : "EN"}</button>
                        <button type="button" className="navbar__control navbar__theme" onClick={toggleTheme} aria-label={t.common.changeTheme}>{theme === "light" ? "☾" : "☀"}</button>
                    </div>
                </nav>

                <div className="navbar__actions">
                    <div className="navbar__actions-cluster">
                        {onboarding && (
                            <Link to="/complete-account" className={`navbar__book is-active`} onClick={closeMenu}>
                                <span className="navbar__book-label">{t.nav.completeRegistration}</span>
                                <span aria-hidden="true">→</span>
                            </Link>
                        )}
                        {!onboarding && (
                            <Link to="/book" className={`navbar__book ${path === "/book" ? "is-active" : ""}`} onClick={closeMenu}>
                                <span className="navbar__book-label">{t.nav.reservations}</span>
                                <span aria-hidden="true">→</span>
                            </Link>
                        )}

                        <div className="navbar__account-links">
                            {user?.role === "client" && <NotificationBell language={language} compact />}
                            {!user ? (
                                <div className="navbar__guest-links">
                                    <Link to="/sign-in" className={path === "/sign-in" ? "is-active" : ""} onClick={closeMenu}>{t.nav.signIn}</Link>
                                    <Link to="/register" className={path === "/register" ? "is-active" : ""} onClick={closeMenu}>{t.nav.register}</Link>
                                </div>
                            ) : (
                                <div className="navbar__account-menu" ref={accountMenuRef}>
                                    <button
                                        type="button"
                                        className={`navbar__account-trigger ${path === "/account" ? "is-active" : ""}`}
                                        aria-haspopup="menu"
                                        aria-expanded={accountMenuOpen}
                                        onClick={() => setAccountMenuOpen((open) => !open)}
                                    >
                                        <Avatar user={avatarUser} />
                                        <span className="navbar__account-trigger-name">{user.name || t.nav.myAccount}</span>
                                        <span className="navbar__account-chevron" aria-hidden="true">{accountMenuOpen ? "⌃" : "⌄"}</span>
                                    </button>
                                    {accountMenuOpen && (
                                        <div className="navbar__account-dropdown" role="menu" aria-label={t.nav.myAccount}>
                                            <div className="navbar__account-dropdown-head">
                                                <Avatar user={avatarUser} />
                                                <div>
                                                    <strong>{user.name || t.nav.myAccount}</strong>
                                                    <small>{user.email || user.phone || ""}</small>
                                                </div>
                                            </div>
                                            <div className="navbar__account-dropdown-links">
                                                <Link to="/account" role="menuitem" onClick={closeAccountMenu}>{t.nav.myAccount}</Link>
                                                <Link to="/account?tab=reservations" role="menuitem" onClick={closeAccountMenu}>{t.accountPage.reservations}</Link>
                                                <Link to="/account?tab=payments" role="menuitem" onClick={closeAccountMenu}>{t.accountPage.payments}</Link>
                                                <Link to="/account?tab=identity" role="menuitem" onClick={closeAccountMenu}>{t.identity.title}</Link>
                                                <Link to="/account?tab=notifications" role="menuitem" onClick={closeAccountMenu}>{language === "es" ? "Notificaciones" : "Notifications"}</Link>
                                                {onboarding && <Link to="/complete-account" role="menuitem" onClick={closeAccountMenu}>{t.nav.completeRegistration}</Link>}
                                            </div>
                                            <button type="button" className="navbar__account-dropdown-logout" role="menuitem" onClick={handleLogout}>{t.common.signOut}<span aria-hidden="true">↗</span></button>
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    </div>

                    <div className="navbar__desktop-controls">
                        <button type="button" className="navbar__control" onClick={toggleLanguage} aria-label={t.common.changeLanguage}>{language === "en" ? "ES" : "EN"}</button>
                        <button type="button" className="navbar__control navbar__theme" onClick={toggleTheme} aria-label={t.common.changeTheme}>{theme === "light" ? "☾" : "☀"}</button>
                    </div>
                </div>
            </div>
        </header>
    );
}
