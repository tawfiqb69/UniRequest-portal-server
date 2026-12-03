import multer from "multer";
import { MAX_FILE_SIZE_BYTES, MAX_FILES_PER_REQUEST } from "../utils/constants.js";

// Keep files in memory (buffer). We send them to Cloudinary, not to disk.
const multerUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE_BYTES, files: MAX_FILES_PER_REQUEST },
}).array("files", MAX_FILES_PER_REQUEST);

// Wrapper: turns multer errors into clear JSON messages
export const uploadFiles = (req, res, next) => {
  multerUpload(req, res, (error) => {
    if (!error) return next();

    if (error.code === "LIMIT_FILE_SIZE") {
      return res.status(413).json({ success: false, message: "Each file must be 5 MB or smaller" });
    }
    if (error.code === "LIMIT_FILE_COUNT" || error.code === "LIMIT_UNEXPECTED_FILE") {
      return res.status(400).json({
        success: false,
        message: `You can upload up to ${MAX_FILES_PER_REQUEST} files (use the field name "files")`,
      });
    }
    return res.status(400).json({ success: false, message: "Could not read the uploaded files" });
  });
};