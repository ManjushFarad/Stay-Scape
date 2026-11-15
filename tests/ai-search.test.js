const assert = require('assert');
const fs = require('fs');
const path = require('path');
const ejs = require('ejs');
const aiSearchHelper = require('../utils/aiSearch.js');
const aiController = require('../controllers/ai.js');
const listingController = require('../controllers/listing.js');
const Listing = require('../models/listings.js');
const aiRouter = require('../routes/ai.js');
const listingsRouter = require('../routes/listings.js');

async function runAiSearchTests(it, itAsync) {
    console.log("\n--- 5. AI Search Criteria Validation Tests ---");

    it("validates finite, non-negative price ranges (minPrice <= maxPrice)", () => {
        const valid = aiSearchHelper.validateSearchCriteria({
            minPrice: 2000,
            maxPrice: 5000
        });
        assert.strictEqual(valid.isValid, true);
        assert.strictEqual(valid.criteria.minPrice, 2000);
        assert.strictEqual(valid.criteria.maxPrice, 5000);
    });

    it("coerces valid numeric strings to numbers", () => {
        const valid = aiSearchHelper.validateSearchCriteria({
            minPrice: "1500",
            maxPrice: "4000"
        });
        assert.strictEqual(valid.isValid, true);
        assert.strictEqual(valid.criteria.minPrice, 1500);
        assert.strictEqual(valid.criteria.maxPrice, 4000);
    });

    it("rejects negative minPrice", () => {
        const res = aiSearchHelper.validateSearchCriteria({
            minPrice: -500,
            location: "Goa"
        });
        assert.strictEqual(res.isValid, false);
        assert(res.reason.includes("non-negative"));
    });

    it("rejects negative maxPrice", () => {
        const res = aiSearchHelper.validateSearchCriteria({
            maxPrice: -100,
            location: "Goa"
        });
        assert.strictEqual(res.isValid, false);
        assert(res.reason.includes("non-negative"));
    });

    it("rejects non-finite prices (NaN / Infinity)", () => {
        const resNaN = aiSearchHelper.validateSearchCriteria({
            minPrice: "invalid_num",
            location: "Goa"
        });
        assert.strictEqual(resNaN.isValid, false);

        const resInf = aiSearchHelper.validateSearchCriteria({
            maxPrice: Infinity,
            location: "Goa"
        });
        assert.strictEqual(resInf.isValid, false);
    });

    it("rejects when minPrice > maxPrice", () => {
        const res = aiSearchHelper.validateSearchCriteria({
            minPrice: 8000,
            maxPrice: 3000,
            location: "Goa"
        });
        assert.strictEqual(res.isValid, false);
        assert(res.reason.includes("cannot be greater than maxPrice"));
    });

    it("allows equal minPrice and maxPrice for exact price search", () => {
        const res = aiSearchHelper.validateSearchCriteria({
            minPrice: 5000,
            maxPrice: 5000
        });
        assert.strictEqual(res.isValid, true);
    });

    it("validates allowed category enum values with case-insensitivity and canonicalization", () => {
        const res1 = aiSearchHelper.validateSearchCriteria({ category: "Beach Houses" });
        assert.strictEqual(res1.isValid, true);
        assert.strictEqual(res1.criteria.category, "Beach Houses");

        const res2 = aiSearchHelper.validateSearchCriteria({ category: "beach houses" });
        assert.strictEqual(res2.isValid, true);
        assert.strictEqual(res2.criteria.category, "Beach Houses");

        const res3 = aiSearchHelper.validateSearchCriteria({ category: "villa" });
        assert.strictEqual(res3.isValid, true);
        assert.strictEqual(res3.criteria.category, "Villas");
    });

    it("rejects invalid category enum values", () => {
        const res = aiSearchHelper.validateSearchCriteria({
            category: "Spaceship",
            location: "Goa"
        });
        assert.strictEqual(res.isValid, false);
        assert(res.reason.includes("Invalid category"));
    });

    it("enforces string length limits (MAX_STRING_LENGTH = 100)", () => {
        const longString = "A".repeat(101);
        const res = aiSearchHelper.validateSearchCriteria({
            location: longString
        });
        assert.strictEqual(res.isValid, false);
        assert(res.reason.includes("exceeds the maximum allowed length"));
    });

    it("rejects when all search criteria are null or empty (prevents unfiltered search)", () => {
        const resNull = aiSearchHelper.validateSearchCriteria({
            category: null,
            location: null,
            country: null,
            minPrice: null,
            maxPrice: null,
            keywords: null
        });
        assert.strictEqual(resNull.isValid, false);
        assert(resNull.reason.includes("All search criteria are null or empty"));

        const resEmptyObj = aiSearchHelper.validateSearchCriteria({});
        assert.strictEqual(resEmptyObj.isValid, false);

        const resNonObj = aiSearchHelper.validateSearchCriteria(null);
        assert.strictEqual(resNonObj.isValid, false);
    });

    console.log("\n--- 6. MongoDB Filter Construction Tests ---");

    it("buildMongoFilter returns null for invalid or empty criteria (NEVER returns empty {})", () => {
        assert.strictEqual(aiSearchHelper.buildMongoFilter(null), null);
        assert.strictEqual(aiSearchHelper.buildMongoFilter({}), null);
        assert.strictEqual(aiSearchHelper.buildMongoFilter({ category: null, minPrice: null, maxPrice: null }), null);
    });

    it("builds correct filter for category and price bounds", () => {
        const criteria = {
            category: "Beach Houses",
            minPrice: 2000,
            maxPrice: 6000,
            location: null,
            country: null,
            keywords: null
        };
        const filter = aiSearchHelper.buildMongoFilter(criteria);
        assert.deepStrictEqual(filter, {
            $and: [
                { category: "Beach Houses" },
                { price: { $gte: 2000, $lte: 6000 } }
            ]
        });
    });

    it("escapes regex characters to prevent regex injection in location search", () => {
        const criteria = {
            location: "Goa (North).* [Beach]",
            category: null,
            minPrice: null,
            maxPrice: null,
            country: null,
            keywords: null
        };
        const filter = aiSearchHelper.buildMongoFilter(criteria);
        assert.strictEqual(filter.location.$options, 'i');
        assert.strictEqual(filter.location.$regex, "Goa \\(North\\)\\.\\* \\[Beach\\]");
    });

    it("constructs multi-field condition with $and cleanly", () => {
        const criteria = {
            category: "Villas",
            location: "Goa",
            country: "India",
            minPrice: 3000,
            maxPrice: 10000,
            keywords: "private pool"
        };
        const filter = aiSearchHelper.buildMongoFilter(criteria);
        assert.strictEqual(Array.isArray(filter.$and), true);
        assert.strictEqual(filter.$and.length, 5);
    });

    console.log("\n--- 7. Gemini SDK Migration & Error Sanitization Tests ---");

    it("parses raw JSON text from Gemini", () => {
        const raw = '{"category": "Villas", "location": "Goa", "maxPrice": 5000}';
        const parsed = aiSearchHelper.parseGeminiResponse(raw);
        assert.strictEqual(parsed.category, "Villas");
        assert.strictEqual(parsed.location, "Goa");
        assert.strictEqual(parsed.maxPrice, 5000);
    });

    it("parses JSON enclosed in markdown code fences", () => {
        const raw = '```json\n{"category": "Cottages", "location": "Manali"}\n```';
        const parsed = aiSearchHelper.parseGeminiResponse(raw);
        assert.strictEqual(parsed.category, "Cottages");
        assert.strictEqual(parsed.location, "Manali");
    });

    it("sanitizes error messages removing GEMINI_API_KEY and ?key= query parameters", () => {
        process.env.GEMINI_API_KEY = "test_secret_key_12345";
        const errorWithUrl = new Error("Error fetching from https://generativelanguage.googleapis.com/v1beta/models?key=test_secret_key_12345: 503 unavailable");
        const sanitized = aiSearchHelper.sanitizeErrorMessage(errorWithUrl);
        assert.strictEqual(sanitized.includes("test_secret_key_12345"), false);
        assert(sanitized.includes("REDACTED"));
    });

    it("isTransientError correctly identifies 429, 503, 504 and deadline exceeded", () => {
        assert.strictEqual(aiSearchHelper.isTransientError({ status: 504 }), true);
        assert.strictEqual(aiSearchHelper.isTransientError({ code: 503 }), true);
        assert.strictEqual(aiSearchHelper.isTransientError({ status: 429 }), true);
        assert.strictEqual(aiSearchHelper.isTransientError(new Error('Deadline expired before operation could complete')), true);
        assert.strictEqual(aiSearchHelper.isTransientError(new Error('connect ETIMEDOUT')), true);
        assert.strictEqual(aiSearchHelper.isTransientError({ status: 400 }), false);
        assert.strictEqual(aiSearchHelper.isTransientError({ status: 404 }), false);
    });

    it("isPermanentError correctly identifies 400, 401, 403, 404", () => {
        assert.strictEqual(aiSearchHelper.isPermanentError({ status: 400 }), true);
        assert.strictEqual(aiSearchHelper.isPermanentError({ status: 401 }), true);
        assert.strictEqual(aiSearchHelper.isPermanentError({ status: 403 }), true);
        assert.strictEqual(aiSearchHelper.isPermanentError({ status: 404 }), true);
        assert.strictEqual(aiSearchHelper.isPermanentError(new Error('NOT_FOUND')), true);
        assert.strictEqual(aiSearchHelper.isPermanentError({ status: 504 }), false);
    });

    await itAsync("extractCriteria handles @google/genai client structure (models.generateContent)", async () => {
        const mockClient = {
            models: {
                generateContent: async () => ({
                    text: JSON.stringify({
                        category: "Beach Houses",
                        location: "Goa",
                        maxPrice: 6000
                    })
                })
            }
        };

        const res = await aiSearchHelper.extractCriteria("beach houses in Goa under 6000", {
            apiKey: "dummy_key",
            genAIClient: mockClient
        });

        assert.strictEqual(Boolean(res.rawCriteria), true);
        assert.strictEqual(res.rawCriteria.category, "Beach Houses");
        assert.strictEqual(res.rawCriteria.location, "Goa");
        assert.strictEqual(res.rawCriteria.maxPrice, 6000);
    });

    await itAsync("extractCriteria supports backward-compatible mock client (getGenerativeModel)", async () => {
        const mockClient = {
            getGenerativeModel: () => ({
                generateContent: async () => ({
                    response: {
                        text: () => JSON.stringify({
                            category: "Cottages",
                            location: "Manali"
                        })
                    }
                })
            })
        };

        const res = await aiSearchHelper.extractCriteria("cottages in Manali", {
            apiKey: "dummy_key",
            genAIClient: mockClient
        });

        assert.strictEqual(Boolean(res.rawCriteria), true);
        assert.strictEqual(res.rawCriteria.category, "Cottages");
        assert.strictEqual(res.rawCriteria.location, "Manali");
    });

    await itAsync("extractCriteria handles API error gracefully and returns user-friendly message without raw JSON", async () => {
        const mockClient = {
            models: {
                generateContent: async () => {
                    const err = new Error('{"error":{"code":504,"message":"Deadline expired before operation could complete.","status":"DEADLINE_EXCEEDED"}}');
                    err.status = 504;
                    throw err;
                }
            }
        };

        const res = await aiSearchHelper.extractCriteria("beach house in Goa", {
            apiKey: "dummy_key",
            genAIClient: mockClient,
            disableRetry: true
        });

        assert.strictEqual(Boolean(res.error), true);
        assert.strictEqual(res.error, "AI Search is temporarily unavailable. Please try again in a moment.");
        // Raw error JSON should NEVER be returned as the error string
        assert.strictEqual(res.error.includes("DEADLINE_EXCEEDED"), false);
        assert.strictEqual(res.error.includes('{"error"'), false);
    });

    await itAsync("extractCriteria performs bounded retry on transient error and recovers when retry succeeds", async () => {
        let attempts = 0;
        const mockClient = {
            models: {
                generateContent: async () => {
                    attempts++;
                    if (attempts === 1) {
                        const err = new Error("Deadline expired (504)");
                        err.status = 504;
                        throw err;
                    }
                    return {
                        text: JSON.stringify({
                            category: "Villas",
                            location: "Goa"
                        })
                    };
                }
            }
        };

        const res = await aiSearchHelper.extractCriteria("villas in Goa", {
            apiKey: "dummy_key",
            genAIClient: mockClient
        });

        assert.strictEqual(attempts, 2);
        assert.strictEqual(Boolean(res.rawCriteria), true);
        assert.strictEqual(res.rawCriteria.category, "Villas");
        assert.strictEqual(res.rawCriteria.location, "Goa");
    });

    await itAsync("extractCriteria does not retry permanent errors (e.g. 401 unauthorized)", async () => {
        let attempts = 0;
        const mockClient = {
            models: {
                generateContent: async () => {
                    attempts++;
                    const err = new Error("API_KEY_INVALID (401)");
                    err.status = 401;
                    throw err;
                }
            }
        };

        const res = await aiSearchHelper.extractCriteria("villas in Goa", {
            apiKey: "dummy_key",
            genAIClient: mockClient
        });

        assert.strictEqual(attempts, 1); // Only 1 attempt, no retry
        assert.strictEqual(res.error, "AI Search is temporarily unavailable. Please try again in a moment.");
    });

    await itAsync("extractCriteria returns friendly error when API key is not configured", async () => {
        const origKey = process.env.GEMINI_API_KEY;
        delete process.env.GEMINI_API_KEY;
        try {
            const res = await aiSearchHelper.extractCriteria("cozy cottage in Manali", { apiKey: "" });
            assert.strictEqual(Boolean(res.error), true);
            assert.strictEqual(res.error, "AI Search is temporarily unavailable. Please try again in a moment.");
        } finally {
            if (origKey) process.env.GEMINI_API_KEY = origKey;
        }
    });

    it("DEFAULT_TIMEOUT_MS is bounded and set to a safe value (35000ms)", () => {
        assert.strictEqual(aiSearchHelper.DEFAULT_TIMEOUT_MS, 35000);
        assert.strictEqual(aiSearchHelper.DEFAULT_MAX_RETRIES, 2);
        assert.strictEqual(aiSearchHelper.DEFAULT_RETRY_INITIAL_DELAY_MS, 1000);
    });

    it("isTransientError handles 502, 408, AbortError, and TimeoutError", () => {
        assert.strictEqual(aiSearchHelper.isTransientError({ status: 502 }), true);
        assert.strictEqual(aiSearchHelper.isTransientError({ status: 408 }), true);
        assert.strictEqual(aiSearchHelper.isTransientError({ status: 500 }), true);
        const abortErr = new Error("The operation was aborted");
        abortErr.name = "AbortError";
        assert.strictEqual(aiSearchHelper.isTransientError(abortErr), true);
        const timeoutErr = new Error("Request timed out");
        timeoutErr.name = "TimeoutError";
        assert.strictEqual(aiSearchHelper.isTransientError(timeoutErr), true);
    });

    it("isPermanentError handles API_KEY_INVALID and INVALID_ARGUMENT", () => {
        assert.strictEqual(aiSearchHelper.isPermanentError(new Error("API_KEY_INVALID")), true);
        assert.strictEqual(aiSearchHelper.isPermanentError(new Error("INVALID_ARGUMENT: Bad query")), true);
        assert.strictEqual(aiSearchHelper.isPermanentError({ status: 403 }), true);
    });

    await itAsync("extractCriteria executes bounded exponential backoff on multiple transient 504 failures and succeeds", async () => {
        let attempts = 0;
        const delaysRecorded = [];
        const origSetTimeout = global.setTimeout;

        const mockClient = {
            models: {
                generateContent: async () => {
                    attempts++;
                    if (attempts < 3) {
                        const err = new Error('{"error":{"code":504,"message":"Deadline expired before operation could complete.","status":"DEADLINE_EXCEEDED"}}');
                        err.status = 504;
                        throw err;
                    }
                    return {
                        text: JSON.stringify({
                            destination: { city: "Goa", country: "India", isExplicit: true },
                            category: "Villas",
                            budget: { minPrice: null, maxPrice: 8000, isExplicit: true }
                        })
                    };
                }
            }
        };

        const res = await aiSearchHelper.extractCriteria("villas in Goa under 8000", {
            apiKey: "dummy_key",
            genAIClient: mockClient,
            maxRetries: 2,
            initialRetryDelay: 20 // fast backoff for unit tests: 20ms, then 40ms
        });

        assert.strictEqual(attempts, 3, "Expected 3 attempts (1 initial + 2 retries)");
        assert.strictEqual(Boolean(res.rawCriteria), true);
        assert.strictEqual(res.rawCriteria.category, "Villas");
        assert.strictEqual(res.rawCriteria.destination.city, "Goa");
        assert.strictEqual(res.rawCriteria.budget.maxPrice, 8000);
    });

    await itAsync("extractCriteria fails gracefully when all retries are exhausted on persistent 504 DEADLINE_EXCEEDED", async () => {
        let attempts = 0;
        const mockClient = {
            models: {
                generateContent: async () => {
                    attempts++;
                    const err = new Error('{"error":{"code":504,"message":"Deadline expired before operation could complete.","status":"DEADLINE_EXCEEDED"}}');
                    err.status = 504;
                    throw err;
                }
            }
        };

        const res = await aiSearchHelper.extractCriteria("beach house in Goa", {
            apiKey: "dummy_key",
            genAIClient: mockClient,
            maxRetries: 2,
            initialRetryDelay: 10
        });

        assert.strictEqual(attempts, 3, "Expected 3 total attempts before exhaustion");
        assert.strictEqual(Boolean(res.error), true);
        assert.strictEqual(res.error, "AI Search is temporarily unavailable. Please try again in a moment.");
        // Must never leak internal error JSON or raw DEADLINE_EXCEEDED to client
        assert.strictEqual(res.error.includes("DEADLINE_EXCEEDED"), false);
        assert.strictEqual(res.error.includes("504"), false);
    });

    await itAsync("extractCriteria does not retry 400 INVALID_ARGUMENT or 403 PERMISSION_DENIED", async () => {
        let attempts400 = 0;
        const mockClient400 = {
            models: {
                generateContent: async () => {
                    attempts400++;
                    const err = new Error("INVALID_ARGUMENT: Request payload malformed");
                    err.status = 400;
                    throw err;
                }
            }
        };

        const res400 = await aiSearchHelper.extractCriteria("query", {
            apiKey: "dummy_key",
            genAIClient: mockClient400,
            maxRetries: 2,
            initialRetryDelay: 10
        });

        assert.strictEqual(attempts400, 1, "400 error must not be retried");
        assert.strictEqual(res400.error, "AI Search is temporarily unavailable. Please try again in a moment.");

        let attempts403 = 0;
        const mockClient403 = {
            models: {
                generateContent: async () => {
                    attempts403++;
                    const err = new Error("PERMISSION_DENIED: API key unauthorized");
                    err.status = 403;
                    throw err;
                }
            }
        };

        const res403 = await aiSearchHelper.extractCriteria("query", {
            apiKey: "dummy_key",
            genAIClient: mockClient403,
            maxRetries: 2,
            initialRetryDelay: 10
        });

        assert.strictEqual(attempts403, 1, "403 error must not be retried");
        assert.strictEqual(res403.error, "AI Search is temporarily unavailable. Please try again in a moment.");
    });

    console.log("\n--- 8. POST /ai/search Controller & Failure Flow Tests ---");

    await itAsync("aiController rejects empty query with flash error and redirect to /listings", async () => {
        let flashMsg = "";
        let redirectedTo = "";
        const req = {
            body: { q: "" },
            flash: (type, msg) => { flashMsg = msg; }
        };
        const res = {
            redirect: (url) => { redirectedTo = url; }
        };

        await aiController.search(req, res);
        assert.strictEqual(redirectedTo, "/listings");
        assert(flashMsg.includes("Please provide a query"));
    });

    await itAsync("aiController rejects query exceeding MAX_QUERY_LENGTH with aiError and empty listings (no keyword fallback)", async () => {
        let renderedView = "";
        let renderedData = null;
        const req = {
            body: { q: "a".repeat(301) },
            flash: () => {}
        };
        const res = {
            render: (view, data) => {
                renderedView = view;
                renderedData = data;
            }
        };

        await aiController.search(req, res);
        assert.strictEqual(renderedView, "./listings/index.ejs");
        assert.deepStrictEqual(renderedData.allListings, []);
        assert(renderedData.aiError.includes("Search query is too long"));
    });

    await itAsync("aiController handles API failure with friendly aiError and empty listings (never raw JSON)", async () => {
        const origExtract = aiSearchHelper.extractCriteria;
        aiSearchHelper.extractCriteria = async () => ({
            error: "AI Search is temporarily unavailable. Please try again in a moment."
        });

        let renderedView = "";
        let renderedData = null;
        let redirectedTo = "";
        const req = {
            body: { q: "Beach house in Goa under 5000" },
            flash: () => {}
        };
        const res = {
            render: (view, data) => {
                renderedView = view;
                renderedData = data;
            },
            redirect: (url) => { redirectedTo = url; }
        };

        try {
            await aiController.search(req, res);
            assert.strictEqual(redirectedTo, ""); // Did NOT redirect to keyword search!
            assert.strictEqual(renderedView, "./listings/index.ejs");
            assert.deepStrictEqual(renderedData.allListings, []); // No listings falsely shown
            assert.strictEqual(renderedData.aiSearchQuery, "Beach house in Goa under 5000");
            assert.strictEqual(renderedData.aiError, "AI Search is temporarily unavailable. Please try again in a moment.");
            assert.strictEqual(renderedData.aiError.includes("504"), false);
            assert.strictEqual(renderedData.aiError.includes("DEADLINE_EXCEEDED"), false);
        } finally {
            aiSearchHelper.extractCriteria = origExtract;
        }
    });

    await itAsync("aiController handles all-null criteria with friendly input message without calling Listing.find({})", async () => {
        const origExtract = aiSearchHelper.extractCriteria;
        let findCalled = false;
        const origFind = Listing.find;
        Listing.find = () => { findCalled = true; return Promise.resolve([]); };

        aiSearchHelper.extractCriteria = async () => ({
            rawCriteria: {
                category: null,
                location: null,
                country: null,
                minPrice: null,
                maxPrice: null,
                keywords: null
            }
        });

        let renderedView = "";
        let renderedData = null;
        const req = {
            body: { q: "completely vague search query" },
            flash: () => {}
        };
        const res = {
            render: (view, data) => {
                renderedView = view;
                renderedData = data;
            }
        };

        try {
            await aiController.search(req, res);
            assert.strictEqual(findCalled, false); // Listing.find was NOT called
            assert.strictEqual(renderedView, "./listings/index.ejs");
            assert.deepStrictEqual(renderedData.allListings, []);
            assert(renderedData.aiError.includes("We couldn't identify specific travel criteria"));
        } finally {
            aiSearchHelper.extractCriteria = origExtract;
            Listing.find = origFind;
        }
    });

    await itAsync("aiController handles invalid criteria (minPrice > maxPrice) without calling Listing.find({})", async () => {
        const origExtract = aiSearchHelper.extractCriteria;
        let findCalled = false;
        const origFind = Listing.find;
        Listing.find = () => { findCalled = true; return Promise.resolve([]); };

        aiSearchHelper.extractCriteria = async () => ({
            rawCriteria: {
                minPrice: 10000,
                maxPrice: 2000
            }
        });

        let renderedView = "";
        let renderedData = null;
        const req = {
            body: { q: "stays between 10000 and 2000" },
            flash: () => {}
        };
        const res = {
            render: (view, data) => {
                renderedView = view;
                renderedData = data;
            }
        };

        try {
            await aiController.search(req, res);
            assert.strictEqual(findCalled, false);
            assert.strictEqual(renderedView, "./listings/index.ejs");
            assert.deepStrictEqual(renderedData.allListings, []);
            assert(renderedData.aiError.includes("We couldn't identify specific travel criteria"));
        } finally {
            aiSearchHelper.extractCriteria = origExtract;
            Listing.find = origFind;
        }
    });

    await itAsync("aiController executes valid AI search and renders results with criteria", async () => {
        const origExtract = aiSearchHelper.extractCriteria;
        const origFind = Listing.find;

        let capturedFilter = null;
        Listing.find = (filter) => {
            capturedFilter = filter;
            return Promise.resolve([
                { _id: "listing1", title: "Goa Villa", price: 4500, category: "Villas", location: "Goa", image: { url: "" } }
            ]);
        };

        aiSearchHelper.extractCriteria = async () => ({
            rawCriteria: {
                category: "Villas",
                location: "Goa",
                maxPrice: 5000
            }
        });

        let renderedView = "";
        let renderedData = null;
        const req = {
            body: { q: "villas in Goa under 5000" },
            flash: () => {}
        };
        const res = {
            render: (view, data) => {
                renderedView = view;
                renderedData = data;
            }
        };

        try {
            await aiController.search(req, res);
            assert.strictEqual(renderedView, "./listings/index.ejs");
            assert.strictEqual(renderedData.allListings.length, 1);
            assert.strictEqual(renderedData.aiSearchQuery, "villas in Goa under 5000");
            assert.strictEqual(renderedData.aiCriteria.category, "Villas");
            assert.strictEqual(renderedData.aiCriteria.location, "Goa");
            assert.strictEqual(renderedData.aiCriteria.maxPrice, 5000);
            assert.strictEqual(renderedData.aiError, null);
            assert.deepStrictEqual(capturedFilter, {
                $and: [
                    { category: "Villas" },
                    { price: { $lte: 5000 } },
                    { location: { $regex: "Goa", $options: "i" } }
                ]
            });
        } finally {
            aiSearchHelper.extractCriteria = origExtract;
            Listing.find = origFind;
        }
    });

    console.log("\n--- 9. Architecture, Routes & Template Verification Tests ---");

    it("verifies routes/ai.js router defines POST /search", () => {
        assert(aiRouter && aiRouter.stack, "routes/ai.js should export an Express router");
        const postSearchRoute = aiRouter.stack.find(layer =>
            layer.route && layer.route.path === '/search' && layer.route.methods.post
        );
        assert(postSearchRoute, "routes/ai.js must define a POST /search route");
    });

    it("verifies routes/listings.js does NOT contain /ai-search route", () => {
        const aiSearchRoute = listingsRouter.stack.find(layer =>
            layer.route && layer.route.path === '/ai-search'
        );
        assert.strictEqual(Boolean(aiSearchRoute), false, "routes/listings.js should not define /ai-search");
    });

    it("verifies navbar modal uses POST /ai/search with proper Bootstrap 5 modal markup", () => {
        const navbarPath = path.join(__dirname, '../views/includes/navbar.ejs');
        const content = fs.readFileSync(navbarPath, 'utf8');

        assert(content.includes('action="/ai/search"'), "Navbar form action must be /ai/search");
        assert(content.includes('method="POST"'), "Navbar form method must be POST");
        assert(content.includes('id="aiSearchModal"'), "Modal must have id aiSearchModal");
        assert(content.includes('data-bs-toggle="modal"'), "Toggle button must use data-bs-toggle='modal'");
        assert(content.includes('data-bs-target="#aiSearchModal"'), "Target must be #aiSearchModal");
        assert(content.includes('data-bs-dismiss="modal"'), "Close/cancel button must use data-bs-dismiss='modal'");
    });

    it("verifies listings/index.ejs renders AI error alert without raw provider errors or duplicate empty-results card", () => {
        const indexPath = path.join(__dirname, '../views/listings/index.ejs');
        const template = fs.readFileSync(indexPath, 'utf8');

        const rendered = ejs.render(template, {
            layout: () => '',
            allListings: [],
            selectedCategory: 'all',
            aiSearchQuery: 'Beach house in Goa under 5000',
            aiError: 'AI Search is temporarily unavailable. Please try again in a moment.',
            currentUser: null,
            successMsg: [],
            errorMsg: []
        }, { filename: indexPath });

        assert(rendered.includes('AI Search Notice'), "Rendered view should contain 'AI Search Notice'");
        assert(rendered.includes('AI Search is temporarily unavailable'), "Rendered view should show friendly error message");
        assert.strictEqual(rendered.includes('{"error"'), false, "Rendered view must NEVER contain raw error JSON");
        assert.strictEqual(rendered.includes('DEADLINE_EXCEEDED'), false, "Rendered view must NEVER contain DEADLINE_EXCEEDED");
        assert(rendered.includes('Retry AI Search'), "Rendered view should offer 'Retry AI Search'");
        assert(rendered.includes('Switch to Standard Search'), "Rendered view should offer 'Switch to Standard Search'");
        assert(rendered.includes('/listings?search=Beach%20house%20in%20Goa%20under%205000'), "Standard search link should encode query");

        // Critical: Verify duplicate empty-results message is NOT displayed when aiError is present
        assert.strictEqual(rendered.includes('No destinations matched the current search criteria'), false,
            "When aiError is present, duplicate 'No listings found' card should NOT be rendered");
    });

    it("verifies listings/index.ejs DOES render empty-results card when search completed with 0 matches (no aiError)", () => {
        const indexPath = path.join(__dirname, '../views/listings/index.ejs');
        const template = fs.readFileSync(indexPath, 'utf8');

        const rendered = ejs.render(template, {
            layout: () => '',
            allListings: [],
            selectedCategory: 'all',
            aiSearchQuery: 'Castles in Arctic under 500',
            aiCriteria: { category: 'Castles', location: 'Arctic', maxPrice: 500 },
            aiError: null,
            currentUser: null,
            successMsg: [],
            errorMsg: []
        }, { filename: indexPath });

        assert(rendered.includes('No destinations matched the current search criteria'),
            "When search completed with 0 matches and no error, empty results card SHOULD be rendered");
    });

    it("verifies GEMINI_API_KEY is never referenced in client templates or client JS files", () => {
        const clientFiles = [
            path.join(__dirname, '../views/includes/navbar.ejs'),
            path.join(__dirname, '../views/listings/index.ejs'),
            path.join(__dirname, '../views/layouts/boilerplate.ejs'),
            path.join(__dirname, '../public/js/script.js'),
            path.join(__dirname, '../public/js/wishlist.js')
        ];

        for (const file of clientFiles) {
            if (fs.existsSync(file)) {
                const content = fs.readFileSync(file, 'utf8');
                assert.strictEqual(
                    content.includes("GEMINI_API_KEY"),
                    false,
                    `GEMINI_API_KEY found in client-facing file: ${file}`
                );
            }
        }
    });

    console.log("\n--- 10. Regression Tests for Original GET /listings Search & Category Filter ---");

    await itAsync("listingController.index filters by category when category query parameter is provided", async () => {
        let capturedFilter = null;
        const origFind = Listing.find;
        Listing.find = (filter) => {
            capturedFilter = filter;
            return Promise.resolve([{ _id: "1", title: "Room", category: "Rooms" }]);
        };

        const req = { query: { category: "Rooms" } };
        let renderedData = null;
        const res = {
            render: (view, data) => { renderedData = data; }
        };

        try {
            await listingController.index(req, res);
            assert.deepStrictEqual(capturedFilter, { category: "Rooms" });
            assert.strictEqual(renderedData.selectedCategory, "Rooms");
        } finally {
            Listing.find = origFind;
        }
    });

    await itAsync("listingController.index performs $or search across relevant fields when search is provided", async () => {
        let capturedFilter = null;
        const origFind = Listing.find;
        Listing.find = (filter) => {
            capturedFilter = filter;
            return Promise.resolve([{ _id: "2", title: "Goa Beach Villa", location: "Goa" }]);
        };

        const req = { query: { search: "Goa" } };
        let renderedData = null;
        const res = {
            render: (view, data) => { renderedData = data; }
        };

        try {
            await listingController.index(req, res);
            assert(capturedFilter && Array.isArray(capturedFilter.$or));
            const fieldNames = capturedFilter.$or.map(c => Object.keys(c)[0]);
            assert(fieldNames.includes("title"), "must include title search");
            assert(fieldNames.includes("location"), "must include location search");
            assert(fieldNames.includes("country"), "must include country search");
            assert(fieldNames.includes("category"), "must include category search");
            assert(fieldNames.includes("tags"), "must include tags search");
            assert(fieldNames.includes("description"), "must include description search");
            assert.strictEqual(renderedData.selectedCategory, "all");
        } finally {
            Listing.find = origFind;
        }
    });

    await itAsync("listingController.index combines category and search filters properly", async () => {
        let capturedFilter = null;
        const origFind = Listing.find;
        Listing.find = (filter) => {
            capturedFilter = filter;
            return Promise.resolve([]);
        };

        const req = { query: { category: "Beach Houses", search: "Goa" } };
        const res = { render: () => {} };

        try {
            await listingController.index(req, res);
            assert.strictEqual(capturedFilter.category, "Beach Houses");
            assert(capturedFilter.$or && capturedFilter.$or.length > 0);
        } finally {
            Listing.find = origFind;
        }
    });

    await itAsync("listingController.index passes empty filter {} when no query params are present", async () => {
        let capturedFilter = null;
        const origFind = Listing.find;
        Listing.find = (filter) => {
            capturedFilter = filter;
            return Promise.resolve([]);
        };

        const req = { query: {} };
        const res = { render: () => {} };

        try {
            await listingController.index(req, res);
            assert.deepStrictEqual(capturedFilter, {});
        } finally {
            Listing.find = origFind;
        }
    });

    console.log("\n--- 11. Deterministic Fallback Parser & Normalization Tests ---");

    it("deterministicParse extracts destination, category, and budget accurately", () => {
        const parsed = aiSearchHelper.deterministicParse("Beach house in Goa under 5000");
        assert.strictEqual(parsed.destination.city, "Goa");
        assert.strictEqual(parsed.destination.country, "India");
        assert.strictEqual(parsed.destination.isExplicit, true);
        assert.strictEqual(parsed.category, "Beach Houses");
        assert.strictEqual(parsed.budget.maxPrice, 5000);
        assert.strictEqual(parsed.budget.isExplicit, true);
    });

    it("deterministicParse identifies soft affordability preferences ('nothing too expensive')", () => {
        const parsed = aiSearchHelper.deterministicParse("Show beach properties, but nothing too expensive");
        assert.strictEqual(parsed.category, "Beach Houses");
        assert.strictEqual(parsed.budget.preferAffordable, true);
        assert.strictEqual(parsed.budget.maxPrice, null); // Did not invent arbitrary number
    });

    it("deterministicParse identifies nature and mountain themes without explicit destination", () => {
        const parsed = aiSearchHelper.deterministicParse("I want a peaceful mountain stay for a weekend");
        assert.strictEqual(parsed.destination.city, null);
        assert(parsed.themes.includes("mountain"));
        assert(parsed.themes.includes("peaceful"));
        assert.strictEqual(parsed.isAmbiguous, false);
    });

    it("deterministicParse flags unsupported features transparently", () => {
        const parsed = aiSearchHelper.deterministicParse("Luxury villa in Bali with private pool and wifi");
        assert.strictEqual(parsed.destination.city, "Bali");
        assert(parsed.unsupportedPreferences.includes("swimming pool"));
        assert(parsed.unsupportedPreferences.includes("Wi-Fi"));
    });

    console.log("\n--- 12. Stage C: Relevance Ranking & Hard Constraint Tests ---");

    const sampleMockListings = [
        {
            _id: "l1",
            title: "Beachfront Paradise",
            description: "Step out of your door onto the sandy beach. This beachfront condo offers the ultimate relaxation.",
            price: 2000,
            location: "Cancun",
            country: "Mexico",
            category: "Rooms"
        },
        {
            _id: "l2",
            title: "Cozy Beachfront Cottage",
            description: "Escape to this charming beachfront cottage for a relaxing getaway. Ocean views and beach access.",
            price: 1500,
            location: "Malibu",
            country: "United States",
            category: "Rooms"
        },
        {
            _id: "l3",
            title: "Mountain Retreat",
            description: "Unplug and unwind in this peaceful mountain cabin. Surrounded by nature.",
            price: 1000,
            location: "Aspen",
            country: "United States",
            category: "Camping"
        },
        {
            _id: "l4",
            title: "Luxury Villa in the Maldives",
            description: "Indulge in luxury in this overwater villa in the Maldives with stunning views.",
            price: 6000,
            location: "Maldives",
            country: "Maldives",
            category: "Luxury"
        },
        {
            _id: "l5",
            title: "Ski-In/Ski-Out Chalet",
            description: "Hit the slopes right from your doorstep in this ski-in/ski-out chalet in the Swiss Alps.",
            price: 3000,
            location: "Verbier",
            country: "Switzerland",
            category: "Arctic"
        }
    ];

    it("hard constraint: price exceeding maxPrice must NEVER rank or be returned", () => {
        const criteria = {
            budget: { maxPrice: 2500, isExplicit: true },
            maxPrice: 2500,
            themes: ["luxury", "villa"],
            propertyTypeSynonyms: ["villa"]
        };
        const ranked = aiSearchHelper.rankListings(sampleMockListings, criteria);
        // l4 (Luxury Villa, price 6000) matches title/desc but violates price hard constraint
        const includesL4 = ranked.some(r => r._id === "l4");
        assert.strictEqual(includesL4, false, "Listing exceeding maxPrice must be excluded");
    });

    it("hard constraint: destination mismatch must NEVER rank or be returned", () => {
        const criteria = {
            destination: { city: "Goa", country: "India", isExplicit: true },
            location: "Goa",
            propertyTypeSynonyms: ["beach house"]
        };
        const ranked = aiSearchHelper.rankListings(sampleMockListings, criteria);
        assert.strictEqual(ranked.length, 0, "No listings exist in Goa, must return 0 matches");
    });

    it("soft preferences: 'affordable' ranks lower priced stays higher", () => {
        const criteria = {
            propertyTypeSynonyms: ["beach", "beachfront"],
            themes: ["beach"],
            budget: { preferAffordable: true }
        };
        const ranked = aiSearchHelper.rankListings(sampleMockListings, criteria);
        assert(ranked.length >= 2);
        // l2 is ₹1500, l1 is ₹2000
        assert.strictEqual(ranked[0]._id, "l2");
        assert.strictEqual(ranked[1]._id, "l1");
    });

    it("property type match: matches 'cottage' from title even if category in database is 'Rooms'", () => {
        const criteria = {
            category: "Cottages",
            propertyTypeSynonyms: ["cottage"],
            themes: ["relaxing"]
        };
        const ranked = aiSearchHelper.rankListings(sampleMockListings, criteria);
        assert(ranked.length > 0);
        assert.strictEqual(ranked[0]._id, "l2");
        assert(ranked[0]._matchReason.includes("cottage"));
    });

    it("theme match: ranks mountain retreat highest for peaceful mountain query", () => {
        const criteria = {
            themes: ["mountain", "peaceful", "nature"],
            propertyTypeSynonyms: ["cabin", "retreat"]
        };
        const ranked = aiSearchHelper.rankListings(sampleMockListings, criteria);
        assert(ranked.length > 0);
        assert.strictEqual(ranked[0]._id, "l3");
        assert.strictEqual(ranked[0].title, "Mountain Retreat");
    });

    console.log("\n--- 13. Stage D: Honest Results & Diagnostics Tests ---");

    await itAsync("diagnoseEmptyResults correctly identifies NO_DESTINATION_MATCH for non-existent city", async () => {
        const mockModel = {
            countDocuments: async () => 0
        };
        const criteria = {
            destination: { city: "Goa", country: "India", isExplicit: true },
            location: "Goa"
        };
        const diag = await aiSearchHelper.diagnoseEmptyResults(mockModel, criteria, "Beach house in Goa under 5000");
        assert.strictEqual(diag.reasonCode, "NO_DESTINATION_MATCH");
        assert(diag.message.includes("Goa"));
        assert(diag.suggestion.includes("Bali") || diag.suggestion.includes("Cancun"));
    });

    await itAsync("diagnoseEmptyResults correctly identifies NO_PRICE_MATCH when destination exists but budget is too low", async () => {
        let callCount = 0;
        const mockModel = {
            countDocuments: async () => {
                callCount++;
                return callCount === 1 ? 2 : 0; // 2 in destination, 0 under price
            },
            findOne: () => ({
                sort: () => ({
                    lean: () => Promise.resolve({ price: 6000 })
                })
            })
        };
        const criteria = {
            destination: { city: "Maldives", country: "Maldives", isExplicit: true },
            location: "Maldives",
            budget: { maxPrice: 2000, isExplicit: true },
            maxPrice: 2000
        };
        const diag = await aiSearchHelper.diagnoseEmptyResults(mockModel, criteria, "Luxury stay in Maldives under 2000");
        assert.strictEqual(diag.reasonCode, "NO_PRICE_MATCH");
        assert(diag.message.includes("none under ₹2,000"));
        assert(diag.suggestion.includes("6,000"));
    });

    console.log("\n--- 14. Real Data Integrity & Safety Tests ---");

    it("verifies ranking does not fabricate fields or change original listing IDs", () => {
        const criteria = {
            themes: ["mountain"],
            propertyTypeSynonyms: ["chalet"]
        };
        const ranked = aiSearchHelper.rankListings(sampleMockListings, criteria);
        assert(ranked.length > 0);
        assert.strictEqual(ranked[0]._id, "l5");
        assert.strictEqual(ranked[0].price, 3000);
        assert.strictEqual(ranked[0].location, "Verbier");
    });
}

module.exports = { runAiSearchTests };
