import priusImage from "../assets/vehicles/prius.webp";
import rav4Image from "../assets/vehicles/rav4.webp";
import corollaImage from "../assets/vehicles/corolla.webp";
import camryImage from "../assets/vehicles/camry.webp";
import highlanderImage from "../assets/vehicles/highlander.webp";
import siennaImage from "../assets/vehicles/sienna.webp";

const fallbackBySlug = {
    "toyota-prius": priusImage,
    "toyota-rav4": rav4Image,
    "toyota-corolla": corollaImage,
    "toyota-camry": camryImage,
    "toyota-highlander": highlanderImage,
    "toyota-sienna": siennaImage,
};

export function getVehicleFallbackImage(vehicle) {
    const slug = String(vehicle?.slug || "").toLowerCase();
    return fallbackBySlug[slug] || priusImage;
}

export function getVehicleImage(vehicle) {
    const remote = vehicle?.imageUrl || vehicle?.image_url || "";
    return (typeof remote === "string" && remote.trim()) || vehicle?.image || getVehicleFallbackImage(vehicle);
}
