import { Router } from "express";
import { ObjectId } from "mongodb";
import { getDb } from "../config/db.js"; // CHANGE IF NEEDED: copy the import from adminCategories.js
import { verifyToken } from "../middleware/verifyToken.js";
import { verifyStudent } from "../middleware/verifyRole.js";
import { ACTIVE_REQUEST_STATUSES, REQUEST_STATUS } from "../utils/constants.js";
import { addHistory } from "../utils/history.js";
import { ensureRequestIndexes } from "../utils/indexes.js";
import { generateRequestNo } from "../utils/requestNo.js";
import { validateAttachments, validateRequestFields } from "../utils/requestValidators.js";
import { buildRequestQuery } from "../utils/buildRequestQuery.js";
import { ROLES } from "../utils/constants.js";

const router = Router();

// POST /api/requests  (students only)
router.post("/", verifyToken, verifyStudent, async (req, res, next) => {
  try {
    const db = await getDb();
    await ensureRequestIndexes(db);

    // 1) Text fields
    const fields = validateRequestFields(req.body);
    if (fields.error) return res.status(400).json({ success: false, message: fields.error });
    const { categoryId, title, description, neededBy } = fields.value;

    // 2) Student ID must exist in the profile (proposed rule)
    if (!req.user.universityId) {
      return res.status(400).json({
        success: false,
        message: "Add your Student ID in Update Profile first",
      });
    }

    // 3) Category must exist and be active
    if (!ObjectId.isValid(categoryId)) {
      return res.status(400).json({ success: false, message: "Category is not valid" });
    }
    const category = await db
      .collection("categories")
      .findOne({ _id: new ObjectId(categoryId), isActive: true });
    if (!category) {
      return res.status(404).json({ success: false, message: "Category not found or not active" });
    }

    // 4) Attachments (re-checked on the server)
    const files = validateAttachments(req.body?.attachments, category);
    if (files.error) return res.status(400).json({ success: false, message: files.error });

    // 5) No duplicate ACTIVE request: same student + category + title (case-insensitive)
    const duplicate = await db.collection("requests").findOne(
      {
        studentEmail: req.user.email, // always from the token
        categoryId,
        title,
        status: { $in: ACTIVE_REQUEST_STATUSES },
      },
      { collation: { locale: "en", strength: 2 } }
    );
    if (duplicate) {
      return res
        .status(409)
        .json({ success: false, message: "You already have an active request like this" });
    }

    // 6) Save the request. If two students get the same number at the same moment,
    //    the unique index refuses one of them (code 11000) and we try again.
    const now = new Date();
    let request = null;

    for (let attempt = 0; attempt < 3; attempt++) {
      const candidate = {
        requestNo: await generateRequestNo(db),
        categoryId,
        categoryName: category.name,
        title,
        description,
        neededBy,
        studentName: req.user.name,
        studentEmail: req.user.email,
        studentId: req.user.universityId,
        department: req.user.department || "",
        attachments: files.value,
        status: REQUEST_STATUS.SUBMITTED,
        reviewerName: null,
        reviewerEmail: null,
        reviewerRemark: null,
        decidedAt: null,
        createdAt: now,
        updatedAt: now,
      };

      try {
        const result = await db.collection("requests").insertOne(candidate);
        request = { ...candidate, _id: result.insertedId };
        break;
      } catch (error) {
        if (error.code !== 11000) throw error;
      }
    }

    if (!request) {
      return res
        .status(500)
        .json({ success: false, message: "Could not create the request. Please try again" });
    }

    // 7) First history record: null -> submitted
    await addHistory(db, {
      request,
      fromStatus: null,
      toStatus: REQUEST_STATUS.SUBMITTED,
      remark: "",
      actor: { name: req.user.name, email: req.user.email, role: req.user.role },
    });

    return res.status(201).json({
      success: true,
      message: "Request submitted",
      data: { _id: request._id, requestNo: request.requestNo, status: request.status },
    });
  } catch (error) {
    next(error);
  }
});


// GET /api/requests/my  (student: own requests only)
router.get("/my", verifyToken, verifyStudent, async (req, res, next) => {
  try {
    const db = await getDb();

    const query = buildRequestQuery(req.query);
    if (query.error) return res.status(400).json({ success: false, message: query.error });

    // The owner rule is added LAST, from the token. No filter can replace it.
    const filter = { ...query.filter, studentEmail: req.user.email };

    const items = await db
      .collection("requests")
      .aggregate([
        { $match: filter },
        // Helper field so requests without a needed-by date sort to the end
        {
          $addFields: {
            hasNoNeededBy: { $cond: [{ $eq: [{ $ifNull: ["$neededBy", null] }, null] }, 1, 0] },
          },
        },
        { $sort: query.sort },
        { $limit: 200 }, // safety cap until pagination (optional feature, F.3)
        // The list does not need the description or the document links
        {
          $project: {
            requestNo: 1,
            categoryId: 1,
            categoryName: 1,
            title: 1,
            status: 1,
            reviewerName: 1,
            neededBy: 1,
            createdAt: 1,
            updatedAt: 1,
          },
        },
      ])
      .toArray();

    return res.json({ success: true, message: "Requests loaded", data: items });
  } catch (error) {
    next(error);
  }
});

// GET /api/requests/my/stats  (student: numbers for the overview cards)
router.get("/my/stats", verifyToken, verifyStudent, async (req, res, next) => {
  try {
    const db = await getDb();

    const rows = await db
      .collection("requests")
      .aggregate([
        { $match: { studentEmail: req.user.email } },
        { $group: { _id: "$status", count: { $sum: 1 } } },
      ])
      .toArray();

    const countOf = (status) => rows.find((row) => row._id === status)?.count || 0;

    const stats = {
      total: rows.reduce((sum, row) => sum + row.count, 0),
      pending: countOf(REQUEST_STATUS.SUBMITTED) + countOf(REQUEST_STATUS.UNDER_REVIEW),
      approved: countOf(REQUEST_STATUS.APPROVED),
      rejected: countOf(REQUEST_STATUS.REJECTED),
    };

    return res.json({ success: true, message: "Stats loaded", data: stats });
  } catch (error) {
    next(error);
  }
});

// GET /api/requests/my/:id  (student: own request details)
router.get("/my/:id", verifyToken, verifyStudent, async (req, res, next) => {
  try {
    // A bad id can never match a request, so answer 404 before asking the database
    if (!ObjectId.isValid(req.params.id)) {
      return res.status(404).json({ success: false, message: "Request not found" });
    }

    const db = await getDb();
    const request = await db.collection("requests").findOne({ _id: new ObjectId(req.params.id) });

    if (!request) {
      return res.status(404).json({ success: false, message: "Request not found" });
    }

    // Ownership check: the email comes from the token, never from the URL
    if (request.studentEmail !== req.user.email) {
      return res.status(403).json({ success: false, message: "You can only view your own requests" });
    }

    return res.json({ success: true, message: "Request loaded", data: request });
  } catch (error) {
    next(error);
  }
});

// GET /api/requests/:id/history  (student owner, any reviewer, or admin)
router.get("/:id/history", verifyToken, async (req, res, next) => {
  try {
    if (!ObjectId.isValid(req.params.id)) {
      return res.status(404).json({ success: false, message: "Request not found" });
    }

    const db = await getDb();
    const request = await db.collection("requests").findOne(
      { _id: new ObjectId(req.params.id) },
      { projection: { studentEmail: 1 } }
    );

    if (!request) {
      return res.status(404).json({ success: false, message: "Request not found" });
    }

    // Reviewers and admins may read any history. A student only their own.
    const isStaff = req.user.role === ROLES.REVIEWER || req.user.role === ROLES.ADMIN;
    const isOwner = request.studentEmail === req.user.email;
    if (!isStaff && !isOwner) {
      return res.status(403).json({ success: false, message: "You cannot view this history" });
    }

    // Oldest first, so the newest entry is last (as the assignment asks)
    const history = await db
      .collection("requestHistory")
      .find({ requestId: String(request._id) })
      .sort({ changedAt: 1, _id: 1 })
      .toArray();

    return res.json({ success: true, message: "History loaded", data: history });
  } catch (error) {
    next(error);
  }
});
export default router;