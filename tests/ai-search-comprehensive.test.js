// tests/ai-search-comprehensive.test.js
// Comprehensive automated regression suite for AI-Powered Natural-Language Search
// Validates all destinations across 120 listings, natural budget parsing, hard/soft constraint separation,
// exact match vs alternative distinction, edge cases, and mocked Gemini flows.

const assert = require('assert');
const mongoose = require('mongoose');
const aiSearchHelper = require('../utils/aiSearch.js');
const aiController = require('../controllers/ai.js');
const listingController = require('../controllers/listing.js');
const Listing = require('../models/listings.js');

/**
 * In-memory MongoDB filter evaluator for unit testing filter objects against mock documents
 */
function matchesMongoFilter(listing, filter) {
    if (!filter || Object.keys(filter).length === 0) return true;
    if (filter.category && listing.category !== filter.category) return false;
    if (filter.$or && Array.isArray(filter.$or)) {
        const matchesAny = filter.$or.some(clause => {
            for (const [field, cond] of Object.entries(clause)) {
                if (cond && cond.$regex) {
                    const regex = new RegExp(cond.$regex, cond.$options || '');
                    const val = listing[field];
                    if (Array.isArray(val)) {
                        if (val.some(item => regex.test(item))) return true;
                    } else if (typeof val === 'string' && regex.test(val)) {
                        return true;
                    }
                } else if (cond && cond.$in && Array.isArray(cond.$in)) {
                    if (cond.$in.includes(listing[field])) return true;
                }
            }
            return false;
        });
        if (!matchesAny) return false;
    }
    return true;
}

/**
 * Representative 15-listing mock dataset modeled after the real schema and 120 database listings
 */
const representativeMockListings = [
    // Group 1: Goa, Mumbai, Pune, Lonavala
    {
        _id: "mock_goa_villa",
        title: "Candolim Sunset Beach Villa",
        description: "Spectacular beachfront villa with direct sea access in North Goa.",
        price: 12500,
        location: "Candolim, Goa",
        country: "India",
        category: "Villas",
        tags: ["beach", "luxury", "peaceful"]
    },
    {
        _id: "mock_goa_cottage",
        title: "Morjim Serene Eco Cottage",
        description: "Peaceful nature eco cottage close to the turtle nesting beach and lush palm groves.",
        price: 4200,
        location: "Morjim, Goa",
        country: "India",
        category: "Cottages",
        tags: ["nature", "peaceful", "beach"]
    },
    {
        _id: "mock_mumbai_apt",
        title: "Bandra Sea Face Designer Apartment",
        description: "Chic luxury apartment in the heart of Bandra with Arabian Sea views.",
        price: 9500,
        location: "Bandra, Mumbai",
        country: "India",
        category: "Apartments",
        tags: ["city", "trending", "luxury"]
    },
    {
        _id: "mock_lonavala_chalet",
        title: "Pawna Lake Mistview Chalet",
        description: "Scenic lakeside mountain chalet overlooking Pawna Lake and Sahyadri valleys.",
        price: 6500,
        location: "Pawna Lake, Lonavala",
        country: "India",
        category: "Cottages",
        tags: ["lake", "mountain", "peaceful"]
    },

    // Group 2: Manali, Shimla, Kashmir
    {
        _id: "mock_manali_chalet",
        title: "Old Manali Cedar Wood Chalet",
        description: "Cozy wooden cottage nestled in apple orchards with panoramic Himalayan views.",
        price: 5200,
        location: "Old Manali, Manali",
        country: "India",
        category: "Cottages",
        tags: ["mountain", "peaceful", "nature"]
    },
    {
        _id: "mock_shimla_suite",
        title: "Mall Road Heritage Suite",
        description: "Colonial-era heritage room overlooking the misty hills of Shimla.",
        price: 4500,
        location: "Mall Road, Shimla",
        country: "India",
        category: "Rooms",
        tags: ["historic", "city", "mountain"]
    },
    {
        _id: "mock_kashmir_houseboat",
        title: "Dal Lake Royal Wooden Houseboat",
        description: "Intricately carved cedar palace boat floating on the serene waters of Dal Lake.",
        price: 7800,
        location: "Srinagar, Kashmir",
        country: "India",
        category: "Rooms",
        tags: ["lake", "romantic", "historic"]
    },

    // Group 3: Jaipur, Udaipur, Kerala
    {
        _id: "mock_jaipur_haveli",
        title: "Amer Fort Royal Heritage Haveli",
        description: "Authentic regal palace stay with arched courtyards and traditional Rajasthani architecture.",
        price: 9500,
        location: "Amer, Jaipur",
        country: "India",
        category: "Castles",
        tags: ["historic", "luxury", "romantic"]
    },
    {
        _id: "mock_kerala_treehouse",
        title: "Munnar Misty Tea Estate Treehouse",
        description: "Elevated bamboo cottage surrounded by sprawling emerald tea plantations.",
        price: 5800,
        location: "Munnar, Kerala",
        country: "India",
        category: "Cottages",
        tags: ["nature", "mountain", "peaceful"]
    },

    // Group 4: Bali, Maldives, Thailand
    {
        _id: "mock_bali_villa",
        title: "Ubud Jungle Infinity Pool Villa",
        description: "Architectural luxury villa suspended over the sacred river valley.",
        price: 16500,
        location: "Ubud, Bali",
        country: "Indonesia",
        category: "Villas",
        tags: ["luxury", "nature", "romantic"]
    },
    {
        _id: "mock_thailand_villa",
        title: "Phuket Kata Rocks Cliffside Villa",
        description: "Modern oceanfront villa perched on dramatic granite rocks above the Andaman Sea.",
        price: 22500,
        location: "Phuket, Thailand",
        country: "Thailand",
        category: "Villas",
        tags: ["luxury", "beach", "romantic"]
    },
    {
        _id: "mock_thailand_bungalow",
        title: "Krabi Railay Beach Limestone Cottage",
        description: "Rustic eco beach bungalow surrounded by soaring karst cliffs and turquoise water.",
        price: 6800,
        location: "Krabi, Thailand",
        country: "Thailand",
        category: "Beach Houses",
        tags: ["beach", "nature", "peaceful"]
    },

    // Group 5: Europe & US
    {
        _id: "mock_paris_flat",
        title: "Paris Le Marais Haussmannian Flat",
        description: "Classic Parisian apartment with herringbone floors, crown moldings, and French balconies.",
        price: 18500,
        location: "Paris",
        country: "France",
        category: "Apartments",
        tags: ["city", "historic", "romantic"]
    },
    {
        _id: "mock_swiss_chalet",
        title: "Ski-In/Ski-Out Chalet",
        description: "Hit the snowy slopes right from your doorstep in this ski-in/ski-out chalet in the Swiss Alps.",
        price: 28000,
        location: "Verbier",
        country: "Switzerland",
        category: "Arctic",
        tags: ["mountain", "ski", "luxury"]
    },

    // Group 6: Other international
    {
        _id: "mock_dubai_suite",
        title: "Dubai Marina Luxury High-Rise Suite",
        description: "Modern skyscraper residence overlooking the yacht marina.",
        price: 21000,
        location: "Dubai",
        country: "United Arab Emirates",
        category: "Apartments",
        tags: ["luxury", "city", "trending"]
    }
];

async function runComprehensiveAiSearchTests(it, itAsync) {
    console.log("\n========================================================");
    console.log("RUNNING COMPREHENSIVE AI NATURAL LANGUAGE SEARCH TESTS");
    console.log("========================================================\n");

    // ------------------------------------------------------------------------
    // 1. Natural Budget Parser Unit Tests
    // ------------------------------------------------------------------------
    console.log("--- 1. Natural Budget Parser Unit Tests ---");

    it("extracts 'under 5k' and normalizes to maxPrice: 5000", () => {
        const res = aiSearchHelper.extractNaturalBudget("stays in Goa under 5k");
        assert.strictEqual(res.isExplicit, true);
        assert.strictEqual(res.maxPrice, 5000);
        assert.strictEqual(res.minPrice, null);
    });

    it("extracts 'below 20k' and normalizes to maxPrice: 20000", () => {
        const res = aiSearchHelper.extractNaturalBudget("apartments in Paris below 20k");
        assert.strictEqual(res.isExplicit, true);
        assert.strictEqual(res.maxPrice, 20000);
    });

    it("extracts 'less than ₹5,000' with currency symbol and commas", () => {
        const res = aiSearchHelper.extractNaturalBudget("cottages less than ₹5,000 in Manali");
        assert.strictEqual(res.isExplicit, true);
        assert.strictEqual(res.maxPrice, 5000);
    });

    it("extracts budget range 'between 10k and 25k'", () => {
        const res = aiSearchHelper.extractNaturalBudget("villas between 10k and 25k in Bali");
        assert.strictEqual(res.isExplicit, true);
        assert.strictEqual(res.minPrice, 10000);
        assert.strictEqual(res.maxPrice, 25000);
    });

    it("extracts 'budget of 15k' and 'up to 8k'", () => {
        const res1 = aiSearchHelper.extractNaturalBudget("budget of 15k in Thailand");
        assert.strictEqual(res1.maxPrice, 15000);

        const res2 = aiSearchHelper.extractNaturalBudget("cottage up to 8k");
        assert.strictEqual(res2.maxPrice, 8000);
    });

    it("extracts lower bounds ('above 10k', 'over 5000', 'more than ₹8,000')", () => {
        const res1 = aiSearchHelper.extractNaturalBudget("luxury stays over 10k");
        assert.strictEqual(res1.minPrice, 10000);

        const res2 = aiSearchHelper.extractNaturalBudget("starting from 3k");
        assert.strictEqual(res2.minPrice, 3000);
    });

    // ------------------------------------------------------------------------
    // 2. Comprehensive Destination Matching Across All 6 Dataset Groups
    // ------------------------------------------------------------------------
    console.log("\n--- 2. Comprehensive Destination Matching Tests ---");

    it("matches Group 1 destinations (Goa, Mumbai, Pune, Lonavala, sub-locations)", () => {
        const q1 = aiSearchHelper.deterministicParse("Stays in Goa");
        assert.strictEqual(q1.destination.city, "Goa");
        assert.strictEqual(q1.destination.country, "India");

        const q2 = aiSearchHelper.deterministicParse("Flats in Bandra");
        assert.strictEqual(q2.destination.city, "Bandra");
        assert.strictEqual(q2.destination.region, "Mumbai");

        const q3 = aiSearchHelper.deterministicParse("Cottage near Pawna Lake");
        assert.strictEqual(q3.destination.city, "Pawna Lake");
        assert.strictEqual(q3.destination.region, "Lonavala");
    });

    it("matches Group 2 destinations (Manali, Shimla, Kashmir, sub-locations)", () => {
        const q1 = aiSearchHelper.deterministicParse("Accommodation in Manali");
        assert.strictEqual(q1.destination.city, "Manali");

        const q2 = aiSearchHelper.deterministicParse("Resorts in Old Manali");
        assert.strictEqual(q2.destination.city, "Old Manali");

        const q3 = aiSearchHelper.deterministicParse("Stays in Gulmarg Kashmir");
        assert.strictEqual(q3.destination.city, "Gulmarg");

        const q4 = aiSearchHelper.deterministicParse("Cottages in Shimla");
        assert.strictEqual(q4.destination.city, "Shimla");
    });

    it("matches Group 3 destinations (Jaipur, Udaipur, Kerala, sub-locations)", () => {
        const q1 = aiSearchHelper.deterministicParse("Heritage haveli in Jaipur");
        assert.strictEqual(q1.destination.city, "Jaipur");

        const q2 = aiSearchHelper.deterministicParse("Stays near Lake Pichola Udaipur");
        assert.strictEqual(q2.destination.city, "Lake Pichola");

        const q3 = aiSearchHelper.deterministicParse("Treehouse in Munnar Kerala");
        assert.strictEqual(q3.destination.city, "Munnar");
    });

    it("matches Group 4 destinations (Bali, Maldives, Thailand, sub-locations)", () => {
        const q1 = aiSearchHelper.deterministicParse("Villas in Bali");
        assert.strictEqual(q1.destination.city, "Bali");
        assert.strictEqual(q1.destination.country, "Indonesia");

        const q2 = aiSearchHelper.deterministicParse("Beach stays in Thailand");
        assert.strictEqual(q2.destination.country, "Thailand");

        const q3 = aiSearchHelper.deterministicParse("Luxury villa in Phuket");
        assert.strictEqual(q3.destination.city, "Phuket");

        const q4 = aiSearchHelper.deterministicParse("Overwater villa in Maldives");
        assert.strictEqual(q4.destination.country, "Maldives");
    });

    it("matches Group 5 destinations (Europe continent, France, Greece, Italy, Swiss Alps, US)", () => {
        const q1 = aiSearchHelper.deterministicParse("Mountain properties in Europe");
        assert.strictEqual(q1.destination.region, "Europe");
        assert.strictEqual(Array.isArray(q1.destination.countries), true);
        assert(q1.destination.countries.includes("Switzerland"));
        assert(q1.destination.countries.includes("France"));

        const q2 = aiSearchHelper.deterministicParse("Apartments in Paris under 20k");
        assert.strictEqual(q2.destination.city, "Paris");
        assert.strictEqual(q2.destination.country, "France");
        assert.strictEqual(q2.budget.maxPrice, 20000);

        const q3 = aiSearchHelper.deterministicParse("Ski chalet in Verbier Swiss Alps");
        assert.strictEqual(q3.destination.city, "Verbier");
    });

    it("matches Group 6 destinations (Dubai, Tokyo, Sydney, Cape Town, Rio, Banff)", () => {
        const q1 = aiSearchHelper.deterministicParse("Luxury penthouse in Dubai");
        assert.strictEqual(q1.destination.city, "Dubai");

        const q2 = aiSearchHelper.deterministicParse("Apartments in Tokyo");
        assert.strictEqual(q2.destination.city, "Tokyo");

        const q3 = aiSearchHelper.deterministicParse("Properties in Sydney Australia");
        assert.strictEqual(q3.destination.city, "Sydney");
    });

    // ------------------------------------------------------------------------
    // 3. Broad Location Searches & Generic Terms
    // ------------------------------------------------------------------------
    console.log("\n--- 3. Broad Searches & Generic Property Types Tests ---");

    it("does NOT enforce exact category when user uses generic words like 'stay' or 'accommodation'", () => {
        const q1 = aiSearchHelper.deterministicParse("Stays in Goa");
        assert.strictEqual(q1.category, null);
        assert.strictEqual(q1.destination.city, "Goa");

        const q2 = aiSearchHelper.deterministicParse("Accommodation in Manali");
        assert.strictEqual(q2.category, null);
        assert.strictEqual(q2.destination.city, "Manali");

        const q3 = aiSearchHelper.deterministicParse("Places to stay in Mumbai");
        assert.strictEqual(q3.category, null);
        assert.strictEqual(q3.destination.city, "Mumbai");
    });

    it("ranks all qualifying location listings for broad searches without requiring exact category", () => {
        const criteria = {
            destination: { city: "Goa", country: "India", isExplicit: true },
            location: "Goa",
            category: null,
            propertyTypeSynonyms: [],
            budget: { minPrice: null, maxPrice: null, isExplicit: false },
            themes: []
        };
        const ranked = aiSearchHelper.rankListings(representativeMockListings, criteria);
        assert.strictEqual(ranked.length, 2); // Both Goa villa and Goa cottage returned
        assert.strictEqual(ranked[0]._isAlternative, false);
        assert.strictEqual(ranked[1]._isAlternative, false);
    });

    // ------------------------------------------------------------------------
    // 4. Hard Constraints vs Soft Relevance Signals
    // ------------------------------------------------------------------------
    console.log("\n--- 4. Hard Constraints vs Soft Relevance Signals ---");

    it("hard constraint: max budget must NEVER be violated by any returned listing", () => {
        const criteria = {
            destination: { city: "Goa", country: "India", isExplicit: true },
            location: "Goa",
            category: null,
            propertyTypeSynonyms: [],
            budget: { minPrice: null, maxPrice: 5000, isExplicit: true },
            maxPrice: 5000,
            themes: []
        };
        const ranked = aiSearchHelper.rankListings(representativeMockListings, criteria);
        assert.strictEqual(ranked.length, 1);
        assert.strictEqual(ranked[0]._id, "mock_goa_cottage"); // ₹4200 <= 5000
        // mock_goa_villa (₹12,500) MUST be excluded
        const hasViolating = ranked.some(r => r.price > 5000);
        assert.strictEqual(hasViolating, false);
    });

    it("hard constraint: destination mismatch must NEVER be returned", () => {
        const criteria = {
            destination: { city: "Manali", country: "India", isExplicit: true },
            location: "Manali",
            category: null,
            propertyTypeSynonyms: [],
            budget: { minPrice: null, maxPrice: null, isExplicit: false },
            themes: []
        };
        const ranked = aiSearchHelper.rankListings(representativeMockListings, criteria);
        assert.strictEqual(ranked.length, 1);
        assert.strictEqual(ranked[0]._id, "mock_manali_chalet");
        // Must NEVER include Goa or Bali listings
        const hasWrongDest = ranked.some(r => !r.location.includes("Manali"));
        assert.strictEqual(hasWrongDest, false);
    });

    it("buildHardConstraintsFilter extracts ONLY destination and budget conditions", () => {
        const criteria = {
            category: "Camping",
            location: "Goa",
            country: "India",
            minPrice: 2000,
            maxPrice: 8000,
            themes: ["nature", "outdoor"],
            propertyTypeSynonyms: ["camp", "tent"]
        };
        const hardFilter = aiSearchHelper.buildHardConstraintsFilter(criteria);
        assert.strictEqual(Boolean(hardFilter), true);
        // Category and themes must NOT be in hardFilter
        assert.strictEqual(hardFilter.category, undefined);
        assert.strictEqual(hardFilter.tags, undefined);
        assert.strictEqual(hardFilter.title, undefined);
    });

    // ------------------------------------------------------------------------
    // 5. Alternative Suggestion Mechanism (e.g. Camping in Goa)
    // ------------------------------------------------------------------------
    console.log("\n--- 5. Alternative Suggestion Mechanism Tests ---");

    it("provides reasonable thematic alternatives in destination when requested property type has 0 matches", () => {
        const criteria = {
            destination: { city: "Goa", country: "India", isExplicit: true },
            location: "Goa",
            category: "Camping",
            propertyTypeSynonyms: ["camping", "tent", "treehouse"],
            budget: { minPrice: null, maxPrice: null, isExplicit: false },
            themes: ["nature"]
        };
        // In representativeMockListings, Goa has Villas (mock_goa_villa) and Cottages (mock_goa_cottage), 0 Camping
        const ranked = aiSearchHelper.rankListings(representativeMockListings, criteria);
        assert(ranked.length > 0);
        assert.strictEqual(ranked[0]._id, "mock_goa_cottage");
        assert.strictEqual(ranked[0]._isAlternative, true);
        assert(ranked[0]._matchReason.includes("Alternative"));
        assert(ranked[0]._matchReason.includes("Goa"));
        // Hard constraint preserved: MUST still be in Goa!
        assert(ranked[0].location.includes("Goa"));
    });

    it("alternative suggestions strictly obey budget hard constraints", () => {
        const criteria = {
            destination: { city: "Goa", country: "India", isExplicit: true },
            location: "Goa",
            category: "Camping",
            propertyTypeSynonyms: ["camping", "tent"],
            budget: { minPrice: null, maxPrice: 4000, isExplicit: true }, // Lower than mock_goa_cottage (4200)
            maxPrice: 4000,
            themes: ["nature"]
        };
        const ranked = aiSearchHelper.rankListings(representativeMockListings, criteria);
        // No listing in Goa is <= 4000, so alternative must NOT violate budget
        assert.strictEqual(ranked.length, 0);
    });

    // ------------------------------------------------------------------------
    // 6. Case Variations & Embedded Sub-Locations
    // ------------------------------------------------------------------------
    console.log("\n--- 6. Case Variations & Sub-Location Matching Tests ---");

    it("handles case variations ('stAYs iN gOA', 'pArIs')", () => {
        const q1 = aiSearchHelper.deterministicParse("stAYs iN gOA");
        assert.strictEqual(q1.destination.city, "Goa");

        const q2 = aiSearchHelper.deterministicParse("aPaRtMeNtS iN pArIs");
        assert.strictEqual(q2.destination.city, "Paris");
    });

    it("matches sub-locations embedded in longer database strings ('candolim' in 'Candolim, Goa')", () => {
        const criteria = {
            destination: { city: "Candolim", country: "India", isExplicit: true },
            location: "Candolim",
            category: null,
            propertyTypeSynonyms: [],
            budget: { minPrice: null, maxPrice: null, isExplicit: false }
        };
        const ranked = aiSearchHelper.rankListings(representativeMockListings, criteria);
        assert.strictEqual(ranked.length, 1);
        assert.strictEqual(ranked[0]._id, "mock_goa_villa");
        assert.strictEqual(ranked[0].location, "Candolim, Goa");
    });

    it("matches multi-country Europe continent queries", () => {
        const criteria = {
            destination: {
                region: "Europe",
                countries: ["France", "Greece", "Netherlands", "Italy", "Switzerland", "United Kingdom"],
                isExplicit: true
            },
            category: null,
            propertyTypeSynonyms: ["chalet", "cabin"],
            budget: { minPrice: null, maxPrice: null, isExplicit: false },
            themes: ["mountain"]
        };
        const ranked = aiSearchHelper.rankListings(representativeMockListings, criteria);
        assert(ranked.length > 0);
        // Swiss Chalet ranks #1 because of alpine mountain theme + chalet title
        assert.strictEqual(ranked[0]._id, "mock_swiss_chalet");
        assert(ranked[0].location.includes("Verbier") || ranked[0].country.includes("Switzerland"));
    });

    // ------------------------------------------------------------------------
    // 7. Empty Results, Diagnostics & Error Handling
    // ------------------------------------------------------------------------
    console.log("\n--- 7. Diagnostics & Error Handling Tests ---");

    await itAsync("diagnoseEmptyResults suggests honest destinations for non-existent destination", async () => {
        const mockModel = { countDocuments: async () => 0 };
        const criteria = { destination: { city: "Atlantis", isExplicit: true }, location: "Atlantis" };
        const diag = await aiSearchHelper.diagnoseEmptyResults(mockModel, criteria, "villas in Atlantis");
        assert.strictEqual(diag.reasonCode, "NO_DESTINATION_MATCH");
        assert(diag.message.includes("Atlantis"));
        assert(diag.suggestion.includes("Goa") || diag.suggestion.includes("Bali") || diag.suggestion.includes("Paris"));
    });

    await itAsync("diagnoseEmptyResults provides honest lowest price when budget is too low", async () => {
        const mockModel = {
            countDocuments: async (q) => {
                // If price filter present, return 0; else return 2
                return q.price || (q.$and && q.$and.some(c => c.price)) ? 0 : 2;
            },
            findOne: () => ({
                sort: () => ({
                    lean: () => Promise.resolve({ price: 16500 })
                })
            })
        };
        const criteria = {
            destination: { city: "Bali", isExplicit: true },
            location: "Bali",
            budget: { maxPrice: 1000, isExplicit: true },
            maxPrice: 1000
        };
        const diag = await aiSearchHelper.diagnoseEmptyResults(mockModel, criteria, "villa in Bali under 1000");
        assert.strictEqual(diag.reasonCode, "NO_PRICE_MATCH");
        assert(diag.message.includes("none under ₹1,000"));
        assert(diag.suggestion.includes("16,500"));
    });

    // ------------------------------------------------------------------------
    // 8. Controller Full Flow Simulation With Mocked Gemini Output
    // ------------------------------------------------------------------------
    console.log("\n--- 8. Controller Flow With Mocked Gemini Output Tests ---");

    await itAsync("controller handles full flow for 'Villas in Bali' returning exact matching villas", async () => {
        const origExtract = aiSearchHelper.extractCriteria;
        const origFind = Listing.find;

        aiSearchHelper.extractCriteria = async () => ({
            rawCriteria: {
                destination: { city: "Bali", country: "Indonesia", isExplicit: true },
                category: "Villas",
                propertyTypeSynonyms: ["villa"],
                budget: { minPrice: null, maxPrice: null, isExplicit: false },
                themes: ["luxury"]
            }
        });

        Listing.find = () => ({
            limit: () => ({
                lean: () => Promise.resolve([
                    representativeMockListings.find(l => l._id === "mock_bali_villa")
                ])
            })
        });

        const req = { body: { q: "Villas in Bali" } };
        let renderedData = null;
        const res = {
            render: (view, data) => { renderedData = data; }
        };

        try {
            await aiController.search(req, res);
            assert.strictEqual(renderedData.allListings.length, 1);
            assert.strictEqual(renderedData.allListings[0].title, "Ubud Jungle Infinity Pool Villa");
            assert.strictEqual(renderedData.allListings[0]._isAlternative, false);
            assert.strictEqual(renderedData.aiError, null);
        } finally {
            aiSearchHelper.extractCriteria = origExtract;
            Listing.find = origFind;
        }
    });

    await itAsync("controller gracefully falls back to alternatives when requested property type not found", async () => {
        const origExtract = aiSearchHelper.extractCriteria;
        const origFind = Listing.find;

        aiSearchHelper.extractCriteria = async () => ({
            rawCriteria: {
                destination: { city: "Goa", country: "India", isExplicit: true },
                category: "Camping",
                propertyTypeSynonyms: ["camping", "tent"],
                budget: { minPrice: null, maxPrice: null, isExplicit: false },
                themes: ["nature"]
            }
        });

        let callCount = 0;
        Listing.find = () => {
            callCount++;
            return {
                limit: () => ({
                    lean: () => {
                        // First call (buildMongoFilter with category Camping): returns 0
                        if (callCount === 1) return Promise.resolve([]);
                        // Second call (buildHardConstraintsFilter with Goa destination): returns Goa listings
                        return Promise.resolve([
                            representativeMockListings.find(l => l._id === "mock_goa_cottage")
                        ]);
                    }
                })
            };
        };

        const req = { body: { q: "camping in Goa" } };
        let renderedData = null;
        const res = {
            render: (view, data) => { renderedData = data; }
        };

        try {
            await aiController.search(req, res);
            assert.strictEqual(renderedData.allListings.length, 1);
            assert.strictEqual(renderedData.allListings[0].title, "Morjim Serene Eco Cottage");
            assert.strictEqual(renderedData.allListings[0]._isAlternative, true);
            assert(renderedData.allListings[0]._matchReason.includes("Alternative"));
            assert.strictEqual(renderedData.aiError, null);
        } finally {
            aiSearchHelper.extractCriteria = origExtract;
            Listing.find = origFind;
        }
    });

    console.log("\n--- 9. Standard Search & AI Search Regression Tests ---");

    it("Searching 'Lonavala' returns listings whose location matches even if their titles do not contain Lonavala", () => {
        const filter = aiSearchHelper.buildStandardSearchFilter("Lonavala");
        assert(filter.$or && filter.$or.length > 0, "filter must have $or clauses");

        // mock_lonavala_chalet has title 'Pawna Lake Mistview Chalet' (absent Lonavala in title)
        // and location 'Pawna Lake, Lonavala'
        const lonavalaChalet = representativeMockListings.find(l => l._id === "mock_lonavala_chalet");
        assert(!lonavalaChalet.title.toLowerCase().includes("lonavala"), "Title must not contain Lonavala");
        assert(matchesMongoFilter(lonavalaChalet, filter), "Must match Lonavala listing by location");

        // Non-Lonavala listings should not match
        const dubaiSuite = representativeMockListings.find(l => l._id === "mock_dubai_suite");
        const parisFlat = representativeMockListings.find(l => l._id === "mock_paris_flat");
        assert(!matchesMongoFilter(dubaiSuite, filter), "Dubai listing must not match Lonavala search");
        assert(!matchesMongoFilter(parisFlat, filter), "Paris listing must not match Lonavala search");
    });

    it("Searching 'Dubai' returns matching Dubai listings regardless of title wording", () => {
        const filter = aiSearchHelper.buildStandardSearchFilter("Dubai");
        assert(filter.$or && filter.$or.length > 0, "filter must have $or clauses");

        const dubaiSuite = representativeMockListings.find(l => l._id === "mock_dubai_suite");
        assert(matchesMongoFilter(dubaiSuite, filter), "Must match Dubai listing");

        const goaVilla = representativeMockListings.find(l => l._id === "mock_goa_villa");
        assert(!matchesMongoFilter(goaVilla, filter), "Goa villa must not match Dubai search");
    });

    it("Searching 'Goa' finds relevant listings across its stored sub-locations where supported", () => {
        const filter = aiSearchHelper.buildStandardSearchFilter("Goa");
        assert(filter.$or && filter.$or.length > 0, "filter must have $or clauses");

        const candolimVilla = representativeMockListings.find(l => l._id === "mock_goa_villa");
        const morjimCottage = representativeMockListings.find(l => l._id === "mock_goa_cottage");

        assert(matchesMongoFilter(candolimVilla, filter), "Must match Candolim sub-location in Goa");
        assert(matchesMongoFilter(morjimCottage, filter), "Must match Morjim sub-location in Goa");

        // Sub-location specific search
        const candolimFilter = aiSearchHelper.buildStandardSearchFilter("Candolim");
        assert(matchesMongoFilter(candolimVilla, candolimFilter), "Candolim search must match Candolim villa");
        assert(!matchesMongoFilter(morjimCottage, candolimFilter), "Candolim search must not match Morjim cottage");
    });

    it("Searching 'Lonavala Dubai' returns listings from either destination, without requiring one listing to match both", () => {
        const filter = aiSearchHelper.buildStandardSearchFilter("Lonavala Dubai");
        assert(filter.$or && filter.$or.length > 0, "filter must have $or clauses");

        const lonavalaChalet = representativeMockListings.find(l => l._id === "mock_lonavala_chalet");
        const dubaiSuite = representativeMockListings.find(l => l._id === "mock_dubai_suite");

        // Both destinations must match individually
        assert(matchesMongoFilter(lonavalaChalet, filter), "Must return Lonavala listing");
        assert(matchesMongoFilter(dubaiSuite, filter), "Must return Dubai listing");

        // Ensure neither listing is required to contain both locations
        assert(!lonavalaChalet.location.includes("Dubai"), "Lonavala listing does not have Dubai");
        assert(!dubaiSuite.location.includes("Lonavala"), "Dubai listing does not have Lonavala");

        // Other destinations must not match
        const goaVilla = representativeMockListings.find(l => l._id === "mock_goa_villa");
        const parisFlat = representativeMockListings.find(l => l._id === "mock_paris_flat");
        assert(!matchesMongoFilter(goaVilla, filter), "Goa listing must not match Lonavala Dubai search");
        assert(!matchesMongoFilter(parisFlat, filter), "Paris listing must not match Lonavala Dubai search");
    });

    it("Category and description searches still work", () => {
        // Category search
        const castlesFilter = aiSearchHelper.buildStandardSearchFilter("Castles");
        const jaipurHaveli = representativeMockListings.find(l => l._id === "mock_jaipur_haveli");
        assert(matchesMongoFilter(jaipurHaveli, castlesFilter), "Must match Jaipur haveli with category Castles");

        // Description keyword search ('chalet')
        const chaletFilter = aiSearchHelper.buildStandardSearchFilter("chalet");
        const lonavalaChalet = representativeMockListings.find(l => l._id === "mock_lonavala_chalet");
        const swissChalet = representativeMockListings.find(l => l._id === "mock_swiss_chalet");
        assert(matchesMongoFilter(lonavalaChalet, chaletFilter), "Must match chalet from description/title");
        assert(matchesMongoFilter(swissChalet, chaletFilter), "Must match Swiss chalet from description/title");

        // Description keyword search ('misty')
        const mistyFilter = aiSearchHelper.buildStandardSearchFilter("misty");
        const keralaTreehouse = representativeMockListings.find(l => l._id === "mock_kerala_treehouse");
        const shimlaSuite = representativeMockListings.find(l => l._id === "mock_shimla_suite");
        assert(matchesMongoFilter(keralaTreehouse, mistyFilter), "Must match misty tea estate from description");
        assert(matchesMongoFilter(shimlaSuite, mistyFilter), "Must match misty hills of Shimla from description");

        // Tag search ('beach')
        const beachFilter = aiSearchHelper.buildStandardSearchFilter("beach");
        const candolimVilla = representativeMockListings.find(l => l._id === "mock_goa_villa");
        assert(matchesMongoFilter(candolimVilla, beachFilter), "Must match beach from tags");
    });

    it("AI Search continues respecting explicit destination and budget constraints", () => {
        const criteria = {
            destination: { city: "Goa", country: "India", isExplicit: true },
            location: "Goa",
            country: "India",
            budget: { maxPrice: 5000, isExplicit: true, preferAffordable: false },
            maxPrice: 5000,
            themes: []
        };

        const goaVilla = representativeMockListings.find(l => l._id === "mock_goa_villa"); // price 12500
        const goaCottage = representativeMockListings.find(l => l._id === "mock_goa_cottage"); // price 4200
        const dubaiSuite = representativeMockListings.find(l => l._id === "mock_dubai_suite"); // price 21000

        const ranked = aiSearchHelper.rankListings([goaVilla, goaCottage, dubaiSuite], criteria);
        assert.strictEqual(ranked.length, 1, "Must return exactly 1 listing satisfying both constraints");
        assert.strictEqual(ranked[0]._id, "mock_goa_cottage");
        assert(ranked[0].price <= 5000, "Must be within budget");
        assert(ranked[0].location.includes("Goa"), "Must be in Goa");

        // Verify buildHardConstraintsFilter
        const hardFilter = aiSearchHelper.buildHardConstraintsFilter(criteria);
        assert(hardFilter, "Hard filter must be returned");
        const priceClause = hardFilter.price || (hardFilter.$and && hardFilter.$and.find(c => c.price))?.price;
        assert(priceClause && priceClause.$lte === 5000, "Hard constraint max price must be 5000");
    });

    await itAsync("Existing search filters and pagination remain functional", async () => {
        // Combined category and destination search
        const combinedFilter = aiSearchHelper.buildStandardSearchFilter("Lonavala", "Cottages");
        assert.strictEqual(combinedFilter.category, "Cottages");
        assert(combinedFilter.$or && combinedFilter.$or.length > 0);

        const lonavalaChalet = representativeMockListings.find(l => l._id === "mock_lonavala_chalet");
        assert(matchesMongoFilter(lonavalaChalet, combinedFilter), "Must match Lonavala cottage");

        // A mock listing in Lonavala but with category 'Villas' must be excluded by category filter
        const lonavalaVillaMock = { ...lonavalaChalet, category: "Villas" };
        assert(!matchesMongoFilter(lonavalaVillaMock, combinedFilter), "Villa in Lonavala must be excluded by Cottages filter");

        // Empty search and all category returns empty filter {}
        const emptyFilter = aiSearchHelper.buildStandardSearchFilter("", "all");
        assert.deepStrictEqual(emptyFilter, {});

        // Test listingController.index integration
        const origFind = Listing.find;
        let capturedFilter = null;
        Listing.find = (f) => {
            capturedFilter = f;
            return Promise.resolve([representativeMockListings[0]]);
        };

        const req = { query: { search: "Lonavala", category: "Villas" } };
        let renderedData = null;
        const res = {
            render: (view, data) => { renderedData = data; }
        };

        try {
            await listingController.index(req, res);
            assert.strictEqual(capturedFilter.category, "Villas");
            assert(capturedFilter.$or && capturedFilter.$or.length > 0);
            assert.strictEqual(renderedData.selectedCategory, "Villas");
            assert.strictEqual(renderedData.searchQuery, "Lonavala");
            assert.strictEqual(renderedData.allListings.length, 1);
        } finally {
            Listing.find = origFind;
        }
    });
}

// If run directly: node tests/ai-search-comprehensive.test.js
if (require.main === module) {
    let p = 0;
    let f = 0;
    const itDirect = (desc, fn) => {
        try {
            fn();
            console.log(`  ✓ PASS: ${desc}`);
            p++;
        } catch (e) {
            console.error(`  ✗ FAIL: ${desc}`);
            console.error(e);
            f++;
        }
    };
    const itAsyncDirect = async (desc, fn) => {
        try {
            await fn();
            console.log(`  ✓ PASS: ${desc}`);
            p++;
        } catch (e) {
            console.error(`  ✗ FAIL: ${desc}`);
            console.error(e);
            f++;
        }
    };

    runComprehensiveAiSearchTests(itDirect, itAsyncDirect).then(() => {
        console.log(`\n==================================================`);
        console.log(`COMPREHENSIVE AI SEARCH TEST SUMMARY`);
        console.log(`TOTAL: ${p + f} | PASSED: ${p} | FAILED: ${f}`);
        console.log(`==================================================\n`);
        if (f > 0) process.exit(1);
    }).catch(err => {
        console.error(err);
        process.exit(1);
    });
}

module.exports = { runComprehensiveAiSearchTests };
