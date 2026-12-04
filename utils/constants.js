// All roles used in the project. Never type these words by hand elsewhere.
export const ROLES = {
  STUDENT: "student",
  REVIEWER: "reviewer",
  ADMIN: "admin",
};

// The one database name for the whole server
export const DB_NAME = "unirequest-portal";

// Maximum size of one uploaded file (5 MB)
export const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;

// Max number of categories one request can ask for (stops huge queries)
export const MAX_CATEGORY_LIMIT = 50;

// Upload rules for request documents (Challenge 4)
export const MAX_FILES_PER_REQUEST = 3;
export const ALLOWED_FILE_TYPES = ["application/pdf", "image/jpeg", "image/png"];
export const CLOUDINARY_FOLDER = "unirequest/requests";

// Request statuses (use these names everywhere, never type them by hand)
export const REQUEST_STATUS = {
  SUBMITTED: "submitted",
  UNDER_REVIEW: "under-review",
  APPROVED: "approved",
  REJECTED: "rejected",
};

// A request is "active" while it is waiting or being reviewed
export const ACTIVE_REQUEST_STATUSES = [REQUEST_STATUS.SUBMITTED, REQUEST_STATUS.UNDER_REVIEW];

// Request form limits
export const TITLE_MIN = 5;
export const TITLE_MAX = 150;
export const DESCRIPTION_MIN = 20;
export const DESCRIPTION_MAX = 2000;

// Minimum length of the reviewer remark for approve / reject (Challenge 3).
export const REMARK_MIN_LENGTH = 10;