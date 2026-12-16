import express from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { User, USER_ROLES } from "../models/User.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { AppError, validateBody, validateObjectIdParam } from "../middleware/validate.js";

const router = express.Router();

router.use(requireAuth, requireRole("admin"));

const createUserSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().toLowerCase(),
  password: z.string().min(6).max(128),
  role: z.enum(USER_ROLES).default("staff"),
});

const updateRoleSchema = z.object({
  role: z.enum(USER_ROLES),
});

router.get("/", async (req, res, next) => {
  try {
    const users = await User.find({ organizationId: req.user.organizationId })
      .sort({ createdAt: -1 })
      .select("name email role organizationId createdAt")
      .lean();

    return res.json({ users });
  } catch (err) {
    return next(err);
  }
});

router.post("/", validateBody(createUserSchema), async (req, res, next) => {
  try {
    const { name, email, password, role } = req.body;
    const existing = await User.findOne({ email }).lean();
    if (existing) {
      throw new AppError(409, "An account with this email already exists");
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const created = await User.create({
      organizationId: req.user.organizationId,
      name,
      email,
      passwordHash,
      role,
    });

    return res.status(201).json({
      user: {
        id: created._id,
        name: created.name,
        email: created.email,
        role: created.role,
        organizationId: created.organizationId,
        createdAt: created.createdAt,
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.patch(
  "/:id/role",
  validateObjectIdParam("id"),
  validateBody(updateRoleSchema),
  async (req, res, next) => {
    try {
      if (req.params.id === req.user.userId.toString()) {
        throw new AppError(400, "You cannot change your own role");
      }

      const updated = await User.findOneAndUpdate(
        { _id: req.params.id, organizationId: req.user.organizationId },
        { $set: { role: req.body.role } },
        { new: true }
      )
        .select("name email role organizationId createdAt")
        .lean();

      if (!updated) {
        throw new AppError(404, "User not found");
      }

      return res.json({ user: updated });
    } catch (err) {
      return next(err);
    }
  }
);

router.delete("/:id", validateObjectIdParam("id"), async (req, res, next) => {
  try {
    if (req.params.id === req.user.userId.toString()) {
      throw new AppError(400, "You cannot delete your own account");
    }

    const deleted = await User.findOneAndDelete({
      _id: req.params.id,
      organizationId: req.user.organizationId,
    }).lean();

    if (!deleted) {
      throw new AppError(404, "User not found");
    }

    return res.json({ message: "User removed" });
  } catch (err) {
    return next(err);
  }
});

export default router;
