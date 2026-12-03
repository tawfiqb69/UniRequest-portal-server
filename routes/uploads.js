import { Router } from "express";
import { randomUUID } from "crypto";
import cloudinary from "../config/cloudinary.js";
import { verifyToken } from "../middleware/verifyToken.js";
import { verifyStudent } from "../middleware/verifyRole.js";
import { uploadFiles } from "../middleware/upload.js";
import { detectFileType } from "../utils/fileCheck.js";
import { CLOUDINARY_FOLDER } from "../utils/constants.js";

const router = Router();

// Send one file buffer to Cloudinary and return the result
const uploadToCloudinary = (file) =>
  new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: CLOUDINARY_FOLDER,
        resource_type: "auto",
        public_id: randomUUID(), // hard-to-guess name; original name is NOT used
      },
      (error, result) => (error ? reject(error) : resolve(result))
    );
    stream.end(file.buffer);
  });

// POST /api/uploads  (students only; token is checked BEFORE multer reads files)
router.post("/", verifyToken, verifyStudent, uploadFiles, async (req, res, next) => {
  try {
    const files = req.files || [];

    if (files.length === 0) {
      return res.status(400).json({ success: false, message: "Please choose at least one file" });
    }

    // 1) Check EVERY file first. If one is wrong, upload nothing.
    const checked = [];
    for (const file of files) {
      const realType = detectFileType(file.buffer);
      if (!realType) {
        return res.status(400).json({
          success: false,
          message: `"${file.originalname}" is not allowed. Only PDF, JPG and PNG files are accepted`,
        });
      }
      checked.push({ file, realType });
    }

    // 2) Upload all files
    const results = await Promise.all(checked.map(({ file }) => uploadToCloudinary(file)));

    // 3) Return only what the request form needs (this is NOT saved in MongoDB here)
    const data = checked.map(({ file, realType }, index) => ({
      fileName: file.originalname.slice(0, 100),
      fileUrl: results[index].secure_url,
      fileType: realType,
      fileSize: file.size,
    }));

    return res.status(201).json({ success: true, message: "Files uploaded", data });
  } catch (error) {
    next(error);
  }
});

export default router;