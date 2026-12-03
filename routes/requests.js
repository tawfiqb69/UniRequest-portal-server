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

export default router;