import { Router } from "express";
import { ObjectId } from "mongodb";
import { getDb } from "../config/db.js";
import { buildRequestQuery } from "../utils/buildRequestQuery.js";
import { REQUEST_STATUS, REMARK_MIN_LENGTH } from "../utils/constants.js";
import { isValidStatusChange, isValidDecision } from "../utils/statusRules.js";
import { addHistory } from "../utils/history.js";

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

// PATCH /api/reviewer/requests/:id/start
// A reviewer starts the review: submitted -> under-review.
// The reviewer who starts it becomes the owner of the review.
router.patch("/requests/:id/start", async (req, res, next) => {
  try {
    const { id } = req.params;

    // 1) Invalid id -> 404 (check before ObjectId so it never throws)
    if (!ObjectId.isValid(id)) {
      return res.status(404).json({ success: false, message: "Request not found" });
    }

    const db = await getDb();
    const requests = db.collection("requests");
    const request = await requests.findOne({ _id: new ObjectId(id) });
    if (!request) {
      return res.status(404).json({ success: false, message: "Request not found" });
    }

    // 2) Is this status change allowed? (submitted -> under-review only)
    if (!isValidStatusChange(request.status, REQUEST_STATUS.UNDER_REVIEW)) {
      return res.status(409).json({
        success: false,
        message: "This request cannot be started. It is not waiting for review.",
      });
    }

    // 3) ONE atomic update. The filter contains the current status,
    //    so if another reviewer started it a moment ago, nothing matches.
    const update = await requests.updateOne(
      { _id: request._id, status: REQUEST_STATUS.SUBMITTED },
      {
        $set: {
          status: REQUEST_STATUS.UNDER_REVIEW,
          reviewerName: req.user.name,
          reviewerEmail: req.user.email,
          updatedAt: new Date(),
        },
      }
    );
    if (update.matchedCount === 0) {
      return res.status(409).json({
        success: false,
        message: "Another reviewer has already started this request.",
      });
    }

    // 4) Save the history record (insert-only). Reviewer data comes from the token.
    await addHistory(db, {
      request,
      fromStatus: REQUEST_STATUS.SUBMITTED,
      toStatus: REQUEST_STATUS.UNDER_REVIEW,
      remark: "",
      actor: req.user,
    });

    return res.json({
      success: true,
      message: "Review started",
      data: {
        _id: request._id,
        requestNo: request.requestNo,
        status: REQUEST_STATUS.UNDER_REVIEW,
        reviewerName: req.user.name,
      },
    });
  } catch (error) {
    next(error);
  }
});

// GET /api/reviewer/requests/:id
// Full details of ONE request for a reviewer (any reviewer can open any request).
// Document links are returned only here, behind verifyToken + verifyReviewer.
router.get("/requests/:id", async (req, res, next) => {
  try {
    const { id } = req.params;

    // Invalid id -> 404 (check before ObjectId so it never throws)
    if (!ObjectId.isValid(id)) {
      return res.status(404).json({ success: false, message: "Request not found" });
    }

    const db = await getDb();
    const request = await db.collection("requests").findOne({ _id: new ObjectId(id) });
    if (!request) {
      return res.status(404).json({ success: false, message: "Request not found" });
    }

    // True when THIS reviewer started the review (from the token, never from the browser).
    // The page uses it to decide whether to show the review form.
    const startedByMe = request.reviewerEmail === req.user.email;

    return res.json({
      success: true,
      message: "Request loaded",
      data: { ...request, startedByMe },
    });
  } catch (error) {
    next(error);
  }
});

// PATCH /api/reviewer/requests/:id/decision
// Body: { decision: "approved" | "rejected", remark }
// Only the reviewer who started the review can decide (Challenge 3).
router.patch("/requests/:id/decision", async (req, res, next) => {
  try {
    const { id } = req.params;
    const { decision, remark } = req.body || {};

    // 1) Body validation -> 400
    if (!isValidDecision(decision)) {
      return res.status(400).json({
        success: false,
        message: "Decision must be 'approved' or 'rejected'",
      });
    }
    const cleanRemark = typeof remark === "string" ? remark.trim() : "";
    if (cleanRemark.length < REMARK_MIN_LENGTH) {
      return res.status(400).json({
        success: false,
        message: `Remark must be at least ${REMARK_MIN_LENGTH} characters`,
      });
    }

    // 2) Invalid or missing id -> 404
    if (!ObjectId.isValid(id)) {
      return res.status(404).json({ success: false, message: "Request not found" });
    }
    const db = await getDb();
    const requests = db.collection("requests");
    const request = await requests.findOne({ _id: new ObjectId(id) });
    if (!request) {
      return res.status(404).json({ success: false, message: "Request not found" });
    }

    // 3) Status change not allowed (submitted, approved, rejected) -> 409
    if (!isValidStatusChange(request.status, decision)) {
      return res.status(409).json({
        success: false,
        message: "This request cannot be decided. It is not under review.",
      });
    }

    // 4) Wrong reviewer -> 403 (the email comes from the token, never the browser)
    if (request.reviewerEmail !== req.user.email) {
      return res.status(403).json({
        success: false,
        message: "Only the reviewer who started this review can decide it",
      });
    }

    // 5) ONE atomic update. The filter has the current status AND the owner,
    //    so a double click or a changed request matches nothing the second time.
    const decidedAt = new Date();
    const update = await requests.updateOne(
      {
        _id: request._id,
        status: REQUEST_STATUS.UNDER_REVIEW,
        reviewerEmail: req.user.email,
      },
      {
        $set: {
          status: decision,
          reviewerRemark: cleanRemark,
          decidedAt,
          updatedAt: decidedAt,
        },
      }
    );
    if (update.matchedCount === 0) {
      return res.status(409).json({
        success: false,
        message: "This request was already decided or changed.",
      });
    }

    // 6) History record (insert-only), with the remark
    await addHistory(db, {
      request,
      fromStatus: REQUEST_STATUS.UNDER_REVIEW,
      toStatus: decision,
      remark: cleanRemark,
      actor: req.user,
    });

    return res.json({
      success: true,
      message: decision === REQUEST_STATUS.APPROVED ? "Request approved" : "Request rejected",
      data: { _id: request._id, requestNo: request.requestNo, status: decision },
    });
  } catch (error) {
    next(error);
  }
});

// GET /api/reviewer/history
// Requests decided (approved or rejected) by the logged-in reviewer.
// The owner comes from the token email, never from the URL or body.
router.get("/history", async (req, res, next) => {
  try {
    const db = await getDb();

    const items = await db
      .collection("requests")
      .find(
        {
          reviewerEmail: req.user.email,
          status: { $in: [REQUEST_STATUS.APPROVED, REQUEST_STATUS.REJECTED] },
        },
        {
          // The list does not need the description or the document links
          projection: {
            requestNo: 1,
            studentName: 1,
            studentId: 1,
            categoryName: 1,
            title: 1,
            status: 1,
            reviewerRemark: 1,
            decidedAt: 1,
          },
        }
      )
      .sort({ decidedAt: -1, _id: -1 })
      .limit(200) // safety cap
      .toArray();

    return res.json({ success: true, message: "Review history loaded", data: items });
  } catch (error) {
    next(error);
  }
});


// GET /api/reviewer/stats
// Numbers for the reviewer overview cards.
// "Mine" is decided by the token email, never by the browser.
router.get("/stats", async (req, res, next) => {
  try {
    const db = await getDb();
    const requests = db.collection("requests");
    const myEmail = req.user.email;

    // Three small counts, run together
    const [awaitingReview, underMyReview, decidedByMe] = await Promise.all([
      requests.countDocuments({ status: REQUEST_STATUS.SUBMITTED }),
      requests.countDocuments({
        status: REQUEST_STATUS.UNDER_REVIEW,
        reviewerEmail: myEmail,
      }),
      requests.countDocuments({
        status: { $in: [REQUEST_STATUS.APPROVED, REQUEST_STATUS.REJECTED] },
        reviewerEmail: myEmail,
      }),
    ]);

    return res.json({
      success: true,
      message: "Reviewer stats loaded",
      data: { awaitingReview, underMyReview, decidedByMe },
    });
  } catch (error) {
    next(error);
  }
});
export default router;