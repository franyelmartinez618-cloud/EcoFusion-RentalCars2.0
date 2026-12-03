import PageShell from "../../components/PageShell/PageShell";
import { useApp } from "../../context/AppContext";
import { useAppData } from "../../context/AppDataContext";
import MediaEmbed from "../../components/MediaEmbed/MediaEmbed";
import "../SimplePages.css";
import "./About.css";

// Present the Frankey RentalsCars mission and service promise.
function About() {
    const { translations: t, language } = useApp();
    const { content } = useAppData();
    const copy = content.copy?.[language] || {};
    const polishedCopy = (key, fallback, legacy = []) => {
        const saved = String(copy[key] || "").trim();
        return !saved || legacy.includes(saved) ? fallback : saved;
    };

    return (
        <PageShell>
            {/* The opening panel balances the brand story with one strong fleet image. */}
            <section className="about-hero">
                <div className="container about-hero__grid">
                    <div className="about-hero__copy">
                        <span className="page-hero__eyebrow">{copy.aboutEyebrow || t.about.eyebrow}</span>
                        <h1>{copy.aboutTitle || t.about.title}</h1>
                        <p>{copy.aboutDescription || t.about.description}</p>
                    </div>
                    <figure className="about-hero__visual">
                        {content.aboutImageUrl ? (
                            <MediaEmbed
                                url={content.aboutImageUrl}
                                type={content.aboutMediaType}
                                alt={language === "es" ? "Contenido multimedia de Nosotros" : "About section media"}
                                language={language}
                                className="about-hero__media"
                            />
                        ) : (
                            <div className="about-hero__media-placeholder">
                                <span>FRANKEY RENTALSCARS</span>
                                <strong>{language === "es" ? "Este espacio está listo para una imagen o vídeo" : "This space is ready for an image or video"}</strong>
                                <small>{language === "es" ? "Vincúlalo desde Panel administrativo → Visuales → Nosotros." : "Link it in Admin panel → Visuals → About."}</small>
                            </div>
                        )}
                        {content.aboutImageUrl && <figcaption><span>Frankey RentalsCars</span><strong>{language === "es" ? "Cada detalle, más claro desde el inicio." : "A clearer experience from the start."}</strong></figcaption>}
                    </figure>
                </div>
            </section>

            {/* Mission and service promise form one focused story rather than two plain text blocks. */}
            <section className="about-page page-section">
                <div className="container">
                    <div className="about-page__intro">
                        <article className="about-page__mission">
                            <span className="page-hero__eyebrow">{t.about.missionKicker}</span>
                            <h2>{polishedCopy("aboutMissionTitle", t.about.missionTitle, ["Nuestra misión", "Our mission"])}</h2>
                            <p>{polishedCopy("aboutMissionDescription", t.about.missionDescription, ["Hacer que el alquiler de vehículos sea más sencillo, transparente y agradable para cada viaje.", "Make vehicle rental easier, more transparent and more enjoyable for every journey."])}</p>
                        </article>
                        <article className="about-page__statement">
                            <span className="about-page__statement-mark" aria-hidden="true">F</span>
                            <h2>{polishedCopy("aboutPromiseTitle", t.about.promiseTitle, ["Una experiencia clara desde el principio", "A clear experience from the start"])}</h2>
                            <p>{polishedCopy("aboutPromiseDescription", t.about.promiseDescription, ["Queremos que puedas comparar opciones, entender los pasos y gestionar tus datos desde un mismo lugar, sin perderte en el proceso.", "We want you to compare options, understand the steps and manage your details in one place without getting lost in the process."])}</p>
                        </article>
                    </div>

                </div>
            </section>
        </PageShell>
    );
}

export default About;
