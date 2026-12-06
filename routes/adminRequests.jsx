import { Router } from "express";
import { ObjectId } from "mongodb";
import { getDb } from "../config/db.js";
import { buildRequestQuery } from "../utils/buildRequestQuery.js";

const router = Router();

// Only these fields go to the admin list (no description, no attachments).
const LIST_FIELDS = {
  requestNo: 1,
  studentName: 1,
  studentId: 1,
  categoryName: 1,
  title: 1,
  neededBy: 1,
  createdAt: 1,
  status: 1,
  reviewerName: 1,
};

// GET /api/admin/requests
// ALL requests, read-only, with search, filters and sort (Challenge 1).
// verifyToken + verifyAdmin are applied once in app.js (/api/admin guard).
router.get("/", async (req, res, next) => {
  try {
    // Admins may also search by student name.
    const result = buildRequestQuery(req.query, { searchStudentName: true });
    if (result.error) {
      return res.status(400).json({ success: false, message: result.error });
    }

    const db = await getDb();
    const items = await db
      .collection("requests")
      .aggregate([
        { $match: result.filter }, // no owner filter: the admin sees everything
        // Helper field so requests without a needed-by date sort last.
        {
          $addFields: {
            hasNoNeededBy: {
              $cond: [{ $eq: [{ $ifNull: ["$neededBy", null] }, null] }, 1, 0],
            },
          },
        },
        { $sort: result.sort },
        { $limit: 200 }, // safety cap until optional pagination
        { $project: LIST_FIELDS },
      ])
      .toArray();

    return res.json({ success: true, message: "Requests loaded", data: items });
  } catch (error) {
    next(error);
  }
});

// GET /api/admin/requests/:id
// Full details of ONE request, read-only. Document links are returned only here.
router.get("/:id", async (req, res, next) => {
  try {
    const { id } = req.params;

    // Invalid id -> 404 (check before ObjectId so it never throws)
    if (!ObjectId.isValid(id)) {
      return res.status(404).json({ success: false, message: "Request not found" });
    }

    const db = await getDb();
    const request = await db
      .collection("requests")
      .findOne({ _id: new ObjectId(id) });
    if (!request) {
      return res.status(404).json({ success: false, message: "Request not found" });
    }

    return res.json({ success: true, message: "Request loaded", data: request });
  } catch (error) {
    next(error);
  }
});

export default router;