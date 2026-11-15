require('dotenv').config();
const mongoose = require('mongoose');
const Listing = require('../models/listings.js');
const aiSearchHelper = require('../utils/aiSearch.js');

const queries = [
    "Beach house in Goa under 5000.",
    "I want a peaceful mountain stay for a weekend.",
    "Find luxury accommodation near Manali.",
    "Cheap places to stay in Goa.",
    "Show me cottages surrounded by nature.",
    "A romantic villa for couples.",
    "Find a farm stay in India below 3000.",
    "I want somewhere cold with mountain views.",
    "Show beach properties, but nothing too expensive.",
    "Find properties in Goa, preferably villas, with a budget of 4000.",
    "Show me affordable places for a family vacation.",
    "I want a stay similar to a luxury resort in the mountains.",
    "Overwater luxury villa in Maldives.",
    "Modern apartment in New York under 1500.",
    "Historic stay in Italy.",
    "Completely random gibberish xyzabc12345."
];

async function runLiveTests() {
    console.log("Connecting to MongoDB Atlas...");
    await mongoose.connect(process.env.ATLAS_DB);
    console.log("Connected successfully.\n");

    const results = [];

    for (let i = 0; i < queries.length; i++) {
        const q = queries[i];
        console.log(`\n======================================================================`);
        console.log(`TEST ${i + 1}/${queries.length}: "${q}"`);
        console.log(`======================================================================`);

        // Stage A: Intent Extraction
        const extraction = await aiSearchHelper.extractCriteria(q);
        if (extraction.error || !extraction.rawCriteria) {
            console.log(`Extraction failed: ${extraction.error}`);
            results.push({
                query: q,
                extractedIntent: null,
                candidateCount: 0,
                topResults: [],
                relevanceExplanation: "Extraction failed or service unavailable.",
                emptyResultCheck: "N/A",
                limitations: "API error"
            });
            continue;
        }

        const validation = aiSearchHelper.validateSearchCriteria(extraction.rawCriteria);
        if (!validation.isValid || !validation.criteria || validation.criteria.isAmbiguous) {
            console.log(`Query flagged as ambiguous / no specific travel criteria.`);
            results.push({
                query: q,
                extractedIntent: extraction.rawCriteria,
                candidateCount: 0,
                topResults: [],
                relevanceExplanation: "Ambiguous query safely rejected without executing unbounded search.",
                emptyResultCheck: "Correctly returned no results with request for clarification.",
                limitations: "Input lacked accommodation or destination terms."
            });
            continue;
        }

        const criteria = validation.criteria;
        console.log(`Extracted Intent Summary:`, criteria.intentSummary || "N/A");
        console.log(`Destination:`, JSON.stringify(criteria.destination));
        console.log(`Category:`, criteria.category);
        console.log(`Property Synonyms:`, criteria.propertyTypeSynonyms);
        console.log(`Budget:`, JSON.stringify(criteria.budget));
        console.log(`Themes:`, criteria.themes);
        if (criteria.unsupportedPreferences.length > 0) {
            console.log(`Unsupported Preferences:`, criteria.unsupportedPreferences);
        }

        // Stage B: Candidate Retrieval
        const mongoFilter = aiSearchHelper.buildMongoFilter(criteria);
        let candidates = [];
        if (mongoFilter) {
            candidates = await Listing.find(mongoFilter).limit(50).lean();
        }
        console.log(`Candidates Retrieved from MongoDB: ${candidates.length}`);

        // Stage C: Relevance Ranking
        const ranked = aiSearchHelper.rankListings(candidates, criteria);
        console.log(`Ranked Matches Found: ${ranked.length}`);

        // Stage D: Diagnostics
        let diag = null;
        if (ranked.length === 0) {
            diag = await aiSearchHelper.diagnoseEmptyResults(Listing, criteria, q);
            console.log(`Diagnostic Notice: [${diag.reasonCode}] ${diag.message}`);
            console.log(`Suggestion: ${diag.suggestion}`);
        } else {
            ranked.slice(0, 3).forEach((r, idx) => {
                console.log(`  Top ${idx + 1}: "${r.title}" (₹${r.price.toLocaleString('en-IN')}, ${r.location}, ${r.country}) -> Reason: ${r._matchReason || 'Criteria match'}`);
            });
        }

        results.push({
            query: q,
            intent: criteria,
            candidateCount: candidates.length,
            rankedCount: ranked.length,
            topResults: ranked.slice(0, 3).map(r => ({
                title: r.title,
                price: `₹${r.price.toLocaleString('en-IN')}`,
                location: `${r.location}, ${r.country}`,
                category: r.category,
                reason: r._matchReason
            })),
            diagnostics: diag
        });
    }

    console.log("\n\n======================================================================");
    console.log("FINAL SUMMARY REPORT FOR 16 DIVERSE QUERIES");
    console.log("======================================================================\n");

    const fs = require('fs');
    fs.writeFileSync('tests/live-results.json', JSON.stringify(results, null, 2));
    console.log("Live results saved to tests/live-results.json");

    await mongoose.disconnect();
}

runLiveTests().catch(err => {
    console.error("Live test runner failed:", err);
    process.exit(1);
});
