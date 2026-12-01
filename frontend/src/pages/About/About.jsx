import PageShell from "../../components/PageShell/PageShell";
import { useApp } from "../../context/AppContext";
import { useAppData } from "../../context/AppDataContext";
import "../SimplePages.css";
import "./About.css";

// Present the Frankey RentalsCars mission and service promise.
function About() {
    const { translations: t, language } = useApp();
    const { content } = useAppData();
    const copy = content.copy?.[language] || {};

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
                        <img src={content.aboutImageUrl || "/hero-prius-temporary.jpg"} alt={language === "es" ? "Vehículo de la flota Frankey RentalsCars" : "A vehicle from the Frankey RentalsCars fleet"} loading="lazy" />
                        <figcaption>
                            <span>Frankey RentalsCars</span>
                            <strong>{language === "es" ? "Cada detalle, más claro desde el inicio." : "A clearer experience from the start."}</strong>
                        </figcaption>
                    </figure>
                </div>
            </section>

            {/* Mission and service promise form one focused story rather than two plain text blocks. */}
            <section className="about-page page-section">
                <div className="container">
                    <div className="about-page__intro">
                        <article className="about-page__mission">
                            <span className="page-hero__eyebrow">{t.about.missionKicker}</span>
                            <h2>{copy.aboutMissionTitle || t.about.missionTitle}</h2>
                            <p>{copy.aboutMissionDescription || t.about.missionDescription}</p>
                        </article>
                        <article className="about-page__statement">
                            <span className="about-page__statement-mark" aria-hidden="true">F</span>
                            <h2>{copy.aboutPromiseTitle || t.about.promiseTitle}</h2>
                            <p>{copy.aboutPromiseDescription || t.about.promiseDescription}</p>
                        </article>
                    </div>

                </div>
            </section>
        </PageShell>
    );
}

export default About;
