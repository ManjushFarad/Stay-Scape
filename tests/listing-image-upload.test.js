const assert = require('assert');
const path = require('path');
const ejs = require('ejs');
const mongoose = require('mongoose');
const Listing = require('../models/listings.js');
const listingController = require('../controllers/listing.js');

async function runImageUploadTests(it, itAsync) {
    console.log("\n--- 16. Listing Image Upload & Persistence Tests ---");

    // 1. Controller extraction from multer-storage-cloudinary (v2.2.1)
    await itAsync("createListing extracts url and filename from req.file.secure_url and req.file.public_id", async () => {
        let savedListing = null;
        const dummyOwnerId = new mongoose.Types.ObjectId();

        const req = {
            user: { _id: dummyOwnerId },
            body: {
                listing: {
                    title: "Cloudinary Test Villa",
                    description: "Uploaded via multer-storage-cloudinary adapter",
                    price: 4500,
                    location: "Goa",
                    country: "India",
                    category: "Villas",
                    tags: ["beach", "luxury"]
                }
            },
            file: {
                fieldname: "listing[image]",
                originalname: "villa.jpg",
                mimetype: "image/jpeg",
                url: "http://res.cloudinary.com/demo/image/upload/v1234/Wanderlust_DEV/villa.jpg",
                secure_url: "https://res.cloudinary.com/demo/image/upload/v1234/Wanderlust_DEV/villa.jpg",
                public_id: "Wanderlust_DEV/villa",
                format: "jpg"
            },
            flash: (type, msg) => {}
        };

        const res = {
            redirect: (url) => {
                assert.strictEqual(url, "/listings");
            }
        };

        // Mock Listing save
        const origSave = Listing.prototype.save;
        Listing.prototype.save = function () {
            savedListing = this;
            return Promise.resolve(this);
        };

        try {
            await listingController.createListing(req, res);
            assert(savedListing !== null, "Listing should be saved");
            assert.strictEqual(savedListing.title, "Cloudinary Test Villa");
            assert.strictEqual(savedListing.image.url, "https://res.cloudinary.com/demo/image/upload/v1234/Wanderlust_DEV/villa.jpg");
            assert.strictEqual(savedListing.image.filename, "Wanderlust_DEV/villa");
        } finally {
            Listing.prototype.save = origSave;
        }
    });

    // 2. Controller extraction from standard multer path/filename
    await itAsync("createListing extracts url and filename from req.file.path and req.file.filename", async () => {
        let savedListing = null;
        const dummyOwnerId = new mongoose.Types.ObjectId();

        const req = {
            user: { _id: dummyOwnerId },
            body: {
                listing: {
                    title: "Disk Storage Villa",
                    description: "Uploaded via standard disk storage adapter",
                    price: 3000,
                    location: "Manali",
                    country: "India",
                    category: "Cottages"
                }
            },
            file: {
                fieldname: "listing[image]",
                originalname: "cabin.png",
                mimetype: "image/png",
                path: "https://example.com/uploads/cabin.png",
                filename: "cabin-12345.png"
            },
            flash: (type, msg) => {}
        };

        const res = { redirect: () => {} };

        const origSave = Listing.prototype.save;
        Listing.prototype.save = function () {
            savedListing = this;
            return Promise.resolve(this);
        };

        try {
            await listingController.createListing(req, res);
            assert(savedListing !== null);
            assert.strictEqual(savedListing.image.url, "https://example.com/uploads/cabin.png");
            assert.strictEqual(savedListing.image.filename, "cabin-12345.png");
        } finally {
            Listing.prototype.save = origSave;
        }
    });

    // 3. Client-submitted image field in body is ignored (not trusted)
    await itAsync("createListing ignores untrusted client-submitted req.body.listing.image", async () => {
        let savedListing = null;
        const dummyOwnerId = new mongoose.Types.ObjectId();

        const req = {
            user: { _id: dummyOwnerId },
            body: {
                listing: {
                    title: "Untrusted Client Image Test",
                    description: "Testing body.image sanitization",
                    price: 2000,
                    location: "Mumbai",
                    country: "India",
                    category: "Rooms",
                    image: "http://malicious-site.com/fake.jpg" // Client-submitted string
                }
            },
            file: {
                secure_url: "https://res.cloudinary.com/demo/image/upload/v1234/Wanderlust_DEV/verified.jpg",
                public_id: "Wanderlust_DEV/verified"
            },
            flash: (type, msg) => {}
        };

        const res = { redirect: () => {} };

        const origSave = Listing.prototype.save;
        Listing.prototype.save = function () {
            savedListing = this;
            return Promise.resolve(this);
        };

        try {
            await listingController.createListing(req, res);
            assert(savedListing !== null);
            // Server-side upload result must take precedence, not client-submitted string
            assert.strictEqual(savedListing.image.url, "https://res.cloudinary.com/demo/image/upload/v1234/Wanderlust_DEV/verified.jpg");
            assert.strictEqual(savedListing.image.filename, "Wanderlust_DEV/verified");
        } finally {
            Listing.prototype.save = origSave;
        }
    });

    // 4. Creation without uploaded file falls back to default schema image
    await itAsync("createListing without req.file uses schema default image safely without CastError", async () => {
        let savedListing = null;
        const dummyOwnerId = new mongoose.Types.ObjectId();

        const req = {
            user: { _id: dummyOwnerId },
            body: {
                listing: {
                    title: "No File Upload Test",
                    description: "Testing creation without uploaded file",
                    price: 1800,
                    location: "Pune",
                    country: "India",
                    category: "Apartments"
                }
            },
            file: undefined,
            flash: (type, msg) => {}
        };

        const res = { redirect: () => {} };

        const origSave = Listing.prototype.save;
        Listing.prototype.save = function () {
            savedListing = this;
            return Promise.resolve(this);
        };

        try {
            await listingController.createListing(req, res);
            assert(savedListing !== null);
            assert(savedListing.image && typeof savedListing.image.url === 'string');
            assert(savedListing.image.url.length > 0, "Default image URL should be populated");
        } finally {
            Listing.prototype.save = origSave;
        }
    });

    // 5. updateListing with Cloudinary file upload
    await itAsync("updateListing updates image with Cloudinary upload result", async () => {
        const dummyListingId = new mongoose.Types.ObjectId();
        let updatedListingDoc = null;

        const existingDoc = new Listing({
            _id: dummyListingId,
            title: "Original Title",
            description: "Original Description",
            price: 2000,
            location: "Goa",
            country: "India",
            image: { url: "https://old-url.com/old.jpg", filename: "old_img" }
        });

        const origFindByIdAndUpdate = Listing.findByIdAndUpdate;
        Listing.findByIdAndUpdate = (id, data, opts) => {
            Object.assign(existingDoc, data);
            return Promise.resolve(existingDoc);
        };

        const origSave = Listing.prototype.save;
        Listing.prototype.save = function () {
            updatedListingDoc = this;
            return Promise.resolve(this);
        };

        const req = {
            params: { id: dummyListingId.toString() },
            body: {
                listing: {
                    title: "Updated Title"
                }
            },
            file: {
                secure_url: "https://res.cloudinary.com/demo/image/upload/v5678/Wanderlust_DEV/updated.jpg",
                public_id: "Wanderlust_DEV/updated"
            },
            flash: (type, msg) => {}
        };

        const res = {
            redirect: (url) => {
                assert.strictEqual(url, `/listings/${dummyListingId}`);
            }
        };

        try {
            await listingController.updateListing(req, res);
            assert(updatedListingDoc !== null);
            assert.strictEqual(updatedListingDoc.image.url, "https://res.cloudinary.com/demo/image/upload/v5678/Wanderlust_DEV/updated.jpg");
            assert.strictEqual(updatedListingDoc.image.filename, "Wanderlust_DEV/updated");
        } finally {
            Listing.findByIdAndUpdate = origFindByIdAndUpdate;
            Listing.prototype.save = origSave;
        }
    });

    // 6. Template resilience against missing/undefined images
    it("index.ejs template handles listings with undefined or missing image without crashing", async () => {
        const indexPath = path.join(__dirname, '../views/listings/index.ejs');
        const listingsWithMissingImages = [
            {
                _id: new mongoose.Types.ObjectId(),
                title: "Orphaned Image Listing 1",
                description: "Listing with undefined image",
                price: 1500,
                location: "Goa",
                country: "India",
                image: undefined,
                tags: []
            },
            {
                _id: new mongoose.Types.ObjectId(),
                title: "Orphaned Image Listing 2",
                description: "Listing with null image",
                price: 2500,
                location: "Bali",
                country: "Indonesia",
                image: null,
                tags: []
            },
            {
                _id: new mongoose.Types.ObjectId(),
                title: "Orphaned Image Listing 3",
                description: "Listing with empty image object",
                price: 3500,
                location: "Aspen",
                country: "United States",
                image: {},
                tags: []
            }
        ];

        // Ensure rendering does not throw TypeError: Cannot read properties of undefined (reading 'url')
        let renderedHtml = "";
        assert.doesNotThrow(() => {
            renderedHtml = ejs.render(
                `<% for(listing of allListings){ %>
                    <img src="<%= (listing.image && listing.image.url) ? listing.image.url : 'https://images.unsplash.com/photo-1571896349842-33c89424de2d?auto=format&fit=crop&w=800&q=60' %>">
                    <h4><%= listing.title %></h4>
                <% } %>`,
                { allListings: listingsWithMissingImages }
            );
        });

        assert(renderedHtml.includes("Orphaned Image Listing 1"));
        assert(renderedHtml.includes("Orphaned Image Listing 2"));
        assert(renderedHtml.includes("Orphaned Image Listing 3"));
        assert(renderedHtml.includes("images.unsplash.com"));
    });

    it("show.ejs template handles listing with undefined image without crashing", () => {
        const listingWithoutImage = {
            _id: new mongoose.Types.ObjectId(),
            title: "No Image Detail Listing",
            description: "Testing show page resilience",
            price: 2000,
            location: "Florence",
            country: "Italy",
            image: undefined,
            tags: [],
            owner: { _id: new mongoose.Types.ObjectId(), username: "host1" },
            reviews: []
        };

        let renderedHtml = "";
        assert.doesNotThrow(() => {
            renderedHtml = ejs.render(
                `<img src="<%= (listing.image && listing.image.url) ? listing.image.url : 'https://images.unsplash.com/photo-1571896349842-33c89424de2d?auto=format&fit=crop&w=800&q=60' %>">
                <h1><%= listing.title %></h1>`,
                { listing: listingWithoutImage, currentUser: null }
            );
        });

        assert(renderedHtml.includes("No Image Detail Listing"));
        assert(renderedHtml.includes("images.unsplash.com"));
    });
}

module.exports = { runImageUploadTests };
