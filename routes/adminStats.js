import { Router } from "express";
import { getDb } from "../config/db.js";
import { REQUEST_STATUS } from "../utils/constants.js";

const router = Router();

// How many months the monthly chart shows (this month + the 5 before it)
const MONTHS_SHOWN = 6;
// How many categories the category chart shows (the busiest ones)
const CATEGORIES_SHOWN = 10;

// Month keys like "2026-07" ... "2026-12", oldest first (UTC)
const getMonthKeys = () => {
  const now = new Date();
  const keys = [];
  for (let back = MONTHS_SHOWN - 1; back >= 0; back--) {
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1));
    keys.push(date.toISOString().slice(0, 7));
  }
  return keys;
};

// GET /api/admin/stats
// Numbers and chart data for the admin overview (MongoDB aggregation).
// verifyToken + verifyAdmin are applied once in app.js (/api/admin guard).
router.get("/", async (req, res, next) => {
  try {
    const db = await getDb();
    const requests = db.collection("requests");

    const monthKeys = getMonthKeys();
    const monthsStart = new Date(`${monthKeys[0]}-01T00:00:00.000Z`);

    // All five queries run together
    const [totalUsers, totalRequests, statusRows, categoryRows, monthRows] =
      await Promise.all([
        db.collection("users").countDocuments({}),
        requests.countDocuments({}),
        // Requests by status
        requests.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]).toArray(),
        // Requests by category (the busiest first)
        requests
          .aggregate([
            { $group: { _id: "$categoryName", count: { $sum: 1 } } },
            { $sort: { count: -1, _id: 1 } },
            { $limit: CATEGORIES_SHOWN },
          ])
          .toArray(),
        // Requests submitted per month (last months only)
        requests
          .aggregate([
            { $match: { createdAt: { $gte: monthsStart } } },
            {
              $group: {
                _id: { $dateToString: { format: "%Y-%m", date: "$createdAt", timezone: "UTC" } },
                count: { $sum: 1 },
              },
            },
          ])
          .toArray(),
      ]);

    // Always return all four statuses, even when the count is 0
    const statusCounts = Object.fromEntries(statusRows.map((row) => [row._id, row.count]));
    const byStatus = Object.values(REQUEST_STATUS).map((status) => ({
      status,
      count: statusCounts[status] || 0,
    }));

    // Always return every month of the range, even when the count is 0
    const monthCounts = Object.fromEntries(monthRows.map((row) => [row._id, row.count]));
    const monthly = monthKeys.map((month) => ({ month, count: monthCounts[month] || 0 }));

    const byCategory = categoryRows.map((row) => ({
      name: row._id || "Unknown",
      count: row.count,
    }));

    // Pending = submitted + under-review (same rule as the student overview)
    const pendingRequests =
      (statusCounts[REQUEST_STATUS.SUBMITTED] || 0) +
      (statusCounts[REQUEST_STATUS.UNDER_REVIEW] || 0);

    return res.json({
      success: true,
      message: "Admin stats loaded",
      data: { totalUsers, totalRequests, pendingRequests, byStatus, byCategory, monthly },
    });
  } catch (error) {
    next(error);
  }
});

export default router;