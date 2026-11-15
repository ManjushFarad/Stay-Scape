const Listing = require("../models/listings.js");
const Booking = require("../models/booking.js");
const { buildStandardSearchFilter } = require("../utils/aiSearch.js");

module.exports.index = async (req, res) => {
    const { category, search } = req.query;
    const filter = buildStandardSearchFilter(search, category);
    const allListings = await Listing.find(filter);
    res.render("./listings/index.ejs", {
        allListings,
        selectedCategory: category || 'all',
        searchQuery: typeof search === 'string' ? search.trim() : ''
    });
};

module.exports.renderNewForm = (req, res) => {
    res.render("./listings/new.ejs");
};

module.exports.createListing = async (req, res) => {
    if (!req.user || !req.user._id) {
        req.flash("error", "You must be logged in to create a listing.");
        return res.redirect("/login");
    }
    const listingData = { ...req.body.listing };
    // Do not trust client-submitted image field
    delete listingData.image;

    if (listingData.tags) {
        const raw = Array.isArray(listingData.tags) ? listingData.tags : [listingData.tags];
        listingData.tags = raw.map(t => String(t).trim().toLowerCase()).filter(t => Listing.ALLOWED_TAGS.includes(t));
    } else {
        listingData.tags = [];
    }
    const listing = new Listing(listingData);
    listing.owner = req.user._id;
    if (req.file) {
        const url = req.file.secure_url || req.file.url || req.file.path;
        const filename = req.file.public_id || req.file.filename || "listingimage";
        if (url) {
            listing.image = { url, filename };
        }
    }
    await listing.save();
    req.flash("success", "New Listing Created");
    res.redirect('/listings');
};

module.exports.showListing = async (req, res) => {
    let { id } = req.params;
    const listing = await Listing.findById(id).populate({path : "reviews", populate: {path: "author"}}).populate("owner");
    if (!listing) {
        req.flash("error", "Listing not found");
        res.redirect("/listings");
    } else {
        res.render("./listings/show.ejs", { listing });
    }
};

module.exports.renderEditForm = async (req, res) => {
    let { id } = req.params;
    const listing = await Listing.findById(id);
    if (!listing) {
        req.flash("error", "Listing you trying to edit does not exists");
        res.redirect("/listings");
    } else {
        let originalImageUrl = (listing.image && listing.image.url) ? listing.image.url : "";
        if (originalImageUrl) {
            originalImageUrl = originalImageUrl.replace("/upload", "/upload/h_300,w_300/");
        }
        res.render("./listings/edit.ejs", { listing, originalImageUrl });
    }
};

module.exports.updateListing = async (req, res) => {
    let { id } = req.params;
    const updateData = { ...req.body.listing };
    // Do not overwrite image via untrusted client body
    delete updateData.image;

    if (updateData.tags !== undefined) {
        const raw = Array.isArray(updateData.tags) ? updateData.tags : (updateData.tags ? [updateData.tags] : []);
        updateData.tags = raw.map(t => String(t).trim().toLowerCase()).filter(t => Listing.ALLOWED_TAGS.includes(t));
    }
    let listing = await Listing.findByIdAndUpdate(id, updateData, { new: true, runValidators: true });
    if (!listing) {
        req.flash("error", "Listing you trying to edit does not exists");
        return res.redirect("/listings");
    }
    if (typeof req.file !== "undefined" && req.file) {
        const imageUrl = req.file.secure_url || req.file.url || req.file.path;
        const fileName = req.file.public_id || req.file.filename || "listingimage";
        if (imageUrl) {
            listing.image = {
                url: imageUrl,
                filename: fileName
            };
            await listing.save();
        }
    }
    req.flash("success", "Listing Updated");
    res.redirect(`/listings/${id}`);
};

module.exports.destroyListing = async (req, res) => {
    let { id } = req.params;
    await Booking.deleteMany({ listing: id });
    await Listing.findByIdAndDelete(id);
    req.flash("success", "Listing Deleted");
    res.redirect("/listings");
};