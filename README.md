# StayScape 🏡

### Discover Stays. Create Experiences.

StayScape is an AI-powered accommodation booking platform inspired by Airbnb, designed to simplify property discovery and booking. It combines natural language search with traditional property browsing, allowing users to discover accommodations using conversational queries and personalized preferences.

**Live Demo:** https://stay-scape-8sy8.onrender.com/listings

## ✨ Features

### 🤖 AI-Powered Natural Language Search
- Search for accommodations using everyday conversational language.
- Understand user intent and extract relevant search criteria.
- Identify destinations, budgets, accommodation types, and preferences.
- Convert natural language queries into structured search filters.
- Find relevant properties based on interpreted search requirements.

### 🏠 Property Listings
- Browse accommodations with detailed property information.
- View property descriptions, locations, images, and pricing.
- Create, edit, and delete property listings.
- Explore individual property details.
- Upload and manage property images.

### 🔐 Authentication & Authorization
- User registration and login.
- Secure authentication using Passport.js.
- Persistent sessions with MongoDB session storage.
- Protected routes and ownership-based authorization.

### ❤️ Wishlist Management
- Save favorite properties.
- Remove properties from wishlists.
- Manage and revisit saved accommodations.

### ⭐ Reviews & Ratings
- Submit property reviews and ratings.
- Display customer feedback on listings.
- Manage reviews with authorization controls.

### 📅 Booking Management
- Book available accommodations.
- Manage booking information.
- Prevent duplicate bookings through booking validation.

### 🛡️ Admin Management
- Administrative access and protected functionality.
- Manage property listings and platform content.
- Role-based access control.

### ☁️ Cloud Image Management
- Cloud-based image uploads using Cloudinary.
- Multer integration for handling file uploads.
- Efficient image storage and retrieval.

---

## 🛠️ Tech Stack

| Category | Technologies |
|---|---|
| Backend | Node.js, Express.js |
| Frontend | EJS, HTML5, CSS3, JavaScript, Bootstrap |
| Database | MongoDB Atlas |
| ODM | Mongoose |
| AI Integration | Google Gemini API (LLM) |
| Authentication | Passport.js, Passport Local |
| Session Management | Express Session, Connect Mongo |
| Image Storage | Cloudinary |
| File Uploads | Multer |
| Validation | Joi |
| Templating | EJS, EJS-Mate |
| Version Control | Git, GitHub |

---

## 🏗️ Project Architecture

StayScape follows a modular MVC-inspired architecture that separates application logic, database operations, routing, and presentation.

| Directory / File | Description |
|---|---|
| `controllers/` | Handles application logic and request processing. |
| `models/` | Defines MongoDB schemas and data models. |
| `routes/` | Organizes application endpoints. |
| `views/` | Contains EJS templates and UI pages. |
| `public/` | Stores static assets, stylesheets, and client-side scripts. |
| `utils/` | Contains reusable utility functions and error handling. |
| `init/` | Contains database initialization and seed resources. |
| `middleware.js` | Handles authentication, authorization, and validation middleware. |
| `cloudConfig.js` | Configures Cloudinary and image storage. |
| `schema.js` | Defines request validation schemas. |
| `app.js` | Main application entry point. |

---

## 🔒 Security & Validation

- Passport.js-based authentication.
- Protected routes and ownership-based authorization.
- Joi schema validation for incoming requests.
- HTTP-only session cookies.
- MongoDB-backed session persistence.
- Centralized error handling.
- Server-side validation for critical application operations.

---

## 🗄️ Database & Storage

StayScape uses MongoDB Atlas as its primary database, managed through Mongoose.

The application maintains data for:
- User accounts.
- Property listings.
- Reviews and ratings.
- Wishlist entries.
- Booking records.
- User sessions.

Cloudinary handles property image storage independently of the primary database.

---

## 🌟 Project Highlights

- Built a full-stack accommodation marketplace with AI-powered natural language search.
- Integrated LLM-based query interpretation for intelligent property discovery.
- Implemented structured search filtering based on user preferences and requirements.
- Developed authentication and authorization using Passport.js.
- Designed modular backend architecture using Express.js and MongoDB.
- Integrated Cloudinary for cloud-based image management.
- Implemented property listing, wishlist, review, and booking functionality.
- Incorporated request validation and centralized error handling.

---

## 👨‍💻 Author

**Manjush Farad**

Computer Engineering Graduate | Full-Stack Developer

- GitHub: [@ManjushFarad](https://github.com/ManjushFarad)
- Repository: [StayScape](https://github.com/ManjushFarad/Stay-Scape)

---

⭐ If you find this project interesting, consider giving the repository a star!
