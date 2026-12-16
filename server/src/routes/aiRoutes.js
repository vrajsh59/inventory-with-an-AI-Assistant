import express from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/auth.js";
import { aiLimiter } from "../middleware/rateLimiter.js";
import { validateBody } from "../middleware/validate.js";
import { askInventoryAssistant } from "../services/aiService.js";

const router = express.Router();

router.use(requireAuth);

const askSchema = z.object({
  question: z.string().trim().min(2, "Please enter a question").max(400, "Question is too long"),
});

router.post("/ask", aiLimiter, validateBody(askSchema), async (req, res, next) => {
  try {
    const result = await askInventoryAssistant({
      organizationId: req.user.organizationId,
      question: req.body.question,
    });

    return res.json(result);
  } catch (err) {
    return next(err);
  }
});

export default router;
