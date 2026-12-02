import { useEffect, useState } from "react";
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
    const [scrolled, setScrolled] = useState(false);
    const path = useLocation();
    const closeMenu = () => setMenuOpen(false);

    const onboarding = Boolean(user?.role === "client" && user?.registrationRequired);
    const avatarUser = user && !onboarding
        ? { ...user, photoURL: firebaseUser?.photoURL || "" }
        : null;

    const handleLogout = async () => {
        closeMenu();
        await logout();
        navigate("/");
    };

    useEffect(() => {
        const fn = () => setScrolled(window.scrollY > 18);
        fn();
        window.addEventListener("scroll", fn, { passive: true });
        return () => window.removeEventListener("scroll", fn);
    }, []);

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
                        src={theme === "dark" ? "/frankey-rentals-logo-inverse.svg?v=2" : "/frankey-rentalscars-logo.svg?v=2"}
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
                            {onboarding && <Link to="/complete-account" className="navbar__mobile-account" onClick={closeMenu}><span>{t.nav.completeRegistration}</span><span aria-hidden="true">→</span></Link>}
                            <button type="button" className="navbar__mobile-logout" onClick={handleLogout}>{t.common.signOut}<span aria-hidden="true">↗</span></button>
                        </>
                    )}

                    {user?.role === "client" && <div className="navbar__mobile-notifications"><NotificationBell language={language} /></div>}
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
                                <>
                                    <Link to="/account" className={`navbar__account-name ${path === "/account" ? "is-active" : ""}`} onClick={closeMenu}>
                                        <Avatar user={avatarUser} /><span>{user.name || t.nav.myAccount}</span>
                                    </Link>
                                    {onboarding && <Link to="/complete-account" className="navbar__account-setup-link" onClick={closeMenu}>{t.nav.completeRegistration}</Link>}
                                    <button type="button" className="navbar__signout-icon" onClick={handleLogout} aria-label={t.common.signOut}>↗</button>
                                </>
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
