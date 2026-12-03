import Navbar from "../../components/Navbar/Navbar";
import Footer from "../../components/Footer/Footer";
import BookingSearch from "../../components/BookingSearch/BookingSearch";
import VehicleCard from "../../components/VehicleCard/VehicleCard";
import { useApp } from "../../context/AppContext";
import { useAppData } from "../../context/AppDataContext";
import { Link } from "../../utils/router";
import { getVehicleImage } from "../../utils/vehicleImage";
import "./Home.css";

function Home() {
    const { translations: t, language } = useApp();
    const { vehicles, content, reviews } = useAppData();
    const copy = content.copy?.[language] || {};
    const featured = vehicles.slice(0, 3);
    const publishedReviews = Array.isArray(reviews) ? reviews.slice(0, 3) : [];

    return (
        <div className="home-page">
            <Navbar />
            <main>
                <section className="home-booking-wrap">
                    <div className="container"><BookingSearch /></div>
                </section>

                <section className="home-hero">
                    <div className="container home-hero__grid">
                        <div className="home-hero__copy">
                            <span className="home-kicker">{copy.heroEyebrow || t.hero.eyebrow}</span>
                            <h1>{copy.heroTitle || t.hero.title}</h1>
                            <p>{copy.heroDescription || t.hero.description}</p>
                            <div className="home-hero__actions">
                                <Link className="button button--primary" to="/vehicles">{t.hero.primaryAction}<span>→</span></Link>
                            </div>
                            <div className="home-hero__trust">
                                <strong>{t.homeUi.homeTrustTitle}</strong>
                                <span>{t.homeUi.homeTrustText}</span>
                            </div>
                        </div>
                        <div className="home-hero__visual" aria-label={language === "es" ? "Vehículo destacado Frankey" : "Featured Frankey vehicle"}>
                            <div className="home-hero__visual-glow" />
                            {content.heroImageUrl ? (
                                content.heroMediaType === "video"
                                    ? <video className="home-hero__image home-hero__media-video" src={content.heroImageUrl} controls muted playsInline preload="metadata" aria-label={language === "es" ? "Vídeo principal de Frankey RentalsCars" : "Frankey RentalsCars homepage video"} />
                                    : <img className="home-hero__image home-hero__media-image" src={content.heroImageUrl} alt={copy.heroTitle || t.hero.title} fetchPriority="high" />
                            ) : (
                                <div className="home-hero__media-placeholder">
                                    <span>FRANKEY RENTALSCARS</span>
                                    <strong>{language === "es" ? "Tu espacio visual principal" : "Your main media space"}</strong>
                                    <small>{language === "es" ? "Configura una imagen o vídeo desde Panel administrativo → Visuales." : "Link an image or video in Admin panel → Visuals."}</small>
                                </div>
                            )}
                            {content.heroImageUrl && <div className="home-hero__visual-label"><span>{language === "es" ? "CONTENIDO DESTACADO" : "FEATURED MEDIA"}</span><strong>{copy.heroTitle || t.hero.title}</strong><small>{language === "es" ? "Frankey RentalsCars" : "Frankey RentalsCars"}</small></div>}
                            <div className="home-hero__road-line" aria-hidden="true"><i /></div>
                        </div>
                    </div>
                </section>

                <section className="home-section home-featured">
                    <div className="container">
                        <div className="home-section-head">
                            <div>
                                <span className="home-kicker">{t.homeUi.homeFleet}</span>
                                <h2>{t.homeUi.homeFavorites}</h2>
                            </div>
                            <Link to="/vehicles" className="home-text-link">{t.homeUi.homeViewAll} <span>→</span></Link>
                        </div>
                        <div className="home-fleet-grid">
                            {featured.map((vehicle, index) => (
                                <VehicleCard key={vehicle.id} vehicle={vehicle} compact index={index} />
                            ))}
                        </div>
                    </div>
                </section>


                <section className="home-section home-section--muted">
                    <div className="container home-process">
                        <div className="home-process__intro">
                            <span className="home-kicker">{t.homeUi.homeHow}</span>
                            <h2>{t.homeUi.homeHowTitle}</h2>
                            <p>{t.homeUi.homeHowText}</p>
                        </div>
                        <div className="home-process__cards">
                            {[t.homeProcess.step1, t.homeProcess.step2, t.homeProcess.step3].map((step, index) => (
                                <article key={step.title}>
                                    <div className="home-process__card-top">
                                        <span className="home-process__icon" aria-hidden="true">{["⌖", "◈", "✓"][index]}</span>
                                    </div>
                                    <h3>{step.title}</h3>
                                    <p>{step.description}</p>
                                </article>
                            ))}
                        </div>
                    </div>
                </section>

                {publishedReviews.length > 0 && (
                    <section className="home-section home-reviews" aria-labelledby="home-reviews-title">
                        <div className="container">
                            <div className="home-section-head">
                                <div><span className="home-kicker">{language === "es" ? "EXPERIENCIAS REALES" : "REAL CUSTOMER EXPERIENCES"}</span><h2 id="home-reviews-title">{language === "es" ? "Lo que dicen nuestros clientes" : "What our customers say"}</h2></div>
                            </div>
                            <div className="home-reviews__grid">
                                {publishedReviews.map((review) => (
                                    <article className="home-review-card" key={review.id}>
                                        <div className="home-review-card__stars" aria-label={String(review.rating) + (language === "es" ? " de 5 estrellas" : " out of 5 stars")}>{"★".repeat(Math.max(0, Math.min(5, Number(review.rating) || 0)))}</div>
                                        <blockquote>“{review.quote}”</blockquote>
                                        <div><strong>{review.name}</strong><span>{review.vehicle} · {language === "es" ? "Cliente verificado" : "Verified customer"}</span></div>
                                    </article>
                                ))}
                            </div>
                        </div>
                    </section>
                )}
            </main>
            <Footer />
        </div>
    );
}

export default Home;
