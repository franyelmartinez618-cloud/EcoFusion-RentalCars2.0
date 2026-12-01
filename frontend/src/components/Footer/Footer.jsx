import { useApp } from "../../context/AppContext";
import { Link } from "../../utils/router";
import "./Footer.css";

function Footer() {
    const { translations: t, language } = useApp();

    return (
        <footer className="footer">
            <div className="container footer__main">
                <div className="footer__brand">
                    <Link to="/" className="footer__logo-link" aria-label="Frankey RentalsCars home">
                        <img
                            src="/frankey-rentalscars-logo.svg?v=7"
                            alt="Frankey RentalsCars"
                            className="footer__logo-image"
                            width={900}
                            height={180}
                            style={{ width: "min(100%, 220px)", height: "auto", maxHeight: "none", aspectRatio: "900 / 180", objectFit: "contain" }}
                        />
                    </Link>
                    <p>{t.footer.description}</p>
                </div>

                <div className="footer__column">
                    <h3>{t.footer.company}</h3>
                    <Link to="/about">{t.footer.about}</Link>
                    <Link to="/vehicles">{t.footer.vehicles}</Link>
                    <Link to="/contact">{t.footer.locations}</Link>
                    <Link to="/book">{t.footer.offers}</Link>
                </div>

                <div className="footer__column">
                    <h3>{t.footer.support}</h3>
                    <Link to="/contact">{t.footer.contact}</Link>
                    <a href="tel:+16694990584">{language === "es" ? "Llamar: 669-499-0584" : "Call: 669-499-0584"}</a>
                    <a href={`https://wa.me/16694990584?text=${encodeURIComponent(language === "es" ? "Hola, necesito ayuda con Frankey RentalsCars." : "Hello, I need help with Frankey RentalsCars.")}`} target="_blank" rel="noopener noreferrer">{language === "es" ? "Escribir por WhatsApp" : "Message on WhatsApp"}</a>
                    <Link to="/contact">{t.footer.faq}</Link>
                    <Link to="/book">{t.footer.reservations}</Link>
                    <Link to="/privacy">{t.footer.privacyPolicy}</Link>
                    <Link to="/terms">{t.footer.termsAndConditions}</Link>
                    <Link to="/cookies">Cookies</Link>
                    <a href="https://frankey-rentals-admin.frankeyrcs.workers.dev/" target="_blank" rel="noopener noreferrer">{language === "es" ? "Acceso del equipo" : "Team access"}</a>
                </div>
            </div>

            <div className="container footer__bottom">
                <span>{t.footer.copyright}</span>
                <span>{t.footer.tagline} · {t.common.californiaUSA}</span>
            </div>
        </footer>
    );
}

export default Footer;
