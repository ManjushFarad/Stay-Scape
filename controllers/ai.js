const Listing = require("../models/listings.js");
const aiSearchHelper = require("../utils/aiSearch.js");

module.exports.search = async (req, res) => {
    const rawQuery = (req.body && (req.body.q || req.body.search)) || (req.query && (req.query.q || req.query.search)) || "";
    const query = typeof rawQuery === 'string' ? rawQuery.trim() : "";

    if (!query) {
        req.flash("error", "Please provide a query for AI search.");
        return res.redirect("/listings");
    }

    if (query.length > aiSearchHelper.MAX_QUERY_LENGTH) {
        return res.render("./listings/index.ejs", {
            allListings: [],
            selectedCategory: 'all',
            aiSearchQuery: query,
            aiError: `Search query is too long (maximum ${aiSearchHelper.MAX_QUERY_LENGTH} characters).`
        });
    }

    // Stage A: Intent Extraction
    const extractionResult = await aiSearchHelper.extractCriteria(query);

    if (extractionResult.error || !extractionResult.rawCriteria) {
        return res.render("./listings/index.ejs", {
            allListings: [],
            selectedCategory: 'all',
            aiSearchQuery: query,
            aiError: extractionResult.error || "AI Search is temporarily unavailable. Please try again in a moment."
        });
    }

    const validation = aiSearchHelper.validateSearchCriteria(extractionResult.rawCriteria);
    if (!validation.isValid || !validation.criteria || validation.criteria.isAmbiguous) {
        return res.render("./listings/index.ejs", {
            allListings: [],
            selectedCategory: 'all',
            aiSearchQuery: query,
            aiError: "We couldn't identify specific travel criteria for this query. Try including a destination, category, or budget (e.g. 'Beach house in Bali under 5000' or 'Peaceful mountain stay')."
        });
    }

    const criteria = validation.criteria;

    // Stage B: Candidate Retrieval
    const mongoFilter = aiSearchHelper.buildMongoFilter(criteria);
    let candidates = [];

    if (mongoFilter) {
        let queryObj = Listing.find(mongoFilter);
        if (typeof queryObj.limit === 'function') {
            queryObj = queryObj.limit(50);
        }
        if (typeof queryObj.lean === 'function') {
            queryObj = queryObj.lean();
        }
        candidates = await queryObj;
    } else {
        // In the rare event no candidate filter could be formed, don't execute an unbounded search
        return res.render("./listings/index.ejs", {
            allListings: [],
            selectedCategory: 'all',
            aiSearchQuery: query,
            aiCriteria: criteria,
            aiError: "We couldn't identify specific travel criteria for this query. Try including a destination, category, or budget."
        });
    }

    // If candidate retrieval yielded 0 results, but explicit destination exists (e.g. "camping in Goa"),
    // retrieve candidates by hard constraints (destination & budget) to rank alternatives!
    const hasExplicitDest = Boolean(
        criteria.location ||
        criteria.country ||
        (criteria.destination && (
            criteria.destination.isExplicit ||
            criteria.destination.city ||
            criteria.destination.country ||
            criteria.destination.region ||
            (criteria.destination.countries && criteria.destination.countries.length > 0)
        ))
    );

    let isAlternativeSearch = false;
    if (candidates.length === 0 && hasExplicitDest) {
        const hardFilter = aiSearchHelper.buildHardConstraintsFilter(criteria);
        if (hardFilter) {
            let hardQueryObj = Listing.find(hardFilter);
            if (typeof hardQueryObj.limit === 'function') {
                hardQueryObj = hardQueryObj.limit(50);
            }
            if (typeof hardQueryObj.lean === 'function') {
                hardQueryObj = hardQueryObj.lean();
            }
            const altCandidates = await hardQueryObj;
            if (altCandidates.length > 0) {
                candidates = altCandidates;
                isAlternativeSearch = true;
            }
        }
    }

    // Stage C: Relevance Ranking
    const rankedListings = aiSearchHelper.rankListings(candidates, criteria, { isAlternative: isAlternativeSearch });

    // Stage D: Honest Results & Diagnostics
    let aiNotice = null;
    if (rankedListings.length === 0) {
        aiNotice = await aiSearchHelper.diagnoseEmptyResults(Listing, criteria, query);
    }

    return res.render("./listings/index.ejs", {
        allListings: rankedListings,
        selectedCategory: criteria.category || 'all',
        aiSearchQuery: query,
        aiCriteria: criteria,
        aiSummary: criteria.intentSummary,
        aiNotice: aiNotice,
        unsupportedPreferences: criteria.unsupportedPreferences || [],
        aiError: null
    });
};
