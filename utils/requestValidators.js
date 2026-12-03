import {
  ALLOWED_FILE_TYPES,
  CLOUDINARY_FOLDER,
  DESCRIPTION_MAX,
  DESCRIPTION_MIN,
  MAX_FILE_SIZE_BYTES,
  MAX_FILES_PER_REQUEST,
  TITLE_MAX,
  TITLE_MIN,
} from "./constants.js";

// Check the text fields of the form. Copies ONLY the fields we allow.
export const validateRequestFields = (body) => {
  const data = body || {};

  const categoryId = typeof data.categoryId === "string" ? data.categoryId.trim() : "";
  const title = typeof data.title === "string" ? data.title.trim() : "";
  const description = typeof data.description === "string" ? data.description.trim() : "";

  if (!categoryId) return { error: "Please choose a category" };

  if (title.length < TITLE_MIN || title.length > TITLE_MAX) {
    return { error: `Title must be ${TITLE_MIN} to ${TITLE_MAX} characters` };
  }

  if (description.length < DESCRIPTION_MIN || description.length > DESCRIPTION_MAX) {
    return { error: `Description must be ${DESCRIPTION_MIN} to ${DESCRIPTION_MAX} characters` };
  }

  // neededBy is optional. Format: YYYY-MM-DD, today or a future date.
  let neededBy = null;
  if (data.neededBy) {
    const text = String(data.neededBy);
    const isFormatOk = /^\d{4}-\d{2}-\d{2}$/.test(text);
    const parsed = new Date(`${text}T00:00:00.000Z`);

    if (!isFormatOk || Number.isNaN(parsed.getTime())) {
      return { error: "Needed-by date is not valid" };
    }

    const today = new Date().toISOString().slice(0, 10);
    if (text < today) return { error: "Needed-by date must be today or a future date" };

    neededBy = parsed;
  }

  return { value: { categoryId, title, description, neededBy } };
};

// Check the attachments again on the server (never trust what the browser sends).
export const validateAttachments = (attachments, category) => {
  const list = attachments === undefined ? [] : attachments;

  if (!Array.isArray(list)) return { error: "Attachments must be a list" };

  if (list.length > MAX_FILES_PER_REQUEST) {
    return { error: `You can attach up to ${MAX_FILES_PER_REQUEST} files` };
  }

  const needsDocuments = (category.requiredDocuments || []).length > 0;
  if (needsDocuments && list.length === 0) {
    return { error: "This category needs supporting documents. Please upload at least one file" };
  }

  // Links must come from OUR Cloudinary account and OUR folder
  const baseUrl = `https://res.cloudinary.com/${process.env.CLOUDINARY_CLOUD_NAME}/`;
  const clean = [];

  for (const item of list) {
    const fileName = typeof item?.fileName === "string" ? item.fileName.trim() : "";
    const fileUrl = typeof item?.fileUrl === "string" ? item.fileUrl.trim() : "";
    const fileType = item?.fileType;
    const fileSize = item?.fileSize;

    const isUrlOk = fileUrl.startsWith(baseUrl) && fileUrl.includes(`/${CLOUDINARY_FOLDER}/`);
    const isTypeOk = ALLOWED_FILE_TYPES.includes(fileType);
    const isSizeOk = Number.isFinite(fileSize) && fileSize > 0 && fileSize <= MAX_FILE_SIZE_BYTES;

    if (!fileName || fileName.length > 100 || !isUrlOk || !isTypeOk || !isSizeOk) {
      return { error: "One of the attachments is not valid. Please upload the file again" };
    }

    clean.push({ fileName, fileUrl, fileType, fileSize });
  }

  return { value: clean };
};