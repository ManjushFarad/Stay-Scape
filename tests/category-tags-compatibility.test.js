const assert = require('assert');
const Listing = require('../models/listings.js');
const { listingSchema } = require('../schema.js');
const aiSearchHelper = require('../utils/aiSearch.js');

async function runCategoryTagsTests(it, itAsync) {
    console.log("\n--- 15. Listing Categories, Structured Tags & AI Compatibility Tests ---");

    // 1. Category Enum Structure
    it("Listing model defines primary property-type categories and preserves legacy categories", () => {
        assert(Array.isArray(Listing.PRIMARY_CATEGORIES));
        assert(Listing.PRIMARY_CATEGORIES.includes('Rooms'));
        assert(Listing.PRIMARY_CATEGORIES.includes('Villas'));
        assert(Listing.PRIMARY_CATEGORIES.includes('Cottages'));
        assert(Listing.PRIMARY_CATEGORIES.includes('Beach Houses'));
        assert(Listing.PRIMARY_CATEGORIES.includes('Apartments'));
        assert(Listing.PRIMARY_CATEGORIES.includes('Farms'));
        assert(Listing.PRIMARY_CATEGORIES.includes('Castles'));
        assert(Listing.PRIMARY_CATEGORIES.includes('Camping'));

        // Legacy categories must be preserved in ALL_CATEGORIES
        assert(Array.isArray(Listing.LEGACY_CATEGORIES));
        assert(Listing.LEGACY_CATEGORIES.includes('Trending'));
        assert(Listing.LEGACY_CATEGORIES.includes('Iconic Cities'));
        assert(Listing.LEGACY_CATEGORIES.includes('Arctic'));
        assert(Listing.LEGACY_CATEGORIES.includes('Luxury'));

        assert(Array.isArray(Listing.ALL_CATEGORIES));
        for (const cat of Listing.PRIMARY_CATEGORIES) {
            assert(Listing.ALL_CATEGORIES.includes(cat));
        }
        for (const cat of Listing.LEGACY_CATEGORIES) {
            assert(Listing.ALL_CATEGORIES.includes(cat));
        }
    });

    // 2. Structured Tags Allowed Values
    it("Listing model defines allowed structured tags for descriptive features", () => {
        assert(Array.isArray(Listing.ALLOWED_TAGS));
        assert(Listing.ALLOWED_TAGS.includes('beach'));
        assert(Listing.ALLOWED_TAGS.includes('mountain'));
        assert(Listing.ALLOWED_TAGS.includes('nature'));
        assert(Listing.ALLOWED_TAGS.includes('peaceful'));
        assert(Listing.ALLOWED_TAGS.includes('romantic'));
        assert(Listing.ALLOWED_TAGS.includes('countryside'));
        assert(Listing.ALLOWED_TAGS.includes('lake'));
        assert(Listing.ALLOWED_TAGS.includes('luxury'));
        assert(Listing.ALLOWED_TAGS.includes('city'));
        assert(Listing.ALLOWED_TAGS.includes('ski'));
    });

    // 3. Joi Validation - Primary and Legacy Categories
    it("Joi listingSchema validates both primary and legacy categories successfully", () => {
        for (const cat of Listing.ALL_CATEGORIES) {
            const { error } = listingSchema.validate({
                listing: {
                    title: "Test Stay",
                    description: "A lovely place to stay",
                    price: 2500,
                    location: "Goa",
                    country: "India",
                    category: cat
                }
            });
            assert.strictEqual(error, undefined, `Category "${cat}" failed validation: ${error}`);
        }
    });

    it("Joi listingSchema rejects unrecognized categories", () => {
        const { error } = listingSchema.validate({
            listing: {
                title: "Test Stay",
                description: "A lovely place to stay",
                price: 2500,
                location: "Goa",
                country: "India",
                category: "Spaceship"
            }
        });
        assert(error !== undefined, "Spaceship category should fail validation");
    });

    // 4. Joi Validation - Tags
    it("Joi listingSchema validates valid tags array or single tag string", () => {
        const resArray = listingSchema.validate({
            listing: {
                title: "Test Stay",
                description: "A lovely place to stay",
                price: 2500,
                location: "Goa",
                country: "India",
                tags: ["beach", "romantic"]
            }
        });
        assert.strictEqual(resArray.error, undefined);

        const resSingle = listingSchema.validate({
            listing: {
                title: "Test Stay",
                description: "A lovely place to stay",
                price: 2500,
                location: "Goa",
                country: "India",
                tags: "beach"
            }
        });
        assert.strictEqual(resSingle.error, undefined);
    });

    it("Joi listingSchema rejects invalid tags", () => {
        const res = listingSchema.validate({
            listing: {
                title: "Test Stay",
                description: "A lovely place to stay",
                price: 2500,
                location: "Goa",
                country: "India",
                tags: ["invalid_tag_123"]
            }
        });
        assert(res.error !== undefined, "Invalid tag should fail validation");
    });

    // 5. Existing Records Compatibility (Mongoose Model)
    await itAsync("Mongoose Listing model validates existing records with legacy categories without error", async () => {
        for (const cat of ['Trending', 'Iconic Cities', 'Arctic', 'Luxury']) {
            const doc = new Listing({
                title: `Legacy ${cat} Listing`,
                description: "Existing listing in database",
                price: 3000,
                location: "Test Location",
                country: "Test Country",
                category: cat
            });
            await doc.validate();
        }
    });

    await itAsync("Mongoose Listing model allows listings without tags (backward compatible with existing documents)", async () => {
        const docWithoutTags = new Listing({
            title: "Old Listing",
            description: "Has no tags field",
            price: 2000,
            location: "Goa",
            country: "India",
            category: "Rooms"
        });
        await docWithoutTags.validate();
        assert(Array.isArray(docWithoutTags.tags));
        assert.strictEqual(docWithoutTags.tags.length, 0);
    });

    await itAsync("Mongoose Listing model validates listings with valid structured tags", async () => {
        const docWithTags = new Listing({
            title: "Beach Cottage",
            description: "Charming stay",
            price: 2000,
            location: "Goa",
            country: "India",
            category: "Cottages",
            tags: ["beach", "peaceful"]
        });
        await docWithTags.validate();
        assert.strictEqual(docWithTags.tags.length, 2);
    });

    // 6. AI Search Compatibility - Candidate Retrieval with Tags
    it("buildMongoFilter retrieves candidates matching structured tags when query contains relevant themes", () => {
        const criteria = {
            category: "Beach Houses",
            propertyTypeSynonyms: ["beach house", "beach"],
            themes: ["beach", "peaceful"],
            minPrice: 1000,
            maxPrice: 5000,
            location: null,
            country: null
        };
        const filter = aiSearchHelper.buildMongoFilter(criteria);
        assert(filter && filter.$and);
        // Find the category/token OR condition
        const orCond = filter.$and.find(c => c.$or);
        assert(orCond, "Candidate filter should have an $or clause");
        const hasTagCondition = orCond.$or.some(c => c.tags && c.tags.$in);
        assert.strictEqual(hasTagCondition, true, "Candidate filter must include tags $in condition");
    });

    // 7. AI Search Compatibility - Relevance Ranking with Tags and Category Mismatch
    it("AI Search ranking rewards tags: listing with category 'Rooms' and tag 'beach' matches beach query", () => {
        const mockListings = [
            {
                _id: "room_beach",
                title: "Seaside Haven",
                description: "A comfortable stay near the water",
                price: 2000,
                location: "Bali",
                country: "Indonesia",
                category: "Rooms", // formal category differs from query 'Beach Houses'
                tags: ["beach", "romantic"]
            },
            {
                _id: "room_city",
                title: "Downtown Suite",
                description: "In the middle of the city",
                price: 2000,
                location: "Bali",
                country: "Indonesia",
                category: "Rooms",
                tags: ["city"]
            }
        ];

        const criteria = {
            destination: { city: "Bali", country: "Indonesia", isExplicit: true },
            category: "Beach Houses",
            propertyTypeSynonyms: ["beach house", "beach"],
            themes: ["beach"]
        };

        const ranked = aiSearchHelper.rankListings(mockListings, criteria);
        assert(ranked.length > 0);
        // room_beach matches destination + tag 'beach'
        assert.strictEqual(ranked[0]._id, "room_beach");
        assert(ranked[0]._matchReason.includes("Tagged 'beach'"));
    });

    it("AI Search ranking does NOT discard relevant title/tag match solely because formal category differs", () => {
        const mockListings = [
            {
                _id: "cottage_in_rooms",
                title: "Cozy Beachfront Cottage",
                description: "Escape to this charming cottage for a relaxing getaway.",
                price: 1500,
                location: "Malibu",
                country: "United States",
                category: "Rooms", // Stored as Rooms in DB
                tags: ["beach", "peaceful"]
            }
        ];

        const criteria = {
            destination: { city: "Malibu", country: "United States", isExplicit: true },
            category: "Cottages",
            propertyTypeSynonyms: ["cottage"],
            themes: ["beach", "peaceful"]
        };

        const ranked = aiSearchHelper.rankListings(mockListings, criteria);
        assert.strictEqual(ranked.length, 1);
        assert.strictEqual(ranked[0]._id, "cottage_in_rooms");
        assert(ranked[0]._relevanceScore >= 50); // High relevance from title, tags, and destination
    });

    it("AI Search maintains strict budget and destination hard constraints even when tags match", () => {
        const mockListings = [
            {
                _id: "expensive_beach",
                title: "Luxury Beachfront Palace",
                description: "Super expensive beach estate",
                price: 12000,
                location: "Goa",
                country: "India",
                category: "Villas",
                tags: ["beach", "luxury"]
            },
            {
                _id: "wrong_dest_beach",
                title: "Cancun Beach House",
                description: "Beach house in Mexico",
                price: 3000,
                location: "Cancun",
                country: "Mexico",
                category: "Beach Houses",
                tags: ["beach"]
            }
        ];

        // 1. Budget constraint violation
        const budgetCriteria = {
            destination: { city: "Goa", country: "India", isExplicit: true },
            budget: { maxPrice: 5000, isExplicit: true },
            maxPrice: 5000,
            themes: ["beach"]
        };
        const budgetRanked = aiSearchHelper.rankListings(mockListings, budgetCriteria);
        assert.strictEqual(budgetRanked.length, 0, "Listing exceeding maxPrice must be excluded despite beach tag");

        // 2. Destination constraint violation
        const destCriteria = {
            destination: { city: "Goa", country: "India", isExplicit: true },
            themes: ["beach"]
        };
        const destRanked = aiSearchHelper.rankListings(mockListings.filter(l => l._id === "wrong_dest_beach"), destCriteria);
        assert.strictEqual(destRanked.length, 0, "Listing in Cancun must not match Goa search despite beach tag");
    });
}

module.exports = { runCategoryTagsTests };
