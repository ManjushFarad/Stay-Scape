const { GoogleGenAI } = require('@google/genai');

const ALLOWED_CATEGORIES = [
    'Trending',
    'Rooms',
    'Iconic Cities',
    'Farms',
    'Camping',
    'Castles',
    'Arctic',
    'Beach Houses',
    'Villas',
    'Cottages',
    'Luxury',
    'Apartments'
];

const ALLOWED_TAGS = [
    'beach',
    'mountain',
    'nature',
    'peaceful',
    'romantic',
    'countryside',
    'lake',
    'luxury',
    'trending',
    'city',
    'ski',
    'historic',
    'family-friendly'
];

const MAX_STRING_LENGTH = 100;
const MAX_QUERY_LENGTH = 300;

/**
 * Escapes special characters for use in RegExp to prevent injection / ReDoS
 */
function escapeRegex(text) {
    if (typeof text !== 'string') return '';
    return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Sanitizes error messages by removing any occurrences of API keys or sensitive query params
 */
function sanitizeErrorMessage(error) {
    if (!error) return "Unknown error occurred";
    let msg = typeof error === 'string' ? error : (error.message || String(error));
    msg = msg.replace(/([?&]key=)[^&\s]+/gi, '$1REDACTED');
    if (process.env.GEMINI_API_KEY) {
        msg = msg.split(process.env.GEMINI_API_KEY).join('REDACTED');
    }
    return msg;
}

/**
 * Parses and validates a price value
 */
function parsePrice(val) {
    if (val === null || val === undefined || val === '') return null;
    const num = Number(val);
    if (!Number.isFinite(num) || num < 0) {
        return NaN;
    }
    return num;
}

/**
 * Normalizes user language budget expressions (e.g. '5k', '20k', '₹5,000', '1.5k', '25,000')
 */
function parseBudgetValue(valStr) {
    if (!valStr || typeof valStr !== 'string') return null;
    let s = valStr.toLowerCase().replace(/[₹,\s]/g, '').replace(/rs\.?/g, '').replace(/inr/g, '');
    let mult = 1;
    if (s.endsWith('k')) {
        mult = 1000;
        s = s.slice(0, -1);
    } else if (s.endsWith('l') || s.endsWith('lac') || s.endsWith('lakh')) {
        mult = 100000;
        s = s.replace(/(?:lac|lakh|l)$/, '');
    }
    const num = parseFloat(s);
    if (!Number.isFinite(num) || num < 0) return null;
    return Math.round(num * mult);
}

/**
 * Extracts natural budget expressions from user query
 * Handles: "under 5k", "below 20k", "less than ₹5,000", "between 10k and 25k", "budget of 15k", etc.
 */
function extractNaturalBudget(queryText) {
    if (!queryText || typeof queryText !== 'string') {
        return { minPrice: null, maxPrice: null, isExplicit: false };
    }
    const qLower = queryText.toLowerCase();

    // 1. Range match: "between 10k and 25k", "5000 to 10000", "10k - 20k"
    const rangeMatch = qLower.match(/(?:between\s+)?([₹\d.,kK]+)\s*(?:and|to|-)\s*([₹\d.,kK]+)/i);
    if (rangeMatch) {
        const v1 = parseBudgetValue(rangeMatch[1]);
        const v2 = parseBudgetValue(rangeMatch[2]);
        if (v1 !== null && v2 !== null) {
            return {
                minPrice: Math.min(v1, v2),
                maxPrice: Math.max(v1, v2),
                isExplicit: true
            };
        }
    }

    let minPrice = null;
    let maxPrice = null;
    let isExplicit = false;

    // 2. Max price: "under 5k", "below 20k", "less than ₹5,000", "budget of 15k", "max 10000", "up to 8k"
    const maxMatch = qLower.match(/(?:under|below|less\s+than|budget\s+(?:of\s+)?|within|max\s*(?:of\s*)?|up\s*to|<=?)\s*([₹\d.,kK]+)/i);
    if (maxMatch) {
        const val = parseBudgetValue(maxMatch[1]);
        if (val !== null) {
            maxPrice = val;
            isExplicit = true;
        }
    }

    // 3. Min price: "above 10k", "over 5000", "more than ₹8,000", "starting from 3k", "min 5k"
    const minMatch = qLower.match(/(?:above|over|more\s+than|min\s*(?:of\s*)?|starting\s+(?:from|at)\s*|>=?)\s*([₹\d.,kK]+)/i);
    if (minMatch) {
        const val = parseBudgetValue(minMatch[1]);
        if (val !== null) {
            minPrice = val;
            isExplicit = true;
        }
    }

    return { minPrice, maxPrice, isExplicit };
}

/**
 * Checks if a word is a generic accommodation term (not an exact property-type category demand)
 */
function isGenericAccommodationTerm(word) {
    if (!word || typeof word !== 'string') return false;
    const GENERIC_TERMS = new Set([
        'stay', 'stays', 'accommodation', 'accommodations', 'property', 'properties',
        'place', 'places', 'spot', 'spots', 'lodging', 'lodgings', 'booking', 'bookings'
    ]);
    return GENERIC_TERMS.has(word.toLowerCase().trim());
}

/**
 * Complete Destination Catalog based on all 120 listings and destinations in Stay-Scape.
 * Covers all countries, continents, regions, primary cities, and sub-locations/neighborhoods.
 */
const DESTINATION_CATALOG = [
    // Continents / Multi-country regions
    {
        name: "Europe",
        isContinent: true,
        countries: ["France", "Greece", "Netherlands", "Italy", "Switzerland", "United Kingdom"],
        aliases: ["european", "eu"]
    },
    {
        name: "Maharashtra",
        isRegion: true,
        country: "India",
        locations: ["Mumbai", "Pune", "Lonavala", "Neral"],
        aliases: ["maharashtrian"]
    },
    {
        name: "Himachal",
        isRegion: true,
        country: "India",
        locations: ["Manali", "Shimla"],
        aliases: ["himachal pradesh"]
    },
    {
        name: "Rajasthan",
        isRegion: true,
        country: "India",
        locations: ["Jaipur", "Udaipur"]
    },
    {
        name: "Kerala",
        isRegion: true,
        country: "India",
        aliases: ["god's own country"]
    },
    {
        name: "Kashmir",
        isRegion: true,
        country: "India",
        aliases: ["jammu & kashmir", "jammu and kashmir", "kashmir valley"]
    },
    {
        name: "Goa",
        isRegion: true,
        country: "India",
        aliases: ["north goa", "south goa"]
    },

    // All 21 Countries in Database
    { name: "India", isCountry: true },
    { name: "Indonesia", isCountry: true, aliases: ["indo"] },
    { name: "Thailand", isCountry: true, aliases: ["thai", "siam"] },
    { name: "France", isCountry: true },
    { name: "Greece", isCountry: true },
    { name: "Netherlands", isCountry: true, aliases: ["holland"] },
    { name: "Italy", isCountry: true },
    { name: "Switzerland", isCountry: true, aliases: ["swiss"] },
    { name: "United Kingdom", isCountry: true, aliases: ["uk", "britain", "england", "great britain"] },
    { name: "United States", isCountry: true, aliases: ["usa", "us", "america", "united states of america"] },
    { name: "Japan", isCountry: true },
    { name: "Australia", isCountry: true, aliases: ["aussie"] },
    { name: "United Arab Emirates", isCountry: true, aliases: ["uae", "emirates"] },
    { name: "South Africa", isCountry: true },
    { name: "New Zealand", isCountry: true, aliases: ["nz"] },
    { name: "Brazil", isCountry: true, aliases: ["brasil"] },
    { name: "Canada", isCountry: true },
    { name: "Mexico", isCountry: true },
    { name: "Tanzania", isCountry: true },
    { name: "Fiji", isCountry: true },
    { name: "Maldives", isCountry: true },

    // Primary Destinations / Cities in Database
    { name: "Mumbai", country: "India", aliases: ["bombay"] },
    { name: "Pune", country: "India", aliases: ["poona"] },
    { name: "Lonavala", country: "India", aliases: ["lonavla", "khandala"] },
    { name: "Neral", country: "India" },
    { name: "Manali", country: "India" },
    { name: "Shimla", country: "India", aliases: ["simla"] },
    { name: "Jaipur", country: "India", aliases: ["pink city"] },
    { name: "Udaipur", country: "India", aliases: ["lake city", "city of lakes"] },
    { name: "Bali", country: "Indonesia" },
    { name: "Phuket", country: "Thailand" },
    { name: "Koh Samui", country: "Thailand", aliases: ["samui"] },
    { name: "Krabi", country: "Thailand" },
    { name: "Bangkok", country: "Thailand" },
    { name: "Chiang Mai", country: "Thailand" },
    { name: "Pattaya", country: "Thailand" },
    { name: "Paris", country: "France" },
    { name: "Santorini", country: "Greece" },
    { name: "Amsterdam", country: "Netherlands" },
    { name: "Rome", country: "Italy" },
    { name: "Florence", country: "Italy" },
    { name: "Tuscany", country: "Italy" },
    { name: "Verbier", country: "Switzerland" },
    { name: "Swiss Alps", isRegion: true, country: "Switzerland", aliases: ["alps"] },
    { name: "Cotswolds", country: "United Kingdom" },
    { name: "New York City", country: "United States", aliases: ["new york", "nyc", "manhattan"] },
    { name: "Los Angeles", country: "United States", aliases: ["la"] },
    { name: "San Francisco", country: "United States", aliases: ["sf", "bay area"] },
    { name: "Boston", country: "United States" },
    { name: "Malibu", country: "United States" },
    { name: "Aspen", country: "United States" },
    { name: "Lake Tahoe", country: "United States", aliases: ["tahoe"] },
    { name: "Portland", country: "United States" },
    { name: "Tokyo", country: "Japan", aliases: ["shinjuku"] },
    { name: "Sydney", country: "Australia", aliases: ["bondi"] },
    { name: "Dubai", country: "United Arab Emirates" },
    { name: "Cape Town", country: "South Africa", aliases: ["camps bay"] },
    { name: "Queenstown", country: "New Zealand" },
    { name: "Rio de Janeiro", country: "Brazil", aliases: ["rio", "ipanema"] },
    { name: "Banff", country: "Canada" },
    { name: "Cancun", country: "Mexico" },
    { name: "Serengeti National Park", country: "Tanzania", aliases: ["serengeti"] },

    // Sub-locations / Neighborhoods represented across the 120 listings
    { name: "Candolim", parent: "Goa", country: "India" },
    { name: "Anjuna", parent: "Goa", country: "India" },
    { name: "Calangute", parent: "Goa", country: "India" },
    { name: "Morjim", parent: "Goa", country: "India" },
    { name: "Palolem", parent: "Goa", country: "India" },
    { name: "Vagator", parent: "Goa", country: "India" },
    { name: "Ashwem", parent: "Goa", country: "India" },
    { name: "Benaulim", parent: "Goa", country: "India" },
    { name: "Colva", parent: "Goa", country: "India" },
    { name: "Panaji", parent: "Goa", aliases: ["panjim", "fontainhas"], country: "India" },
    { name: "Siolim", parent: "Goa", country: "India" },
    { name: "Arambol", parent: "Goa", country: "India" },
    { name: "Bandra", parent: "Mumbai", country: "India" },
    { name: "Juhu", parent: "Mumbai", country: "India" },
    { name: "Colaba", parent: "Mumbai", country: "India" },
    { name: "Marine Drive", parent: "Mumbai", country: "India" },
    { name: "Powai", parent: "Mumbai", country: "India" },
    { name: "Versova", parent: "Mumbai", country: "India" },
    { name: "Worli", parent: "Mumbai", country: "India" },
    { name: "Malabar Hill", parent: "Mumbai", country: "India" },
    { name: "Koregaon Park", parent: "Pune", country: "India" },
    { name: "Baner", parent: "Pune", country: "India" },
    { name: "Kothrud", parent: "Pune", country: "India" },
    { name: "Viman Nagar", parent: "Pune", country: "India" },
    { name: "Pawna Lake", parent: "Lonavala", aliases: ["pawna"], country: "India" },
    { name: "Tiger Point", parent: "Lonavala", country: "India" },
    { name: "Ryewood", parent: "Lonavala", country: "India" },
    { name: "Valvan", parent: "Lonavala", country: "India" },
    { name: "Tungarli", parent: "Lonavala", country: "India" },
    { name: "Old Manali", parent: "Manali", country: "India" },
    { name: "Solang Valley", parent: "Manali", aliases: ["solang"], country: "India" },
    { name: "Vashisht", parent: "Manali", country: "India" },
    { name: "Naggar", parent: "Manali", country: "India" },
    { name: "Aleo", parent: "Manali", country: "India" },
    { name: "Jagatsukh", parent: "Manali", country: "India" },
    { name: "Kanyal", parent: "Manali", country: "India" },
    { name: "Prini", parent: "Manali", country: "India" },
    { name: "Sethan", parent: "Manali", country: "India" },
    { name: "Simsa", parent: "Manali", country: "India" },
    { name: "Mashobra", parent: "Shimla", country: "India" },
    { name: "Kufri", parent: "Shimla", country: "India" },
    { name: "Mall Road", parent: "Shimla", country: "India" },
    { name: "Chail", parent: "Shimla", country: "India" },
    { name: "Narkanda", parent: "Shimla", country: "India" },
    { name: "Shoghi", parent: "Shimla", country: "India" },
    { name: "Summer Hill", parent: "Shimla", country: "India" },
    { name: "Gulmarg", parent: "Kashmir", country: "India" },
    { name: "Pahalgam", parent: "Kashmir", country: "India" },
    { name: "Srinagar", parent: "Kashmir", aliases: ["dal lake"], country: "India" },
    { name: "Sonamarg", parent: "Kashmir", country: "India" },
    { name: "Aru Valley", parent: "Kashmir", country: "India" },
    { name: "Betaab Valley", parent: "Kashmir", country: "India" },
    { name: "Amer", parent: "Jaipur", country: "India" },
    { name: "Bani Park", parent: "Jaipur", country: "India" },
    { name: "C-Scheme", parent: "Jaipur", country: "India" },
    { name: "Civil Lines", parent: "Jaipur", country: "India" },
    { name: "Malviya Nagar", parent: "Jaipur", country: "India" },
    { name: "Mansarovar", parent: "Jaipur", country: "India" },
    { name: "Lake Pichola", parent: "Udaipur", aliases: ["pichola"], country: "India" },
    { name: "Fateh Sagar", parent: "Udaipur", country: "India" },
    { name: "Goverdhan Sagar", parent: "Udaipur", country: "India" },
    { name: "Old City", parent: "Udaipur", country: "India" },
    { name: "Rani Road", parent: "Udaipur", country: "India" },
    { name: "Sajjangarh", parent: "Udaipur", country: "India" },
    { name: "Munnar", parent: "Kerala", country: "India" },
    { name: "Alleppey", parent: "Kerala", aliases: ["alappuzha"], country: "India" },
    { name: "Fort Kochi", parent: "Kerala", aliases: ["kochi", "cochin"], country: "India" },
    { name: "Wayanad", parent: "Kerala", country: "India" },
    { name: "Varkala", parent: "Kerala", country: "India" },
    { name: "Kumarakom", parent: "Kerala", country: "India" },
    { name: "Kovalam", parent: "Kerala", country: "India" },
    { name: "Thekkady", parent: "Kerala", country: "India" },
    { name: "Ubud", parent: "Bali", country: "Indonesia" },
    { name: "Seminyak", parent: "Bali", country: "Indonesia" },
    { name: "Canggu", parent: "Bali", country: "Indonesia" },
    { name: "Uluwatu", parent: "Bali", country: "Indonesia" },
    { name: "Jimbaran", parent: "Bali", country: "Indonesia" },
    { name: "Sanur", parent: "Bali", country: "Indonesia" },
    { name: "Nusa Dua", parent: "Bali", country: "Indonesia" },
    { name: "Ari Atoll", parent: "Maldives", country: "Maldives" },
    { name: "Baa Atoll", parent: "Maldives", country: "Maldives" },
    { name: "Maafushi", parent: "Maldives", country: "Maldives" },
    { name: "North Malé Atoll", parent: "Maldives", country: "Maldives" },
    { name: "South Malé Atoll", parent: "Maldives", country: "Maldives" }
];

/**
 * Priority-sorted destination match entries:
 * 1: Sub-locations / neighborhoods
 * 2: Cities / primary destinations
 * 3: Regions
 * 4: Countries
 * 5: Continents
 * Within each priority, longer patterns match first so specific places always take precedence!
 */
const SORTED_DESTINATION_ENTRIES = [];
for (const d of DESTINATION_CATALOG) {
    let priority = 2;
    if (d.parent) priority = 1;
    else if (d.isRegion) priority = 3;
    else if (d.isCountry) priority = 4;
    else if (d.isContinent) priority = 5;

    const patterns = [d.name.toLowerCase(), ...(d.aliases || []).map(a => a.toLowerCase())];
    for (const p of patterns) {
        SORTED_DESTINATION_ENTRIES.push({ pattern: p, dest: d, priority, length: p.length });
    }
}
SORTED_DESTINATION_ENTRIES.sort((a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority;
    return b.length - a.length;
});

/**
 * Matches a destination from user query text against the DESTINATION_CATALOG using word boundaries.
 * Guarantees that specific cities and sub-locations take precedence over broad countries.
 */
function matchDestination(queryText) {
    if (!queryText || typeof queryText !== 'string') return null;
    const qLower = queryText.toLowerCase();

    for (const entry of SORTED_DESTINATION_ENTRIES) {
        const regex = new RegExp(`\\b${escapeRegex(entry.pattern)}\\b`, 'i');
        if (regex.test(qLower)) {
            return entry.dest;
        }
    }
    return null;
}

/**
 * Finds all non-overlapping destination matches in a search query
 */
function findDestinationsInQuery(queryText) {
    if (!queryText || typeof queryText !== 'string') return [];
    const qLower = queryText.toLowerCase();
    const matched = [];
    const occupied = new Array(qLower.length).fill(false);

    for (const entry of SORTED_DESTINATION_ENTRIES) {
        const regex = new RegExp(`\\b${escapeRegex(entry.pattern)}\\b`, 'gi');
        let m;
        while ((m = regex.exec(qLower)) !== null) {
            const start = m.index;
            const end = m.index + m[0].length;
            let isFree = true;
            for (let i = start; i < end; i++) {
                if (occupied[i]) {
                    isFree = false;
                    break;
                }
            }
            if (isFree) {
                for (let i = start; i < end; i++) {
                    occupied[i] = true;
                }
                matched.push({
                    start,
                    end,
                    pattern: entry.pattern,
                    dest: entry.dest,
                    raw: queryText.substring(start, end)
                });
            }
        }
    }
    matched.sort((a, b) => a.start - b.start);
    return matched;
}

/**
 * Builds standard search field conditions across title, location, country, category, tags, and description
 */
function buildTermFieldConditions(term) {
    if (!term || typeof term !== 'string' || !term.trim()) return [];
    const escaped = escapeRegex(term.trim());
    const rx = { $regex: escaped, $options: 'i' };
    return [
        { title: rx },
        { location: rx },
        { country: rx },
        { category: rx },
        { tags: rx },
        { description: rx }
    ];
}

/**
 * Builds destination conditions taking catalog hierarchy, aliases, and sub-locations into account
 */
function buildDestinationConditions(dest) {
    const conditions = [];
    // Primary name across relevant fields
    conditions.push(...buildTermFieldConditions(dest.name));

    // Aliases across relevant fields
    if (Array.isArray(dest.aliases)) {
        for (const alias of dest.aliases) {
            conditions.push(...buildTermFieldConditions(alias));
        }
    }

    // Continent multi-country matching
    if (dest.isContinent && Array.isArray(dest.countries)) {
        conditions.push({ country: { $in: dest.countries } });
    }

    // Region locations matching
    if (dest.isRegion && Array.isArray(dest.locations)) {
        for (const loc of dest.locations) {
            conditions.push({ location: { $regex: escapeRegex(loc), $options: 'i' } });
        }
    }

    // Sub-locations under this destination in catalog (e.g. Candolim under Goa, Pawna Lake under Lonavala)
    const subLocations = DESTINATION_CATALOG.filter(d => d.parent && d.parent.toLowerCase() === dest.name.toLowerCase());
    for (const sub of subLocations) {
        conditions.push({ location: { $regex: escapeRegex(sub.name), $options: 'i' } });
        if (Array.isArray(sub.aliases)) {
            for (const alias of sub.aliases) {
                conditions.push({ location: { $regex: escapeRegex(alias), $options: 'i' } });
            }
        }
    }

    return conditions;
}

/**
 * Builds comprehensive MongoDB filter for Standard Search.
 * Searches title, location, country, category, tags, and description.
 * Interprets multi-destination queries (e.g. "Lonavala Dubai") as either destination ($or).
 * Combines cleanly with category filtering.
 * Preserves standard search behavior without injecting budget constraints.
 */
function buildStandardSearchFilter(search, category) {
    const filter = {};
    if (category && category !== 'all') {
        filter.category = category;
    }

    if (!search || typeof search !== 'string' || !search.trim()) {
        return filter;
    }

    const trimmed = search.trim();

    // 1. Detect destinations in query
    const detectedDests = findDestinationsInQuery(trimmed);

    // If 2 or more distinct destinations are present (e.g. "Lonavala Dubai", "Goa Manali")
    if (detectedDests.length >= 2) {
        const orClauses = [];
        const seenKeys = new Set();
        for (const d of detectedDests) {
            const conds = buildDestinationConditions(d.dest);
            for (const c of conds) {
                const k = JSON.stringify(c);
                if (!seenKeys.has(k)) {
                    seenKeys.add(k);
                    orClauses.push(c);
                }
            }
        }
        filter.$or = orClauses;
        return filter;
    }

    // If 1 destination was detected
    if (detectedDests.length === 1) {
        const dest = detectedDests[0].dest;
        const destConditions = buildDestinationConditions(dest);
        const wholePhraseConditions = buildTermFieldConditions(trimmed);

        const combined = [...wholePhraseConditions];
        const seenKeys = new Set(wholePhraseConditions.map(c => JSON.stringify(c)));
        for (const cond of destConditions) {
            const k = JSON.stringify(cond);
            if (!seenKeys.has(k)) {
                seenKeys.add(k);
                combined.push(cond);
            }
        }
        filter.$or = combined;
        return filter;
    }

    // If no catalog destinations were detected, check if user separated multiple terms with commas, semicolons, slashes, or "or"
    const separatedParts = trimmed.split(/[,;/]|\b(?:or)\b/i).map(s => s.trim()).filter(Boolean);
    if (separatedParts.length >= 2) {
        const orClauses = [];
        const seenKeys = new Set();
        for (const part of separatedParts) {
            const conds = buildTermFieldConditions(part);
            for (const c of conds) {
                const k = JSON.stringify(c);
                if (!seenKeys.has(k)) {
                    seenKeys.add(k);
                    orClauses.push(c);
                }
            }
        }
        filter.$or = orClauses;
        return filter;
    }

    // Standard single search phrase across title, location, country, category, tags, description
    filter.$or = buildTermFieldConditions(trimmed);
    return filter;
}

/**
 * Determines whether an error is transient (e.g. 408, 429, 500, 502, 503, 504, timeout)
 */
function isTransientError(err) {
    if (!err) return false;
    const status = err.status || err.statusCode || err.code || (err.error && (err.error.code || err.error.status)) || (err.response && err.response.status);
    if (status === 408 || status === 429 || status === 500 || status === 502 || status === 503 || status === 504) return true;
    if (status === 'DEADLINE_EXCEEDED' || status === 'RESOURCE_EXHAUSTED' || status === 'UNAVAILABLE' || status === 'INTERNAL') return true;
    if (err.name === 'AbortError' || err.name === 'TimeoutError') return true;
    const msg = typeof err === 'string' ? err : (err.message || String(err));
    return /\b(408|429|500|502|503|504|DEADLINE_EXCEEDED|RESOURCE_EXHAUSTED|UNAVAILABLE|INTERNAL|ETIMEDOUT|ECONNRESET|ECONNREFUSED)\b/i.test(msg) ||
           /deadline\s*expired/i.test(msg) ||
           /timeout/i.test(msg) ||
           /aborted/i.test(msg);
}

/**
 * Determines whether an error is permanent (e.g. 400, 401, 403, 404)
 */
function isPermanentError(err) {
    if (!err) return false;
    const status = err.status || err.statusCode || err.code || (err.error && (err.error.code || err.error.status)) || (err.response && err.response.status);
    if (status === 400 || status === 401 || status === 403 || status === 404) return true;
    if (status === 'INVALID_ARGUMENT' || status === 'PERMISSION_DENIED' || status === 'NOT_FOUND' || status === 'UNAUTHENTICATED') return true;
    const msg = typeof err === 'string' ? err : (err.message || String(err));
    return /\b(400|401|403|404|INVALID_ARGUMENT|PERMISSION_DENIED|NOT_FOUND|UNAUTHENTICATED|API_KEY_INVALID|API_KEY_EXPIRED)\b/i.test(msg);
}

/**
 * Cleans and parses raw JSON response from Gemini
 */
function parseGeminiResponse(rawText) {
    if (!rawText || typeof rawText !== 'string') {
        throw new Error("Empty response from AI model.");
    }
    let cleaned = rawText.trim();
    if (cleaned.startsWith("```")) {
        cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
    }
    return JSON.parse(cleaned);
}

/**
 * Canonicalizes category name against ALLOWED_CATEGORIES
 */
function canonicalizeCategory(cat) {
    if (!cat || typeof cat !== 'string') return null;
    const trimmed = cat.trim();
    const directMatch = ALLOWED_CATEGORIES.find(c => c.toLowerCase() === trimmed.toLowerCase());
    if (directMatch) return directMatch;
    // Singular / plural variations (e.g. "Beach House" -> "Beach Houses", "Cottage" -> "Cottages", "Villa" -> "Villas")
    const relaxed = ALLOWED_CATEGORIES.find(c =>
        c.toLowerCase().replace(/s$/, '') === trimmed.toLowerCase().replace(/s$/, '')
    );
    return relaxed || null;
}

/**
 * Safe deterministic fallback parser for straightforward queries or when Gemini is unavailable.
 * Seamlessly handles any destination across all 120 listings, natural budget expressions,
 * and separates hard constraints from soft property-type and thematic preferences.
 */
function deterministicParse(query) {
    if (!query || typeof query !== 'string') return null;
    const qLower = query.toLowerCase().trim();

    const intent = {
        destination: {
            city: null,
            region: null,
            country: null,
            countries: [],
            isExplicit: false
        },
        category: null,
        propertyTypeSynonyms: [],
        budget: {
            minPrice: null,
            maxPrice: null,
            isExplicit: false,
            preferAffordable: false
        },
        themes: [],
        intentSummary: "",
        unsupportedPreferences: [],
        isAmbiguous: false,
        location: null,
        country: null,
        minPrice: null,
        maxPrice: null,
        keywords: null
    };

    // 1. Natural Budget Extraction
    const budgetInfo = extractNaturalBudget(qLower);
    if (budgetInfo.isExplicit) {
        intent.budget.minPrice = budgetInfo.minPrice;
        intent.budget.maxPrice = budgetInfo.maxPrice;
        intent.budget.isExplicit = true;
        intent.minPrice = budgetInfo.minPrice;
        intent.maxPrice = budgetInfo.maxPrice;
    }

    if (/\b(cheap|affordable|budget|inexpensive|nothing\s+too\s+expensive|not\s+too\s+expensive|pocket[- ]friendly|economical)\b/i.test(qLower)) {
        intent.budget.preferAffordable = true;
    }

    // 2. Comprehensive Destination Matching
    const matchedDest = matchDestination(qLower);
    if (matchedDest) {
        intent.destination.isExplicit = true;
        if (matchedDest.isContinent) {
            intent.destination.region = matchedDest.name;
            intent.destination.countries = [...(matchedDest.countries || [])];
        } else if (matchedDest.isCountry) {
            intent.destination.country = matchedDest.name;
            intent.country = matchedDest.name;
        } else if (matchedDest.isRegion) {
            intent.destination.city = matchedDest.name;
            intent.destination.country = matchedDest.country;
            intent.location = matchedDest.name;
            intent.country = matchedDest.country;
        } else if (matchedDest.parent) {
            intent.destination.city = matchedDest.name;
            intent.destination.region = matchedDest.parent;
            intent.destination.country = matchedDest.country;
            intent.location = matchedDest.name;
            intent.country = matchedDest.country;
        } else {
            intent.destination.city = matchedDest.name;
            intent.destination.country = matchedDest.country;
            intent.location = matchedDest.name;
            intent.country = matchedDest.country;
        }
    }

    // 3. Property Type & Category Extraction (Strictly distinct from generic words like 'stay' or 'accommodation')
    if (/\b(beach\s*house|beach\s*houses|beachfront\s*villa|beach\s*bungalow|beach\s*shack|beach\s*propert(?:y|ies))\b/i.test(qLower)) {
        intent.category = "Beach Houses";
        intent.propertyTypeSynonyms.push("beach house", "beachfront");
        intent.themes.push("beach");
    } else if (/\b(beach|beachfront|seaside|oceanfront|coastal)\b/i.test(qLower)) {
        // Soft beach atmosphere theme (does not enforce exact category 'Beach Houses')
        intent.themes.push("beach", "ocean");
    }

    if (/\b(villa|villas|mansion)\b/i.test(qLower)) {
        if (!intent.category) intent.category = "Villas";
        intent.propertyTypeSynonyms.push("villa");
    }
    if (/\b(cottage|cottages|cabin|cabins|chalet|chalets)\b/i.test(qLower)) {
        if (!intent.category) intent.category = "Cottages";
        intent.propertyTypeSynonyms.push("cottage", "cabin", "chalet");
    }
    if (/\b(farm|farms|farm\s*stay|ranch|farmhouse)\b/i.test(qLower)) {
        intent.category = "Farms";
        intent.propertyTypeSynonyms.push("farm", "farm stay");
    }
    if (/\b(camp|camping|treehouse|tent|tents|glamping)\b/i.test(qLower)) {
        intent.category = "Camping";
        intent.propertyTypeSynonyms.push("camping", "tent", "treehouse", "glamping");
    }
    if (/\b(castle|castles|fort|palace|heritage|haveli)\b/i.test(qLower)) {
        intent.category = "Castles";
        intent.propertyTypeSynonyms.push("castle", "historic", "haveli");
    }
    if (/\b(arctic|ski|skiing|snow|slopes|winter)\b/i.test(qLower)) {
        intent.category = "Arctic";
        intent.propertyTypeSynonyms.push("chalet", "ski");
        intent.themes.push("cold", "snow", "ski");
    }
    if (/\b(luxury|luxurious|5\s*star|resort|penthouse)\b/i.test(qLower)) {
        if (!intent.category) intent.category = "Luxury";
        intent.propertyTypeSynonyms.push("luxury", "resort", "penthouse");
        intent.themes.push("luxury");
    }
    if (/\b(apartment|apartments|flat|flats|loft|lofts|condo|condos|brownstone|palazzo)\b/i.test(qLower)) {
        if (!intent.category) intent.category = "Apartments";
        intent.propertyTypeSynonyms.push("apartment", "loft", "condo", "flat");
        intent.themes.push("city");
    }
    if (/\b(room|rooms|suite|suites)\b/i.test(qLower) && !intent.category) {
        intent.category = "Rooms";
        intent.propertyTypeSynonyms.push("room", "suite");
    }

    // 4. Atmosphere & Thematic Keywords
    if (/\b(peaceful|quiet|serene|tranquil|relaxing|unwind)\b/i.test(qLower)) intent.themes.push("peaceful", "relaxing");
    if (/\b(mountain|mountains|hills|hillside|valley|alps)\b/i.test(qLower)) intent.themes.push("mountain");
    if (/\b(nature|surrounded\s+by\s+nature|greenery|forest|woods|treetops|outdoor)\b/i.test(qLower)) intent.themes.push("nature");
    if (/\b(romantic|couples?|honeymoon|anniversary)\b/i.test(qLower)) intent.themes.push("romantic", "couples");
    if (/\b(countryside|rural|country|village)\b/i.test(qLower)) intent.themes.push("countryside");
    if (/\b(lake|lakeside|river|kayak|fishing)\b/i.test(qLower)) intent.themes.push("lake");
    if (/\b(family|kids|family\s+vacation|group)\b/i.test(qLower)) intent.themes.push("family-friendly");
    if (/\b(scenic|view|views|panoramic)\b/i.test(qLower)) intent.themes.push("scenic", "views");
    if (/\b(cold|chilly|snow)\b/i.test(qLower)) intent.themes.push("cold");

    // 5. Unsupported preferences check (for honest user feedback)
    if (/\b(pool|swimming\s+pool|private\s+pool)\b/i.test(qLower)) intent.unsupportedPreferences.push("swimming pool");
    if (/\b(wi-?fi|internet)\b/i.test(qLower)) intent.unsupportedPreferences.push("Wi-Fi");
    if (/\b(pet|pets|pet[- ]friendly|dogs?)\b/i.test(qLower)) intent.unsupportedPreferences.push("pet-friendly");
    if (/\b(breakfast|food|meals)\b/i.test(qLower)) intent.unsupportedPreferences.push("breakfast included");
    if (/\b(ac|air\s*conditioning)\b/i.test(qLower)) intent.unsupportedPreferences.push("air conditioning");

    intent.propertyTypeSynonyms = [...new Set(intent.propertyTypeSynonyms)];
    intent.themes = [...new Set(intent.themes)];
    intent.unsupportedPreferences = [...new Set(intent.unsupportedPreferences)];

    // 6. Build Human-Readable Intent Summary
    const parts = [];
    if (intent.budget.preferAffordable) parts.push("Affordable");
    if (intent.category) parts.push(intent.category);
    if (intent.themes.length > 0) parts.push(intent.themes.slice(0, 2).join(", "));
    if (intent.destination.city) parts.push(`in ${intent.destination.city}`);
    else if (intent.destination.region) parts.push(`in ${intent.destination.region}`);
    else if (intent.destination.country) parts.push(`in ${intent.destination.country}`);
    if (intent.budget.maxPrice) parts.push(`under ₹${intent.budget.maxPrice.toLocaleString('en-IN')}`);
    intent.intentSummary = parts.length > 0 ? parts.join(" ") : `Search for "${query}"`;

    const hasAnyCriteria = Boolean(
        intent.destination.city ||
        intent.destination.region ||
        intent.destination.country ||
        (intent.destination.countries && intent.destination.countries.length > 0) ||
        intent.category ||
        intent.propertyTypeSynonyms.length > 0 ||
        intent.budget.minPrice !== null ||
        intent.budget.maxPrice !== null ||
        intent.budget.preferAffordable ||
        intent.themes.length > 0
    );

    if (!hasAnyCriteria) {
        intent.isAmbiguous = true;
    }

    return intent;
}

/**
 * Validates, sanitizes, and normalizes intent object
 */
function validateSearchCriteria(rawCriteria) {
    if (!rawCriteria || typeof rawCriteria !== 'object' || Array.isArray(rawCriteria)) {
        return { isValid: false, reason: "Search criteria must be a valid JSON object." };
    }

    const validated = {
        category: null,
        location: null,
        country: null,
        minPrice: null,
        maxPrice: null,
        keywords: null,
        destination: {
            city: null,
            region: null,
            country: null,
            countries: [],
            isExplicit: false
        },
        propertyTypeSynonyms: [],
        budget: {
            minPrice: null,
            maxPrice: null,
            isExplicit: false,
            preferAffordable: false
        },
        themes: [],
        intentSummary: "",
        unsupportedPreferences: [],
        isAmbiguous: false
    };

    // 1. Validate Category
    const rawCat = rawCriteria.category;
    if (rawCat !== null && rawCat !== undefined && rawCat !== '') {
        if (typeof rawCat !== 'string') {
            return { isValid: false, reason: "Category must be a string." };
        }
        const canonical = canonicalizeCategory(rawCat);
        if (!canonical) {
            return { isValid: false, reason: `Invalid category: "${rawCat.trim()}".` };
        }
        validated.category = canonical;
    }

    // 2. Validate Prices
    let rawMin = rawCriteria.minPrice;
    if (rawMin === undefined && rawCriteria.budget && rawCriteria.budget.minPrice !== undefined) {
        rawMin = rawCriteria.budget.minPrice;
    }
    if (rawMin !== null && rawMin !== undefined && rawMin !== '') {
        const minP = parsePrice(rawMin);
        if (Number.isNaN(minP)) {
            return { isValid: false, reason: "minPrice must be a finite, non-negative number." };
        }
        validated.minPrice = minP;
        validated.budget.minPrice = minP;
        validated.budget.isExplicit = true;
    }

    let rawMax = rawCriteria.maxPrice;
    if (rawMax === undefined && rawCriteria.budget && rawCriteria.budget.maxPrice !== undefined) {
        rawMax = rawCriteria.budget.maxPrice;
    }
    if (rawMax !== null && rawMax !== undefined && rawMax !== '') {
        const maxP = parsePrice(rawMax);
        if (Number.isNaN(maxP)) {
            return { isValid: false, reason: "maxPrice must be a finite, non-negative number." };
        }
        validated.maxPrice = maxP;
        validated.budget.maxPrice = maxP;
        validated.budget.isExplicit = true;
    }

    if (validated.minPrice !== null && validated.maxPrice !== null) {
        if (validated.minPrice > validated.maxPrice) {
            return { isValid: false, reason: `minPrice (${validated.minPrice}) cannot be greater than maxPrice (${validated.maxPrice}).` };
        }
    }

    if (rawCriteria.budget && typeof rawCriteria.budget === 'object') {
        if (rawCriteria.budget.preferAffordable) {
            validated.budget.preferAffordable = true;
        }
    }

    // 3. Validate Destination & Location Fields
    let rawLoc = rawCriteria.location;
    if (!rawLoc && rawCriteria.destination && rawCriteria.destination.city) {
        rawLoc = rawCriteria.destination.city;
    }
    if (rawLoc !== null && rawLoc !== undefined && rawLoc !== '') {
        if (typeof rawLoc !== 'string') return { isValid: false, reason: "location must be a string." };
        const trimmed = rawLoc.trim();
        if (trimmed.length > MAX_STRING_LENGTH) {
            return { isValid: false, reason: `location exceeds the maximum allowed length of ${MAX_STRING_LENGTH} characters.` };
        }
        if (trimmed.length > 0) {
            validated.location = trimmed;
            validated.destination.city = trimmed;
            validated.destination.isExplicit = true;
        }
    }

    let rawCountry = rawCriteria.country;
    if (!rawCountry && rawCriteria.destination && rawCriteria.destination.country) {
        rawCountry = rawCriteria.destination.country;
    }
    if (rawCountry !== null && rawCountry !== undefined && rawCountry !== '') {
        if (typeof rawCountry !== 'string') return { isValid: false, reason: "country must be a string." };
        const trimmed = rawCountry.trim();
        if (trimmed.length > MAX_STRING_LENGTH) {
            return { isValid: false, reason: `country exceeds the maximum allowed length of ${MAX_STRING_LENGTH} characters.` };
        }
        if (trimmed.length > 0) {
            validated.country = trimmed;
            validated.destination.country = trimmed;
            validated.destination.isExplicit = true;
        }
    }

    if (rawCriteria.destination && rawCriteria.destination.region && typeof rawCriteria.destination.region === 'string') {
        validated.destination.region = rawCriteria.destination.region.trim().slice(0, MAX_STRING_LENGTH);
        validated.destination.isExplicit = true;
    }

    if (rawCriteria.destination && Array.isArray(rawCriteria.destination.countries)) {
        validated.destination.countries = rawCriteria.destination.countries
            .filter(c => typeof c === 'string' && c.trim().length > 0)
            .map(c => c.trim().slice(0, MAX_STRING_LENGTH));
        if (validated.destination.countries.length > 0) {
            validated.destination.isExplicit = true;
        }
    }

    if (rawCriteria.keywords !== null && rawCriteria.keywords !== undefined && rawCriteria.keywords !== '') {
        if (typeof rawCriteria.keywords !== 'string') return { isValid: false, reason: "keywords must be a string." };
        const trimmed = rawCriteria.keywords.trim();
        if (trimmed.length > MAX_STRING_LENGTH) {
            return { isValid: false, reason: `keywords exceeds the maximum allowed length of ${MAX_STRING_LENGTH} characters.` };
        }
        if (trimmed.length > 0) {
            validated.keywords = trimmed;
            validated.themes.push(...trimmed.split(/\s+/).filter(w => w.length > 2));
        }
    }

    // 4. Validate Property Type Synonyms, Themes, Unsupported Preferences
    if (Array.isArray(rawCriteria.propertyTypeSynonyms)) {
        validated.propertyTypeSynonyms = rawCriteria.propertyTypeSynonyms
            .filter(s => typeof s === 'string' && s.trim().length > 0)
            .map(s => s.trim().slice(0, 50));
    }

    if (Array.isArray(rawCriteria.themes)) {
        for (const t of rawCriteria.themes) {
            if (typeof t === 'string' && t.trim().length > 0) {
                validated.themes.push(t.trim().slice(0, 50));
            }
        }
    }

    if (Array.isArray(rawCriteria.unsupportedPreferences)) {
        validated.unsupportedPreferences = rawCriteria.unsupportedPreferences
            .filter(u => typeof u === 'string' && u.trim().length > 0)
            .map(u => u.trim().slice(0, 50));
    }

    validated.intentSummary = typeof rawCriteria.intentSummary === 'string' ? rawCriteria.intentSummary.trim().slice(0, 200) : "";
    validated.isAmbiguous = Boolean(rawCriteria.isAmbiguous);

    // 5. Ensure at least one search criterion exists
    const hasAnyCriteria = Boolean(
        validated.category ||
        validated.location ||
        validated.country ||
        validated.destination.region ||
        (validated.destination.countries && validated.destination.countries.length > 0) ||
        validated.minPrice !== null ||
        validated.maxPrice !== null ||
        validated.keywords ||
        validated.propertyTypeSynonyms.length > 0 ||
        validated.themes.length > 0 ||
        validated.budget.preferAffordable
    );

    if (!hasAnyCriteria) {
        return { isValid: false, reason: "All search criteria are null or empty." };
    }

    return { isValid: true, criteria: validated };
}

/**
 * Extracts normalized search tokens with singular/plural stemming, filler word filtering, and domain expansion
 */
function getSearchTokens(phrases) {
    if (!Array.isArray(phrases)) return [];
    const tokens = new Set();
    const GENERIC_FILLER = new Set([
        'view', 'views', 'stay', 'stays', 'place', 'places', 'spot', 'spots',
        'destination', 'destinations', 'area', 'areas', 'accommodation', 'accommodations',
        'property', 'properties', 'booking', 'bookings'
    ]);

    for (const phrase of phrases) {
        if (typeof phrase !== 'string') continue;
        const clean = phrase.trim().toLowerCase();
        if (clean.length < 3) continue;
        if (!GENERIC_FILLER.has(clean)) {
            tokens.add(clean);
        }
        // Domain expansions
        if (clean.includes('cold') || clean.includes('winter') || clean.includes('snow') || clean.includes('ski')) {
            tokens.add('arctic');
            tokens.add('snow');
            tokens.add('ski');
            tokens.add('slopes');
            tokens.add('chalet');
            tokens.add('alps');
        }
        if (clean.includes('mountain')) {
            tokens.add('mountain');
            tokens.add('alps');
            tokens.add('cabin');
            tokens.add('slopes');
            tokens.add('chalet');
        }
        if (clean.includes('beach') || clean.includes('coastal') || clean.includes('ocean')) {
            tokens.add('beach');
            tokens.add('beachfront');
            tokens.add('ocean');
            tokens.add('coastal');
        }
        // Singular stemming
        if (clean.endsWith('es') && clean.length > 4) {
            const s1 = clean.slice(0, -2);
            if (!GENERIC_FILLER.has(s1)) tokens.add(s1);
        } else if (clean.endsWith('s') && clean.length > 3) {
            const s = clean.slice(0, -1);
            if (!GENERIC_FILLER.has(s)) tokens.add(s);
        }
        // Word decomposition
        const words = clean.split(/\s+/).filter(w => w.length >= 3);
        for (const w of words) {
            if (!GENERIC_FILLER.has(w)) {
                tokens.add(w);
            }
        }
    }
    return [...tokens];
}

/**
 * Builds a strict hard constraints MongoDB filter (destination and price bounds ONLY).
 * Used when an exact property type does not exist in a destination so candidate listings
 * in that destination can be evaluated for reasonable thematic alternatives.
 */
function buildHardConstraintsFilter(validatedCriteria) {
    if (!validatedCriteria || typeof validatedCriteria !== 'object') {
        return null;
    }

    const conditions = [];

    // 1. Destination / Location Hard Constraint
    const dest = validatedCriteria.destination || {};
    if (dest.countries && dest.countries.length > 0) {
        conditions.push({ country: { $in: dest.countries } });
    } else if (validatedCriteria.location) {
        conditions.push({
            $or: [
                { location: { $regex: escapeRegex(validatedCriteria.location), $options: 'i' } },
                { country: { $regex: escapeRegex(validatedCriteria.location), $options: 'i' } }
            ]
        });
    } else if (validatedCriteria.country) {
        conditions.push({
            country: { $regex: escapeRegex(validatedCriteria.country), $options: 'i' }
        });
    } else if (dest.region) {
        conditions.push({
            $or: [
                { location: { $regex: escapeRegex(dest.region), $options: 'i' } },
                { country: { $regex: escapeRegex(dest.region), $options: 'i' } }
            ]
        });
    }

    // 2. Budget Hard Constraint
    const minP = (validatedCriteria.budget && validatedCriteria.budget.minPrice !== null)
        ? validatedCriteria.budget.minPrice
        : validatedCriteria.minPrice;
    const maxP = (validatedCriteria.budget && validatedCriteria.budget.maxPrice !== null)
        ? validatedCriteria.budget.maxPrice
        : validatedCriteria.maxPrice;

    if (minP !== null && minP !== undefined && maxP !== null && maxP !== undefined) {
        conditions.push({ price: { $gte: minP, $lte: maxP } });
    } else if (minP !== null && minP !== undefined) {
        conditions.push({ price: { $gte: minP } });
    } else if (maxP !== null && maxP !== undefined) {
        conditions.push({ price: { $lte: maxP } });
    }

    if (conditions.length === 0) return null;
    if (conditions.length === 1) return conditions[0];
    return { $and: conditions };
}

/**
 * Constructs a secure MongoDB candidate retrieval filter from validated criteria.
 * NEVER returns an unfiltered {} query.
 */
function buildMongoFilter(validatedCriteria) {
    if (!validatedCriteria || typeof validatedCriteria !== 'object') {
        return null;
    }

    const conditions = [];

    // Category condition
    if (validatedCriteria.category) {
        if (validatedCriteria.propertyTypeSynonyms && validatedCriteria.propertyTypeSynonyms.length > 0) {
            const catOr = [{ category: validatedCriteria.category }];
            const tokens = getSearchTokens([
                ...validatedCriteria.propertyTypeSynonyms,
                ...(validatedCriteria.themes || [])
            ]);
            for (const s of tokens) {
                if (s && s.length >= 3) {
                    const esc = escapeRegex(s);
                    catOr.push({ title: { $regex: esc, $options: 'i' } });
                    catOr.push({ description: { $regex: esc, $options: 'i' } });
                }
            }
            const matchingTags = tokens.filter(t => ALLOWED_TAGS.includes(t));
            if (matchingTags.length > 0) {
                catOr.push({ tags: { $in: matchingTags } });
            }
            conditions.push({ $or: catOr });
        } else {
            conditions.push({ category: validatedCriteria.category });
        }
    }

    // Price bounds condition
    const hasMin = validatedCriteria.minPrice !== null && validatedCriteria.minPrice !== undefined;
    const hasMax = validatedCriteria.maxPrice !== null && validatedCriteria.maxPrice !== undefined;
    if (hasMin || hasMax) {
        const priceCondition = {};
        if (hasMin) priceCondition.$gte = validatedCriteria.minPrice;
        if (hasMax) priceCondition.$lte = validatedCriteria.maxPrice;
        conditions.push({ price: priceCondition });
    }

    // Location condition
    if (validatedCriteria.location) {
        conditions.push({
            location: { $regex: escapeRegex(validatedCriteria.location), $options: 'i' }
        });
    }

    // Multi-country region (e.g. Europe) OR single country condition
    const dest = validatedCriteria.destination || {};
    if (dest.countries && dest.countries.length > 0) {
        conditions.push({
            country: { $in: dest.countries }
        });
    } else if (validatedCriteria.country) {
        conditions.push({
            country: { $regex: escapeRegex(validatedCriteria.country), $options: 'i' }
        });
    }

    // Keywords condition
    if (validatedCriteria.keywords) {
        const escaped = escapeRegex(validatedCriteria.keywords);
        conditions.push({
            $or: [
                { title: { $regex: escaped, $options: 'i' } },
                { description: { $regex: escaped, $options: 'i' } }
            ]
        });
    }

    // If no category and no location was provided, but themes/propertyTypeSynonyms or preferAffordable exist
    if (!validatedCriteria.category && !validatedCriteria.location && !validatedCriteria.country && !validatedCriteria.keywords && (!dest.countries || dest.countries.length === 0)) {
        const terms = [];
        for (const phrase of [...(validatedCriteria.propertyTypeSynonyms || []), ...(validatedCriteria.themes || [])]) {
            if (typeof phrase === 'string') {
                const words = phrase.split(/\s+/).filter(w => w.length >= 3);
                terms.push(...words);
                if (phrase.trim().length >= 3) {
                    terms.push(phrase.trim());
                }
            }
        }
        const uniqueTerms = [...new Set(terms)];

        const softOr = [];
        for (const t of uniqueTerms) {
            const esc = escapeRegex(t);
            softOr.push({ title: { $regex: esc, $options: 'i' } });
            softOr.push({ description: { $regex: esc, $options: 'i' } });
            if (ALLOWED_TAGS.includes(t.toLowerCase())) {
                softOr.push({ tags: t.toLowerCase() });
            }
        }
        if (validatedCriteria.budget && validatedCriteria.budget.preferAffordable) {
            softOr.push({ price: { $lte: 2500 } });
        }
        if (softOr.length > 0) {
            conditions.push({ $or: softOr });
        }
    }

    if (conditions.length === 0) {
        return null;
    }

    if (conditions.length === 1) {
        return conditions[0];
    }

    return { $and: conditions };
}

/**
 * Stage C: Relevance Ranking Algorithm
 * Combines hard constraints with hybrid soft scoring.
 * Correctly distinguishes exact matches from reasonable alternatives when no exact property-type match exists.
 */
function rankListings(listings, criteria, options = {}) {
    if (!Array.isArray(listings) || listings.length === 0 || !criteria) {
        return [];
    }

    const dest = criteria.destination || {};
    const destCity = (dest.city || criteria.location || '').toLowerCase();
    const destCountry = (dest.country || criteria.country || '').toLowerCase();
    const destRegion = (dest.region || '').toLowerCase();
    const destCountries = (dest.countries || []).map(c => c.toLowerCase());
    const isDestExplicit = dest.isExplicit || Boolean(criteria.location || criteria.country || destCountries.length > 0);

    const budget = criteria.budget || {};
    const minP = budget.minPrice !== null && budget.minPrice !== undefined ? budget.minPrice : criteria.minPrice;
    const maxP = budget.maxPrice !== null && budget.maxPrice !== undefined ? budget.maxPrice : criteria.maxPrice;
    const preferAffordable = Boolean(budget.preferAffordable);

    const targetCategory = criteria.category ? criteria.category.toLowerCase() : null;
    const uniqueSynonyms = getSearchTokens(criteria.propertyTypeSynonyms || []);
    const uniqueThemes = getSearchTokens(criteria.themes || []);
    const hasSpecificTypeRequested = Boolean(targetCategory || uniqueSynonyms.length > 0);

    // 1. Strictly enforce hard constraints (destination & budget)
    const qualifying = [];
    for (const listing of listings) {
        const listingLoc = (listing.location || '').toLowerCase();
        const listingCnt = (listing.country || '').toLowerCase();
        const listingPrice = Number(listing.price);

        // Destination Hard Constraint
        if (isDestExplicit) {
            let destMatched = false;
            if (destCountries.length > 0) {
                destMatched = destCountries.some(c => listingCnt.includes(c) || listingLoc.includes(c));
            } else if (destCity) {
                destMatched = listingLoc.includes(destCity) || listingCnt.includes(destCity);
            } else if (destCountry) {
                destMatched = listingCnt.includes(destCountry) || listingLoc.includes(destCountry);
            } else if (destRegion) {
                destMatched = listingLoc.includes(destRegion) || listingCnt.includes(destRegion);
            }
            if (!destMatched) {
                continue; // Violates explicit destination hard constraint
            }
        }

        // Budget Hard Constraints
        if (maxP !== null && maxP !== undefined && listingPrice > maxP) {
            continue; // Violates max budget constraint
        }
        if (minP !== null && minP !== undefined && listingPrice < minP) {
            continue; // Violates min budget constraint
        }

        qualifying.push(listing);
    }

    if (qualifying.length === 0) {
        return [];
    }

    // 2. Check if qualifying listings contain exact matches for the requested property type
    let exactTypeMatchesCount = 0;
    if (hasSpecificTypeRequested) {
        for (const l of qualifying) {
            const lTitle = (l.title || '').toLowerCase();
            const lDesc = (l.description || '').toLowerCase();
            const lCat = (l.category || '').toLowerCase();
            const lTags = Array.isArray(l.tags) ? l.tags.map(t => String(t).toLowerCase()) : [];
            const isCatMatch = targetCategory && lCat === targetCategory;
            const isSynMatch = uniqueSynonyms.some(s => lTitle.includes(s) || lDesc.includes(s));
            const isTagMatch = lTags.some(t => uniqueSynonyms.includes(t) || (targetCategory && (
                targetCategory.includes(t) ||
                (t === 'beach' && targetCategory.includes('beach')) ||
                (t === 'mountain' && targetCategory.includes('arctic'))
            )));
            if (isCatMatch || isSynMatch || isTagMatch) {
                exactTypeMatchesCount++;
            }
        }
    }

    // Determine alternative mode: requested specific property type has 0 exact matches in this destination
    const isAlternativeMode = Boolean(options.isAlternative || (hasSpecificTypeRequested && exactTypeMatchesCount === 0));

    // 3. Score qualifying listings
    const scored = [];
    for (const listing of qualifying) {
        const listingLoc = (listing.location || '').toLowerCase();
        const listingCnt = (listing.country || '').toLowerCase();
        const listingTitle = (listing.title || '').toLowerCase();
        const listingDesc = (listing.description || '').toLowerCase();
        const listingCat = (listing.category || '').toLowerCase();
        const listingPrice = Number(listing.price);
        const listingTags = Array.isArray(listing.tags) ? listing.tags.map(t => String(t).toLowerCase()) : [];

        let score = 0;
        const reasons = [];

        // Destination match boost
        if (destCity && listingLoc.includes(destCity)) {
            score += 30;
            reasons.push(`In ${listing.location}`);
        } else if (destCountries.length > 0 || (destCountry && listingCnt.includes(destCountry))) {
            score += 20;
            reasons.push(`In ${listing.country}`);
        }

        // Category match boost
        let hasTypeMatch = false;
        if (targetCategory && listingCat === targetCategory) {
            score += 35;
            hasTypeMatch = true;
            reasons.push(`Category: ${listing.category}`);
        }

        // Property type synonym boost
        for (const syn of uniqueSynonyms) {
            if (listingTitle.includes(syn)) {
                score += 35;
                hasTypeMatch = true;
                reasons.push(`Title matches '${syn}'`);
                break;
            } else if (listingDesc.includes(syn)) {
                score += 15;
                hasTypeMatch = true;
                reasons.push(`Description mentions '${syn}'`);
                break;
            }
        }

        // Tag match boost
        for (const t of listingTags) {
            const matchesSyn = uniqueSynonyms.includes(t);
            const matchesTheme = uniqueThemes.includes(t);
            const matchesCat = targetCategory && (
                targetCategory.includes(t) ||
                (t === 'beach' && targetCategory.includes('beach')) ||
                (t === 'mountain' && (targetCategory.includes('arctic') || targetCategory.includes('camping'))) ||
                (t === 'city' && (targetCategory.includes('apartments') || targetCategory.includes('cities')))
            );
            if (matchesSyn || matchesTheme || matchesCat) {
                score += 25;
                if (matchesSyn || matchesCat) {
                    hasTypeMatch = true;
                }
                reasons.push(`Tagged '${t}'`);
                break;
            }
        }

        // Theme match in title or description
        for (const theme of uniqueThemes) {
            if (listingTitle.includes(theme)) {
                score += 20;
                reasons.push(`Title features '${theme}'`);
            } else if (listingDesc.includes(theme)) {
                score += 10;
                reasons.push(`Features '${theme}'`);
            }
        }

        // Cold / winter / mountain theme synergy
        if (uniqueThemes.includes('cold') || uniqueThemes.includes('snow') || uniqueThemes.includes('winter') || uniqueThemes.includes('ski') || uniqueThemes.includes('mountain')) {
            if (listingCat === 'arctic' || listingDesc.includes('alps') || listingDesc.includes('slopes') || listingTitle.includes('ski') || listingTitle.includes('chalet')) {
                score += 35;
                reasons.push(`Alpine mountain retreat`);
            } else if (listingTitle.includes('mountain') || listingDesc.includes('mountain') || listingTags.includes('mountain')) {
                score += 25;
                reasons.push(`Mountain setting`);
            } else if (listingLoc.includes('los angeles') || listingLoc.includes('cancun') || listingLoc.includes('maldives') || listingLoc.includes('bali')) {
                score -= 30; // Tropical destinations penalized for cold requests
            }
        }

        // Affordability preference scoring
        if (preferAffordable) {
            if (listingPrice <= 2500) {
                score += 25;
                reasons.push(`Affordable rate (₹${listingPrice.toLocaleString('en-IN')})`);
            } else if (listingPrice <= 4000) {
                score += 15;
                reasons.push(`Moderate rate (₹${listingPrice.toLocaleString('en-IN')})`);
            } else if (listingPrice > 8000) {
                score -= 15;
            }
        }

        // Baseline quality boost for broad location searches
        if (!hasSpecificTypeRequested && score === 30) {
            score += 10;
        }

        // Legacy keyword match fallback
        if (criteria.keywords) {
            const kw = criteria.keywords.toLowerCase();
            if (listingTitle.includes(kw) || listingDesc.includes(kw)) {
                score += 20;
                reasons.push(`Matches '${criteria.keywords}'`);
            }
        }

        // If specific property type was requested and exact matches exist, omit non-matching listings
        if (hasSpecificTypeRequested && !isAlternativeMode && !hasTypeMatch) {
            continue;
        }

        // If in alternative mode (e.g. camping in Goa), only include listings that have thematic synergy
        if (isAlternativeMode) {
            const isThematicSynergy = listingTags.some(t => ['nature', 'peaceful', 'beach', 'mountain', 'countryside'].includes(t)) ||
                                      listingCat === 'cottages' || listingCat === 'beach houses' || listingCat === 'farms' ||
                                      listingDesc.includes('nature') || listingDesc.includes('outdoor') || listingDesc.includes('garden') || listingDesc.includes('tree');
            if (!isThematicSynergy) {
                continue;
            }
            score += 20;
        }

        if (score >= 15) {
            let matchReason = reasons.slice(0, 3).join(" • ");
            if (isAlternativeMode) {
                const destDisplay = criteria.destination?.city || criteria.destination?.region || criteria.destination?.country || criteria.location || (listing.location.includes(',') ? listing.location.split(',')[1].trim() : listing.location);
                const locSub = listing.location.includes(',') ? listing.location.split(',')[0].trim() : listing.location;
                const requestedTypeName = criteria.category || criteria.propertyTypeSynonyms?.[0] || 'requested stay';
                matchReason = `Alternative in ${locSub}: Nature stay (No exact ${requestedTypeName} in ${destDisplay})`;
            } else if (reasons.length === 0) {
                matchReason = `In ${listing.location}`;
            }

            scored.push({
                listing,
                score,
                matchReason,
                isAlternative: isAlternativeMode
            });
        }
    }

    scored.sort((a, b) => {
        if (b.score !== a.score) {
            return b.score - a.score;
        }
        if (preferAffordable) {
            return (a.listing.price || 0) - (b.listing.price || 0);
        }
        return 0;
    });

    return scored.map(s => {
        const l = s.listing;
        l._matchReason = s.matchReason;
        l._relevanceScore = s.score;
        l._isAlternative = s.isAlternative;
        return l;
    });
}

/**
 * Diagnostics & Honest Explanation Generator
 */
async function diagnoseEmptyResults(ListingModel, criteria, query) {
    const dest = criteria.destination || {};
    const city = dest.city || criteria.location;
    const country = dest.country || criteria.country;
    const countries = dest.countries || [];
    const maxP = (criteria.budget && criteria.budget.maxPrice !== null) ? criteria.budget.maxPrice : criteria.maxPrice;
    const cat = criteria.category;

    const ALL_DESTINATIONS_HINT = "Stay-Scape features 120 curated stays across Goa, Mumbai, Lonavala, Manali, Shimla, Kashmir, Jaipur, Udaipur, Kerala, Bali, Thailand, Maldives, Paris, Rome, Santorini, Amsterdam, Swiss Alps, New York, Tokyo, Sydney, and Dubai.";

    if (countries.length > 0) {
        const count = await ListingModel.countDocuments({ country: { $in: countries } });
        if (count === 0) {
            return {
                reasonCode: "NO_DESTINATION_MATCH",
                message: `No stays are currently listed in ${dest.region || 'this region'}.`,
                suggestion: ALL_DESTINATIONS_HINT
            };
        }
        if (maxP !== null && maxP !== undefined) {
            const priceCount = await ListingModel.countDocuments({ country: { $in: countries }, price: { $lte: maxP } });
            if (priceCount === 0) {
                const lowest = await ListingModel.findOne({ country: { $in: countries } }).sort({ price: 1 }).lean();
                const lowestPrice = lowest ? `₹${lowest.price.toLocaleString('en-IN')}` : "higher";
                return {
                    reasonCode: "NO_PRICE_MATCH",
                    message: `Stays exist in ${dest.region || 'this region'}, but none under ₹${maxP.toLocaleString('en-IN')} /night.`,
                    suggestion: `Properties in ${dest.region || 'this region'} start from ${lowestPrice} /night. Consider increasing your budget.`
                };
            }
        }
    } else if (city) {
        const cityCount = await ListingModel.countDocuments({
            $or: [
                { location: { $regex: escapeRegex(city), $options: 'i' } },
                { country: { $regex: escapeRegex(city), $options: 'i' } }
            ]
        });
        if (cityCount === 0) {
            return {
                reasonCode: "NO_DESTINATION_MATCH",
                message: `No stays are currently listed in ${city}.`,
                suggestion: ALL_DESTINATIONS_HINT
            };
        }

        if (maxP !== null && maxP !== undefined) {
            const priceCount = await ListingModel.countDocuments({
                $and: [
                    {
                        $or: [
                            { location: { $regex: escapeRegex(city), $options: 'i' } },
                            { country: { $regex: escapeRegex(city), $options: 'i' } }
                        ]
                    },
                    { price: { $lte: maxP } }
                ]
            });
            if (priceCount === 0) {
                const lowestInCity = await ListingModel.findOne({
                    $or: [
                        { location: { $regex: escapeRegex(city), $options: 'i' } },
                        { country: { $regex: escapeRegex(city), $options: 'i' } }
                    ]
                }).sort({ price: 1 }).lean();
                const lowestPrice = lowestInCity ? `₹${lowestInCity.price.toLocaleString('en-IN')}` : "higher";
                return {
                    reasonCode: "NO_PRICE_MATCH",
                    message: `Stays exist in ${city}, but none under ₹${maxP.toLocaleString('en-IN')} /night.`,
                    suggestion: `Properties in ${city} start from ${lowestPrice} /night. Consider increasing your budget.`
                };
            }
        }
    } else if (country) {
        const countryCount = await ListingModel.countDocuments({
            country: { $regex: escapeRegex(country), $options: 'i' }
        });
        if (countryCount === 0) {
            return {
                reasonCode: "NO_DESTINATION_MATCH",
                message: `No stays are currently listed in ${country}.`,
                suggestion: ALL_DESTINATIONS_HINT
            };
        }

        if (maxP !== null && maxP !== undefined) {
            const priceCount = await ListingModel.countDocuments({
                country: { $regex: escapeRegex(country), $options: 'i' },
                price: { $lte: maxP }
            });
            if (priceCount === 0) {
                const lowestInCountry = await ListingModel.findOne({
                    country: { $regex: escapeRegex(country), $options: 'i' }
                }).sort({ price: 1 }).lean();
                const lowestPrice = lowestInCountry ? `₹${lowestInCountry.price.toLocaleString('en-IN')}` : "higher";
                return {
                    reasonCode: "NO_PRICE_MATCH",
                    message: `Stays exist in ${country}, but none under ₹${maxP.toLocaleString('en-IN')} /night.`,
                    suggestion: `Properties in ${country} start from ${lowestPrice} /night. Consider increasing your budget.`
                };
            }
        }
    }

    if (cat && maxP !== null && maxP !== undefined) {
        const catPriceCount = await ListingModel.countDocuments({
            category: cat,
            price: { $lte: maxP }
        });
        if (catPriceCount === 0) {
            return {
                reasonCode: "NO_CATEGORY_PRICE_MATCH",
                message: `No stays found in '${cat}' under ₹${maxP.toLocaleString('en-IN')} /night.`,
                suggestion: `Consider increasing your budget or exploring other accommodation styles.`
            };
        }
    }

    return {
        reasonCode: "NO_CRITERIA_MATCH",
        message: "No destinations matched all of your specified criteria.",
        suggestion: "Try searching with broader terms, adjusting your budget, or exploring by destination name."
    };
}

const DEFAULT_TIMEOUT_MS = 35000;
const DEFAULT_MAX_RETRIES = 2;
const DEFAULT_RETRY_INITIAL_DELAY_MS = 1000;

/**
 * Calls Gemini API to extract rich intent with structured JSON
 */
async function extractCriteria(query, options = {}) {
    const apiKey = options.apiKey || process.env.GEMINI_API_KEY;
    if (!apiKey) {
        console.error("[AI Search Error]: Gemini API key is not configured on the server.");
        return { error: "AI Search is temporarily unavailable. Please try again in a moment." };
    }

    if (!query || typeof query !== 'string' || query.trim().length === 0) {
        return { error: "Please provide a query for AI search." };
    }

    const trimmedQuery = query.trim();
    if (trimmedQuery.length > MAX_QUERY_LENGTH) {
        return { error: `Search query is too long (maximum ${MAX_QUERY_LENGTH} characters).` };
    }

    const configuredModel = options.model || process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
    const clientTimeout = typeof options.timeout === 'number'
        ? options.timeout
        : (process.env.GEMINI_TIMEOUT_MS ? parseInt(process.env.GEMINI_TIMEOUT_MS, 10) : DEFAULT_TIMEOUT_MS);
    const maxRetries = options.disableRetry
        ? 0
        : (typeof options.maxRetries === 'number'
            ? options.maxRetries
            : (process.env.GEMINI_MAX_RETRIES ? parseInt(process.env.GEMINI_MAX_RETRIES, 10) : DEFAULT_MAX_RETRIES));
    const initialDelay = typeof options.initialRetryDelay === 'number'
        ? options.initialRetryDelay
        : (process.env.GEMINI_RETRY_DELAY_MS ? parseInt(process.env.GEMINI_RETRY_DELAY_MS, 10) : DEFAULT_RETRY_INITIAL_DELAY_MS);

    const genAI = options.genAIClient || new GoogleGenAI({
        apiKey,
        httpOptions: { timeout: clientTimeout }
    });

    const systemPrompt = `You are an expert travel search intent extractor for Stay-Scape, an accommodation discovery platform.
Analyze natural-language user queries and extract structured search intent into strict JSON.

Stay-Scape listing schema fields:
- title (string)
- description (string)
- price (number, INR per night)
- location (neighborhood or city string, e.g. "Candolim, Goa", "Old Manali, Manali", "Bandra, Mumbai", "Amer, Jaipur", "Ubud, Bali", "Phuket, Thailand", "Paris", "Verbier", "Santorini", "Amsterdam", "Rome", "Dubai", "New York City", "Tokyo", "Sydney", "Cape Town")
- country (string, e.g. "India", "Indonesia", "Thailand", "France", "Greece", "Netherlands", "Italy", "Switzerland", "United Kingdom", "United States", "Japan", "Australia", "United Arab Emirates", "South Africa", "New Zealand", "Brazil", "Canada", "Mexico", "Tanzania", "Fiji", "Maldives")
- category (enum: ['Trending', 'Rooms', 'Iconic Cities', 'Farms', 'Camping', 'Castles', 'Arctic', 'Beach Houses', 'Villas', 'Cottages', 'Luxury', 'Apartments'])
- tags (optional array of strings: 'beach', 'mountain', 'nature', 'peaceful', 'romantic', 'countryside', 'lake', 'luxury', 'trending', 'city', 'ski', 'historic', 'family-friendly')

CRITICAL EXTRACTION RULES:
1. DISTINGUISH HARD CONSTRAINTS FROM SOFT PREFERENCES:
   - Hard constraints: Explicit destination/location, explicit max or min price.
   - Soft preferences: Generic accommodation terms ("stay", "places", "accommodation"), atmosphere ("romantic", "peaceful", "nature"), descriptive keywords.
2. GENERIC WORDS: Do NOT set "category" if the user only uses generic accommodation words like "stays in Goa", "accommodation in Manali", or "places in Mumbai". Category should only be set when a specific lodging style is requested (e.g. "villas", "cottage", "apartment", "camping", "farm").
3. BUDGET NORMALIZATION:
   - Normalize "under 5k" or "under 5000" or "less than ₹5,000" to maxPrice: 5000, isExplicit: true.
   - Normalize "under 20k" to maxPrice: 20000.
   - Normalize "between 10k and 25k" to minPrice: 10000, maxPrice: 25000.
   - "cheap", "affordable", "budget", "nothing too expensive" => set preferAffordable: true.
4. REGIONS & CONTINENTS:
   - "Europe" => set destination: { "region": "Europe", "countries": ["France", "Greece", "Netherlands", "Italy", "Switzerland", "United Kingdom"], "isExplicit": true }.
   - "Himachal" => set destination: { "region": "Himachal", "country": "India", "isExplicit": true }.
   - "Kashmir" => set destination: { "city": "Kashmir", "country": "India", "isExplicit": true }.
   - "Kerala" => set destination: { "city": "Kerala", "country": "India", "isExplicit": true }.
5. PROPERTY TYPES & SYNONYMS:
   - Extract propertyTypeSynonyms (e.g. "villa", "cottage", "cabin", "chalet", "loft", "flat", "treehouse", "tent", "glamping", "penthouse", "farm stay", "haveli").
6. DESCRIPTIVE THEMES:
   - Extract themes (e.g. "beach", "mountain", "peaceful", "romantic", "nature", "scenic", "luxury", "ski", "cold", "historic").
7. UNSUPPORTED PREFERENCES:
   - If user asks for unsupported amenities not in schema (e.g. "with private pool", "wifi", "pet friendly", "breakfast"), include them in unsupportedPreferences.
8. AMBIGUITY:
   - Set isAmbiguous: true ONLY for complete gibberish or queries entirely devoid of travel intent.

Output strictly valid JSON with this structure:
{
  "destination": {
    "city": string | null,
    "region": string | null,
    "country": string | null,
    "countries": string[],
    "isExplicit": boolean
  },
  "category": string | null,
  "propertyTypeSynonyms": string[],
  "budget": {
    "minPrice": number | null,
    "maxPrice": number | null,
    "isExplicit": boolean,
    "preferAffordable": boolean
  },
  "themes": string[],
  "intentSummary": string,
  "unsupportedPreferences": string[],
  "isAmbiguous": boolean
}`;

    const executeCall = async (modelName) => {
        if (genAI.models && typeof genAI.models.generateContent === 'function') {
            const result = await genAI.models.generateContent({
                model: modelName,
                contents: `${systemPrompt}\n\nUser Query: "${trimmedQuery}"`,
                config: {
                    responseMimeType: "application/json"
                }
            });
            return typeof result.text === 'function' ? result.text() : result.text;
        } else if (typeof genAI.getGenerativeModel === 'function') {
            const model = genAI.getGenerativeModel({
                model: modelName,
                generationConfig: {
                    responseMimeType: "application/json"
                }
            });
            const result = await model.generateContent(`${systemPrompt}\n\nUser Query: "${trimmedQuery}"`);
            return typeof result.response.text === 'function' ? result.response.text() : result.response.text;
        } else {
            throw new Error("Invalid GenAI client provided.");
        }
    };

    const fallbackModel = (configuredModel !== 'gemini-3.5-flash-lite') ? 'gemini-3.5-flash-lite' : null;
    let currentModel = configuredModel;
    let responseText;
    let lastError = null;

    for (let attempt = 1; attempt <= maxRetries + 1; attempt++) {
        try {
            responseText = await executeCall(currentModel);
            lastError = null;
            break;
        } catch (err) {
            lastError = err;
            const sanitizedErr = sanitizeErrorMessage(err);
            console.error(`[AI Search Error] Model "${currentModel}" failed (attempt ${attempt}/${maxRetries + 1}):`, sanitizedErr);

            const isTransient = isTransientError(err);
            const isPermanent = isPermanentError(err);

            // Bounded retries for transient errors only (504, 503, 429, timeout)
            if (!isTransient || isPermanent || attempt > maxRetries) {
                break;
            }

            const retryModel = fallbackModel || currentModel;
            const delay = initialDelay * Math.pow(2, attempt - 1);
            console.log(`[AI Search] Attempting bounded retry ${attempt}/${maxRetries} with model "${retryModel}" in ${delay}ms...`);
            await new Promise(r => setTimeout(r, delay));
            currentModel = retryModel;
        }
    }

    if (lastError || !responseText) {
        return { error: "AI Search is temporarily unavailable. Please try again in a moment." };
    }

    try {
        const rawCriteria = parseGeminiResponse(responseText);
        return { rawCriteria };
    } catch (parseErr) {
        console.error("[AI Search Error] Response parse failed:", sanitizeErrorMessage(parseErr));
        return { error: "AI Search is temporarily unavailable. Please try again in a moment." };
    }
}

module.exports = {
    ALLOWED_CATEGORIES,
    ALLOWED_TAGS,
    MAX_STRING_LENGTH,
    MAX_QUERY_LENGTH,
    DESTINATION_CATALOG,
    SORTED_DESTINATION_ENTRIES,
    findDestinationsInQuery,
    buildTermFieldConditions,
    buildDestinationConditions,
    buildStandardSearchFilter,
    matchDestination,
    escapeRegex,
    sanitizeErrorMessage,
    parsePrice,
    parseBudgetValue,
    extractNaturalBudget,
    isGenericAccommodationTerm,
    canonicalizeCategory,
    deterministicParse,
    validateSearchCriteria,
    buildMongoFilter,
    buildHardConstraintsFilter,
    rankListings,
    diagnoseEmptyResults,
    parseGeminiResponse,
    isTransientError,
    isPermanentError,
    DEFAULT_TIMEOUT_MS,
    DEFAULT_MAX_RETRIES,
    DEFAULT_RETRY_INITIAL_DELAY_MS,
    extractCriteria
};
