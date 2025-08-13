import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import type { Request, Response, NextFunction } from "express";

const JWT_SECRET = process.env.JWT_SECRET!;

export function hashPassword(password: string) {
  return bcrypt.hash(password, 10);
}
export function verifyPassword(password: string, hash: string) {
  return bcrypt.compare(password, hash);
}

export function createToken(payload: { userId: string; email: string }) {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: "7d" });
}

export type AuthedUser = { userId: string; email: string };

export interface AuthRequest extends Request {
  user?: AuthedUser;
}

export function authRequired(
  req: AuthRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const h = req.headers.authorization || "";
    const [, token] = h.split(" ");
    if (!token) return res.status(401).json({ error: "Missing token" });
    const decoded = jwt.verify(token, JWT_SECRET) as AuthedUser;
    req.user = decoded;
    next();
  } catch (e: any) {
    return res.status(401).json({ error: "Invalid or expired token" });
  }
}
