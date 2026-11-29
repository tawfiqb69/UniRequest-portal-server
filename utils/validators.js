// Text fields of a category and their allowed length
const TEXT_RULES = {
  name: { min: 2, max: 80 },
  description: { min: 10, max: 500 },
  icon: { min: 1, max: 200 },
  processingTime: { min: 1, max: 50 },
};

const MAX_REQUIRED_DOCS = 10;
const MAX_DOC_LENGTH = 100;

// Checks category input from the browser and returns clean data.
// isCreate = true  -> all text fields are required
// isCreate = false -> only the fields that were sent are checked (edit)
// Returns { error } or { data }
export const validateCategoryInput = (body, isCreate) => {
  const input = body || {};
  const data = {};

  // 1) Text fields
  for (const [field, rule] of Object.entries(TEXT_RULES)) {
    const value = input[field];

    if (value === undefined) {
      if (isCreate) return { error: `${field} is required` };
      continue;
    }
    if (typeof value !== "string") {
      return { error: `${field} must be text` };
    }
    const text = value.trim();
    if (text.length < rule.min || text.length > rule.max) {
      return {
        error: `${field} must be ${rule.min}-${rule.max} characters`,
      };
    }
    data[field] = text;
  }

  // 2) Required documents: a list of short texts (can be empty)
  if (input.requiredDocuments !== undefined) {
    const docs = input.requiredDocuments;
    if (!Array.isArray(docs) || docs.length > MAX_REQUIRED_DOCS) {
      return {
        error: `requiredDocuments must be a list of up to ${MAX_REQUIRED_DOCS} items`,
      };
    }
    const cleanDocs = [];
    for (const doc of docs) {
      if (typeof doc !== "string") {
        return { error: "Each required document must be text" };
      }
      const text = doc.trim();
      if (text.length < 1 || text.length > MAX_DOC_LENGTH) {
        return {
          error: `Each required document must be 1-${MAX_DOC_LENGTH} characters`,
        };
      }
      cleanDocs.push(text);
    }
    data.requiredDocuments = cleanDocs;
  } else if (isCreate) {
    data.requiredDocuments = [];
  }

  // 3) isActive must be true or false
  if (input.isActive !== undefined) {
    if (typeof input.isActive !== "boolean") {
      return { error: "isActive must be true or false" };
    }
    data.isActive = input.isActive;
  }

  // 4) An edit with no valid field does nothing
  if (!isCreate && Object.keys(data).length === 0) {
    return { error: "Nothing to update" };
  }

  return { data };
};