import { ObjectId } from "mongodb";
import { REQUEST_STATUS } from "./constants.js";

const SORT_OPTIONS = ["newest", "oldest", "needed-by"];
const MAX_SEARCH_LENGTH = 100;

// Make user text safe inside a regex ("a.b*" must be searched as plain text)
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Query values can be missing or arrays. We only accept a plain string.
const readText = (value) => (typeof value === "string" ? value.trim() : "");

// Turn "YYYY-MM-DD" into a Date (start or end of that day). Returns null if not valid.
const parseDay = (text, isEndOfDay) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const time = isEndOfDay ? "23:59:59.999" : "00:00:00.000";
  const date = new Date(`${text}T${time}Z`);
  if (Number.isNaN(date.getTime())) return null;
  // Catches impossible dates like 2026-02-31
  if (date.toISOString().slice(0, 10) !== text) return null;
  return date;
};

// Reads the URL query (search, status, category, from, to, sort) and builds:
//   filter = a MongoDB filter, sort = a MongoDB sort
// or { error } when something is not valid.
// The route adds its own ownership rule (for example studentEmail) AFTER this.
// options.searchStudentName = true lets reviewers and admins search by student name.
export const buildRequestQuery = (params, options = {}) => {
  const query = params || {};
  const filter = {};

  // Search: request number or title (and student name for reviewer/admin)
  const search = readText(query.search).slice(0, MAX_SEARCH_LENGTH);
  if (search) {
    const pattern = { $regex: escapeRegex(search), $options: "i" };
    const fields = [{ requestNo: pattern }, { title: pattern }];
    if (options.searchStudentName) fields.push({ studentName: pattern });
    filter.$or = fields;
  }

  // Status: only the four allowed values
  const status = readText(query.status);
  if (status) {
    if (!Object.values(REQUEST_STATUS).includes(status)) {
      return { error: "Status is not valid" };
    }
    filter.status = status;
  }

  // Category: requests.categoryId is saved as a string
  const category = readText(query.category);
  if (category) {
    if (!ObjectId.isValid(category)) return { error: "Category is not valid" };
    filter.categoryId = category;
  }

  // Date range on the submitted date (createdAt)
  const from = readText(query.from);
  const to = readText(query.to);
  const range = {};

  if (from) {
    const fromDate = parseDay(from, false);
    if (!fromDate) return { error: "From date is not valid (use YYYY-MM-DD)" };
    range.$gte = fromDate;
  }
  if (to) {
    const toDate = parseDay(to, true);
    if (!toDate) return { error: "To date is not valid (use YYYY-MM-DD)" };
    range.$lte = toDate;
  }
  if (range.$gte && range.$lte && range.$gte > range.$lte) {
    return { error: "From date must be before the To date" };
  }
  if (range.$gte || range.$lte) filter.createdAt = range;

  // Sort: only whitelisted names. Default is newest first.
  const sortName = readText(query.sort) || "newest";
  if (!SORT_OPTIONS.includes(sortName)) return { error: "Sort option is not valid" };

  let sort = { createdAt: -1 };
  if (sortName === "oldest") sort = { createdAt: 1 };
  // Requests without a needed-by date go to the end (hasNoNeededBy is added in the route)
  if (sortName === "needed-by") sort = { hasNoNeededBy: 1, neededBy: 1, createdAt: -1 };

  return { filter, sort };
};