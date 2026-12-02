import { useApp } from "../../context/AppContext";
import { Link } from "../../utils/router";
import "./Footer.css";

function Footer() {
    const { translations: t, language } = useApp();
    const es = language === "es";
    const mainMessage = encodeURIComponent(es
        ? "Hola, necesito ayuda con Frankey RentalsCars."
        : "Hello, I need help with Frankey RentalsCars.");
    const alternateMessage = encodeURIComponent(es
        ? "Hola, estoy contactando a Frankey RentalsCars por la línea alternativa."
        : "Hello, I am contacting Frankey RentalsCars through the alternate line.");

    return (
        <footer className="footer">
            <div className="container footer__main">
                <div className="footer__brand">
                    <Link to="/" className="footer__logo-link" aria-label="Frankey RentalsCars home">
                        <img
                            src="/frankey-rentals-logo-inverse.svg?v=2"
                            alt="Frankey RentalsCars"
                            className="footer__logo-image"
                            width={390}
                            height={84}
                        />
                    </Link>
                    <p>{t.footer.description}</p>
                </div>

                <nav className="footer__column" aria-label={es ? "Empresa" : "Company"}>
                    <h3>{t.footer.company}</h3>
                    <Link to="/about">{t.footer.about}</Link>
                    <Link to="/vehicles">{t.footer.vehicles}</Link>
                    <Link to="/book">{t.footer.offers}</Link>
                </nav>

                <div className="footer__column footer__support">
                    <h3>{t.footer.support}</h3>
                    <Link to="/contact">{es ? "Formulario de contacto" : "Contact form"}</Link>
                    <a href="tel:+16694990584" className="footer__contact-line">
                        <span>{es ? "Línea principal" : "Main line"}</span>
                        <strong>669-499-0584</strong>
                    </a>
                    <a href={`https://wa.me/16694990584?text=${mainMessage}`} target="_blank" rel="noopener noreferrer">
                        {es ? "WhatsApp principal" : "Main WhatsApp"} ↗
                    </a>
                    <a href="tel:+14087224634" className="footer__contact-line">
                        <span>{es ? "Línea alternativa" : "Alternate line"}</span>
                        <strong>408-722-4634</strong>
                    </a>
                    <a href={`https://wa.me/14087224634?text=${alternateMessage}`} target="_blank" rel="noopener noreferrer">
                        {es ? "WhatsApp alternativo" : "Alternate WhatsApp"} ↗
                    </a>
                    <a href="https://frankey-rentals-admin.frankeyrcs.workers.dev/" target="_blank" rel="noopener noreferrer">
                        {es ? "Acceso del equipo" : "Team access"}
                    </a>
                </div>
            </div>

            <div className="container footer__bottom">
                <span>{t.footer.copyright}</span>
                <nav className="footer__legal" aria-label={es ? "Información legal" : "Legal information"}>
                    <Link to="/privacy">{t.footer.privacyPolicy}</Link>
                    <Link to="/terms">{t.footer.termsAndConditions}</Link>
                    <Link to="/cookies">Cookies</Link>
                </nav>
                <span>{t.footer.tagline} · {t.common.californiaUSA}</span>
            </div>
        </footer>
    );
}

export default Footer;
