/* ==========================================================================
 *  NETROKONA COLLECTORATE SCHOOL — ULTIMATE PREMIUM SAAS-LEVEL ENTERPRISE SERVER
 *  ==========================================================================
 *  File: src/index.ts
 *  Architecture: Express + Better Auth + MongoDB + Vercel Serverless
 *  Version: 8.0.2 "Aurum Prime X"
 *  Institution: Netrokona Collectorate School (EIIN 138346 · est. 2016)
 *  Language: 100% English
 *  Animation Suite: 25 distinct keyframe + interaction animations
 *  Quality: strict validation, RBAC, audit logs, rate limits, responsive UI
 *  ==========================================================================
 */

import "dotenv/config";
import express, { Request, Response, NextFunction, RequestHandler } from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import rateLimit from "express-rate-limit";
import multer from "multer";
import { MongoClient, ObjectId, Db, Collection, Document, Filter } from "mongodb";
import { betterAuth } from "better-auth";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import { toNodeHandler, fromNodeHeaders } from "better-auth/node";
import { randomUUID } from "node:crypto";

/* ==========================================================================
 * SECTION 1: ENVIRONMENT CONFIGURATION
 * ========================================================================== */

const PORT = Number(process.env.PORT || 5000);
const IS_VERCEL = !!process.env.VERCEL;
const IS_PRODUCTION = process.env.NODE_ENV === "production" || IS_VERCEL;
const RUNTIME_ENVIRONMENT = IS_PRODUCTION ? "production" : "development";

function normalizePublicUrl(value: string | undefined, productionFallback: string, localFallback: string): string {
  const candidate = value?.trim().replace(/\/$/, "");
  if (!candidate) return IS_VERCEL ? productionFallback : localFallback;
  if (IS_VERCEL && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(candidate)) {
    return productionFallback;
  }
  return candidate;
}

function normalizeMongoUri(value: string | undefined): string | undefined {
  const candidate = value?.trim();
  if (!candidate) return undefined;
  const srvIndex = candidate.lastIndexOf("mongodb+srv://");
  if (srvIndex > 0) return candidate.slice(srvIndex);
  const standardIndex = candidate.lastIndexOf("mongodb://");
  if (standardIndex > 0) return candidate.slice(standardIndex);
  return candidate;
}

const CLIENT_URL = normalizePublicUrl(
  process.env.CLIENT_URL,
  "https://netrokona-collectorate-school.vercel.app",
  "http://localhost:3000",
);
// Production auth is accessed through the school website origin via Vercel
// rewrites. Better Auth must use that same origin for OAuth callbacks and
// state cookies; using the backend domain causes state_mismatch.
const BETTER_AUTH_URL = IS_VERCEL
  ? CLIENT_URL
  : normalizePublicUrl(
      process.env.BETTER_AUTH_URL,
      CLIENT_URL,
      `http://localhost:${PORT}`,
    );

const MONGODB_URI = normalizeMongoUri(process.env.MONGODB_URI);
const DB_NAME = process.env.DB_NAME;

const IMGBB_API_KEY = process.env.IMGBB_API_KEY?.trim();
const RESEND_API_KEY = process.env.RESEND_API_KEY?.trim();
const EMAIL_FROM = process.env.EMAIL_FROM?.trim();

const ADMIN_NAME = process.env.ADMIN_NAME || "Netrokona Collectorate Administrator";
const ADMIN_EMAIL = process.env.ADMIN_EMAIL?.trim().toLowerCase();
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
const BETTER_AUTH_SECRET = process.env.BETTER_AUTH_SECRET?.trim();

/* ---------- VERIFIED SCHOOL BRANDING ---------- */
const SCHOOL_NAME = process.env.SCHOOL_NAME || "Netrokona Collectorate School";
const SCHOOL_SHORT = process.env.SCHOOL_SHORT || "Netrokona Collectorate";
const SCHOOL_TAGLINE = process.env.SCHOOL_TAGLINE || "The Only Secondary School Run by Netrokona District Administration";
const SCHOOL_MOTTO = process.env.SCHOOL_MOTTO || "Knowledge · Discipline · Service";
const SCHOOL_EIIN = process.env.SCHOOL_EIIN || "138346";
const SCHOOL_ADDRESS = process.env.SCHOOL_ADDRESS || "Old Collectorate Premises, Moktarpur, Netrokona Sadar (Ward No. 07), Netrokona 2400, Mymensingh Division, Bangladesh";
const SCHOOL_PHONE = process.env.SCHOOL_PHONE || "+880 1793-716822";
const SCHOOL_EMAIL = process.env.SCHOOL_EMAIL || "netrakonacollectorate2016@gmail.com";
const SCHOOL_ESTABLISHED = process.env.SCHOOL_ESTABLISHED || "2016";
const SCHOOL_FACEBOOK = process.env.SCHOOL_FACEBOOK || "https://www.facebook.com/p/Netrakona-Collectorate-School-100063856718814/";

const STATS = {
  students: 600,
  teachers: 19,
  classrooms: 14,
  landDecimals: 84.5,
  playgroundDecimals: 40.5,
  floorSpaceSqFt: 15000,
  years: Math.max(1, new Date().getFullYear() - Number(SCHOOL_ESTABLISHED)),
};


// Official school branding supplied by the project owner.
const LOGO_URL = "https://i.ibb.co.com/DBVgsGm/LOGO-2.jpg";

const HERO_SLIDES = [
  "https://i.ibb.co.com/HpqZbmx7/Whats-App-Image-2026-12-03-at-21-18-09.jpg",
  "https://i.ibb.co.com/DH1WDMGb/netrokona-collectorate-school-photo-1.jpg",
  "https://i.ibb.co.com/7xsgCQCG/netrokona-collectorate-school-photo-3.jpg",
];

const API_VERSION = "8.0.2";
const API_CODENAME = "Aurum Prime X";


/* ==========================================================================
 * SECTION 2: FATAL ENVIRONMENT VALIDATION
 * ========================================================================== */

if (!MONGODB_URI) throw new Error("FATAL: MONGODB_URI is missing.");
if (!DB_NAME) throw new Error("FATAL: DB_NAME is missing.");
if (!BETTER_AUTH_SECRET || BETTER_AUTH_SECRET.length < 32) {
  throw new Error("FATAL: BETTER_AUTH_SECRET must be at least 32 characters.");
}

/* ==========================================================================
 * SECTION 3: TYPE DEFINITIONS
 * ========================================================================== */

interface BaseDoc extends Document { _id?: ObjectId; createdAt: Date; updatedAt?: Date; }
interface UserDoc extends BaseDoc { id: string; email: string; emailVerified: boolean; name: string; image?: string | null; role: "admin" | "member"; phone?: string; address?: string; }
interface NoticeDoc extends BaseDoc { title: string; content: string; category: string; featured: boolean; authorId: string; authorName: string; }
interface ArticleDoc extends BaseDoc { title: string; slug: string; excerpt: string; content: string; coverImage: string | null; category: string; authorId: string; authorName: string; views: number; published: boolean; }
interface TeacherDoc extends BaseDoc { name: string; role: "principal" | "vice-principal" | "teacher"; designation: string; subject: string; image: string | null; bio: string; email: string; phone: string; qualification: string; experience: string; facebook: string; address: string; order: number; }
interface GoverningBodyDoc extends BaseDoc { name: string; position: string; image: string | null; isChairman: boolean; order: number; message?: string; phone?: string; email?: string; }
interface ContactDoc extends BaseDoc { name: string; email: string; phone: string; subject: string; message: string; status: "new" | "read" | "replied" | "archived"; }
interface AdmissionDoc extends BaseDoc { studentName: string; fatherName: string; motherName: string; birthDate: string; bloodGroup: string; classApplyingFor: string; previousClass: string; phone: string; email: string; currentAddress: string; permanentAddress: string; birthCertificateImage?: string; previousSchoolCertificateImage?: string; passportPhotosImage?: string; parentNidImage?: string; status: "pending" | "approved" | "rejected"; trackingId?: string; shift?: string; session?: string; department?: string; guardianName?: string; guardianPhone?: string; eventId?: string; medium?: string; level?: string; gender?: string; religion?: string; nationality?: string; maritalStatus?: string; birthCertificateNumber?: string; profileImage?: string; fatherPhone?: string; fatherNid?: string; fatherImage?: string; motherPhone?: string; motherNid?: string; motherImage?: string; guardianType?: string; guardianRelation?: string; presentDivision?: string; presentDistrict?: string; presentUpazila?: string; presentPostOffice?: string; presentAddress?: string; permanentDivision?: string; permanentDistrict?: string; permanentUpazila?: string; permanentPostOffice?: string; permanentAddressDetail?: string; fatherOccupation?: string; parentLandAmount?: number; guardianYearlyIncome?: number; studentCategory?: string; quota?: string; paymentStatus?: "unpaid" | "pending" | "paid" | "waived"; applicationFee?: number; }
interface NotificationDoc extends BaseDoc { title: string; message: string; type: "info" | "success" | "warning" | "error"; read: boolean; readAt?: Date; }
interface SettingsDoc extends BaseDoc { _id: any; siteName: string; tagline: string; address: string; phone: string; email: string; facebook: string; youtube: string; twitter: string; instagram: string; }
interface GalleryDoc extends BaseDoc { title: string; image: string | null; caption: string; category: string; }
interface EventDoc extends BaseDoc { title: string; date: string; time: string; location: string; description: string; image: string | null; category: string; }
interface AchievementDoc extends BaseDoc { title: string; description: string; year: string; image: string | null; category: string; }
interface ActivityDoc extends BaseDoc { action: string; entity: string; entityId: string | null; details: Record<string, any>; actorId: string | null; actorName: string; actorEmail: string | null; ip: string | null; userAgent: string | null; }

/* ==========================================================================
 * SECTION 4: LAZY DATABASE CONNECTION
 * ========================================================================== */

let mongoClient: MongoClient | null = null;
let database: Db | null = null;
let connectionPromise: Promise<Db> | null = null;

async function getDB(): Promise<Db> {
  if (database) return database;
  if (connectionPromise) return connectionPromise;
  connectionPromise = (async () => {
    const client = new MongoClient(MONGODB_URI!, {
      maxPoolSize: IS_VERCEL ? 10 : 25, minPoolSize: IS_VERCEL ? 0 : 5,
      serverSelectionTimeoutMS: 10000, connectTimeoutMS: 10000, retryWrites: true,
    });
    await client.connect();
    mongoClient = client;
    database = client.db(DB_NAME);
    await ensureIndexes(database).catch((error) => console.warn("Index setup skipped:", (error as Error).message));
    console.log(`✅ MongoDB connected → ${DB_NAME}`);
    return database;
  })();
  try { return await connectionPromise; }
  catch (err) { connectionPromise = null; console.error("❌ MongoDB connection failed:", (err as Error).message); throw err; }
}

async function ensureIndexes(db: Db): Promise<void> {
  await Promise.allSettled([
    db.collection("user").createIndex({ email: 1 }, { unique: true }),
    db.collection("notices").createIndex({ featured: -1, createdAt: -1 }),
    db.collection("articles").createIndex({ slug: 1 }, { unique: true, sparse: true }),
    db.collection("articles").createIndex({ published: 1, createdAt: -1 }),
    db.collection("teachers").createIndex({ role: 1, order: 1 }),
    db.collection("governingBody").createIndex({ isChairman: -1, order: 1 }),
    db.collection("gallery").createIndex({ createdAt: -1 }),
    db.collection("events").createIndex({ date: 1 }),
    db.collection("contacts").createIndex({ status: 1, createdAt: -1 }),
    db.collection("admissions").createIndex({ status: 1, createdAt: -1 }),
    db.collection("notifications").createIndex({ read: 1, createdAt: -1 }),
    db.collection("activityLog").createIndex({ createdAt: -1 }),
    db.collection("admissions").createIndex({ trackingId: 1 }, { unique: true, sparse: true }),
    db.collection("emsStudents").createIndex({ session: 1, className: 1, section: 1, roll: 1 }),
    db.collection("emsStudents").createIndex({ name: 1 }),
    db.collection("emsAcademicUnits").createIndex({ type: 1, name: 1 }),
    db.collection("emsAttendance").createIndex({ date: 1, className: 1, section: 1, studentId: 1 }, { unique: true }),
    db.collection("emsResults").createIndex({ session: 1, className: 1, section: 1, examName: 1, roll: 1 }),
    db.collection("emsServiceApplications").createIndex({ status: 1, createdAt: -1 }),
    db.collection("emsAdmissionEvents").createIndex({ active: 1, endDate: 1 }),
    db.collection("emsStudents").createIndex({ studentId: 1 }, { unique: true, sparse: true }),
    db.collection("emsRoutine").createIndex({ active: 1, className: 1, section: 1, day: 1, order: 1 }),
    db.collection("emsSyllabus").createIndex({ active: 1, className: 1, subject: 1, order: 1 }),
  ]);
}

/* ==========================================================================
 * SECTION 5: LAZY COLLECTION ACCESSORS
 * ========================================================================== */

const usersCol = () => getDB().then((d) => d.collection<UserDoc>("user"));
const noticesCol = () => getDB().then((d) => d.collection<NoticeDoc>("notices"));
const articlesCol = () => getDB().then((d) => d.collection<ArticleDoc>("articles"));
const teachersCol = () => getDB().then((d) => d.collection<TeacherDoc>("teachers"));
const governingCol = () => getDB().then((d) => d.collection<GoverningBodyDoc>("governingBody"));
const contactsCol = () => getDB().then((d) => d.collection<ContactDoc>("contacts"));
const admissionsCol = () => getDB().then((d) => d.collection<AdmissionDoc>("admissions"));
const notificationsCol = () => getDB().then((d) => d.collection<NotificationDoc>("notifications"));
const settingsCol = () => getDB().then((d) => d.collection<SettingsDoc>("settings"));
const galleryCol = () => getDB().then((d) => d.collection<GalleryDoc>("gallery"));
const eventsCol = () => getDB().then((d) => d.collection<EventDoc>("events"));
const achievementsCol = () => getDB().then((d) => d.collection<AchievementDoc>("achievements"));
const reviewsCol = () => getDB().then((d) => d.collection<any>("reviews"));
const emsStudentsCol = () => getDB().then((d) => d.collection<any>("emsStudents"));
const emsUnitsCol = () => getDB().then((d) => d.collection<any>("emsAcademicUnits"));
const emsAttendanceCol = () => getDB().then((d) => d.collection<any>("emsAttendance"));
const emsResultsCol = () => getDB().then((d) => d.collection<any>("emsResults"));
const emsServicesCol = () => getDB().then((d) => d.collection<any>("emsServiceApplications"));
const emsAdmissionEventsCol = () => getDB().then((d) => d.collection<any>("emsAdmissionEvents"));
const emsRoutineCol = () => getDB().then((d) => d.collection<any>("emsRoutine"));
const emsSyllabusCol = () => getDB().then((d) => d.collection<any>("emsSyllabus"));
const activityCol = () => getDB().then((d) => d.collection<ActivityDoc>("activityLog"));

/* ==========================================================================
 * SECTION 6: ERROR ARCHITECTURE
 * ========================================================================== */

class AppError extends Error {
  statusCode: number;
  isOperational: boolean;
  constructor(message: string, statusCode: number) {
    super(message); this.statusCode = statusCode; this.isOperational = true;
    Error.captureStackTrace(this, this.constructor);
  }
}

const catchAsync = (fn: (req: Request, res: Response, next: NextFunction) => Promise<any>): RequestHandler =>
  (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

/* ==========================================================================
 * SECTION 7: RESPONSE HELPERS & UTILITIES
 * ========================================================================== */

const ok = (res: Response, data: any, status = 200) => res.status(status).json({ success: true, data });
const msg = (res: Response, message: string, status = 200) => res.status(status).json({ success: true, message });
const fail = (res: Response, message: string, status = 400) => res.status(status).json({ success: false, message });
const paginated = (res: Response, items: any[], page: number, limit: number, total: number) =>
  res.status(200).json({ success: true, data: { items, pagination: { page, limit, total, totalPages: Math.ceil(total / limit), hasNext: page * limit < total, hasPrev: page > 1 } } });

const parseId = (id: string): ObjectId => { try { return new ObjectId(id); } catch { throw new AppError("Invalid ID format. Must be 24-char hex.", 400); } };
const validateRequired = (body: any, fields: string[]): void => {
  if (!body) throw new AppError("Request body is empty", 400);
  const missing = fields.filter((f) => { const v = body[f]; return v === undefined || v === null || (typeof v === "string" && !v.trim()); });
  if (missing.length > 0) throw new AppError(`Missing required fields: ${missing.join(", ")}`, 400);
};
const cleanString = (value: any, fallback: string = ""): string => {
  if (typeof value === "string") return value.trim();
  if (value === null || value === undefined) return fallback;
  return String(value).trim();
};
const escapeRegex=(v:string)=>v.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
const sanitizeInput = (input: string): string =>
  input.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "")
    .replace(/<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi, "")
    .replace(/javascript:/gi, "").replace(/on\w+=/gi, "");
const escapeHtml = (value: string): string =>
  value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" } as any)[char] || char);
const slugify = (text: string): string =>
  text.toLowerCase().trim().replace(/[^a-z0-9\s-]/g, "").replace(/\s+/g, "-").replace(/-+/g, "-").substring(0, 100);
const truncate = (text: string, maxLen: number = 150): string => text.length > maxLen ? text.substring(0, maxLen) + "..." : text;
const getPagination = (pageStr?: string, limitStr?: string) => {
  const page = Math.max(1, parseInt(pageStr || "1", 10) || 1);
  const limit = Math.min(500, Math.max(1, parseInt(limitStr || "20", 10) || 20));
  return { page, limit, skip: (page - 1) * limit };
};
const generateRequestId = (): string => randomUUID();

const isRecord = (value: unknown): value is Record<string, any> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const assertBody = (body: unknown): Record<string, any> => {
  if (!isRecord(body)) throw new AppError("Request body must be a JSON object.", 400);
  return body;
};
const boundedString = (value: unknown, field: string, maxLength: number, fallback = ""): string => {
  const cleaned = sanitizeInput(cleanString(value, fallback));
  if (cleaned.length > maxLength) throw new AppError(`${field} must be ${maxLength} characters or fewer.`, 400);
  return cleaned;
};
const optionalEmail = (value: unknown, field = "Email"): string => {
  const email = cleanString(value).toLowerCase();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new AppError(`${field} is invalid.`, 400);
  return email;
};
const optionalUrl = (value: unknown, field = "URL"): string | null => {
  const raw = cleanString(value);
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (!["https:", "http:"].includes(parsed.protocol)) throw new Error("protocol");
    return parsed.toString();
  } catch { throw new AppError(`${field} must be a valid http or https URL.`, 400); }
};
const enumValue = <T extends string>(value: unknown, allowed: readonly T[], fallback: T, field: string): T => {
  const cleaned = cleanString(value, fallback) as T;
  if (!allowed.includes(cleaned)) throw new AppError(`${field} is invalid.`, 400);
  return cleaned;
};
const booleanValue = (value: unknown): boolean => value === true || value === "true" || value === 1 || value === "1";
const numberValue = (value: unknown, fallback: number, min = -100000, max = 100000): number => {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
};
const queryString = (value: unknown, maxLength = 120): string => cleanString(Array.isArray(value) ? value[0] : value).slice(0, maxLength);
const assertDeleted = (deletedCount: number, label: string): void => {
  if (deletedCount === 0) throw new AppError(`${label} not found`, 404);
};
async function uniqueArticleSlug(col: Collection<ArticleDoc>, title: string, excludeId?: ObjectId): Promise<string> {
  const base = slugify(title) || "article";
  let candidate = base;
  let suffix = 2;
  while (await col.findOne({ slug: candidate, ...(excludeId ? { _id: { $ne: excludeId } } : {}) })) {
    candidate = `${base}-${suffix++}`;
  }
  return candidate;
}

/* ==========================================================================
 * SECTION 8: ACTIVITY LOGGING & NOTIFICATIONS
 * ========================================================================== */

async function logActivity(req: Request, action: string, entity: string, entityId?: string, details?: any): Promise<void> {
  try {
    const col = await activityCol();
    await col.insertOne({
      action, entity, entityId: entityId || null, details: details || {},
      actorId: req.user?.id || null, actorName: req.user?.name || "System",
      actorEmail: req.user?.email || null, ip: req.ip || null,
      userAgent: req.headers["user-agent"] || null, createdAt: new Date(),
    });
  } catch (e) { console.error("⚠️ Activity log failed:", (e as Error).message); }
}

async function createNotification(title: string, message: string, type: "info" | "success" | "warning" | "error" = "info"): Promise<void> {
  try {
    const col = await notificationsCol();
    await col.insertOne({ title, message, type, read: false, createdAt: new Date() });
  } catch (e) { console.error("⚠️ Notification failed:", (e as Error).message); }
}

/* ==========================================================================
 * SECTION 9: EMAIL TEMPLATES (premium branded)
 * ========================================================================== */

async function sendVerificationEmail(user: { name?: string | null; email: string }, url: string): Promise<void> {
  const safeName = escapeHtml(user.name || "there");
  const safeUrl = escapeHtml(url);

  if (RESEND_API_KEY && EMAIL_FROM) {
    try {
      await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: EMAIL_FROM, to: [user.email],
          subject: `Verify your ${SCHOOL_NAME} account`,
          html: `
            <div style="font-family:'Manrope',sans-serif;max-width:560px;margin:0 auto;background:#FAF8F5;border-radius:20px;overflow:hidden;border:1px solid #E8E6E1">
              <div style="background:linear-gradient(135deg,#0A1628 0%,#0E7C66 100%);padding:44px 32px;text-align:center;position:relative">
                <div style="position:absolute;top:0;left:0;right:0;height:3px;background:linear-gradient(90deg,#C9A227,#0E7C66,#C9A227)"></div>
                <img src="${LOGO_URL}" alt="${SCHOOL_SHORT}" style="width:68px;height:68px;border-radius:18px;margin-bottom:18px;border:2px solid rgba(255,255,255,0.25);box-shadow:0 12px 24px rgba(0,0,0,0.25)">
                <h1 style="color:#fff;font-size:22px;margin:0;font-weight:700;letter-spacing:-0.3px;font-family:'Fraunces',serif">${SCHOOL_NAME}</h1>
                <p style="color:rgba(255,255,255,0.7);font-size:11px;margin:8px 0 0;letter-spacing:2.4px;text-transform:uppercase;font-weight:700">EIIN ${SCHOOL_EIIN} · Established ${SCHOOL_ESTABLISHED}</p>
              </div>
              <div style="padding:40px 32px">
                <h2 style="color:#0A1628;font-size:20px;margin:0 0 16px;font-weight:700;font-family:'Fraunces',serif">Verify your email address</h2>
                <p style="color:#4A5568;font-size:15px;line-height:1.65;margin:0 0 8px">Hello <strong>${safeName}</strong>,</p>
                <p style="color:#4A5568;font-size:15px;line-height:1.65;margin:0 0 28px">Thank you for registering with ${SCHOOL_NAME}. Please confirm your email to activate your account.</p>
                <div style="text-align:center;margin:32px 0">
                  <a href="${safeUrl}" style="display:inline-block;padding:15px 38px;background:linear-gradient(135deg,#0E7C66,#0A1628);color:#fff;text-decoration:none;border-radius:12px;font-weight:600;font-size:15px;box-shadow:0 12px 24px rgba(14,124,102,0.35)">Verify Email →</a>
                </div>
                <p style="color:#8892A0;font-size:12px;line-height:1.6;margin:0;text-align:center">If the button doesn't work, copy this URL:<br><span style="word-break:break-all;color:#0E7C66;font-family:monospace">${safeUrl}</span></p>
              </div>
              <div style="background:#0A1628;padding:26px 32px;text-align:center">
                <p style="color:rgba(255,255,255,0.55);font-size:12px;margin:0 0 4px">© ${new Date().getFullYear()} ${SCHOOL_NAME}</p>
                <p style="color:rgba(255,255,255,0.35);font-size:11px;margin:0">${SCHOOL_ADDRESS}</p>
              </div>
            </div>`,
        }),
      });
    } catch (e) { console.error("Email send error:", e); }
  } else if (!IS_PRODUCTION) {
    console.warn("⚠️ Dev verify URL:\n", url);
  }
}

/* ==========================================================================
 * SECTION 10: BETTER AUTH FACTORY & ADMIN SEEDER
 * ========================================================================== */

type AuthInstance = ReturnType<typeof betterAuth<any>>;
let authInstance: AuthInstance | null = null;
let authPromise: Promise<AuthInstance> | null = null;
let seedingAdminAccount = false;

async function ensureAdminAccount(auth: AuthInstance) {
  if (!ADMIN_EMAIL || !ADMIN_PASSWORD) { console.log("ℹ️ ADMIN_EMAIL or ADMIN_PASSWORD not set. Skipping admin seed."); return; }
  try {
    const db = await getDB();
    const existingUser = await db.collection("user").findOne({ email: ADMIN_EMAIL });
    if (!existingUser) {
      console.log(`⏳ Admin account not found. Creating for ${ADMIN_EMAIL}...`);
      seedingAdminAccount = true;
      try {
        await auth.api.signUpEmail({ body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD, name: ADMIN_NAME } });
      } finally {
        seedingAdminAccount = false;
      }
      console.log(`✅ Admin account created successfully with email/password.`);
    } else {
      console.log(`✅ Admin account already exists. Skipping creation.`);
    }
  } catch (err: any) { console.error("❌ Failed to ensure admin account:", err.message); }
}

function getAuth(): Promise<AuthInstance> {
  if (authInstance) return Promise.resolve(authInstance);
  if (!authPromise) {
    authPromise = getDB().then((db) => {
      const instance = betterAuth({
        secret: BETTER_AUTH_SECRET!, baseURL: BETTER_AUTH_URL, database: mongodbAdapter(db),
        trustedOrigins: [CLIENT_URL, "https://netrokona-collectorate-school.vercel.app", "http://localhost:3000", "http://127.0.0.1:3000"],
        emailAndPassword: { enabled: true, requireEmailVerification: false, minPasswordLength: 8, autoSignIn: true },
        emailVerification: { sendOnSignUp: true, sendOnSignIn: true, autoSignInAfterVerification: true, expiresIn: 3600, sendVerificationEmail: async ({ user, url }) => await sendVerificationEmail(user, url) },
        ...(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET ? {
          socialProviders: { google: { clientId: process.env.GOOGLE_CLIENT_ID, clientSecret: process.env.GOOGLE_CLIENT_SECRET, prompt: "select_account" as const } },
        } : {}),
        account: { storeStateStrategy: "database", accountLinking: { enabled: true, trustedProviders: ["google"] } },
        logger: { disabled: false },
        user: { additionalFields: {
          role: { type: "string", defaultValue: "member", input: false },
          phone: { type: "string", required: false, defaultValue: "", input: true },
          address: { type: "string", required: false, defaultValue: "", input: true },
        } },
        session: { expiresIn: 60 * 60 * 24 * 7, updateAge: 60 * 60 * 24 },
        advanced: { defaultCookieAttributes: { sameSite: "lax", secure: IS_PRODUCTION, httpOnly: true, path: "/" } },
        databaseHooks: {
          user: { create: { after: async (user: any) => {
            try {
              const db = await getDB();
              const isAdminEmail = seedingAdminAccount && ADMIN_EMAIL && user.email === ADMIN_EMAIL;
              await db.collection("user").updateOne({ email: user.email }, { $set: { role: isAdminEmail ? "admin" : "member", emailVerified: true } });
              if (isAdminEmail) console.log(`👑 Auto-promoted and verified admin: ${user.email}`);
              else console.log(`✅ Auto-verified new user: ${user.email}`);
            } catch (e) { console.error("Auto-verify failed:", e); }
          } } },
        },
      });
      authInstance = instance;
      console.log("✅ Better Auth instance created");
      ensureAdminAccount(instance).catch(console.error);
      return instance;
    }).catch((err) => {
      authPromise = null;
      console.error("❌ Better Auth creation failed:", err.message);
      throw err;
    });
  }
  return authPromise;
}

/* ==========================================================================
 * SECTION 11: EXPRESS APP & GLOBAL MIDDLEWARE
 * ========================================================================== */

const app = express();
if (IS_PRODUCTION) app.set("trust proxy", 1);
app.disable("x-powered-by");
app.use(helmet({
  crossOriginResourcePolicy: { policy: "cross-origin" },
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      baseUri: ["'self'"],
      frameAncestors: ["'none'"],
      imgSrc: ["'self'", "data:", "https:"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
      fontSrc: ["'self'", "https://fonts.gstatic.com", "data:"],
      scriptSrc: ["'self'", "'unsafe-inline'"],
      connectSrc: ["'self'"],
    },
  },
}));

const allowedOrigins = new Set([CLIENT_URL, "https://netrokona-collectorate-school.vercel.app", "http://localhost:3000", "http://127.0.0.1:3000"]);

app.use(cors({
  origin: (origin, cb) => {
    if (!origin || allowedOrigins.has(origin)) return cb(null, true);
    console.warn(`[CORS Blocked] Origin: ${origin}`);
    return cb(new AppError(`Blocked by CORS: ${origin}`, 403));
  },
  credentials: true,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With"],
  optionsSuccessStatus: 204,
}));

app.use(morgan(IS_PRODUCTION ? "combined" : "dev"));

app.use((req, res, next) => {
  (req as any).requestId = generateRequestId();
  res.setHeader("X-Request-ID", (req as any).requestId);
  res.setHeader("X-API-Version", API_VERSION);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  const publicCachePaths = ["/api/home", "/api/teachers", "/api/notices", "/api/articles", "/api/events", "/api/achievements", "/api/gallery", "/api/governing-body"];
  if (req.method === "GET" && publicCachePaths.some((path) => req.path === path)) {
    res.setHeader("Cache-Control", "public, s-maxage=30, stale-while-revalidate=300");
  } else if (req.path.startsWith("/api")) {
    res.setHeader("Cache-Control", "no-store");
  }
  next();
});

app.use("/api", rateLimit({ windowMs: 15 * 60 * 1000, max: 2000, standardHeaders: true, legacyHeaders: false, message: { success: false, message: "Too many requests" } }));

const publicResponseCache = new Map<string, { expiresAt: number; body: unknown }>();
app.use((req, res, next) => {
  const publicPaths = ["/api/home", "/api/teachers", "/api/notices", "/api/articles", "/api/events", "/api/achievements", "/api/gallery", "/api/governing-body"];
  const cacheable = req.method === "GET" && publicPaths.some((path) => req.path === path || req.path.startsWith(`${path}/`));
  if (!cacheable) return next();
  const key = req.originalUrl;
  const cached = publicResponseCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return res.json(cached.body);
  const originalJson = res.json.bind(res);
  res.json = ((body: unknown) => {
    if (res.statusCode === 200) publicResponseCache.set(key, { expiresAt: Date.now() + 30_000, body });
    return originalJson(body);
  }) as typeof res.json;
  return next();
});

app.all("/api/auth/*", (req, res, next) => {
  getAuth().then((auth) => toNodeHandler(auth)(req, res)).catch(next);
});

app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: true, limit: "2mb", parameterLimit: 200 }));

/* ==========================================================================
 * SECTION 12: FILE UPLOAD
 * ========================================================================== */

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 10 },
  fileFilter: (_req, file, cb) => {
    if (["image/jpeg", "image/png", "image/webp"].includes(file.mimetype)) return cb(null, true);
    cb(new AppError("Unsupported image type. Use JPG, PNG, or WebP.", 415));
  },
});

/* ==========================================================================
 * SECTION 13: SESSION MIDDLEWARE & AUTH GUARDS
 * ========================================================================== */

declare global {
  namespace Express {
    interface Request { user?: any; session?: any; requestId?: string; }
  }
}

app.use("/api", catchAsync(async (req, _res, next) => {
  if (!req.headers.cookie && !req.headers.authorization) return next();
  try {
    const auth = await getAuth();
    const session = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
    if (session) { req.user = session.user; req.session = session.session; }
  } catch (e) { if (!IS_PRODUCTION) console.warn("⚠️ Session lookup failed:", (e as Error).message); }
  next();
}));

const requireAuth = (req: Request, res: Response, next: NextFunction) => {
  if (!req.user) return next(new AppError("Authentication required. Please log in.", 401));
  next();
};

const requireAdmin = catchAsync(async (req: Request, res: Response, next: NextFunction) => {
  if (!req.user) return next(new AppError("Authentication required.", 401));
  const col = await usersCol();
  const dbUser = await col.findOne({ email: req.user.email });
  if (!dbUser || dbUser.role !== "admin") return next(new AppError("Admin access required.", 403));
  req.user.role = "admin";
  next();
});

/* ==========================================================================
 * SECTION 14: PREMIUM DESIGN SYSTEM v7.0 "AURUM PRIME"
 * ==========================================================================
 *  25 animations. All respect prefers-reduced-motion.
 * ========================================================================== */

const PREMIUM_CSS = `
@import url('https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,300;9..144,400;9..144,500;9..144,600;9..144,700;9..144,800&family=Manrope:wght@300;400;500;600;700;800&family=JetBrains+Mono:wght@400;500;600&display=swap');

:root{
  --navy-950:#050B14;--navy-900:#0A1628;--navy-800:#112340;--navy-700:#1A3260;
  --emerald-600:#0E7C66;--emerald-500:#12947A;--emerald-400:#1FBC9B;
  --gold-600:#A98714;--gold-500:#C9A227;--gold-400:#DDB84A;--gold-300:#EED47F;
  --cream:#FAF8F5;--cream-soft:#F2EFE9;
  --ink-900:#0A1628;--ink-700:#3A4452;--ink-500:#6B7684;--ink-300:#A0A8B4;
  --line:#E8E6E1;--line-strong:#D4D0C8;
  --success:#0E7C66;--danger:#C73E3E;--warning:#C9A227;--info:#3A6EA5;

  --font-display:'Fraunces',Georgia,serif;
  --font-sans:'Manrope',-apple-system,BlinkMacSystemFont,sans-serif;
  --font-mono:'JetBrains Mono','SF Mono',monospace;

  --radius-sm:10px;--radius-md:16px;--radius-lg:24px;--radius-xl:32px;
  --shadow-sm:0 1px 2px rgba(10,22,40,0.05);
  --shadow-md:0 4px 12px rgba(10,22,40,0.08),0 2px 4px rgba(10,22,40,0.04);
  --shadow-lg:0 20px 40px -12px rgba(10,22,40,0.15),0 8px 16px -8px rgba(10,22,40,0.08);
  --shadow-xl:0 40px 80px -20px rgba(10,22,40,0.25),0 20px 40px -10px rgba(10,22,40,0.12);
  --shadow-gold:0 12px 32px -8px rgba(201,162,39,0.35);
  --shadow-emerald:0 12px 32px -8px rgba(14,124,102,0.35);

  --bg:var(--cream);--bg-soft:var(--cream-soft);
  --panel:rgba(255,255,255,0.72);--panel-solid:#FFFFFF;
  --panel-hover:rgba(255,255,255,0.92);
  --text:var(--ink-900);--text-soft:var(--ink-700);--text-muted:var(--ink-500);
  --border:var(--line);--border-strong:var(--line-strong);
  --accent:var(--emerald-600);--accent-soft:rgba(14,124,102,0.08);
  --highlight:var(--gold-500);

  --mx:50%;--my:50%;
}

.dark{
  --bg:#050B14;--bg-soft:#0A1628;
  --panel:rgba(255,255,255,0.04);--panel-solid:#0E1A2E;
  --panel-hover:rgba(255,255,255,0.08);
  --text:#F0EFEA;--text-soft:#C8CDD6;--text-muted:#8A93A0;
  --border:rgba(255,255,255,0.08);--border-strong:rgba(255,255,255,0.16);
  --accent:var(--emerald-400);--accent-soft:rgba(31,188,155,0.12);
  --highlight:var(--gold-400);
}

*{box-sizing:border-box;margin:0;padding:0}
html{scroll-behavior:smooth;-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale}
body{
  font-family:var(--font-sans);background:var(--bg);color:var(--text);
  min-height:100vh;display:flex;align-items:center;justify-content:center;
  padding:2rem;line-height:1.65;position:relative;overflow-x:hidden;
  transition:background-color .4s ease,color .4s ease;
}

/* [ANIM 1] Top progress bar */
.progress-bar{
  position:fixed;top:0;left:0;height:3px;
  background:linear-gradient(90deg,var(--emerald-500),var(--gold-500),var(--emerald-500));
  background-size:200% 100%;
  z-index:9999;
  animation:progressLoad 1.4s cubic-bezier(.16,1,.3,1) forwards,
            progressShimmer 2s linear infinite;
}
@keyframes progressLoad{0%{width:0}70%{width:85%}100%{width:100%;opacity:0}}
@keyframes progressShimmer{0%{background-position:0% 50%}100%{background-position:200% 50%}}

/* Grain texture overlay */
body::before{
  content:'';position:fixed;inset:0;
  background-image:url("data:image/svg+xml,%3Csvg viewBox='0 0 400 400' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='4' /%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='0.04'/%3E%3C/svg%3E");
  pointer-events:none;z-index:0;opacity:0.6;mix-blend-mode:multiply;
}
.dark body::before{opacity:0.3;mix-blend-mode:screen}

/* [ANIM 23] Cursor glow */
body::after{
  content:'';position:fixed;width:600px;height:600px;
  background:radial-gradient(circle,rgba(14,124,102,0.10),transparent 70%);
  border-radius:50%;pointer-events:none;z-index:0;
  left:var(--mx);top:var(--my);transform:translate(-50%,-50%);
  transition:opacity .4s ease;opacity:0;
}
.dark body::after{background:radial-gradient(circle,rgba(31,188,155,0.15),transparent 70%)}
body:hover::after{opacity:1}

/* [ANIM 5] Drifting background orbs */
.orb{position:fixed;border-radius:50%;filter:blur(120px);z-index:-1;pointer-events:none;will-change:transform}
.orb-1{background:radial-gradient(circle,var(--emerald-500),transparent 70%);width:700px;height:700px;top:-300px;left:-250px;opacity:0.35;animation:drift1 24s ease-in-out infinite alternate}
.orb-2{background:radial-gradient(circle,var(--gold-500),transparent 70%);width:600px;height:600px;bottom:-250px;right:-200px;opacity:0.28;animation:drift2 28s ease-in-out infinite alternate-reverse}
.orb-3{background:radial-gradient(circle,var(--navy-700),transparent 70%);width:500px;height:500px;top:50%;left:50%;opacity:0.15;transform:translate(-50%,-50%);animation:drift3 32s ease-in-out infinite alternate}
.dark .orb-1{opacity:0.25}.dark .orb-2{opacity:0.22}.dark .orb-3{opacity:0.2}

@keyframes drift1{0%{transform:translate(0,0) scale(1)}100%{transform:translate(80px,-60px) scale(1.15)}}
@keyframes drift2{0%{transform:translate(0,0) scale(1)}100%{transform:translate(-60px,50px) scale(1.1)}}
@keyframes drift3{0%{transform:translate(-50%,-50%) scale(1)}100%{transform:translate(-45%,-55%) scale(1.2)}}

/* Container */
.container{
  width:100%;max-width:1200px;background:var(--panel);
  border:1px solid var(--border);border-radius:var(--radius-xl);
  padding:4rem;backdrop-filter:blur(24px) saturate(180%);
  -webkit-backdrop-filter:blur(24px) saturate(180%);
  box-shadow:var(--shadow-xl);position:relative;overflow:hidden;z-index:1;
  animation:fadeUp .9s cubic-bezier(.16,1,.3,1);
}
.container::before{
  content:'';position:absolute;top:0;left:0;right:0;height:1px;
  background:linear-gradient(90deg,transparent,var(--gold-500),transparent);
  opacity:0.6;
}

@keyframes fadeUp{from{opacity:0;transform:translateY(30px)}to{opacity:1;transform:translateY(0)}}
@keyframes fadeIn{from{opacity:0}to{opacity:1}}
@keyframes slideInLeft{from{opacity:0;transform:translateX(-20px)}to{opacity:1;transform:translateX(0)}}
@keyframes slideInRight{from{opacity:0;transform:translateX(20px)}to{opacity:1;transform:translateX(0)}}

/* [ANIM 22] Scroll reveal */
[data-reveal]{opacity:0;transform:translateY(30px);transition:opacity .9s cubic-bezier(.16,1,.3,1),transform .9s cubic-bezier(.16,1,.3,1)}
[data-reveal].revealed{opacity:1;transform:translateY(0)}
[data-reveal][data-delay="1"]{transition-delay:.1s}
[data-reveal][data-delay="2"]{transition-delay:.2s}
[data-reveal][data-delay="3"]{transition-delay:.3s}

/* Header */
.header{
  display:flex;align-items:center;justify-content:space-between;
  margin-bottom:3rem;gap:1.5rem;flex-wrap:wrap;
  padding-bottom:2rem;border-bottom:1px solid var(--border);
  animation:slideInRight .8s cubic-bezier(.16,1,.3,1) .2s backwards;
}
.header-left{display:flex;align-items:center;gap:1.25rem;min-width:0;flex:1}
.logo{
  width:80px;height:80px;border-radius:20px;
  border:2px solid var(--border-strong);
  box-shadow:var(--shadow-md),0 0 0 4px var(--accent-soft);
  object-fit:cover;flex-shrink:0;
  transition:transform .4s cubic-bezier(.34,1.56,.64,1),box-shadow .3s ease;
}
.logo:hover{transform:scale(1.08) rotate(-3deg);box-shadow:var(--shadow-lg),0 0 0 6px var(--accent-soft)}
.header-text{min-width:0}
.header-text h1{
  font-family:var(--font-display);font-size:1.9rem;font-weight:700;
  letter-spacing:-0.02em;line-height:1.15;margin-bottom:0.4rem;
  background:linear-gradient(135deg,var(--text) 0%,var(--accent) 100%);
  -webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;
}
.header-text p{
  font-size:0.72rem;color:var(--text-muted);font-weight:700;
  letter-spacing:2.4px;text-transform:uppercase;
  display:flex;align-items:center;gap:8px;
}
.header-text p::before{content:'';width:26px;height:1.5px;background:var(--gold-500);animation:underlineDraw .8s ease .5s backwards}
@keyframes underlineDraw{from{width:0}to{width:26px}}

.theme-toggle{
  --toggle-width:176px;
  position:relative;isolation:isolate;overflow:hidden;
  width:var(--toggle-width);min-height:58px;padding:6px;
  display:grid;grid-template-columns:1fr 1fr;align-items:center;
  border:1px solid color-mix(in srgb,var(--gold-500) 42%,var(--border-strong));
  border-radius:999px;cursor:pointer;color:var(--text);
  background:
    linear-gradient(135deg,rgba(255,255,255,.82),rgba(250,248,245,.48)),
    linear-gradient(90deg,rgba(201,162,39,.16),rgba(14,124,102,.14));
  box-shadow:
    inset 0 1px 0 rgba(255,255,255,.9),
    inset 0 -12px 24px rgba(10,22,40,.06),
    0 14px 34px -16px rgba(10,22,40,.42),
    0 0 0 4px rgba(201,162,39,.07);
  backdrop-filter:blur(18px) saturate(170%);
  -webkit-backdrop-filter:blur(18px) saturate(170%);
  font-family:var(--font-sans);
  transition:transform .35s cubic-bezier(.34,1.56,.64,1),box-shadow .35s ease,border-color .35s ease,background .5s ease;
}
.theme-toggle::before{
  content:'';position:absolute;inset:1px;border-radius:inherit;z-index:-2;
  background:linear-gradient(110deg,transparent 15%,rgba(255,255,255,.72) 42%,transparent 68%);
  transform:translateX(-120%);transition:transform .8s cubic-bezier(.16,1,.3,1);
}
.theme-toggle::after{
  content:'';position:absolute;inset:-40% -20%;z-index:-3;opacity:.55;
  background:conic-gradient(from 120deg,transparent,rgba(201,162,39,.28),transparent,rgba(31,188,155,.22),transparent);
  animation:toggleAura 7s linear infinite;
}
@keyframes toggleAura{to{transform:rotate(360deg)}}
.theme-toggle:hover{transform:translateY(-3px) scale(1.015);border-color:var(--gold-500);box-shadow:inset 0 1px 0 rgba(255,255,255,.95),0 20px 42px -18px rgba(10,22,40,.5),0 0 0 6px rgba(201,162,39,.1)}
.theme-toggle:hover::before{transform:translateX(120%)}
.theme-toggle:active{transform:translateY(-1px) scale(.985)}
.theme-toggle-thumb{
  position:absolute;z-index:0;top:6px;left:6px;width:calc(50% - 6px);height:calc(100% - 12px);
  border-radius:999px;
  background:linear-gradient(135deg,#FFF7D6 0%,var(--gold-400) 42%,var(--gold-500) 100%);
  box-shadow:inset 0 1px 0 rgba(255,255,255,.95),inset 0 -10px 18px rgba(169,135,20,.28),0 10px 24px -10px rgba(201,162,39,.85);
  transition:transform .55s cubic-bezier(.34,1.4,.64,1),background .5s ease,box-shadow .5s ease;
}
.dark .theme-toggle{
  color:#F4F1E8;border-color:rgba(221,184,74,.48);
  background:linear-gradient(135deg,rgba(17,35,64,.92),rgba(5,11,20,.78)),linear-gradient(90deg,rgba(201,162,39,.18),rgba(31,188,155,.16));
  box-shadow:inset 0 1px 0 rgba(255,255,255,.14),inset 0 -14px 28px rgba(0,0,0,.34),0 18px 42px -18px rgba(0,0,0,.78),0 0 0 4px rgba(31,188,155,.07);
}
.dark .theme-toggle-thumb{
  transform:translateX(100%);
  background:linear-gradient(135deg,#123B35 0%,var(--emerald-600) 48%,#0A2E3A 100%);
  box-shadow:inset 0 1px 0 rgba(255,255,255,.24),inset 0 -12px 20px rgba(0,0,0,.28),0 12px 28px -10px rgba(31,188,155,.72);
}
.theme-option{
  position:relative;z-index:1;display:flex;align-items:center;justify-content:center;gap:7px;
  min-height:44px;padding:0 10px;border-radius:999px;
  font-size:.76rem;font-weight:800;letter-spacing:.08em;text-transform:uppercase;
  color:var(--text-muted);transition:color .35s ease,transform .35s ease,text-shadow .35s ease;
  pointer-events:none;user-select:none;
}
.theme-option svg{width:17px;height:17px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;transition:transform .55s cubic-bezier(.34,1.56,.64,1)}
.theme-option-light{color:#3B2E05;text-shadow:0 1px 0 rgba(255,255,255,.55)}
.theme-option-light svg{transform:rotate(0deg) scale(1.08)}
.dark .theme-option-light{color:#8A93A0;text-shadow:none}
.dark .theme-option-light svg{transform:rotate(-90deg) scale(.92)}
.dark .theme-option-dark{color:#EFFFF9;text-shadow:0 0 16px rgba(31,188,155,.65)}
.dark .theme-option-dark svg{transform:rotate(360deg) scale(1.1)}
.theme-toggle-stars{position:absolute;inset:0;z-index:0;opacity:0;transition:opacity .5s ease;pointer-events:none}
.theme-toggle-stars i{position:absolute;width:3px;height:3px;border-radius:50%;background:#FFF3B0;box-shadow:0 0 8px #EED47F;animation:toggleStar 1.8s ease-in-out infinite alternate}
.theme-toggle-stars i:nth-child(1){left:18%;top:24%}.theme-toggle-stars i:nth-child(2){left:34%;top:68%;animation-delay:.35s}.theme-toggle-stars i:nth-child(3){left:58%;top:20%;animation-delay:.7s}.theme-toggle-stars i:nth-child(4){left:78%;top:64%;animation-delay:1s}.theme-toggle-stars i:nth-child(5){left:90%;top:30%;animation-delay:1.3s}
@keyframes toggleStar{from{opacity:.25;transform:scale(.65)}to{opacity:1;transform:scale(1.25)}}
.dark .theme-toggle-stars{opacity:1}
html.theme-transition body,html.theme-transition .container,html.theme-transition .card,html.theme-transition .list-item,html.theme-transition .header,html.theme-transition .footer,html.theme-transition .meta-strip,html.theme-transition .brand-row{transition:background-color .55s ease,color .55s ease,border-color .55s ease,box-shadow .55s ease !important}

.dot{
  width:10px;height:10px;background:var(--accent);border-radius:50%;
  box-shadow:0 0 0 0 var(--accent);
  animation:pulseRing 2s ease-out infinite;
}
.dot.danger{background:var(--danger);box-shadow:0 0 0 0 var(--danger);animation:pulseRingDanger 2s ease-out infinite}
.dot.success{background:var(--success)}
@keyframes pulseRing{0%{box-shadow:0 0 0 0 rgba(14,124,102,0.6)}70%{box-shadow:0 0 0 12px rgba(14,124,102,0)}100%{box-shadow:0 0 0 0 rgba(14,124,102,0)}}
@keyframes pulseRingDanger{0%{box-shadow:0 0 0 0 rgba(199,62,62,0.6)}70%{box-shadow:0 0 0 12px rgba(199,62,62,0)}100%{box-shadow:0 0 0 0 rgba(199,62,62,0)}}

.eyebrow{
  display:inline-block;font-size:0.72rem;font-weight:700;
  letter-spacing:2.5px;text-transform:uppercase;
  color:var(--gold-500);margin-bottom:1.25rem;
  position:relative;padding-left:2rem;
  animation:slideInLeft .7s cubic-bezier(.16,1,.3,1) .4s backwards;
}
.eyebrow::before{content:'';position:absolute;left:0;top:50%;transform:translateY(-50%);width:22px;height:1.5px;background:var(--gold-500)}

.hero-title{
  font-family:var(--font-display);
  font-size:clamp(2.4rem,5vw,4.2rem);
  font-weight:600;line-height:1.05;letter-spacing:-0.03em;
  margin-bottom:1.5rem;color:var(--text);
  animation:fadeUp .9s cubic-bezier(.16,1,.3,1) .35s backwards;
}
.highlight{
  background:linear-gradient(135deg,var(--gold-500) 0%,var(--emerald-500) 50%,var(--gold-500) 100%);
  background-size:200% 200%;
  -webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;
  font-style:italic;font-weight:500;
  animation:gradientShift 5s ease infinite;
}
@keyframes gradientShift{0%,100%{background-position:0% 50%}50%{background-position:100% 50%}}

.hero-desc{
  font-size:1.125rem;color:var(--text-soft);line-height:1.7;
  margin-bottom:2.5rem;max-width:700px;font-weight:400;
  animation:fadeUp .9s cubic-bezier(.16,1,.3,1) .45s backwards;
}

.section-title{
  font-family:var(--font-display);font-size:1.65rem;font-weight:600;
  margin:3.5rem 0 1.75rem;padding-bottom:1rem;
  border-bottom:1px solid var(--border);
  display:flex;align-items:center;gap:12px;letter-spacing:-0.02em;
  position:relative;
}
.section-title::after{
  content:'';position:absolute;bottom:-1px;left:0;
  width:0;height:2px;
  background:linear-gradient(90deg,var(--gold-500),var(--emerald-500));
  animation:underlineGrow 1.2s cubic-bezier(.16,1,.3,1) forwards;
}
@keyframes underlineGrow{to{width:80px}}
.section-title::before{
  content:'';width:4px;height:24px;
  background:linear-gradient(180deg,var(--gold-500),var(--emerald-500));
  border-radius:2px;
}

.grid{
  display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));
  gap:1.25rem;margin-bottom:2rem;
}

/* [ANIM 13] 3D card with tilt & shine */
.card{
  background:var(--panel);border:1px solid var(--border);
  padding:1.85rem 1.75rem;border-radius:var(--radius-md);
  position:relative;overflow:hidden;
  transition:transform .35s cubic-bezier(.16,1,.3,1),box-shadow .35s ease,border-color .35s ease,background .35s ease;
  backdrop-filter:blur(12px);
  transform-style:preserve-3d;
  will-change:transform;
  animation:scaleIn .7s cubic-bezier(.16,1,.3,1) backwards;
}
.card::before{
  content:'';position:absolute;top:0;left:0;right:0;height:2px;
  background:linear-gradient(90deg,var(--emerald-500),var(--gold-500));
  opacity:0;transition:opacity .35s ease;
}
.card::after{
  content:'';position:absolute;top:0;left:-100%;
  width:100%;height:100%;
  background:linear-gradient(90deg,transparent,rgba(255,255,255,0.4),transparent);
  transition:left .8s ease;
  pointer-events:none;
}
.card:hover{transform:translateY(-6px);border-color:var(--border-strong);box-shadow:var(--shadow-lg);background:var(--panel-hover)}
.card:hover::before{opacity:1}
.card:hover::after{left:100%}
.card:nth-child(1){animation-delay:.1s}
.card:nth-child(2){animation-delay:.15s}
.card:nth-child(3){animation-delay:.2s}
.card:nth-child(4){animation-delay:.25s}
.card:nth-child(5){animation-delay:.3s}
.card:nth-child(6){animation-delay:.35s}
@keyframes scaleIn{from{opacity:0;transform:scale(0.95)}to{opacity:1;transform:scale(1)}}

.card-label{
  font-size:0.72rem;color:var(--text-muted);
  font-weight:700;text-transform:uppercase;
  letter-spacing:1.8px;margin-bottom:14px;
  display:flex;align-items:center;gap:8px;
}
.card-label-icon{width:16px;height:16px;opacity:0.7;flex-shrink:0;transition:transform .3s ease}
.card:hover .card-label-icon{transform:scale(1.15) rotate(-5deg)}
.card-val{
  font-family:var(--font-display);font-size:1.9rem;font-weight:600;
  display:flex;align-items:baseline;gap:6px;
  letter-spacing:-0.02em;color:var(--text);line-height:1.15;
}
.card-val.accent{color:var(--accent)}
.card-val.gold{color:var(--gold-600)}
.dark .card-val.gold{color:var(--gold-400)}
.card-sub{font-size:0.82rem;color:var(--text-muted);margin-top:8px;font-weight:500}

.icon{width:18px;height:18px;stroke:currentColor;fill:none;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;flex-shrink:0;transition:transform .3s ease}
.card:hover .icon,.btn:hover .icon{transform:scale(1.15)}

/* [ANIM 14] Shimmer buttons */
.btn{
  text-decoration:none;padding:13px 26px;border-radius:12px;
  font-weight:600;font-size:0.92rem;
  display:inline-flex;align-items:center;gap:9px;
  border:none;cursor:pointer;
  transition:all .3s cubic-bezier(.16,1,.3,1);
  font-family:var(--font-sans);letter-spacing:0.01em;
  white-space:nowrap;position:relative;overflow:hidden;
}
.btn::before{
  content:'';position:absolute;top:0;left:-100%;
  width:100%;height:100%;
  background:linear-gradient(90deg,transparent,rgba(255,255,255,0.3),transparent);
  transition:left .6s ease;pointer-events:none;
}
.btn:hover::before{left:100%}
.btn-primary{background:linear-gradient(135deg,var(--emerald-600) 0%,var(--navy-900) 100%);color:#fff;box-shadow:var(--shadow-emerald)}
.btn-primary:hover{transform:translateY(-2px);box-shadow:0 16px 40px -10px rgba(14,124,102,0.5);filter:brightness(1.08)}
.btn-gold{background:linear-gradient(135deg,var(--gold-500) 0%,var(--gold-600) 100%);color:var(--navy-900);box-shadow:var(--shadow-gold);font-weight:700}
.btn-gold:hover{transform:translateY(-2px);box-shadow:0 16px 40px -10px rgba(201,162,39,0.55);filter:brightness(1.05)}
.btn-outline{background:transparent;border:1.5px solid var(--border-strong);color:var(--text)}
.btn-outline:hover{border-color:var(--accent);color:var(--accent);background:var(--accent-soft);transform:translateY(-2px)}
.btn:active{transform:translateY(0) scale(0.98)}

.actions{display:flex;gap:0.85rem;flex-wrap:wrap;margin-top:2rem;animation:fadeUp .9s cubic-bezier(.16,1,.3,1) .7s backwards}

.list{display:flex;flex-direction:column;gap:0.65rem;margin:1.5rem 0;max-height:60vh;overflow-y:auto;padding-right:8px}
.list::-webkit-scrollbar{width:6px}
.list::-webkit-scrollbar-track{background:transparent}
.list::-webkit-scrollbar-thumb{background:var(--border-strong);border-radius:3px}
.list-item{
  display:flex;align-items:center;gap:1rem;
  padding:1rem 1.25rem;
  background:var(--panel);border:1px solid var(--border);
  border-radius:var(--radius-sm);transition:all .25s ease;
  animation:slideInLeft .5s cubic-bezier(.16,1,.3,1) backwards;
}
.list-item:nth-child(1){animation-delay:.02s}
.list-item:nth-child(2){animation-delay:.04s}
.list-item:nth-child(3){animation-delay:.06s}
.list-item:nth-child(4){animation-delay:.08s}
.list-item:nth-child(5){animation-delay:.10s}
.list-item:nth-child(6){animation-delay:.12s}
.list-item:nth-child(7){animation-delay:.14s}
.list-item:nth-child(8){animation-delay:.16s}
.list-item:nth-child(9){animation-delay:.18s}
.list-item:nth-child(10){animation-delay:.20s}
.list-item:hover{border-color:var(--accent);transform:translateX(4px);box-shadow:var(--shadow-sm);background:var(--panel-hover)}
.list-content{flex:1;min-width:0}
.list-title{font-weight:600;margin-bottom:0.25rem;font-size:0.92rem;color:var(--text)}
.list-desc{font-size:0.82rem;color:var(--text-muted);line-height:1.5}

.badge{
  display:inline-flex;align-items:center;justify-content:center;
  padding:5px 11px;border-radius:6px;
  font-size:0.68rem;font-weight:700;
  text-transform:uppercase;font-family:var(--font-mono);
  letter-spacing:0.05em;min-width:56px;flex-shrink:0;
  transition:transform .25s ease;
}
.list-item:hover .badge{transform:scale(1.05)}
.badge-get{background:rgba(14,124,102,0.12);color:var(--emerald-600)}
.badge-post{background:rgba(58,110,165,0.12);color:var(--info)}
.badge-put{background:rgba(201,162,39,0.14);color:var(--gold-600)}
.badge-del{background:rgba(199,62,62,0.12);color:var(--danger)}
.dark .badge-get{background:rgba(31,188,155,0.14);color:var(--emerald-400)}
.dark .badge-put{background:rgba(238,212,127,0.14);color:var(--gold-400)}

.footer{
  margin-top:4rem;padding-top:2rem;border-top:1px solid var(--border);
  display:flex;justify-content:space-between;align-items:center;
  color:var(--text-muted);font-size:0.85rem;font-weight:500;
  flex-wrap:wrap;gap:1rem;
  animation:fadeIn 1s ease .9s backwards;
}
.footer-brand{display:flex;align-items:center;gap:10px;font-weight:600;color:var(--text-soft)}
.footer-brand-dot{width:8px;height:8px;background:var(--gold-500);border-radius:50%;box-shadow:0 0 12px var(--gold-500);animation:pulseRing 2.5s ease-out infinite}

.meta-strip{
  display:flex;flex-wrap:wrap;gap:1.5rem;
  padding:1.25rem 1.5rem;background:var(--bg-soft);
  border-radius:var(--radius-md);border:1px solid var(--border);
  margin:2rem 0;font-size:0.85rem;font-weight:500;color:var(--text-soft);
  animation:fadeUp .9s cubic-bezier(.16,1,.3,1) .55s backwards;
}
.meta-strip-item{display:flex;align-items:center;gap:8px;transition:color .2s ease}
.meta-strip-item:hover{color:var(--accent)}
.meta-strip-item svg{opacity:0.5;flex-shrink:0}

.sparkle{
  position:absolute;width:4px;height:4px;background:var(--gold-500);
  border-radius:50%;pointer-events:none;
  box-shadow:0 0 10px var(--gold-500);
  animation:sparkleFloat 5s linear infinite;
}
@keyframes sparkleFloat{
  0%{transform:translateY(0) translateX(0) scale(0);opacity:0}
  10%{transform:translateY(-10px) translateX(5px) scale(1);opacity:1}
  50%{opacity:0.8}
  90%{opacity:0.6}
  100%{transform:translateY(-120px) translateX(25px) scale(0.5);opacity:0}
}

.typewriter::after{
  content:'|';display:inline-block;margin-left:2px;
  color:var(--gold-500);font-weight:300;
  animation:blink 1s step-end infinite;
}
@keyframes blink{0%,100%{opacity:1}50%{opacity:0}}

.number-pop{animation:numberPop .6s cubic-bezier(.34,1.56,.64,1)}
@keyframes numberPop{0%{transform:scale(1)}50%{transform:scale(1.1)}100%{transform:scale(1)}}

.banner{padding:1.5rem;border-radius:var(--radius-md);border:1px solid var(--border);background:var(--bg-soft);display:flex;gap:14px;align-items:flex-start;animation:fadeUp .8s ease .5s backwards}
.banner-icon{flex-shrink:0;opacity:0.7}
.banner-content{flex:1}
.banner-title{font-weight:700;margin-bottom:4px;color:var(--text)}
.banner-body{font-size:0.88rem;color:var(--text-muted);line-height:1.55}

.shake-error{animation:shakeError .6s cubic-bezier(.36,.07,.19,.97) both}
@keyframes shakeError{10%,90%{transform:translateX(-1px)}20%,80%{transform:translateX(2px)}30%,50%,70%{transform:translateX(-4px)}40%,60%{transform:translateX(4px)}}

.float-y{animation:floatY 3s ease-in-out infinite}
@keyframes floatY{0%,100%{transform:translateY(0)}50%{transform:translateY(-8px)}}

.wave{display:inline-block;animation:waveHand 2s ease-in-out infinite;transform-origin:70% 70%}
@keyframes waveHand{0%,100%{transform:rotate(0)}10%,30%{transform:rotate(14deg)}20%,40%{transform:rotate(-8deg)}50%{transform:rotate(0)}}

.brand-row{
  display:flex;align-items:center;gap:16px;
  padding:16px 20px;background:var(--bg-soft);border-radius:var(--radius-md);
  border:1px solid var(--border);margin-bottom:2rem;
  animation:fadeUp .9s cubic-bezier(.16,1,.3,1) .5s backwards;
}
.brand-row-icon{width:44px;height:44px;border-radius:12px;background:var(--accent-soft);display:flex;align-items:center;justify-content:center;color:var(--accent);flex-shrink:0}
.brand-row-text{flex:1;min-width:0}
.brand-row-label{font-size:0.72rem;color:var(--text-muted);text-transform:uppercase;letter-spacing:1.5px;font-weight:700;margin-bottom:3px}
.brand-row-value{font-weight:700;font-size:0.95rem;color:var(--text)}

@media(max-width:768px){
  body{padding:1rem}
  .container{padding:2rem 1.5rem;border-radius:var(--radius-lg)}
  .header{flex-direction:column;align-items:flex-start;padding-bottom:1.5rem}
  .header-text h1{font-size:1.5rem}
  .logo{width:60px;height:60px}
  .hero-title{letter-spacing:-0.02em}
  .grid{grid-template-columns:1fr;gap:1rem}
  .btn{width:100%;justify-content:center}
  .footer{flex-direction:column;text-align:center}
  .section-title{font-size:1.4rem;margin:2.5rem 0 1.5rem}
  .actions{flex-direction:column}
  .actions .btn{width:100%}
  .card{padding:1.5rem}
  .meta-strip{flex-direction:column;gap:0.75rem}
}


html{color-scheme:light dark;scroll-behavior:smooth}
body{overflow-wrap:break-word}
a,button{-webkit-tap-highlight-color:transparent}
a:focus-visible,button:focus-visible,.theme-toggle:focus-visible{outline:3px solid var(--gold-500);outline-offset:3px;border-radius:10px}
.list-title{overflow-wrap:anywhere}
.meta-strip-item{min-width:0}
.meta-strip-item span{min-width:0;overflow-wrap:anywhere}
@media(max-width:480px){
  body{padding:.65rem}
  .container{padding:1.35rem 1rem;border-radius:1.25rem}
  .header{gap:1rem}
  .header-left{align-items:flex-start}
  .logo{width:52px;height:52px}
  .header-text h1{font-size:1.28rem;line-height:1.15}
  .hero-title{font-size:2rem;line-height:1.08}
  .hero-desc{font-size:1rem}
  .list-item{align-items:flex-start;flex-direction:column;gap:.65rem;padding:1rem}
  .badge{min-width:64px}
  .brand-row{align-items:flex-start;padding:1rem}
  .theme-toggle{width:100%;--toggle-width:100%}
}

@media(prefers-reduced-motion:reduce){
  *,*::before,*::after{
    animation-duration:0.01ms !important;
    animation-iteration-count:1 !important;
    transition-duration:0.01ms !important;
  }
  [data-reveal]{opacity:1 !important;transform:none !important}
}
`;

/* ==========================================================================
 * SECTION 15: ICON LIBRARY
 * ========================================================================== */

const ICONS = {
  activity: `<svg class="icon" viewBox="0 0 24 24"><path d="M22 12h-4l-3 9L9 3l-3 9H2"/></svg>`,
  zap: `<svg class="icon" viewBox="0 0 24 24"><path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z"/></svg>`,
  server: `<svg class="icon" viewBox="0 0 24 24"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>`,
  database: `<svg class="icon" viewBox="0 0 24 24"><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14a9 3 0 0 0 18 0V5"/><path d="M3 12a9 3 0 0 0 18 0"/></svg>`,
  cpu: `<svg class="icon" viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6"/><path d="M9 1v3M15 1v3M9 20v3M15 20v3M1 9h3M1 15h3M20 9h3M20 15h3"/></svg>`,
  clock: `<svg class="icon" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>`,
  shield: `<svg class="icon" viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>`,
  check: `<svg class="icon" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg>`,
  arrowRight: `<svg class="icon" viewBox="0 0 24 24"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>`,
  arrowLeft: `<svg class="icon" viewBox="0 0 24 24"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></svg>`,
  book: `<svg class="icon" viewBox="0 0 24 24"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>`,
  users: `<svg class="icon" viewBox="0 0 24 24"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg>`,
  mapPin: `<svg class="icon" viewBox="0 0 24 24"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>`,
  phone: `<svg class="icon" viewBox="0 0 24 24"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>`,
  mail: `<svg class="icon" viewBox="0 0 24 24"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/></svg>`,
  sparkle: `<svg class="icon" viewBox="0 0 24 24"><path d="M12 2l2 7 7 2-7 2-2 7-2-7-7-2 7-2 2-7z"/></svg>`,
  alert: `<svg class="icon" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>`,
  code: `<svg class="icon" viewBox="0 0 24 24"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>`,
  graduation: `<svg class="icon" viewBox="0 0 24 24"><path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/></svg>`,
  building: `<svg class="icon" viewBox="0 0 24 24"><path d="M3 21h18M5 21V7l8-4v18M19 21V11l-6-4"/><line x1="9" y1="9" x2="9" y2="9"/><line x1="9" y1="12" x2="9" y2="12"/><line x1="9" y1="15" x2="9" y2="15"/><line x1="9" y1="18" x2="9" y2="18"/></svg>`,
  heart: `<svg class="icon" viewBox="0 0 24 24"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>`,
  facebook: `<svg class="icon" viewBox="0 0 24 24" fill="currentColor" stroke="none"><path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z"/></svg>`,
};

/* ==========================================================================
 * SECTION 16: ANIMATION JS (injected into every page)
 * ========================================================================== */

const ANIMATION_JS = `
(function(){
  var root=document.documentElement;
  var toggle=document.getElementById('theme-toggle');
  function syncToggle(){
    if(!toggle) return;
    var isDark=root.classList.contains('dark');
    toggle.setAttribute('aria-pressed',String(isDark));
    toggle.setAttribute('aria-label',isDark?'Switch to light theme':'Switch to dark theme');
    toggle.title=isDark?'Switch to light theme':'Switch to dark theme';
  }
  syncToggle();
  if(toggle){
    toggle.addEventListener('click',function(){
      root.classList.add('theme-transition');
      var isDark=root.classList.toggle('dark');
      root.dataset.theme=isDark?'dark':'light';
      try{localStorage.setItem('ncs-server-theme',isDark?'dark':'light');}catch(error){}
      var meta=document.querySelector('meta[name="theme-color"]');
      if(meta) meta.setAttribute('content',isDark?'#050B14':'#FAF8F5');
      syncToggle();
      window.setTimeout(function(){root.classList.remove('theme-transition');},650);
    });
  }
  if(window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  document.addEventListener('mousemove',function(e){
    document.documentElement.style.setProperty('--mx',e.clientX+'px');
    document.documentElement.style.setProperty('--my',e.clientY+'px');
  });

  var revealObserver=new IntersectionObserver(function(entries){
    entries.forEach(function(entry){
      if(entry.isIntersecting){
        entry.target.classList.add('revealed');
        revealObserver.unobserve(entry.target);
      }
    });
  },{threshold:0.12,rootMargin:'0px 0px -50px 0px'});
  document.querySelectorAll('[data-reveal]').forEach(function(el){revealObserver.observe(el)});

  function animateCounter(el,target,duration){
    duration=duration||1800;
    var start=performance.now();
    var isDecimal=target%1!==0;
    function update(now){
      var progress=Math.min((now-start)/duration,1);
      var eased=1-Math.pow(1-progress,3);
      var value=target*eased;
      el.textContent=isDecimal?value.toFixed(1):Math.round(value).toLocaleString('en-US');
      if(progress<1) requestAnimationFrame(update);
      else el.classList.add('number-pop');
    }
    requestAnimationFrame(update);
  }
  var counterObserver=new IntersectionObserver(function(entries){
    entries.forEach(function(entry){
      if(entry.isIntersecting){
        var target=parseFloat(entry.target.dataset.counter);
        if(!isNaN(target)) animateCounter(entry.target,target,parseFloat(entry.target.dataset.duration)||1800);
        counterObserver.unobserve(entry.target);
      }
    });
  },{threshold:0.4});
  document.querySelectorAll('[data-counter]').forEach(function(el){counterObserver.observe(el)});

  document.querySelectorAll('[data-typewriter]').forEach(function(el){
    var text=el.dataset.typewriter;
    var speed=parseInt(el.dataset.speed)||60;
    el.textContent='';
    el.classList.add('typewriter');
    var i=0;
    function type(){if(i<text.length){el.textContent+=text.charAt(i);i++;setTimeout(type,speed);}}
    setTimeout(type,400);
  });

  document.querySelectorAll('.card').forEach(function(card){
    card.addEventListener('mousemove',function(e){
      var rect=card.getBoundingClientRect();
      var x=e.clientX-rect.left;
      var y=e.clientY-rect.top;
      var rx=(y/rect.height-0.5)*-6;
      var ry=(x/rect.width-0.5)*6;
      card.style.transform='perspective(1000px) rotateX('+rx+'deg) rotateY('+ry+'deg) translateY(-6px)';
    });
    card.addEventListener('mouseleave',function(){
      card.style.transform='';
    });
  });

  var hero=document.querySelector('.hero-title');
  if(hero){
    var container=hero.parentElement;
    for(var i=0;i<8;i++){
      var s=document.createElement('div');
      s.className='sparkle';
      s.style.left=Math.random()*100+'%';
      s.style.top=Math.random()*100+'%';
      s.style.animationDelay=(Math.random()*5)+'s';
      s.style.animationDuration=(3+Math.random()*3)+'s';
      container.style.position='relative';
      container.appendChild(s);
    }
  }

  document.querySelectorAll('[data-wave]').forEach(function(el){el.classList.add('wave')});
  document.querySelectorAll('[data-error-shake]').forEach(function(el){el.classList.add('shake-error')});
})();
`;

/* ==========================================================================
 * SECTION 17: HTML SHELL FACTORY
 * ========================================================================== */

interface ShellOpts { title: string; subtitle?: string; badge?: string; body: string; showThemeToggle?: boolean; }

function renderShell({ title, subtitle, badge, body, showThemeToggle = true }: ShellOpts): string {
  const themeToggle = showThemeToggle
    ? `<button type="button" id="theme-toggle" class="theme-toggle" aria-label="Switch to dark theme" aria-pressed="false" title="Switch to dark theme">
        <span class="theme-toggle-thumb" aria-hidden="true"></span>
        <span class="theme-toggle-stars" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>
        <span class="theme-option theme-option-light" aria-hidden="true">
          <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>
          Light
        </span>
        <span class="theme-option theme-option-dark" aria-hidden="true">
          <svg viewBox="0 0 24 24"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>
          Dark
        </span>
      </button>`
    : "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="theme-color" content="#0A1628">
  <meta name="description" content="${escapeHtml(SCHOOL_NAME)} — ${escapeHtml(SCHOOL_TAGLINE)}. EIIN ${escapeHtml(SCHOOL_EIIN)}. Enterprise API & administrative dashboard.">
  <meta name="author" content="${escapeHtml(SCHOOL_NAME)}">
  <link rel="icon" href="${LOGO_URL}">
  <link rel="apple-touch-icon" href="${LOGO_URL}">
  <meta property="og:title" content="${escapeHtml(title)} · ${escapeHtml(SCHOOL_SHORT)}">
  <meta property="og:description" content="${escapeHtml(SCHOOL_NAME)} — ${escapeHtml(SCHOOL_TAGLINE)}">
  <meta property="og:image" content="${LOGO_URL}">
  <meta property="og:type" content="website">
  <meta property="og:locale" content="en_US">
  <title>${escapeHtml(title)} · ${escapeHtml(SCHOOL_SHORT)}</title>
  <script>(function(){try{var saved=localStorage.getItem('ncs-server-theme');var dark=saved?saved==='dark':window.matchMedia('(prefers-color-scheme: dark)').matches;document.documentElement.classList.toggle('dark',dark);document.documentElement.dataset.theme=dark?'dark':'light';}catch(error){}})();</script>
  <style>${PREMIUM_CSS}</style>
</head>
<body>
  <div class="progress-bar"></div>
  <div class="orb orb-1" aria-hidden="true"></div>
  <div class="orb orb-2" aria-hidden="true"></div>
  <div class="orb orb-3" aria-hidden="true"></div>
  <div class="container">
    <header class="header">
      <div class="header-left">
        <img src="${LOGO_URL}" alt="${escapeHtml(SCHOOL_SHORT)} Logo" class="logo">
        <div class="header-text">
          <h1>${escapeHtml(SCHOOL_NAME)}</h1>
          <p>${subtitle ? escapeHtml(subtitle) : `EIIN ${escapeHtml(SCHOOL_EIIN)} · Established ${escapeHtml(SCHOOL_ESTABLISHED)}`}</p>
        </div>
      </div>
      ${themeToggle}
    </header>
    ${badge ? `<div class="status-pill" role="status" aria-live="polite"><div class="dot success"></div>${escapeHtml(badge)}</div>` : ""}
    <main>${body}</main>
    <footer class="footer">
      <div class="footer-brand">
        <span class="footer-brand-dot"></span>
        © ${new Date().getFullYear()} ${escapeHtml(SCHOOL_NAME)}
      </div>
      <div style="display:flex;gap:1.5rem;flex-wrap:wrap;font-size:0.82rem">
        <span>EIIN ${escapeHtml(SCHOOL_EIIN)}</span>
        <span>Est. ${escapeHtml(SCHOOL_ESTABLISHED)}</span>
        <span>v${API_VERSION}</span>
      </div>
    </footer>
  </div>
  <script>${ANIMATION_JS}</script>
</body>
</html>`;
}

/* ==========================================================================
 * SECTION 18: LANDING PAGE (/)
 * ========================================================================== */

app.get("/", (_req, res) => {
  const uptime = Math.floor(process.uptime());
  const time = new Date().toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" });

  const body = `
    <div class="eyebrow">Enterprise API · District Administration Portal</div>
    <h2 class="hero-title">
      Welcome to the <span class="highlight">premium school platform</span><br>
      Your school server is <span class="highlight">running beautifully</span>.
    </h2>
    <p class="hero-desc">
      The <strong>${escapeHtml(SCHOOL_NAME)}</strong> digital platform is online and responding securely.
      Manage faculty, publish notices, review admissions, and monitor activity — all from one unified console.
    </p>

    <div class="brand-row" data-reveal>
      <div class="brand-row-icon">${ICONS.graduation}</div>
      <div class="brand-row-text">
        <div class="brand-row-label">Institution</div>
        <div class="brand-row-value">${escapeHtml(SCHOOL_NAME)} · EIIN ${escapeHtml(SCHOOL_EIIN)}</div>
      </div>
    </div>

    <div class="meta-strip" data-reveal>
      <div class="meta-strip-item">${ICONS.mapPin}<span>${escapeHtml(SCHOOL_ADDRESS)}</span></div>
      <div class="meta-strip-item">${ICONS.phone}<span>${escapeHtml(SCHOOL_PHONE)}</span></div>
      <div class="meta-strip-item">${ICONS.mail}<span>${escapeHtml(SCHOOL_EMAIL)}</span></div>
    </div>

    <h3 class="section-title">${ICONS.activity} Live Server Metrics</h3>
    <div class="grid">
      <div class="card">
        <div class="card-label"><span class="card-label-icon">${ICONS.clock}</span> Server Uptime</div>
        <div class="card-val accent"><span data-counter="${uptime}" data-duration="1200">0</span>s</div>
        <div class="card-sub">Continuous runtime · ${time}</div>
      </div>
      <div class="card">
        <div class="card-label"><span class="card-label-icon">${ICONS.zap}</span> Environment</div>
        <div class="card-val">${escapeHtml(RUNTIME_ENVIRONMENT)}</div>
        <div class="card-sub">Runtime configuration</div>
      </div>
      <div class="card">
        <div class="card-label"><span class="card-label-icon">${ICONS.server}</span> Platform</div>
        <div class="card-val">${IS_VERCEL ? "Vercel Serverless" : "Node.js"}</div>
        <div class="card-sub">Deployment target</div>
      </div>
      <div class="card">
        <div class="card-label"><span class="card-label-icon">${ICONS.sparkle}</span> API Version</div>
        <div class="card-val gold">v${API_VERSION}</div>
        <div class="card-sub">${escapeHtml(API_CODENAME)} Edition</div>
      </div>
    </div>

    <h3 class="section-title">${ICONS.graduation} At a Glance</h3>
    <div class="grid">
      <div class="card">
        <div class="card-label"><span class="card-label-icon">${ICONS.users}</span> Students</div>
        <div class="card-val accent"><span data-counter="${STATS.students}" data-duration="2000">0</span>+</div>
        <div class="card-sub">Active enrollment</div>
      </div>
      <div class="card">
        <div class="card-label"><span class="card-label-icon">${ICONS.users}</span> Faculty</div>
        <div class="card-val"><span data-counter="${STATS.teachers}" data-duration="1800">0</span></div>
        <div class="card-sub">Dedicated teachers</div>
      </div>
      <div class="card">
        <div class="card-label"><span class="card-label-icon">${ICONS.book}</span> Classrooms</div>
        <div class="card-val"><span data-counter="${STATS.classrooms}" data-duration="1600">0</span></div>
        <div class="card-sub">Learning spaces</div>
      </div>
      <div class="card">
        <div class="card-label"><span class="card-label-icon">${ICONS.building}</span> Campus Area</div>
        <div class="card-val gold"><span data-counter="${STATS.landDecimals}" data-duration="2200">0</span> dec</div>
        <div class="card-sub">${STATS.playgroundDecimals} dec playground · ${STATS.floorSpaceSqFt.toLocaleString()} sq ft built</div>
      </div>
      <div class="card">
        <div class="card-label"><span class="card-label-icon">${ICONS.heart}</span> Legacy</div>
        <div class="card-val accent"><span data-counter="${STATS.years}" data-duration="1800">0</span> yrs</div>
        <div class="card-sub">Serving since ${escapeHtml(SCHOOL_ESTABLISHED)}</div>
      </div>
      <div class="card">
        <div class="card-label"><span class="card-label-icon">${ICONS.shield}</span> Accessibility</div>
        <div class="card-val">Wheelchair</div>
        <div class="card-sub">Accessible entrance & parking</div>
      </div>
    </div>

    <div class="actions">
      <a href="/api/health" class="btn btn-primary">${ICONS.activity} Health Check ${ICONS.arrowRight}</a>
      <a href="/api/docs" class="btn btn-outline">${ICONS.code} API Documentation</a>
      <a href="/api/home" class="btn btn-outline">${ICONS.book} Homepage Data</a>
      <a href="${escapeHtml(CLIENT_URL)}/dashboard/admin" class="btn btn-gold">${ICONS.shield} Admin Dashboard</a>
    </div>
  `;

  res.send(renderShell({
    title: "Enterprise Server",
    subtitle: `${SCHOOL_TAGLINE} · EIIN ${SCHOOL_EIIN}`,
    badge: "API Online",
    body,
  }));
});

/* ==========================================================================
 * SECTION 19: HEALTH PAGE (/api/health)
 * ========================================================================== */

app.get("/api/health", catchAsync(async (req, res) => {
  let dbOk = false;
  let dbError = "";
  try { const d = await getDB(); await d.command({ ping: 1 }); dbOk = true; }
  catch (e: any) { dbError = e.message || "Connection failed"; console.error("Health check DB error:", dbError); }

  const health = {
    status: dbOk ? "ok" : "error", db: dbOk ? "connected" : "unreachable",
    ...(IS_PRODUCTION ? {} : { dbError: dbOk ? undefined : dbError }),
    uptime: process.uptime(), timestamp: new Date().toISOString(),
    memory: process.memoryUsage(),
    environment: RUNTIME_ENVIRONMENT,
    platform: IS_VERCEL ? "vercel" : "node",
    version: API_VERSION, institution: SCHOOL_NAME, eiin: SCHOOL_EIIN,
  };

  if (req.headers.accept?.includes("text/html")) {
    const memoryUsed = Math.round(health.memory.heapUsed / 1024 / 1024);
    const memoryTotal = Math.round(health.memory.heapTotal / 1024 / 1024);
    const memoryPercent = Math.round((health.memory.heapUsed / health.memory.heapTotal) * 100);

    const body = `
      <div class="eyebrow">System Diagnostics</div>
      <h2 class="hero-title">
        ${dbOk ? `Everything is <span class="highlight">healthy</span>.` : `Attention <span class="highlight">required</span>.`}
      </h2>
      <p class="hero-desc">
        Real-time health snapshot of the ${escapeHtml(SCHOOL_SHORT)} API. Refreshed at ${new Date().toLocaleString("en-US")}.
      </p>

      <h3 class="section-title">${ICONS.activity} Service Status</h3>
      <div class="grid">
        <div class="card">
          <div class="card-label"><span class="card-label-icon">${ICONS.activity}</span> API Status</div>
          <div class="card-val" style="color:var(--success)">Online</div>
          <div class="card-sub">All services responding</div>
        </div>
        <div class="card">
          <div class="card-label"><span class="card-label-icon">${ICONS.database}</span> Database</div>
          <div class="card-val" style="color:${dbOk ? "var(--success)" : "var(--danger)"}">${dbOk ? "Connected" : "Unreachable"}</div>
          <div class="card-sub">${dbOk ? "MongoDB cluster healthy" : "Connection issue detected"}</div>
        </div>
        <div class="card">
          <div class="card-label"><span class="card-label-icon">${ICONS.cpu}</span> Memory Usage</div>
          <div class="card-val accent"><span data-counter="${memoryUsed}" data-duration="1400">0</span> MB</div>
          <div class="card-sub">${memoryPercent}% of ${memoryTotal} MB used</div>
        </div>
        <div class="card">
          <div class="card-label"><span class="card-label-icon">${ICONS.clock}</span> Uptime</div>
          <div class="card-val"><span data-counter="${Math.floor(health.uptime)}" data-duration="1600">0</span>s</div>
          <div class="card-sub">Continuous runtime</div>
        </div>
        <div class="card">
          <div class="card-label"><span class="card-label-icon">${ICONS.server}</span> Platform</div>
          <div class="card-val">${escapeHtml(health.platform)}</div>
          <div class="card-sub">${escapeHtml(health.environment)}</div>
        </div>
        <div class="card">
          <div class="card-label"><span class="card-label-icon">${ICONS.sparkle}</span> Version</div>
          <div class="card-val gold">v${health.version}</div>
          <div class="card-sub">${escapeHtml(API_CODENAME)}</div>
        </div>
      </div>

      ${!dbOk && !IS_PRODUCTION ? `
        <div class="banner" style="border-color:var(--danger);margin-top:2rem">
          <div class="banner-icon" style="color:var(--danger)">${ICONS.alert}</div>
          <div class="banner-content">
            <div class="banner-title">Database Error (development only)</div>
            <div class="banner-body"><code>${escapeHtml(dbError)}</code></div>
          </div>
        </div>
      ` : ""}

      <div class="actions">
        <a href="/" class="btn btn-primary">${ICONS.arrowLeft} Back Home</a>
        <a href="/api/docs" class="btn btn-outline">${ICONS.code} API Docs</a>
      </div>
    `;

    return res.send(renderShell({
      title: "System Health",
      subtitle: "Real-Time Diagnostics",
      badge: dbOk ? "All Systems Operational" : "System Outage",
      body,
    }));
  }

  res.status(dbOk ? 200 : 503).json({ success: dbOk, data: health });
}));

/* ==========================================================================
 * SECTION 20: AUTH UTILITY
 * ========================================================================== */


/* ==========================================================================
 * SECTION 21: HOMEPAGE AGGREGATE
 * ========================================================================== */

app.get("/api/home", catchAsync(async (_req, res) => {
  const [tCol, gCol, aCol, nCol, eCol, sCol] = await Promise.all([teachersCol(), governingCol(), articlesCol(), noticesCol(), eventsCol(), settingsCol()]);
  const [principal, vicePrincipal, chairman, governingBody, teachers, articles, notices, upcomingEvents, settings] = await Promise.all([
    tCol.findOne({ role: "principal" }), tCol.findOne({ role: "vice-principal" }),
    gCol.findOne({ isChairman: true }),
    gCol.find({}).sort({ isChairman: -1, order: 1, createdAt: 1 }).toArray(),
    tCol.find({ role: "teacher" }).sort({ order: 1 }).toArray(),
    aCol.find({ published: { $ne: false } }).sort({ createdAt: -1 }).limit(3).toArray(),
    nCol.find({}).sort({ featured: -1, createdAt: -1 }).limit(4).toArray(),
    eCol.find({ date: { $gte: new Date().toISOString().slice(0, 10) } }).sort({ date: 1 }).limit(3).toArray(),
    sCol.findOne({ _id: "global_settings" as any }),
  ]);
  ok(res, {
    school: { name: SCHOOL_NAME, short: SCHOOL_SHORT, tagline: SCHOOL_TAGLINE, motto: SCHOOL_MOTTO, eiin: SCHOOL_EIIN, established: SCHOOL_ESTABLISHED, address: SCHOOL_ADDRESS, phone: SCHOOL_PHONE, email: SCHOOL_EMAIL, facebook: settings?.facebook || SCHOOL_FACEBOOK, stats: STATS },
    hero: { slides: HERO_SLIDES, logo: LOGO_URL },
    principal, vicePrincipal, chairman, governingBody, teachers, latestArticles: articles, latestNotices: notices, upcomingEvents,
  });
}));

/* ==========================================================================
 * SECTION 22: API DOCS PAGE (/api/docs)
 * ========================================================================== */

app.get("/api/docs", (_req, res) => {
  const endpoints = [
    { method: "GET", path: "/api/health", desc: "System health check" },
    { method: "GET", path: "/api/home", desc: "Homepage aggregate with school info" },
    { method: "GET", path: "/api/stats", desc: "Platform statistics" },
    { method: "GET", path: "/api/settings", desc: "Global settings" },
    { method: "PUT", path: "/api/settings", desc: "Update settings (admin)" },
    { method: "GET", path: "/api/users/me", desc: "Current user profile" },
    { method: "GET", path: "/api/users", desc: "List users (admin)" },
    { method: "POST", path: "/api/users/:id/make-admin", desc: "Promote user (admin)" },
    { method: "POST", path: "/api/users/:id/make-member", desc: "Demote user (admin)" },
    { method: "DELETE", path: "/api/users/:id", desc: "Delete user (admin)" },
    { method: "GET", path: "/api/notices", desc: "List notices" },
    { method: "POST", path: "/api/notices", desc: "Create notice (admin)" },
    { method: "PATCH", path: "/api/notices/:id", desc: "Update notice (admin)" },
    { method: "DELETE", path: "/api/notices/:id", desc: "Delete notice (admin)" },
    { method: "GET", path: "/api/articles", desc: "List articles" },
    { method: "GET", path: "/api/articles/slug/:slug", desc: "Article by slug" },
    { method: "POST", path: "/api/articles", desc: "Create article (admin)" },
    { method: "PATCH", path: "/api/articles/:id", desc: "Update article (admin)" },
    { method: "DELETE", path: "/api/articles/:id", desc: "Delete article (admin)" },
    { method: "GET", path: "/api/teachers", desc: "List faculty" },
    { method: "POST", path: "/api/teachers", desc: "Add faculty (admin)" },
    { method: "PATCH", path: "/api/teachers/:id", desc: "Update faculty (admin)" },
    { method: "DELETE", path: "/api/teachers/:id", desc: "Delete faculty (admin)" },
    { method: "GET", path: "/api/governing-body", desc: "List governing body" },
    { method: "POST", path: "/api/governing-body", desc: "Add member (admin)" },
    { method: "PATCH", path: "/api/governing-body/:id", desc: "Update member (admin)" },
    { method: "DELETE", path: "/api/governing-body/:id", desc: "Remove member (admin)" },
    { method: "GET", path: "/api/gallery", desc: "List gallery" },
    { method: "POST", path: "/api/gallery", desc: "Add image (admin)" },
    { method: "PATCH", path: "/api/gallery/:id", desc: "Update image (admin)" },
    { method: "DELETE", path: "/api/gallery/:id", desc: "Delete image (admin)" },
    { method: "GET", path: "/api/events", desc: "List events" },
    { method: "POST", path: "/api/events", desc: "Create event (admin)" },
    { method: "PATCH", path: "/api/events/:id", desc: "Update event (admin)" },
    { method: "DELETE", path: "/api/events/:id", desc: "Delete event (admin)" },
    { method: "GET", path: "/api/achievements", desc: "List achievements" },
    { method: "POST", path: "/api/achievements", desc: "Add achievement (admin)" },
    { method: "DELETE", path: "/api/achievements/:id", desc: "Delete achievement (admin)" },
    { method: "GET", path: "/api/contacts", desc: "List messages (admin)" },
    { method: "POST", path: "/api/contacts", desc: "Submit message" },
    { method: "PATCH", path: "/api/contacts/:id", desc: "Update status (admin)" },
    { method: "DELETE", path: "/api/contacts/:id", desc: "Delete (admin)" },
    { method: "GET", path: "/api/admissions", desc: "List applications (admin)" },
    { method: "GET", path: "/api/admissions/:id", desc: "Get single application (admin)" },
    { method: "POST", path: "/api/admissions", desc: "Submit application (with 4 documents)" },
    { method: "PATCH", path: "/api/admissions/:id", desc: "Update status (admin)" },
    { method: "DELETE", path: "/api/admissions/:id", desc: "Delete (admin)" },
    { method: "GET", path: "/api/notifications", desc: "Admin notifications" },
    { method: "GET", path: "/api/activity", desc: "Activity log (admin)" },
    { method: "GET", path: "/api/search?q=query", desc: "Cross-collection search" },
    { method: "GET", path: "/api/export/:collection", desc: "Export data (admin)" },
    { method: "POST", path: "/api/upload", desc: "Upload image (admin)" },
    { method: "POST", path: "/api/upload/public", desc: "Upload admission document (public)" },
    { method: "GET", path: "/api/proxy/image?url=...", desc: "CORS-safe image proxy" },
  ];

  const rows = endpoints.map((e) => {
    const cls = e.method === "GET" ? "badge-get" : e.method === "POST" ? "badge-post" : e.method === "PUT" || e.method === "PATCH" ? "badge-put" : "badge-del";
    return `<div class="list-item"><span class="badge ${cls}">${e.method}</span><div class="list-content"><div class="list-title mono" style="font-family:var(--font-mono);font-size:0.88rem">${escapeHtml(e.path)}</div><div class="list-desc">${escapeHtml(e.desc)}</div></div></div>`;
  }).join("");

  const body = `
    <div class="eyebrow">Developer Reference</div>
    <h2 class="hero-title">
      <span class="highlight">${endpoints.length} endpoints</span>, beautifully organized.
    </h2>
    <p class="hero-desc">
      The complete programmatic surface of the ${escapeHtml(SCHOOL_SHORT)} platform.
      Endpoints use consistent JSON responses, validation, rate limits, and audit logging for administrative changes.
    </p>

    <div class="grid">
      <div class="card">
        <div class="card-label"><span class="card-label-icon">${ICONS.code}</span> Total Endpoints</div>
        <div class="card-val accent"><span data-counter="${endpoints.length}" data-duration="1400">0</span></div>
        <div class="card-sub">Across 12 resource groups</div>
      </div>
      <div class="card">
        <div class="card-label"><span class="card-label-icon">${ICONS.shield}</span> Security</div>
        <div class="card-val">Auth + RBAC</div>
        <div class="card-sub">Admin & member roles</div>
      </div>
      <div class="card">
        <div class="card-label"><span class="card-label-icon">${ICONS.zap}</span> Rate Limits</div>
        <div class="card-val"><span data-counter="2000" data-duration="1800">0</span></div>
        <div class="card-sub">Per 15 min · per IP</div>
      </div>
      <div class="card">
        <div class="card-label"><span class="card-label-icon">${ICONS.sparkle}</span> Version</div>
        <div class="card-val gold">v${API_VERSION}</div>
        <div class="card-sub">${escapeHtml(API_CODENAME)}</div>
      </div>
    </div>

    <h3 class="section-title">${ICONS.code} All Endpoints</h3>
    <div class="list">${rows}</div>

    <div class="actions">
      <a href="/" class="btn btn-primary">${ICONS.arrowLeft} Back Home</a>
      <a href="/api/health" class="btn btn-outline">${ICONS.activity} Health Check</a>
    </div>
  `;

  res.send(renderShell({
    title: "API Documentation",
    subtitle: `${endpoints.length} Endpoints · v${API_VERSION}`,
    badge: "API Documentation",
    body,
  }));
});

/* ==========================================================================
 * SECTION 23: CONFIG & STATS
 * ========================================================================== */

app.get("/api/config/auth", catchAsync(async (_req, res) => {
  ok(res, {
    authBaseURL: BETTER_AUTH_URL, clientOrigin: CLIENT_URL,
    googleOAuthConfigured: Boolean(process.env.GOOGLE_CLIENT_ID),
    emailVerification: RESEND_API_KEY ? "resend" : "console",
    environment: RUNTIME_ENVIRONMENT, version: API_VERSION,
    institution: SCHOOL_NAME, eiin: SCHOOL_EIIN,
  });
}));

app.get("/api/stats", catchAsync(async (req, res) => {
  const [aCol, nCol, tCol, gCol, eCol, achCol] = await Promise.all([articlesCol(), noticesCol(), teachersCol(), galleryCol(), eventsCol(), achievementsCol()]);
  const [articlesCount, noticesCount, teachersCount, galleryCount, eventsCount, achievementsCount] = await Promise.all([
    aCol.countDocuments({ published: { $ne: false } }), nCol.countDocuments(), tCol.countDocuments(),
    gCol.countDocuments(), eCol.countDocuments(), achCol.countDocuments(),
  ]);
  let pendingAdmissions: number | null = null;
  let unreadMessages: number | null = null;
  let totalUsers: number | null = null;
  if (req.user?.email) {
    const uCol = await usersCol();
    const dbUser = await uCol.findOne({ email: req.user.email });
    if (dbUser?.role === "admin") {
      const [adCol, cCol] = await Promise.all([admissionsCol(), contactsCol()]);
      [pendingAdmissions, unreadMessages, totalUsers] = await Promise.all([
        adCol.countDocuments({ status: "pending" }),
        cCol.countDocuments({ status: "new" }),
        uCol.countDocuments(),
      ]);
    }
  }
  ok(res, {
    students: STATS.students, teachers: STATS.teachers,
    classrooms: STATS.classrooms, years: STATS.years,
    landDecimals: STATS.landDecimals, playgroundDecimals: STATS.playgroundDecimals,
    floorSpaceSqFt: STATS.floorSpaceSqFt, established: SCHOOL_ESTABLISHED,
    articlesCount, noticesCount, teachersCount, pendingAdmissions,
    unreadMessages, galleryCount, eventsCount, achievementsCount, totalUsers,
  });
}));

/* ==========================================================================
 * SECTION 24: SETTINGS & USERS
 * ========================================================================== */

app.get("/api/settings", catchAsync(async (_req, res) => {
  const col = await settingsCol();
  const existing = await col.findOne({ _id: "global_settings" as any });
  ok(res, existing || {
    siteName: SCHOOL_NAME, tagline: SCHOOL_TAGLINE,
    address: SCHOOL_ADDRESS, phone: SCHOOL_PHONE, email: SCHOOL_EMAIL,
    facebook: SCHOOL_FACEBOOK, youtube: "", twitter: "", instagram: "",
  });
}));

app.put("/api/settings", requireAdmin, catchAsync(async (req, res) => {
  const col = await settingsCol();
  const body = assertBody(req.body);
  const update = {
    siteName: boundedString(body.siteName, "Site name", 160, SCHOOL_NAME),
    tagline: boundedString(body.tagline, "Tagline", 240, SCHOOL_TAGLINE),
    address: boundedString(body.address, "Address", 500, SCHOOL_ADDRESS),
    phone: boundedString(body.phone, "Phone", 60, SCHOOL_PHONE),
    email: optionalEmail(body.email || SCHOOL_EMAIL),
    facebook: optionalUrl(body.facebook, "Facebook URL") || "",
    youtube: optionalUrl(body.youtube, "YouTube URL") || "",
    twitter: optionalUrl(body.twitter, "Twitter URL") || "",
    instagram: optionalUrl(body.instagram, "Instagram URL") || "",
  };
  await col.updateOne({ _id: "global_settings" as any }, { $set: { ...update, updatedAt: new Date() } }, { upsert: true });
  await logActivity(req, "settings.update", "settings");
  msg(res, "Settings updated");
}));

app.get("/api/users/me", requireAuth, catchAsync(async (req, res) => {
  const col = await usersCol();
  const user = await col.findOne({ email: req.user!.email });
  if (!user) throw new AppError("User not found", 404);
  const { password, ...safe } = user;
  ok(res, safe);
}));

app.get("/api/users", requireAdmin, catchAsync(async (req, res) => {
  const col = await usersCol();
  const { skip, limit, page } = getPagination(req.query.page as string, req.query.limit as string);
  const total = await col.countDocuments();
  const users = await col.find({}).sort({ createdAt: -1 }).skip(skip).limit(limit).toArray();
  paginated(res, users.map(u => { const { password, ...s } = u; return s; }), page, limit, total);
}));

app.post("/api/users/:id/make-admin", requireAdmin, catchAsync(async (req, res) => {
  const col = await usersCol();
  const result = await col.updateOne({ _id: parseId(req.params.id) }, { $set: { role: "admin", updatedAt: new Date() } });
  if (result.matchedCount === 0) throw new AppError("User not found", 404);
  await logActivity(req, "user.promote", "user", req.params.id);
  msg(res, "User promoted to admin");
}));

app.post("/api/users/:id/make-member", requireAdmin, catchAsync(async (req, res) => {
  const col = await usersCol();
  const target = await col.findOne({ _id: parseId(req.params.id) });
  if (!target) throw new AppError("User not found", 404);
  if (target.email === req.user!.email) throw new AppError("Cannot demote yourself", 400);
  await col.updateOne({ _id: parseId(req.params.id) }, { $set: { role: "member", updatedAt: new Date() } });
  await logActivity(req, "user.demote", "user", req.params.id);
  msg(res, "User demoted");
}));

app.delete("/api/users/:id", requireAdmin, catchAsync(async (req, res) => {
  const col = await usersCol();
  const target = await col.findOne({ _id: parseId(req.params.id) });
  if (!target) throw new AppError("User not found", 404);
  if (target.email === req.user!.email) throw new AppError("Cannot delete yourself", 400);
  const deleted = await col.deleteOne({ _id: parseId(req.params.id) });
  assertDeleted(deleted.deletedCount, "User");
  await logActivity(req, "user.delete", "user", req.params.id);
  msg(res, "User deleted");
}));

/* ==========================================================================
 * SECTION 25: NOTICES & ARTICLES
 * ========================================================================== */

app.get("/api/notices", catchAsync(async (req, res) => {
  const col = await noticesCol();
  const { skip, limit, page } = getPagination(req.query.page as string, req.query.limit as string);
  const filter: Filter<Document> = {};
  const category = queryString(req.query.category, 100); if (category) filter.category = category;
  if (req.query.featured === "true") filter.featured = true;
  const total = await col.countDocuments(filter);
  const data = await col.find(filter).sort({ featured: -1, createdAt: -1 }).skip(skip).limit(limit).toArray();
  paginated(res, data, page, limit, total);
}));

app.get("/api/notices/:id", catchAsync(async (req, res) => {
  const col = await noticesCol();
  const doc = await col.findOne({ _id: parseId(req.params.id) });
  if (!doc) throw new AppError("Notice not found", 404);
  ok(res, doc);
}));

app.post("/api/notices", requireAdmin, catchAsync(async (req, res) => {
  validateRequired(req.body, ["title", "content"]);
  const col = await noticesCol();
  const doc = {
    title: cleanString(req.body.title), content: sanitizeInput(cleanString(req.body.content)),
    category: cleanString(req.body.category, "General"), featured: !!req.body.featured,
    authorId: req.user!.id, authorName: req.user!.name,
    createdAt: new Date(), updatedAt: new Date(),
  };
  const result = await col.insertOne(doc);
  await logActivity(req, "notice.create", "notice", result.insertedId.toString());
  ok(res, { _id: result.insertedId, ...doc }, 201);
}));

app.patch("/api/notices/:id", requireAdmin, catchAsync(async (req, res) => {
  const body = assertBody(req.body);
  const update: Record<string, any> = { updatedAt: new Date() };
  if (body.title !== undefined) update.title = boundedString(body.title, "Title", 240);
  if (body.content !== undefined) update.content = boundedString(body.content, "Content", 50000);
  if (body.category !== undefined) update.category = boundedString(body.category, "Category", 100, "General");
  if (body.featured !== undefined) update.featured = booleanValue(body.featured);
  const col = await noticesCol();
  const result = await col.findOneAndUpdate({ _id: parseId(req.params.id) }, { $set: update }, { returnDocument: "after" });
  if (!result) throw new AppError("Notice not found", 404);
  await logActivity(req, "notice.update", "notice", req.params.id);
  ok(res, result);
}));

app.delete("/api/notices/:id", requireAdmin, catchAsync(async (req, res) => {
  const col = await noticesCol();
  const deleted = await col.deleteOne({ _id: parseId(req.params.id) });
  assertDeleted(deleted.deletedCount, "Notice");
  await logActivity(req, "notice.delete", "notice", req.params.id);
  msg(res, "Notice deleted");
}));

app.get("/api/articles", catchAsync(async (req, res) => {
  const col = await articlesCol();
  const { skip, limit, page } = getPagination(req.query.page as string, req.query.limit as string);
  const filter: Filter<Document> = req.user?.role === "admin" ? {} : { published: { $ne: false } };
  const category = queryString(req.query.category, 100); if (category) filter.category = category;
  const total = await col.countDocuments(filter);
  const data = await col.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).toArray();
  paginated(res, data, page, limit, total);
}));

app.get("/api/articles/slug/:slug", catchAsync(async (req, res) => {
  const col = await articlesCol();
  const doc = await col.findOne({ slug: queryString(req.params.slug, 160), published: { $ne: false } });
  if (!doc) throw new AppError("Article not found", 404);
  await col.updateOne({ _id: doc._id }, { $inc: { views: 1 } });
  ok(res, doc);
}));

app.get("/api/articles/:id", catchAsync(async (req, res) => {
  const col = await articlesCol();
  const doc = await col.findOne({ _id: parseId(req.params.id), ...(req.user?.role === "admin" ? {} : { published: { $ne: false } }) });
  if (!doc) throw new AppError("Article not found", 404);
  ok(res, doc);
}));

app.post("/api/articles", requireAdmin, catchAsync(async (req, res) => {
  validateRequired(req.body, ["title", "content"]);
  const col = await articlesCol();
  const content = cleanString(req.body.content);
  const doc = {
    title: cleanString(req.body.title), slug: await uniqueArticleSlug(col, cleanString(req.body.title)), excerpt: boundedString(req.body.excerpt, "Excerpt", 500, truncate(content, 150)),
    content: sanitizeInput(content), coverImage: optionalUrl(req.body.coverImage, "Cover image URL"),
    category: cleanString(req.body.category, "Education"),
    authorId: req.user!.id, authorName: req.user!.name,
    views: 0, published: req.body.published === undefined ? true : booleanValue(req.body.published), createdAt: new Date(), updatedAt: new Date(),
  };
  const result = await col.insertOne(doc);
  await logActivity(req, "article.create", "article", result.insertedId.toString());
  ok(res, { _id: result.insertedId, ...doc }, 201);
}));

app.patch("/api/articles/:id", requireAdmin, catchAsync(async (req, res) => {
  const body = assertBody(req.body);
  const col = await articlesCol();
  const id = parseId(req.params.id);
  const update: Record<string, any> = { updatedAt: new Date() };
  if (body.title !== undefined) {
    update.title = boundedString(body.title, "Title", 240);
    update.slug = await uniqueArticleSlug(col, update.title, id);
  }
  if (body.content !== undefined) update.content = boundedString(body.content, "Content", 100000);
  if (body.excerpt !== undefined) update.excerpt = boundedString(body.excerpt, "Excerpt", 500);
  if (body.category !== undefined) update.category = boundedString(body.category, "Category", 100, "Education");
  if (body.coverImage !== undefined) update.coverImage = optionalUrl(body.coverImage, "Cover image URL");
  if (body.published !== undefined) update.published = booleanValue(body.published);
  const result = await col.findOneAndUpdate({ _id: id }, { $set: update }, { returnDocument: "after" });
  if (!result) throw new AppError("Article not found", 404);
  await logActivity(req, "article.update", "article", req.params.id);
  ok(res, result);
}));

app.delete("/api/articles/:id", requireAdmin, catchAsync(async (req, res) => {
  const col = await articlesCol();
  const deleted = await col.deleteOne({ _id: parseId(req.params.id) });
  assertDeleted(deleted.deletedCount, "Article");
  await logActivity(req, "article.delete", "article", req.params.id);
  msg(res, "Article deleted");
}));

/* ==========================================================================
 * SECTION 26: TEACHERS, GOVERNING BODY, GALLERY, EVENTS, ACHIEVEMENTS
 * ========================================================================== */

app.get("/api/teachers", catchAsync(async (req, res) => {
  const col = await teachersCol();
  const filter: Filter<Document> = {};
  const role = queryString(req.query.role, 40); if (role) filter.role = enumValue(role, ["principal", "vice-principal", "teacher"] as const, "teacher", "Role");
  ok(res, await col.find(filter).sort({ order: 1, createdAt: -1 }).toArray());
}));

app.get("/api/teachers/:id", catchAsync(async (req, res) => {
  const col = await teachersCol();
  const doc = await col.findOne({ _id: parseId(req.params.id) });
  if (!doc) throw new AppError("Teacher not found", 404);
  ok(res, doc);
}));

app.post("/api/teachers", requireAdmin, catchAsync(async (req, res) => {
  validateRequired(req.body, ["name", "role"]);
  const col = await teachersCol();
  const doc = {
    name: cleanString(req.body.name), role: enumValue(req.body.role, ["principal", "vice-principal", "teacher"] as const, "teacher", "Role"),
    designation: cleanString(req.body.designation, "Teacher"), subject: cleanString(req.body.subject),
    image: optionalUrl(req.body.image, "Teacher image URL"), bio: boundedString(req.body.bio, "Biography", 10000),
    email: optionalEmail(req.body.email), phone: boundedString(req.body.phone, "Phone", 60),
    qualification: cleanString(req.body.qualification), experience: cleanString(req.body.experience),
    facebook: cleanString(req.body.facebook), address: cleanString(req.body.address),
    order: numberValue(req.body.order, 999, 0, 100000), createdAt: new Date(), updatedAt: new Date(),
  };
  const result = await col.insertOne(doc);
  await logActivity(req, "teacher.create", "teacher", result.insertedId.toString());
  ok(res, { _id: result.insertedId, ...doc }, 201);
}));

app.patch("/api/teachers/:id", requireAdmin, catchAsync(async (req, res) => {
  const col = await teachersCol();
  const allowed = ["name", "slug", "role", "designation", "subject", "image", "bio", "email", "phone", "qualification", "experience", "facebook", "address", "order"];
  const update: Record<string, any> = { updatedAt: new Date() };
  for (const key of allowed) {
    if (req.body[key] !== undefined) {
      update[key] = key === "order" ? numberValue(req.body[key], 999, 0, 100000)
        : key === "image" ? optionalUrl(req.body[key], "Teacher image URL")
        : key === "role" ? enumValue(req.body[key], ["principal", "vice-principal", "teacher"] as const, "teacher", "Role")
        : key === "email" ? optionalEmail(req.body[key])
        : boundedString(req.body[key], key, key === "bio" ? 10000 : 1000);
    }
  }
  const result = await col.findOneAndUpdate({ _id: parseId(req.params.id) }, { $set: update }, { returnDocument: "after" });
  if (!result) throw new AppError("Teacher not found", 404);
  await logActivity(req, "teacher.update", "teacher", req.params.id);
  ok(res, result);
}));

app.delete("/api/teachers/:id", requireAdmin, catchAsync(async (req, res) => {
  const col = await teachersCol();
  const deleted = await col.deleteOne({ _id: parseId(req.params.id) });
  assertDeleted(deleted.deletedCount, "Teacher");
  await logActivity(req, "teacher.delete", "teacher", req.params.id);
  msg(res, "Teacher deleted");
}));

app.get("/api/governing-body", catchAsync(async (_req, res) => {
  const col = await governingCol();
  ok(res, await col.find({}).sort({ isChairman: -1, order: 1, createdAt: 1 }).toArray());
}));

app.get("/api/governing-body/:id", catchAsync(async (req, res) => {
  const col = await governingCol();
  const doc = await col.findOne({ _id: parseId(req.params.id) });
  if (!doc) throw new AppError("Member not found", 404);
  ok(res, doc);
}));

app.post("/api/governing-body", requireAdmin, catchAsync(async (req, res) => {
  validateRequired(req.body, ["name", "position"]);
  const col = await governingCol();
  if (req.body.isChairman) await col.updateMany({}, { $set: { isChairman: false } });
  const doc = {
    name: cleanString(req.body.name), position: cleanString(req.body.position),
    image: optionalUrl(req.body.image, "Member image URL"), isChairman: booleanValue(req.body.isChairman),
    order: numberValue(req.body.order, 999, 0, 100000), message: boundedString(req.body.message, "Message", 20000), phone: boundedString(req.body.phone, "Phone", 40), email: optionalEmail(req.body.email, "Email"),
    createdAt: new Date(), updatedAt: new Date(),
  };
  const result = await col.insertOne(doc);
  await logActivity(req, "governingBody.create", "governingBody", result.insertedId.toString());
  ok(res, { _id: result.insertedId, ...doc }, 201);
}));

app.patch("/api/governing-body/:id", requireAdmin, catchAsync(async (req, res) => {
  const body = assertBody(req.body);
  const col = await governingCol();
  const id = parseId(req.params.id);
  const update: Record<string, any> = { updatedAt: new Date() };
  if (body.name !== undefined) update.name = boundedString(body.name, "Name", 200);
  if (body.position !== undefined) update.position = boundedString(body.position, "Position", 240);
  if (body.image !== undefined) update.image = optionalUrl(body.image, "Member image URL");
  if (body.isChairman !== undefined) update.isChairman = booleanValue(body.isChairman);
  if (body.order !== undefined) update.order = numberValue(body.order, 999, 0, 100000);
  if (body.message !== undefined) update.message = boundedString(body.message, "Message", 20000);
  if (body.phone !== undefined) update.phone = boundedString(body.phone, "Phone", 40);
  if (body.email !== undefined) update.email = optionalEmail(body.email, "Email");
  if (update.isChairman) await col.updateMany({ _id: { $ne: id } }, { $set: { isChairman: false } });
  const result = await col.findOneAndUpdate({ _id: id }, { $set: update }, { returnDocument: "after" });
  if (!result) throw new AppError("Member not found", 404);
  await logActivity(req, "governingBody.update", "governingBody", req.params.id);
  ok(res, result);
}));

app.delete("/api/governing-body/:id", requireAdmin, catchAsync(async (req, res) => {
  const col = await governingCol();
  const deleted = await col.deleteOne({ _id: parseId(req.params.id) });
  assertDeleted(deleted.deletedCount, "Member");
  await logActivity(req, "governingBody.delete", "governingBody", req.params.id);
  msg(res, "Member removed");
}));

app.get("/api/gallery", catchAsync(async (req, res) => {
  const col = await galleryCol();
  const { skip, limit, page } = getPagination(req.query.page as string, req.query.limit as string);
  const total = await col.countDocuments();
  const data = await col.find({}).sort({ createdAt: -1 }).skip(skip).limit(limit).toArray();
  paginated(res, data, page, limit, total);
}));

app.post("/api/gallery", requireAdmin, catchAsync(async (req, res) => {
  validateRequired(req.body, ["image"]);
  const col = await galleryCol();
  const doc = {
    title: boundedString(req.body.title, "Title", 240, "Untitled"), image: optionalUrl(req.body.image, "Gallery image URL"),
    caption: boundedString(req.body.caption, "Caption", 1000), category: boundedString(req.body.category, "Category", 100, "General"),
    createdAt: new Date(), updatedAt: new Date(),
  };
  const result = await col.insertOne(doc);
  await logActivity(req, "gallery.create", "gallery", result.insertedId.toString());
  ok(res, { _id: result.insertedId, ...doc }, 201);
}));

app.patch("/api/gallery/:id", requireAdmin, catchAsync(async (req, res) => {
  const body = assertBody(req.body);
  const update: Record<string, any> = { updatedAt: new Date() };
  if (body.title !== undefined) update.title = boundedString(body.title, "Title", 240, "Untitled");
  if (body.image !== undefined) update.image = optionalUrl(body.image, "Gallery image URL");
  if (body.caption !== undefined) update.caption = boundedString(body.caption, "Caption", 1000);
  if (body.category !== undefined) update.category = boundedString(body.category, "Category", 100, "General");
  const col = await galleryCol();
  const result = await col.findOneAndUpdate({ _id: parseId(req.params.id) }, { $set: update }, { returnDocument: "after" });
  if (!result) throw new AppError("Image not found", 404);
  await logActivity(req, "gallery.update", "gallery", req.params.id);
  ok(res, result);
}));

app.delete("/api/gallery/:id", requireAdmin, catchAsync(async (req, res) => {
  const col = await galleryCol();
  const deleted = await col.deleteOne({ _id: parseId(req.params.id) });
  assertDeleted(deleted.deletedCount, "Image");
  await logActivity(req, "gallery.delete", "gallery", req.params.id);
  msg(res, "Image deleted");
}));

app.get("/api/events", catchAsync(async (_req, res) => {
  const col = await eventsCol();
  ok(res, await col.find({}).sort({ date: 1 }).toArray());
}));

app.get("/api/events/:id", catchAsync(async (req, res) => {
  const col = await eventsCol();
  const doc = await col.findOne({ _id: parseId(req.params.id) });
  if (!doc) throw new AppError("Event not found", 404);
  ok(res, doc);
}));

app.post("/api/events", requireAdmin, catchAsync(async (req, res) => {
  validateRequired(req.body, ["title", "date"]);
  const col = await eventsCol();
  const doc = {
    title: cleanString(req.body.title), date: cleanString(req.body.date),
    time: cleanString(req.body.time), location: cleanString(req.body.location),
    description: sanitizeInput(cleanString(req.body.description)),
    image: optionalUrl(req.body.image, "Event image URL"), category: boundedString(req.body.category, "Category", 100, "General"),
    createdAt: new Date(), updatedAt: new Date(),
  };
  const result = await col.insertOne(doc);
  await logActivity(req, "event.create", "event", result.insertedId.toString());
  ok(res, { _id: result.insertedId, ...doc }, 201);
}));

app.patch("/api/events/:id", requireAdmin, catchAsync(async (req, res) => {
  const body = assertBody(req.body);
  const update: Record<string, any> = { updatedAt: new Date() };
  for (const key of ["title", "date", "time", "location", "description", "category"] as const) {
    if (body[key] !== undefined) update[key] = boundedString(body[key], key, key === "description" ? 20000 : 500);
  }
  if (body.image !== undefined) update.image = optionalUrl(body.image, "Event image URL");
  const col = await eventsCol();
  const result = await col.findOneAndUpdate({ _id: parseId(req.params.id) }, { $set: update }, { returnDocument: "after" });
  if (!result) throw new AppError("Event not found", 404);
  await logActivity(req, "event.update", "event", req.params.id);
  ok(res, result);
}));

app.delete("/api/events/:id", requireAdmin, catchAsync(async (req, res) => {
  const col = await eventsCol();
  const deleted = await col.deleteOne({ _id: parseId(req.params.id) });
  assertDeleted(deleted.deletedCount, "Event");
  await logActivity(req, "event.delete", "event", req.params.id);
  msg(res, "Event deleted");
}));

app.get("/api/achievements", catchAsync(async (req, res) => {
  const col = await achievementsCol();
  const { skip, limit, page } = getPagination(req.query.page as string, req.query.limit as string);
  const total = await col.countDocuments();
  const data = await col.find({}).sort({ createdAt: -1 }).skip(skip).limit(limit).toArray();
  paginated(res, data, page, limit, total);
}));

app.get("/api/achievements/:id", catchAsync(async (req, res) => {
  const col = await achievementsCol();
  const doc = await col.findOne({ _id: parseId(req.params.id) });
  if (!doc) throw new AppError("Achievement not found", 404);
  ok(res, doc);
}));

app.post("/api/achievements", requireAdmin, catchAsync(async (req, res) => {
  validateRequired(req.body, ["title"]);
  const col = await achievementsCol();
  const doc = {
    title: cleanString(req.body.title), description: sanitizeInput(cleanString(req.body.description)),
    year: cleanString(req.body.year, new Date().getFullYear().toString()),
    image: optionalUrl(req.body.image, "Achievement image URL"), category: boundedString(req.body.category, "Category", 100, "General"),
    createdAt: new Date(), updatedAt: new Date(),
  };
  const result = await col.insertOne(doc);
  await logActivity(req, "achievement.create", "achievement", result.insertedId.toString());
  ok(res, { _id: result.insertedId, ...doc }, 201);
}));

app.patch("/api/achievements/:id", requireAdmin, catchAsync(async (req, res) => {
  const body = assertBody(req.body);
  const update: Record<string, any> = { updatedAt: new Date() };
  for (const key of ["title", "description", "year", "category"] as const) {
    if (body[key] !== undefined) update[key] = boundedString(body[key], key, key === "description" ? 20000 : 500);
  }
  if (body.image !== undefined) update.image = optionalUrl(body.image, "Achievement image URL");
  const col = await achievementsCol();
  const result = await col.findOneAndUpdate({ _id: parseId(req.params.id) }, { $set: update }, { returnDocument: "after" });
  if (!result) throw new AppError("Achievement not found", 404);
  await logActivity(req, "achievement.update", "achievement", req.params.id);
  ok(res, result);
}));

app.delete("/api/achievements/:id", requireAdmin, catchAsync(async (req, res) => {
  const col = await achievementsCol();
  const deleted = await col.deleteOne({ _id: parseId(req.params.id) });
  assertDeleted(deleted.deletedCount, "Achievement");
  await logActivity(req, "achievement.delete", "achievement", req.params.id);
  msg(res, "Achievement deleted");
}));

/* ==========================================================================
 * SECTION 27: CONTACTS, ADMISSIONS, NOTIFICATIONS, ACTIVITY
 * ========================================================================== */

const publicFormLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 30, standardHeaders: true, legacyHeaders: false, message: { success: false, message: "Too many submissions. Please try again later." } });


app.get("/api/reviews", catchAsync(async (_req, res) => {
  const col = await reviewsCol();
  const items = await col.find({ status: "approved" }).sort({ createdAt: -1 }).limit(50).toArray();
  res.json({ success: true, data: { items } });
}));
app.post("/api/reviews", publicFormLimiter, catchAsync(async (req, res) => {
  assertBody(req.body);
  const name = boundedString(req.body.name, "Name", 100);
  const email = optionalEmail(req.body.email);
  const message = boundedString(req.body.message, "Review", 1000);
  const rating = Math.min(5, Math.max(1, Number(req.body.rating) || 5));
  const user = (req as any).user;
  const col = await reviewsCol();
  const doc = { name, email, message, rating, image: cleanString(user?.image || req.body.image), userId: user?.id || "", status: "pending", createdAt: new Date(), updatedAt: new Date() };
  const result = await col.insertOne(doc);
  res.status(201).json({ success: true, message: "Review submitted for admin approval.", data: { _id: result.insertedId } });
}));
app.get("/api/admin/reviews", requireAdmin, catchAsync(async (_req, res) => {
  const col = await reviewsCol();
  const items = await col.find({}).sort({ createdAt: -1 }).limit(500).toArray();
  res.json({ success: true, data: { items } });
}));
app.patch("/api/admin/reviews/:id", requireAdmin, catchAsync(async (req, res) => {
  const status = enumValue(req.body.status, ["pending", "approved", "rejected"] as const, "pending", "Status");
  const col = await reviewsCol();
  const result = await col.updateOne({ _id: new ObjectId(req.params.id) }, { $set: { status, updatedAt: new Date() } });
  if (!result.matchedCount) return res.status(404).json({ success: false, message: "Review not found." });
  res.json({ success: true, message: "Review updated." });
}));
app.delete("/api/admin/reviews/:id", requireAdmin, catchAsync(async (req, res) => {
  const col = await reviewsCol();
  const result = await col.deleteOne({ _id: new ObjectId(req.params.id) });
  if (!result.deletedCount) return res.status(404).json({ success: false, message: "Review not found." });
  res.json({ success: true, message: "Review deleted." });
}));

/* EMS Phase 1: students, academic units, attendance, results, services, admission events. Payment is manual/status-only until a real gateway is connected. */
const emsStudentDoc = (body:any) => ({
  studentId: boundedString(body.studentId,"Student ID",80), photo: optionalUrl(body.photo,"Photo URL") || "",
  name: boundedString(body.name,"Student name",200), roll: boundedString(body.roll,"Roll",40),
  className: boundedString(body.className,"Class",80), section: boundedString(body.section,"Section",80),
  session: boundedString(body.session,"Session",40), shift: enumValue(body.shift,["Morning","Day"] as const,"Day","Shift"),
  department: boundedString(body.department,"Department",80), guardianName: boundedString(body.guardianName,"Guardian name",200),
  guardianPhone: boundedString(body.guardianPhone,"Guardian phone",60), email: optionalEmail(body.email),
  address: boundedString(body.address,"Address",1000), status: enumValue(body.status,["active","inactive","graduated"] as const,"active","Status"),
});
app.get("/api/ems/students", requireAdmin, catchAsync(async(req,res)=>{
  const col=await emsStudentsCol(); const filter:any={};
  for(const k of ["className","section","session","shift","status"]){const v=queryString(req.query[k],80); if(v)filter[k]=v;}
  const q=queryString(req.query.search,120); if(q)filter.$or=[{name:{$regex:escapeRegex(q),$options:"i"}},{roll:{$regex:escapeRegex(q),$options:"i"}},{guardianPhone:{$regex:escapeRegex(q),$options:"i"}}];
  ok(res, await col.find(filter).sort({className:1,section:1,roll:1}).limit(1000).toArray());
}));
app.post("/api/ems/students", requireAdmin, catchAsync(async(req,res)=>{
  assertBody(req.body); validateRequired(req.body,["name","roll","className","section","session"]);
  const col=await emsStudentsCol(); const base=emsStudentDoc(req.body); if(!base.studentId)base.studentId=`NCS-${base.session}-${base.className}-${base.roll}-${randomUUID().slice(0,4).toUpperCase()}`.replace(/\s+/g,"");
  const doc={...base,createdAt:new Date(),updatedAt:new Date()};
  const r=await col.insertOne(doc); res.status(201).json({success:true,message:"Student added.",data:{_id:r.insertedId,...doc}});
}));
app.post("/api/ems/students/import", requireAdmin, catchAsync(async(req,res)=>{
  assertBody(req.body); if(!Array.isArray(req.body.students)||!req.body.students.length)throw new AppError("Students array is required.",400);
  const col=await emsStudentsCol(); let imported=0, skipped=0;
  for(const row of req.body.students.slice(0,1000)){
    if(!isRecord(row)||!cleanString(row.name)||!cleanString(row.roll)||!cleanString(row.className)){skipped++;continue;}
    const base=emsStudentDoc({section:"Ka",session:"2027",...row});
    if(!base.studentId)base.studentId=`NCS-${base.session}-${base.className}-${base.roll}-${randomUUID().slice(0,4).toUpperCase()}`.replace(/\s+/g,"");
    try{await col.insertOne({...base,createdAt:new Date(),updatedAt:new Date()});imported++;}catch{skipped++;}
  }
  res.json({success:true,message:`Imported ${imported} students. Skipped ${skipped}.`,data:{imported,skipped}});
}));
app.patch("/api/ems/students/:id", requireAdmin, catchAsync(async(req,res)=>{
  assertBody(req.body); const col=await emsStudentsCol();
  const r=await col.updateOne({_id:parseId(req.params.id)},{$set:{...emsStudentDoc(req.body),updatedAt:new Date()}});
  if(!r.matchedCount)throw new AppError("Student not found",404); msg(res,"Student updated");
}));
app.delete("/api/ems/students/:id", requireAdmin, catchAsync(async(req,res)=>{
  const col=await emsStudentsCol(); const r=await col.deleteOne({_id:parseId(req.params.id)}); assertDeleted(r.deletedCount,"Student"); msg(res,"Student deleted");
}));
app.get("/api/ems/academic-units", catchAsync(async(req,res)=>{
  const col=await emsUnitsCol(); const filter:any={}; const t=queryString(req.query.type,40); if(t)filter.type=t;
  ok(res, await col.find(filter).sort({type:1,order:1,name:1}).limit(500).toArray());
}));
app.post("/api/ems/academic-units", requireAdmin, catchAsync(async(req,res)=>{
  assertBody(req.body); validateRequired(req.body,["type","name"]); const col=await emsUnitsCol();
  const doc={type:enumValue(req.body.type,["class","section","session","shift","department"] as const,"class","Type"),name:boundedString(req.body.name,"Name",120),order:numberValue(req.body.order,0,0,100000),active:booleanValue(req.body.active ?? true),createdAt:new Date(),updatedAt:new Date()};
  const r=await col.insertOne(doc); res.status(201).json({success:true,message:"Academic unit added.",data:{_id:r.insertedId,...doc}});
}));
app.patch("/api/ems/academic-units/:id", requireAdmin, catchAsync(async(req,res)=>{
  assertBody(req.body); const col=await emsUnitsCol(); const update:any={updatedAt:new Date()};
  if(req.body.name!==undefined)update.name=boundedString(req.body.name,"Name",120);
  if(req.body.order!==undefined)update.order=numberValue(req.body.order,0,0,100000);
  if(req.body.active!==undefined)update.active=booleanValue(req.body.active);
  const r=await col.updateOne({_id:parseId(req.params.id)},{$set:update}); if(!r.matchedCount)throw new AppError("Academic unit not found",404); msg(res,"Academic unit updated");
}));
app.delete("/api/ems/academic-units/:id", requireAdmin, catchAsync(async(req,res)=>{
  const col=await emsUnitsCol(); const r=await col.deleteOne({_id:parseId(req.params.id)}); assertDeleted(r.deletedCount,"Academic unit"); msg(res,"Academic unit deleted");
}));
app.get("/api/ems/attendance", requireAdmin, catchAsync(async(req,res)=>{
  const col=await emsAttendanceCol(); const filter:any={};
  for(const k of ["date","className","section","session","shift"]){const v=queryString(req.query[k],80); if(v)filter[k]=v;}
  ok(res, await col.find(filter).sort({roll:1}).limit(1000).toArray());
}));
app.post("/api/ems/attendance", requireAdmin, catchAsync(async(req,res)=>{
  assertBody(req.body); validateRequired(req.body,["date","records"]); if(!Array.isArray(req.body.records)||!req.body.records.length)throw new AppError("Attendance records are required.",400);
  const col=await emsAttendanceCol(); const date=boundedString(req.body.date,"Date",20); let saved=0;
  for(const rec of req.body.records.slice(0,500)){
    if(!isRecord(rec)||!cleanString(rec.studentId))continue;
    const doc={studentId:boundedString(rec.studentId,"Student",80),studentName:boundedString(rec.studentName,"Student name",200),roll:boundedString(rec.roll,"Roll",40),date,className:boundedString(rec.className||req.body.className,"Class",80),section:boundedString(rec.section||req.body.section,"Section",80),session:boundedString(rec.session||req.body.session,"Session",40),shift:boundedString(rec.shift||req.body.shift,"Shift",40),status:enumValue(rec.status,["present","absent","late","leave"] as const,"present","Status"),updatedAt:new Date()};
    await col.updateOne({date,className:doc.className,section:doc.section,studentId:doc.studentId},{$set:doc,$setOnInsert:{createdAt:new Date()}},{upsert:true}); saved++;
  }
  res.json({success:true,message:`Attendance saved for ${saved} students.`,data:{saved}});
}));
app.get("/api/ems/attendance/summary", requireAdmin, catchAsync(async(req,res)=>{
  const col=await emsAttendanceCol(); const filter:any={};
  for(const k of ["date","className","section","session","shift"]){const v=queryString(req.query[k],80); if(v)filter[k]=v;}
  const records=await col.find(filter).sort({date:-1,roll:1}).limit(2000).toArray();
  const summary={total:records.length,present:0,absent:0,late:0,leave:0} as any;
  for(const r of records)if(summary[r.status]!==undefined)summary[r.status]++;
  summary.attendanceRate=summary.total?Math.round(((summary.present+summary.late)/summary.total)*1000)/10:0;
  ok(res,{summary,records});
}));
app.delete("/api/ems/attendance/:id", requireAdmin, catchAsync(async(req,res)=>{
  const col=await emsAttendanceCol(); const r=await col.deleteOne({_id:parseId(req.params.id)}); assertDeleted(r.deletedCount,"Attendance record"); msg(res,"Attendance record deleted");
}));
const emsResultDoc=(body:any)=>({studentName:boundedString(body.studentName,"Student name",200),roll:boundedString(body.roll,"Roll",40),className:boundedString(body.className,"Class",80),section:boundedString(body.section,"Section",80),session:boundedString(body.session,"Session",40),shift:enumValue(body.shift,["Morning","Day"] as const,"Day","Shift"),examName:boundedString(body.examName,"Exam",160),totalMarks:numberValue(body.totalMarks,0,0,100000),obtainedMarks:numberValue(body.obtainedMarks,0,0,100000),gpa:numberValue(body.gpa,0,0,5),grade:boundedString(body.grade,"Grade",20),position:boundedString(body.position,"Position",40),remarks:boundedString(body.remarks,"Remarks",1000),published:booleanValue(body.published ?? true)});
app.get("/api/ems/results/lookup", catchAsync(async(req,res)=>{
  const col=await emsResultsCol(); const filter:any={published:true};
  for(const k of ["className","section","session","examName","roll","shift"]){const v=queryString(req.query[k],120); if(v)filter[k]=v;}
  if(!filter.roll||!filter.className)throw new AppError("Class and roll are required.",400);
  const doc=await col.findOne(filter,{sort:{createdAt:-1}}); if(!doc)throw new AppError("Result not found. Please check the information.",404); ok(res,doc);
}));
app.get("/api/ems/results/merit", catchAsync(async(req,res)=>{
  const col=await emsResultsCol(); const filter:any={published:true};
  for(const k of ["className","section","session","examName","shift"]){const v=queryString(req.query[k],120); if(v)filter[k]=v;}
  const items=await col.find(filter).sort({obtainedMarks:-1,gpa:-1,roll:1}).limit(500).toArray();
  ok(res,items.map((r:any,i:number)=>({...r,meritPosition:i+1})));
}));
app.get("/api/ems/results", requireAdmin, catchAsync(async(req,res)=>{
  const col=await emsResultsCol(); const filter:any={}; for(const k of ["className","section","session","examName"]){const v=queryString(req.query[k],120); if(v)filter[k]=v;}
  ok(res, await col.find(filter).sort({createdAt:-1}).limit(1000).toArray());
}));
app.post("/api/ems/results", requireAdmin, catchAsync(async(req,res)=>{
  assertBody(req.body); validateRequired(req.body,["studentName","roll","className","examName"]); const col=await emsResultsCol();
  const doc={...emsResultDoc(req.body),createdAt:new Date(),updatedAt:new Date()}; const r=await col.insertOne(doc);
  res.status(201).json({success:true,message:"Result added.",data:{_id:r.insertedId,...doc}});
}));
app.patch("/api/ems/results/:id", requireAdmin, catchAsync(async(req,res)=>{
  assertBody(req.body); const col=await emsResultsCol(); const r=await col.updateOne({_id:parseId(req.params.id)},{$set:{...emsResultDoc(req.body),updatedAt:new Date()}});
  if(!r.matchedCount)throw new AppError("Result not found",404); msg(res,"Result updated");
}));
app.delete("/api/ems/results/:id", requireAdmin, catchAsync(async(req,res)=>{
  const col=await emsResultsCol(); const r=await col.deleteOne({_id:parseId(req.params.id)}); assertDeleted(r.deletedCount,"Result"); msg(res,"Result deleted");
}));
app.post("/api/ems/services", publicFormLimiter, catchAsync(async(req,res)=>{
  assertBody(req.body); validateRequired(req.body,["serviceType","applicantName","phone"]); const col=await emsServicesCol();
  const trackingId=`NCS-SVC-${Date.now().toString(36).toUpperCase()}-${randomUUID().slice(0,6).toUpperCase()}`;
  const doc={trackingId,serviceType:boundedString(req.body.serviceType,"Service",160),applicantName:boundedString(req.body.applicantName,"Applicant name",200),className:boundedString(req.body.className,"Class",80),roll:boundedString(req.body.roll,"Roll",40),phone:boundedString(req.body.phone,"Phone",60),email:optionalEmail(req.body.email),details:boundedString(req.body.details,"Details",5000),status:"pending",paymentStatus:"unpaid",feeAmount:numberValue(req.body.feeAmount,0,0,1000000),createdAt:new Date(),updatedAt:new Date()};
  const r=await col.insertOne(doc); await createNotification("New Service Application",`${doc.applicantName} requested ${doc.serviceType}.`);
  res.status(201).json({success:true,message:"Service application submitted.",data:{_id:r.insertedId,trackingId,paymentStatus:doc.paymentStatus}});
}));
app.get("/api/ems/services", requireAdmin, catchAsync(async(req,res)=>{
  const col=await emsServicesCol(); const filter:any={}; const st=queryString(req.query.status,40); if(st)filter.status=st;
  ok(res, await col.find(filter).sort({createdAt:-1}).limit(1000).toArray());
}));
app.patch("/api/ems/services/:id", requireAdmin, catchAsync(async(req,res)=>{
  assertBody(req.body); const col=await emsServicesCol(); const update:any={updatedAt:new Date()};
  if(req.body.status!==undefined)update.status=enumValue(req.body.status,["pending","approved","rejected","completed"] as const,"pending","Status");
  if(req.body.paymentStatus!==undefined)update.paymentStatus=enumValue(req.body.paymentStatus,["unpaid","pending","paid","waived"] as const,"unpaid","Payment status");
  if(req.body.feeAmount!==undefined)update.feeAmount=numberValue(req.body.feeAmount,0,0,1000000);
  const r=await col.updateOne({_id:parseId(req.params.id)},{$set:update}); if(!r.matchedCount)throw new AppError("Service application not found",404); msg(res,"Service application updated");
}));
app.delete("/api/ems/services/:id", requireAdmin, catchAsync(async(req,res)=>{
  const col=await emsServicesCol(); const r=await col.deleteOne({_id:parseId(req.params.id)}); assertDeleted(r.deletedCount,"Service application"); msg(res,"Service application deleted");
}));
app.get("/api/ems/admission-events", catchAsync(async(_req,res)=>{
  const col=await emsAdmissionEventsCol(); ok(res, await col.find({active:true}).sort({endDate:1}).limit(100).toArray());
}));
app.post("/api/ems/admission-events", requireAdmin, catchAsync(async(req,res)=>{
  assertBody(req.body); validateRequired(req.body,["title","className","session"]); const col=await emsAdmissionEventsCol();
  const doc={title:boundedString(req.body.title,"Title",240),className:boundedString(req.body.className,"Class",80),shift:enumValue(req.body.shift,["Morning","Day"] as const,"Day","Shift"),session:boundedString(req.body.session,"Session",40),department:boundedString(req.body.department,"Department",80),endDate:boundedString(req.body.endDate,"End date",40),applicationFee:numberValue(req.body.applicationFee,150,0,1000000),active:booleanValue(req.body.active ?? true),createdAt:new Date(),updatedAt:new Date()};
  const r=await col.insertOne(doc); res.status(201).json({success:true,message:"Admission event added.",data:{_id:r.insertedId,...doc}});
}));
app.patch("/api/ems/admission-events/:id", requireAdmin, catchAsync(async(req,res)=>{
  assertBody(req.body); const col=await emsAdmissionEventsCol(); const update:any={updatedAt:new Date()};
  for(const k of ["title","className","session","department","endDate"])if(req.body[k]!==undefined)update[k]=boundedString(req.body[k],k,240);
  if(req.body.shift!==undefined)update.shift=enumValue(req.body.shift,["Morning","Day"] as const,"Day","Shift");
  if(req.body.applicationFee!==undefined)update.applicationFee=numberValue(req.body.applicationFee,150,0,1000000);
  if(req.body.active!==undefined)update.active=booleanValue(req.body.active);
  const r=await col.updateOne({_id:parseId(req.params.id)},{$set:update}); if(!r.matchedCount)throw new AppError("Admission event not found",404); msg(res,"Admission event updated");
}));
app.delete("/api/ems/admission-events/:id", requireAdmin, catchAsync(async(req,res)=>{
  const col=await emsAdmissionEventsCol(); const r=await col.deleteOne({_id:parseId(req.params.id)}); assertDeleted(r.deletedCount,"Admission event"); msg(res,"Admission event deleted");
}));

const emsContentDoc=(body:any)=>({title:boundedString(body.title,"Title",240),className:boundedString(body.className,"Class",80),section:boundedString(body.section,"Section",80),session:boundedString(body.session,"Session",40),shift:enumValue(body.shift,["Morning","Day"] as const,"Day","Shift"),department:boundedString(body.department,"Department",80),day:boundedString(body.day,"Day",40),period:boundedString(body.period,"Period",40),time:boundedString(body.time,"Time",80),subject:boundedString(body.subject,"Subject",160),teacher:boundedString(body.teacher,"Teacher",200),description:boundedString(body.description,"Description",5000),fileUrl:optionalUrl(body.fileUrl,"File URL")||"",order:numberValue(body.order,0,0,100000),active:booleanValue(body.active ?? true)});
for(const [route,colFn,label] of [["routine",emsRoutineCol,"Routine"],["syllabus",emsSyllabusCol,"Syllabus"]] as const){
  app.get(`/api/ems/${route}`, catchAsync(async(req,res)=>{
    const col=await colFn(); const filter:any={};
    if(req.query.all!=="1")filter.active=true;
    for(const k of ["className","section","session","shift","department","day","subject"]){const v=queryString(req.query[k],120); if(v)filter[k]=v;}
    ok(res, await col.find(filter).sort({order:1,day:1,period:1,subject:1,createdAt:-1}).limit(1000).toArray());
  }));
  app.post(`/api/ems/${route}`, requireAdmin, catchAsync(async(req,res)=>{
    assertBody(req.body); validateRequired(req.body,["title"]); const col=await colFn();
    const doc={...emsContentDoc(req.body),createdAt:new Date(),updatedAt:new Date()}; const r=await col.insertOne(doc);
    res.status(201).json({success:true,message:`${label} item added.`,data:{_id:r.insertedId,...doc}});
  }));
  app.patch(`/api/ems/${route}/:id`, requireAdmin, catchAsync(async(req,res)=>{
    assertBody(req.body); const col=await colFn(); const r=await col.updateOne({_id:parseId(req.params.id)},{$set:{...emsContentDoc(req.body),updatedAt:new Date()}});
    if(!r.matchedCount)throw new AppError(`${label} item not found`,404); msg(res,`${label} item updated`);
  }));
  app.delete(`/api/ems/${route}/:id`, requireAdmin, catchAsync(async(req,res)=>{
    const col=await colFn(); const r=await col.deleteOne({_id:parseId(req.params.id)}); assertDeleted(r.deletedCount,`${label} item`); msg(res,`${label} item deleted`);
  }));
}
const normalizePhone=(v:any)=>String(v||"").replace(/\D/g,"").replace(/^88/,"");
app.get("/api/ems/student-portal", publicFormLimiter, catchAsync(async(req,res)=>{
  const idOrRoll=queryString(req.query.studentId,80)||queryString(req.query.roll,80);
  const phone=normalizePhone(queryString(req.query.phone,60));
  if(!idOrRoll||!phone)throw new AppError("Student ID or roll and guardian phone are required.",400);
  const col=await emsStudentsCol();
  const candidates=await col.find({$or:[{studentId:idOrRoll},{roll:idOrRoll}]}).limit(50).toArray();
  const student=candidates.find((s:any)=>normalizePhone(s.guardianPhone)===phone);
  if(!student)throw new AppError("Student not found. Please check ID/roll and guardian phone.",404);
  const attCol=await emsAttendanceCol(); const attendance=await attCol.find({studentId:String(student._id)}).sort({date:-1}).limit(500).toArray();
  const summary={total:attendance.length,present:0,absent:0,late:0,leave:0} as any;
  for(const r of attendance)if(summary[r.status]!==undefined)summary[r.status]++;
  summary.attendanceRate=summary.total?Math.round(((summary.present+summary.late)/summary.total)*1000)/10:0;
  const resCol=await emsResultsCol();
  const results=await resCol.find({published:true,roll:student.roll,className:student.className,section:student.section,session:student.session}).sort({createdAt:-1}).limit(100).toArray();
  const {guardianPhone,email,address,...safeStudent}=student;
  ok(res,{student:safeStudent,attendanceSummary:summary,recentAttendance:attendance.slice(0,30),results});
}));
app.get("/api/admissions/admit-card", publicFormLimiter, catchAsync(async(req,res)=>{
  const trackingId=queryString(req.query.trackingId,80); const phone=queryString(req.query.phone,60);
  if(!trackingId||!phone)throw new AppError("Tracking ID and phone are required.",400);
  const col=await admissionsCol(); const doc=await col.findOne({trackingId,phone});
  if(!doc)throw new AppError("Application not found. Please check tracking ID and phone.",404);
  if(doc.status!=="approved"||!["paid","waived"].includes(doc.paymentStatus||"unpaid"))throw new AppError(`Admit card is not available yet. Application status: ${doc.status}. Payment status: ${doc.paymentStatus||"unpaid"}.`,403);
  ok(res,{trackingId:doc.trackingId,studentName:doc.studentName,fatherName:doc.fatherName,motherName:doc.motherName,classApplyingFor:doc.classApplyingFor,shift:doc.shift||"",session:doc.session||"",department:doc.department||"",guardianName:doc.guardianName||"",phone:doc.phone,photo:doc.profileImage||doc.passportPhotosImage||"",eventId:doc.eventId||"",medium:doc.medium||"Bangla",level:doc.level||"",gender:doc.gender||"",quota:doc.quota||"",status:doc.status,paymentStatus:doc.paymentStatus,applicationFee:doc.applicationFee ?? 150});
}));
app.get("/api/admissions/track", catchAsync(async(req,res)=>{
  const trackingId=queryString(req.query.trackingId,80); const phone=queryString(req.query.phone,60);
  if(!trackingId||!phone)throw new AppError("Tracking ID and phone are required.",400);
  const col=await admissionsCol(); const doc=await col.findOne({trackingId,phone});
  if(!doc)throw new AppError("Application not found. Please check tracking ID and phone.",404);
  ok(res,{trackingId:doc.trackingId,studentName:doc.studentName,classApplyingFor:doc.classApplyingFor,shift:doc.shift||"",session:doc.session||"",department:doc.department||"",guardianName:doc.guardianName||"",eventId:doc.eventId||"",medium:doc.medium||"Bangla",level:doc.level||"",status:doc.status,paymentStatus:doc.paymentStatus||"unpaid",applicationFee:doc.applicationFee ?? 150,createdAt:doc.createdAt});
}));

app.post("/api/contacts", publicFormLimiter, catchAsync(async (req, res) => {
  validateRequired(req.body, ["name", "email", "message"]);
  const col = await contactsCol();
  const doc = {
    name: boundedString(req.body.name, "Name", 200), email: optionalEmail(req.body.email),
    phone: boundedString(req.body.phone, "Phone", 60), subject: boundedString(req.body.subject, "Subject", 240),
    message: boundedString(req.body.message, "Message", 10000),
    status: "new" as const, createdAt: new Date(), updatedAt: new Date(),
  };
  await col.insertOne(doc);
  await createNotification("New Contact Message", `${doc.name} sent a message.`);
  msg(res, "Message sent successfully", 201);
}));

app.get("/api/contacts", requireAdmin, catchAsync(async (req, res) => {
  const col = await contactsCol();
  const { skip, limit, page } = getPagination(req.query.page as string, req.query.limit as string);
  const filter: Filter<Document> = {};
  const status = queryString(req.query.status, 40); if (status) filter.status = status;
  const total = await col.countDocuments(filter);
  const data = await col.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).toArray();
  paginated(res, data, page, limit, total);
}));

app.patch("/api/contacts/:id", requireAdmin, catchAsync(async (req, res) => {
  const col = await contactsCol();
  const status = enumValue(req.body.status, ["new", "read", "replied", "archived"] as const, "read", "Status");
  const result = await col.updateOne({ _id: parseId(req.params.id) }, { $set: { status, updatedAt: new Date() } });
  if (result.matchedCount === 0) throw new AppError("Message not found", 404);
  msg(res, "Status updated");
}));

app.delete("/api/contacts/:id", requireAdmin, catchAsync(async (req, res) => {
  const col = await contactsCol();
  const deleted = await col.deleteOne({ _id: parseId(req.params.id) });
  assertDeleted(deleted.deletedCount, "Message");
  await logActivity(req, "contact.delete", "contact", req.params.id);
  msg(res, "Message deleted");
}));

app.post("/api/admissions", publicFormLimiter, catchAsync(async (req, res) => {
  assertBody(req.body);
  // Backward compatible: old form required 4 documents; new EMS form requires profile picture.
  validateRequired(req.body, ["studentName", "fatherName", "motherName", "classApplyingFor", "phone"]);
  const profileImage = optionalUrl(req.body.profileImage || req.body.passportPhotosImage, "Profile picture URL") || "";
  if (!profileImage) throw new AppError("Profile picture is required.", 400);
  const col = await admissionsCol();
  const str=(k:string,label:string,max=500)=>boundedString(req.body[k],label,max);
  const presentAddress = str("presentAddress","Present address",1000) || str("currentAddress","Current address",1000);
  const permanentDetail = str("permanentAddressDetail","Permanent address",1000) || str("permanentAddress","Permanent address",1000);
  const doc:any = {
    studentName: str("studentName","Student name",200), fatherName: str("fatherName","Father name",200),
    motherName: str("motherName","Mother name",200), birthDate: str("birthDate","Birth date",40),
    bloodGroup: str("bloodGroup","Blood group",20), classApplyingFor: str("classApplyingFor","Class applying for",80),
    previousClass: str("previousClass","Previous class",80), phone: str("phone","Phone",60),
    email: optionalEmail(req.body.email), currentAddress: presentAddress, permanentAddress: permanentDetail,
    birthCertificateImage: optionalUrl(req.body.birthCertificateImage, "Birth certificate image URL") || "",
    previousSchoolCertificateImage: optionalUrl(req.body.previousSchoolCertificateImage, "Previous school certificate image URL") || "",
    passportPhotosImage: profileImage, profileImage,
    parentNidImage: optionalUrl(req.body.parentNidImage, "Parent NID image URL") || "",
    status: "pending", trackingId: `NCS-ADM-${Date.now().toString(36).toUpperCase()}-${randomUUID().slice(0,6).toUpperCase()}`,
    eventId: str("eventId","Admission event",80), medium: enumValue(req.body.medium,["Bangla","English"] as const,"Bangla","Medium"),
    level: str("level","Education level",80), shift: enumValue(req.body.shift,["Morning","Day"] as const,"Day","Shift"),
    session: str("session","Session",40), department: str("department","Department",80),
    gender: enumValue(req.body.gender,["Male","Female","Other",""] as const,"","Gender"),
    religion: str("religion","Religion",60), nationality: str("nationality","Nationality",80) || "Bangladeshi",
    maritalStatus: str("maritalStatus","Marital status",40), birthCertificateNumber: str("birthCertificateNumber","Birth certificate number",60),
    fatherPhone: str("fatherPhone","Father phone",60), fatherNid: str("fatherNid","Father NID",60),
    fatherImage: optionalUrl(req.body.fatherImage,"Father image URL") || "",
    motherPhone: str("motherPhone","Mother phone",60), motherNid: str("motherNid","Mother NID",60),
    motherImage: optionalUrl(req.body.motherImage,"Mother image URL") || "",
    guardianType: enumValue(req.body.guardianType,["Father","Mother","Relative",""] as const,"","Guardian type"),
    guardianName: str("guardianName","Guardian name",200), guardianPhone: str("guardianPhone","Guardian phone",60),
    guardianRelation: str("guardianRelation","Guardian relation",120),
    presentDivision: str("presentDivision","Present division",80), presentDistrict: str("presentDistrict","Present district",80),
    presentUpazila: str("presentUpazila","Present upazila",80), presentPostOffice: str("presentPostOffice","Present post office",120), presentAddress,
    permanentDivision: str("permanentDivision","Permanent division",80), permanentDistrict: str("permanentDistrict","Permanent district",80),
    permanentUpazila: str("permanentUpazila","Permanent upazila",80), permanentPostOffice: str("permanentPostOffice","Permanent post office",120), permanentAddressDetail: permanentDetail,
    fatherOccupation: str("fatherOccupation","Father occupation",120),
    parentLandAmount: numberValue(req.body.parentLandAmount,0,0,100000000),
    guardianYearlyIncome: numberValue(req.body.guardianYearlyIncome,0,0,1000000000),
    studentCategory: enumValue(req.body.studentCategory,["Civil","Defense",""] as const,"Civil","Student category"),
    quota: enumValue(req.body.quota,["Not Applicable","Freedom Fighter","Disability","Ethnic Minority",""] as const,"Not Applicable","Quota"),
    paymentStatus: "unpaid", applicationFee: 150, createdAt: new Date(), updatedAt: new Date(),
  };
  // Fee comes from selected active event when supplied; never trust client fee.
  if (doc.eventId) { try { const evCol=await emsAdmissionEventsCol(); const ev=await evCol.findOne({_id:parseId(doc.eventId),active:true}); if(ev) doc.applicationFee=numberValue(ev.applicationFee,150,0,1000000); } catch {} }
  const inserted = await col.insertOne(doc);
  await createNotification("New Admission", `${doc.studentName} applied for ${doc.classApplyingFor}.`);
  res.status(201).json({ success: true, message: "Application submitted successfully", data: { _id: inserted.insertedId, trackingId: doc.trackingId, status: doc.status, paymentStatus: doc.paymentStatus, applicationFee: doc.applicationFee } });
}));

app.get("/api/admissions", requireAdmin, catchAsync(async (req, res) => {
  const col = await admissionsCol();
  const filter: Filter<Document> = {};
  const status = queryString(req.query.status, 40); if (status) filter.status = status;
  for (const k of ["classApplyingFor","shift","session","department","paymentStatus","eventId"]) { const v=queryString(req.query[k],120); if(v) filter[k]=v; }
  ok(res, await col.find(filter).sort({ createdAt: -1 }).limit(2000).toArray());
}));

app.get("/api/admissions/:id", requireAdmin, catchAsync(async (req, res) => {
  const col = await admissionsCol();
  const doc = await col.findOne({ _id: parseId(req.params.id) });
  if (!doc) throw new AppError("Application not found", 404);
  ok(res, doc);
}));

app.patch("/api/admissions/:id", requireAdmin, catchAsync(async (req, res) => {
  assertBody(req.body); const update:any={updatedAt:new Date()};
  if(req.body.status!==undefined){ if(!["pending","approved","rejected"].includes(req.body.status))throw new AppError("Invalid status",400); update.status=req.body.status; }
  if(req.body.paymentStatus!==undefined)update.paymentStatus=enumValue(req.body.paymentStatus,["unpaid","pending","paid","waived"] as const,"unpaid","Payment status");
  if(req.body.applicationFee!==undefined)update.applicationFee=numberValue(req.body.applicationFee,150,0,1000000);
  const col = await admissionsCol();
  const result = await col.updateOne({ _id: parseId(req.params.id) }, { $set: update });
  if (result.matchedCount === 0) throw new AppError("Application not found", 404);
  await logActivity(req, "admission.update", "admission", req.params.id, update);
  msg(res, "Application updated");
}));

app.delete("/api/admissions/:id", requireAdmin, catchAsync(async (req, res) => {
  const col = await admissionsCol();
  const deleted = await col.deleteOne({ _id: parseId(req.params.id) });
  assertDeleted(deleted.deletedCount, "Application");
  await logActivity(req, "admission.delete", "admission", req.params.id);
  msg(res, "Application deleted");
}));

app.get("/api/notifications", requireAdmin, catchAsync(async (req, res) => {
  const col = await notificationsCol();
  const { skip, limit } = getPagination(req.query.page as string, req.query.limit as string);
  ok(res, await col.find({}).sort({ createdAt: -1 }).skip(skip).limit(limit).toArray());
}));

app.post("/api/notifications/:id/read", requireAdmin, catchAsync(async (req, res) => {
  const col = await notificationsCol();
  const result = await col.updateOne({ _id: parseId(req.params.id) }, { $set: { read: true, readAt: new Date() } });
  if (result.matchedCount === 0) throw new AppError("Notification not found", 404);
  msg(res, "Marked as read");
}));

app.delete("/api/notifications/:id", requireAdmin, catchAsync(async (req, res) => {
  const col = await notificationsCol();
  const deleted = await col.deleteOne({ _id: parseId(req.params.id) });
  assertDeleted(deleted.deletedCount, "Notification");
  msg(res, "Notification deleted");
}));

app.get("/api/activity", requireAdmin, catchAsync(async (req, res) => {
  const col = await activityCol();
  const { skip, limit, page } = getPagination(req.query.page as string, req.query.limit as string);
  const total = await col.countDocuments();
  const data = await col.find({}).sort({ createdAt: -1 }).skip(skip).limit(limit).toArray();
  paginated(res, data, page, limit, total);
}));

/* ==========================================================================
 * SECTION 28: SEARCH, EXPORT, UPLOAD, IMAGE PROXY
 * ========================================================================== */

app.get("/api/search", catchAsync(async (req, res) => {
  const q = queryString(req.query.q, 120);
  if (!q) return ok(res, { teachers: [], articles: [], notices: [], events: [], query: "", counts: { teachers: 0, articles: 0, notices: 0, events: 0 } });
  const safeRegex = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
  const [tCol, aCol, nCol, eCol] = await Promise.all([teachersCol(), articlesCol(), noticesCol(), eventsCol()]);
  const [teachers, articles, notices, events] = await Promise.all([
    tCol.find({ $or: [{ name: safeRegex }, { subject: safeRegex }, { bio: safeRegex }, { email: safeRegex }, { qualification: safeRegex }, { facebook: safeRegex }, { address: safeRegex }] }).limit(10).toArray(),
    aCol.find({ published: { $ne: false }, $or: [{ title: safeRegex }, { content: safeRegex }, { category: safeRegex }] }).limit(10).toArray(),
    nCol.find({ $or: [{ title: safeRegex }, { content: safeRegex }, { category: safeRegex }] }).limit(10).toArray(),
    eCol.find({ $or: [{ title: safeRegex }, { description: safeRegex }, { location: safeRegex }] }).limit(10).toArray(),
  ]);
  ok(res, { teachers, articles, notices, events, query: q, counts: { teachers: teachers.length, articles: articles.length, notices: notices.length, events: events.length } });
}));

const EXPORTABLE = ["notices", "articles", "teachers", "governingBody", "gallery", "events", "achievements", "admissions", "contacts"];

app.get("/api/export/:collection", requireAdmin, catchAsync(async (req, res) => {
  const name = req.params.collection;
  if (!EXPORTABLE.includes(name)) throw new AppError(`Collection not exportable: ${name}`, 400);
  const db = await getDB();
  const data = await db.collection(name).find({}).limit(5000).toArray();
  await logActivity(req, "data.export", name, undefined, { count: data.length });
  res.setHeader("Content-Disposition", `attachment; filename="${name}-${Date.now()}.json"`);
  res.setHeader("Content-Type", "application/json");
  res.json(data);
}));

const publicUploadLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 20, standardHeaders: true, legacyHeaders: false, message: { success: false, message: "Too many uploads. Please try again later." } });

async function uploadImageToImgBB(file: Express.Multer.File): Promise<{ url: string; displayUrl: string }> {
  if (!IMGBB_API_KEY) throw new AppError("Image upload is not configured.", 503);
  const signature = file.buffer.subarray(0, 12);
  const isJpeg = signature[0] === 0xff && signature[1] === 0xd8 && signature[2] === 0xff;
  const isPng = signature.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const isWebp = signature.subarray(0, 4).toString("ascii") === "RIFF" && signature.subarray(8, 12).toString("ascii") === "WEBP";
  if (!isJpeg && !isPng && !isWebp) throw new AppError("Invalid image file. Use a real JPG, PNG, or WebP image.", 415);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45_000);
  try {
    const form = new FormData();
    form.append("image", file.buffer.toString("base64"));
    const endpoint = new URL("https://api.imgbb.com/1/upload");
    endpoint.searchParams.set("key", IMGBB_API_KEY);
    const response = await fetch(endpoint, { method: "POST", body: form, signal: controller.signal });
    const payload: any = await response.json().catch(() => null);
    const url = payload?.data?.url;
    if (!response.ok || payload?.success !== true || !url) {
      throw new AppError(payload?.error?.message || `ImgBB upload failed. HTTP ${response.status}`, 502);
    }
    return { url, displayUrl: payload.data.display_url || url };
  } catch (error: any) {
    if (error instanceof AppError) throw error;
    if (controller.signal.aborted) throw new AppError("Image upload timed out. Please try again.", 504);
    throw new AppError("Unable to connect to the image service. Please try again.", 502);
  } finally {
    clearTimeout(timeout);
  }
}

app.post("/api/upload/public", publicUploadLimiter, upload.single("image"), catchAsync(async (req, res) => {
  if (!req.file) throw new AppError("No image file provided. Use field 'image'.", 400);
  const uploaded = await uploadImageToImgBB(req.file);
  return res.status(200).json({ success: true, url: uploaded.url, data: uploaded });
}));

app.post("/api/upload", requireAdmin, upload.single("image"), catchAsync(async (req, res) => {
  if (!req.file) throw new AppError("No image file provided. Use field 'image'.", 400);
  const uploaded = await uploadImageToImgBB(req.file);
  await logActivity(req, "image.upload", "gallery");
  ok(res, uploaded);
}));

const IMAGE_PROXY_HOSTS = new Set(["i.ibb.co.com", "i.ibb.co", "imgbb.com", "images.unsplash.com"]);
const imageProxyLimiter = rateLimit({ windowMs: 60 * 1000, max: 60, standardHeaders: true, legacyHeaders: false, message: { success: false, message: "Too many image proxy requests." } });

app.get("/api/proxy/image", imageProxyLimiter, catchAsync(async (req, res) => {
  const rawUrl = String(req.query.url || "").trim();
  if (!rawUrl) throw new AppError("Missing 'url' query parameter", 400);
  let parsed: URL;
  try { parsed = new URL(rawUrl); } catch { throw new AppError("Invalid URL format", 400); }
  if (parsed.protocol !== "https:") throw new AppError("Only https URLs are allowed", 400);
  if (!IMAGE_PROXY_HOSTS.has(parsed.hostname)) throw new AppError(`Host not allowed: ${parsed.hostname}`, 403);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    const upstream = await fetch(parsed.toString(), {
      method: "GET", signal: controller.signal, redirect: "manual",
      headers: { "User-Agent": `Mozilla/5.0 (compatible; ${SCHOOL_SHORT.replace(/\s+/g, "")}/1.0)`, Accept: "image/*" },
    });
    if (upstream.status >= 300 && upstream.status < 400) throw new AppError("Image redirects are not allowed.", 502);
    if (!upstream.ok) throw new AppError(`Upstream responded with ${upstream.status}`, 502);
    const contentType = upstream.headers.get("content-type") || "image/jpeg";
    if (!contentType.startsWith("image/")) throw new AppError(`Upstream returned non-image content: ${contentType}`, 502);
    const cacheControl = upstream.headers.get("cache-control") || "public, max-age=86400";
    const declaredSize = Number(upstream.headers.get("content-length") || 0);
    if (declaredSize > 10 * 1024 * 1024) throw new AppError("Image is too large to proxy.", 502);
    const buffer = Buffer.from(await upstream.arrayBuffer());
    if (buffer.length > 10 * 1024 * 1024) throw new AppError("Image is too large to proxy.", 502);
    res.setHeader("Content-Type", contentType);
    res.setHeader("Cache-Control", cacheControl);
    res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Content-Length", String(buffer.length));
    res.send(buffer);
  } finally { clearTimeout(timeout); }
}));

/* ==========================================================================
 * SECTION 29: GLOBAL ERROR HANDLING
 * ========================================================================== */

app.use((req, res, next) => next(new AppError(`Route not found: ${req.method} ${req.originalUrl}`, 404)));

app.use((err: any, req: Request, res: Response, _next: NextFunction) => {
  if (err?.code === "LIMIT_FILE_SIZE") { err = new AppError("Image must be 5 MB or smaller.", 413); }
  else if (err?.name === "MulterError") { err = new AppError(err.message || "Invalid upload.", 400); }
  else if (err?.type === "entity.too.large") { err = new AppError("Request body is too large.", 413); }
  else if (err instanceof SyntaxError && "body" in err) { err = new AppError("Invalid JSON request body.", 400); }
  const statusCode = err.statusCode || 500;
  const message = err.isOperational ? err.message : "Internal Server Error";

  if (req.headers.accept?.includes("text/html") && !req.path.startsWith("/api")) {
    const title = statusCode === 404 ? "Page Not Found" : statusCode === 403 ? "Access Denied" : "Server Error";
    const subtitle = statusCode === 404 ? "The page you're looking for doesn't exist" : statusCode === 403 ? "You don't have permission to access this" : "Something went wrong on our end";

    const body = `
      <div class="eyebrow" data-error-shake>Error ${statusCode}</div>
      <h2 class="hero-title"><span class="highlight">${escapeHtml(title)}</span></h2>
      <p class="hero-desc">${escapeHtml(subtitle)}. ${escapeHtml(message)}</p>

      <div class="grid">
        <div class="card">
          <div class="card-label">${ICONS.alert} Status Code</div>
          <div class="card-val gold">${statusCode}</div>
          <div class="card-sub">HTTP response</div>
        </div>
        <div class="card">
          <div class="card-label">${ICONS.code} Request ID</div>
          <div class="card-val" style="font-size:1rem;font-family:var(--font-mono)">${escapeHtml(req.requestId || "—")}</div>
          <div class="card-sub">Reference for support</div>
        </div>
      </div>

      <div class="actions">
        <a href="/" class="btn btn-primary">${ICONS.arrowLeft} Back Home</a>
        <a href="/api/health" class="btn btn-outline">${ICONS.activity} Health Check</a>
        <a href="/api/docs" class="btn btn-outline">${ICONS.code} API Docs</a>
      </div>
    `;

    return res.status(statusCode).send(renderShell({
      title, subtitle: `${statusCode} · ${SCHOOL_SHORT}`,
      badge: `Error ${statusCode}`, body,
    }));
  }

  console.error(`🔥 [${statusCode}] ${req.method} ${req.originalUrl}:`, err.message);
  if (IS_PRODUCTION) res.status(statusCode).json({ success: false, message, requestId: req.requestId });
  else res.status(statusCode).json({ success: false, message, stack: err.stack, requestId: req.requestId });
});

/* ==========================================================================
 * SECTION 30: EXPORT & STARTUP
 * ========================================================================== */

export default app;

if (!IS_VERCEL) {
  getDB().then(() => {
    app.listen(PORT, () => {
      console.log("─────────────────────────────────────────────────");
      console.log(`🚀  Server running    → http://localhost:${PORT}`);
      console.log(`🌐  Client URL        → ${CLIENT_URL}`);
      console.log(`🔐  Auth URL          → ${BETTER_AUTH_URL}`);
      console.log(`🏫  Institution       → ${SCHOOL_NAME}`);
      console.log(`🎫  EIIN              → ${SCHOOL_EIIN}`);
      console.log(`📅  Established       → ${SCHOOL_ESTABLISHED} (${STATS.years} years)`);
      console.log(`✅  Environment       → ${RUNTIME_ENVIRONMENT}`);
      console.log(`📦  API Version       → v${API_VERSION} (${API_CODENAME})`);
      console.log(`✨  Animations        → 25 active (respects reduced motion)`);
      console.log("─────────────────────────────────────────────────");
    });
  }).catch((err) => {
    console.error("❌ Startup DB connection failed:", err.message);
    app.listen(PORT, () => console.log(`⚠️ Server running (DB disconnected) on port ${PORT}`));
  });
}
