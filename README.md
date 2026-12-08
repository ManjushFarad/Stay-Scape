# StayScape 🏡

### Discover Stays. Create Experiences.

StayScape is a full-stack accommodation booking platform inspired by Airbnb, designed to connect travelers with unique places to stay. Users can explore property listings, discover destinations, manage wishlists, share reviews, and make bookings through an intuitive interface.

The platform also provides listing management capabilities, user authentication, image hosting, and administrative controls to deliver a complete accommodation marketplace experience.

**Live Demo:** https://stay-scape-8sy8.onrender.com/listings

---

## ✨ Features

### 🏠 Property Listings
- Browse available accommodations with detailed property information.
- View property images, descriptions, locations, and pricing.
- Create, edit, and delete property listings.
- Explore individual property details.
- Upload and manage listing images.

### 🔐 Authentication & Authorization
- User registration and login.
- Secure password authentication using Passport.js.
- Persistent user sessions with MongoDB session storage.
- Protected routes for authenticated users.
- Authorization checks for listing ownership and restricted actions.

### ❤️ Wishlist Management
- Add properties to a personal wishlist.
- Remove properties from saved listings.
- Manage and revisit favorite accommodations.

### ⭐ Reviews & Ratings
- Submit reviews for property listings.
- Provide ratings and feedback.
- Display user reviews on individual listing pages.
- Manage reviews with appropriate authorization.

### 📅 Booking Management
- Book available accommodations.
- Manage booking information.
- Access booking-related functionality through dedicated routes.

### 🛡️ Admin Dashboard
- Dedicated administrative functionality.
- Manage property listings and platform content.
- Access administrative controls through protected routes.

### ☁️ Cloud Image Management
- Cloudinary integration for image uploads.
- Store and retrieve property images through cloud storage.
- Multer integration for handling file uploads.

---

## 🛠️ Tech Stack

| Category | Technologies |
|---|---|
| Backend | Node.js, Express.js |
| Frontend | EJS, HTML5, CSS3, JavaScript, Bootstrap |
| Database | MongoDB Atlas |
| ODM | Mongoose |
| Authentication | Passport.js, Passport Local |
| Session Management | Express Session, Connect Mongo |
| Image Storage | Cloudinary |
| File Uploads | Multer |
| Validation | Joi |
| Templating | EJS, EJS-Mate |
| Development Tools | Nodemon, Git, GitHub |

---

## 🏗️ Project Structure

The application follows a modular MVC-inspired structure, separating routes, controllers, database models, views, middleware, and utility functions.

| Directory / File | Description |
|---|---|
| `controllers/` | Handles application logic and request processing. |
| `models/` | Defines MongoDB schemas and data models. |
| `routes/` | Organizes application endpoints and route handling. |
| `views/` | Contains EJS templates and user interface pages. |
| `public/` | Stores static assets such as CSS, JavaScript, and images. |
| `middleware.js` | Contains authentication, authorization, and validation middleware. |
| `utils/` | Contains reusable utility functions and error handling. |
| `init/` | Contains database initialization and seed-related resources. |
| `tests/` | Contains application verification and test scripts. |
| `app.js` | Main application entry point. |
| `schema.js` | Defines request validation schemas. |
| `cloudConfig.js` | Configures Cloudinary and image storage. |

---

## 🔒 Security & Validation

- Passport.js for user authentication.
- Protected routes and authorization middleware.
- Joi schema validation for incoming data.
- Secure HTTP-only session cookies.
- MongoDB-backed session persistence.
- Centralized error handling and custom error responses.

---

## 🗄️ Database & Storage

StayScape uses MongoDB Atlas as its primary database, managed through Mongoose.

The application maintains data for:
- User accounts and authentication.
- Property listings and associated information.
- Reviews and ratings.
- Wishlist entries.
- Booking records.
- User session information.

Cloudinary is used to manage and store property images separately from the primary database.

---

## 🎯 Project Highlights

- Developed a full-stack accommodation marketplace using the MERN-related Node.js ecosystem with server-side EJS rendering.
- Implemented authentication and authorization using Passport.js.
- Designed modular backend architecture with separate routes, controllers, and models.
- Integrated MongoDB Atlas for persistent data storage.
- Implemented cloud-based image management using Cloudinary.
- Built listing, wishlist, review, and booking functionality.
- Incorporated validation and centralized error handling for improved application reliability.

---

## 👨‍💻 Author

**Manjush Farad**

Computer Engineering Graduate | Full-Stack Developer

- GitHub: [@ManjushFarad](https://github.com/ManjushFarad)
- Project Repository: [StayScape](https://github.com/ManjushFarad/Stay-Scape)

---

⭐ If you find this project interesting, consider giving the repository a star!
