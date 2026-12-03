import "./env.js"; // CHANGE IF NEEDED: makes sure dotenv has loaded before we read the keys
import { v2 as cloudinary } from "cloudinary";

// Connect to our Cloudinary account using secret keys from .env
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
  secure: true,
});

export default cloudinary;