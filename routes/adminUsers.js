import { Router } from "express";
import { ObjectId } from "mongodb";
import { getDb } from "../config/db.js";
import { ROLES } from "../utils/constants.js";

const router = Router();

// Only these fields are sent to the browser (never anything else from the users document)
const USER_FIELDS = {
  name: 1,
  email: 1,
  image: 1,
  role: 1,
  department: 1,
  createdAt: 1,
};

const notFound = (res) =>
  res.status(404).json({ success: false, message: "User not found" });

// GET /api/admin/users : all users, newest first
router.get("/", async (req, res, next) => {
  try {
    const db = await getDb();
    const users = await db
      .collection("users")
      .find({}, { projection: USER_FIELDS })
      .sort({ createdAt: -1 })
      .toArray();

    res.json({ success: true, message: "Users loaded", data: users });
  } catch (error) {
    next(error);
  }
});

// PATCH /api/admin/users/:id/role : change one user's role
// Check order: 400 bad role -> 404 bad/missing id -> 403 own role -> 409 same role
router.patch("/:id/role", async (req, res, next) => {
  try {
    const { role } = req.body || {};

    // 1) The new role must be one of our three roles (whitelist)
    if (typeof role !== "string" || !Object.values(ROLES).includes(role)) {
      return res.status(400).json({
        success: false,
        message: "Role must be student, reviewer or admin",
      });
    }

    // 2) The id must be valid and the user must exist
    if (!ObjectId.isValid(req.params.id)) return notFound(res);

    const db = await getDb();
    const _id = new ObjectId(req.params.id);
    const target = await db.collection("users").findOne({ _id });
    if (!target) return notFound(res);

    // 3) An admin can never change their OWN role (email comes from the verified token)
    if (target.email === req.user.email) {
      return res.status(403).json({
        success: false,
        message: "You cannot change your own role",
      });
    }

    // 4) Nothing to change
    if (target.role === role) {
      return res.status(409).json({
        success: false,
        message: "This user already has that role",
      });
    }

    await db
      .collection("users")
      .updateOne({ _id }, { $set: { role, updatedAt: new Date() } });

    const updated = await db
      .collection("users")
      .findOne({ _id }, { projection: USER_FIELDS });

    res.json({ success: true, message: "Role updated", data: updated });
  } catch (error) {
    next(error);
  }
});

export default router;