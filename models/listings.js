const mongoose = require('mongoose');
const Schema = mongoose.Schema;
const Review = require("./review.js");

const PRIMARY_CATEGORIES = [
    'Rooms',
    'Villas',
    'Cottages',
    'Beach Houses',
    'Apartments',
    'Farms',
    'Castles',
    'Camping'
];

const LEGACY_CATEGORIES = [
    'Trending',
    'Iconic Cities',
    'Arctic',
    'Luxury'
];

const ALL_CATEGORIES = [...PRIMARY_CATEGORIES, ...LEGACY_CATEGORIES];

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

const listingSchema = new mongoose.Schema({
    title: {
        type: String,
        required: true
    },
    description: {
        type: String
    },
    image: {
        url: {
            type: String,
            default: "https://images.unsplash.com/photo-1571896349842-33c89424de2d?auto=format&fit=crop&w=800&q=60"
        },
        filename: {
            type: String,
            default: "listingimage"
        }
    },
    price: {
        type: Number
    },
    location: {
        type: String
    },
    country: {
        type: String
    },
    category: {
        type: String,
        enum: ALL_CATEGORIES,
        default: 'Rooms'
    },
    tags: {
        type: [{
            type: String,
            trim: true,
            lowercase: true,
            enum: ALLOWED_TAGS
        }],
        default: []
    },
    seedId: {
        type: String,
        sparse: true,
        index: true
    },
    isDemo: {
        type: Boolean,
        default: false
    },
    reviews: [
        {
            type: Schema.Types.ObjectId,
            ref: "Review"
        }
    ],
    owner : {
        type : Schema.Types.ObjectId,
        ref : "User"
    }
});

listingSchema.post("findOneAndDelete", async (listing) => {
    if (listing) {
        await Review.deleteMany({ _id: { $in: listing.reviews } });
    }
});

let Listing = mongoose.model("Listing", listingSchema);
Listing.PRIMARY_CATEGORIES = PRIMARY_CATEGORIES;
Listing.LEGACY_CATEGORIES = LEGACY_CATEGORIES;
Listing.ALL_CATEGORIES = ALL_CATEGORIES;
Listing.ALLOWED_TAGS = ALLOWED_TAGS;

module.exports = Listing;