import { Router } from "express";
import { ObjectId } from "mongodb";
import { getDb } from "../config/db.js"; // CHANGE IF NEEDED
import { validateCategoryInput } from "../utils/validators.js";

const router = Router();

const notFound = (res) =>
  res.status(404).json({ success: false, message: "Category not found" });

// GET /api/admin/categories : ALL categories (active and inactive), newest first
router.get("/", async (req, res, next) => {
  try {
    const db = await getDb();
    const categories = await db
      .collection("categories")
      .find({})
      .sort({ createdAt: -1 })
      .toArray();

    res.json({ success: true, message: "Categories loaded", data: categories });
  } catch (error) {
    next(error);
  }
});

// POST /api/admin/categories : create a category
router.post("/", async (req, res, next) => {
  try {
    const { error, data } = validateCategoryInput(req.body, true);
    if (error) {
      return res.status(400).json({ success: false, message: error });
    }

    const db = await getDb();
    const category = {
      name: data.name,
      description: data.description,
      icon: data.icon,
      requiredDocuments: data.requiredDocuments,
      processingTime: data.processingTime,
      isActive: data.isActive ?? true, // active unless the admin says otherwise
      createdAt: new Date(),
    };

    const result = await db.collection("categories").insertOne(category);

    res.status(201).json({
      success: true,
      message: "Category created",
      data: { ...category, _id: result.insertedId },
    });
  } catch (error) {
    next(error);
  }
});

// PATCH /api/admin/categories/:id : edit fields or toggle isActive
router.patch("/:id", async (req, res, next) => {
  try {
    if (!ObjectId.isValid(req.params.id)) return notFound(res);

    const { error, data } = validateCategoryInput(req.body, false);
    if (error) {
      return res.status(400).json({ success: false, message: error });
    }

    const db = await getDb();
    const _id = new ObjectId(req.params.id);

    const result = await db
      .collection("categories")
      .updateOne({ _id }, { $set: data });

    if (result.matchedCount === 0) return notFound(res);

    const updated = await db.collection("categories").findOne({ _id });
    res.json({ success: true, message: "Category updated", data: updated });
  } catch (error) {
    next(error);
  }
});

// DELETE /api/admin/categories/:id : delete (blocked if requests use it)
router.delete("/:id", async (req, res, next) => {
  try {
    if (!ObjectId.isValid(req.params.id)) return notFound(res);

    const db = await getDb();
    const _id = new ObjectId(req.params.id);

    const category = await db.collection("categories").findOne({ _id });
    if (!category) return notFound(res);

    // requests.categoryId is saved as a STRING, so we compare with the string id
    const requestCount = await db
      .collection("requests")
      .countDocuments({ categoryId: req.params.id });

    if (requestCount > 0) {
      return res.status(409).json({
        success: false,
        message:
          "This category already has requests. Deactivate it instead of deleting it.",
      });
    }

    await db.collection("categories").deleteOne({ _id });
    res.json({ success: true, message: "Category deleted", data: null });
  } catch (error) {
    next(error);
  }
});

export default router;