// tests/test-seed-dataset.js
// Focused automated tests for the Phase 1 dataset expansion & seeding script

const assert = require('assert');
const Listing = require('../models/listings');
const additionalListings = require('../scripts/additional-listings-data');
const { classifyListing, TARGET_DISTRIBUTION, TOTAL_TARGET } = require('../scripts/seed-additional-listings');

let passed = 0;
let failed = 0;

function it(desc, fn) {
    try {
        fn();
        console.log(`  ✓ PASS: ${desc}`);
        passed++;
    } catch (err) {
        console.error(`  ✗ FAIL: ${desc}`);
        console.error(`    ${err.message}`);
        failed++;
    }
}

async function itAsync(desc, fn) {
    try {
        await fn();
        console.log(`  ✓ PASS: ${desc}`);
        passed++;
    } catch (err) {
        console.error(`  ✗ FAIL: ${desc}`);
        console.error(`    ${err.message}`);
        failed++;
    }
}

async function runTests() {
    console.log("\n==================================================");
    console.log("RUNNING PHASE 1 DATASET & SEEDING AUTOMATED TESTS");
    console.log("==================================================\n");

    console.log("--- 1. Geographic Classification Unit Tests ---");
    it("classifies Goa, Mumbai, Pune, and Lonavala destinations correctly", () => {
        assert.strictEqual(classifyListing({ location: "Candolim, Goa", country: "India" }), "Goa, Mumbai, Pune, Lonavala");
        assert.strictEqual(classifyListing({ location: "Bandra, Mumbai", country: "India" }), "Goa, Mumbai, Pune, Lonavala");
        assert.strictEqual(classifyListing({ location: "Koregaon Park, Pune", country: "India" }), "Goa, Mumbai, Pune, Lonavala");
        assert.strictEqual(classifyListing({ location: "Tungarli, Lonavala", country: "India" }), "Goa, Mumbai, Pune, Lonavala");
        assert.strictEqual(classifyListing({ location: "Neral", country: "India", title: "Aai Bangla" }), "Goa, Mumbai, Pune, Lonavala");
    });

    it("classifies Manali, Shimla, and Kashmir destinations correctly", () => {
        assert.strictEqual(classifyListing({ location: "Old Manali", country: "India" }), "Manali, Shimla, Kashmir");
        assert.strictEqual(classifyListing({ location: "Mall Road, Shimla", country: "India" }), "Manali, Shimla, Kashmir");
        assert.strictEqual(classifyListing({ location: "Gulmarg, Kashmir", country: "India" }), "Manali, Shimla, Kashmir");
        assert.strictEqual(classifyListing({ location: "Pahalgam, Kashmir", country: "India" }), "Manali, Shimla, Kashmir");
        assert.strictEqual(classifyListing({ location: "Srinagar", country: "India", title: "Dal Lake Houseboat" }), "Manali, Shimla, Kashmir");
    });

    it("classifies Jaipur, Udaipur, and Kerala destinations correctly", () => {
        assert.strictEqual(classifyListing({ location: "Amer, Jaipur", country: "India" }), "Jaipur, Udaipur, Kerala");
        assert.strictEqual(classifyListing({ location: "Lake Pichola, Udaipur", country: "India" }), "Jaipur, Udaipur, Kerala");
        assert.strictEqual(classifyListing({ location: "Munnar, Kerala", country: "India" }), "Jaipur, Udaipur, Kerala");
        assert.strictEqual(classifyListing({ location: "Alleppey, Kerala", country: "India" }), "Jaipur, Udaipur, Kerala");
        assert.strictEqual(classifyListing({ location: "Fort Kochi, Kerala", country: "India" }), "Jaipur, Udaipur, Kerala");
    });

    it("classifies Bali, Maldives, and Thailand destinations correctly", () => {
        assert.strictEqual(classifyListing({ location: "Ubud, Bali", country: "Indonesia" }), "Bali, Maldives, Thailand");
        assert.strictEqual(classifyListing({ location: "North Malé Atoll", country: "Maldives" }), "Bali, Maldives, Thailand");
        assert.strictEqual(classifyListing({ location: "Phuket", country: "Thailand" }), "Bali, Maldives, Thailand");
        assert.strictEqual(classifyListing({ location: "Bangkok", country: "Thailand" }), "Bali, Maldives, Thailand");
    });

    it("classifies Europe and United States destinations correctly", () => {
        assert.strictEqual(classifyListing({ location: "Paris", country: "France" }), "Europe, United States");
        assert.strictEqual(classifyListing({ location: "Santorini", country: "Greece" }), "Europe, United States");
        assert.strictEqual(classifyListing({ location: "Amsterdam", country: "Netherlands" }), "Europe, United States");
        assert.strictEqual(classifyListing({ location: "New York City", country: "United States" }), "Europe, United States");
        assert.strictEqual(classifyListing({ location: "Florence", country: "Italy" }), "Europe, United States");
    });

    it("classifies other international destinations correctly", () => {
        assert.strictEqual(classifyListing({ location: "Tokyo", country: "Japan" }), "Other destinations");
        assert.strictEqual(classifyListing({ location: "Sydney", country: "Australia" }), "Other destinations");
        assert.strictEqual(classifyListing({ location: "Dubai", country: "United Arab Emirates" }), "Other destinations");
        assert.strictEqual(classifyListing({ location: "Cape Town", country: "South Africa" }), "Other destinations");
        assert.strictEqual(classifyListing({ location: "Queenstown", country: "New Zealand" }), "Other destinations");
    });

    console.log("\n--- 2. Dataset Distribution & Target Math Tests ---");
    it("verifies target distribution sums to exactly 120", () => {
        const sum = Object.values(TARGET_DISTRIBUTION).reduce((a, b) => a + b, 0);
        assert.strictEqual(sum, 120);
        assert.strictEqual(TOTAL_TARGET, 120);
    });

    it("verifies additionalListings contains exactly 104 entries", () => {
        assert.strictEqual(additionalListings.length, 104);
    });

    it("verifies group distribution in additionalListings matches planned missing counts", () => {
        const counts = {};
        for (let item of additionalListings) {
            counts[item.group] = (counts[item.group] || 0) + 1;
        }
        assert.strictEqual(counts['Goa, Mumbai, Pune, Lonavala'], 29);
        assert.strictEqual(counts['Manali, Shimla, Kashmir'], 25);
        assert.strictEqual(counts['Jaipur, Udaipur, Kerala'], 20);
        assert.strictEqual(counts['Bali, Maldives, Thailand'], 18);
        assert.strictEqual(counts['Europe, United States'], 5);
        assert.strictEqual(counts['Other destinations'], 7);
    });

    console.log("\n--- 3. Dataset Uniqueness & Schema Validity Tests ---");
    it("verifies all 104 items have unique seedIds", () => {
        const seedIds = new Set(additionalListings.map(l => l.seedId));
        assert.strictEqual(seedIds.size, 104);
    });

    it("verifies all 104 items have unique property titles", () => {
        const titles = new Set(additionalListings.map(l => l.title));
        assert.strictEqual(titles.size, 104);
    });

    it("verifies all 104 items have unique image URLs", () => {
        const urls = new Set(additionalListings.map(l => l.image.url));
        assert.strictEqual(urls.size, 104);
    });

    it("verifies all categories exist in Listing.ALL_CATEGORIES", () => {
        for (let item of additionalListings) {
            assert.ok(
                Listing.ALL_CATEGORIES.includes(item.category),
                `Invalid category '${item.category}' in listing '${item.title}'`
            );
        }
    });

    it("verifies all tags exist in Listing.ALLOWED_TAGS", () => {
        for (let item of additionalListings) {
            for (let tag of (item.tags || [])) {
                assert.ok(
                    Listing.ALLOWED_TAGS.includes(tag),
                    `Invalid tag '${tag}' in listing '${item.title}'`
                );
            }
        }
    });

    await itAsync("verifies every listing item passes Mongoose model validation", async () => {
        const mockOwnerId = new (require('mongoose').Types.ObjectId)();
        for (let item of additionalListings) {
            const doc = new Listing({
                ...item,
                owner: mockOwnerId,
                isDemo: true
            });
            await doc.validate();
        }
    });

    console.log("\n--- 4. Image URL Structure & Safety Tests ---");
    it("verifies all image objects have valid url and filename attributes", () => {
        for (let item of additionalListings) {
            assert.ok(item.image, `Missing image in ${item.title}`);
            assert.ok(typeof item.image.url === 'string' && item.image.url.startsWith('https://'), `Invalid url in ${item.title}`);
            assert.ok(typeof item.image.filename === 'string' && item.image.filename.length > 0, `Invalid filename in ${item.title}`);
        }
    });

    it("verifies all listing prices are realistic non-negative INR values", () => {
        for (let item of additionalListings) {
            assert.ok(typeof item.price === 'number' && item.price >= 1000 && item.price <= 50000,
                `Unrealistic price ${item.price} in ${item.title}`);
        }
    });

    it("verifies all titles designate demo status safely", () => {
        for (let item of additionalListings) {
            assert.ok(item.title.includes('(Demo)') || item.description.toLowerCase().includes('demo'),
                `Listing ${item.title} should explicitly indicate demo status`);
        }
    });

    console.log("\n==================================================");
    console.log(`TOTAL TESTS: ${passed + failed}`);
    console.log(`PASSED: ${passed}`);
    console.log(`FAILED: ${failed}`);
    console.log("==================================================\n");

    if (failed > 0) {
        process.exit(1);
    }
}

runTests();
