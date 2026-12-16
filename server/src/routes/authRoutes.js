import express from "express";
import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import { z } from "zod";
import { Organization } from "../models/Organization.js";
import { User } from "../models/User.js";
import { requireAuth, signAuthToken } from "../middleware/auth.js";
import { authLimiter } from "../middleware/rateLimiter.js";
import { AppError, validateBody } from "../middleware/validate.js";

const router = express.Router();

const registerSchema = z.object({
  organizationName: z.string().trim().min(2).max(100),
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().toLowerCase(),
  password: z.string().min(6).max(128),
});

const loginSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
  password: z.string().min(1).max(128),
});

function buildSlug(name) {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48);
  const suffix = crypto.randomBytes(3).toString("hex");
  return `${base || "org"}-${suffix}`;
}

router.post("/register", authLimiter, validateBody(registerSchema), async (req, res, next) => {
  try {
    const { organizationName, name, email, password } = req.body;

    const existingUser = await User.findOne({ email }).lean();
    if (existingUser) {
      throw new AppError(409, "An account with this email already exists");
    }

    const organization = await Organization.create({
      name: organizationName,
      slug: buildSlug(organizationName),
    });

    const passwordHash = await bcrypt.hash(password, 10);

    let user;
    try {
      user = await User.create({
        organizationId: organization._id,
        name,
        email,
        passwordHash,
        role: "admin",
      });
    } catch (err) {
      await Organization.deleteOne({ _id: organization._id }).catch(() => {});
      throw err;
    }

    const token = signAuthToken(user);

    return res.status(201).json({
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        organizationId: organization._id,
        organizationName: organization.name,
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.post("/login", authLimiter, validateBody(loginSchema), async (req, res, next) => {
  try {
    const { email, password } = req.body;
    const user = await User.findOne({ email }).select("+passwordHash");
    if (!user) {
      throw new AppError(401, "Invalid email or password");
    }

    const matches = await bcrypt.compare(password, user.passwordHash);
    if (!matches) {
      throw new AppError(401, "Invalid email or password");
    }

    const organization = await Organization.findById(user.organizationId).lean();
    if (!organization) {
      throw new AppError(401, "Organization not found");
    }

    const token = signAuthToken(user);

    return res.json({
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        organizationId: user.organizationId,
        organizationName: organization.name,
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.get("/me", requireAuth, (req, res) => {
  return res.json({
    user: {
      id: req.user.userId,
      name: req.user.name,
      email: req.user.email,
      role: req.user.role,
      organizationId: req.user.organizationId,
      organizationName: req.user.organizationName,
    },
  });
});

export default router;
