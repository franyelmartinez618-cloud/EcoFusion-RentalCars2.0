/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { useAuth } from "./AuthContext";
import { vehicles as seedVehicles } from "../data";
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

const californiaAirportFallback = [
    ["LAX","Los Angeles International Airport (LAX)","Los Angeles","Terminals 1–8 / Tom Bradley","los angeles lax airport terminal"],
    ["SFO","San Francisco International Airport (SFO)","San Francisco","Terminals 1, 2, 3 and International","san francisco sfo airport terminal"],
    ["SAN","San Diego International Airport (SAN)","San Diego","Terminals 1 and 2","san diego san airport terminal"],
    ["SJC","San José Mineta International Airport (SJC)","San Jose","Terminals A and B / Silicon Valley","san jose sjc airport terminal silicon valley"],
    ["OAK","Oakland International Airport (OAK)","Oakland","Terminals 1 and 2","oakland oak airport terminal"],
    ["SNA","John Wayne Airport — Orange County (SNA)","Santa Ana","Terminals A, B and C","john wayne orange county santa ana sna airport"],
    ["SMF","Sacramento International Airport (SMF)","Sacramento","Terminals A and B","sacramento smf airport terminal"],
    ["BUR","Hollywood Burbank Airport (BUR)","Burbank","Terminals A and B","hollywood burbank bur airport"],
    ["ONT","Ontario International Airport (ONT)","Ontario","Terminals 2 and 4","ontario ont airport terminal"],
    ["LGB","Long Beach Airport (LGB)","Long Beach","Main terminal","long beach lgb airport terminal"],
    ["PSP","Palm Springs International Airport (PSP)","Palm Springs","Main terminal","palm springs psp airport"],
    ["FAT","Fresno Yosemite International Airport (FAT)","Fresno","Main terminal","fresno yosemite fat airport"],
    ["SBA","Santa Barbara Airport (SBA)","Santa Barbara","Main terminal","santa barbara sba airport"],
    ["MRY","Monterey Regional Airport (MRY)","Monterey","Main terminal","monterey mry airport"],
    ["STS","Charles M. Schulz Sonoma County Airport (STS)","Santa Rosa","Sonoma County","sonoma santa rosa sts airport"],
    ["BFL","Meadows Field Airport (BFL)","Bakersfield","Kern County","bakersfield bfl airport kern"],
    ["SBP","San Luis Obispo County Regional Airport (SBP)","San Luis Obispo","Central Coast","san luis obispo sbp airport"],
    ["RDD","Redding Regional Airport (RDD)","Redding","Northern California","redding rdd airport"],
    ["ACV","California Redwood Coast–Humboldt County Airport (ACV)","Arcata","Arcata / Eureka","arcata eureka acv airport humboldt"],
];

const californiaCityFallback = [
    ["LA","Los Angeles — Downtown / Union Station","Los Angeles","Downtown / Union Station","los angeles downtown union station terminal"],
    ["SMO","Santa Monica / Venice Beach","Santa Monica","West Los Angeles coast","santa monica venice beach"],
    ["BH","Beverly Hills / West Hollywood","Beverly Hills","Los Angeles area","beverly hills west hollywood los angeles"],
    ["PAS","Pasadena / Glendale","Pasadena","San Gabriel Valley","pasadena glendale san gabriel"],
    ["ANA","Anaheim / Disneyland Resort","Anaheim","Orange County","anaheim disneyland resort orange county"],
    ["IRV","Irvine / Newport Beach / Costa Mesa","Irvine","Orange County","irvine newport beach costa mesa"],
    ["SF","San Francisco — Union Square / Fisherman's Wharf","San Francisco","Downtown / ferry terminal","san francisco union square fishermans wharf terminal"],
    ["SV","Palo Alto / Mountain View / Cupertino","Palo Alto","Silicon Valley","palo alto mountain view cupertino silicon valley"],
    ["SD","San Diego — Downtown / Gaslamp / Harbor","San Diego","Downtown / cruise terminal","san diego downtown gaslamp harbor terminal"],
    ["LJ","La Jolla / Del Mar","La Jolla","North San Diego County","la jolla del mar north county"],
    ["CLD","Carlsbad / Oceanside","Carlsbad","North County San Diego","carlsbad oceanside north san diego"],
    ["SAC","Sacramento — Downtown / Capitol","Sacramento","State capital","sacramento downtown capitol"],
    ["NAP","Napa / Sonoma / Santa Rosa","Napa","Wine Country","napa sonoma santa rosa wine country"],
    ["TVL","South Lake Tahoe / Truckee","South Lake Tahoe","Sierra Nevada","south lake tahoe truckee sierra"],
    ["SCZ","Santa Cruz / Capitola","Santa Cruz","North Monterey Bay","santa cruz capitola"],
    ["CRM","Carmel-by-the-Sea / Big Sur","Carmel","Central Coast","carmel by the sea big sur"],
    ["MAL","Malibu / Calabasas","Malibu","North Los Angeles coast","malibu calabasas los angeles"],
    ["RIV","Riverside / San Bernardino","Riverside","Inland Empire","riverside san bernardino inland empire"],
    ["TEM","Temecula / Murrieta","Temecula","Temecula Valley","temecula murrieta valley"],
    ["SCK","Stockton / Modesto","Stockton","Central Valley","stockton modesto central valley"],
    ["YOS","Visalia / Merced / Mariposa","Visalia","Access to Yosemite and Sequoia","visalia merced mariposa yosemite sequoia"],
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
        id: "LOC-CA-COUNTY-" + county.toUpperCase().replace(/\s+/g, "-"),
        code: "CA-COUNTY-" + county.toUpperCase().replace(/\s+/g, "-"),
        name: county + " County",
        city: county + " County",
        region: "California",
        countryCode: "US",
        category: "county",
        keywords: county + " county condado",
        status: "Active",
        description: county + " County, California, United States.",
    })),
    ...californiaAirportFallback.map(([code, name, city, address, keywords]) => ({
        id: "LOC-CA-AIRPORT-" + code, code: "CA-AIRPORT-" + code, name, city, address,
        region: "California", countryCode: "US", category: "airport",
        keywords: keywords + " " + code + " aeropuerto terminal", status: "Active",
    })),
    ...californiaCityFallback.map(([code, name, city, address, keywords]) => ({
        id: "LOC-CA-CITY-" + code, code: "CA-CITY-" + code, name, city, address,
        region: "California", countryCode: "US", category: "city",
        keywords: keywords + " ciudad sector", status: "Active",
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
    return {
        ...vehicle,
        slug: vehicle.slug || "",
        categoryLabel: vehicle.categoryLabel || metadata.categoryLabel || vehicle.category || "",
        price: vehicle.price ?? vehicle.pricePerDay ?? vehicle.price_per_day ?? null,
        luggage: vehicle.luggage ?? metadata.luggage ?? null,
        description: vehicle.description ?? metadata.description ?? "",
        features: vehicle.features ?? metadata.features ?? [],
        gallery: vehicle.gallery ?? metadata.gallery ?? [],
        efficiency: vehicle.efficiency ?? metadata.efficiency ?? "",
        fuel: vehicle.fuel ?? metadata.fuel ?? "",
        imageUrl: vehicle.imageUrl ?? vehicle.image_url ?? "",
        image: vehicle.image || "",
        airConditioning: vehicle.airConditioning ?? metadata.airConditioning ?? null,
        color: vehicle.color ?? metadata.color ?? "",
        year: vehicle.year ?? metadata.year ?? null,
        currency: vehicle.currency || "USD",
        offerEnabled: Boolean(vehicle.offerEnabled ?? metadata.offer_enabled),
        offerTitle: vehicle.offerTitle || metadata.offer_title || "",
        offerDiscountPercent: Number(vehicle.offerDiscountPercent ?? metadata.offer_discount_percent ?? 0),
    };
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
    const [serverData, setServerData] = useState({ vehicles: [], vehiclesLoaded: false, locations: [], reservations: [], payments: [], customers: [], invoices: [], reviews: [] });
    const { user: authUser, loading: authLoading } = useAuth();

    const refreshServerData = async () => {
        const publicResults = await Promise.allSettled([
            apiClient.vehicles(),
            apiClient.locations(),
            apiClient.siteConfiguration(),
            apiClient.reviews(),
        ]);
        const accountResults = authUser?.role === "client"
            ? await Promise.allSettled([apiClient.myReservations(), apiClient.myPayments()])
            : [];

        setServerData({
            vehicles: publicResults[0].status === "fulfilled" && Array.isArray(publicResults[0].value)
                ? publicResults[0].value.map(normalizeRemoteVehicle)
                : [],
            vehiclesLoaded: publicResults[0].status === "fulfilled" && Array.isArray(publicResults[0].value),
            locations: publicResults[1].status === "fulfilled" && Array.isArray(publicResults[1].value)
                ? publicResults[1].value
                : [],
            reservations: accountResults[0]?.status === "fulfilled" && Array.isArray(accountResults[0].value)
                ? accountResults[0].value
                : [],
            payments: accountResults[1]?.status === "fulfilled" && Array.isArray(accountResults[1].value)
                ? accountResults[1].value
                : [],
            customers: [],
            invoices: [],
            reviews: publicResults[3].status === "fulfilled" && Array.isArray(publicResults[3].value)
                ? publicResults[3].value
                : [],
        });
        if (publicResults[2].status === "fulfilled") {
            const configuration = publicResults[2].value || {};
            setData((current) => ({
                ...current,
                content: { ...current.content, ...(configuration.content || {}) },
                settings: { ...current.settings, ...(configuration.settings || {}) },
            }));
        }
    };
    useEffect(() => {
        if (adminMode || authLoading) return undefined;
        let active = true;
        Promise.resolve().then(() => {
            if (active) refreshServerData();
        });
        return () => { active = false; };
        // Re-fetch when auth initialization completes or a customer signs in/out.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [adminMode, authLoading, authUser?.id, authUser?.role]);

    useEffect(() => {
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); } catch { /* Offline/private storage must not break the rendered app. */ }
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
        // Production inventory must come from the server; local seed cars are development-only examples.
        vehicles: adminMode ? data.vehicles : (serverData.vehiclesLoaded ? serverData.vehicles : (import.meta.env.PROD ? [] : (data.vehicles.length ? data.vehicles : seedVehicles.map(normalizeVehicle)))),
        reviews: adminMode ? data.reviews : serverData.reviews,
        content: data.content,
        locations: adminMode ? data.locations : (serverData.locations.length ? serverData.locations : data.locations),
        offers: data.offers,
        support: data.support,
        settings: data.settings,
        reservations: adminMode ? data.reservations : serverData.reservations,
        payments: adminMode ? data.payments : serverData.payments,
        account: data.account,
        customers: adminMode ? data.customers : serverData.customers,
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
