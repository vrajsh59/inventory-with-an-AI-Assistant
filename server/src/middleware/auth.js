import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { User } from "../models/User.js";
import { Organization } from "../models/Organization.js";

/**
 * Signs a JWT containing only immutable user identity claims.
 */
export function signAuthToken(user) {
  return jwt.sign(
    {
      sub: user._id.toString(),
      orgId: user.organizationId.toString(),
      role: user.role,
    },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn }
  );
}

/**
 * Verifies a JWT string and resolves the active User + Organization.
 * Used by both HTTP auth middleware and Socket.io handshake auth.
 */
export async function authenticateToken(token) {
  if (!token || typeof token !== "string") {
    return null;
  }
  const payload = jwt.verify(token, env.jwtSecret);
  if (!payload?.sub || !payload?.orgId) {
    return null;
  }

  const user = await User.findById(payload.sub).lean();
  if (!user || user.organizationId.toString() !== payload.orgId) {
    return null;
  }

  const org = await Organization.findById(user.organizationId).lean();
  if (!org) {
    return null;
  }

  return {
    userId: user._id,
    organizationId: user.organizationId,
    organizationName: org.name,
    role: user.role,
    name: user.name,
    email: user.email,
  };
}

/**
 * Express middleware protecting all private routes via Bearer JWT.
 */
export async function requireAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization || "";
    const [scheme, token] = authHeader.split(" ");
    if (scheme !== "Bearer" || !token) {
      return res.status(401).json({ error: "Authentication required" });
    }

    const authUser = await authenticateToken(token);
    if (!authUser) {
      return res.status(401).json({ error: "Invalid or expired token" });
    }

    req.user = authUser;
    return next();
  } catch (err) {
    return res.status(401).json({ error: "Invalid or expired token" });
  }
}

/**
 * Role-based access control guard.
 */
export function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: "Authentication required" });
    }
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        error: `Forbidden: requires ${allowedRoles.join(" or ")} role`,
      });
    }
    return next();
  };
}
