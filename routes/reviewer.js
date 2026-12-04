import { Router } from "express";
import { getDb } from "../config/db.js";
import { buildRequestQuery } from "../utils/buildRequestQuery.js";

const router = Router();

// Only these fields go to the queue list (no description, no attachments).
const QUEUE_FIELDS = {
  requestNo: 1,
  studentName: 1,
  studentId: 1,
  categoryName: 1,
  title: 1,
  neededBy: 1,
  createdAt: 1,
  status: 1,
  reviewerName: 1,
  reviewerEmail: 1,
};

// GET /api/reviewer/requests
// Review queue: ALL requests, with search, filters and sort (Challenge 1).
// verifyToken + verifyReviewer are applied where this router is mounted (app.js).
router.get("/requests", async (req, res, next) => {
  try {
    // Reviewers may also search by student name.
    const result = buildRequestQuery(req.query, { searchStudentName: true });
    if (result.error) {
      return res.status(400).json({ success: false, message: result.error });
    }

    const db = await getDb();
    const myEmail = req.user.email; // from the verified token, never from the browser

    const items = await db
      .collection("requests")
      .aggregate([
        { $match: result.filter },
        // Helper field so requests without a needed-by date sort last.
        {
          $addFields: {
            hasNoNeededBy: {
              $cond: [{ $eq: [{ $ifNull: ["$neededBy", null] }, null] }, 1, 0],
            },
            // True when THIS reviewer started the review (client uses it to pick the button).
            startedByMe: { $eq: ["$reviewerEmail", { $literal: myEmail }] },
          },
        },
        { $sort: result.sort },
        { $limit: 200 },
        { $project: { ...QUEUE_FIELDS, startedByMe: 1 } },
      ])
      .toArray();

    return res.json({
      success: true,
      message: "Review queue loaded",
      data: items,
    });
  } catch (error) {
    next(error);
  }
});

export default router;