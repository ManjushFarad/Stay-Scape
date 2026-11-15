const Joi = require('joi');
const Listing = require('./models/listings');

module.exports.listingSchema = Joi.object({
    listing : Joi.object({
        title : Joi.string().required(),
        description : Joi.string().required(),
        location : Joi.string().required(),
        country : Joi.string().required(),
        price : Joi.number().required().min(0),
        image : Joi.string().allow("",null),
        category : Joi.string().valid(...Listing.ALL_CATEGORIES).optional(),
        tags : Joi.array().items(Joi.string().valid(...Listing.ALLOWED_TAGS)).single().optional()
    }).required()
});

module.exports.reviewSchema = Joi.object({
    review : Joi.object({
        rating : Joi.number().required().min(1).max(5),
        comment : Joi.string().required()
    }).required(),
});