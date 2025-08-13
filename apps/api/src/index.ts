import "dotenv/config";
import express from "express";
import cors from "cors";
import multer from "multer";
import path from "path";
import crypto from "crypto";
import OpenAI from "openai";

import { uploadToS3, detectLabelsFromS3, presignGetUrl } from "./aws";
import { generateCaptions } from "./caption";
import { ddbCreateUser, ddbGetUser, ddbListPhotos, ddbPutPhoto } from "./ddb";
import {
  authRequired,
  type AuthRequest,
  createToken,
  hashPassword,
  verifyPassword,
} from "./auth";

const app = express();
app.use(
  cors({
    origin: true,
    credentials: false,
  })
);
app.use(express.json());

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

const ALLOWED_MIME = new Set<string>([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/heic",
  "application/octet-stream",
]);

// --- OpenAI (optional; used when ?mode=llm and key is present) ---
const openaiKey = process.env.OPENAI_API_KEY || "";
const openai = openaiKey ? new OpenAI({ apiKey: openaiKey }) : null;

async function generateCaptionsWithLLM(
  labels: string[],
  opts: any = {}
): Promise<string[]> {
  if (!openai) return [];
  const {
    count = 8,
    tone = "playful",
    emojis = "light",
    hashtags = false,
    maxWords = 10,
    audience = "general",
    brandVoice = "",
  } = opts;

  const sys =
    "You are a sharp, tasteful social caption writer. Write original, non-cheesy captions that feel human. Prefer vivid nouns and verbs. No trailing periods. Avoid cliches and hashtag spam.";
  const emojiRule =
    emojis === "none"
      ? "No emojis."
      : emojis === "light"
      ? "Use at most 1 emoji across ~50% of captions."
      : "Use at most 2 emojis across ~70% of captions, never more than 1 per caption.";

  const user = {
    instruction:
      `Create ${count} diverse captions (max ~${maxWords} words each). Tone: ${tone}. Audience: ${audience}. ${emojiRule} ${
        hashtags
          ? "You may add up to 2 tasteful hashtags in 20% of captions."
          : "No hashtags."
      } ${brandVoice ? `Brand voice hint: ${brandVoice}` : ""}`.trim(),
    photo_labels: labels.slice(0, 10),
  };

  const resp = await openai.chat.completions.create({
    model: "gpt-4o-mini",
    temperature: 0.9,
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: sys },
      {
        role: "user",
        content:
          'Using the provided photo labels, write only JSON as {"captions":["..."]}. Rules: short, punchy, no trailing periods, avoid duplicates and near-duplicates, keep variety.',
      },
      { role: "user", content: JSON.stringify(user) },
    ],
  });

  const text = resp.choices[0]?.message?.content || '{"captions":[]}';
  try {
    const parsed = JSON.parse(text);
    const caps: string[] = Array.isArray(parsed?.captions)
      ? parsed.captions
      : [];
    return [...new Set(caps)]
      .map((c) => String(c).trim().replace(/\.$/, ""))
      .filter((c) => c.length > 0);
  } catch {
    return [];
  }
}

app.get("/health", (_req, res) =>
  res.json({ ok: true, service: "cloudpix-api" })
);

// -------- Auth --------
app.post("/api/auth/signup", async (req, res) => {
  try {
    const { email, password } = (req.body || {}) as {
      email?: string;
      password?: string;
    };
    if (!email || !password)
      return res.status(400).json({ error: "Email and password required" });

    const existing = await ddbGetUser(email.toLowerCase());
    if (existing) return res.status(409).json({ error: "User already exists" });

    const userId = crypto.randomUUID();
    const passwordHash = await hashPassword(password);
    const createdAt = new Date().toISOString();

    await ddbCreateUser({
      email: email.toLowerCase(),
      userId,
      passwordHash,
      createdAt,
    });

    const token = createToken({ userId, email: email.toLowerCase() });
    return res.json({ token, email: email.toLowerCase(), userId });
  } catch (e: any) {
    console.error(e);
    return res.status(500).json({ error: e?.message || "Signup failed" });
  }
});

app.post("/api/auth/login", async (req, res) => {
  try {
    const { email, password } = (req.body || {}) as {
      email?: string;
      password?: string;
    };
    if (!email || !password)
      return res.status(400).json({ error: "Email and password required" });

    const user = await ddbGetUser(email.toLowerCase());
    if (!user) return res.status(401).json({ error: "Invalid credentials" });

    const ok = await verifyPassword(password, user.passwordHash);
    if (!ok) return res.status(401).json({ error: "Invalid credentials" });

    const token = createToken({ userId: user.userId, email: user.email });
    return res.json({ token, email: user.email, userId: user.userId });
  } catch (e: any) {
    console.error(e);
    return res.status(500).json({ error: e?.message || "Login failed" });
  }
});

app.get("/api/me", authRequired, async (req: AuthRequest, res) => {
  return res.json({ user: req.user });
});

// -------- Upload (auth required) --------
app.post(
  "/api/upload",
  authRequired,
  upload.single("photo"),
  async (req: AuthRequest, res) => {
    try {
      if (!req.file) return res.status(400).json({ error: "No file provided" });
      const { buffer, mimetype, originalname } = req.file;

      if (!ALLOWED_MIME.has(mimetype)) {
        return res
          .status(415)
          .json({ error: `Unsupported file type: ${mimetype || "unknown"}` });
      }
      const bucket = process.env.S3_BUCKET;
      const region = process.env.AWS_REGION;
      if (!bucket || !region) {
        return res
          .status(500)
          .json({ error: "Missing S3_BUCKET or AWS_REGION" });
      }

      const extFromName = path.extname(originalname || "").toLowerCase();
      const fallbackExt =
        mimetype === "image/png"
          ? ".png"
          : mimetype === "image/heic"
          ? ".heic"
          : ".jpg";
      const ext = extFromName || fallbackExt;

      const id = crypto.randomUUID();
      const key = `uploads/${id}${ext}`;

      await uploadToS3({
        bucket,
        key,
        body: buffer,
        contentType: mimetype || "image/jpeg",
      });

      const rekLabels = await detectLabelsFromS3(bucket, key);
      const imageUrl = await presignGetUrl(bucket, key, 60 * 60);

      const useLlm = String(req.query.mode || "").toLowerCase() === "llm";
      let captions: string[] = [];

      if (useLlm) {
        captions = await generateCaptionsWithLLM(
          (rekLabels || []).map((l: any) => String(l?.Name || "")),
          {
            count: Number(req.query.count ?? 8),
            tone: (req.query.tone as any) || "playful",
            emojis: (req.query.emojis as any) || "light",
            hashtags: req.query.hashtags === "true",
            maxWords: Number(req.query.maxWords ?? 10),
            audience: (req.query.audience as any) || "general",
            brandVoice: (req.query.brandVoice as string) || "",
          }
        );
      }
      if (!captions?.length) captions = generateCaptions(rekLabels);

      // Save to DynamoDB
      const createdAt = new Date().toISOString();
      await ddbPutPhoto({
        userId: req.user!.userId,
        createdAt,
        id,
        s3Key: key,
        labels: (rekLabels || []).map((l: any) => String(l?.Name || "")),
        captions,
      });

      return res.json({
        imageUrl,
        s3Key: key,
        captions,
        labels: rekLabels,
        id,
        createdAt,
      });
    } catch (err: any) {
      console.error("Upload error:", err);
      return res
        .status(500)
        .json({ error: err?.message || "Unexpected error during upload" });
    }
  }
);

// -------- Library (auth required) --------
app.get("/api/library", authRequired, async (req: AuthRequest, res) => {
  try {
    const items = await ddbListPhotos(
      req.user!.userId,
      Number(req.query.limit ?? 50)
    );

    // presign each image key for viewing
    const bucket = process.env.S3_BUCKET!;
    const signed = await Promise.all(
      items.map(async (it) => ({
        ...it,
        imageUrl: await presignGetUrl(bucket, it.s3Key, 60 * 60),
      }))
    );

    return res.json({ items: signed });
  } catch (e: any) {
    console.error(e);
    return res
      .status(500)
      .json({ error: e?.message || "Failed to load library" });
  }
});

const port = Number(process.env.PORT || 4000);
app.listen(port, () =>
  console.log(`API listening on http://localhost:${port}`)
);
