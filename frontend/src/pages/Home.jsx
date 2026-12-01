import Navbar from "../components/Navbar/Navbar";
import Footer from "../components/Footer/Footer";
import BookingSearch from "../components/BookingSearch/BookingSearch";
import VehicleCard from "../components/VehicleCard/VehicleCard";
import { useApp } from "../context/AppContext";
import { useAppData } from "../context/AppDataContext";
import { Link } from "../utils/router";
import "./Home/Home.css";

function Home() {
    const { translations:t, language } = useApp();
    const { vehicles } = useAppData();
    const featured = vehicles.slice(0, 3);
    const heroVehicle = featured[0];
    const heroRawPrice = heroVehicle?.price ?? heroVehicle?.pricePerDay ?? heroVehicle?.price_per_day;
    const heroPrice = Number(heroRawPrice);
    const hasHeroPrice = heroRawPrice !== null && heroRawPrice !== undefined && heroRawPrice !== "" && Number.isFinite(heroPrice) && heroPrice >= 0;

    return <div className="home-page">
        <Navbar />
        <main>
            <section className="home-booking-wrap">
                <div className="container"><BookingSearch /></div>
            </section>

            <section className="home-hero">
                <div className="home-hero__glow" />
                <div className="container home-hero__grid">
                    <div className="home-hero__copy">
                        <span className="home-kicker">{t.hero.eyebrow}</span>
                        <h1>{t.hero.title}</h1>
                        <p>{t.hero.description}</p>
                        <div className="home-hero__actions">
                            <Link className="button button--primary" to="/vehicles">{t.hero.primaryAction}<span>→</span></Link>
                        </div>
                        <div className="home-hero__trust">
                            <strong>{t.homeUi.homeTrustTitle}</strong>
                            <span>{t.homeUi.homeTrustText}</span>
                        </div>
                    </div>
                    <div className="home-hero__visual">
                        <img src="/hero-prius-temporary.jpg" alt="Toyota Prius rental" className="home-hero__image" />
                        <div className="home-hero__image-glow" />
                        {heroVehicle && <div className="home-hero__price"><span>{t.homeUi.featuredFleet}</span><strong>{heroVehicle.name}</strong><small>{hasHeroPrice ? `${heroPrice.toFixed(0)} ${t.homeUi.perDay}` : (language === "es" ? "Consultar" : "Contact for price")}</small></div>}
                    </div>
                </div>
            </section>

            <section className="home-section home-featured">
                <div className="container">
                    <div className="home-section-head">
                        <div><span className="home-kicker">{t.homeUi.homeFleet}</span><h2>{t.homeUi.homeFavorites}</h2></div>
                        <Link to="/vehicles" className="home-text-link">{t.homeUi.homeViewAll} <span>→</span></Link>
                    </div>
                    <div className="home-fleet-grid">
                        {featured.map((vehicle, index) => <VehicleCard key={vehicle.id} vehicle={vehicle} index={index} />)}
                    </div>
                </div>
            </section>

            <section className="home-section home-section--muted">
                <div className="container home-process">
                    <div className="home-process__intro"><span className="home-kicker">{t.homeUi.homeHow}</span><h2>{t.homeUi.homeHowTitle}</h2><p>{t.homeUi.homeHowText}</p></div>
                    <div className="home-process__cards">
                        <article><div className="home-process__icon">⌁</div><h3>{t.homeUi.homeChooseDates}</h3><p>{t.homeUi.homeChooseDatesText}</p></article>
                        <article><div className="home-process__icon">◉</div><h3>{t.homeUi.homePickVehicle}</h3><p>{t.homeUi.homePickVehicleText}</p></article>
                        <article><div className="home-process__icon">✓</div><h3>{t.homeUi.homeReserveSecurely}</h3><p>{t.homeUi.homeReserveSecurelyText}</p></article>
                    </div>
                </div>
            </section>

        </main>
        <Footer />
    </div>;
}

export default Home;