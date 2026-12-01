import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { vehicles as seedVehicles } from "../data";
import { adminSeed } from "../utils/adminData";
import { apiClient } from "../services/api";

const STORAGE_KEY = "ecofusion-app-data-v4";
const AppDataContext = createContext(null);

const seedContent = {
    heroImageUrl: "",
    featuredImageUrl: "",
    aboutImageUrl: "",
    californiaImageUrl: "",
    offerImageUrls: ["", "", ""],
};

const seedReviews = [];

const californiaCounties = [
    "Alameda", "Alpine", "Amador", "Butte", "Calaveras", "Colusa", "Contra Costa", "Del Norte",
    "El Dorado", "Fresno", "Glenn", "Humboldt", "Imperial", "Inyo", "Kern", "Kings", "Lake", "Lassen",
    "Los Angeles", "Madera", "Marin", "Mariposa", "Mendocino", "Merced", "Modoc", "Mono", "Monterey",
    "Napa", "Nevada", "Orange", "Placer", "Plumas", "Riverside", "Sacramento", "San Benito",
    "San Bernardino", "San Diego", "San Francisco", "San Joaquin", "San Luis Obispo", "San Mateo",
    "Santa Barbara", "Santa Clara", "Santa Cruz", "Shasta", "Sierra", "Siskiyou", "Solano", "Sonoma",
    "Stanislaus", "Sutter", "Tehama", "Trinity", "Tulare", "Tuolumne", "Ventura", "Yolo", "Yuba",
];

const seedLocations = [
    { id: "LOC-CA-LA", name: "Los Angeles service area", city: "Los Angeles", region: "California", countryCode: "US", status: "Active", description: "Los Angeles city service area; exact meeting point confirmed after booking." },
    { id: "LOC-CA-OC", name: "Orange County service area", city: "Irvine", region: "California", countryCode: "US", status: "Active", description: "Irvine city service area; exact meeting point confirmed after booking." },
    { id: "LOC-CA-SD", name: "San Diego service area", city: "San Diego", region: "California", countryCode: "US", status: "Active", description: "San Diego city service area; exact meeting point confirmed after booking." },
    { id: "LOC-CA-SF", name: "San Francisco service area", city: "San Francisco", region: "California", countryCode: "US", status: "Active", description: "San Francisco city service area; exact meeting point confirmed after booking." },
    { id: "LOC-CA-SJ", name: "San Jose service area", city: "San Jose", region: "California", countryCode: "US", status: "Active", description: "San Jose city service area; exact meeting point confirmed after booking." },
    { id: "LOC-CA-SAC", name: "Sacramento service area", city: "Sacramento", region: "California", countryCode: "US", status: "Active", description: "Sacramento city service area; exact meeting point confirmed after booking." },
    { id: "LOC-CA-LB", name: "Long Beach service area", city: "Long Beach", region: "California", countryCode: "US", status: "Active", description: "Long Beach city service area; exact meeting point confirmed after booking." },
    { id: "LOC-CA-ANA", name: "Anaheim service area", city: "Anaheim", region: "California", countryCode: "US", status: "Active", description: "Anaheim city service area; exact meeting point confirmed after booking." },
    { id: "LOC-CA-SB", name: "Santa Barbara service area", city: "Santa Barbara", region: "California", countryCode: "US", status: "Active", description: "Santa Barbara city service area; exact meeting point confirmed after booking." },
    { id: "LOC-CA-PS", name: "Palm Springs service area", city: "Palm Springs", region: "California", countryCode: "US", status: "Active", description: "Palm Springs city service area; exact meeting point confirmed after booking." },
    ...californiaCounties.map((county) => ({
        id: `LOC-CA-COUNTY-${county.toUpperCase().replace(/\s+/g, "-")}`,
        name: `${county} County service area`,
        city: `${county} County`,
        region: "California",
        countryCode: "US",
        status: "Active",
        description: `${county} County service area; exact meeting point confirmed after booking.`,
    })),
];

const seedOffers = [
    { id: "OFF-001", title: "Weekend getaway", badge: "POPULAR", status: "Active", description: "Flexible short rentals for California escapes." },
    { id: "OFF-002", title: "Stay a little longer", badge: "LONGER STAYS", status: "Active", description: "Extended rental value for longer journeys." },
    { id: "OFF-003", title: "Drive with confidence", badge: "BUSINESS", status: "Active", description: "Comfort-focused options for business travel." },
];

const seedSupport = [];


const seedPayments = [];

const seedAccount = { currentUser: null, favoriteVehicleIds: [] };

const seedSettings = {
    companyName: "Frankey RentalsCars",
    defaultLanguage: "en",
    country: "US",
    currency: "USD",
    defaultRentalPolicy: "Standard rental policy",
    lightPrimary: "#1f9f5a",
    lightNeonGreen: "#52ff9b",
    darkPrimary: "#45f08f",
    darkNeonPurple: "#b47cff",
};

function loadStored() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        return raw ? JSON.parse(raw) : null;
    } catch {
        return null;
    }
}

function normalizeVehicle(vehicle) {
    return {
        ...vehicle,
        imageUrl: vehicle.imageUrl || vehicle.image_url || "",
        price: Number(vehicle.price ?? vehicle.pricePerDay ?? vehicle.price_per_day ?? 0),
        luggage: Number(vehicle.luggage ?? 2),
        efficiency: vehicle.efficiency || "",
        airConditioning: vehicle.airConditioning ?? true,
        generalStatus: vehicle.generalStatus || vehicle.status || "ACTIVE",
        operationalStatus: vehicle.operationalStatus || "READY",
        location: vehicle.location || "Los Angeles",
        mileage: vehicle.mileage ?? 0,
        year: vehicle.year ?? 2026,
        stock: vehicle.stock ?? 1,
    };
}

function normalizeRemoteVehicle(vehicle) {
    const metadata = vehicle.metadata || vehicle.metadata_json || {};
    const slug = vehicle.slug || "";
    const seed = seedVehicles.find((item) => item.slug === slug || item.name.toLowerCase() === String(vehicle.name || "").toLowerCase());
    return normalizeVehicle({
        ...seed,
        ...vehicle,
        slug,
        categoryLabel: vehicle.categoryLabel || metadata.categoryLabel || seed?.categoryLabel || vehicle.category || "",
        price: vehicle.price ?? vehicle.pricePerDay ?? vehicle.price_per_day ?? seed?.price ?? 0,
        luggage: vehicle.luggage ?? metadata.luggage ?? seed?.luggage ?? 2,
        efficiency: vehicle.efficiency || metadata.efficiency || seed?.efficiency || "",
        fuel: vehicle.fuel || metadata.fuel || seed?.fuel || "Gasoline",
        imageUrl: vehicle.imageUrl || vehicle.image_url || seed?.imageUrl || "",
        image: seed?.image || vehicle.image || "",
        airConditioning: vehicle.airConditioning ?? metadata.airConditioning ?? seed?.airConditioning ?? true,
        color: vehicle.color || metadata.color || seed?.color || "",
        year: vehicle.year ?? metadata.year ?? seed?.year ?? 2026,
        currency: vehicle.currency || "USD",
    });
}

function getInitialData() {
    const stored = loadStored();
    if (stored) {
        return {
            ...stored,
            vehicles: (stored.vehicles || seedVehicles).map(normalizeVehicle),
            reviews: stored.reviews || seedReviews,
            content: { ...seedContent, ...(stored.content || {}) },
            locations: stored.locations || seedLocations,
            offers: stored.offers || seedOffers,
            support: stored.support || seedSupport,
            settings: {
                ...seedSettings,
                ...(stored.settings || {}),
                companyName: ["Frankey RentalsCars", "FRANKEY Rent a Car", "EcoFusion RentalCars", "EcoFusion Rental Cars", "EcoFusion"].includes(stored.settings?.companyName)
                    ? seedSettings.companyName
                    : (stored.settings?.companyName || seedSettings.companyName),
            },
            reservations: stored.reservations || [],
            payments: stored.payments || seedPayments,
            account: { ...seedAccount, ...(stored.account || {}) },
            customers: stored.customers || [],
            maintenance: stored.maintenance || [],
            gps: stored.gps || [],
            dbRecords: stored.dbRecords || {},
        };
    }

    return {
        vehicles: seedVehicles.map(normalizeVehicle),
        reviews: seedReviews,
        content: seedContent,
        locations: seedLocations,
        offers: seedOffers,
        support: seedSupport,
        settings: seedSettings,
        reservations: [],
        payments: seedPayments,
        account: seedAccount,
        customers: [],
        maintenance: [],
        gps: [],
        dbRecords: {},
    };
}

// The standalone admin portal skips customer-only requests and loads only what its screens need.
export function AppDataProvider({ children, adminMode = false }) {
    const [data, setData] = useState(getInitialData);
    const [serverData, setServerData] = useState({ vehicles: [], locations: [], reservations: [], payments: [], customers: [], invoices: [] });
    const refreshServerData = async () => {
        // App-wide data loading must never call administrator-only endpoints.
        const results = await Promise.allSettled([
            apiClient.vehicles(),
            apiClient.locations(),
            apiClient.myReservations(),
            apiClient.myPayments(),
        ]);
        setServerData({
            vehicles: results[0].status === "fulfilled" && Array.isArray(results[0].value)
                ? results[0].value.map(normalizeRemoteVehicle)
                : [],
            locations: results[1].status === "fulfilled" && Array.isArray(results[1].value)
                ? results[1].value
                : [],
            reservations: results[2].status === "fulfilled" ? results[2].value : [],
            payments: results[3].status === "fulfilled" ? results[3].value : [],
            customers: [],
            invoices: [],
        });
    };
    useEffect(() => {
        if (adminMode) return undefined;
        // Defer the initial customer-data fetch until after the effect commits.
        let active = true;
        Promise.resolve().then(() => {
            if (active) refreshServerData();
        });
        return () => { active = false; };
        // refreshServerData intentionally runs once when the provider changes modes.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [adminMode]);

    useEffect(() => {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
        const root = document.documentElement;
        root.style.setProperty("--ef-light-primary", data.settings.lightPrimary || "#1f9f5a");
        root.style.setProperty("--ef-light-neon-green", data.settings.lightNeonGreen || "#52ff9b");
        root.style.setProperty("--ef-dark-primary", data.settings.darkPrimary || "#45f08f");
        root.style.setProperty("--ef-dark-neon-purple", data.settings.darkNeonPurple || "#b47cff");
    }, [data]);

    const updateCollection = (key, updater) => {
        setData((current) => ({ ...current, [key]: updater(current[key] || []) }));
    };

    const addRecord = (key, record) => updateCollection(key, (rows) => [record, ...rows]);

    const updateRecord = (key, id, patch) =>
        updateCollection(key, (rows) => rows.map((row) => row.id === id ? { ...row, ...patch } : row));

    const deleteRecord = (key, id) => updateCollection(key, (rows) => rows.filter((row) => row.id !== id));

    const value = useMemo(() => ({
        data,
        vehicles: serverData.vehicles.length ? serverData.vehicles : data.vehicles,
        reviews: data.reviews,
        content: data.content,
        locations: serverData.locations.length ? serverData.locations : data.locations,
        offers: data.offers,
        support: data.support,
        settings: data.settings,
        reservations: serverData.reservations.length ? serverData.reservations : data.reservations,
        payments: serverData.payments.length ? serverData.payments : data.payments,
        account: data.account,
        customers: serverData.customers.length ? serverData.customers : data.customers,
        maintenance: data.maintenance,
        gps: data.gps,
        addRecord,
        updateRecord,
        deleteRecord,
        updateCollection,
        addVehicle: (vehicle) => addRecord("vehicles", normalizeVehicle(vehicle)),
        updateVehicle: (id, patch) => setData((current) => ({ ...current, vehicles: current.vehicles.map((vehicle) => vehicle.id === id ? normalizeVehicle({ ...vehicle, ...patch }) : vehicle) })),
        deleteVehicle: (id) => deleteRecord("vehicles", id),
        addPayment: (payment) => addRecord("payments", payment),
        updatePayment: (id, patch) => updateRecord("payments", id, patch),
        setContent: (patch) => setData((current) => ({ ...current, content: { ...current.content, ...patch } })),
        setSettings: (patch) => setData((current) => ({ ...current, settings: { ...current.settings, ...patch } })),
        dbRecords: data.dbRecords || {},
        setDbEntityRecords: (entity, rows) => setData((current) => ({ ...current, dbRecords: { ...(current.dbRecords || {}), [entity]: rows } })),
        resetData: () => setData(getInitialData()),
        invoices: serverData.invoices,
        refreshServerData,
    }), [data, serverData]);

    return <AppDataContext.Provider value={value}>{children}</AppDataContext.Provider>;
}

export function useAppData() {
    const context = useContext(AppDataContext);
    if (!context) throw new Error("useAppData must be used inside AppDataProvider");
    return context;
}
