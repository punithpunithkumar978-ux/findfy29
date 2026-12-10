// server.ts
import dotenv from "dotenv";
import fs3 from "fs";
import path4 from "path";
import express3 from "express";
import { createServer as createViteServer } from "vite";

// server/app.ts
import cors from "cors";
import express2 from "express";
import rateLimit from "express-rate-limit";

// server/config/env.ts
import crypto from "crypto";
import path from "path";
var runtimeFallbackSecret = crypto.randomBytes(32).toString("hex");
function getServerConfig() {
  const port = Number(process.env.PORT || 3e3);
  const nodeEnv = process.env.NODE_ENV || "development";
  const geminiApiKey = (process.env.GEMINI_API_KEY || "").trim();
  const sessionSecret = (process.env.SESSION_SECRET || "").trim() || runtimeFallbackSecret;
  const appUrl = (process.env.APP_URL || "http://localhost:3000").trim();
  const extraOrigins = (process.env.CORS_ALLOWED_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean);
  const dataDir = path.resolve(process.cwd(), process.env.DATA_DIR || "data");
  const uploadDir = path.resolve(dataDir, "uploads");
  return {
    port: Number.isFinite(port) && port > 0 ? port : 3e3,
    nodeEnv,
    geminiApiKey: geminiApiKey === "MY_GEMINI_API_KEY" ? "" : geminiApiKey,
    sessionSecret,
    appUrl,
    corsAllowedOrigins: Array.from(
      new Set([
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        appUrl,
        ...extraOrigins
      ].filter((o) => o && o !== "MY_APP_URL"))
    ),
    dataDir,
    uploadDir
  };
}

// server/services/geminiService.ts
import crypto4 from "crypto";
import { GoogleGenAI, Type } from "@google/genai";
import { z } from "zod";

// src/types/domain.ts
var ItemCategory = /* @__PURE__ */ ((ItemCategory2) => {
  ItemCategory2["ELECTRONICS"] = "Electronics";
  ItemCategory2["WALLETS"] = "Wallets";
  ItemCategory2["DOCUMENTS"] = "Documents";
  ItemCategory2["BAGS"] = "Bags";
  ItemCategory2["JEWELLERY"] = "Jewellery";
  ItemCategory2["BOOKS"] = "Books";
  ItemCategory2["CLOTHING"] = "Clothing";
  ItemCategory2["ACCESSORIES"] = "Accessories";
  ItemCategory2["KEYS"] = "Keys";
  ItemCategory2["OTHER"] = "Other";
  return ItemCategory2;
})(ItemCategory || {});
var OrganizationType = /* @__PURE__ */ ((OrganizationType2) => {
  OrganizationType2["UNIVERSITY"] = "University";
  OrganizationType2["COLLEGE"] = "College";
  OrganizationType2["SCHOOL"] = "School";
  OrganizationType2["COMPANY"] = "Company";
  OrganizationType2["HOSPITAL"] = "Hospital";
  OrganizationType2["AIRPORT"] = "Airport";
  OrganizationType2["SHOPPING_MALL"] = "Shopping Mall";
  OrganizationType2["EVENT_ORG"] = "Event Organization";
  return OrganizationType2;
})(OrganizationType || {});
var RecoveryStage = /* @__PURE__ */ ((RecoveryStage2) => {
  RecoveryStage2["MATCH_IDENTIFIED"] = "MATCH_IDENTIFIED";
  RecoveryStage2["VERIFICATION"] = "VERIFICATION";
  RecoveryStage2["HUMAN_REVIEW"] = "HUMAN_REVIEW";
  RecoveryStage2["HANDOVER_SCHEDULED"] = "HANDOVER_SCHEDULED";
  RecoveryStage2["RECOVERED"] = "RECOVERED";
  return RecoveryStage2;
})(RecoveryStage || {});

// server/services/uploadService.ts
import crypto2 from "crypto";
import fs from "fs";
import path2 from "path";
var MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
var MIME_TO_EXT = {
  "image/jpeg": [".jpg", ".jpeg"],
  "image/png": [".png"],
  "image/webp": [".webp"]
};
function verifyMagicBytes(buffer, mimeType) {
  if (buffer.length < 12) return false;
  if (mimeType === "image/jpeg") {
    return buffer[0] === 255 && buffer[1] === 216 && buffer[2] === 255;
  }
  if (mimeType === "image/png") {
    return buffer[0] === 137 && buffer[1] === 80 && buffer[2] === 78 && buffer[3] === 71 && buffer[4] === 13 && buffer[5] === 10 && buffer[6] === 26 && buffer[7] === 10;
  }
  if (mimeType === "image/webp") {
    return buffer.subarray(0, 4).toString("ascii") === "RIFF" && buffer.subarray(8, 12).toString("ascii") === "WEBP";
  }
  return false;
}
function saveValidatedImageUpload(params) {
  const allowedExts = MIME_TO_EXT[params.mimeType];
  if (!allowedExts) {
    throw new Error("Unsupported MIME type. Allowed: image/jpeg, image/png, image/webp.");
  }
  const ext = path2.extname(params.fileName).toLowerCase();
  if (!allowedExts.includes(ext)) {
    throw new Error(`File extension "${ext}" does not match MIME type ${params.mimeType}.`);
  }
  const cleanedBase64 = params.dataBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, "");
  const buffer = Buffer.from(cleanedBase64, "base64");
  if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
    throw new Error(`Image size must be between 1 byte and ${MAX_UPLOAD_BYTES} bytes (5 MB).`);
  }
  if (!verifyMagicBytes(buffer, params.mimeType)) {
    throw new Error("Image binary header does not match declared MIME type.");
  }
  const sha256 = crypto2.createHash("sha256").update(buffer).digest("hex");
  const id = `IMG-${crypto2.randomUUID().slice(0, 12)}`;
  const safeFileName = `${id}${ext}`;
  const { uploadDir } = getServerConfig();
  if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
  }
  const resolvedPath = path2.resolve(uploadDir, safeFileName);
  if (!resolvedPath.startsWith(uploadDir + path2.sep)) {
    throw new Error("Invalid upload destination path.");
  }
  fs.writeFileSync(resolvedPath, buffer);
  return {
    id,
    url: `/api/uploads/${safeFileName}`,
    mimeType: params.mimeType,
    sizeBytes: buffer.length,
    sha256,
    fileName: safeFileName
  };
}
function resolveSafeUploadedFile(fileName) {
  if (!/^IMG-[a-zA-Z0-9-]+\.(jpg|jpeg|png|webp)$/.test(fileName)) {
    return null;
  }
  const { uploadDir } = getServerConfig();
  const resolved = path2.resolve(uploadDir, fileName);
  if (!resolved.startsWith(uploadDir + path2.sep)) {
    return null;
  }
  if (!fs.existsSync(resolved)) {
    return null;
  }
  const ext = path2.extname(fileName).toLowerCase();
  const mimeType = ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : "image/jpeg";
  return { path: resolved, mimeType };
}
function readImageAsBase64ForAnalysis(imageUrl) {
  if (!imageUrl) return null;
  if (imageUrl.startsWith("/api/uploads/")) {
    const fileName = imageUrl.replace("/api/uploads/", "");
    const found = resolveSafeUploadedFile(fileName);
    if (!found) return null;
    const buf = fs.readFileSync(found.path);
    return {
      mimeType: found.mimeType,
      base64: buf.toString("base64"),
      sha256: crypto2.createHash("sha256").update(buf).digest("hex")
    };
  }
  if (imageUrl.startsWith("/src/assets/images/")) {
    const assetsDir = path2.resolve(process.cwd(), "src", "assets", "images");
    const relName = path2.basename(imageUrl);
    if (!/^[a-zA-Z0-9_.-]+\.(jpg|jpeg|png|webp)$/.test(relName)) return null;
    const resolved = path2.resolve(assetsDir, relName);
    if (!resolved.startsWith(assetsDir + path2.sep) || !fs.existsSync(resolved)) {
      return null;
    }
    const buf = fs.readFileSync(resolved);
    return {
      mimeType: relName.endsWith(".png") ? "image/png" : "image/jpeg",
      base64: buf.toString("base64"),
      sha256: crypto2.createHash("sha256").update(buf).digest("hex")
    };
  }
  return null;
}
var MAX_ROOM_ATTACHMENT_BYTES = 8 * 1024 * 1024;
var ROOM_MIME_TO_EXT = {
  "image/jpeg": [".jpg", ".jpeg"],
  "image/png": [".png"],
  "image/webp": [".webp"],
  "application/pdf": [".pdf"],
  "audio/webm": [".webm"],
  "audio/ogg": [".ogg"]
};
function verifyRoomAttachmentMagicBytes(buffer, mimeType) {
  if (mimeType.startsWith("image/")) {
    return verifyMagicBytes(buffer, mimeType);
  }
  if (mimeType === "application/pdf") {
    return buffer.length >= 5 && buffer.subarray(0, 5).toString("ascii") === "%PDF-";
  }
  if (mimeType === "audio/webm") {
    return buffer.length >= 4 && buffer[0] === 26 && buffer[1] === 69 && buffer[2] === 223 && buffer[3] === 163;
  }
  if (mimeType === "audio/ogg") {
    return buffer.length >= 4 && buffer.subarray(0, 4).toString("ascii") === "OggS";
  }
  return false;
}
function saveValidatedRoomAttachment(params) {
  const allowedExts = ROOM_MIME_TO_EXT[params.mimeType];
  if (!allowedExts) {
    throw new Error("Unsupported attachment type. Allowed: JPEG, PNG, WebP, PDF, WebM/OGG audio.");
  }
  const ext = path2.extname(params.fileName).toLowerCase();
  if (!allowedExts.includes(ext)) {
    throw new Error(`File extension "${ext}" does not match MIME type ${params.mimeType}.`);
  }
  const cleanedBase64 = params.dataBase64.replace(/^data:[a-zA-Z0-9/+.-]+;base64,/, "");
  const buffer = Buffer.from(cleanedBase64, "base64");
  if (buffer.length === 0 || buffer.length > MAX_ROOM_ATTACHMENT_BYTES) {
    throw new Error(`Attachment size must be between 1 byte and ${MAX_ROOM_ATTACHMENT_BYTES} bytes (8 MB).`);
  }
  if (!verifyRoomAttachmentMagicBytes(buffer, params.mimeType)) {
    throw new Error("Attachment binary header does not match declared MIME type.");
  }
  const sha256 = crypto2.createHash("sha256").update(buffer).digest("hex");
  const safeFileName = `${params.attachmentId}${ext}`;
  const { uploadDir } = getServerConfig();
  const roomDir = path2.resolve(uploadDir, "rooms");
  if (!fs.existsSync(roomDir)) {
    fs.mkdirSync(roomDir, { recursive: true });
  }
  const resolvedPath = path2.resolve(roomDir, safeFileName);
  if (!resolvedPath.startsWith(roomDir + path2.sep)) {
    throw new Error("Invalid attachment destination path.");
  }
  fs.writeFileSync(resolvedPath, buffer);
  return {
    id: params.attachmentId,
    url: `/api/recovery-rooms/${encodeURIComponent(params.roomId)}/attachments/${encodeURIComponent(params.attachmentId)}/file`,
    mimeType: params.mimeType,
    sizeBytes: buffer.length,
    sha256,
    fileName: safeFileName
  };
}
function resolveSafeRoomAttachmentFile(attachmentId, mimeType) {
  if (!/^RATT-[a-zA-Z0-9-]+$/.test(attachmentId)) {
    return null;
  }
  const exts = ROOM_MIME_TO_EXT[mimeType];
  if (!exts) return null;
  const { uploadDir } = getServerConfig();
  const roomDir = path2.resolve(uploadDir, "rooms");
  for (const ext of exts) {
    const candidate = path2.resolve(roomDir, `${attachmentId}${ext}`);
    if (candidate.startsWith(roomDir + path2.sep) && fs.existsSync(candidate)) {
      return { path: candidate, mimeType };
    }
  }
  return null;
}
function readRoomAttachmentAsBase64(attachmentId, mimeType) {
  const found = resolveSafeRoomAttachmentFile(attachmentId, mimeType);
  if (!found) return null;
  const buf = fs.readFileSync(found.path);
  return {
    mimeType: found.mimeType,
    base64: buf.toString("base64")
  };
}

// server/db/store.ts
import fs2 from "fs";
import path3 from "path";
import crypto3 from "crypto";

// server/agents/locationDetective.ts
var EARTH_RADIUS_KM = 6371;
function toRadians(deg) {
  return deg * Math.PI / 180;
}
function calculateHaversineKm(a, b) {
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  return Math.round(EARTH_RADIUS_KM * c * 100) / 100;
}
function computeTimestampRelevanceScore(lostDate, lostTime, foundDate, foundTime) {
  const tsLost = Date.parse(`${lostDate}T${lostTime}:00Z`);
  const tsFound = Date.parse(`${foundDate}T${foundTime}:00Z`);
  if (Number.isNaN(tsLost) || Number.isNaN(tsFound)) {
    return { score: 50, hoursApart: null, chronologicalValid: true };
  }
  const signedHours = (tsFound - tsLost) / (1e3 * 60 * 60);
  const hoursApart = Math.round(Math.abs(signedHours) * 100) / 100;
  if (signedHours < -2) {
    return { score: 10, hoursApart, chronologicalValid: false };
  }
  if (hoursApart <= 2) return { score: 96, hoursApart, chronologicalValid: true };
  if (hoursApart <= 6) return { score: 88, hoursApart, chronologicalValid: true };
  if (hoursApart <= 24) return { score: 78, hoursApart, chronologicalValid: true };
  if (hoursApart <= 72) return { score: 62, hoursApart, chronologicalValid: true };
  if (hoursApart <= 168) return { score: 45, hoursApart, chronologicalValid: true };
  return { score: 25, hoursApart, chronologicalValid: true };
}
function resolveKnownOrgCoordinates(locationName, org) {
  if (!org) return null;
  const lower = locationName.toLowerCase();
  for (const loc of org.locations) {
    if (loc.coordinates && (lower.includes(loc.name.toLowerCase()) || loc.name.toLowerCase().includes(lower) || lower.includes(loc.buildingCode.toLowerCase()))) {
      return loc.coordinates;
    }
  }
  return null;
}
function runLocationDetective(params) {
  const coordA = params.lostCoordinates || resolveKnownOrgCoordinates(params.lostLocation, params.lostOrg);
  const coordB = params.foundCoordinates || resolveKnownOrgCoordinates(params.foundLocation, params.foundOrg);
  const timeEval = computeTimestampRelevanceScore(
    params.lostDate,
    params.lostTime,
    params.foundDate,
    params.foundTime
  );
  let distanceKm = null;
  let locationScore = 40;
  const nearbyBuildings = [];
  if (coordA && coordB) {
    distanceKm = calculateHaversineKm(coordA, coordB);
    if (distanceKm <= 0.15) locationScore = 98;
    else if (distanceKm <= 0.5) locationScore = 92;
    else if (distanceKm <= 1.5) locationScore = 82;
    else if (distanceKm <= 5) locationScore = 65;
    else if (distanceKm <= 20) locationScore = 42;
    else locationScore = 18;
    if (params.lostOrg) {
      for (const loc of params.lostOrg.locations) {
        if (loc.coordinates && calculateHaversineKm(coordA, loc.coordinates) <= 1) {
          nearbyBuildings.push(loc.name);
        }
      }
    }
  } else {
    const tokensA = new Set(params.lostLocation.toLowerCase().split(/\W+/).filter((t) => t.length > 2));
    const tokensB = new Set(params.foundLocation.toLowerCase().split(/\W+/).filter((t) => t.length > 2));
    const overlap = Array.from(tokensA).filter((t) => tokensB.has(t)).length;
    const sameOrg = params.lostOrg && params.foundOrg && params.lostOrg.id === params.foundOrg.id;
    if (overlap >= 2) locationScore = 85;
    else if (sameOrg && overlap >= 1) locationScore = 76;
    else if (sameOrg) locationScore = 66;
    else locationScore = 30;
  }
  const distText = distanceKm !== null ? `${distanceKm} km apart between "${params.lostLocation}" and "${params.foundLocation}"` : `Location proximity inferred via organization/building match ("${params.lostLocation}" vs "${params.foundLocation}")`;
  const timeText = timeEval.hoursApart !== null ? `${timeEval.hoursApart} hrs between reports${timeEval.chronologicalValid ? "" : " (chronology mismatch)"}` : "timestamp difference unavailable";
  return {
    distanceKm,
    hoursApart: timeEval.hoursApart,
    locationScore,
    timestampScore: timeEval.score,
    nearbyBuildings: nearbyBuildings.slice(0, 4),
    reasoning: `${distText}, ${timeText}.`
  };
}

// server/db/store.ts
function emptyDatabase() {
  return {
    users: [],
    organizations: [],
    organizationMembers: [],
    lostItems: [],
    foundItems: [],
    itemImages: [],
    itemFeatures: [],
    matchCandidates: [],
    investigations: [],
    agentExecutions: [],
    agentMessages: [],
    verificationSessions: [],
    verificationAnswers: [],
    recoveryRequests: [],
    recoveryRecords: [],
    notifications: [],
    auditLogs: [],
    foundResponses: [],
    recoveryRooms: [],
    recoveryMessages: [],
    recoveryAttachments: [],
    verificationEvidence: [],
    videoCallSessions: [],
    recoveryTimeline: [],
    collectionArrangements: [],
    recoveryConfirmations: [],
    feedback: [],
    appreciationMessages: []
  };
}
function hashPasswordSync(password, salt) {
  const actualSalt = salt || crypto3.randomBytes(16).toString("hex");
  const derived = crypto3.scryptSync(password, actualSalt, 64).toString("hex");
  return { hash: derived, salt: actualSalt };
}
function verifyPasswordSync(password, storedHash, salt) {
  const derived = crypto3.scryptSync(password, salt, 64);
  const expected = Buffer.from(storedHash, "hex");
  if (derived.length !== expected.length) return false;
  return crypto3.timingSafeEqual(derived, expected);
}
function toSafeUser(user) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    organizationId: user.organizationId,
    phone: user.phone ?? null,
    userType: user.userType ?? "Individual",
    profileImageUrl: user.profileImageUrl ?? null,
    emailVerified: user.emailVerified ?? false,
    isDemo: user.isDemo,
    createdAt: user.createdAt
  };
}
function sanitizeLostItem(item, viewer) {
  const isOwnerOrAdmin = viewer && (viewer.id === item.reporterId || viewer.role === "PLATFORM_ADMIN" /* PLATFORM_ADMIN */ || viewer.role === "ORG_ADMIN" /* ORG_ADMIN */ && viewer.organizationId === item.organizationId);
  if (isOwnerOrAdmin) {
    return item;
  }
  const {
    privateIdentifyingCharacteristics: _hidden,
    privateImageUrls: _hiddenImgs,
    ...publicPart
  } = item;
  return publicPart;
}
function sanitizeFoundItem(item, viewer) {
  const isFinderOrAdmin = viewer && (viewer.id === item.finderId || viewer.role === "PLATFORM_ADMIN" /* PLATFORM_ADMIN */ || viewer.role === "ORG_ADMIN" /* ORG_ADMIN */ && viewer.organizationId === item.organizationId);
  if (isFinderOrAdmin) {
    return item;
  }
  const { privateDistinguishingCharacteristics: _hidden, ...publicPart } = item;
  return publicPart;
}
function toCommunityLostFeedItem(item, db, viewerCoords) {
  const {
    privateIdentifyingCharacteristics: _hidden,
    privateImageUrls: _hiddenImgs,
    ...publicPart
  } = item;
  const responseCount = db.foundResponses.filter((r) => r.lostItemId === item.id).length;
  const rooms = db.recoveryRooms.filter((r) => r.lostItemId === item.id);
  let workflowStatus = "LOST_REPORT_PUBLISHED" /* LOST_REPORT_PUBLISHED */;
  if (item.status === "Recovered") {
    workflowStatus = "RECOVERED" /* RECOVERED */;
  } else if (rooms.length > 0) {
    workflowStatus = rooms[0].status;
  } else if (responseCount > 0) {
    workflowStatus = "FOUND_RESPONSE_RECEIVED" /* FOUND_RESPONSE_RECEIVED */;
  } else if (item.status === "Matched") {
    workflowStatus = "POTENTIAL_MATCH_IDENTIFIED" /* POTENTIAL_MATCH_IDENTIFIED */;
  }
  let distanceKm = null;
  if (viewerCoords && item.coordinates) {
    distanceKm = calculateHaversineKm(viewerCoords, item.coordinates);
  }
  return {
    ...publicPart,
    listingType: "LOST",
    responseCount,
    workflowStatus,
    distanceKm
  };
}
function toCommunityFoundFeedItem(item, db, viewerCoords) {
  const finder = db.users.find((u) => u.id === item.finderId);
  const rooms = db.recoveryRooms.filter((r) => r.foundItemId === item.id);
  let workflowStatus = "FOUND_RESPONSE_RECEIVED" /* FOUND_RESPONSE_RECEIVED */;
  if (item.status === "Recovered") {
    workflowStatus = "RECOVERED" /* RECOVERED */;
  } else if (rooms.length > 0) {
    workflowStatus = rooms[0].status;
  } else if (item.status === "Matched") {
    workflowStatus = "POTENTIAL_MATCH_IDENTIFIED" /* POTENTIAL_MATCH_IDENTIFIED */;
  }
  let distanceKm = null;
  if (viewerCoords && item.coordinates) {
    distanceKm = calculateHaversineKm(viewerCoords, item.coordinates);
  }
  return {
    id: item.id,
    listingType: "FOUND",
    reporterId: item.finderId,
    reporterName: finder?.name || "Verified Finder",
    organizationId: item.organizationId,
    organizationName: item.organizationName,
    itemName: item.itemName,
    category: item.category,
    brand: item.brand,
    color: item.color,
    shape: item.shape,
    description: item.publicDescription,
    dateLost: item.dateFound,
    approximateTime: item.approximateTime,
    location: item.foundLocation,
    coordinates: item.coordinates,
    imageUrls: item.imageUrls,
    visionAnalysis: item.visionAnalysis,
    status: item.status === "Available" ? "Active" : item.status,
    isDemo: item.isDemo,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
    responseCount: rooms.length,
    workflowStatus,
    distanceKm
  };
}
var DataStore = class {
  constructor(persistEnabled = true) {
    this.writeLock = Promise.resolve();
    this.persistEnabled = persistEnabled;
    const cfg = getServerConfig();
    this.dbFilePath = path3.resolve(cfg.dataDir, "findly-db.json");
    this.db = this.loadFromDisk();
    if (this.db.organizations.length === 0) {
      this.seedDemoOrganizationsAndBaseline();
    }
  }
  dedupeById(items) {
    const seen = /* @__PURE__ */ new Set();
    const out = [];
    for (const item of items) {
      if (!item || typeof item.id !== "string" || seen.has(item.id)) continue;
      seen.add(item.id);
      out.push(item);
    }
    return out;
  }
  loadFromDisk() {
    if (!this.persistEnabled) {
      return emptyDatabase();
    }
    try {
      if (fs2.existsSync(this.dbFilePath)) {
        const raw = fs2.readFileSync(this.dbFilePath, "utf-8");
        const parsed = JSON.parse(raw);
        const merged = { ...emptyDatabase(), ...parsed };
        merged.users = this.dedupeById(merged.users);
        merged.organizations = this.dedupeById(merged.organizations);
        merged.lostItems = this.dedupeById(merged.lostItems);
        merged.foundItems = this.dedupeById(merged.foundItems);
        merged.matchCandidates = this.dedupeById(merged.matchCandidates);
        merged.investigations = this.dedupeById(merged.investigations);
        merged.verificationSessions = this.dedupeById(merged.verificationSessions);
        merged.recoveryRequests = this.dedupeById(merged.recoveryRequests);
        merged.recoveryRecords = this.dedupeById(merged.recoveryRecords);
        merged.notifications = this.dedupeById(merged.notifications);
        merged.foundResponses = this.dedupeById(merged.foundResponses);
        merged.recoveryRooms = this.dedupeById(merged.recoveryRooms);
        merged.recoveryMessages = this.dedupeById(merged.recoveryMessages);
        merged.recoveryAttachments = this.dedupeById(merged.recoveryAttachments);
        merged.verificationEvidence = this.dedupeById(merged.verificationEvidence);
        merged.videoCallSessions = this.dedupeById(merged.videoCallSessions);
        merged.recoveryTimeline = this.dedupeById(merged.recoveryTimeline);
        merged.collectionArrangements = this.dedupeById(merged.collectionArrangements);
        merged.recoveryConfirmations = this.dedupeById(merged.recoveryConfirmations);
        merged.feedback = this.dedupeById(merged.feedback);
        merged.appreciationMessages = this.dedupeById(merged.appreciationMessages);
        return merged;
      }
    } catch (err) {
      console.error("Failed to load store from disk, starting fresh:", err);
    }
    return emptyDatabase();
  }
  persist() {
    if (!this.persistEnabled) return;
    const dir = path3.dirname(this.dbFilePath);
    if (!fs2.existsSync(dir)) {
      fs2.mkdirSync(dir, { recursive: true });
    }
    const tempPath = `${this.dbFilePath}.tmp`;
    fs2.writeFileSync(tempPath, JSON.stringify(this.db, null, 2), "utf-8");
    fs2.renameSync(tempPath, this.dbFilePath);
  }
  async runTransaction(fn) {
    let release;
    const prev = this.writeLock;
    this.writeLock = new Promise((res) => {
      release = res;
    });
    await prev;
    try {
      const result = await fn(this.db);
      this.persist();
      return result;
    } finally {
      release();
    }
  }
  snapshot() {
    return this.db;
  }
  resetForTests() {
    this.db = emptyDatabase();
    this.seedDemoOrganizationsAndBaseline();
  }
  seedDemoOrganizationsAndBaseline() {
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const uniOrg = {
      id: "org-state-university",
      name: "State University Central Campus",
      type: "University" /* UNIVERSITY */,
      city: "Bengaluru",
      crossOrgSearchAuthorized: true,
      authorizedPartnerOrgIds: ["org-metro-tech"],
      locations: [
        { name: "University Library (2nd Floor Reading Hall)", buildingCode: "LIB-2F", coordinates: { lat: 12.9716, lng: 77.5946 } },
        { name: "University Canteen (Main Counter)", buildingCode: "CAN-01", coordinates: { lat: 12.9729, lng: 77.5961 } },
        { name: "Science & Computing Block", buildingCode: "SCI-B2", coordinates: { lat: 12.9741, lng: 77.5934 } },
        { name: "Central Security Desk \u2014 Student Hub", buildingCode: "SEC-HUB", coordinates: { lat: 12.9725, lng: 77.5955 } }
      ],
      isDemo: true,
      createdAt: now
    };
    const partnerOrg = {
      id: "org-metro-tech",
      name: "Metro Tech Institute",
      type: "College" /* COLLEGE */,
      city: "Bengaluru",
      crossOrgSearchAuthorized: true,
      authorizedPartnerOrgIds: ["org-state-university"],
      locations: [
        { name: "Engineering Auditorium", buildingCode: "ENG-AUD", coordinates: { lat: 12.981, lng: 77.601 } },
        { name: "Campus Transit Hub", buildingCode: "TRN-01", coordinates: { lat: 12.9795, lng: 77.599 } }
      ],
      isDemo: true,
      createdAt: now
    };
    const hospitalOrg = {
      id: "org-city-medical",
      name: "City General Hospital",
      type: "Hospital" /* HOSPITAL */,
      city: "Bengaluru",
      crossOrgSearchAuthorized: false,
      authorizedPartnerOrgIds: [],
      locations: [
        { name: "Outpatient Reception Lobby", buildingCode: "OPD-01", coordinates: { lat: 12.965, lng: 77.588 } }
      ],
      isDemo: true,
      createdAt: now
    };
    this.db.organizations = [uniOrg, partnerOrg, hospitalOrg];
    const demoSecret = () => crypto3.randomBytes(24).toString("hex");
    const u1 = hashPasswordSync(demoSecret());
    const u2 = hashPasswordSync(demoSecret());
    const u3 = hashPasswordSync(demoSecret());
    const u4 = hashPasswordSync(demoSecret());
    this.db.users = [
      {
        id: "demo-user-owner",
        email: "aarav.student@demo.findly.ai",
        name: "Aarav Sharma (Demo Student)",
        role: "USER" /* USER */,
        organizationId: uniOrg.id,
        userType: "Student",
        emailVerified: true,
        isDemo: true,
        passwordHash: u1.hash,
        passwordSalt: u1.salt,
        createdAt: now
      },
      {
        id: "demo-user-finder",
        email: "maya.finder@demo.findly.ai",
        name: "Maya Verma (Demo Finder)",
        role: "FINDER" /* FINDER */,
        organizationId: uniOrg.id,
        userType: "Student",
        emailVerified: true,
        isDemo: true,
        passwordHash: u2.hash,
        passwordSalt: u2.salt,
        createdAt: now
      },
      {
        id: "demo-org-admin",
        email: "security.admin@demo.findly.ai",
        name: "Dr. Kavita Rao (Campus Security Admin)",
        role: "ORG_ADMIN" /* ORG_ADMIN */,
        organizationId: uniOrg.id,
        userType: "Organization",
        emailVerified: true,
        isDemo: true,
        passwordHash: u3.hash,
        passwordSalt: u3.salt,
        createdAt: now
      },
      {
        id: "demo-platform-admin",
        email: "platform.lead@demo.findly.ai",
        name: "Rohan Nair (Platform Admin)",
        role: "PLATFORM_ADMIN" /* PLATFORM_ADMIN */,
        organizationId: uniOrg.id,
        userType: "Organization",
        emailVerified: true,
        isDemo: true,
        passwordHash: u4.hash,
        passwordSalt: u4.salt,
        createdAt: now
      }
    ];
    this.db.organizationMembers = this.db.users.map((u, idx) => ({
      id: `mem-demo-${idx + 1}`,
      organizationId: u.organizationId || uniOrg.id,
      userId: u.id,
      userName: u.name,
      userEmail: u.email,
      role: u.role,
      joinedAt: now
    }));
    const walletLost = {
      id: "LOST-DEMO-WALLET",
      reporterId: "demo-user-owner",
      reporterName: "Aarav Sharma (Demo Student)",
      organizationId: uniOrg.id,
      organizationName: uniOrg.name,
      itemName: "Tan Leather Bifold Wallet",
      category: "Wallets" /* WALLETS */,
      brand: "Fossil",
      color: "Tan Brown",
      description: "Slim tan leather bifold wallet misplaced near the Science Block vending machines.",
      dateLost: now.slice(0, 10),
      approximateTime: "11:30",
      location: "Science & Computing Block",
      coordinates: { lat: 12.9741, lng: 77.5934 },
      imageUrls: ["/src/assets/images/demo_lost_wallet_1796882327502.jpg"],
      visionAnalysis: null,
      status: "Active",
      privateIdentifyingCharacteristics: "Contains university library card ending 4491 and a folded metro receipt.",
      isDemo: true,
      createdAt: now,
      updatedAt: now
    };
    const bagLost = {
      id: "LOST-DEMO-BAG",
      reporterId: "demo-user-owner",
      reporterName: "Aarav Sharma (Demo Student)",
      organizationId: partnerOrg.id,
      organizationName: partnerOrg.name,
      itemName: "Charcoal Commuter Backpack",
      category: "Bags" /* BAGS */,
      brand: "Wildcraft",
      color: "Charcoal Grey",
      description: "Water-resistant commuter backpack forgotten near the Engineering Auditorium front row.",
      dateLost: now.slice(0, 10),
      approximateTime: "09:45",
      location: "Engineering Auditorium",
      coordinates: { lat: 12.981, lng: 77.601 },
      imageUrls: ["/src/assets/images/demo_lost_backpack_1796882326666.jpg"],
      visionAnalysis: null,
      status: "Active",
      privateIdentifyingCharacteristics: "Brass keychain clipped to inner mesh zip pocket and green lab notebook.",
      isDemo: true,
      createdAt: now,
      updatedAt: now
    };
    this.db.lostItems = [walletLost, bagLost];
    this.persist();
  }
  resetDemoScenario(seedFullScenario = false) {
    const demoSessionIds = new Set(
      this.db.verificationSessions.filter((s) => s.isDemo).map((s) => s.id)
    );
    const demoRoomIds = new Set(
      this.db.recoveryRooms.filter((r) => r.isDemo).map((r) => r.id)
    );
    this.db.lostItems = this.db.lostItems.filter((x) => !x.isDemo);
    this.db.foundItems = this.db.foundItems.filter((x) => !x.isDemo);
    this.db.matchCandidates = this.db.matchCandidates.filter((x) => !x.isDemo);
    this.db.investigations = this.db.investigations.filter((x) => !x.isDemo);
    this.db.agentExecutions = this.db.agentExecutions.filter((x) => !x.isDemo);
    this.db.agentMessages = this.db.agentMessages.filter((x) => !x.isDemo);
    this.db.verificationSessions = this.db.verificationSessions.filter((x) => !x.isDemo);
    this.db.verificationAnswers = this.db.verificationAnswers.filter(
      (x) => !demoSessionIds.has(x.verificationSessionId)
    );
    this.db.recoveryRequests = this.db.recoveryRequests.filter((x) => !x.isDemo);
    this.db.recoveryRecords = this.db.recoveryRecords.filter((x) => !x.isDemo);
    this.db.notifications = this.db.notifications.filter((x) => !x.isDemo);
    this.db.foundResponses = this.db.foundResponses.filter((x) => !x.isDemo);
    this.db.recoveryRooms = this.db.recoveryRooms.filter((x) => !x.isDemo);
    this.db.recoveryMessages = this.db.recoveryMessages.filter((x) => !demoRoomIds.has(x.roomId));
    this.db.recoveryAttachments = this.db.recoveryAttachments.filter((x) => !demoRoomIds.has(x.roomId));
    this.db.verificationEvidence = this.db.verificationEvidence.filter((x) => !demoRoomIds.has(x.roomId));
    this.db.videoCallSessions = this.db.videoCallSessions.filter((x) => !demoRoomIds.has(x.roomId));
    this.db.recoveryTimeline = this.db.recoveryTimeline.filter((x) => !demoRoomIds.has(x.roomId));
    this.db.collectionArrangements = this.db.collectionArrangements.filter((x) => !demoRoomIds.has(x.roomId));
    this.db.recoveryConfirmations = this.db.recoveryConfirmations.filter((x) => !demoRoomIds.has(x.roomId));
    this.db.feedback = this.db.feedback.filter((x) => !demoRoomIds.has(x.roomId));
    this.db.appreciationMessages = this.db.appreciationMessages.filter((x) => !demoRoomIds.has(x.roomId));
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const today = now.slice(0, 10);
    const uniOrg = this.db.organizations.find((o) => o.id === "org-state-university");
    const partnerOrg = this.db.organizations.find((o) => o.id === "org-metro-tech") || uniOrg;
    if (!seedFullScenario) {
      this.db.lostItems.push(
        {
          id: "LOST-DEMO-WALLET",
          reporterId: "demo-user-owner",
          reporterName: "Aarav Sharma (Demo Student)",
          organizationId: uniOrg.id,
          organizationName: uniOrg.name,
          itemName: "Tan Leather Bifold Wallet",
          category: "Wallets" /* WALLETS */,
          brand: "Fossil",
          color: "Tan Brown",
          description: "Slim tan leather bifold wallet misplaced near the Science Block vending machines.",
          dateLost: today,
          approximateTime: "11:30",
          location: "Science & Computing Block",
          coordinates: { lat: 12.9741, lng: 77.5934 },
          imageUrls: ["/src/assets/images/demo_lost_wallet_1796882327502.jpg"],
          visionAnalysis: null,
          status: "Active",
          privateIdentifyingCharacteristics: "Contains university library card ending 4491 and a folded metro receipt.",
          isDemo: true,
          createdAt: now,
          updatedAt: now
        },
        {
          id: "LOST-DEMO-BAG",
          reporterId: "demo-user-owner",
          reporterName: "Aarav Sharma (Demo Student)",
          organizationId: partnerOrg.id,
          organizationName: partnerOrg.name,
          itemName: "Charcoal Commuter Backpack",
          category: "Bags" /* BAGS */,
          brand: "Wildcraft",
          color: "Charcoal Grey",
          description: "Water-resistant commuter backpack forgotten near the Engineering Auditorium front row.",
          dateLost: today,
          approximateTime: "09:45",
          location: "Engineering Auditorium",
          coordinates: { lat: 12.981, lng: 77.601 },
          imageUrls: ["/src/assets/images/demo_lost_backpack_1796882326666.jpg"],
          visionAnalysis: null,
          status: "Active",
          privateIdentifyingCharacteristics: "Brass keychain clipped to inner mesh zip pocket and green lab notebook.",
          isDemo: true,
          createdAt: now,
          updatedAt: now
        }
      );
      this.persist();
      return;
    }
    const lostLaptop = {
      id: "LOST-DEMO-101",
      reporterId: "demo-user-owner",
      reporterName: "Aarav Sharma (Demo Student)",
      organizationId: uniOrg.id,
      organizationName: uniOrg.name,
      itemName: "Black HP Pavilion Laptop",
      category: "Electronics" /* ELECTRONICS */,
      brand: "HP",
      color: "Black",
      description: "Matte black 15.6 inch HP laptop left on an oak study table on the 2nd floor of the University Library.",
      dateLost: today,
      approximateTime: "14:15",
      location: "University Library (2nd Floor Reading Hall)",
      coordinates: { lat: 12.9716, lng: 77.5946 },
      imageUrls: ["/src/assets/images/demo_lost_laptop_1796877868929.jpg"],
      visionAnalysis: {
        id: "VIS-LOST-DEMO-101",
        imageHash: "demo-lost-hp-laptop",
        agent: "Vision Detective" /* VISION_DETECTIVE */,
        category: "Electronics" /* ELECTRONICS */,
        object: "Laptop",
        brand: "HP",
        color: "Black",
        features: ["Matte black chassis", "Circular silver HP lid emblem", "15.6-inch widescreen bezel"],
        structuredSummary: "Matte black HP laptop photographed on a wooden study desk with centered metallic HP emblem.",
        source: "deterministic_fallback",
        modelUsed: "deterministic-vision-v1",
        analyzedAt: now
      },
      status: "Matched",
      privateIdentifyingCharacteristics: "Silver circular robotics club sticker on bottom-left corner, model HP Pavilion 15-eg2009TU, small scuff near left USB-C port.",
      isDemo: true,
      createdAt: now,
      updatedAt: now
    };
    const foundLaptop = {
      id: "FOUND-DEMO-201",
      finderId: "demo-user-finder",
      organizationId: uniOrg.id,
      organizationName: uniOrg.name,
      itemName: "Matte Black HP Laptop",
      category: "Electronics" /* ELECTRONICS */,
      brand: "HP",
      color: "Black",
      publicDescription: "Black HP 15-inch laptop found unattended near Counter 3 in the University Canteen and handed in to security.",
      foundLocation: "University Canteen (Main Counter)",
      dateFound: today,
      approximateTime: "15:05",
      coordinates: { lat: 12.9729, lng: 77.5961 },
      imageUrls: ["/src/assets/images/demo_found_laptop_1796877869020.jpg"],
      custodyLocation: "Central Security Desk \u2014 Student Hub (Locker B-12)",
      visionAnalysis: {
        id: "VIS-FOUND-DEMO-201",
        imageHash: "demo-found-hp-laptop",
        agent: "Vision Detective" /* VISION_DETECTIVE */,
        category: "Electronics" /* ELECTRONICS */,
        object: "Laptop",
        brand: "HP",
        color: "Black",
        features: ["Matte black lid", "Metallic brand badge", "Standard USB-C side profile"],
        structuredSummary: "Closed matte black laptop placed on university security custody counter.",
        source: "deterministic_fallback",
        modelUsed: "deterministic-vision-v1",
        analyzedAt: now
      },
      status: "Matched",
      privateDistinguishingCharacteristics: "Silver circular sticker near bottom-left corner, Pavilion 15 series label underneath, faint scratch next to left USB-C port.",
      isDemo: true,
      createdAt: now,
      updatedAt: now
    };
    const match = {
      id: "MATCH-DEMO-101",
      lostItemId: lostLaptop.id,
      foundItemId: foundLaptop.id,
      organizationId: uniOrg.id,
      weightedScore: 91,
      breakdown: {
        imageSimilarity: 88,
        descriptionSimilarity: 90,
        categoryMatch: 100,
        locationRelevance: 92,
        timestampRelevance: 94,
        brandAndColor: 100
      },
      distanceKm: 0.22,
      hoursApart: 0.83,
      locationReasoning: "Found 0.22 km away at University Canteen (Main Counter), 50 minutes after reported loss at University Library.",
      matchExplanation: "Both reports describe a black HP 15-inch laptop within the same campus (0.22 km, 0.83 hrs apart) with matching visual chassis features.",
      scoringSource: "deterministic",
      status: "Verification Requested",
      isDemo: true,
      createdAt: now
    };
    const inv = {
      id: "INV-DEMO-001",
      lostItemId: lostLaptop.id,
      foundItemId: foundLaptop.id,
      matchCandidateId: match.id,
      organizationId: uniOrg.id,
      matchScore: 91,
      status: "Verification In Progress" /* VERIFICATION_IN_PROGRESS */,
      verificationRequired: true,
      summary: "High-confidence campus match between LOST-DEMO-101 (University Library) and FOUND-DEMO-201 (University Canteen). Ownership verification initiated.",
      summarySource: "deterministic_fallback",
      isDemo: true,
      createdAt: now,
      updatedAt: now
    };
    const questions = [
      { id: "q1", prompt: "What unique sticker or decal is present on the laptop, and where is it placed?", hint: "Describe the sticker design and exact corner." },
      { id: "q2", prompt: "What is the approximate HP model line or series name?", hint: "Example: Pavilion, Envy, Victus, or EliteBook." },
      { id: "q3", prompt: "Can you describe a physical mark, scratch, or port wear on the chassis?", hint: "Mention which side or port is affected." }
    ];
    const session = {
      id: "VER-DEMO-001",
      investigationId: inv.id,
      matchCandidateId: match.id,
      lostItemId: lostLaptop.id,
      foundItemId: foundLaptop.id,
      organizationId: uniOrg.id,
      claimantUserId: "demo-user-owner",
      status: "IN_PROGRESS" /* IN_PROGRESS */,
      questions,
      claimantAnswers: {},
      aiConsistencyScore: null,
      aiRecommendation: null,
      inconsistencies: [],
      reviewedByAdminId: null,
      reviewNotes: null,
      isDemo: true,
      createdAt: now,
      updatedAt: now
    };
    this.db.lostItems.push(lostLaptop);
    this.db.foundItems.push(foundLaptop);
    this.db.matchCandidates.push(match);
    this.db.investigations.push(inv);
    this.db.verificationSessions.push(session);
    this.db.verificationAnswers.push({
      id: "VANS-DEMO-001",
      verificationSessionId: session.id,
      referenceAnswers: {
        q1: foundLaptop.privateDistinguishingCharacteristics,
        q2: "HP Pavilion 15",
        q3: "Faint scratch next to the left USB-C port"
      },
      claimantAnswers: {},
      evaluationNotes: "Awaiting claimant responses.",
      updatedAt: now
    });
    this.db.recoveryRequests.push({
      id: "REC-DEMO-001",
      investigationId: inv.id,
      verificationSessionId: session.id,
      lostItemId: lostLaptop.id,
      foundItemId: foundLaptop.id,
      organizationId: uniOrg.id,
      claimantUserId: "demo-user-owner",
      stage: "VERIFICATION" /* VERIFICATION */,
      handoverLocation: null,
      handoverScheduledAt: null,
      handoverCode: null,
      confirmedByAdminId: null,
      isDemo: true,
      createdAt: now,
      updatedAt: now
    });
    this.db.agentExecutions.push(
      {
        id: "EXEC-DEMO-1",
        investigationId: inv.id,
        reportId: lostLaptop.id,
        agentName: "Vision Detective" /* VISION_DETECTIVE */,
        state: "COMPLETED" /* COMPLETED */,
        inputSummary: "Analyzed lost laptop image & metadata",
        outputSummary: "Detected Electronics / Laptop / HP / Black (3 visual features)",
        source: "deterministic",
        retries: 0,
        durationMs: 42,
        error: null,
        isDemo: true,
        startedAt: now,
        completedAt: now
      },
      {
        id: "EXEC-DEMO-2",
        investigationId: inv.id,
        reportId: foundLaptop.id,
        agentName: "Location Detective" /* LOCATION_DETECTIVE */,
        state: "COMPLETED" /* COMPLETED */,
        inputSummary: "Compared University Library vs University Canteen",
        outputSummary: "0.22 km distance, 0.83 hrs delta (Location score 92/100)",
        source: "deterministic",
        retries: 0,
        durationMs: 11,
        error: null,
        isDemo: true,
        startedAt: now,
        completedAt: now
      },
      {
        id: "EXEC-DEMO-3",
        investigationId: inv.id,
        reportId: lostLaptop.id,
        agentName: "Match Intelligence" /* MATCH_INTELLIGENCE */,
        state: "COMPLETED" /* COMPLETED */,
        inputSummary: "Evaluated candidate FOUND-201 against LOST-101",
        outputSummary: "Weighted match score: 91/100",
        source: "deterministic",
        retries: 0,
        durationMs: 18,
        error: null,
        isDemo: true,
        startedAt: now,
        completedAt: now
      },
      {
        id: "EXEC-DEMO-4",
        investigationId: inv.id,
        reportId: lostLaptop.id,
        agentName: "Ownership Verifier" /* OWNERSHIP_VERIFIER */,
        state: "WAITING_FOR_REVIEW" /* WAITING_FOR_REVIEW */,
        inputSummary: "Generated 3 private ownership verification questions",
        outputSummary: "Session VER-001 awaiting claimant responses",
        source: "deterministic",
        retries: 0,
        durationMs: 15,
        error: null,
        isDemo: true,
        startedAt: now,
        completedAt: now
      }
    );
    this.db.agentMessages.push(
      {
        id: "MSG-DEMO-1",
        investigationId: inv.id,
        reportId: lostLaptop.id,
        fromAgent: "Chief Detective" /* CHIEF_DETECTIVE */,
        toAgent: "Vision Detective" /* VISION_DETECTIVE */,
        messageType: "ANALYZE_IMAGE",
        summary: "Extract visual features for LOST-101 and FOUND-201",
        payload: { lostItemId: lostLaptop.id, foundItemId: foundLaptop.id },
        isDemo: true,
        timestamp: now
      },
      {
        id: "MSG-DEMO-2",
        investigationId: inv.id,
        reportId: lostLaptop.id,
        fromAgent: "Match Intelligence" /* MATCH_INTELLIGENCE */,
        toAgent: "Chief Detective" /* CHIEF_DETECTIVE */,
        messageType: "CANDIDATE_RANKED",
        summary: "Candidate FOUND-201 scored 91/100 against LOST-101",
        payload: { matchCandidateId: match.id, weightedScore: 91 },
        isDemo: true,
        timestamp: now
      },
      {
        id: "MSG-DEMO-3",
        investigationId: inv.id,
        reportId: lostLaptop.id,
        fromAgent: "Chief Detective" /* CHIEF_DETECTIVE */,
        toAgent: "Ownership Verifier" /* OWNERSHIP_VERIFIER */,
        messageType: "START_VERIFICATION",
        summary: "Verification session VER-001 opened for claimant",
        payload: { verificationSessionId: session.id },
        isDemo: true,
        timestamp: now
      }
    );
    this.db.notifications.push({
      id: "NOTIF-DEMO-1",
      userId: "demo-user-owner",
      organizationId: uniOrg.id,
      type: "RECOVERY_ROOM_CREATED",
      title: "Private Recovery Room FR-2026-001 Opened (91/100)",
      message: "Maya Verma reported finding a Matte Black HP Laptop at University Canteen matching LOST-DEMO-101. Open your Recovery Room to chat & verify ownership.",
      relatedId: inv.id,
      recoveryRoomId: "FR-2026-001",
      read: false,
      isDemo: true,
      createdAt: now
    });
    const demoFoundResponse = {
      id: "FRESP-DEMO-001",
      lostItemId: lostLaptop.id,
      finderId: "demo-user-finder",
      finderDisplayName: "Maya Verma (Demo Finder)",
      organizationId: uniOrg.id,
      foundLocation: "University Canteen (Main Counter)",
      dateFound: today,
      approximateTime: "15:05",
      coordinates: { lat: 12.9729, lng: 77.5961 },
      observations: "Matte black 15-inch HP laptop left near Counter 3; handed over to Central Security Desk.",
      supportingNotes: "Has a small circular robotics sticker near bottom-left edge.",
      initialMessage: "Hi Aarav, I found a black HP laptop near the university canteen and left it safely at the Central Security Desk.",
      imageUrls: ["/src/assets/images/demo_found_laptop_1796877869020.jpg"],
      visionAnalysis: foundLaptop.visionAnalysis,
      matchCandidateId: match.id,
      recoveryRoomId: "FR-2026-001",
      status: "CONVERSATION_ACTIVE" /* CONVERSATION_ACTIVE */,
      isDemo: true,
      createdAt: now,
      updatedAt: now
    };
    const demoRoom = {
      id: "FR-2026-001",
      lostItemId: lostLaptop.id,
      foundResponseId: demoFoundResponse.id,
      foundItemId: foundLaptop.id,
      investigationId: inv.id,
      matchCandidateId: match.id,
      organizationId: uniOrg.id,
      ownerUserId: "demo-user-owner",
      ownerDisplayName: "Aarav Sharma (Demo Student)",
      finderUserId: "demo-user-finder",
      finderDisplayName: "Maya Verma (Demo Finder)",
      itemName: lostLaptop.itemName,
      itemCategory: lostLaptop.category,
      itemImageUrl: lostLaptop.imageUrls[0] || null,
      matchScore: 91,
      matchBreakdown: match.breakdown,
      matchExplanation: match.matchExplanation,
      status: "CONVERSATION_ACTIVE" /* CONVERSATION_ACTIVE */,
      sessionApproved: true,
      sessionApprovedAt: now,
      sessionApprovedByAdminId: "demo-org-admin",
      suspiciousFlagged: false,
      lastMessagePreview: demoFoundResponse.initialMessage,
      lastMessageAt: now,
      isDemo: true,
      createdAt: now,
      updatedAt: now
    };
    match.foundResponseId = demoFoundResponse.id;
    inv.foundResponseId = demoFoundResponse.id;
    inv.recoveryRoomId = demoRoom.id;
    session.recoveryRoomId = demoRoom.id;
    this.db.recoveryRequests[0].recoveryRoomId = demoRoom.id;
    this.db.foundResponses.push(demoFoundResponse);
    this.db.recoveryRooms.push(demoRoom);
    this.db.recoveryMessages.push(
      {
        id: "RMSG-DEMO-1",
        roomId: demoRoom.id,
        senderUserId: "system",
        senderDisplayName: "FINDLY AI Orchestrator",
        senderRole: "AI_ASSISTANT",
        messageType: "AI_GUIDANCE",
        body: "Private Recovery Room FR-2026-001 initialized. AI agents scored 91% similarity between the Library lost report and Canteen found report. Please verify ownership via proof or chat before arranging collection.",
        attachmentIds: [],
        readByUserIds: ["demo-user-owner", "demo-user-finder"],
        createdAt: now
      },
      {
        id: "RMSG-DEMO-2",
        roomId: demoRoom.id,
        senderUserId: "demo-user-finder",
        senderDisplayName: "Maya Verma (Demo Finder)",
        senderRole: "FINDER",
        messageType: "TEXT",
        body: demoFoundResponse.initialMessage,
        attachmentIds: [],
        readByUserIds: ["demo-user-finder"],
        createdAt: now
      }
    );
    this.db.recoveryTimeline.push(
      {
        id: "RTL-DEMO-1",
        roomId: demoRoom.id,
        eventType: "LOST_REPORT_PUBLISHED",
        title: "Lost report published",
        description: "Black HP Pavilion Laptop reported lost at University Library (2nd Floor Reading Hall).",
        actorName: "Aarav Sharma (Demo Student)",
        timestamp: now
      },
      {
        id: "RTL-DEMO-2",
        roomId: demoRoom.id,
        eventType: "FOUND_RESPONSE_RECEIVED",
        title: "Found response submitted",
        description: "Maya Verma reported finding a matching Matte Black HP Laptop at University Canteen.",
        actorName: "Maya Verma (Demo Finder)",
        timestamp: now
      },
      {
        id: "RTL-DEMO-3",
        roomId: demoRoom.id,
        eventType: "RECOVERY_ROOM_CREATED",
        title: "AI Match & Recovery Room FR-2026-001 Created",
        description: "Multi-agent pipeline computed 91% similarity score and opened private Recovery Room.",
        actorName: "Chief Detective",
        timestamp: now
      }
    );
    this.db.recoveryConfirmations.push({
      id: "RCONF-DEMO-001",
      roomId: demoRoom.id,
      ownerConfirmed: false,
      ownerConfirmedAt: null,
      finderConfirmed: false,
      finderConfirmedAt: null,
      completed: false,
      completedAt: null,
      recoverySummary: null
    });
    this.persist();
  }
};
var store = new DataStore(process.env.NODE_ENV !== "test");

// server/services/geminiService.ts
var GEMINI_MODEL = "gemini-4-hydrogen";
var REQUEST_TIMEOUT_MS = 14e3;
var VisionJsonSchema = z.object({
  category: z.nativeEnum(ItemCategory),
  object: z.string().min(1).max(80),
  brand: z.string().min(1).max(60),
  color: z.string().min(1).max(40),
  features: z.array(z.string().min(1).max(120)).min(1).max(8),
  structuredSummary: z.string().min(5).max(400)
});
var SemanticCompareJsonSchema = z.object({
  similarityScore: z.number().min(0).max(100),
  explanation: z.string().min(5).max(400),
  matchingAttributes: z.array(z.string()).max(6)
});
var QuestionsJsonSchema = z.object({
  questions: z.array(
    z.object({
      id: z.string().min(1).max(20),
      prompt: z.string().min(8).max(240),
      hint: z.string().min(2).max(160)
    })
  ).min(2).max(4)
});
var VerificationEvalJsonSchema = z.object({
  consistencyScore: z.number().min(0).max(100),
  inconsistencies: z.array(z.string().max(240)).max(6),
  recommendation: z.string().min(5).max(400)
});
var SummaryJsonSchema = z.object({
  summary: z.string().min(10).max(500)
});
var cachedClient = null;
var cachedApiKey = "";
function getGeminiClient() {
  if (process.env.NODE_ENV === "test" || process.env.VITEST === "true") {
    return null;
  }
  const { geminiApiKey } = getServerConfig();
  if (!geminiApiKey) return null;
  if (!cachedClient || cachedApiKey !== geminiApiKey) {
    cachedClient = new GoogleGenAI({
      apiKey: geminiApiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build"
        }
      }
    });
    cachedApiKey = geminiApiKey;
  }
  return cachedClient;
}
async function withTimeoutAndRetry(fn, retries = 2, timeoutMs = REQUEST_TIMEOUT_MS) {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const result = await Promise.race([
          fn(),
          new Promise((_, reject) => {
            controller.signal.addEventListener("abort", () => reject(new Error("Gemini request timed out")));
          })
        ]);
        return result;
      } finally {
        clearTimeout(timer);
      }
    } catch (err) {
      lastErr = err;
      if (attempt < retries) {
        const delayMs = 300 * Math.pow(2, attempt);
        await new Promise((r) => setTimeout(r, delayMs));
      }
    }
  }
  throw lastErr;
}
function isGeminiConfigured() {
  return Boolean(getServerConfig().geminiApiKey);
}
async function analyzeItemImageWithGemini(params) {
  const imageData = params.imageUrl ? readImageAsBase64ForAnalysis(params.imageUrl) : null;
  const fallbackKey = crypto4.createHash("sha256").update(`${params.itemName}|${params.category}|${params.brand}|${params.color}|${params.description}`).digest("hex");
  const cacheKey = imageData?.sha256 || fallbackKey;
  const existing = store.snapshot().itemFeatures.find((f) => f.imageHash === cacheKey);
  if (existing) {
    return existing;
  }
  const client = getGeminiClient();
  if (client && imageData) {
    try {
      const result = await withTimeoutAndRetry(async () => {
        const response = await client.models.generateContent({
          model: GEMINI_MODEL,
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType: imageData.mimeType,
                  data: imageData.base64
                }
              },
              {
                text: `Analyze this lost/found item image for an investigation platform. Item hint: ${params.itemName} (${params.category}, ${params.color}, brand ${params.brand}). Return visible object category, object type, visible brand, primary color, up to 6 visible physical features, and a concise 1-sentence objective visual summary.`
              }
            ]
          },
          config: {
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                category: { type: Type.STRING, enum: Object.values(ItemCategory) },
                object: { type: Type.STRING },
                brand: { type: Type.STRING },
                color: { type: Type.STRING },
                features: { type: Type.ARRAY, items: { type: Type.STRING } },
                structuredSummary: { type: Type.STRING }
              },
              required: ["category", "object", "brand", "color", "features", "structuredSummary"]
            }
          }
        });
        const raw = (response.text ?? "{}").trim();
        return VisionJsonSchema.parse(JSON.parse(raw));
      });
      const analysis = {
        id: `VIS-${crypto4.randomUUID().slice(0, 10)}`,
        imageHash: cacheKey,
        agent: "Vision Detective" /* VISION_DETECTIVE */,
        category: result.category,
        object: result.object,
        brand: result.brand,
        color: result.color,
        features: result.features,
        structuredSummary: result.structuredSummary,
        source: "gemini",
        modelUsed: GEMINI_MODEL,
        analyzedAt: (/* @__PURE__ */ new Date()).toISOString()
      };
      await store.runTransaction((db) => {
        if (!db.itemFeatures.some((f) => f.imageHash === cacheKey)) {
          db.itemFeatures.push(analysis);
        }
      });
      return analysis;
    } catch (err) {
      console.warn("Gemini vision fallback engaged:", err instanceof Error ? err.message : String(err));
    }
  }
  const tokens = params.description.split(/[.,;]+/).map((s) => s.trim()).filter((s) => s.length >= 6).slice(0, 4);
  const features = Array.from(
    /* @__PURE__ */ new Set([
      `${params.color} exterior finish`,
      params.brand && params.brand !== "Unknown" ? `${params.brand} branding` : "Unbranded housing",
      ...tokens
    ])
  ).slice(0, 6);
  const fallback = {
    id: `VIS-${crypto4.randomUUID().slice(0, 10)}`,
    imageHash: cacheKey,
    agent: "Vision Detective" /* VISION_DETECTIVE */,
    category: params.category,
    object: params.itemName,
    brand: params.brand || "Unknown",
    color: params.color,
    features,
    structuredSummary: `${params.color} ${params.brand !== "Unknown" ? params.brand + " " : ""}${params.itemName} (${params.category}).`,
    source: "deterministic_fallback",
    modelUsed: "deterministic-vision-v1",
    analyzedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
  await store.runTransaction((db) => {
    if (!db.itemFeatures.some((f) => f.imageHash === cacheKey)) {
      db.itemFeatures.push(fallback);
    }
  });
  return fallback;
}
var VisionPreviewJsonSchema = z.object({
  category: z.nativeEnum(ItemCategory),
  objectType: z.string().min(1).max(80),
  brand: z.string().min(1).max(60),
  color: z.string().min(1).max(40),
  shape: z.string().min(1).max(60),
  visibleFeatures: z.array(z.string().min(1).max(120)).min(1).max(6),
  distinguishingCharacteristics: z.array(z.string().min(1).max(120)).max(5),
  suggestedDescription: z.string().min(10).max(500)
});
async function analyzePreviewImagesWithGemini(params) {
  const loadedImages = params.imageUrls.slice(0, 3).map((u) => readImageAsBase64ForAnalysis(u)).filter((img) => Boolean(img));
  const client = getGeminiClient();
  if (client && loadedImages.length > 0) {
    try {
      const parts = loadedImages.map((img) => ({
        inlineData: { mimeType: img.mimeType, data: img.base64 }
      }));
      parts.push({
        text: `Analyze these item photographs for a Lost & Found report form.${params.hintName ? ` User item hint: ${params.hintName}.` : ""}${params.category ? ` Category hint: ${params.category}.` : ""}${params.notes ? ` Notes: ${params.notes}.` : ""}
Extract:
- category (one of ${Object.values(ItemCategory).join(", ")})
- objectType (concise name like "Bifold Leather Wallet" or "15-inch Laptop")
- brand (visible brand or "Unknown")
- color (primary color)
- shape (concise physical form/shape, e.g. "Rectangular clamshell", "Slim folded")
- visibleFeatures (3-5 objective visible exterior details)
- distinguishingCharacteristics (up to 4 subtle marks, stickers, wear, or textures visible)
- suggestedDescription (clear 1-2 sentence public description without inventing facts not visible).`
      });
      const parsed = await withTimeoutAndRetry(async () => {
        const response = await client.models.generateContent({
          model: GEMINI_MODEL,
          contents: { parts },
          config: {
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                category: { type: Type.STRING, enum: Object.values(ItemCategory) },
                objectType: { type: Type.STRING },
                brand: { type: Type.STRING },
                color: { type: Type.STRING },
                shape: { type: Type.STRING },
                visibleFeatures: { type: Type.ARRAY, items: { type: Type.STRING } },
                distinguishingCharacteristics: { type: Type.ARRAY, items: { type: Type.STRING } },
                suggestedDescription: { type: Type.STRING }
              },
              required: [
                "category",
                "objectType",
                "brand",
                "color",
                "shape",
                "visibleFeatures",
                "distinguishingCharacteristics",
                "suggestedDescription"
              ]
            }
          }
        });
        const raw = (response.text ?? "{}").trim();
        return VisionPreviewJsonSchema.parse(JSON.parse(raw));
      });
      return {
        ...parsed,
        source: "gemini",
        modelUsed: GEMINI_MODEL
      };
    } catch (err) {
      console.warn("Gemini vision preview fallback engaged:", err instanceof Error ? err.message : String(err));
    }
  }
  const combinedHint = `${params.hintName || ""} ${params.notes || ""}`.toLowerCase();
  let inferredCategory = params.category || "Other" /* OTHER */;
  let inferredObject = params.hintName?.trim() || "Personal Item";
  let inferredShape = "Standard compact profile";
  if (!params.category) {
    if (combinedHint.includes("laptop") || combinedHint.includes("phone") || combinedHint.includes("headphone")) {
      inferredCategory = "Electronics" /* ELECTRONICS */;
      inferredObject = combinedHint.includes("phone") ? "Smartphone" : "Laptop Computer";
      inferredShape = "Rectangular clamshell";
    } else if (combinedHint.includes("wallet")) {
      inferredCategory = "Wallets" /* WALLETS */;
      inferredObject = "Leather Wallet";
      inferredShape = "Slim bifold";
    } else if (combinedHint.includes("bag") || combinedHint.includes("backpack")) {
      inferredCategory = "Bags" /* BAGS */;
      inferredObject = "Commuter Backpack";
      inferredShape = "Soft-shell zip pack";
    }
  }
  const colorCandidates = ["Black", "Silver", "Blue", "Brown", "Tan", "Grey", "Red", "White"];
  const detectedColor = colorCandidates.find((c) => combinedHint.includes(c.toLowerCase())) || "Neutral / Charcoal";
  return {
    category: inferredCategory,
    objectType: inferredObject,
    brand: "Unknown",
    color: detectedColor,
    shape: inferredShape,
    visibleFeatures: [
      `${detectedColor} primary finish`,
      `${loadedImages.length || params.imageUrls.length} uploaded photograph(s) inspected`,
      "Clean exterior silhouette ready for review"
    ],
    distinguishingCharacteristics: [
      "Surface wear or corner markings should be confirmed before publishing"
    ],
    suggestedDescription: `${detectedColor} ${inferredObject} (${inferredShape.toLowerCase()}). Please review and add exact location details before submitting.`,
    source: "deterministic_fallback",
    modelUsed: "deterministic-vision-v1"
  };
}
async function compareDescriptionsWithGemini(params) {
  const client = getGeminiClient();
  if (client) {
    try {
      const parsed = await withTimeoutAndRetry(async () => {
        const response = await client.models.generateContent({
          model: GEMINI_MODEL,
          contents: `Compare these two Lost & Found item reports objectively without inventing facts.
Lost report: ${params.lostDescription}
Lost visual features: ${params.lostFeatures.join(", ")}
Found report: ${params.foundDescription}
Found visual features: ${params.foundFeatures.join(", ")}
Score similarity from 0 to 100 and explain briefly.`,
          config: {
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                similarityScore: { type: Type.NUMBER },
                explanation: { type: Type.STRING },
                matchingAttributes: { type: Type.ARRAY, items: { type: Type.STRING } }
              },
              required: ["similarityScore", "explanation", "matchingAttributes"]
            }
          }
        });
        const raw = (response.text ?? "{}").trim();
        return SemanticCompareJsonSchema.parse(JSON.parse(raw));
      });
      return {
        similarityScore: Math.round(parsed.similarityScore),
        explanation: parsed.explanation,
        source: "gemini"
      };
    } catch (err) {
      console.warn("Gemini semantic compare fallback engaged:", err instanceof Error ? err.message : String(err));
    }
  }
  return {
    similarityScore: -1,
    // Signals caller to retain deterministic lexical similarity
    explanation: "Evaluated using deterministic lexical and visual feature overlap.",
    source: "deterministic_fallback"
  };
}
async function generateVerificationQuestionsWithGemini(params) {
  const client = getGeminiClient();
  if (client) {
    try {
      const parsed = await withTimeoutAndRetry(async () => {
        const response = await client.models.generateContent({
          model: GEMINI_MODEL,
          contents: `Generate 3 non-leading ownership verification questions for a claimant trying to recover a ${params.category} (${params.brand} ${params.itemName}). Base the questions on these private distinguishing characteristics WITHOUT revealing any answers in the questions or hints:
"${params.privateDistinguishingDetails}"`,
          config: {
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                questions: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      id: { type: Type.STRING },
                      prompt: { type: Type.STRING },
                      hint: { type: Type.STRING }
                    },
                    required: ["id", "prompt", "hint"]
                  }
                }
              },
              required: ["questions"]
            }
          }
        });
        const raw = (response.text ?? "{}").trim();
        return QuestionsJsonSchema.parse(JSON.parse(raw));
      });
      return {
        questions: parsed.questions.map((q, idx) => ({
          id: `q${idx + 1}`,
          prompt: q.prompt,
          hint: q.hint
        })),
        source: "gemini"
      };
    } catch (err) {
      console.warn("Gemini question gen fallback engaged:", err instanceof Error ? err.message : String(err));
    }
  }
  const lower = params.privateDistinguishingDetails.toLowerCase();
  const questions = [
    {
      id: "q1",
      prompt: lower.includes("sticker") || lower.includes("decal") ? `What unique sticker, mark, or personalization is on the ${params.itemName}, and where is it located?` : `What unique personal marking, engraving, or accessory distinguishes your ${params.itemName}?`,
      hint: "Be specific about position, wording, or appearance."
    },
    {
      id: "q2",
      prompt: `What is the exact model, sub-edition, or contents inside/on the ${params.brand !== "Unknown" ? params.brand + " " : ""}${params.itemName}?`,
      hint: "Provide details not visible in the public listing."
    },
    {
      id: "q3",
      prompt: "Describe any wear, scratch, damage, or distinctive detail around corners, ports, or compartments.",
      hint: "Mention exact location and nature of the mark."
    }
  ];
  return { questions, source: "deterministic_fallback" };
}
async function evaluateVerificationWithGemini(params) {
  const client = getGeminiClient();
  if (client) {
    try {
      const qaText = params.questions.map((q) => `Q: ${q.prompt}
Claimant Answer: ${params.claimantAnswers[q.id] || "(blank)"}`).join("\n\n");
      const parsed = await withTimeoutAndRetry(async () => {
        const response = await client.models.generateContent({
          model: GEMINI_MODEL,
          contents: `Evaluate claimant verification answers against protected reference details for an organization administrator review. Never auto-approve without human review.

Protected Reference Characteristics:
"${params.referenceDetails}"

Claimant Responses:
${qaText}`,
          config: {
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                consistencyScore: { type: Type.NUMBER },
                inconsistencies: { type: Type.ARRAY, items: { type: Type.STRING } },
                recommendation: { type: Type.STRING }
              },
              required: ["consistencyScore", "inconsistencies", "recommendation"]
            }
          }
        });
        const raw = (response.text ?? "{}").trim();
        return VerificationEvalJsonSchema.parse(JSON.parse(raw));
      });
      return {
        consistencyScore: Math.round(parsed.consistencyScore),
        inconsistencies: parsed.inconsistencies,
        recommendation: parsed.recommendation,
        source: "gemini"
      };
    } catch (err) {
      console.warn("Gemini verification eval fallback engaged:", err instanceof Error ? err.message : String(err));
    }
  }
  return {
    consistencyScore: -1,
    inconsistencies: [],
    recommendation: "Evaluated deterministically.",
    source: "deterministic_fallback"
  };
}
async function summarizeInvestigationWithGemini(params) {
  const client = getGeminiClient();
  if (client) {
    try {
      const parsed = await withTimeoutAndRetry(async () => {
        const response = await client.models.generateContent({
          model: GEMINI_MODEL,
          contents: `Write a concise 2-sentence factual investigation brief for Lost item "${params.lostItemName}" and Found item "${params.foundItemName}" with weighted match score ${params.weightedScore}/100. Location note: ${params.locationReasoning}`,
          config: {
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                summary: { type: Type.STRING }
              },
              required: ["summary"]
            }
          }
        });
        const raw = (response.text ?? "{}").trim();
        return SummaryJsonSchema.parse(JSON.parse(raw));
      });
      return { summary: parsed.summary, source: "gemini" };
    } catch (err) {
      console.warn("Gemini summary fallback engaged:", err instanceof Error ? err.message : String(err));
    }
  }
  return {
    summary: `Match candidate between "${params.lostItemName}" and "${params.foundItemName}" achieved a weighted score of ${params.weightedScore}/100. ${params.locationReasoning}`,
    source: "deterministic_fallback"
  };
}
var EvidenceAnalysisJsonSchema = z.object({
  relevanceSummary: z.string().min(8).max(400),
  consistencyScore: z.number().min(0).max(100),
  inconsistencies: z.array(z.string().max(240)).max(5),
  recommendation: z.string().min(8).max(400)
});
async function analyzeVerificationEvidenceWithGemini(params) {
  const attachmentData = params.attachmentId && params.attachmentMimeType && (params.attachmentMimeType.startsWith("image/") || params.attachmentMimeType === "application/pdf") ? readRoomAttachmentAsBase64(params.attachmentId, params.attachmentMimeType) : null;
  const client = getGeminiClient();
  if (client) {
    try {
      const parts = [];
      if (attachmentData) {
        parts.push({
          inlineData: {
            mimeType: attachmentData.mimeType,
            data: attachmentData.base64
          }
        });
      }
      parts.push({
        text: `Evaluate ownership proof submitted inside a private Recovery Room for "${params.itemName}" (${params.category}).
Evidence Type: ${params.evidenceType}
Submitter Notes: "${params.description}"
Protected Reference Characteristics (NEVER quote or reveal in output): "${params.protectedLostDetails} | ${params.protectedFoundDetails}"
Return a factual relevanceSummary, consistencyScore (0-100), any inconsistencies, and a non-leaking recommendation for human reviewer verification.`
      });
      const parsed = await withTimeoutAndRetry(async () => {
        const response = await client.models.generateContent({
          model: GEMINI_MODEL,
          contents: { parts },
          config: {
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                relevanceSummary: { type: Type.STRING },
                consistencyScore: { type: Type.NUMBER },
                inconsistencies: { type: Type.ARRAY, items: { type: Type.STRING } },
                recommendation: { type: Type.STRING }
              },
              required: ["relevanceSummary", "consistencyScore", "inconsistencies", "recommendation"]
            }
          }
        });
        const raw = (response.text ?? "{}").trim();
        return EvidenceAnalysisJsonSchema.parse(JSON.parse(raw));
      });
      return {
        relevanceSummary: parsed.relevanceSummary,
        consistencyScore: Math.round(parsed.consistencyScore),
        inconsistencies: parsed.inconsistencies,
        recommendation: parsed.recommendation,
        source: "gemini"
      };
    } catch (err) {
      console.warn("Gemini evidence analysis fallback engaged:", err instanceof Error ? err.message : String(err));
    }
  }
  const refTokens = new Set(
    `${params.protectedLostDetails} ${params.protectedFoundDetails} ${params.itemName}`.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3)
  );
  const evTokens = params.description.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3);
  const overlapCount = evTokens.filter((w) => refTokens.has(w)).length;
  const baseScore = attachmentData ? 62 : 48;
  const bonus = Math.min(34, overlapCount * 9);
  const score = Math.min(96, baseScore + bonus);
  const inconsistencies = [];
  if (evTokens.length < 4) {
    inconsistencies.push("Submitted explanation is brief; additional specific serial or purchase context helps reviewers.");
  }
  if (!attachmentData && (params.evidenceType === "OLD_PHOTO" || params.evidenceType === "PURCHASE_RECEIPT" || params.evidenceType === "WARRANTY_DOC")) {
    inconsistencies.push("Document or image proof was described without an attached file.");
  }
  return {
    relevanceSummary: `${params.evidenceType.replace(/_/g, " ")} submitted for ${params.itemName}${attachmentData ? " with attached file verified on disk" : ""}.`,
    consistencyScore: score,
    inconsistencies,
    recommendation: score >= 70 ? "Evidence aligns with documented item attributes. Ready for authorized admin approval." : "Partial alignment detected. Request one additional verifying proof or quick live video inspection before approving handover.",
    source: "deterministic_fallback"
  };
}
var AssistantGuidanceJsonSchema = z.object({
  guidance: z.string().min(10).max(900),
  suggestedChecklist: z.array(z.string().max(160)).max(5)
});
async function generateVerificationAssistantGuidance(params) {
  const client = getGeminiClient();
  if (client) {
    try {
      const msgTranscript = params.recentMessages.slice(-10).map((m) => `[${m.senderRole}] ${m.senderDisplayName}: ${m.body}`).join("\n");
      const parsed = await withTimeoutAndRetry(async () => {
        const response = await client.models.generateContent({
          model: GEMINI_MODEL,
          contents: `You are the FINDLY AI Verification Assistant inside private Recovery Room ${params.roomId} for "${params.itemName}" (similarity ${params.matchScore}/100, current status: ${params.workflowStatus}).
Action requested: ${params.action}
User question: ${params.question || "(none)"}
Submitted evidence count: ${params.evidenceCount}, Verified: ${params.hasApprovedVerification}
Recent room chat:
${msgTranscript || "(no messages yet)"}

Provide neutral, safe, non-leaking guidance (never reveal private answers, never declare ownership verified without admin approval). Include up to 4 concise action checklist items.`,
          config: {
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                guidance: { type: Type.STRING },
                suggestedChecklist: { type: Type.ARRAY, items: { type: Type.STRING } }
              },
              required: ["guidance", "suggestedChecklist"]
            }
          }
        });
        const raw = (response.text ?? "{}").trim();
        return AssistantGuidanceJsonSchema.parse(JSON.parse(raw));
      });
      return { ...parsed, source: "gemini" };
    } catch (err) {
      console.warn("Gemini verification assistant fallback engaged:", err instanceof Error ? err.message : String(err));
    }
  }
  if (params.action === "SUMMARIZE") {
    const count = params.recentMessages.length;
    const latest = params.recentMessages[count - 1];
    return {
      guidance: count === 0 ? `Recovery Room ${params.roomId} is initialized (${params.matchScore}/100 similarity). No chat messages have been exchanged yet.` : `Room ${params.roomId} has ${count} message(s) and ${params.evidenceCount} proof submission(s). Latest update from ${latest.senderDisplayName}: "${latest.body.slice(0, 140)}".`,
      suggestedChecklist: [
        params.evidenceCount === 0 ? "Upload ownership proof (receipt, old photo, or identifying mark)" : "Review submitted ownership evidence",
        params.hasApprovedVerification ? "Finalize safe public collection details" : "Complete verification review before arranging pickup"
      ],
      source: "deterministic_fallback"
    };
  }
  if (params.action === "CHECK_MISSING") {
    const missing = [];
    if (params.evidenceCount === 0) missing.push("At least one private ownership proof upload (photo, receipt, or serial evidence)");
    if (!params.hasApprovedVerification) missing.push("Authorized verification approval or optional live video check");
    return {
      guidance: missing.length === 0 ? `All verification prerequisites for ${params.itemName} are present. You can proceed with safe collection coordination and dual-party confirmation.` : `Remaining verification items for ${params.itemName}: ${missing.join("; ")}.`,
      suggestedChecklist: missing.length > 0 ? missing : ["Confirm collection slot & pickup PIN", "Complete dual-party handover confirmation"],
      source: "deterministic_fallback"
    };
  }
  if (params.action === "HANDOVER_ADVICE") {
    return {
      guidance: "Always schedule collection at an organization security desk, campus lost-and-found office, or staffed public counter during daylight hours. Never share personal home addresses or complete handover before ownership verification is approved.",
      suggestedChecklist: [
        "Use Campus Security Desk or University Lost & Found Office",
        "Verify the issued pickup PIN at handover",
        "Both owner and finder confirm handover inside this Recovery Room"
      ],
      source: "deterministic_fallback"
    };
  }
  const questionReply = params.question ? `Regarding "${params.question}": keep all communication inside Recovery Room ${params.roomId}. ` : "";
  return {
    guidance: `${questionReply}Current stage is ${params.workflowStatus.replace(/_/g, " ")}. Share supporting ownership proof (such as an older photograph, purchase receipt, or serial note) or start a live WebRTC video check so an authorized reviewer can approve safe handover.`,
    suggestedChecklist: [
      "Answer ownership verification prompts or upload private proof",
      "Use live video verification if visual confirmation is helpful",
      "Arrange collection only at a verified public or security desk after approval"
    ],
    source: "deterministic_fallback"
  };
}

// server/routes/api.ts
import crypto9 from "crypto";
import express from "express";

// server/agents/orchestrator.ts
import crypto6 from "crypto";

// server/agents/matchIntelligence.ts
import crypto5 from "crypto";
var MATCH_WEIGHTS = {
  imageSimilarity: 0.3,
  descriptionSimilarity: 0.25,
  categoryMatch: 0.15,
  locationRelevance: 0.15,
  timestampRelevance: 0.1,
  brandAndColor: 0.05
};
var STOP_WORDS = /* @__PURE__ */ new Set([
  "the",
  "a",
  "an",
  "in",
  "on",
  "at",
  "of",
  "to",
  "and",
  "or",
  "for",
  "with",
  "near",
  "was",
  "is",
  "left",
  "found",
  "item"
]);
function tokenizeText(text) {
  return new Set(
    text.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 2 && !STOP_WORDS.has(w))
  );
}
function computeLexicalSimilarity(textA, textB) {
  const tokensA = tokenizeText(textA);
  const tokensB = tokenizeText(textB);
  if (tokensA.size === 0 || tokensB.size === 0) return 0;
  let intersection = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) intersection++;
  }
  const union = tokensA.size + tokensB.size - intersection;
  if (union === 0) return 0;
  return Math.round(intersection / union * 100);
}
function computeCategoryScore(catA, catB) {
  if (catA === catB) return 100;
  const relatedElectronics = /* @__PURE__ */ new Set(["Electronics" /* ELECTRONICS */, "Accessories" /* ACCESSORIES */]);
  if (relatedElectronics.has(catA) && relatedElectronics.has(catB)) return 55;
  const relatedPersonal = /* @__PURE__ */ new Set(["Wallets" /* WALLETS */, "Bags" /* BAGS */, "Documents" /* DOCUMENTS */]);
  if (relatedPersonal.has(catA) && relatedPersonal.has(catB)) return 40;
  return 0;
}
function computeBrandAndColorScore(brandA, brandB, colorA, colorB) {
  const bA = brandA.trim().toLowerCase();
  const bB = brandB.trim().toLowerCase();
  const cA = colorA.trim().toLowerCase();
  const cB = colorB.trim().toLowerCase();
  let brandScore = 40;
  if (bA && bB && bA !== "unknown" && bB !== "unknown") {
    if (bA === bB || bA.includes(bB) || bB.includes(bA)) brandScore = 100;
    else brandScore = 0;
  }
  let colorScore = 30;
  if (cA && cB) {
    if (cA === cB || cA.includes(cB) || cB.includes(cA)) colorScore = 100;
    else {
      const wordsA = cA.split(/\s+/);
      const wordsB = cB.split(/\s+/);
      colorScore = wordsA.some((w) => wordsB.includes(w)) ? 75 : 0;
    }
  }
  return Math.round(brandScore * 0.5 + colorScore * 0.5);
}
function computeImageFeatureSimilarity(lost, found) {
  const featuresA = lost.visionAnalysis?.features || [];
  const featuresB = found.visionAnalysis?.features || [];
  const summaryA = `${lost.visionAnalysis?.structuredSummary || ""} ${lost.visionAnalysis?.object || ""} ${featuresA.join(" ")}`;
  const summaryB = `${found.visionAnalysis?.structuredSummary || ""} ${found.visionAnalysis?.object || ""} ${featuresB.join(" ")}`;
  if (!summaryA.trim() || !summaryB.trim()) {
    return lost.category === found.category ? 55 : 20;
  }
  const lexical = computeLexicalSimilarity(summaryA, summaryB);
  const objectBoost = lost.visionAnalysis?.object && found.visionAnalysis?.object && lost.visionAnalysis.object.toLowerCase() === found.visionAnalysis.object.toLowerCase() ? 25 : 0;
  return Math.min(100, Math.round(lexical * 0.75 + objectBoost + (lost.category === found.category ? 20 : 0)));
}
function computeWeightedScore(breakdown) {
  const raw = breakdown.imageSimilarity * MATCH_WEIGHTS.imageSimilarity + breakdown.descriptionSimilarity * MATCH_WEIGHTS.descriptionSimilarity + breakdown.categoryMatch * MATCH_WEIGHTS.categoryMatch + breakdown.locationRelevance * MATCH_WEIGHTS.locationRelevance + breakdown.timestampRelevance * MATCH_WEIGHTS.timestampRelevance + breakdown.brandAndColor * MATCH_WEIGHTS.brandAndColor;
  return Math.max(0, Math.min(100, Math.round(raw)));
}
function canCompareAcrossOrgs(lostOrg, foundOrg) {
  if (!lostOrg || !foundOrg) return false;
  if (lostOrg.id === foundOrg.id) return true;
  return lostOrg.crossOrgSearchAuthorized && foundOrg.crossOrgSearchAuthorized && lostOrg.authorizedPartnerOrgIds.includes(foundOrg.id) && foundOrg.authorizedPartnerOrgIds.includes(lostOrg.id);
}
async function evaluateCandidatePair(params) {
  const { lost, found, lostOrg, foundOrg } = params;
  if (!canCompareAcrossOrgs(lostOrg, foundOrg)) {
    return null;
  }
  const categoryMatch = computeCategoryScore(lost.category, found.category);
  if (categoryMatch === 0) {
    return null;
  }
  const locEval = runLocationDetective({
    lostLocation: lost.location,
    lostCoordinates: lost.coordinates,
    lostDate: lost.dateLost,
    lostTime: lost.approximateTime,
    foundLocation: found.foundLocation,
    foundCoordinates: found.coordinates,
    foundDate: found.dateFound,
    foundTime: found.approximateTime,
    lostOrg,
    foundOrg
  });
  const brandAndColor = computeBrandAndColorScore(lost.brand, found.brand, lost.color, found.color);
  const imageSimilarity = computeImageFeatureSimilarity(lost, found);
  const lostFullPublic = `${lost.itemName} ${lost.brand} ${lost.color} ${lost.description}`;
  const foundFullPublic = `${found.itemName} ${found.brand} ${found.color} ${found.publicDescription}`;
  let descriptionSimilarity = computeLexicalSimilarity(lostFullPublic, foundFullPublic);
  const nameSim = computeLexicalSimilarity(lost.itemName, found.itemName);
  descriptionSimilarity = Math.min(100, Math.round(descriptionSimilarity * 0.65 + nameSim * 0.35));
  const preliminaryBreakdown = {
    imageSimilarity,
    descriptionSimilarity,
    categoryMatch,
    locationRelevance: locEval.locationScore,
    timestampRelevance: locEval.timestampScore,
    brandAndColor
  };
  let preliminaryScore = computeWeightedScore(preliminaryBreakdown);
  let scoringSource = "deterministic";
  let explanation = `Matched on ${lost.category} category (${categoryMatch}/100), ${lost.brand}/${lost.color} attributes (${brandAndColor}/100), and ${locEval.reasoning}`;
  if (params.allowGeminiComparison !== false && preliminaryScore >= 50) {
    const semantic = await compareDescriptionsWithGemini({
      lostDescription: lostFullPublic,
      foundDescription: foundFullPublic,
      lostFeatures: lost.visionAnalysis?.features || [],
      foundFeatures: found.visionAnalysis?.features || []
    });
    if (semantic.source === "gemini" && semantic.similarityScore >= 0) {
      preliminaryBreakdown.descriptionSimilarity = Math.round(
        descriptionSimilarity * 0.4 + semantic.similarityScore * 0.6
      );
      preliminaryScore = computeWeightedScore(preliminaryBreakdown);
      scoringSource = "gemini_hybrid";
      explanation = `${semantic.explanation} (${locEval.reasoning})`;
    }
  }
  if (preliminaryScore < 45) {
    return null;
  }
  return {
    id: `MATCH-${crypto5.randomUUID().slice(0, 8).toUpperCase()}`,
    lostItemId: lost.id,
    foundItemId: found.id,
    organizationId: lost.organizationId,
    weightedScore: preliminaryScore,
    breakdown: preliminaryBreakdown,
    distanceKm: locEval.distanceKm,
    hoursApart: locEval.hoursApart,
    locationReasoning: locEval.reasoning,
    matchExplanation: explanation,
    scoringSource,
    status: "Potential Match",
    isDemo: Boolean(lost.isDemo || found.isDemo),
    createdAt: (/* @__PURE__ */ new Date()).toISOString()
  };
}

// server/agents/ownershipVerifier.ts
async function generatePrivateVerificationQuestions(params) {
  return generateVerificationQuestionsWithGemini(params);
}
async function evaluateClaimantVerification(params) {
  const combinedReference = `${params.referenceDetails} ${params.lostPrivateDetails}`.trim();
  const combinedClaimant = Object.values(params.claimantAnswers).join(" ").trim();
  const refTokens = tokenizeText(combinedReference);
  const ansTokens = tokenizeText(combinedClaimant);
  const matchedTokens = Array.from(ansTokens).filter((t) => refTokens.has(t));
  const lexicalScore = computeLexicalSimilarity(combinedReference, combinedClaimant);
  const coverageRatio = refTokens.size > 0 ? Math.min(1, matchedTokens.length / Math.min(6, refTokens.size)) : 0;
  let score = Math.round(lexicalScore * 0.4 + coverageRatio * 100 * 0.6);
  const inconsistencies = [];
  for (const q of params.questions) {
    const ans = (params.claimantAnswers[q.id] || "").trim();
    if (ans.length < 3) {
      inconsistencies.push(`Insufficient detail provided for: "${q.prompt}"`);
    }
  }
  if (matchedTokens.length === 0) {
    inconsistencies.push("Claimant answers did not reference key private distinguishing markers on file.");
  }
  let recommendation = score >= 55 ? `Claimant responses align with ${matchedTokens.length} private marker(s) on file. Recommended for organization administrator approval.` : "Low alignment with protected item characteristics. Request additional proof of ownership before handover.";
  let source = "deterministic_fallback";
  const geminiEval = await evaluateVerificationWithGemini({
    questions: params.questions,
    referenceDetails: combinedReference,
    claimantAnswers: params.claimantAnswers
  });
  if (geminiEval.source === "gemini" && geminiEval.consistencyScore >= 0) {
    score = Math.round(score * 0.35 + geminiEval.consistencyScore * 0.65);
    if (geminiEval.inconsistencies.length > 0) {
      inconsistencies.push(...geminiEval.inconsistencies);
    }
    recommendation = geminiEval.recommendation;
    source = "gemini";
  }
  const recommendedState = score >= 55 && inconsistencies.length <= 1 ? "RECOMMENDED_FOR_REVIEW" /* RECOMMENDED_FOR_REVIEW */ : "ADDITIONAL_EVIDENCE_REQUIRED" /* ADDITIONAL_EVIDENCE_REQUIRED */;
  return {
    consistencyScore: Math.max(0, Math.min(100, score)),
    inconsistencies: Array.from(new Set(inconsistencies)).slice(0, 5),
    recommendedState,
    recommendation,
    source
  };
}

// server/agents/visionDetective.ts
async function runVisionDetective(input) {
  return analyzeItemImageWithGemini({
    imageUrl: input.imageUrl,
    itemName: input.itemName,
    category: input.category,
    brand: input.brand || "Unknown",
    color: input.color,
    description: input.description
  });
}

// server/agents/orchestrator.ts
function nextUniqueInvestigationId(existing) {
  const existingIds = new Set(existing.map((i) => i.id));
  let maxNum = 0;
  for (const item of existing) {
    const match = /^INV-(\d+)$/.exec(item.id);
    if (match) {
      const n = Number(match[1]);
      if (n > maxNum) maxNum = n;
    }
  }
  let candidateNum = maxNum + 1;
  let candidateId = `INV-${String(candidateNum).padStart(3, "0")}`;
  while (existingIds.has(candidateId)) {
    candidateNum += 1;
    candidateId = `INV-${String(candidateNum).padStart(3, "0")}`;
  }
  return candidateId;
}
async function recordAgentExecution(exec) {
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const full = {
    ...exec,
    id: `EXEC-${crypto6.randomUUID().slice(0, 10)}`,
    startedAt: now,
    completedAt: now
  };
  await store.runTransaction((db) => {
    db.agentExecutions.unshift(full);
    if (db.agentExecutions.length > 200) db.agentExecutions.length = 200;
  });
  return full;
}
async function recordAgentMessage(msg) {
  const full = {
    ...msg,
    id: `MSG-${crypto6.randomUUID().slice(0, 10)}`,
    timestamp: (/* @__PURE__ */ new Date()).toISOString()
  };
  await store.runTransaction((db) => {
    db.agentMessages.unshift(full);
    if (db.agentMessages.length > 300) db.agentMessages.length = 300;
  });
  return full;
}
async function pushNotification(notif) {
  await store.runTransaction((db) => {
    db.notifications.unshift({
      ...notif,
      id: `NOTIF-${crypto6.randomUUID().slice(0, 10)}`,
      read: false,
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    });
  });
}
async function orchestrateLostReport(lostItemId) {
  const snap = store.snapshot();
  const lost = snap.lostItems.find((l) => l.id === lostItemId);
  if (!lost) throw new Error("Lost item not found for orchestration.");
  await recordAgentMessage({
    investigationId: null,
    reportId: lost.id,
    fromAgent: "Chief Detective" /* CHIEF_DETECTIVE */,
    toAgent: "Vision Detective" /* VISION_DETECTIVE */,
    messageType: "ANALYZE_LOST_REPORT",
    summary: `Analyze image and extract visual signature for ${lost.id}`,
    payload: { itemName: lost.itemName, hasImage: lost.imageUrls.length > 0 },
    isDemo: lost.isDemo
  });
  const tVisionStart = Date.now();
  const visionResult = await runVisionDetective({
    imageUrl: lost.imageUrls[0],
    itemName: lost.itemName,
    category: lost.category,
    brand: lost.brand,
    color: lost.color,
    description: lost.description
  });
  await store.runTransaction((db) => {
    const target = db.lostItems.find((l) => l.id === lost.id);
    if (target) target.visionAnalysis = visionResult;
  });
  await recordAgentExecution({
    investigationId: null,
    reportId: lost.id,
    agentName: "Vision Detective" /* VISION_DETECTIVE */,
    state: "COMPLETED" /* COMPLETED */,
    inputSummary: `Analyzed lost report ${lost.id} (${lost.itemName})`,
    outputSummary: `Extracted ${visionResult.category} / ${visionResult.brand} / ${visionResult.color} (${visionResult.features.length} features)`,
    source: visionResult.source === "gemini" ? "gemini" : "deterministic",
    retries: 0,
    durationMs: Math.max(5, Date.now() - tVisionStart),
    error: null,
    isDemo: lost.isDemo
  });
  const tMatchStart = Date.now();
  const currentSnap = store.snapshot();
  const lostOrg = currentSnap.organizations.find((o) => o.id === lost.organizationId) || null;
  const availableFound = currentSnap.foundItems.filter(
    (f) => f.status === "Available" || f.status === "Matched"
  );
  const createdMatches = [];
  const createdInvestigations = [];
  for (const found of availableFound) {
    const foundOrg = currentSnap.organizations.find((o) => o.id === found.organizationId) || null;
    const candidate = await evaluateCandidatePair({
      lost,
      found,
      lostOrg,
      foundOrg
    });
    if (!candidate) continue;
    const alreadyExists = currentSnap.matchCandidates.some(
      (m) => m.lostItemId === lost.id && m.foundItemId === found.id
    );
    if (alreadyExists) continue;
    createdMatches.push(candidate);
    const summaryRes = await summarizeInvestigationWithGemini({
      lostItemName: lost.itemName,
      foundItemName: found.itemName,
      weightedScore: candidate.weightedScore,
      locationReasoning: candidate.locationReasoning
    });
    let inv;
    await store.runTransaction((db) => {
      const invId = nextUniqueInvestigationId(db.investigations);
      inv = {
        id: invId,
        lostItemId: lost.id,
        foundItemId: found.id,
        matchCandidateId: candidate.id,
        organizationId: lost.organizationId,
        matchScore: candidate.weightedScore,
        status: "Potential Match" /* POTENTIAL_MATCH */,
        verificationRequired: true,
        summary: summaryRes.summary,
        summarySource: summaryRes.source,
        isDemo: Boolean(lost.isDemo || found.isDemo),
        createdAt: (/* @__PURE__ */ new Date()).toISOString(),
        updatedAt: (/* @__PURE__ */ new Date()).toISOString()
      };
      db.matchCandidates.unshift(candidate);
      db.investigations.unshift(inv);
      const l = db.lostItems.find((x) => x.id === lost.id);
      if (l) l.status = "Matched";
      const f = db.foundItems.find((x) => x.id === found.id);
      if (f) f.status = "Matched";
    });
    createdInvestigations.push(inv);
    await recordAgentMessage({
      investigationId: inv.id,
      reportId: lost.id,
      fromAgent: "Match Intelligence" /* MATCH_INTELLIGENCE */,
      toAgent: "Chief Detective" /* CHIEF_DETECTIVE */,
      messageType: "MATCH_IDENTIFIED",
      summary: `Candidate ${found.id} matched ${lost.id} with weighted score ${candidate.weightedScore}/100`,
      payload: { matchId: candidate.id, weightedScore: candidate.weightedScore },
      isDemo: inv.isDemo
    });
    await pushNotification({
      userId: lost.reporterId,
      organizationId: lost.organizationId,
      type: "POTENTIAL_MATCH",
      title: `Potential Match Found (${candidate.weightedScore}/100)`,
      message: `"${found.itemName}" found at ${found.foundLocation} matches your lost report "${lost.itemName}". Review and request ownership verification.`,
      relatedId: inv.id,
      isDemo: inv.isDemo
    });
  }
  await recordAgentExecution({
    investigationId: createdInvestigations[0]?.id || null,
    reportId: lost.id,
    agentName: "Match Intelligence" /* MATCH_INTELLIGENCE */,
    state: "COMPLETED" /* COMPLETED */,
    inputSummary: `Screened ${availableFound.length} found item(s) for ${lost.id}`,
    outputSummary: `Identified ${createdMatches.length} viable match candidate(s)`,
    source: createdMatches.some((m) => m.scoringSource === "gemini_hybrid") ? "hybrid" : "deterministic",
    retries: 0,
    durationMs: Math.max(6, Date.now() - tMatchStart),
    error: null,
    isDemo: lost.isDemo
  });
  await recordAgentExecution({
    investigationId: createdInvestigations[0]?.id || null,
    reportId: lost.id,
    agentName: "Chief Detective" /* CHIEF_DETECTIVE */,
    state: createdMatches.length > 0 ? "WAITING_FOR_REVIEW" /* WAITING_FOR_REVIEW */ : "COMPLETED" /* COMPLETED */,
    inputSummary: `Coordinated pipeline for ${lost.id}`,
    outputSummary: createdMatches.length > 0 ? `Opened ${createdInvestigations.length} investigation(s) and notified reporter` : "No matching found items yet; report remains active for incoming found items",
    source: "deterministic",
    retries: 0,
    durationMs: 8,
    error: null,
    isDemo: lost.isDemo
  });
  return { matches: createdMatches, investigations: createdInvestigations };
}
async function orchestrateFoundReport(foundItemId) {
  const snap = store.snapshot();
  const found = snap.foundItems.find((f) => f.id === foundItemId);
  if (!found) throw new Error("Found item not found for orchestration.");
  await recordAgentMessage({
    investigationId: null,
    reportId: found.id,
    fromAgent: "Chief Detective" /* CHIEF_DETECTIVE */,
    toAgent: "Vision Detective" /* VISION_DETECTIVE */,
    messageType: "ANALYZE_FOUND_REPORT",
    summary: `Analyze image and extract visual signature for ${found.id}`,
    payload: { itemName: found.itemName, hasImage: found.imageUrls.length > 0 },
    isDemo: found.isDemo
  });
  const tVisionStart = Date.now();
  const visionResult = await runVisionDetective({
    imageUrl: found.imageUrls[0],
    itemName: found.itemName,
    category: found.category,
    brand: found.brand,
    color: found.color,
    description: found.publicDescription
  });
  await store.runTransaction((db) => {
    const target = db.foundItems.find((f) => f.id === found.id);
    if (target) target.visionAnalysis = visionResult;
  });
  await recordAgentExecution({
    investigationId: null,
    reportId: found.id,
    agentName: "Vision Detective" /* VISION_DETECTIVE */,
    state: "COMPLETED" /* COMPLETED */,
    inputSummary: `Analyzed found report ${found.id} (${found.itemName})`,
    outputSummary: `Extracted ${visionResult.category} / ${visionResult.brand} / ${visionResult.color}`,
    source: visionResult.source === "gemini" ? "gemini" : "deterministic",
    retries: 0,
    durationMs: Math.max(5, Date.now() - tVisionStart),
    error: null,
    isDemo: found.isDemo
  });
  const tMatchStart = Date.now();
  const currentSnap = store.snapshot();
  const foundOrg = currentSnap.organizations.find((o) => o.id === found.organizationId) || null;
  const activeLost = currentSnap.lostItems.filter(
    (l) => l.status === "Active" || l.status === "Matched"
  );
  const createdMatches = [];
  const createdInvestigations = [];
  for (const lost of activeLost) {
    const lostOrg = currentSnap.organizations.find((o) => o.id === lost.organizationId) || null;
    const candidate = await evaluateCandidatePair({
      lost,
      found,
      lostOrg,
      foundOrg
    });
    if (!candidate) continue;
    const alreadyExists = currentSnap.matchCandidates.some(
      (m) => m.lostItemId === lost.id && m.foundItemId === found.id
    );
    if (alreadyExists) continue;
    createdMatches.push(candidate);
    const summaryRes = await summarizeInvestigationWithGemini({
      lostItemName: lost.itemName,
      foundItemName: found.itemName,
      weightedScore: candidate.weightedScore,
      locationReasoning: candidate.locationReasoning
    });
    let inv;
    await store.runTransaction((db) => {
      const invId = nextUniqueInvestigationId(db.investigations);
      inv = {
        id: invId,
        lostItemId: lost.id,
        foundItemId: found.id,
        matchCandidateId: candidate.id,
        organizationId: lost.organizationId,
        matchScore: candidate.weightedScore,
        status: "Potential Match" /* POTENTIAL_MATCH */,
        verificationRequired: true,
        summary: summaryRes.summary,
        summarySource: summaryRes.source,
        isDemo: Boolean(lost.isDemo || found.isDemo),
        createdAt: (/* @__PURE__ */ new Date()).toISOString(),
        updatedAt: (/* @__PURE__ */ new Date()).toISOString()
      };
      db.matchCandidates.unshift(candidate);
      db.investigations.unshift(inv);
      const l = db.lostItems.find((x) => x.id === lost.id);
      if (l) l.status = "Matched";
      const f = db.foundItems.find((x) => x.id === found.id);
      if (f) f.status = "Matched";
    });
    createdInvestigations.push(inv);
    await pushNotification({
      userId: lost.reporterId,
      organizationId: lost.organizationId,
      type: "POTENTIAL_MATCH",
      title: `Potential Match Found (${candidate.weightedScore}/100)`,
      message: `A newly found "${found.itemName}" at ${found.foundLocation} matches your lost report "${lost.itemName}".`,
      relatedId: inv.id,
      isDemo: inv.isDemo
    });
  }
  await recordAgentExecution({
    investigationId: createdInvestigations[0]?.id || null,
    reportId: found.id,
    agentName: "Match Intelligence" /* MATCH_INTELLIGENCE */,
    state: "COMPLETED" /* COMPLETED */,
    inputSummary: `Screened ${activeLost.length} active lost report(s) against ${found.id}`,
    outputSummary: `Identified ${createdMatches.length} viable match candidate(s)`,
    source: createdMatches.some((m) => m.scoringSource === "gemini_hybrid") ? "hybrid" : "deterministic",
    retries: 0,
    durationMs: Math.max(6, Date.now() - tMatchStart),
    error: null,
    isDemo: found.isDemo
  });
  return { matches: createdMatches, investigations: createdInvestigations };
}
async function startVerificationSession(params) {
  const snap = store.snapshot();
  const match = snap.matchCandidates.find((m) => m.id === params.matchCandidateId);
  if (!match) throw new Error("Match candidate not found.");
  const existing = snap.verificationSessions.find(
    (s) => s.matchCandidateId === match.id && s.claimantUserId === params.claimantUserId
  );
  if (existing) return existing;
  const found = snap.foundItems.find((f) => f.id === match.foundItemId);
  const lost = snap.lostItems.find((l) => l.id === match.lostItemId);
  const inv = snap.investigations.find((i) => i.matchCandidateId === match.id);
  if (!found || !lost || !inv) throw new Error("Linked investigation records missing.");
  const tStart = Date.now();
  const gen = await generatePrivateVerificationQuestions({
    itemName: found.itemName,
    category: found.category,
    brand: found.brand,
    privateDistinguishingDetails: found.privateDistinguishingCharacteristics
  });
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const session = {
    id: `VER-${crypto6.randomUUID().slice(0, 8).toUpperCase()}`,
    investigationId: inv.id,
    matchCandidateId: match.id,
    lostItemId: lost.id,
    foundItemId: found.id,
    organizationId: inv.organizationId,
    claimantUserId: params.claimantUserId,
    status: "IN_PROGRESS" /* IN_PROGRESS */,
    questions: gen.questions,
    claimantAnswers: {},
    aiConsistencyScore: null,
    aiRecommendation: null,
    inconsistencies: [],
    reviewedByAdminId: null,
    reviewNotes: null,
    isDemo: Boolean(inv.isDemo),
    createdAt: now,
    updatedAt: now
  };
  const recoveryReq = {
    id: `REC-${crypto6.randomUUID().slice(0, 8).toUpperCase()}`,
    investigationId: inv.id,
    verificationSessionId: session.id,
    lostItemId: lost.id,
    foundItemId: found.id,
    organizationId: inv.organizationId,
    claimantUserId: params.claimantUserId,
    stage: "VERIFICATION" /* VERIFICATION */,
    handoverLocation: null,
    handoverScheduledAt: null,
    handoverCode: null,
    confirmedByAdminId: null,
    isDemo: Boolean(inv.isDemo),
    createdAt: now,
    updatedAt: now
  };
  await store.runTransaction((db) => {
    db.verificationSessions.unshift(session);
    db.verificationAnswers.unshift({
      id: `VANS-${crypto6.randomUUID().slice(0, 8)}`,
      verificationSessionId: session.id,
      referenceAnswers: {
        foundPrivate: found.privateDistinguishingCharacteristics,
        lostPrivate: lost.privateIdentifyingCharacteristics
      },
      claimantAnswers: {},
      evaluationNotes: "Pending claimant response.",
      updatedAt: now
    });
    db.recoveryRequests.unshift(recoveryReq);
    const m = db.matchCandidates.find((x) => x.id === match.id);
    if (m) m.status = "Verification Requested";
    const i = db.investigations.find((x) => x.id === inv.id);
    if (i) {
      i.status = "Verification In Progress" /* VERIFICATION_IN_PROGRESS */;
      i.updatedAt = now;
    }
  });
  await recordAgentMessage({
    investigationId: inv.id,
    reportId: lost.id,
    fromAgent: "Chief Detective" /* CHIEF_DETECTIVE */,
    toAgent: "Ownership Verifier" /* OWNERSHIP_VERIFIER */,
    messageType: "START_VERIFICATION",
    summary: `Generated ${gen.questions.length} verification questions for session ${session.id}`,
    payload: { verificationSessionId: session.id, questionCount: gen.questions.length },
    isDemo: session.isDemo
  });
  await recordAgentExecution({
    investigationId: inv.id,
    reportId: lost.id,
    agentName: "Ownership Verifier" /* OWNERSHIP_VERIFIER */,
    state: "WAITING_FOR_REVIEW" /* WAITING_FOR_REVIEW */,
    inputSummary: `Initiated verification for ${inv.id}`,
    outputSummary: `Session ${session.id} awaiting claimant answers`,
    source: gen.source === "gemini" ? "gemini" : "deterministic",
    retries: 0,
    durationMs: Math.max(5, Date.now() - tStart),
    error: null,
    isDemo: session.isDemo
  });
  await pushNotification({
    userId: params.claimantUserId,
    organizationId: inv.organizationId,
    type: "VERIFICATION_REQUEST",
    title: "Ownership Verification Ready",
    message: `Answer ${gen.questions.length} private verification questions for investigation ${inv.id}.`,
    relatedId: session.id,
    isDemo: session.isDemo
  });
  return session;
}
async function submitClaimantVerificationAnswers(params) {
  const snap = store.snapshot();
  const session = snap.verificationSessions.find((s) => s.id === params.sessionId);
  if (!session) throw new Error("Verification session not found.");
  if (session.claimantUserId !== params.claimantUserId) {
    throw new Error("Forbidden: only the claimant can submit answers for this session.");
  }
  if (session.status === "APPROVED" /* APPROVED */ || session.status === "REJECTED" /* REJECTED */) {
    throw new Error("Verification session is already finalized.");
  }
  const protectedAns = snap.verificationAnswers.find((a) => a.verificationSessionId === session.id);
  if (!protectedAns) throw new Error("Protected reference answers record not found.");
  const tStart = Date.now();
  const evalResult = await evaluateClaimantVerification({
    questions: session.questions,
    referenceDetails: protectedAns.referenceAnswers.foundPrivate || "",
    lostPrivateDetails: protectedAns.referenceAnswers.lostPrivate || "",
    claimantAnswers: params.answers
  });
  const now = (/* @__PURE__ */ new Date()).toISOString();
  await store.runTransaction((db) => {
    const s = db.verificationSessions.find((x) => x.id === session.id);
    s.claimantAnswers = params.answers;
    s.aiConsistencyScore = evalResult.consistencyScore;
    s.aiRecommendation = evalResult.recommendation;
    s.inconsistencies = evalResult.inconsistencies;
    s.status = evalResult.recommendedState;
    s.updatedAt = now;
    const a = db.verificationAnswers.find((x) => x.verificationSessionId === session.id);
    if (a) {
      a.claimantAnswers = params.answers;
      a.evaluationNotes = evalResult.recommendation;
      a.updatedAt = now;
    }
    const inv = db.investigations.find((x) => x.id === session.investigationId);
    if (inv) {
      inv.status = "Waiting For Review" /* WAITING_FOR_REVIEW */;
      inv.updatedAt = now;
    }
    const rec = db.recoveryRequests.find((x) => x.verificationSessionId === session.id);
    if (rec && evalResult.recommendedState === "RECOMMENDED_FOR_REVIEW" /* RECOMMENDED_FOR_REVIEW */) {
      rec.stage = "HUMAN_REVIEW" /* HUMAN_REVIEW */;
      rec.updatedAt = now;
    }
  });
  await recordAgentExecution({
    investigationId: session.investigationId,
    reportId: session.lostItemId,
    agentName: "Ownership Verifier" /* OWNERSHIP_VERIFIER */,
    state: "WAITING_FOR_REVIEW" /* WAITING_FOR_REVIEW */,
    inputSummary: `Evaluated claimant answers for ${session.id}`,
    outputSummary: `Alignment score ${evalResult.consistencyScore}/100 -> ${evalResult.recommendedState}`,
    source: evalResult.source === "gemini" ? "gemini" : "deterministic",
    retries: 0,
    durationMs: Math.max(5, Date.now() - tStart),
    error: null,
    isDemo: session.isDemo
  });
  const admins = store.snapshot().users.filter(
    (u) => u.organizationId === session.organizationId && (u.role === "ORG_ADMIN" || u.role === "PLATFORM_ADMIN")
  );
  for (const admin of admins) {
    await pushNotification({
      userId: admin.id,
      organizationId: session.organizationId,
      type: "ADMIN_REVIEW",
      title: `Human Review Required (${session.investigationId})`,
      message: `Verification session ${session.id} scored ${evalResult.consistencyScore}/100 (${evalResult.recommendedState}). Please review and approve/reject.`,
      relatedId: session.id,
      isDemo: session.isDemo
    });
  }
  return store.snapshot().verificationSessions.find((s) => s.id === session.id);
}

// server/middleware/auth.ts
import crypto7 from "crypto";
var TOKEN_TTL_SECONDS = 60 * 60 * 12;
function signAuthToken(userId) {
  const { sessionSecret } = getServerConfig();
  const nowSec = Math.floor(Date.now() / 1e3);
  const payload = {
    sub: userId,
    iat: nowSec,
    exp: nowSec + TOKEN_TTL_SECONDS
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), "utf-8").toString("base64url");
  const signature = crypto7.createHmac("sha256", sessionSecret).update(encodedPayload).digest("base64url");
  return `${encodedPayload}.${signature}`;
}
function verifyAuthToken(token) {
  try {
    const parts = token.split(".");
    if (parts.length !== 2) return null;
    const [encodedPayload, sig] = parts;
    const { sessionSecret } = getServerConfig();
    const expectedSig = crypto7.createHmac("sha256", sessionSecret).update(encodedPayload).digest("base64url");
    const sigBuf = Buffer.from(sig, "utf-8");
    const expectedBuf = Buffer.from(expectedSig, "utf-8");
    if (sigBuf.length !== expectedBuf.length || !crypto7.timingSafeEqual(sigBuf, expectedBuf)) {
      return null;
    }
    const decoded = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf-8"));
    if (!decoded.sub || typeof decoded.exp !== "number") return null;
    if (Math.floor(Date.now() / 1e3) >= decoded.exp) return null;
    return decoded;
  } catch {
    return null;
  }
}
function extractBearerToken(req) {
  const header = req.headers.authorization;
  if (!header || typeof header !== "string") return null;
  if (!header.startsWith("Bearer ")) return null;
  const token = header.slice(7).trim();
  return token.length > 0 ? token : null;
}
function requireAuth(req, res, next) {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: "Authentication required. Missing Bearer token." });
    return;
  }
  const payload = verifyAuthToken(token);
  if (!payload) {
    res.status(401).json({ error: "Invalid or expired authentication token." });
    return;
  }
  const user = store.snapshot().users.find((u) => u.id === payload.sub);
  if (!user) {
    res.status(401).json({ error: "Authenticated user account no longer exists." });
    return;
  }
  req.authUser = toSafeUser(user);
  next();
}
function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.authUser) {
      res.status(401).json({ error: "Authentication required." });
      return;
    }
    if (!allowedRoles.includes(req.authUser.role)) {
      res.status(403).json({ error: "Forbidden: insufficient role privileges." });
      return;
    }
    next();
  };
}
function canAccessOrganization(user, organizationId) {
  if (user.role === "PLATFORM_ADMIN" /* PLATFORM_ADMIN */) return true;
  if (user.organizationId === organizationId) return true;
  const org = store.snapshot().organizations.find((o) => o.id === organizationId);
  if (!org) return false;
  const isMember = store.snapshot().organizationMembers.some(
    (m) => m.organizationId === organizationId && m.userId === user.id
  );
  return isMember;
}

// server/services/analyticsService.ts
function computeDashboardAnalytics(viewer) {
  const db = store.snapshot();
  const scopeByOrg = viewer.role !== "PLATFORM_ADMIN" /* PLATFORM_ADMIN */ && viewer.organizationId;
  const lostItems = scopeByOrg ? db.lostItems.filter((i) => i.organizationId === viewer.organizationId) : db.lostItems;
  const foundItems = scopeByOrg ? db.foundItems.filter((i) => i.organizationId === viewer.organizationId) : db.foundItems;
  const matches = scopeByOrg ? db.matchCandidates.filter((m) => m.organizationId === viewer.organizationId) : db.matchCandidates;
  const investigations = scopeByOrg ? db.investigations.filter((i) => i.organizationId === viewer.organizationId) : db.investigations;
  const verifications = scopeByOrg ? db.verificationSessions.filter((v) => v.organizationId === viewer.organizationId) : db.verificationSessions;
  const recoveries = scopeByOrg ? db.recoveryRequests.filter((r) => r.organizationId === viewer.organizationId) : db.recoveryRequests;
  const recoveryRecords = scopeByOrg ? db.recoveryRecords.filter((r) => r.organizationId === viewer.organizationId) : db.recoveryRecords;
  const categories = Object.values(ItemCategory);
  const reportsByCategory = categories.map((category) => ({
    category,
    lost: lostItems.filter((l) => l.category === category).length,
    found: foundItems.filter((f) => f.category === category).length
  })).filter((row) => row.lost > 0 || row.found > 0);
  const matchStatuses = ["Potential Match", "Verification Requested", "Verified", "Rejected", "Flagged"];
  const matchStatusDistribution = matchStatuses.map((status) => ({
    status,
    count: matches.filter((m) => m.status === status).length
  })).filter((row) => row.count > 0);
  const recoveryStats = Object.values(RecoveryStage).map((stage) => ({
    stage: stage.replace(/_/g, " "),
    count: recoveries.filter((r) => r.stage === stage).length
  }));
  const orgsToShow = scopeByOrg ? db.organizations.filter((o) => o.id === viewer.organizationId) : db.organizations;
  const organizationActivity = orgsToShow.map((org) => ({
    organization: org.name,
    reports: db.lostItems.filter((l) => l.organizationId === org.id).length + db.foundItems.filter((f) => f.organizationId === org.id).length,
    recoveries: db.recoveryRecords.filter((r) => r.organizationId === org.id).length
  }));
  const agentMap = /* @__PURE__ */ new Map();
  for (const exec of db.agentExecutions) {
    const entry = agentMap.get(exec.agentName) || { total: 0, durationSum: 0, completed: 0 };
    entry.total += 1;
    entry.durationSum += exec.durationMs;
    if (exec.state === "COMPLETED" || exec.state === "WAITING_FOR_REVIEW") {
      entry.completed += 1;
    }
    agentMap.set(exec.agentName, entry);
  }
  const agentExecutionStats = Array.from(agentMap.entries()).map(([agent, stat]) => ({
    agent,
    executions: stat.total,
    avgDurationMs: stat.total > 0 ? Math.round(stat.durationSum / stat.total) : 0,
    completed: stat.completed
  }));
  return {
    totals: {
      lostReports: lostItems.length,
      foundReports: foundItems.length,
      potentialMatches: matches.filter((m) => m.status !== "Rejected").length,
      activeInvestigations: investigations.filter(
        (i) => i.status !== "Recovered" /* RECOVERED */ && i.status !== "Closed" /* CLOSED */
      ).length,
      pendingVerification: verifications.filter(
        (v) => v.status === "PENDING" /* PENDING */ || v.status === "IN_PROGRESS" /* IN_PROGRESS */ || v.status === "RECOMMENDED_FOR_REVIEW" /* RECOMMENDED_FOR_REVIEW */ || v.status === "ADDITIONAL_EVIDENCE_REQUIRED" /* ADDITIONAL_EVIDENCE_REQUIRED */
      ).length,
      successfulRecoveries: recoveryRecords.length
    },
    reportsByCategory,
    matchStatusDistribution,
    recoveryStats,
    organizationActivity,
    agentExecutionStats
  };
}

// server/services/realtimeBus.ts
var RealtimeBus = class {
  constructor() {
    this.subscribers = /* @__PURE__ */ new Map();
  }
  getOnlineUserIds(roomId) {
    const set = this.subscribers.get(roomId);
    if (!set) return [];
    return Array.from(new Set(Array.from(set).map((s) => s.userId)));
  }
  subscribe(roomId, userId, res) {
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    if (typeof res.flushHeaders === "function") {
      res.flushHeaders();
    }
    const sendRaw = (event) => {
      try {
        res.write(`event: ${event.type}
data: ${JSON.stringify(event)}

`);
      } catch {
      }
    };
    const heartbeatTimer = setInterval(() => {
      try {
        res.write(`: heartbeat ${Date.now()}

`);
      } catch {
      }
    }, 2e4);
    const entry = { userId, res, heartbeatTimer };
    let roomSet = this.subscribers.get(roomId);
    if (!roomSet) {
      roomSet = /* @__PURE__ */ new Set();
      this.subscribers.set(roomId, roomSet);
    }
    roomSet.add(entry);
    const onlineUserIds = this.getOnlineUserIds(roomId);
    sendRaw({
      type: "room:connected",
      roomId,
      payload: { userId, onlineUserIds },
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    });
    this.emit(roomId, "presence:updated", { onlineUserIds });
    return () => {
      clearInterval(heartbeatTimer);
      const set = this.subscribers.get(roomId);
      if (set) {
        set.delete(entry);
        if (set.size === 0) {
          this.subscribers.delete(roomId);
        }
      }
      this.emit(roomId, "presence:updated", { onlineUserIds: this.getOnlineUserIds(roomId) });
    };
  }
  emit(roomId, type, payload) {
    const set = this.subscribers.get(roomId);
    if (!set || set.size === 0) return;
    const evt = {
      type,
      roomId,
      payload,
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    };
    const serialized = `event: ${evt.type}
data: ${JSON.stringify(evt)}

`;
    for (const sub of set) {
      try {
        sub.res.write(serialized);
      } catch {
      }
    }
  }
};
var realtimeBus = new RealtimeBus();

// server/services/recoveryRoomService.ts
import crypto8 from "crypto";
var VALID_TRANSITIONS = {
  ["LOST_REPORT_PUBLISHED" /* LOST_REPORT_PUBLISHED */]: [
    "FOUND_RESPONSE_RECEIVED" /* FOUND_RESPONSE_RECEIVED */,
    "AI_ANALYSIS_IN_PROGRESS" /* AI_ANALYSIS_IN_PROGRESS */,
    "CANCELLED" /* CANCELLED */
  ],
  ["FOUND_RESPONSE_RECEIVED" /* FOUND_RESPONSE_RECEIVED */]: [
    "AI_ANALYSIS_IN_PROGRESS" /* AI_ANALYSIS_IN_PROGRESS */,
    "RECOVERY_ROOM_CREATED" /* RECOVERY_ROOM_CREATED */,
    "CANCELLED" /* CANCELLED */
  ],
  ["AI_ANALYSIS_IN_PROGRESS" /* AI_ANALYSIS_IN_PROGRESS */]: [
    "POTENTIAL_MATCH_IDENTIFIED" /* POTENTIAL_MATCH_IDENTIFIED */,
    "RECOVERY_ROOM_CREATED" /* RECOVERY_ROOM_CREATED */,
    "NO_MATCH" /* NO_MATCH */
  ],
  ["POTENTIAL_MATCH_IDENTIFIED" /* POTENTIAL_MATCH_IDENTIFIED */]: [
    "RECOVERY_ROOM_CREATED" /* RECOVERY_ROOM_CREATED */,
    "MATCH_REJECTED" /* MATCH_REJECTED */
  ],
  ["RECOVERY_ROOM_CREATED" /* RECOVERY_ROOM_CREATED */]: [
    "CONVERSATION_ACTIVE" /* CONVERSATION_ACTIVE */,
    "VERIFICATION_PENDING" /* VERIFICATION_PENDING */,
    "EVIDENCE_SUBMITTED" /* EVIDENCE_SUBMITTED */,
    "VIDEO_VERIFICATION_OPTIONAL" /* VIDEO_VERIFICATION_OPTIONAL */,
    "MATCH_REJECTED" /* MATCH_REJECTED */,
    "DISPUTED" /* DISPUTED */,
    "CANCELLED" /* CANCELLED */
  ],
  ["CONVERSATION_ACTIVE" /* CONVERSATION_ACTIVE */]: [
    "VERIFICATION_PENDING" /* VERIFICATION_PENDING */,
    "EVIDENCE_SUBMITTED" /* EVIDENCE_SUBMITTED */,
    "VIDEO_VERIFICATION_OPTIONAL" /* VIDEO_VERIFICATION_OPTIONAL */,
    "HUMAN_REVIEW_PENDING" /* HUMAN_REVIEW_PENDING */,
    "MATCH_REJECTED" /* MATCH_REJECTED */,
    "DISPUTED" /* DISPUTED */,
    "CANCELLED" /* CANCELLED */
  ],
  ["VERIFICATION_PENDING" /* VERIFICATION_PENDING */]: [
    "CONVERSATION_ACTIVE" /* CONVERSATION_ACTIVE */,
    "EVIDENCE_SUBMITTED" /* EVIDENCE_SUBMITTED */,
    "VIDEO_VERIFICATION_OPTIONAL" /* VIDEO_VERIFICATION_OPTIONAL */,
    "HUMAN_REVIEW_PENDING" /* HUMAN_REVIEW_PENDING */,
    "VERIFICATION_APPROVED" /* VERIFICATION_APPROVED */,
    "VERIFICATION_FAILED" /* VERIFICATION_FAILED */,
    "DISPUTED" /* DISPUTED */
  ],
  ["EVIDENCE_SUBMITTED" /* EVIDENCE_SUBMITTED */]: [
    "EVIDENCE_SUBMITTED" /* EVIDENCE_SUBMITTED */,
    "VIDEO_VERIFICATION_OPTIONAL" /* VIDEO_VERIFICATION_OPTIONAL */,
    "HUMAN_REVIEW_PENDING" /* HUMAN_REVIEW_PENDING */,
    "VERIFICATION_APPROVED" /* VERIFICATION_APPROVED */,
    "VERIFICATION_PENDING" /* VERIFICATION_PENDING */,
    "VERIFICATION_FAILED" /* VERIFICATION_FAILED */,
    "DISPUTED" /* DISPUTED */
  ],
  ["VIDEO_VERIFICATION_OPTIONAL" /* VIDEO_VERIFICATION_OPTIONAL */]: [
    "CONVERSATION_ACTIVE" /* CONVERSATION_ACTIVE */,
    "EVIDENCE_SUBMITTED" /* EVIDENCE_SUBMITTED */,
    "HUMAN_REVIEW_PENDING" /* HUMAN_REVIEW_PENDING */,
    "VERIFICATION_APPROVED" /* VERIFICATION_APPROVED */,
    "VERIFICATION_FAILED" /* VERIFICATION_FAILED */,
    "DISPUTED" /* DISPUTED */
  ],
  ["HUMAN_REVIEW_PENDING" /* HUMAN_REVIEW_PENDING */]: [
    "EVIDENCE_SUBMITTED" /* EVIDENCE_SUBMITTED */,
    "VIDEO_VERIFICATION_OPTIONAL" /* VIDEO_VERIFICATION_OPTIONAL */,
    "VERIFICATION_APPROVED" /* VERIFICATION_APPROVED */,
    "VERIFICATION_PENDING" /* VERIFICATION_PENDING */,
    "VERIFICATION_FAILED" /* VERIFICATION_FAILED */,
    "DISPUTED" /* DISPUTED */
  ],
  ["VERIFICATION_APPROVED" /* VERIFICATION_APPROVED */]: [
    "COLLECTION_ARRANGEMENT_PENDING" /* COLLECTION_ARRANGEMENT_PENDING */,
    "COLLECTION_SCHEDULED" /* COLLECTION_SCHEDULED */,
    "DISPUTED" /* DISPUTED */
  ],
  ["COLLECTION_ARRANGEMENT_PENDING" /* COLLECTION_ARRANGEMENT_PENDING */]: [
    "COLLECTION_ARRANGEMENT_PENDING" /* COLLECTION_ARRANGEMENT_PENDING */,
    "COLLECTION_SCHEDULED" /* COLLECTION_SCHEDULED */,
    "DISPUTED" /* DISPUTED */,
    "CANCELLED" /* CANCELLED */
  ],
  ["COLLECTION_SCHEDULED" /* COLLECTION_SCHEDULED */]: [
    "COLLECTION_ARRANGEMENT_PENDING" /* COLLECTION_ARRANGEMENT_PENDING */,
    "AWAITING_HANDOVER_CONFIRMATION" /* AWAITING_HANDOVER_CONFIRMATION */,
    "DISPUTED" /* DISPUTED */,
    "CANCELLED" /* CANCELLED */
  ],
  ["AWAITING_HANDOVER_CONFIRMATION" /* AWAITING_HANDOVER_CONFIRMATION */]: [
    "RECOVERED" /* RECOVERED */,
    "DISPUTED" /* DISPUTED */
  ],
  ["RECOVERED" /* RECOVERED */]: [
    "FEEDBACK_PENDING" /* FEEDBACK_PENDING */,
    "CLOSED" /* CLOSED */
  ],
  ["FEEDBACK_PENDING" /* FEEDBACK_PENDING */]: [
    "CLOSED" /* CLOSED */
  ],
  ["CLOSED" /* CLOSED */]: [],
  ["NO_MATCH" /* NO_MATCH */]: [
    "CONVERSATION_ACTIVE" /* CONVERSATION_ACTIVE */
  ],
  ["MATCH_REJECTED" /* MATCH_REJECTED */]: [],
  ["VERIFICATION_FAILED" /* VERIFICATION_FAILED */]: [
    "EVIDENCE_SUBMITTED" /* EVIDENCE_SUBMITTED */,
    "DISPUTED" /* DISPUTED */
  ],
  ["CANCELLED" /* CANCELLED */]: [],
  ["DISPUTED" /* DISPUTED */]: [
    "HUMAN_REVIEW_PENDING" /* HUMAN_REVIEW_PENDING */,
    "CLOSED" /* CLOSED */
  ]
};
function assertValidRoomTransition(current, next) {
  if (current === next) return;
  const allowed = VALID_TRANSITIONS[current] || [];
  if (!allowed.includes(next)) {
    throw new Error(`Invalid recovery status transition from ${current} to ${next}.`);
  }
}
function canUserAccessRoom(room, user) {
  if (user.role === "PLATFORM_ADMIN" /* PLATFORM_ADMIN */) return true;
  if (user.role === "ORG_ADMIN" /* ORG_ADMIN */ && user.organizationId === room.organizationId) return true;
  return room.ownerUserId === user.id || room.finderUserId === user.id;
}
function getParticipantRole(room, user) {
  if (room.ownerUserId === user.id) return "OWNER";
  if (room.finderUserId === user.id) return "FINDER";
  return "ADMIN";
}
function nextUniqueRoomId(rooms) {
  const year = (/* @__PURE__ */ new Date()).getFullYear();
  const prefix = `FR-${year}-`;
  const existingIds = new Set(rooms.map((r) => r.id));
  let maxNum = 0;
  for (const r of rooms) {
    const match = /^FR-\d{4}-(\d+)$/.exec(r.id);
    if (match) {
      const n = Number(match[1]);
      if (n > maxNum) maxNum = n;
    }
  }
  let candidateNum = maxNum + 1;
  let candidateId = `${prefix}${String(candidateNum).padStart(3, "0")}`;
  while (existingIds.has(candidateId)) {
    candidateNum += 1;
    candidateId = `${prefix}${String(candidateNum).padStart(3, "0")}`;
  }
  return candidateId;
}
function nextUniqueInvestigationId2(existing) {
  const existingIds = new Set(existing.map((i) => i.id));
  let maxNum = 0;
  for (const item of existing) {
    const match = /^INV-(\d+)$/.exec(item.id);
    if (match) {
      const n = Number(match[1]);
      if (n > maxNum) maxNum = n;
    }
  }
  let candidateNum = maxNum + 1;
  let candidateId = `INV-${String(candidateNum).padStart(3, "0")}`;
  while (existingIds.has(candidateId)) {
    candidateNum += 1;
    candidateId = `INV-${String(candidateNum).padStart(3, "0")}`;
  }
  return candidateId;
}
function appendTimelineSync(timeline, params) {
  const evt = {
    ...params,
    id: `RTL-${crypto8.randomUUID().slice(0, 10)}`,
    timestamp: (/* @__PURE__ */ new Date()).toISOString()
  };
  timeline.push(evt);
  return evt;
}
function createNotificationSync(notifications, params) {
  notifications.unshift({
    ...params,
    id: `NOTIF-${crypto8.randomUUID().slice(0, 10)}`,
    read: false,
    createdAt: (/* @__PURE__ */ new Date()).toISOString()
  });
}
async function submitFoundResponseAndOrchestrate(params) {
  const snap = store.snapshot();
  const lost = snap.lostItems.find((l) => l.id === params.lostItemId);
  if (!lost) {
    throw new Error("Lost item report not found.");
  }
  if (lost.reporterId === params.finder.id) {
    throw new Error("Forbidden: the original reporter cannot submit a found response to their own lost report.");
  }
  if (lost.status === "Recovered") {
    throw new Error("This lost item has already been recovered and closed.");
  }
  const lostOrg = snap.organizations.find((o) => o.id === lost.organizationId) || null;
  const finderOrg = snap.organizations.find((o) => o.id === params.finder.organizationId) || lostOrg;
  const tVisionStart = Date.now();
  const visionResult = await runVisionDetective({
    imageUrl: params.imageUrls[0],
    itemName: lost.itemName,
    category: lost.category,
    brand: params.brandObserved || lost.brand,
    color: params.colorObserved || lost.color,
    description: params.observations
  });
  const locEval = runLocationDetective({
    lostLocation: lost.location,
    lostCoordinates: lost.coordinates,
    lostDate: lost.dateLost,
    lostTime: lost.approximateTime,
    foundLocation: params.foundLocation,
    foundCoordinates: params.coordinates || null,
    foundDate: params.dateFound,
    foundTime: params.approximateTime,
    lostOrg,
    foundOrg: finderOrg
  });
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const foundItemId = `FOUND-${crypto8.randomUUID().slice(0, 6).toUpperCase()}`;
  const foundResponseId = `FRESP-${crypto8.randomUUID().slice(0, 8).toUpperCase()}`;
  const syntheticFound = {
    id: foundItemId,
    finderId: params.finder.id,
    organizationId: lost.organizationId,
    organizationName: lost.organizationName,
    itemName: `${params.colorObserved || lost.color} ${lost.itemName}`.trim(),
    category: lost.category,
    brand: params.brandObserved || lost.brand || "Unknown",
    color: params.colorObserved || lost.color,
    publicDescription: params.observations,
    foundLocation: params.foundLocation,
    dateFound: params.dateFound,
    approximateTime: params.approximateTime,
    coordinates: params.coordinates || null,
    imageUrls: params.imageUrls,
    custodyLocation: params.custodyLocation,
    visionAnalysis: visionResult,
    status: "Matched",
    privateDistinguishingCharacteristics: params.supportingNotes || params.observations,
    isDemo: Boolean(lost.isDemo || params.finder.isDemo),
    createdAt: now,
    updatedAt: now
  };
  const categoryMatch = computeCategoryScore(lost.category, syntheticFound.category);
  const brandAndColor = computeBrandAndColorScore(
    lost.brand,
    syntheticFound.brand,
    lost.color,
    syntheticFound.color
  );
  const imageSimilarity = computeImageFeatureSimilarity(lost, syntheticFound);
  const lostText = `${lost.itemName} ${lost.brand} ${lost.color} ${lost.description}`;
  const foundText = `${syntheticFound.itemName} ${syntheticFound.brand} ${syntheticFound.color} ${params.observations}`;
  let descriptionSimilarity = computeLexicalSimilarity(lostText, foundText);
  const semantic = await compareDescriptionsWithGemini({
    lostDescription: lostText,
    foundDescription: foundText,
    lostFeatures: lost.visionAnalysis?.features || [],
    foundFeatures: visionResult.features
  });
  let scoringSource = "deterministic";
  let matchExplanation = `AI agents compared visual, textual, spatial, and temporal evidence (${locEval.reasoning}). Similarity is an indicator only; ownership still requires verification.`;
  if (semantic.source === "gemini" && semantic.similarityScore >= 0) {
    descriptionSimilarity = Math.round(descriptionSimilarity * 0.4 + semantic.similarityScore * 0.6);
    scoringSource = "gemini_hybrid";
    matchExplanation = `${semantic.explanation} (${locEval.reasoning})`;
  }
  const breakdown = {
    imageSimilarity,
    descriptionSimilarity: Math.max(35, descriptionSimilarity),
    categoryMatch,
    locationRelevance: locEval.locationScore,
    timestampRelevance: locEval.timestampScore,
    brandAndColor
  };
  const weightedScore = computeWeightedScore(breakdown);
  const match = {
    id: `MATCH-${crypto8.randomUUID().slice(0, 8).toUpperCase()}`,
    lostItemId: lost.id,
    foundItemId: syntheticFound.id,
    foundResponseId,
    organizationId: lost.organizationId,
    weightedScore,
    breakdown,
    distanceKm: locEval.distanceKm,
    hoursApart: locEval.hoursApart,
    locationReasoning: locEval.reasoning,
    matchExplanation,
    scoringSource,
    status: "Verification Requested",
    isDemo: Boolean(lost.isDemo || params.finder.isDemo),
    createdAt: now
  };
  const genQuestions = await generatePrivateVerificationQuestions({
    itemName: lost.itemName,
    category: lost.category,
    brand: lost.brand,
    privateDistinguishingDetails: lost.privateIdentifyingCharacteristics
  });
  const summaryRes = await summarizeInvestigationWithGemini({
    lostItemName: lost.itemName,
    foundItemName: syntheticFound.itemName,
    weightedScore,
    locationReasoning: locEval.reasoning
  });
  let createdRoom;
  let createdResponse;
  let createdInvestigation;
  let timelineEvents = [];
  await store.runTransaction((db) => {
    const invId = nextUniqueInvestigationId2(db.investigations);
    const roomId = nextUniqueRoomId(db.recoveryRooms);
    createdInvestigation = {
      id: invId,
      lostItemId: lost.id,
      foundItemId: syntheticFound.id,
      foundResponseId,
      recoveryRoomId: roomId,
      matchCandidateId: match.id,
      organizationId: lost.organizationId,
      matchScore: weightedScore,
      status: "Verification In Progress" /* VERIFICATION_IN_PROGRESS */,
      verificationRequired: true,
      summary: summaryRes.summary,
      summarySource: summaryRes.source,
      isDemo: Boolean(lost.isDemo || params.finder.isDemo),
      createdAt: now,
      updatedAt: now
    };
    createdResponse = {
      id: foundResponseId,
      lostItemId: lost.id,
      finderId: params.finder.id,
      finderDisplayName: params.finder.name,
      organizationId: lost.organizationId,
      foundLocation: params.foundLocation,
      dateFound: params.dateFound,
      approximateTime: params.approximateTime,
      coordinates: params.coordinates || null,
      itemCondition: params.itemCondition || "Good",
      observations: params.observations,
      supportingNotes: params.supportingNotes,
      initialMessage: params.initialMessage,
      imageUrls: params.imageUrls,
      visionAnalysis: visionResult,
      matchCandidateId: match.id,
      recoveryRoomId: roomId,
      status: "VERIFICATION_PENDING" /* VERIFICATION_PENDING */,
      isDemo: Boolean(lost.isDemo || params.finder.isDemo),
      createdAt: now,
      updatedAt: now
    };
    createdRoom = {
      id: roomId,
      lostItemId: lost.id,
      foundResponseId,
      foundItemId: syntheticFound.id,
      investigationId: invId,
      matchCandidateId: match.id,
      organizationId: lost.organizationId,
      ownerUserId: lost.reporterId,
      ownerDisplayName: lost.reporterName,
      finderUserId: params.finder.id,
      finderDisplayName: params.finder.name,
      itemName: lost.itemName,
      itemCategory: lost.category,
      itemImageUrl: lost.imageUrls[0] || params.imageUrls[0] || null,
      matchScore: weightedScore,
      matchBreakdown: breakdown,
      matchExplanation,
      status: "VERIFICATION_PENDING" /* VERIFICATION_PENDING */,
      sessionApproved: false,
      sessionApprovedAt: null,
      sessionApprovedByAdminId: null,
      suspiciousFlagged: false,
      lastMessagePreview: "Awaiting initial AI verification & reviewer approval before Recovery Session opens.",
      lastMessageAt: now,
      isDemo: Boolean(lost.isDemo || params.finder.isDemo),
      createdAt: now,
      updatedAt: now
    };
    const verSession = {
      id: `VER-${crypto8.randomUUID().slice(0, 8).toUpperCase()}`,
      investigationId: invId,
      recoveryRoomId: roomId,
      matchCandidateId: match.id,
      lostItemId: lost.id,
      foundItemId: syntheticFound.id,
      organizationId: lost.organizationId,
      claimantUserId: lost.reporterId,
      status: "IN_PROGRESS" /* IN_PROGRESS */,
      questions: genQuestions.questions,
      claimantAnswers: {},
      aiConsistencyScore: null,
      aiRecommendation: null,
      inconsistencies: [],
      reviewedByAdminId: null,
      reviewNotes: null,
      isDemo: Boolean(lost.isDemo || params.finder.isDemo),
      createdAt: now,
      updatedAt: now
    };
    const recReq = {
      id: `REC-${crypto8.randomUUID().slice(0, 8).toUpperCase()}`,
      investigationId: invId,
      recoveryRoomId: roomId,
      verificationSessionId: verSession.id,
      lostItemId: lost.id,
      foundItemId: syntheticFound.id,
      organizationId: lost.organizationId,
      claimantUserId: lost.reporterId,
      stage: "VERIFICATION" /* VERIFICATION */,
      handoverLocation: null,
      handoverScheduledAt: null,
      handoverCode: null,
      confirmedByAdminId: null,
      isDemo: Boolean(lost.isDemo || params.finder.isDemo),
      createdAt: now,
      updatedAt: now
    };
    db.foundItems.unshift(syntheticFound);
    db.foundResponses.unshift(createdResponse);
    db.matchCandidates.unshift(match);
    db.investigations.unshift(createdInvestigation);
    db.recoveryRooms.unshift(createdRoom);
    db.verificationSessions.unshift(verSession);
    db.verificationAnswers.unshift({
      id: `VANS-${crypto8.randomUUID().slice(0, 8)}`,
      verificationSessionId: verSession.id,
      referenceAnswers: {
        foundPrivate: syntheticFound.privateDistinguishingCharacteristics,
        lostPrivate: lost.privateIdentifyingCharacteristics
      },
      claimantAnswers: {},
      evaluationNotes: "Pending verification inside Recovery Room.",
      updatedAt: now
    });
    db.recoveryRequests.unshift(recReq);
    db.recoveryConfirmations.unshift({
      id: `RCONF-${crypto8.randomUUID().slice(0, 8)}`,
      roomId,
      ownerConfirmed: false,
      ownerConfirmedAt: null,
      finderConfirmed: false,
      finderConfirmedAt: null,
      completed: false,
      completedAt: null,
      recoverySummary: null
    });
    const lostTarget = db.lostItems.find((l) => l.id === lost.id);
    if (lostTarget && lostTarget.status === "Active") {
      lostTarget.status = "Matched";
      lostTarget.updatedAt = now;
    }
    db.recoveryMessages.push(
      {
        id: `RMSG-${crypto8.randomUUID().slice(0, 10)}`,
        roomId,
        senderUserId: "system",
        senderDisplayName: "FINDLY AI Orchestrator",
        senderRole: "AI_ASSISTANT",
        messageType: "AI_GUIDANCE",
        body: `Private AI Recovery Room ${roomId} opened. Multi-agent matching computed ${weightedScore}% similarity (${locEval.reasoning}). Upload ownership proof or start a live video check before arranging collection.`,
        attachmentIds: [],
        readByUserIds: [params.finder.id],
        createdAt: now
      },
      {
        id: `RMSG-${crypto8.randomUUID().slice(0, 10)}`,
        roomId,
        senderUserId: params.finder.id,
        senderDisplayName: params.finder.name,
        senderRole: "FINDER",
        messageType: "TEXT",
        body: params.initialMessage,
        attachmentIds: [],
        readByUserIds: [params.finder.id],
        createdAt: now
      }
    );
    const tl1 = appendTimelineSync(db.recoveryTimeline, {
      roomId,
      eventType: "LOST_REPORT_PUBLISHED",
      title: "Lost report published",
      description: `${lost.itemName} reported lost at ${lost.location}.`,
      actorName: lost.reporterName
    });
    const tl2 = appendTimelineSync(db.recoveryTimeline, {
      roomId,
      eventType: "FOUND_RESPONSE_RECEIVED",
      title: "Found response submitted",
      description: `${params.finder.name} submitted found observations from ${params.foundLocation}.`,
      actorName: params.finder.name
    });
    const tl3 = appendTimelineSync(db.recoveryTimeline, {
      roomId,
      eventType: "RECOVERY_ROOM_CREATED",
      title: `AI Match (${weightedScore}%) & Recovery Room ${roomId} Created`,
      description: matchExplanation,
      actorName: "Chief Detective"
    });
    timelineEvents = [tl1, tl2, tl3];
    const execs = [
      {
        id: `EXEC-${crypto8.randomUUID().slice(0, 10)}`,
        investigationId: invId,
        recoveryRoomId: roomId,
        reportId: foundResponseId,
        agentName: "Vision Detective" /* VISION_DETECTIVE */,
        state: "COMPLETED" /* COMPLETED */,
        inputSummary: `Analyzed found response ${foundResponseId}`,
        outputSummary: `Extracted ${visionResult.features.length} visual features`,
        source: visionResult.source === "gemini" ? "gemini" : "deterministic",
        retries: 0,
        durationMs: Math.max(5, Date.now() - tVisionStart),
        error: null,
        isDemo: createdRoom.isDemo,
        startedAt: now,
        completedAt: now
      },
      {
        id: `EXEC-${crypto8.randomUUID().slice(0, 10)}`,
        investigationId: invId,
        recoveryRoomId: roomId,
        reportId: foundResponseId,
        agentName: "Location Detective" /* LOCATION_DETECTIVE */,
        state: "COMPLETED" /* COMPLETED */,
        inputSummary: `Compared ${lost.location} vs ${params.foundLocation}`,
        outputSummary: locEval.reasoning,
        source: "deterministic",
        retries: 0,
        durationMs: 8,
        error: null,
        isDemo: createdRoom.isDemo,
        startedAt: now,
        completedAt: now
      },
      {
        id: `EXEC-${crypto8.randomUUID().slice(0, 10)}`,
        investigationId: invId,
        recoveryRoomId: roomId,
        reportId: foundResponseId,
        agentName: "Match Intelligence" /* MATCH_INTELLIGENCE */,
        state: "COMPLETED" /* COMPLETED */,
        inputSummary: `Evaluated similarity between ${lost.id} and ${foundResponseId}`,
        outputSummary: `Similarity score ${weightedScore}/100`,
        source: scoringSource === "gemini_hybrid" ? "hybrid" : "deterministic",
        retries: 0,
        durationMs: 14,
        error: null,
        isDemo: createdRoom.isDemo,
        startedAt: now,
        completedAt: now
      },
      {
        id: `EXEC-${crypto8.randomUUID().slice(0, 10)}`,
        investigationId: invId,
        recoveryRoomId: roomId,
        reportId: foundResponseId,
        agentName: "Ownership Verifier" /* OWNERSHIP_VERIFIER */,
        state: "WAITING_FOR_REVIEW" /* WAITING_FOR_REVIEW */,
        inputSummary: `Prepared verification questions for ${roomId}`,
        outputSummary: `${genQuestions.questions.length} private prompts prepared`,
        source: genQuestions.source === "gemini" ? "gemini" : "deterministic",
        retries: 0,
        durationMs: 12,
        error: null,
        isDemo: createdRoom.isDemo,
        startedAt: now,
        completedAt: now
      },
      {
        id: `EXEC-${crypto8.randomUUID().slice(0, 10)}`,
        investigationId: invId,
        recoveryRoomId: roomId,
        reportId: foundResponseId,
        agentName: "Chief Detective" /* CHIEF_DETECTIVE */,
        state: "WAITING_FOR_REVIEW" /* WAITING_FOR_REVIEW */,
        inputSummary: `Orchestrated Found Response -> Recovery Room ${roomId}`,
        outputSummary: `Created room ${roomId} and notified reporter ${lost.reporterName}`,
        source: "deterministic",
        retries: 0,
        durationMs: 6,
        error: null,
        isDemo: createdRoom.isDemo,
        startedAt: now,
        completedAt: now
      }
    ];
    db.agentExecutions.unshift(...execs);
    const msgs = [
      {
        id: `MSG-${crypto8.randomUUID().slice(0, 10)}`,
        investigationId: invId,
        recoveryRoomId: roomId,
        reportId: foundResponseId,
        fromAgent: "Match Intelligence" /* MATCH_INTELLIGENCE */,
        toAgent: "Chief Detective" /* CHIEF_DETECTIVE */,
        messageType: "FOUND_RESPONSE_MATCHED",
        summary: `Found response ${foundResponseId} scored ${weightedScore}/100 against ${lost.id}`,
        payload: { weightedScore, roomId },
        isDemo: createdRoom.isDemo,
        timestamp: now
      }
    ];
    db.agentMessages.unshift(...msgs);
    createNotificationSync(db.notifications, {
      userId: lost.reporterId,
      organizationId: lost.organizationId,
      type: "FOUND_RESPONSE",
      title: `GOOD NEWS! Match candidate for "${lost.itemName}" (${weightedScore}%)`,
      message: "GOOD NEWS! Someone has reported finding an item that may match your lost report. FINDLY AI is checking the details. Open your report to view the response.",
      relatedId: foundResponseId,
      recoveryRoomId: roomId,
      isDemo: createdRoom.isDemo
    });
    createNotificationSync(db.notifications, {
      userId: lost.reporterId,
      organizationId: lost.organizationId,
      type: "POTENTIAL_MATCH",
      title: `Verification Required (${roomId})`,
      message: "FINDLY AI identified a potential match. Verification is required.",
      relatedId: match.id,
      recoveryRoomId: roomId,
      isDemo: createdRoom.isDemo
    });
  });
  for (const tl of timelineEvents) {
    realtimeBus.emit(createdRoom.id, "timeline:appended", tl);
  }
  return {
    foundResponse: createdResponse,
    recoveryRoom: createdRoom,
    match,
    investigation: createdInvestigation
  };
}
async function approveRecoverySession(params) {
  if (params.reviewer.role !== "ORG_ADMIN" /* ORG_ADMIN */ && params.reviewer.role !== "PLATFORM_ADMIN" /* PLATFORM_ADMIN */) {
    throw new Error("Forbidden: only authorized organization or platform reviewers can approve Recovery Session entry.");
  }
  const now = (/* @__PURE__ */ new Date()).toISOString();
  let updatedRoom;
  let timelineEvt;
  await store.runTransaction((db) => {
    const r = db.recoveryRooms.find((x) => x.id === params.roomId);
    if (!r) throw new Error("Recovery room not found.");
    if (params.reviewer.role === "ORG_ADMIN" /* ORG_ADMIN */ && params.reviewer.organizationId !== r.organizationId) {
      throw new Error("Forbidden: cannot approve sessions outside your organization.");
    }
    r.sessionApproved = true;
    r.sessionApprovedAt = r.sessionApprovedAt || now;
    r.sessionApprovedByAdminId = params.reviewer.id;
    if (r.status === "VERIFICATION_PENDING" /* VERIFICATION_PENDING */ || r.status === "HUMAN_REVIEW_PENDING" /* HUMAN_REVIEW_PENDING */ || r.status === "RECOVERY_ROOM_CREATED" /* RECOVERY_ROOM_CREATED */) {
      assertValidRoomTransition(r.status, "CONVERSATION_ACTIVE" /* CONVERSATION_ACTIVE */);
      r.status = "CONVERSATION_ACTIVE" /* CONVERSATION_ACTIVE */;
    }
    r.updatedAt = now;
    updatedRoom = r;
    const resp = db.foundResponses.find((fr) => fr.id === r.foundResponseId);
    if (resp && resp.status === "VERIFICATION_PENDING" /* VERIFICATION_PENDING */) {
      resp.status = "CONVERSATION_ACTIVE" /* CONVERSATION_ACTIVE */;
      resp.updatedAt = now;
    }
    timelineEvt = appendTimelineSync(db.recoveryTimeline, {
      roomId: r.id,
      eventType: "RECOVERY_SESSION_APPROVED",
      title: "Recovery Session unlocked by reviewer",
      description: `${params.reviewer.name}: ${params.reviewNotes}`,
      actorName: params.reviewer.name
    });
    createNotificationSync(db.notifications, {
      userId: r.ownerUserId,
      organizationId: r.organizationId,
      type: "RECOVERY_ROOM_CREATED",
      title: `Your Recovery Session is ready (${r.id})`,
      message: "Your report has passed the initial verification stage. Your Recovery Session is ready. You can now communicate with the person who found your item.",
      relatedId: r.id,
      recoveryRoomId: r.id,
      isDemo: r.isDemo
    });
    createNotificationSync(db.notifications, {
      userId: r.finderUserId,
      organizationId: r.organizationId,
      type: "RECOVERY_ROOM_CREATED",
      title: `Your Recovery Session is ready (${r.id})`,
      message: "The item you reported may belong to another user. Initial verification is complete. Your Recovery Session is ready.",
      relatedId: r.id,
      recoveryRoomId: r.id,
      isDemo: r.isDemo
    });
  });
  realtimeBus.emit(params.roomId, "timeline:appended", timelineEvt);
  realtimeBus.emit(params.roomId, "room:updated", updatedRoom);
  return { room: updatedRoom };
}
async function sendRoomMessage(params) {
  const now = (/* @__PURE__ */ new Date()).toISOString();
  let created;
  let updatedRoom;
  await store.runTransaction((db) => {
    const room = db.recoveryRooms.find((r) => r.id === params.roomId);
    if (!room) throw new Error("Recovery room not found.");
    if (!canUserAccessRoom(room, params.sender)) {
      throw new Error("Forbidden: you are not a participant in this Recovery Room.");
    }
    if (room.sessionApproved === false && params.sender.role !== "ORG_ADMIN" /* ORG_ADMIN */ && params.sender.role !== "PLATFORM_ADMIN" /* PLATFORM_ADMIN */) {
      throw new Error("Forbidden: Recovery Session requires initial verification and reviewer approval before participant messaging opens.");
    }
    const attachments = db.recoveryAttachments.filter(
      (a) => a.roomId === room.id && params.attachmentIds.includes(a.id)
    );
    if (params.attachmentIds.length > 0 && attachments.length !== params.attachmentIds.length) {
      throw new Error("One or more attachments do not belong to this Recovery Room.");
    }
    if (room.status === "RECOVERY_ROOM_CREATED" /* RECOVERY_ROOM_CREATED */) {
      assertValidRoomTransition(room.status, "CONVERSATION_ACTIVE" /* CONVERSATION_ACTIVE */);
      room.status = "CONVERSATION_ACTIVE" /* CONVERSATION_ACTIVE */;
    }
    const senderRole = getParticipantRole(room, params.sender);
    created = {
      id: `RMSG-${crypto8.randomUUID().slice(0, 10)}`,
      roomId: room.id,
      senderUserId: params.sender.id,
      senderDisplayName: params.sender.name,
      senderRole,
      messageType: params.messageType,
      body: params.body,
      attachmentIds: attachments.map((a) => a.id),
      attachments,
      readByUserIds: [params.sender.id],
      createdAt: now
    };
    db.recoveryMessages.push(created);
    room.lastMessagePreview = params.body.slice(0, 140);
    room.lastMessageAt = now;
    room.updatedAt = now;
    updatedRoom = room;
    const targetUserId = params.sender.id === room.ownerUserId ? room.finderUserId : room.ownerUserId;
    if (targetUserId !== params.sender.id) {
      createNotificationSync(db.notifications, {
        userId: targetUserId,
        organizationId: room.organizationId,
        type: "NEW_MESSAGE",
        title: `New message in ${room.id}`,
        message: `You have a new message in your Recovery Session from ${params.sender.name}: ${params.body.slice(0, 90)}`,
        relatedId: created.id,
        recoveryRoomId: room.id,
        isDemo: room.isDemo
      });
    }
  });
  realtimeBus.emit(params.roomId, "message:created", created);
  realtimeBus.emit(params.roomId, "room:updated", updatedRoom);
  return created;
}
async function markRoomMessagesRead(roomId, user) {
  const markedIds = [];
  await store.runTransaction((db) => {
    const room = db.recoveryRooms.find((r) => r.id === roomId);
    if (!room) throw new Error("Recovery room not found.");
    if (!canUserAccessRoom(room, user)) {
      throw new Error("Forbidden: not a participant in this Recovery Room.");
    }
    for (const msg of db.recoveryMessages) {
      if (msg.roomId === roomId && !msg.readByUserIds.includes(user.id)) {
        msg.readByUserIds.push(user.id);
        markedIds.push(msg.id);
      }
    }
  });
  if (markedIds.length > 0) {
    realtimeBus.emit(roomId, "message:read", { userId: user.id, messageIds: markedIds });
  }
  return markedIds;
}
async function uploadRoomAttachment(params) {
  const snap = store.snapshot();
  const room = snap.recoveryRooms.find((r) => r.id === params.roomId);
  if (!room) throw new Error("Recovery room not found.");
  if (!canUserAccessRoom(room, params.uploader)) {
    throw new Error("Forbidden: cannot upload attachments to this Recovery Room.");
  }
  const attachmentId = `RATT-${crypto8.randomUUID().slice(0, 12)}`;
  const saved = saveValidatedRoomAttachment({
    roomId: room.id,
    attachmentId,
    fileName: params.fileName,
    mimeType: params.mimeType,
    dataBase64: params.dataBase64
  });
  const attachment = {
    id: saved.id,
    roomId: room.id,
    uploadedByUserId: params.uploader.id,
    uploadedByName: params.uploader.name,
    visibilityScope: params.visibilityScope,
    fileName: params.fileName,
    mimeType: saved.mimeType,
    sizeBytes: saved.sizeBytes,
    url: saved.url,
    sha256: saved.sha256,
    createdAt: (/* @__PURE__ */ new Date()).toISOString()
  };
  await store.runTransaction((db) => {
    db.recoveryAttachments.push(attachment);
    const targetUserId = params.uploader.id === room.ownerUserId ? room.finderUserId : room.ownerUserId;
    if (targetUserId !== params.uploader.id) {
      createNotificationSync(db.notifications, {
        userId: targetUserId,
        organizationId: room.organizationId,
        type: "NEW_ATTACHMENT",
        title: `New file uploaded in ${room.id}`,
        message: `${params.uploader.name} attached "${params.fileName}" (${params.visibilityScope.replace(/_/g, " ")}).`,
        relatedId: attachment.id,
        recoveryRoomId: room.id,
        isDemo: room.isDemo
      });
    }
  });
  realtimeBus.emit(room.id, "attachment:uploaded", attachment);
  return attachment;
}
async function submitRoomEvidence(params) {
  const snap = store.snapshot();
  const room = snap.recoveryRooms.find((r) => r.id === params.roomId);
  if (!room) throw new Error("Recovery room not found.");
  if (!canUserAccessRoom(room, params.submitter)) {
    throw new Error("Forbidden: cannot submit evidence to this Recovery Room.");
  }
  let attachment;
  if (params.attachmentId) {
    attachment = snap.recoveryAttachments.find(
      (a) => a.id === params.attachmentId && a.roomId === room.id
    );
    if (!attachment) {
      throw new Error("Referenced attachment does not exist in this Recovery Room.");
    }
  }
  const lost = snap.lostItems.find((l) => l.id === room.lostItemId);
  const found = snap.foundItems.find((f) => f.id === room.foundItemId);
  const aiEval = await analyzeVerificationEvidenceWithGemini({
    itemName: room.itemName,
    category: room.itemCategory,
    evidenceType: params.evidenceType,
    description: params.description,
    protectedLostDetails: lost?.privateIdentifyingCharacteristics || "",
    protectedFoundDetails: found?.privateDistinguishingCharacteristics || "",
    attachmentId: attachment?.id || null,
    attachmentMimeType: attachment?.mimeType || null
  });
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const submitterRole = params.submitter.id === room.finderUserId ? "FINDER" : "OWNER";
  const evidence = {
    id: `EVID-${crypto8.randomUUID().slice(0, 10)}`,
    roomId: room.id,
    submittedByUserId: params.submitter.id,
    submittedByName: params.submitter.name,
    submittedByRole: submitterRole,
    evidenceType: params.evidenceType,
    description: params.description,
    attachmentId: attachment?.id || null,
    attachmentUrl: attachment?.url || null,
    aiRelevanceSummary: aiEval.relevanceSummary,
    aiConsistencyScore: aiEval.consistencyScore,
    aiInconsistencies: aiEval.inconsistencies,
    aiRecommendation: aiEval.recommendation,
    source: aiEval.source,
    reviewDecision: "PENDING",
    reviewedByAdminId: null,
    reviewNotes: null,
    createdAt: now,
    updatedAt: now
  };
  let updatedRoom;
  let timelineEvt;
  await store.runTransaction((db) => {
    const r = db.recoveryRooms.find((x) => x.id === room.id);
    assertValidRoomTransition(r.status, "EVIDENCE_SUBMITTED" /* EVIDENCE_SUBMITTED */);
    r.status = "EVIDENCE_SUBMITTED" /* EVIDENCE_SUBMITTED */;
    r.updatedAt = now;
    updatedRoom = r;
    db.verificationEvidence.unshift(evidence);
    timelineEvt = appendTimelineSync(db.recoveryTimeline, {
      roomId: r.id,
      eventType: "EVIDENCE_SUBMITTED",
      title: `Verification proof uploaded (${params.evidenceType.replace(/_/g, " ")})`,
      description: `${params.submitter.name} submitted proof (AI consistency ${aiEval.consistencyScore}/100). Awaiting authorized review.`,
      actorName: params.submitter.name
    });
    const targetCounterpart = params.submitter.id === r.ownerUserId ? r.finderUserId : r.ownerUserId;
    createNotificationSync(db.notifications, {
      userId: targetCounterpart,
      organizationId: r.organizationId,
      type: "EVIDENCE_SUBMITTED",
      title: `Ownership proof uploaded in ${r.id}`,
      message: `${params.submitter.name} submitted ${params.evidenceType.replace(/_/g, " ")} evidence for verification.`,
      relatedId: evidence.id,
      recoveryRoomId: r.id,
      isDemo: r.isDemo
    });
    const admins = db.users.filter(
      (u) => u.organizationId === r.organizationId && (u.role === "ORG_ADMIN" /* ORG_ADMIN */ || u.role === "PLATFORM_ADMIN" /* PLATFORM_ADMIN */)
    );
    for (const admin of admins) {
      createNotificationSync(db.notifications, {
        userId: admin.id,
        organizationId: r.organizationId,
        type: "ADMIN_REVIEW",
        title: `Evidence Review Needed (${r.id})`,
        message: `${params.submitter.name} uploaded ${params.evidenceType.replace(/_/g, " ")} (${aiEval.consistencyScore}/100 AI score).`,
        relatedId: evidence.id,
        recoveryRoomId: r.id,
        isDemo: r.isDemo
      });
    }
  });
  realtimeBus.emit(room.id, "evidence:updated", evidence);
  realtimeBus.emit(room.id, "timeline:appended", timelineEvt);
  realtimeBus.emit(room.id, "room:updated", updatedRoom);
  return { evidence, room: updatedRoom };
}
async function reviewRoomEvidence(params) {
  if (params.reviewer.role !== "ORG_ADMIN" /* ORG_ADMIN */ && params.reviewer.role !== "PLATFORM_ADMIN" /* PLATFORM_ADMIN */) {
    throw new Error("Forbidden: only authorized organization or platform administrators can review ownership proof.");
  }
  const now = (/* @__PURE__ */ new Date()).toISOString();
  let updatedEvidence;
  let updatedRoom;
  let timelineEvt;
  await store.runTransaction((db) => {
    const r = db.recoveryRooms.find((x) => x.id === params.roomId);
    if (!r) throw new Error("Recovery room not found.");
    if (params.reviewer.role === "ORG_ADMIN" /* ORG_ADMIN */ && params.reviewer.organizationId !== r.organizationId) {
      throw new Error("Forbidden: cannot review verification outside your organization.");
    }
    const ev = db.verificationEvidence.find((e) => e.id === params.evidenceId && e.roomId === r.id);
    if (!ev) throw new Error("Verification evidence not found.");
    ev.reviewDecision = params.decision;
    ev.reviewedByAdminId = params.reviewer.id;
    ev.reviewNotes = params.reviewNotes;
    ev.updatedAt = now;
    updatedEvidence = ev;
    const nextStatus = params.decision === "APPROVED" ? "VERIFICATION_APPROVED" /* VERIFICATION_APPROVED */ : params.decision === "REJECTED" ? "VERIFICATION_FAILED" /* VERIFICATION_FAILED */ : "VERIFICATION_PENDING" /* VERIFICATION_PENDING */;
    assertValidRoomTransition(r.status, nextStatus);
    r.status = nextStatus;
    if (params.decision === "APPROVED" && r.sessionApproved === false) {
      r.sessionApproved = true;
      r.sessionApprovedAt = now;
      r.sessionApprovedByAdminId = params.reviewer.id;
    }
    r.updatedAt = now;
    updatedRoom = r;
    const ver = db.verificationSessions.find((v) => v.recoveryRoomId === r.id || v.investigationId === r.investigationId);
    if (ver) {
      ver.status = params.decision === "APPROVED" ? "APPROVED" /* APPROVED */ : params.decision === "REJECTED" ? "REJECTED" /* REJECTED */ : "ADDITIONAL_EVIDENCE_REQUIRED" /* ADDITIONAL_EVIDENCE_REQUIRED */;
      ver.reviewedByAdminId = params.reviewer.id;
      ver.reviewNotes = params.reviewNotes;
      ver.updatedAt = now;
    }
    const inv = db.investigations.find((i) => i.id === r.investigationId);
    if (inv) {
      inv.status = params.decision === "APPROVED" ? "Handover Scheduled" /* HANDOVER_SCHEDULED */ : params.decision === "REJECTED" ? "Closed" /* CLOSED */ : "Waiting For Review" /* WAITING_FOR_REVIEW */;
      inv.updatedAt = now;
    }
    const rec = db.recoveryRequests.find((req) => req.recoveryRoomId === r.id || req.investigationId === r.investigationId);
    if (rec && params.decision === "APPROVED") {
      rec.stage = "HUMAN_REVIEW" /* HUMAN_REVIEW */;
      rec.updatedAt = now;
    }
    timelineEvt = appendTimelineSync(db.recoveryTimeline, {
      roomId: r.id,
      eventType: `VERIFICATION_${params.decision}`,
      title: `Verification ${params.decision.replace(/_/g, " ")}`,
      description: `${params.reviewer.name}: ${params.reviewNotes}`,
      actorName: params.reviewer.name
    });
    for (const uid of [r.ownerUserId, r.finderUserId]) {
      createNotificationSync(db.notifications, {
        userId: uid,
        organizationId: r.organizationId,
        type: "VERIFICATION_RESULT",
        title: `Verification ${params.decision.replace(/_/g, " ")} (${r.id})`,
        message: params.decision === "APPROVED" ? `Ownership verified for ${r.itemName}. Collection arrangement is now unlocked inside ${r.id}.` : `Reviewer update for ${r.id}: ${params.reviewNotes}`,
        relatedId: ev.id,
        recoveryRoomId: r.id,
        isDemo: r.isDemo
      });
    }
  });
  realtimeBus.emit(params.roomId, "evidence:updated", updatedEvidence);
  realtimeBus.emit(params.roomId, "timeline:appended", timelineEvt);
  realtimeBus.emit(params.roomId, "room:updated", updatedRoom);
  return { evidence: updatedEvidence, room: updatedRoom };
}
async function runAssistantGuidance(params) {
  const snap = store.snapshot();
  const room = snap.recoveryRooms.find((r) => r.id === params.roomId);
  if (!room) throw new Error("Recovery room not found.");
  if (!canUserAccessRoom(room, params.user)) {
    throw new Error("Forbidden: not a participant in this Recovery Room.");
  }
  const messages = snap.recoveryMessages.filter((m) => m.roomId === room.id);
  const evidences = snap.verificationEvidence.filter((e) => e.roomId === room.id);
  const ver = snap.verificationSessions.find((v) => v.recoveryRoomId === room.id || v.investigationId === room.investigationId);
  const hasApprovedVerification = room.status === "VERIFICATION_APPROVED" /* VERIFICATION_APPROVED */ || room.status === "COLLECTION_ARRANGEMENT_PENDING" /* COLLECTION_ARRANGEMENT_PENDING */ || room.status === "COLLECTION_SCHEDULED" /* COLLECTION_SCHEDULED */ || room.status === "AWAITING_HANDOVER_CONFIRMATION" /* AWAITING_HANDOVER_CONFIRMATION */ || room.status === "RECOVERED" /* RECOVERED */ || ver?.status === "APPROVED" /* APPROVED */;
  const ai = await generateVerificationAssistantGuidance({
    roomId: room.id,
    itemName: room.itemName,
    workflowStatus: room.status,
    matchScore: room.matchScore,
    action: params.action,
    question: params.question,
    recentMessages: messages.map((m) => ({
      senderRole: m.senderRole,
      senderDisplayName: m.senderDisplayName,
      body: m.body
    })),
    evidenceCount: evidences.length,
    hasApprovedVerification
  });
  const body = `${ai.guidance}
Checklist: ${ai.suggestedChecklist.map((c) => `\u2022 ${c}`).join(" ")}`;
  const msg = {
    id: `RMSG-${crypto8.randomUUID().slice(0, 10)}`,
    roomId: room.id,
    senderUserId: "ai-assistant",
    senderDisplayName: "FINDLY Verification Assistant",
    senderRole: "AI_ASSISTANT",
    messageType: "AI_GUIDANCE",
    body,
    attachmentIds: [],
    readByUserIds: [params.user.id],
    createdAt: (/* @__PURE__ */ new Date()).toISOString()
  };
  await store.runTransaction((db) => {
    db.recoveryMessages.push(msg);
  });
  realtimeBus.emit(room.id, "message:created", msg);
  return msg;
}
async function handleVideoSignal(params) {
  const now = (/* @__PURE__ */ new Date()).toISOString();
  let callSession;
  let timelineEvt = null;
  let updatedRoom = null;
  await store.runTransaction((db) => {
    const room = db.recoveryRooms.find((r) => r.id === params.roomId);
    if (!room) throw new Error("Recovery room not found.");
    if (!canUserAccessRoom(room, params.actor)) {
      throw new Error("Forbidden: not a participant in this Recovery Room.");
    }
    if (room.sessionApproved === false) {
      throw new Error("Forbidden: Recovery Session must be approved before live video calls can start.");
    }
    const otherParticipant = params.actor.id === room.ownerUserId ? room.finderUserId : room.ownerUserId;
    if (params.action === "START_CALL") {
      if (!params.sdp || params.sdp.trim().length < 10) {
        throw new Error("Valid WebRTC SDP offer is required to start a live video call.");
      }
      for (const existing2 of db.videoCallSessions) {
        if (existing2.roomId === room.id && (existing2.status === "RINGING" || existing2.status === "ACTIVE")) {
          existing2.status = "ENDED";
          existing2.endedAt = now;
        }
      }
      callSession = {
        id: `VCALL-${crypto8.randomUUID().slice(0, 10)}`,
        roomId: room.id,
        initiatorUserId: params.actor.id,
        initiatorName: params.actor.name,
        participantUserId: otherParticipant,
        status: "RINGING",
        offerSdp: params.sdp,
        answerSdp: null,
        iceCandidates: [],
        startedAt: now,
        endedAt: null
      };
      db.videoCallSessions.unshift(callSession);
      if (room.status === "RECOVERY_ROOM_CREATED" /* RECOVERY_ROOM_CREATED */ || room.status === "CONVERSATION_ACTIVE" /* CONVERSATION_ACTIVE */ || room.status === "VERIFICATION_PENDING" /* VERIFICATION_PENDING */ || room.status === "EVIDENCE_SUBMITTED" /* EVIDENCE_SUBMITTED */) {
        room.status = "VIDEO_VERIFICATION_OPTIONAL" /* VIDEO_VERIFICATION_OPTIONAL */;
        room.updatedAt = now;
        updatedRoom = room;
      }
      timelineEvt = appendTimelineSync(db.recoveryTimeline, {
        roomId: room.id,
        eventType: "VIDEO_VERIFICATION_STARTED",
        title: "Live video verification initiated",
        description: `${params.actor.name} started a live WebRTC video verification call.`,
        actorName: params.actor.name
      });
      createNotificationSync(db.notifications, {
        userId: otherParticipant,
        organizationId: room.organizationId,
        type: "VIDEO_CALL_REQUEST",
        title: `Incoming Live Video Call (${room.id})`,
        message: `${params.actor.name} is requesting live video verification for ${room.itemName}.`,
        relatedId: callSession.id,
        recoveryRoomId: room.id,
        isDemo: room.isDemo
      });
      return;
    }
    const existing = params.callId ? db.videoCallSessions.find((v) => v.id === params.callId && v.roomId === room.id) : db.videoCallSessions.find((v) => v.roomId === room.id);
    if (!existing) {
      throw new Error("Video call session not found.");
    }
    if (params.action === "ACCEPT_CALL") {
      if (!params.sdp || params.sdp.trim().length < 10) {
        throw new Error("Valid WebRTC SDP answer is required to accept video call.");
      }
      existing.status = "ACTIVE";
      existing.answerSdp = params.sdp;
      callSession = existing;
    } else if (params.action === "REJECT_CALL") {
      existing.status = "DECLINED";
      existing.endedAt = now;
      callSession = existing;
      timelineEvt = appendTimelineSync(db.recoveryTimeline, {
        roomId: room.id,
        eventType: "VIDEO_VERIFICATION_DECLINED",
        title: "Video verification declined",
        description: `${params.actor.name} declined the video call request.`,
        actorName: params.actor.name
      });
    } else if (params.action === "ICE_CANDIDATE") {
      if (!params.candidate) throw new Error("ICE candidate payload required.");
      existing.iceCandidates.push({
        fromUserId: params.actor.id,
        candidate: params.candidate,
        createdAt: now
      });
      callSession = existing;
    } else if (params.action === "END_CALL") {
      existing.status = "ENDED";
      existing.endedAt = now;
      callSession = existing;
      timelineEvt = appendTimelineSync(db.recoveryTimeline, {
        roomId: room.id,
        eventType: "VIDEO_VERIFICATION_ENDED",
        title: "Live video verification ended",
        description: `Video session closed by ${params.actor.name}.`,
        actorName: params.actor.name
      });
    }
  });
  realtimeBus.emit(params.roomId, "video:signal", { action: params.action, session: callSession });
  if (timelineEvt) realtimeBus.emit(params.roomId, "timeline:appended", timelineEvt);
  if (updatedRoom) realtimeBus.emit(params.roomId, "room:updated", updatedRoom);
  return callSession;
}
async function proposeCollectionArrangement(params) {
  const now = (/* @__PURE__ */ new Date()).toISOString();
  let arrangement;
  let updatedRoom;
  let timelineEvt;
  await store.runTransaction((db) => {
    const r = db.recoveryRooms.find((x) => x.id === params.roomId);
    if (!r) throw new Error("Recovery room not found.");
    const canPropose = params.proposer.id === r.finderUserId || params.proposer.role === "ORG_ADMIN" /* ORG_ADMIN */ || params.proposer.role === "PLATFORM_ADMIN" /* PLATFORM_ADMIN */;
    if (!canPropose) {
      throw new Error("Forbidden: only the finder or an authorized administrator can propose collection details.");
    }
    const ver = db.verificationSessions.find((v) => v.recoveryRoomId === r.id || v.investigationId === r.investigationId);
    const verificationApproved = r.status === "VERIFICATION_APPROVED" /* VERIFICATION_APPROVED */ || r.status === "COLLECTION_ARRANGEMENT_PENDING" /* COLLECTION_ARRANGEMENT_PENDING */ || r.status === "COLLECTION_SCHEDULED" /* COLLECTION_SCHEDULED */ || ver?.status === "APPROVED" /* APPROVED */;
    if (!verificationApproved) {
      throw new Error("Verification must be APPROVED before arranging item collection.");
    }
    assertValidRoomTransition(r.status, "COLLECTION_ARRANGEMENT_PENDING" /* COLLECTION_ARRANGEMENT_PENDING */);
    r.status = "COLLECTION_ARRANGEMENT_PENDING" /* COLLECTION_ARRANGEMENT_PENDING */;
    r.updatedAt = now;
    updatedRoom = r;
    const isProposerOwner = params.proposer.id === r.ownerUserId;
    const isProposerFinder = params.proposer.id === r.finderUserId;
    const existing = db.collectionArrangements.find((c) => c.roomId === r.id);
    if (existing) {
      existing.proposedByUserId = params.proposer.id;
      existing.collectionLocation = params.collectionLocation;
      existing.collectionLocationType = params.collectionLocationType;
      existing.collectionInstructions = params.collectionInstructions;
      existing.availableDates = params.availableDates;
      existing.availableTimeSlots = params.availableTimeSlots;
      existing.safeContactMethod = params.safeContactMethod;
      existing.authorizedHandoverPerson = params.authorizedHandoverPerson;
      existing.handoverInstructions = params.handoverInstructions;
      existing.status = "PROPOSED";
      existing.ownerConfirmed = isProposerOwner;
      existing.finderConfirmed = isProposerFinder;
      existing.updatedAt = now;
      arrangement = existing;
    } else {
      arrangement = {
        id: `COL-${crypto8.randomUUID().slice(0, 10)}`,
        roomId: r.id,
        proposedByUserId: params.proposer.id,
        collectionLocation: params.collectionLocation,
        collectionLocationType: params.collectionLocationType,
        collectionInstructions: params.collectionInstructions,
        availableDates: params.availableDates,
        availableTimeSlots: params.availableTimeSlots,
        safeContactMethod: params.safeContactMethod,
        authorizedHandoverPerson: params.authorizedHandoverPerson,
        handoverInstructions: params.handoverInstructions,
        status: "PROPOSED",
        ownerConfirmed: isProposerOwner,
        finderConfirmed: isProposerFinder,
        ownerNotes: null,
        pickupPin: null,
        updatedAt: now
      };
      db.collectionArrangements.unshift(arrangement);
    }
    timelineEvt = appendTimelineSync(db.recoveryTimeline, {
      roomId: r.id,
      eventType: "COLLECTION_PROPOSED",
      title: "Safe item collection proposed",
      description: `${params.collectionLocation} (${params.availableDates} \xB7 ${params.availableTimeSlots}) with ${params.authorizedHandoverPerson}.`,
      actorName: params.proposer.name
    });
    createNotificationSync(db.notifications, {
      userId: isProposerOwner ? r.finderUserId : r.ownerUserId,
      organizationId: r.organizationId,
      type: "COLLECTION_PROPOSED",
      title: `Collection Arrangement Ready (${r.id})`,
      message: `${params.proposer.name} proposed pickup at ${params.collectionLocation} (${params.availableDates}). Confirm or request slot changes.`,
      relatedId: arrangement.id,
      recoveryRoomId: r.id,
      isDemo: r.isDemo
    });
  });
  realtimeBus.emit(params.roomId, "collection:updated", arrangement);
  realtimeBus.emit(params.roomId, "timeline:appended", timelineEvt);
  realtimeBus.emit(params.roomId, "room:updated", updatedRoom);
  return { arrangement, room: updatedRoom };
}
async function respondToCollectionArrangement(params) {
  const now = (/* @__PURE__ */ new Date()).toISOString();
  let arrangement;
  let updatedRoom;
  let timelineEvt;
  await store.runTransaction((db) => {
    const r = db.recoveryRooms.find((x) => x.id === params.roomId);
    if (!r) throw new Error("Recovery room not found.");
    const canRespond = params.owner.id === r.ownerUserId || params.owner.id === r.finderUserId || params.owner.role === "PLATFORM_ADMIN" /* PLATFORM_ADMIN */;
    if (!canRespond) {
      throw new Error("Forbidden: only the verified participants can accept or request collection changes.");
    }
    const col = db.collectionArrangements.find((c) => c.roomId === r.id);
    if (!col) throw new Error("No collection arrangement proposed yet.");
    if (params.owner.id === r.ownerUserId || params.owner.role === "PLATFORM_ADMIN" /* PLATFORM_ADMIN */) {
      col.ownerConfirmed = params.decision === "ACCEPTED";
    }
    if (params.owner.id === r.finderUserId || params.owner.role === "PLATFORM_ADMIN" /* PLATFORM_ADMIN */) {
      col.finderConfirmed = params.decision === "ACCEPTED";
    }
    col.status = params.decision;
    col.ownerNotes = params.ownerNotes || null;
    col.updatedAt = now;
    if (params.decision === "ACCEPTED") {
      col.ownerConfirmed = true;
      col.finderConfirmed = true;
      assertValidRoomTransition(r.status, "COLLECTION_SCHEDULED" /* COLLECTION_SCHEDULED */);
      col.pickupPin = col.pickupPin || `PIN-${crypto8.randomInt(1e5, 999999)}`;
      r.status = "COLLECTION_SCHEDULED" /* COLLECTION_SCHEDULED */;
      r.updatedAt = now;
      const req = db.recoveryRequests.find((rq) => rq.recoveryRoomId === r.id || rq.investigationId === r.investigationId);
      if (req) {
        req.stage = "HANDOVER_SCHEDULED" /* HANDOVER_SCHEDULED */;
        req.handoverLocation = col.collectionLocation;
        req.handoverScheduledAt = `${col.availableDates} ${col.availableTimeSlots}`;
        req.handoverCode = col.pickupPin;
        req.updatedAt = now;
      }
      const inv = db.investigations.find((i) => i.id === r.investigationId);
      if (inv) {
        inv.status = "Handover Scheduled" /* HANDOVER_SCHEDULED */;
        inv.updatedAt = now;
      }
    } else {
      assertValidRoomTransition(r.status, "COLLECTION_ARRANGEMENT_PENDING" /* COLLECTION_ARRANGEMENT_PENDING */);
      r.status = "COLLECTION_ARRANGEMENT_PENDING" /* COLLECTION_ARRANGEMENT_PENDING */;
      r.updatedAt = now;
    }
    arrangement = col;
    updatedRoom = r;
    timelineEvt = appendTimelineSync(db.recoveryTimeline, {
      roomId: r.id,
      eventType: params.decision === "ACCEPTED" ? "COLLECTION_SCHEDULED" : "COLLECTION_CHANGES_REQUESTED",
      title: params.decision === "ACCEPTED" ? "Collection schedule confirmed by both participants" : "Collection slot changes requested",
      description: params.decision === "ACCEPTED" ? `Pickup confirmed at ${col.collectionLocation}. Pickup PIN ${col.pickupPin} issued.` : `Participant notes: ${params.ownerNotes || "Requested alternative time slot."}`,
      actorName: params.owner.name
    });
    for (const uid of [r.finderUserId, r.ownerUserId]) {
      if (uid === params.owner.id && params.decision !== "ACCEPTED") continue;
      createNotificationSync(db.notifications, {
        userId: uid,
        organizationId: r.organizationId,
        type: "HANDOVER_ARRANGEMENT",
        title: params.decision === "ACCEPTED" ? `Collection Scheduled (${r.id})` : `Collection Update Requested (${r.id})`,
        message: params.decision === "ACCEPTED" ? `Your item collection has been scheduled at ${col.collectionLocation} (${col.availableDates}).` : `${params.owner.name} requested changes: ${params.ownerNotes}`,
        relatedId: col.id,
        recoveryRoomId: r.id,
        isDemo: r.isDemo
      });
    }
  });
  realtimeBus.emit(params.roomId, "collection:updated", arrangement);
  realtimeBus.emit(params.roomId, "timeline:appended", timelineEvt);
  realtimeBus.emit(params.roomId, "room:updated", updatedRoom);
  return { arrangement, room: updatedRoom };
}
async function confirmHandoverForParty(params) {
  const now = (/* @__PURE__ */ new Date()).toISOString();
  let confirmation;
  let updatedRoom;
  let createdRecord = null;
  let timelineEvt;
  await store.runTransaction((db) => {
    const r = db.recoveryRooms.find((x) => x.id === params.roomId);
    if (!r) throw new Error("Recovery room not found.");
    const isOwner = params.actor.id === r.ownerUserId;
    const isFinder = params.actor.id === r.finderUserId;
    if (!isOwner && !isFinder) {
      throw new Error("Forbidden: only the item owner and finder can confirm physical handover.");
    }
    let conf = db.recoveryConfirmations.find((c) => c.roomId === r.id);
    if (!conf) {
      conf = {
        id: `RCONF-${crypto8.randomUUID().slice(0, 8)}`,
        roomId: r.id,
        ownerConfirmed: false,
        ownerConfirmedAt: null,
        finderConfirmed: false,
        finderConfirmedAt: null,
        completed: false,
        completedAt: null,
        recoverySummary: null
      };
      db.recoveryConfirmations.unshift(conf);
    }
    if (conf.completed || r.status === "RECOVERED" /* RECOVERED */ || r.status === "CLOSED" /* CLOSED */) {
      throw new Error("Conflict: this item recovery has already been completed.");
    }
    const ver = db.verificationSessions.find((v) => v.recoveryRoomId === r.id || v.investigationId === r.investigationId);
    const verified = r.status === "VERIFICATION_APPROVED" /* VERIFICATION_APPROVED */ || r.status === "COLLECTION_ARRANGEMENT_PENDING" /* COLLECTION_ARRANGEMENT_PENDING */ || r.status === "COLLECTION_SCHEDULED" /* COLLECTION_SCHEDULED */ || r.status === "AWAITING_HANDOVER_CONFIRMATION" /* AWAITING_HANDOVER_CONFIRMATION */ || ver?.status === "APPROVED" /* APPROVED */;
    if (!verified) {
      throw new Error("Verification must be APPROVED before confirming item recovery.");
    }
    if (isOwner && conf.ownerConfirmed) {
      throw new Error("Conflict: owner handover confirmation has already been recorded.");
    }
    if (isFinder && conf.finderConfirmed) {
      throw new Error("Conflict: finder handover confirmation has already been recorded.");
    }
    if (isOwner) {
      conf.ownerConfirmed = true;
      conf.ownerConfirmedAt = now;
    }
    if (isFinder) {
      conf.finderConfirmed = true;
      conf.finderConfirmedAt = now;
    }
    if (conf.ownerConfirmed && conf.finderConfirmed) {
      conf.completed = true;
      conf.completedAt = now;
      conf.recoverySummary = `${r.itemName} verified and returned from ${r.finderDisplayName} to ${r.ownerDisplayName} via Recovery Room ${r.id}.`;
      r.status = "RECOVERED" /* RECOVERED */;
      r.updatedAt = now;
      const lost = db.lostItems.find((l) => l.id === r.lostItemId);
      if (lost) {
        lost.status = "Recovered";
        lost.updatedAt = now;
      }
      const found = db.foundItems.find((f) => f.id === r.foundItemId);
      if (found) {
        found.status = "Recovered";
        found.updatedAt = now;
      }
      const resp = db.foundResponses.find((fr) => fr.id === r.foundResponseId);
      if (resp) {
        resp.status = "RECOVERED" /* RECOVERED */;
        resp.updatedAt = now;
      }
      const inv = db.investigations.find((i) => i.id === r.investigationId);
      if (inv) {
        inv.status = "Recovered" /* RECOVERED */;
        inv.updatedAt = now;
      }
      const req = db.recoveryRequests.find((rq) => rq.recoveryRoomId === r.id || rq.investigationId === r.investigationId);
      if (req) {
        req.stage = "RECOVERED" /* RECOVERED */;
        req.confirmedByAdminId = params.actor.id;
        req.updatedAt = now;
        createdRecord = {
          id: `RECREC-${crypto8.randomUUID().slice(0, 8).toUpperCase()}`,
          recoveryRequestId: req.id,
          recoveryRoomId: r.id,
          investigationId: r.investigationId,
          lostItemId: r.lostItemId,
          foundItemId: r.foundItemId,
          organizationId: r.organizationId,
          ownerUserId: r.ownerUserId,
          confirmedByAdminId: params.actor.id,
          recoveredAt: now,
          notes: conf.recoverySummary,
          isDemo: r.isDemo
        };
        db.recoveryRecords.unshift(createdRecord);
      }
      timelineEvt = appendTimelineSync(db.recoveryTimeline, {
        roomId: r.id,
        eventType: "ITEM_RECOVERED",
        title: "Dual-party confirmation complete \u2014 Item Recovered!",
        description: conf.recoverySummary,
        actorName: params.actor.name
      });
      for (const uid of [r.ownerUserId, r.finderUserId]) {
        createNotificationSync(db.notifications, {
          userId: uid,
          organizationId: r.organizationId,
          type: "RECOVERY_CONFIRMED",
          title: `Item Successfully Recovered (${r.id})`,
          message: "Your recovery has been completed. Please share your feedback.",
          relatedId: r.id,
          recoveryRoomId: r.id,
          isDemo: r.isDemo
        });
      }
    } else {
      assertValidRoomTransition(r.status, "AWAITING_HANDOVER_CONFIRMATION" /* AWAITING_HANDOVER_CONFIRMATION */);
      r.status = "AWAITING_HANDOVER_CONFIRMATION" /* AWAITING_HANDOVER_CONFIRMATION */;
      r.updatedAt = now;
      timelineEvt = appendTimelineSync(db.recoveryTimeline, {
        roomId: r.id,
        eventType: isOwner ? "OWNER_CONFIRMED_RECEIPT" : "FINDER_CONFIRMED_HANDOVER",
        title: isOwner ? "Owner confirmed item receipt" : "Finder confirmed item handover",
        description: `Waiting for ${isOwner ? r.finderDisplayName : r.ownerDisplayName} to submit counterpart confirmation.`,
        actorName: params.actor.name
      });
      const waitingUserId = isOwner ? r.finderUserId : r.ownerUserId;
      createNotificationSync(db.notifications, {
        userId: waitingUserId,
        organizationId: r.organizationId,
        type: "HANDOVER_ARRANGEMENT",
        title: `Action Needed: Confirm Handover (${r.id})`,
        message: `${params.actor.name} confirmed handover of "${r.itemName}". Please confirm on your side to finalize recovery.`,
        relatedId: r.id,
        recoveryRoomId: r.id,
        isDemo: r.isDemo
      });
    }
    confirmation = conf;
    updatedRoom = r;
  });
  realtimeBus.emit(params.roomId, "confirmation:updated", confirmation);
  realtimeBus.emit(params.roomId, "timeline:appended", timelineEvt);
  realtimeBus.emit(params.roomId, "room:updated", updatedRoom);
  return { confirmation, room: updatedRoom, recoveryRecord: createdRecord };
}
async function submitRoomFeedback(params) {
  const now = (/* @__PURE__ */ new Date()).toISOString();
  let createdFeedback;
  let createdAppreciation = null;
  let updatedRoom;
  let timelineEvt;
  await store.runTransaction((db) => {
    const r = db.recoveryRooms.find((x) => x.id === params.roomId);
    if (!r) throw new Error("Recovery room not found.");
    const isOwner = params.author.id === r.ownerUserId;
    const isFinder = params.author.id === r.finderUserId;
    if (!isOwner && !isFinder) {
      throw new Error("Forbidden: only room participants can submit recovery feedback.");
    }
    const conf = db.recoveryConfirmations.find((c) => c.roomId === r.id);
    if (!conf?.completed && r.status !== "RECOVERED" /* RECOVERED */ && r.status !== "FEEDBACK_PENDING" /* FEEDBACK_PENDING */ && r.status !== "CLOSED" /* CLOSED */) {
      throw new Error("Feedback can only be submitted after dual-party recovery completion.");
    }
    const existing = db.feedback.find((f) => f.roomId === r.id && f.authorUserId === params.author.id);
    if (existing) {
      throw new Error("Conflict: you have already submitted feedback for this Recovery Room.");
    }
    createdFeedback = {
      id: `FB-${crypto8.randomUUID().slice(0, 10)}`,
      roomId: r.id,
      authorUserId: params.author.id,
      authorDisplayName: params.author.name,
      authorRole: isOwner ? "OWNER" : "FINDER",
      overallRating: params.overallRating,
      counterpartFeedback: params.counterpartFeedback,
      platformFeedback: params.platformFeedback,
      improvementSuggestions: params.improvementSuggestions || "",
      thankYouMessage: params.thankYouMessage,
      isPublicAppreciation: params.isPublicAppreciation,
      allowItemPhotoPublic: Boolean(params.allowItemPhotoPublic),
      createdAt: now
    };
    db.feedback.unshift(createdFeedback);
    const storyMessage = params.thankYouMessage.trim() || params.counterpartFeedback.trim();
    if (params.isPublicAppreciation && storyMessage.length >= 3) {
      const lost = db.lostItems.find((l) => l.id === r.lostItemId);
      createdAppreciation = {
        id: `APPR-${crypto8.randomUUID().slice(0, 10)}`,
        roomId: r.id,
        authorDisplayName: params.author.name.split(" ")[0] || params.author.name,
        counterpartDisplayName: isOwner ? r.finderDisplayName.split(" ")[0] || r.finderDisplayName : r.ownerDisplayName.split(" ")[0] || r.ownerDisplayName,
        itemName: r.itemName,
        itemImageUrl: params.allowItemPhotoPublic ? lost?.imageUrls[0] || r.itemImageUrl || null : null,
        recoveryDate: (conf?.completedAt || now).slice(0, 10),
        message: storyMessage,
        rating: params.overallRating,
        createdAt: now
      };
      db.appreciationMessages.unshift(createdAppreciation);
    }
    if (r.status === "RECOVERED" /* RECOVERED */ || r.status === "FEEDBACK_PENDING" /* FEEDBACK_PENDING */) {
      r.status = "CLOSED" /* CLOSED */;
      r.updatedAt = now;
    }
    updatedRoom = r;
    timelineEvt = appendTimelineSync(db.recoveryTimeline, {
      roomId: r.id,
      eventType: "FEEDBACK_SUBMITTED",
      title: `Recovery feedback submitted (${params.overallRating}/5 stars)`,
      description: params.thankYouMessage ? `"${params.thankYouMessage.slice(0, 120)}"` : "Participant rated recovery experience.",
      actorName: params.author.name
    });
  });
  realtimeBus.emit(params.roomId, "timeline:appended", timelineEvt);
  realtimeBus.emit(params.roomId, "room:updated", updatedRoom);
  return { feedback: createdFeedback, appreciation: createdAppreciation, room: updatedRoom };
}
function computeUserDashboardSummary(user) {
  const db = store.snapshot();
  const myLostReports = db.lostItems.filter((l) => l.reporterId === user.id).length;
  const myFoundResponses = db.foundResponses.filter((fr) => fr.finderId === user.id).length;
  const myRoomIds = new Set(
    db.recoveryRooms.filter((r) => canUserAccessRoom(r, user)).map((r) => r.id)
  );
  const myRooms = db.recoveryRooms.filter((r) => myRoomIds.has(r.id));
  const potentialMatches = db.matchCandidates.filter((m) => {
    const lost = db.lostItems.find((l) => l.id === m.lostItemId);
    const found = db.foundItems.find((f) => f.id === m.foundItemId);
    return user.role === "PLATFORM_ADMIN" /* PLATFORM_ADMIN */ || user.role === "ORG_ADMIN" /* ORG_ADMIN */ && m.organizationId === user.organizationId || lost?.reporterId === user.id || found?.finderId === user.id;
  }).length;
  const activeRecoveryRooms = myRooms.filter(
    (r) => r.status !== "CLOSED" /* CLOSED */ && r.status !== "CANCELLED" /* CANCELLED */ && r.status !== "MATCH_REJECTED" /* MATCH_REJECTED */
  ).length;
  const pendingVerifications = myRooms.filter(
    (r) => r.status === "VERIFICATION_PENDING" /* VERIFICATION_PENDING */ || r.status === "EVIDENCE_SUBMITTED" /* EVIDENCE_SUBMITTED */ || r.status === "HUMAN_REVIEW_PENDING" /* HUMAN_REVIEW_PENDING */
  ).length;
  const videoCalls = db.videoCallSessions.filter(
    (v) => myRoomIds.has(v.roomId) || v.initiatorUserId === user.id || v.participantUserId === user.id
  ).length;
  const itemsRecovered = myRooms.filter(
    (r) => r.status === "RECOVERED" /* RECOVERED */ || r.status === "FEEDBACK_PENDING" /* FEEDBACK_PENDING */ || r.status === "CLOSED" /* CLOSED */
  ).length;
  const myFeedback = db.feedback.filter((f) => f.authorUserId === user.id).length;
  const unreadNotifications = db.notifications.filter((n) => n.userId === user.id && !n.read).length;
  const upcomingMeetings = myRooms.map((room) => {
    const col = db.collectionArrangements.find((c) => c.roomId === room.id && c.status === "ACCEPTED");
    if (!col || room.status === "RECOVERED" /* RECOVERED */ || room.status === "CLOSED" /* CLOSED */) {
      return null;
    }
    return {
      roomId: room.id,
      itemName: room.itemName,
      collectionLocation: col.collectionLocation,
      availableDates: col.availableDates,
      availableTimeSlots: col.availableTimeSlots,
      pickupPin: col.pickupPin
    };
  }).filter((x) => Boolean(x));
  return {
    myLostReports,
    myFoundResponses,
    potentialMatches,
    activeRecoveryRooms,
    pendingVerifications,
    videoCalls,
    itemsRecovered,
    myFeedback,
    unreadNotifications,
    upcomingMeetings
  };
}

// server/validators/schemas.ts
import { z as z2 } from "zod";
var CoordinatesSchema = z2.object({
  lat: z2.number().min(-90).max(90),
  lng: z2.number().min(-180).max(180)
});
var RegisterSchema = z2.object({
  email: z2.string().trim().email().max(160),
  password: z2.string().min(8).max(128),
  name: z2.string().trim().min(2).max(100),
  role: z2.enum(["USER" /* USER */, "FINDER" /* FINDER */]).default("USER" /* USER */),
  organizationId: z2.string().trim().min(1).max(128).optional().nullable(),
  phone: z2.string().trim().max(32).optional().nullable(),
  userType: z2.enum(["Individual", "Student", "Organization", "Company"]).default("Individual"),
  profileImageUrl: z2.string().trim().max(500).optional().nullable()
});
var ForgotPasswordSchema = z2.object({
  email: z2.string().trim().email().max(160)
});
var ResetPasswordSchema = z2.object({
  email: z2.string().trim().email().max(160),
  resetToken: z2.string().trim().min(6).max(128),
  newPassword: z2.string().min(8).max(128)
});
var VerifyEmailSchema = z2.object({
  verificationToken: z2.string().trim().min(6).max(128)
});
var UpdateProfileSchema = z2.object({
  name: z2.string().trim().min(2).max(100).optional(),
  phone: z2.string().trim().max(32).optional().nullable(),
  userType: z2.enum(["Individual", "Student", "Organization", "Company"]).optional(),
  organizationId: z2.string().trim().min(1).max(128).optional().nullable(),
  profileImageUrl: z2.string().trim().max(500).optional().nullable()
});
var LoginSchema = z2.object({
  email: z2.string().trim().email().max(160),
  password: z2.string().min(1).max(128)
});
var BootstrapAdminSchema = z2.object({
  email: z2.string().trim().email().max(160),
  password: z2.string().min(10).max(128),
  name: z2.string().trim().min(2).max(100)
});
var DemoSessionSchema = z2.object({
  role: z2.enum(["USER" /* USER */, "FINDER" /* FINDER */, "ORG_ADMIN" /* ORG_ADMIN */, "PLATFORM_ADMIN" /* PLATFORM_ADMIN */])
});
var UploadImageSchema = z2.object({
  fileName: z2.string().trim().min(1).max(180),
  mimeType: z2.enum(["image/jpeg", "image/png", "image/webp"]),
  dataBase64: z2.string().min(16).max(8e6)
});
var UploadRecoveryAttachmentSchema = z2.object({
  fileName: z2.string().trim().min(1).max(180),
  mimeType: z2.enum([
    "image/jpeg",
    "image/png",
    "image/webp",
    "application/pdf",
    "audio/webm",
    "audio/ogg"
  ]),
  visibilityScope: z2.enum([
    "PUBLIC_ITEM",
    "PRIVATE_VERIFICATION_PHOTO",
    "PRIVATE_DOCUMENT"
  ]),
  dataBase64: z2.string().min(16).max(1e7)
});
var DateRegex = /^\d{4}-\d{2}-\d{2}$/;
var TimeRegex = /^([01]\d|2[0-3]):[0-5]\d$/;
var VisionPreviewSchema = z2.object({
  imageUrls: z2.array(z2.string().trim().min(1).max(500)).min(1).max(5),
  hintName: z2.string().trim().max(120).optional(),
  category: z2.nativeEnum(ItemCategory).optional(),
  notes: z2.string().trim().max(600).optional()
});
var TypingSignalSchema = z2.object({
  isTyping: z2.boolean()
});
var CreateLostItemSchema = z2.object({
  itemName: z2.string().trim().min(2).max(120),
  category: z2.nativeEnum(ItemCategory),
  brand: z2.string().trim().max(80).default("Unknown"),
  model: z2.string().trim().max(80).optional(),
  color: z2.string().trim().min(2).max(50),
  shape: z2.string().trim().max(80).optional(),
  distinguishingFeatures: z2.string().trim().max(300).optional(),
  additionalInfo: z2.string().trim().max(800).optional(),
  description: z2.string().trim().min(10).max(1500),
  dateLost: z2.string().regex(DateRegex, "Date must be YYYY-MM-DD"),
  approximateTime: z2.string().regex(TimeRegex, "Time must be HH:MM (24h)"),
  location: z2.string().trim().min(2).max(160),
  organizationId: z2.string().trim().min(1).max(128).optional().default("org-state-university"),
  coordinates: CoordinatesSchema.nullable().optional(),
  imageUrls: z2.array(z2.string().trim().max(500)).max(5).default([]),
  privateImageUrls: z2.array(z2.string().trim().max(500)).max(5).default([]),
  privateIdentifyingCharacteristics: z2.string().trim().min(5).max(1200),
  isDemo: z2.boolean().optional()
});
var CreateFoundItemSchema = z2.object({
  itemName: z2.string().trim().min(2).max(120),
  category: z2.nativeEnum(ItemCategory),
  brand: z2.string().trim().max(80).default("Unknown"),
  color: z2.string().trim().min(2).max(50),
  shape: z2.string().trim().max(80).optional(),
  publicDescription: z2.string().trim().min(10).max(1500),
  foundLocation: z2.string().trim().min(2).max(160),
  dateFound: z2.string().regex(DateRegex, "Date must be YYYY-MM-DD"),
  approximateTime: z2.string().regex(TimeRegex, "Time must be HH:MM (24h)"),
  organizationId: z2.string().trim().min(1).max(128),
  coordinates: CoordinatesSchema.nullable().optional(),
  imageUrls: z2.array(z2.string().trim().max(500)).max(5).default([]),
  custodyLocation: z2.string().trim().min(2).max(200),
  privateDistinguishingCharacteristics: z2.string().trim().min(5).max(1200),
  isDemo: z2.boolean().optional()
});
var CreateFoundResponseSchema = z2.object({
  foundLocation: z2.string().trim().min(2).max(180),
  dateFound: z2.string().regex(DateRegex, "Date must be YYYY-MM-DD"),
  approximateTime: z2.string().regex(TimeRegex, "Time must be HH:MM (24h)"),
  coordinates: CoordinatesSchema.nullable().optional(),
  itemCondition: z2.enum(["Mint", "Good", "Fair", "Damaged", "Unknown"]).default("Good"),
  observations: z2.string().trim().min(8).max(1500),
  supportingNotes: z2.string().trim().max(1e3).default(""),
  initialMessage: z2.string().trim().min(4).max(1e3),
  imageUrls: z2.array(z2.string().trim().max(500)).max(5).default([]),
  brandObserved: z2.string().trim().max(80).default("Unknown"),
  colorObserved: z2.string().trim().max(50).default(""),
  custodyLocation: z2.string().trim().max(200).default("Safe custody with finder until handover")
});
var SendRecoveryMessageSchema = z2.object({
  messageType: z2.enum(["TEXT", "IMAGE", "DOCUMENT", "AUDIO"]).default("TEXT"),
  body: z2.string().trim().min(1).max(2e3),
  attachmentIds: z2.array(z2.string().trim().max(128)).max(5).default([])
});
var SubmitVerificationEvidenceSchema = z2.object({
  evidenceType: z2.enum([
    "OLD_PHOTO",
    "PURCHASE_RECEIPT",
    "WARRANTY_DOC",
    "SERIAL_EVIDENCE",
    "UNIQUE_STICKER",
    "IDENTIFYING_MARK",
    "ACCESSORY",
    "OTHER"
  ]),
  description: z2.string().trim().min(6).max(1200),
  attachmentId: z2.string().trim().max(128).nullable().optional()
});
var ReviewEvidenceSchema = z2.object({
  decision: z2.enum(["APPROVED", "ADDITIONAL_EVIDENCE_REQUIRED", "REJECTED"]),
  reviewNotes: z2.string().trim().min(3).max(800)
});
var AssistantActionSchema = z2.object({
  action: z2.enum(["GUIDE", "SUMMARIZE", "CHECK_MISSING", "HANDOVER_ADVICE"]).default("GUIDE"),
  question: z2.string().trim().max(500).optional()
});
var VideoSignalSchema = z2.object({
  action: z2.enum(["START_CALL", "ACCEPT_CALL", "REJECT_CALL", "ICE_CANDIDATE", "END_CALL"]),
  callId: z2.string().trim().max(128).optional(),
  sdp: z2.string().max(4e4).optional(),
  candidate: z2.string().max(4e3).optional()
});
var ProposeCollectionSchema = z2.object({
  collectionLocation: z2.string().trim().min(3).max(200),
  collectionLocationType: z2.enum([
    "COLLEGE_SECURITY",
    "UNIVERSITY_LOST_FOUND",
    "ORG_RECEPTION",
    "AIRPORT_DESK",
    "PUBLIC_COUNTER"
  ]),
  collectionInstructions: z2.string().trim().min(5).max(800),
  availableDates: z2.string().trim().min(3).max(200),
  availableTimeSlots: z2.string().trim().min(3).max(200),
  safeContactMethod: z2.string().trim().min(3).max(200),
  authorizedHandoverPerson: z2.string().trim().min(2).max(140),
  handoverInstructions: z2.string().trim().min(3).max(800)
});
var RespondCollectionSchema = z2.object({
  decision: z2.enum(["ACCEPTED", "CHANGES_REQUESTED"]),
  ownerNotes: z2.string().trim().max(600).default("")
});
var ConfirmHandoverPartySchema = z2.object({
  confirmationText: z2.string().trim().min(3).max(300).optional()
});
var ApproveRecoverySessionSchema = z2.object({
  reviewNotes: z2.string().trim().min(3).max(800).default("Initial AI analysis and verification requirements reviewed and approved.")
});
var SubmitRecoveryFeedbackSchema = z2.object({
  overallRating: z2.number().int().min(1).max(5),
  counterpartFeedback: z2.string().trim().min(3).max(800),
  platformFeedback: z2.string().trim().min(3).max(800),
  improvementSuggestions: z2.string().trim().max(800).optional().default(""),
  thankYouMessage: z2.string().trim().max(800).default(""),
  isPublicAppreciation: z2.boolean().default(false),
  allowItemPhotoPublic: z2.boolean().default(false)
});
var RequestVerificationSchema = z2.object({
  matchCandidateId: z2.string().trim().min(1).max(128)
});
var SubmitVerificationAnswersSchema = z2.object({
  answers: z2.record(z2.string().min(1).max(64), z2.string().trim().min(1).max(600))
});
var AdminVerificationDecisionSchema = z2.object({
  decision: z2.enum([
    "APPROVED" /* APPROVED */,
    "REJECTED" /* REJECTED */,
    "ADDITIONAL_EVIDENCE_REQUIRED" /* ADDITIONAL_EVIDENCE_REQUIRED */
  ]),
  reviewNotes: z2.string().trim().min(3).max(800)
});
var ScheduleHandoverSchema = z2.object({
  handoverLocation: z2.string().trim().min(3).max(200),
  handoverScheduledAt: z2.string().trim().min(8).max(64)
});
var ConfirmRecoverySchema = z2.object({
  notes: z2.string().trim().max(600).default("Identity verified and item returned to rightful owner.")
});
var CreateOrganizationSchema = z2.object({
  name: z2.string().trim().min(2).max(120),
  type: z2.nativeEnum(OrganizationType),
  city: z2.string().trim().min(2).max(80),
  crossOrgSearchAuthorized: z2.boolean().default(false)
});
var UpdateOrganizationSchema = z2.object({
  crossOrgSearchAuthorized: z2.boolean().optional(),
  authorizedPartnerOrgIds: z2.array(z2.string().trim().min(1).max(128)).max(30).optional()
});
var AddOrgMemberSchema = z2.object({
  email: z2.string().trim().email().max(160),
  role: z2.enum(["USER" /* USER */, "FINDER" /* FINDER */, "ORG_ADMIN" /* ORG_ADMIN */])
});
var PaginationSchema = z2.object({
  page: z2.coerce.number().int().min(1).max(1e3).default(1),
  limit: z2.coerce.number().int().min(1).max(100).default(25),
  organizationId: z2.string().trim().max(128).optional(),
  category: z2.string().trim().max(64).optional(),
  location: z2.string().trim().max(120).optional(),
  listingType: z2.enum(["ALL", "LOST", "FOUND"]).optional(),
  search: z2.string().trim().max(120).optional(),
  sort: z2.enum(["latest", "newest", "recently_reported", "nearby"]).optional(),
  lat: z2.coerce.number().min(-90).max(90).optional(),
  lng: z2.coerce.number().min(-180).max(180).optional()
});

// server/routes/api.ts
function validateBody(schema, body, res) {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    res.status(400).json({
      error: "Validation failed",
      details: parsed.error.issues.map((i) => ({
        path: i.path.join("."),
        message: i.message
      }))
    });
    return null;
  }
  return parsed.data;
}
async function logAudit(params) {
  await store.runTransaction((db) => {
    db.auditLogs.unshift({
      id: `AUD-${crypto9.randomUUID().slice(0, 10)}`,
      actorUserId: params.actor.id,
      actorRole: params.actor.role,
      organizationId: params.actor.organizationId,
      action: params.action,
      targetType: params.targetType,
      targetId: params.targetId,
      details: params.details,
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    });
    if (db.auditLogs.length > 500) db.auditLogs.length = 500;
  });
}
function paginate(items, page, limit) {
  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * limit;
  return {
    items: items.slice(start, start + limit),
    pagination: { page: safePage, limit, total, totalPages }
  };
}
function createApiRouter() {
  const router = express.Router();
  router.get("/health", (_req, res) => {
    res.json({
      status: "ok",
      service: "findly-ai",
      geminiConfigured: isGeminiConfigured(),
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    });
  });
  router.get("/auth/bootstrap-status", (_req, res) => {
    const hasRealPlatformAdmin = store.snapshot().users.some((u) => !u.isDemo && u.role === "PLATFORM_ADMIN" /* PLATFORM_ADMIN */);
    res.json({ needsAdminBootstrap: !hasRealPlatformAdmin });
  });
  router.post("/auth/bootstrap-admin", async (req, res) => {
    const data = validateBody(BootstrapAdminSchema, req.body, res);
    if (!data) return;
    const hasRealPlatformAdmin = store.snapshot().users.some((u) => !u.isDemo && u.role === "PLATFORM_ADMIN" /* PLATFORM_ADMIN */);
    if (hasRealPlatformAdmin) {
      res.status(409).json({ error: "Platform administrator has already been claimed." });
      return;
    }
    const emailLower = data.email.toLowerCase();
    if (store.snapshot().users.some((u) => u.email.toLowerCase() === emailLower)) {
      res.status(409).json({ error: "An account with this email already exists." });
      return;
    }
    const { hash, salt } = hashPasswordSync(data.password);
    const defaultOrgId = store.snapshot().organizations[0]?.id || null;
    const newUserId = `USR-${crypto9.randomUUID().slice(0, 10)}`;
    const safeUser = await store.runTransaction((db) => {
      const user = {
        id: newUserId,
        email: emailLower,
        name: data.name,
        role: "PLATFORM_ADMIN" /* PLATFORM_ADMIN */,
        organizationId: defaultOrgId,
        isDemo: false,
        passwordHash: hash,
        passwordSalt: salt,
        createdAt: (/* @__PURE__ */ new Date()).toISOString()
      };
      db.users.push(user);
      if (defaultOrgId) {
        db.organizationMembers.push({
          id: `MEM-${crypto9.randomUUID().slice(0, 10)}`,
          organizationId: defaultOrgId,
          userId: user.id,
          userName: user.name,
          userEmail: user.email,
          role: user.role,
          joinedAt: user.createdAt
        });
      }
      return toSafeUser(user);
    });
    await logAudit({
      actor: safeUser,
      action: "BOOTSTRAP_PLATFORM_ADMIN",
      targetType: "User",
      targetId: safeUser.id,
      details: `First-run platform admin claimed by ${safeUser.email}`
    });
    const token = signAuthToken(safeUser.id);
    res.status(201).json({ token, user: safeUser });
  });
  router.post("/auth/register", async (req, res) => {
    const data = validateBody(RegisterSchema, req.body, res);
    if (!data) return;
    const emailLower = data.email.toLowerCase();
    const snap = store.snapshot();
    if (snap.users.some((u) => u.email.toLowerCase() === emailLower)) {
      res.status(409).json({ error: "An account with this email already exists." });
      return;
    }
    const orgId = data.organizationId || snap.organizations[0]?.id || null;
    if (orgId && !snap.organizations.some((o) => o.id === orgId)) {
      res.status(400).json({ error: "Selected organization does not exist." });
      return;
    }
    const { hash, salt } = hashPasswordSync(data.password);
    const newUserId = `USR-${crypto9.randomUUID().slice(0, 10)}`;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const rawVerifyCode = crypto9.randomBytes(4).toString("hex").toUpperCase();
    const verifyHash = crypto9.createHash("sha256").update(rawVerifyCode).digest("hex");
    const safeUser = await store.runTransaction((db) => {
      const user = {
        id: newUserId,
        email: emailLower,
        name: data.name,
        role: data.role,
        // Strictly USER or FINDER via RegisterSchema
        organizationId: orgId,
        phone: data.phone || null,
        userType: data.userType || "Individual",
        profileImageUrl: data.profileImageUrl || null,
        emailVerified: false,
        emailVerificationTokenHash: verifyHash,
        isDemo: false,
        passwordHash: hash,
        passwordSalt: salt,
        createdAt: now
      };
      db.users.push(user);
      if (orgId) {
        db.organizationMembers.push({
          id: `MEM-${crypto9.randomUUID().slice(0, 10)}`,
          organizationId: orgId,
          userId: user.id,
          userName: user.name,
          userEmail: user.email,
          role: user.role,
          joinedAt: now
        });
      }
      return toSafeUser(user);
    });
    const token = signAuthToken(safeUser.id);
    res.status(201).json({
      token,
      user: safeUser,
      emailVerificationRequired: true,
      verificationCodePreview: rawVerifyCode
    });
  });
  router.post("/auth/login", (req, res) => {
    const data = validateBody(LoginSchema, req.body, res);
    if (!data) return;
    const emailLower = data.email.toLowerCase();
    const user = store.snapshot().users.find((u) => u.email.toLowerCase() === emailLower);
    if (!user || user.isDemo) {
      res.status(401).json({ error: "Invalid email or password." });
      return;
    }
    if (!verifyPasswordSync(data.password, user.passwordHash, user.passwordSalt)) {
      res.status(401).json({ error: "Invalid email or password." });
      return;
    }
    const token = signAuthToken(user.id);
    res.json({ token, user: toSafeUser(user) });
  });
  router.post("/auth/verify-email", requireAuth, async (req, res) => {
    const data = validateBody(VerifyEmailSchema, req.body, res);
    if (!data) return;
    const authUser = req.authUser;
    const suppliedHash = crypto9.createHash("sha256").update(data.verificationToken.trim()).digest("hex");
    const updated = await store.runTransaction((db) => {
      const u = db.users.find((x) => x.id === authUser.id);
      if (!u) return null;
      if (u.emailVerified) return toSafeUser(u);
      if (!u.emailVerificationTokenHash) return "NO_TOKEN";
      const a = Buffer.from(suppliedHash, "utf-8");
      const b = Buffer.from(u.emailVerificationTokenHash, "utf-8");
      if (a.length !== b.length || !crypto9.timingSafeEqual(a, b)) {
        return "INVALID";
      }
      u.emailVerified = true;
      u.emailVerificationTokenHash = null;
      return toSafeUser(u);
    });
    if (!updated) {
      res.status(404).json({ error: "Account not found." });
      return;
    }
    if (updated === "NO_TOKEN" || updated === "INVALID") {
      res.status(400).json({ error: "Invalid email verification code." });
      return;
    }
    res.json({ ok: true, user: updated });
  });
  router.post("/auth/resend-verification", requireAuth, async (req, res) => {
    const authUser = req.authUser;
    const rawVerifyCode = crypto9.randomBytes(4).toString("hex").toUpperCase();
    const verifyHash = crypto9.createHash("sha256").update(rawVerifyCode).digest("hex");
    await store.runTransaction((db) => {
      const u = db.users.find((x) => x.id === authUser.id);
      if (u && !u.emailVerified) {
        u.emailVerificationTokenHash = verifyHash;
      }
    });
    res.json({
      ok: true,
      verificationCodePreview: rawVerifyCode,
      message: "New verification code issued for your account."
    });
  });
  router.post("/auth/forgot-password", async (req, res) => {
    const data = validateBody(ForgotPasswordSchema, req.body, res);
    if (!data) return;
    const emailLower = data.email.toLowerCase();
    const rawResetToken = crypto9.randomBytes(6).toString("hex").toUpperCase();
    const tokenHash = crypto9.createHash("sha256").update(rawResetToken).digest("hex");
    const expiresAt = new Date(Date.now() + 15 * 60 * 1e3).toISOString();
    let foundRealUser = false;
    await store.runTransaction((db) => {
      const u = db.users.find((x) => x.email.toLowerCase() === emailLower && !x.isDemo);
      if (u) {
        foundRealUser = true;
        u.passwordResetTokenHash = tokenHash;
        u.passwordResetExpiresAt = expiresAt;
      }
    });
    res.json({
      ok: true,
      message: "If an account matches that email, a password reset code has been issued.",
      ...foundRealUser ? { resetCodePreview: rawResetToken } : {}
    });
  });
  router.post("/auth/reset-password", async (req, res) => {
    const data = validateBody(ResetPasswordSchema, req.body, res);
    if (!data) return;
    const emailLower = data.email.toLowerCase();
    const suppliedHash = crypto9.createHash("sha256").update(data.resetToken.trim()).digest("hex");
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const result = await store.runTransaction((db) => {
      const u = db.users.find((x) => x.email.toLowerCase() === emailLower && !x.isDemo);
      if (!u || !u.passwordResetTokenHash || !u.passwordResetExpiresAt) {
        return "INVALID";
      }
      if (u.passwordResetExpiresAt < nowIso) {
        return "EXPIRED";
      }
      const a = Buffer.from(suppliedHash, "utf-8");
      const b = Buffer.from(u.passwordResetTokenHash, "utf-8");
      if (a.length !== b.length || !crypto9.timingSafeEqual(a, b)) {
        return "INVALID";
      }
      const { hash, salt } = hashPasswordSync(data.newPassword);
      u.passwordHash = hash;
      u.passwordSalt = salt;
      u.passwordResetTokenHash = null;
      u.passwordResetExpiresAt = null;
      return toSafeUser(u);
    });
    if (result === "EXPIRED") {
      res.status(400).json({ error: "Reset code has expired. Request a new one." });
      return;
    }
    if (result === "INVALID") {
      res.status(400).json({ error: "Invalid email or password reset code." });
      return;
    }
    res.json({ ok: true, message: "Password updated cleanly. You may now sign in." });
  });
  router.get("/auth/me", requireAuth, (req, res) => {
    res.json({ user: req.authUser });
  });
  router.get("/profile", requireAuth, (req, res) => {
    res.json({ user: req.authUser });
  });
  router.patch("/profile", requireAuth, async (req, res) => {
    const data = validateBody(UpdateProfileSchema, req.body, res);
    if (!data) return;
    const authUser = req.authUser;
    if (data.organizationId) {
      const exists = store.snapshot().organizations.some((o) => o.id === data.organizationId);
      if (!exists) {
        res.status(400).json({ error: "Selected organization does not exist." });
        return;
      }
    }
    const updated = await store.runTransaction((db) => {
      const u = db.users.find((x) => x.id === authUser.id);
      if (!u) return null;
      if (typeof data.name === "string") u.name = data.name;
      if (data.phone !== void 0) u.phone = data.phone;
      if (data.userType) u.userType = data.userType;
      if (data.organizationId !== void 0) u.organizationId = data.organizationId;
      if (data.profileImageUrl !== void 0) u.profileImageUrl = data.profileImageUrl;
      return toSafeUser(u);
    });
    if (!updated) {
      res.status(404).json({ error: "User profile not found." });
      return;
    }
    await logAudit({
      actor: updated,
      action: "UPDATE_PROFILE",
      targetType: "User",
      targetId: updated.id,
      details: `Updated profile details (${updated.userType})`
    });
    res.json({ user: updated });
  });
  router.get("/profile/activity", requireAuth, (req, res) => {
    const user = req.authUser;
    const db = store.snapshot();
    const lostReports = db.lostItems.filter((l) => l.reporterId === user.id).map((l) => sanitizeLostItem(l, user));
    const foundResponses = db.foundResponses.filter((r) => r.finderId === user.id);
    const recoverySessions = db.recoveryRooms.filter(
      (r) => r.ownerUserId === user.id || r.finderUserId === user.id
    );
    const notifications = db.notifications.filter((n) => n.userId === user.id);
    const recoveryHistory = db.recoveryRecords.filter((rec) => {
      const room = db.recoveryRooms.find((rm) => rm.id === rec.recoveryRoomId);
      return rec.ownerUserId === user.id || room?.finderUserId === user.id;
    });
    const feedback = db.feedback.filter((f) => f.authorUserId === user.id);
    res.json({
      lostReports,
      foundResponses,
      recoverySessions,
      notifications,
      recoveryHistory,
      feedback
    });
  });
  router.post("/demo/session", (req, res) => {
    const data = validateBody(DemoSessionSchema, req.body, res);
    if (!data) return;
    const demoUser = store.snapshot().users.find((u) => u.isDemo && u.role === data.role);
    if (!demoUser) {
      res.status(404).json({ error: "Demo user profile unavailable." });
      return;
    }
    const token = signAuthToken(demoUser.id);
    res.json({ token, user: toSafeUser(demoUser), isDemo: true });
  });
  router.post("/demo/reset", requireAuth, async (req, res) => {
    const seedFull = Boolean(req.body?.seedFullScenario);
    await store.runTransaction(() => {
      store.resetDemoScenario(seedFull);
    });
    res.json({
      ok: true,
      seedFullScenario: seedFull,
      message: seedFull ? "Demo scenario seeded with University Library HP Laptop & Canteen match." : "Demo scenario reset to clean baseline."
    });
  });
  router.post("/uploads", requireAuth, async (req, res) => {
    const data = validateBody(UploadImageSchema, req.body, res);
    if (!data) return;
    try {
      const saved = saveValidatedImageUpload(data);
      res.status(201).json(saved);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Upload rejected." });
    }
  });
  router.get("/uploads/:filename", (req, res) => {
    const file = resolveSafeUploadedFile(req.params.filename);
    if (!file) {
      res.status(404).json({ error: "Image not found." });
      return;
    }
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Type", file.mimeType);
    res.sendFile(file.path);
  });
  router.post("/vision/analyze-preview", requireAuth, async (req, res) => {
    const data = validateBody(VisionPreviewSchema, req.body, res);
    if (!data) return;
    try {
      const analysis = await analyzePreviewImagesWithGemini({
        imageUrls: data.imageUrls,
        hintName: data.hintName,
        category: data.category,
        notes: data.notes
      });
      res.json({ analysis });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Unable to analyze item photos."
      });
    }
  });
  router.get("/organizations", (_req, res) => {
    res.json({ organizations: store.snapshot().organizations });
  });
  router.post(
    "/organizations",
    requireAuth,
    requireRole("PLATFORM_ADMIN" /* PLATFORM_ADMIN */),
    async (req, res) => {
      const data = validateBody(CreateOrganizationSchema, req.body, res);
      if (!data) return;
      const org = {
        id: `org-${crypto9.randomUUID().slice(0, 8)}`,
        name: data.name,
        type: data.type,
        city: data.city,
        crossOrgSearchAuthorized: data.crossOrgSearchAuthorized,
        authorizedPartnerOrgIds: [],
        locations: [],
        isDemo: false,
        createdAt: (/* @__PURE__ */ new Date()).toISOString()
      };
      await store.runTransaction((db) => {
        db.organizations.push(org);
      });
      await logAudit({
        actor: req.authUser,
        action: "CREATE_ORGANIZATION",
        targetType: "Organization",
        targetId: org.id,
        details: `Created organization ${org.name} (${org.type})`
      });
      res.status(201).json({ organization: org });
    }
  );
  router.patch(
    "/organizations/:id",
    requireAuth,
    requireRole("ORG_ADMIN" /* ORG_ADMIN */, "PLATFORM_ADMIN" /* PLATFORM_ADMIN */),
    async (req, res) => {
      const data = validateBody(UpdateOrganizationSchema, req.body, res);
      if (!data) return;
      const orgId = String(req.params.id);
      if (!canAccessOrganization(req.authUser, orgId)) {
        res.status(403).json({ error: "Forbidden for this organization." });
        return;
      }
      const updated = await store.runTransaction((db) => {
        const org = db.organizations.find((o) => o.id === orgId);
        if (!org) return null;
        if (typeof data.crossOrgSearchAuthorized === "boolean") {
          org.crossOrgSearchAuthorized = data.crossOrgSearchAuthorized;
        }
        if (data.authorizedPartnerOrgIds) {
          org.authorizedPartnerOrgIds = data.authorizedPartnerOrgIds;
        }
        return org;
      });
      if (!updated) {
        res.status(404).json({ error: "Organization not found." });
        return;
      }
      await logAudit({
        actor: req.authUser,
        action: "UPDATE_ORGANIZATION_POLICY",
        targetType: "Organization",
        targetId: updated.id,
        details: `Cross-org search: ${updated.crossOrgSearchAuthorized}`
      });
      res.json({ organization: updated });
    }
  );
  router.get(
    "/organizations/:id/members",
    requireAuth,
    requireRole("ORG_ADMIN" /* ORG_ADMIN */, "PLATFORM_ADMIN" /* PLATFORM_ADMIN */),
    (req, res) => {
      const orgId = String(req.params.id);
      if (!canAccessOrganization(req.authUser, orgId)) {
        res.status(403).json({ error: "Forbidden for this organization." });
        return;
      }
      const members = store.snapshot().organizationMembers.filter((m) => m.organizationId === orgId);
      res.json({ members });
    }
  );
  router.post(
    "/organizations/:id/members",
    requireAuth,
    requireRole("ORG_ADMIN" /* ORG_ADMIN */, "PLATFORM_ADMIN" /* PLATFORM_ADMIN */),
    async (req, res) => {
      const data = validateBody(AddOrgMemberSchema, req.body, res);
      if (!data) return;
      const orgId = String(req.params.id);
      if (!canAccessOrganization(req.authUser, orgId)) {
        res.status(403).json({ error: "Forbidden for this organization." });
        return;
      }
      const snap = store.snapshot();
      const targetUser = snap.users.find((u) => u.email.toLowerCase() === data.email.toLowerCase());
      if (!targetUser) {
        res.status(404).json({ error: "User with that email was not found." });
        return;
      }
      const member = await store.runTransaction((db) => {
        const u = db.users.find((x) => x.id === targetUser.id);
        if (u.role !== "PLATFORM_ADMIN" /* PLATFORM_ADMIN */) {
          u.role = data.role;
        }
        u.organizationId = orgId;
        const existingMem = db.organizationMembers.find(
          (m) => m.organizationId === orgId && m.userId === u.id
        );
        if (existingMem) {
          existingMem.role = data.role;
          return existingMem;
        }
        const created = {
          id: `MEM-${crypto9.randomUUID().slice(0, 10)}`,
          organizationId: orgId,
          userId: u.id,
          userName: u.name,
          userEmail: u.email,
          role: data.role,
          joinedAt: (/* @__PURE__ */ new Date()).toISOString()
        };
        db.organizationMembers.push(created);
        return created;
      });
      await logAudit({
        actor: req.authUser,
        action: "ASSIGN_ORG_MEMBER",
        targetType: "OrganizationMember",
        targetId: member.id,
        details: `Assigned ${member.userEmail} as ${member.role}`
      });
      res.status(201).json({ member });
    }
  );
  router.get("/lost-items", requireAuth, (req, res) => {
    const q = validateBody(PaginationSchema, req.query, res);
    if (!q) return;
    const viewer = req.authUser;
    const snap = store.snapshot();
    let items = snap.lostItems.filter(
      (item) => viewer.role === "PLATFORM_ADMIN" /* PLATFORM_ADMIN */ || item.reporterId === viewer.id || canAccessOrganization(viewer, item.organizationId)
    );
    if (q.organizationId) items = items.filter((i) => i.organizationId === q.organizationId);
    if (q.category) items = items.filter((i) => i.category === q.category);
    if (q.search) {
      const s = q.search.toLowerCase();
      items = items.filter(
        (i) => i.itemName.toLowerCase().includes(s) || i.description.toLowerCase().includes(s) || i.location.toLowerCase().includes(s)
      );
    }
    const paged = paginate(items, q.page, q.limit);
    res.json({
      items: paged.items.map((item) => sanitizeLostItem(item, viewer)),
      pagination: paged.pagination
    });
  });
  router.post("/lost-items", requireAuth, async (req, res) => {
    const data = validateBody(CreateLostItemSchema, req.body, res);
    if (!data) return;
    const user = req.authUser;
    const resolvedOrgId = data.organizationId || user.organizationId || store.snapshot().organizations[0]?.id;
    const org = store.snapshot().organizations.find((o) => o.id === resolvedOrgId);
    if (!org) {
      res.status(400).json({ error: "Organization does not exist." });
      return;
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const id = `LOST-${crypto9.randomUUID().slice(0, 6).toUpperCase()}`;
    await store.runTransaction((db) => {
      db.lostItems.unshift({
        id,
        reporterId: user.id,
        reporterName: user.name,
        organizationId: org.id,
        organizationName: org.name,
        itemName: data.itemName,
        category: data.category,
        brand: data.brand || "Unknown",
        model: data.model || void 0,
        color: data.color,
        shape: data.shape,
        distinguishingFeatures: data.distinguishingFeatures,
        additionalInfo: data.additionalInfo || void 0,
        description: data.description,
        dateLost: data.dateLost,
        approximateTime: data.approximateTime,
        location: data.location,
        coordinates: data.coordinates || null,
        imageUrls: data.imageUrls,
        privateImageUrls: data.privateImageUrls,
        visionAnalysis: null,
        status: "Active",
        privateIdentifyingCharacteristics: data.privateIdentifyingCharacteristics,
        isDemo: Boolean(data.isDemo || user.isDemo),
        createdAt: now,
        updatedAt: now
      });
    });
    const orchestration = await orchestrateLostReport(id);
    const saved = store.snapshot().lostItems.find((i) => i.id === id);
    await logAudit({
      actor: user,
      action: "CREATE_LOST_ITEM",
      targetType: "LostItem",
      targetId: id,
      details: `Reported lost ${data.itemName} at ${data.location}`
    });
    res.status(201).json({
      item: sanitizeLostItem(saved, user),
      matchesFound: orchestration.matches.length,
      investigations: orchestration.investigations
    });
  });
  router.get("/found-items", requireAuth, (req, res) => {
    const q = validateBody(PaginationSchema, req.query, res);
    if (!q) return;
    const viewer = req.authUser;
    const snap = store.snapshot();
    let items = snap.foundItems.filter(
      (item) => viewer.role === "PLATFORM_ADMIN" /* PLATFORM_ADMIN */ || item.finderId === viewer.id || canAccessOrganization(viewer, item.organizationId)
    );
    if (q.organizationId) items = items.filter((i) => i.organizationId === q.organizationId);
    if (q.category) items = items.filter((i) => i.category === q.category);
    if (q.search) {
      const s = q.search.toLowerCase();
      items = items.filter(
        (i) => i.itemName.toLowerCase().includes(s) || i.publicDescription.toLowerCase().includes(s) || i.foundLocation.toLowerCase().includes(s)
      );
    }
    const paged = paginate(items, q.page, q.limit);
    res.json({
      items: paged.items.map((item) => sanitizeFoundItem(item, viewer)),
      pagination: paged.pagination
    });
  });
  router.post("/found-items", requireAuth, async (req, res) => {
    const data = validateBody(CreateFoundItemSchema, req.body, res);
    if (!data) return;
    const user = req.authUser;
    const org = store.snapshot().organizations.find((o) => o.id === data.organizationId);
    if (!org) {
      res.status(400).json({ error: "Organization does not exist." });
      return;
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const id = `FOUND-${crypto9.randomUUID().slice(0, 6).toUpperCase()}`;
    await store.runTransaction((db) => {
      db.foundItems.unshift({
        id,
        finderId: user.id,
        organizationId: org.id,
        organizationName: org.name,
        itemName: data.itemName,
        category: data.category,
        brand: data.brand || "Unknown",
        color: data.color,
        shape: data.shape,
        publicDescription: data.publicDescription,
        foundLocation: data.foundLocation,
        dateFound: data.dateFound,
        approximateTime: data.approximateTime,
        coordinates: data.coordinates || null,
        imageUrls: data.imageUrls,
        custodyLocation: data.custodyLocation,
        visionAnalysis: null,
        status: "Available",
        privateDistinguishingCharacteristics: data.privateDistinguishingCharacteristics,
        isDemo: Boolean(data.isDemo || user.isDemo),
        createdAt: now,
        updatedAt: now
      });
    });
    const orchestration = await orchestrateFoundReport(id);
    const saved = store.snapshot().foundItems.find((i) => i.id === id);
    await logAudit({
      actor: user,
      action: "CREATE_FOUND_ITEM",
      targetType: "FoundItem",
      targetId: id,
      details: `Reported found ${data.itemName} at ${data.foundLocation}`
    });
    res.status(201).json({
      item: sanitizeFoundItem(saved, user),
      matchesFound: orchestration.matches.length,
      investigations: orchestration.investigations
    });
  });
  router.get("/matches", requireAuth, (req, res) => {
    const viewer = req.authUser;
    const snap = store.snapshot();
    const matches = snap.matchCandidates.filter(
      (m) => viewer.role === "PLATFORM_ADMIN" /* PLATFORM_ADMIN */ || canAccessOrganization(viewer, m.organizationId)
    );
    const enriched = matches.map((m) => {
      const lost = snap.lostItems.find((l) => l.id === m.lostItemId);
      const found = snap.foundItems.find((f) => f.id === m.foundItemId);
      const inv = snap.investigations.find((i) => i.matchCandidateId === m.id);
      return {
        ...m,
        investigationId: inv?.id || null,
        investigationStatus: inv?.status || null,
        lostItem: lost ? sanitizeLostItem(lost, viewer) : null,
        foundItem: found ? sanitizeFoundItem(found, viewer) : null
      };
    });
    res.json({ matches: enriched });
  });
  router.post("/matches/:id/reject", requireAuth, async (req, res) => {
    const viewer = req.authUser;
    const matchId = String(req.params.id);
    const updated = await store.runTransaction((db) => {
      const m = db.matchCandidates.find((x) => x.id === matchId);
      if (!m) return null;
      const lost = db.lostItems.find((l) => l.id === m.lostItemId);
      const allowed = viewer.role === "PLATFORM_ADMIN" /* PLATFORM_ADMIN */ || viewer.role === "ORG_ADMIN" /* ORG_ADMIN */ || lost?.reporterId === viewer.id;
      if (!allowed) return "FORBIDDEN";
      m.status = "Rejected";
      const inv = db.investigations.find((i) => i.matchCandidateId === m.id);
      if (inv) {
        inv.status = "Closed" /* CLOSED */;
        inv.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
      }
      return m;
    });
    if (updated === null) {
      res.status(404).json({ error: "Match candidate not found." });
      return;
    }
    if (updated === "FORBIDDEN") {
      res.status(403).json({ error: "Forbidden: cannot reject this match." });
      return;
    }
    res.json({ match: updated });
  });
  router.post("/matches/:id/flag", requireAuth, async (req, res) => {
    const viewer = req.authUser;
    const matchId = String(req.params.id);
    const updated = await store.runTransaction((db) => {
      const m = db.matchCandidates.find((x) => x.id === matchId);
      if (!m) return null;
      if (!canAccessOrganization(viewer, m.organizationId)) return "FORBIDDEN";
      m.status = "Flagged";
      return m;
    });
    if (updated === null) {
      res.status(404).json({ error: "Match candidate not found." });
      return;
    }
    if (updated === "FORBIDDEN") {
      res.status(403).json({ error: "Forbidden." });
      return;
    }
    await logAudit({
      actor: viewer,
      action: "FLAG_SUSPICIOUS_MATCH",
      targetType: "MatchCandidate",
      targetId: matchId,
      details: "Match flagged for administrator review"
    });
    res.json({ match: updated });
  });
  router.get("/investigations", requireAuth, (req, res) => {
    const viewer = req.authUser;
    const snap = store.snapshot();
    const list = snap.investigations.filter(
      (i) => viewer.role === "PLATFORM_ADMIN" /* PLATFORM_ADMIN */ || canAccessOrganization(viewer, i.organizationId)
    );
    res.json({ investigations: list });
  });
  router.get("/investigations/:id", requireAuth, (req, res) => {
    const viewer = req.authUser;
    const snap = store.snapshot();
    const inv = snap.investigations.find((i) => i.id === req.params.id);
    if (!inv) {
      res.status(404).json({ error: "Investigation not found." });
      return;
    }
    if (!canAccessOrganization(viewer, inv.organizationId)) {
      res.status(403).json({ error: "Forbidden for this organization." });
      return;
    }
    const lost = snap.lostItems.find((l) => l.id === inv.lostItemId);
    const found = snap.foundItems.find((f) => f.id === inv.foundItemId);
    const match = snap.matchCandidates.find((m) => m.id === inv.matchCandidateId);
    const verification = snap.verificationSessions.find((v) => v.investigationId === inv.id) || null;
    const recovery = snap.recoveryRequests.find((r) => r.investigationId === inv.id) || null;
    const executions = snap.agentExecutions.filter(
      (e) => e.investigationId === inv.id || e.reportId === inv.lostItemId || e.reportId === inv.foundItemId
    );
    const messages = snap.agentMessages.filter(
      (m) => m.investigationId === inv.id || m.reportId === inv.lostItemId || m.reportId === inv.foundItemId
    );
    res.json({
      investigation: inv,
      match,
      lostItem: lost ? sanitizeLostItem(lost, viewer) : null,
      foundItem: found ? sanitizeFoundItem(found, viewer) : null,
      verification,
      recovery,
      executions,
      messages
    });
  });
  router.get("/agents/telemetry", requireAuth, (req, res) => {
    const viewer = req.authUser;
    const snap = store.snapshot();
    if (viewer.role === "PLATFORM_ADMIN" /* PLATFORM_ADMIN */) {
      res.json({
        geminiConfigured: isGeminiConfigured(),
        executions: snap.agentExecutions.slice(0, 50),
        messages: snap.agentMessages.slice(0, 60)
      });
      return;
    }
    const allowedIds = /* @__PURE__ */ new Set([
      ...snap.lostItems.filter((l) => l.reporterId === viewer.id || canAccessOrganization(viewer, l.organizationId)).map((l) => l.id),
      ...snap.foundItems.filter((f) => f.finderId === viewer.id || canAccessOrganization(viewer, f.organizationId)).map((f) => f.id),
      ...snap.investigations.filter((i) => canAccessOrganization(viewer, i.organizationId)).map((i) => i.id)
    ]);
    const executions = snap.agentExecutions.filter((e) => allowedIds.has(e.reportId) || e.investigationId && allowedIds.has(e.investigationId)).slice(0, 50);
    const messages = snap.agentMessages.filter((m) => allowedIds.has(m.reportId) || m.investigationId && allowedIds.has(m.investigationId)).slice(0, 60);
    res.json({
      geminiConfigured: isGeminiConfigured(),
      executions,
      messages
    });
  });
  router.post("/verifications/request", requireAuth, async (req, res) => {
    const data = validateBody(RequestVerificationSchema, req.body, res);
    if (!data) return;
    const user = req.authUser;
    const match = store.snapshot().matchCandidates.find((m) => m.id === data.matchCandidateId);
    if (!match) {
      res.status(404).json({ error: "Match candidate not found." });
      return;
    }
    if (!canAccessOrganization(user, match.organizationId)) {
      res.status(403).json({ error: "Forbidden for this organization." });
      return;
    }
    const session = await startVerificationSession({
      matchCandidateId: match.id,
      claimantUserId: user.id
    });
    res.status(201).json({ session });
  });
  router.get("/verifications", requireAuth, (req, res) => {
    const user = req.authUser;
    const snap = store.snapshot();
    const sessions = snap.verificationSessions.filter((s) => {
      if (user.role === "PLATFORM_ADMIN" /* PLATFORM_ADMIN */) return true;
      if (user.role === "ORG_ADMIN" /* ORG_ADMIN */ && s.organizationId === user.organizationId) return true;
      return s.claimantUserId === user.id;
    });
    res.json({ sessions });
  });
  router.get("/verifications/:id", requireAuth, (req, res) => {
    const user = req.authUser;
    const session = store.snapshot().verificationSessions.find((s) => s.id === req.params.id);
    if (!session) {
      res.status(404).json({ error: "Verification session not found." });
      return;
    }
    const allowed = user.role === "PLATFORM_ADMIN" /* PLATFORM_ADMIN */ || user.role === "ORG_ADMIN" /* ORG_ADMIN */ && session.organizationId === user.organizationId || session.claimantUserId === user.id;
    if (!allowed) {
      res.status(403).json({ error: "Forbidden: cannot access this verification session." });
      return;
    }
    res.json({ session });
  });
  router.post("/verifications/:id/submit", requireAuth, async (req, res) => {
    const data = validateBody(SubmitVerificationAnswersSchema, req.body, res);
    if (!data) return;
    try {
      const updated = await submitClaimantVerificationAnswers({
        sessionId: String(req.params.id),
        claimantUserId: req.authUser.id,
        answers: data.answers
      });
      res.json({ session: updated });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Unable to submit answers.";
      const status = msg.startsWith("Forbidden") ? 403 : msg.includes("not found") ? 404 : 400;
      res.status(status).json({ error: msg });
    }
  });
  router.post(
    "/verifications/:id/review",
    requireAuth,
    requireRole("ORG_ADMIN" /* ORG_ADMIN */, "PLATFORM_ADMIN" /* PLATFORM_ADMIN */),
    async (req, res) => {
      const data = validateBody(AdminVerificationDecisionSchema, req.body, res);
      if (!data) return;
      const admin = req.authUser;
      const sessionId = String(req.params.id);
      const snap = store.snapshot();
      const existing = snap.verificationSessions.find((s) => s.id === sessionId);
      if (!existing) {
        res.status(404).json({ error: "Verification session not found." });
        return;
      }
      if (admin.role === "ORG_ADMIN" /* ORG_ADMIN */ && existing.organizationId !== admin.organizationId) {
        res.status(403).json({ error: "Forbidden: cannot review verification outside your organization." });
        return;
      }
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const updated = await store.runTransaction((db) => {
        const s = db.verificationSessions.find((x) => x.id === sessionId);
        s.status = data.decision;
        s.reviewedByAdminId = admin.id;
        s.reviewNotes = data.reviewNotes;
        s.updatedAt = now;
        const inv = db.investigations.find((i) => i.id === s.investigationId);
        const rec = db.recoveryRequests.find((r) => r.verificationSessionId === s.id);
        const match = db.matchCandidates.find((m) => m.id === s.matchCandidateId);
        if (data.decision === "APPROVED" /* APPROVED */) {
          if (inv) {
            inv.status = "Handover Scheduled" /* HANDOVER_SCHEDULED */;
            inv.updatedAt = now;
          }
          if (match) match.status = "Verified";
          if (rec) {
            rec.stage = "HUMAN_REVIEW" /* HUMAN_REVIEW */;
            rec.updatedAt = now;
          }
          const linkedRoom = db.recoveryRooms.find(
            (rm) => rm.id === s.recoveryRoomId || rm.investigationId === s.investigationId
          );
          if (linkedRoom) {
            linkedRoom.status = "VERIFICATION_APPROVED" /* VERIFICATION_APPROVED */;
            if (!linkedRoom.sessionApproved) {
              linkedRoom.sessionApproved = true;
              linkedRoom.sessionApprovedAt = now;
              linkedRoom.sessionApprovedByAdminId = admin.id;
              db.notifications.unshift({
                id: `NOTIF-${crypto9.randomUUID().slice(0, 10)}`,
                userId: linkedRoom.ownerUserId,
                organizationId: linkedRoom.organizationId,
                type: "RECOVERY_ROOM_CREATED",
                title: `Your Recovery Session is ready (${linkedRoom.id})`,
                message: "Your report has passed the initial verification stage. Your Recovery Session is ready. You can now communicate with the person who found your item.",
                relatedId: linkedRoom.id,
                recoveryRoomId: linkedRoom.id,
                read: false,
                isDemo: linkedRoom.isDemo,
                createdAt: now
              });
              db.notifications.unshift({
                id: `NOTIF-${crypto9.randomUUID().slice(0, 10)}`,
                userId: linkedRoom.finderUserId,
                organizationId: linkedRoom.organizationId,
                type: "RECOVERY_ROOM_CREATED",
                title: `Your Recovery Session is ready (${linkedRoom.id})`,
                message: "The item you reported may belong to another user. Initial verification is complete. Your Recovery Session is ready.",
                relatedId: linkedRoom.id,
                recoveryRoomId: linkedRoom.id,
                read: false,
                isDemo: linkedRoom.isDemo,
                createdAt: now
              });
            }
            linkedRoom.updatedAt = now;
          }
        } else if (data.decision === "REJECTED" /* REJECTED */) {
          if (inv) {
            inv.status = "Closed" /* CLOSED */;
            inv.updatedAt = now;
          }
          if (match) match.status = "Rejected";
        }
        db.notifications.unshift({
          id: `NOTIF-${crypto9.randomUUID().slice(0, 10)}`,
          userId: s.claimantUserId,
          organizationId: s.organizationId,
          type: "VERIFICATION_RESULT",
          title: `Verification ${data.decision.replace(/_/g, " ")}`,
          message: `Administrator review for ${s.investigationId}: ${data.reviewNotes}`,
          relatedId: s.id,
          recoveryRoomId: s.recoveryRoomId || null,
          read: false,
          isDemo: s.isDemo,
          createdAt: now
        });
        return s;
      });
      await logAudit({
        actor: admin,
        action: "REVIEW_VERIFICATION",
        targetType: "VerificationSession",
        targetId: sessionId,
        details: `Admin decision: ${data.decision}`
      });
      res.json({ session: updated });
    }
  );
  router.get("/recoveries", requireAuth, (req, res) => {
    const user = req.authUser;
    const snap = store.snapshot();
    const requests = snap.recoveryRequests.filter((r) => {
      if (user.role === "PLATFORM_ADMIN" /* PLATFORM_ADMIN */) return true;
      if (user.role === "ORG_ADMIN" /* ORG_ADMIN */ && r.organizationId === user.organizationId) return true;
      return r.claimantUserId === user.id;
    });
    const records = snap.recoveryRecords.filter((r) => {
      if (user.role === "PLATFORM_ADMIN" /* PLATFORM_ADMIN */) return true;
      if (user.role === "ORG_ADMIN" /* ORG_ADMIN */ && r.organizationId === user.organizationId) return true;
      return r.ownerUserId === user.id;
    });
    res.json({ requests, records });
  });
  router.post(
    "/recoveries/:id/schedule-handover",
    requireAuth,
    requireRole("ORG_ADMIN" /* ORG_ADMIN */, "PLATFORM_ADMIN" /* PLATFORM_ADMIN */),
    async (req, res) => {
      const data = validateBody(ScheduleHandoverSchema, req.body, res);
      if (!data) return;
      const admin = req.authUser;
      const recId = String(req.params.id);
      const snap = store.snapshot();
      const existing = snap.recoveryRequests.find((r) => r.id === recId);
      if (!existing) {
        res.status(404).json({ error: "Recovery request not found." });
        return;
      }
      if (admin.role === "ORG_ADMIN" /* ORG_ADMIN */ && existing.organizationId !== admin.organizationId) {
        res.status(403).json({ error: "Forbidden for this organization." });
        return;
      }
      const ver = snap.verificationSessions.find((v) => v.id === existing.verificationSessionId);
      if (!ver || ver.status !== "APPROVED" /* APPROVED */) {
        res.status(400).json({ error: "Ownership verification must be APPROVED before scheduling handover." });
        return;
      }
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const handoverCode = `PIN-${crypto9.randomInt(1e5, 999999)}`;
      const updated = await store.runTransaction((db) => {
        const r = db.recoveryRequests.find((x) => x.id === recId);
        r.stage = "HANDOVER_SCHEDULED" /* HANDOVER_SCHEDULED */;
        r.handoverLocation = data.handoverLocation;
        r.handoverScheduledAt = data.handoverScheduledAt;
        r.handoverCode = handoverCode;
        r.updatedAt = now;
        const inv = db.investigations.find((i) => i.id === r.investigationId);
        if (inv) {
          inv.status = "Handover Scheduled" /* HANDOVER_SCHEDULED */;
          inv.updatedAt = now;
        }
        db.notifications.unshift({
          id: `NOTIF-${crypto9.randomUUID().slice(0, 10)}`,
          userId: r.claimantUserId,
          organizationId: r.organizationId,
          type: "HANDOVER_ARRANGEMENT",
          title: "Handover Scheduled",
          message: `Collect your item at ${data.handoverLocation} on ${data.handoverScheduledAt}. Present pickup code ${handoverCode}.`,
          relatedId: r.id,
          read: false,
          isDemo: r.isDemo,
          createdAt: now
        });
        return r;
      });
      await logAudit({
        actor: admin,
        action: "SCHEDULE_HANDOVER",
        targetType: "RecoveryRequest",
        targetId: recId,
        details: `Scheduled handover at ${data.handoverLocation}`
      });
      res.json({ recoveryRequest: updated });
    }
  );
  router.post(
    "/recoveries/:id/confirm",
    requireAuth,
    requireRole("ORG_ADMIN" /* ORG_ADMIN */, "PLATFORM_ADMIN" /* PLATFORM_ADMIN */),
    async (req, res) => {
      const data = validateBody(ConfirmRecoverySchema, req.body || {}, res);
      if (!data) return;
      const admin = req.authUser;
      const recId = String(req.params.id);
      const snap = store.snapshot();
      const existing = snap.recoveryRequests.find((r) => r.id === recId);
      if (!existing) {
        res.status(404).json({ error: "Recovery request not found." });
        return;
      }
      if (admin.role === "ORG_ADMIN" /* ORG_ADMIN */ && existing.organizationId !== admin.organizationId) {
        res.status(403).json({ error: "Forbidden for this organization." });
        return;
      }
      const ver = snap.verificationSessions.find((v) => v.id === existing.verificationSessionId);
      if (!ver || ver.status !== "APPROVED" /* APPROVED */) {
        res.status(400).json({ error: "Cannot confirm recovery before verification is APPROVED." });
        return;
      }
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const record = {
        id: `RECREC-${crypto9.randomUUID().slice(0, 8).toUpperCase()}`,
        recoveryRequestId: existing.id,
        investigationId: existing.investigationId,
        lostItemId: existing.lostItemId,
        foundItemId: existing.foundItemId,
        organizationId: existing.organizationId,
        ownerUserId: existing.claimantUserId,
        confirmedByAdminId: admin.id,
        recoveredAt: now,
        notes: data.notes,
        isDemo: existing.isDemo
      };
      await store.runTransaction((db) => {
        const r = db.recoveryRequests.find((x) => x.id === recId);
        r.stage = "RECOVERED" /* RECOVERED */;
        r.confirmedByAdminId = admin.id;
        r.updatedAt = now;
        db.recoveryRecords.unshift(record);
        const inv = db.investigations.find((i) => i.id === r.investigationId);
        if (inv) {
          inv.status = "Recovered" /* RECOVERED */;
          inv.updatedAt = now;
        }
        const lost = db.lostItems.find((l) => l.id === r.lostItemId);
        if (lost) lost.status = "Recovered";
        const found = db.foundItems.find((f) => f.id === r.foundItemId);
        if (found) found.status = "Recovered";
        db.notifications.unshift({
          id: `NOTIF-${crypto9.randomUUID().slice(0, 10)}`,
          userId: r.claimantUserId,
          organizationId: r.organizationId,
          type: "RECOVERY_CONFIRMED",
          title: "Item Recovery Confirmed",
          message: `Case ${r.investigationId} has been marked RECOVERED by campus administration.`,
          relatedId: record.id,
          read: false,
          isDemo: r.isDemo,
          createdAt: now
        });
      });
      await logAudit({
        actor: admin,
        action: "CONFIRM_RECOVERY",
        targetType: "RecoveryRecord",
        targetId: record.id,
        details: `Confirmed recovery for investigation ${existing.investigationId}`
      });
      res.json({ recoveryRecord: record });
    }
  );
  router.get("/notifications", requireAuth, (req, res) => {
    const user = req.authUser;
    const list = store.snapshot().notifications.filter((n) => n.userId === user.id);
    res.json({ notifications: list });
  });
  router.post("/notifications/:id/read", requireAuth, async (req, res) => {
    const user = req.authUser;
    const notifId = String(req.params.id);
    const updated = await store.runTransaction((db) => {
      const n = db.notifications.find((x) => x.id === notifId && x.userId === user.id);
      if (!n) return null;
      n.read = true;
      return n;
    });
    if (!updated) {
      res.status(404).json({ error: "Notification not found." });
      return;
    }
    res.json({ notification: updated });
  });
  router.post("/notifications/read-all", requireAuth, async (req, res) => {
    const user = req.authUser;
    await store.runTransaction((db) => {
      for (const n of db.notifications) {
        if (n.userId === user.id) n.read = true;
      }
    });
    res.json({ ok: true });
  });
  router.get("/analytics", requireAuth, (req, res) => {
    const analytics = computeDashboardAnalytics(req.authUser);
    res.json({ analytics });
  });
  router.get(
    "/audit-logs",
    requireAuth,
    requireRole("ORG_ADMIN" /* ORG_ADMIN */, "PLATFORM_ADMIN" /* PLATFORM_ADMIN */),
    (req, res) => {
      const user = req.authUser;
      const logs = user.role === "PLATFORM_ADMIN" /* PLATFORM_ADMIN */ ? store.snapshot().auditLogs.slice(0, 100) : store.snapshot().auditLogs.filter((l) => l.organizationId === user.organizationId).slice(0, 100);
      res.json({ logs });
    }
  );
  const handleCommunityFeed = (defaultListingType) => (req, res) => {
    const q = validateBody(PaginationSchema, req.query, res);
    if (!q) return;
    const db = store.snapshot();
    const viewerCoords = typeof q.lat === "number" && typeof q.lng === "number" ? { lat: q.lat, lng: q.lng } : null;
    const effectiveType = q.listingType || defaultListingType;
    const lostEntries = effectiveType === "FOUND" ? [] : db.lostItems.filter((i) => i.status !== "Archived").map((item) => toCommunityLostFeedItem(item, db, viewerCoords));
    const foundEntries = effectiveType === "LOST" ? [] : db.foundItems.filter((i) => i.status !== "Archived").map((item) => toCommunityFoundFeedItem(item, db, viewerCoords));
    let items = [...lostEntries, ...foundEntries];
    if (q.organizationId) {
      items = items.filter((i) => i.organizationId === q.organizationId);
    }
    if (q.category && q.category !== "All Categories") {
      items = items.filter((i) => i.category === q.category);
    }
    if (q.location) {
      const loc = q.location.toLowerCase();
      items = items.filter(
        (i) => i.location.toLowerCase().includes(loc) || i.organizationName.toLowerCase().includes(loc)
      );
    }
    if (q.search) {
      const s = q.search.toLowerCase();
      items = items.filter(
        (i) => i.itemName.toLowerCase().includes(s) || i.description.toLowerCase().includes(s) || i.location.toLowerCase().includes(s) || i.brand.toLowerCase().includes(s) || i.color.toLowerCase().includes(s) || i.organizationName.toLowerCase().includes(s)
      );
    }
    if (q.sort === "nearby") {
      items.sort((a, b) => {
        const dA = typeof a.distanceKm === "number" ? a.distanceKm : Number.POSITIVE_INFINITY;
        const dB = typeof b.distanceKm === "number" ? b.distanceKm : Number.POSITIVE_INFINITY;
        if (dA !== dB) return dA - dB;
        return b.createdAt.localeCompare(a.createdAt);
      });
    } else if (q.sort === "recently_reported") {
      items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    } else {
      items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }
    const paged = paginate(items, q.page, q.limit);
    res.json({
      items: paged.items,
      pagination: paged.pagination,
      appreciationMessages: db.appreciationMessages.slice(0, 12)
    });
  };
  router.get("/community/lost-feed", handleCommunityFeed("LOST"));
  router.get("/community/feed", handleCommunityFeed("ALL"));
  router.get("/lost-items/:id/public", (req, res) => {
    const db = store.snapshot();
    const lost = db.lostItems.find((i) => i.id === req.params.id);
    if (!lost) {
      res.status(404).json({ error: "Lost item report not found." });
      return;
    }
    const feedItem = toCommunityLostFeedItem(lost, db);
    const publicResponses = db.foundResponses.filter((r) => r.lostItemId === lost.id).map((r) => ({
      id: r.id,
      finderDisplayName: r.finderDisplayName,
      foundLocation: r.foundLocation,
      dateFound: r.dateFound,
      approximateTime: r.approximateTime,
      itemCondition: r.itemCondition || "Good",
      observations: r.observations,
      imageUrls: r.imageUrls,
      status: r.status,
      createdAt: r.createdAt
    }));
    res.json({ item: feedItem, responses: publicResponses });
  });
  router.post("/lost-items/:id/found-responses", requireAuth, async (req, res) => {
    const data = validateBody(CreateFoundResponseSchema, req.body, res);
    if (!data) return;
    try {
      const result = await submitFoundResponseAndOrchestrate({
        lostItemId: String(req.params.id),
        finder: req.authUser,
        foundLocation: data.foundLocation,
        dateFound: data.dateFound,
        approximateTime: data.approximateTime,
        coordinates: data.coordinates || null,
        itemCondition: data.itemCondition,
        observations: data.observations,
        supportingNotes: data.supportingNotes,
        initialMessage: data.initialMessage,
        imageUrls: data.imageUrls,
        brandObserved: data.brandObserved,
        colorObserved: data.colorObserved,
        custodyLocation: data.custodyLocation
      });
      await logAudit({
        actor: req.authUser,
        action: "SUBMIT_FOUND_RESPONSE",
        targetType: "RecoveryRoom",
        targetId: result.recoveryRoom.id,
        details: `Created FoundResponse ${result.foundResponse.id} -> Room ${result.recoveryRoom.id} (${result.match.weightedScore}%)`
      });
      res.status(201).json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Unable to submit found item response.";
      const status = msg.startsWith("Forbidden") ? 403 : msg.includes("not found") ? 404 : 400;
      res.status(status).json({ error: msg });
    }
  });
  router.get("/dashboard/summary", requireAuth, (req, res) => {
    res.json({ summary: computeUserDashboardSummary(req.authUser) });
  });
  router.get("/recovery-rooms", requireAuth, (req, res) => {
    const user = req.authUser;
    const db = store.snapshot();
    const rooms = db.recoveryRooms.filter((r) => canUserAccessRoom(r, user)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).map((room) => {
      const confirmation = db.recoveryConfirmations.find((c) => c.roomId === room.id) || null;
      const arrangement = db.collectionArrangements.find((a) => a.roomId === room.id) || null;
      const evidenceCount = db.verificationEvidence.filter((e) => e.roomId === room.id).length;
      const unreadCount = db.recoveryMessages.filter(
        (m) => m.roomId === room.id && !m.readByUserIds.includes(user.id)
      ).length;
      const lost = db.lostItems.find((l) => l.id === room.lostItemId);
      return {
        ...room,
        organizationName: lost?.organizationName || room.organizationId,
        confirmation,
        arrangement,
        evidenceCount,
        unreadCount
      };
    });
    res.json({ rooms });
  });
  router.get("/recovery-rooms/:id", requireAuth, async (req, res) => {
    const user = req.authUser;
    const db = store.snapshot();
    const room = db.recoveryRooms.find((r) => r.id === req.params.id);
    if (!room) {
      res.status(404).json({ error: "Recovery room not found." });
      return;
    }
    if (!canUserAccessRoom(room, user)) {
      res.status(403).json({ error: "Forbidden: you do not have access to this private Recovery Room." });
      return;
    }
    if ((user.role === "ORG_ADMIN" /* ORG_ADMIN */ || user.role === "PLATFORM_ADMIN" /* PLATFORM_ADMIN */) && user.id !== room.ownerUserId && user.id !== room.finderUserId) {
      await logAudit({
        actor: user,
        action: "ADMIN_VIEW_RECOVERY_ROOM",
        targetType: "RecoveryRoom",
        targetId: room.id,
        details: `Admin ${user.email} accessed private Recovery Room ${room.id}`
      });
    }
    const lost = db.lostItems.find((l) => l.id === room.lostItemId) || null;
    const found = db.foundItems.find((f) => f.id === room.foundItemId) || null;
    const foundResponse = room.foundResponseId ? db.foundResponses.find((fr) => fr.id === room.foundResponseId) || null : null;
    const match = db.matchCandidates.find((m) => m.id === room.matchCandidateId) || null;
    const investigation = db.investigations.find((i) => i.id === room.investigationId) || null;
    const verificationSession = db.verificationSessions.find(
      (v) => v.recoveryRoomId === room.id || v.investigationId === room.investigationId
    ) || null;
    const attachments = db.recoveryAttachments.filter((a) => a.roomId === room.id);
    const messages = db.recoveryMessages.filter((m) => m.roomId === room.id).map((m) => ({
      ...m,
      attachments: attachments.filter((a) => m.attachmentIds.includes(a.id))
    }));
    const evidence = db.verificationEvidence.filter((e) => e.roomId === room.id);
    const videoSessions = db.videoCallSessions.filter((v) => v.roomId === room.id);
    const timeline = db.recoveryTimeline.filter((t) => t.roomId === room.id);
    const arrangement = db.collectionArrangements.find((c) => c.roomId === room.id) || null;
    const confirmation = db.recoveryConfirmations.find((c) => c.roomId === room.id) || null;
    const feedback = db.feedback.filter((f) => f.roomId === room.id);
    res.json({
      room,
      lostItem: lost ? sanitizeLostItem(lost, user) : null,
      foundItem: found ? sanitizeFoundItem(found, user) : null,
      foundResponse,
      match,
      investigation,
      verificationSession,
      attachments,
      messages,
      evidence,
      videoSessions,
      timeline,
      arrangement,
      confirmation,
      feedback,
      onlineUserIds: realtimeBus.getOnlineUserIds(room.id)
    });
  });
  router.get("/recovery-rooms/:id/stream", requireAuth, (req, res) => {
    const user = req.authUser;
    const room = store.snapshot().recoveryRooms.find((r) => r.id === req.params.id);
    if (!room) {
      res.status(404).json({ error: "Recovery room not found." });
      return;
    }
    if (!canUserAccessRoom(room, user)) {
      res.status(403).json({ error: "Forbidden: cannot subscribe to this Recovery Room." });
      return;
    }
    const unsubscribe = realtimeBus.subscribe(room.id, user.id, res);
    req.on("close", () => {
      unsubscribe();
    });
  });
  router.post("/recovery-rooms/:id/typing", requireAuth, (req, res) => {
    const data = validateBody(TypingSignalSchema, req.body, res);
    if (!data) return;
    const user = req.authUser;
    const room = store.snapshot().recoveryRooms.find((r) => r.id === req.params.id);
    if (!room) {
      res.status(404).json({ error: "Recovery room not found." });
      return;
    }
    if (!canUserAccessRoom(room, user)) {
      res.status(403).json({ error: "Forbidden: cannot send typing updates to this Recovery Room." });
      return;
    }
    realtimeBus.emit(room.id, "typing:update", {
      userId: user.id,
      displayName: user.name,
      isTyping: data.isTyping
    });
    res.json({ ok: true });
  });
  router.post("/recovery-rooms/:id/messages", requireAuth, async (req, res) => {
    const data = validateBody(SendRecoveryMessageSchema, req.body, res);
    if (!data) return;
    try {
      const message = await sendRoomMessage({
        roomId: String(req.params.id),
        sender: req.authUser,
        messageType: data.messageType,
        body: data.body,
        attachmentIds: data.attachmentIds
      });
      res.status(201).json({ message });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Unable to send message.";
      const status = msg.startsWith("Forbidden") ? 403 : msg.includes("not found") ? 404 : 400;
      res.status(status).json({ error: msg });
    }
  });
  router.post("/recovery-rooms/:id/messages/read", requireAuth, async (req, res) => {
    try {
      const readIds = await markRoomMessagesRead(String(req.params.id), req.authUser);
      res.json({ readIds });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Unable to mark read.";
      const status = msg.startsWith("Forbidden") ? 403 : msg.includes("not found") ? 404 : 400;
      res.status(status).json({ error: msg });
    }
  });
  router.post("/recovery-rooms/:id/attachments", requireAuth, async (req, res) => {
    const data = validateBody(UploadRecoveryAttachmentSchema, req.body, res);
    if (!data) return;
    try {
      const attachment = await uploadRoomAttachment({
        roomId: String(req.params.id),
        uploader: req.authUser,
        fileName: data.fileName,
        mimeType: data.mimeType,
        visibilityScope: data.visibilityScope,
        dataBase64: data.dataBase64
      });
      res.status(201).json({ attachment });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Unable to upload attachment.";
      const status = msg.startsWith("Forbidden") ? 403 : msg.includes("not found") ? 404 : 400;
      res.status(status).json({ error: msg });
    }
  });
  router.get("/recovery-rooms/:id/attachments/:attId/file", requireAuth, (req, res) => {
    const user = req.authUser;
    const db = store.snapshot();
    const room = db.recoveryRooms.find((r) => r.id === req.params.id);
    if (!room) {
      res.status(404).json({ error: "Recovery room not found." });
      return;
    }
    if (!canUserAccessRoom(room, user)) {
      res.status(403).json({ error: "Forbidden: unauthorized attachment access." });
      return;
    }
    const att = db.recoveryAttachments.find(
      (a) => a.id === req.params.attId && a.roomId === room.id
    );
    if (!att) {
      res.status(404).json({ error: "Attachment not found." });
      return;
    }
    const file = resolveSafeRoomAttachmentFile(att.id, att.mimeType);
    if (!file) {
      res.status(404).json({ error: "Attachment binary not found." });
      return;
    }
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Type", file.mimeType);
    res.sendFile(file.path);
  });
  router.post("/recovery-rooms/:id/evidence", requireAuth, async (req, res) => {
    const data = validateBody(SubmitVerificationEvidenceSchema, req.body, res);
    if (!data) return;
    try {
      const result = await submitRoomEvidence({
        roomId: String(req.params.id),
        submitter: req.authUser,
        evidenceType: data.evidenceType,
        description: data.description,
        attachmentId: data.attachmentId || null
      });
      await logAudit({
        actor: req.authUser,
        action: "SUBMIT_VERIFICATION_EVIDENCE",
        targetType: "VerificationEvidence",
        targetId: result.evidence.id,
        details: `Room ${result.room.id}: ${data.evidenceType} (${result.evidence.aiConsistencyScore}/100)`
      });
      res.status(201).json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Unable to submit evidence.";
      const status = msg.startsWith("Forbidden") ? 403 : msg.includes("not found") ? 404 : 400;
      res.status(status).json({ error: msg });
    }
  });
  router.post(
    "/recovery-rooms/:id/evidence/:evId/review",
    requireAuth,
    requireRole("ORG_ADMIN" /* ORG_ADMIN */, "PLATFORM_ADMIN" /* PLATFORM_ADMIN */),
    async (req, res) => {
      const data = validateBody(ReviewEvidenceSchema, req.body, res);
      if (!data) return;
      try {
        const result = await reviewRoomEvidence({
          roomId: String(req.params.id),
          evidenceId: String(req.params.evId),
          reviewer: req.authUser,
          decision: data.decision,
          reviewNotes: data.reviewNotes
        });
        await logAudit({
          actor: req.authUser,
          action: "REVIEW_VERIFICATION_EVIDENCE",
          targetType: "VerificationEvidence",
          targetId: result.evidence.id,
          details: `Room ${result.room.id}: ${data.decision}`
        });
        res.json(result);
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Unable to review evidence.";
        const status = msg.startsWith("Forbidden") ? 403 : msg.includes("not found") ? 404 : 400;
        res.status(status).json({ error: msg });
      }
    }
  );
  router.post(
    "/recovery-rooms/:id/approve-session",
    requireAuth,
    requireRole("ORG_ADMIN" /* ORG_ADMIN */, "PLATFORM_ADMIN" /* PLATFORM_ADMIN */),
    async (req, res) => {
      const data = validateBody(ApproveRecoverySessionSchema, req.body || {}, res);
      if (!data) return;
      try {
        const result = await approveRecoverySession({
          roomId: String(req.params.id),
          reviewer: req.authUser,
          reviewNotes: data.reviewNotes
        });
        await logAudit({
          actor: req.authUser,
          action: "APPROVE_RECOVERY_SESSION",
          targetType: "RecoveryRoom",
          targetId: result.room.id,
          details: `Unlocked Recovery Session ${result.room.id}: ${data.reviewNotes}`
        });
        res.json(result);
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Unable to approve Recovery Session.";
        const status = msg.startsWith("Forbidden") ? 403 : msg.includes("not found") ? 404 : 400;
        res.status(status).json({ error: msg });
      }
    }
  );
  router.post("/recovery-rooms/:id/assistant", requireAuth, async (req, res) => {
    const data = validateBody(AssistantActionSchema, req.body, res);
    if (!data) return;
    try {
      const message = await runAssistantGuidance({
        roomId: String(req.params.id),
        user: req.authUser,
        action: data.action,
        question: data.question
      });
      res.status(201).json({ message });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Unable to invoke AI verification assistant.";
      const status = msg.startsWith("Forbidden") ? 403 : msg.includes("not found") ? 404 : 400;
      res.status(status).json({ error: msg });
    }
  });
  router.get("/recovery-rooms/:id/video", requireAuth, (req, res) => {
    const user = req.authUser;
    const db = store.snapshot();
    const room = db.recoveryRooms.find((r) => r.id === req.params.id);
    if (!room) {
      res.status(404).json({ error: "Recovery room not found." });
      return;
    }
    if (!canUserAccessRoom(room, user)) {
      res.status(403).json({ error: "Forbidden." });
      return;
    }
    const sessions = db.videoCallSessions.filter((v) => v.roomId === room.id);
    res.json({ sessions, latestSession: sessions[0] || null });
  });
  router.post("/recovery-rooms/:id/video/signal", requireAuth, async (req, res) => {
    const data = validateBody(VideoSignalSchema, req.body, res);
    if (!data) return;
    try {
      const session = await handleVideoSignal({
        roomId: String(req.params.id),
        actor: req.authUser,
        action: data.action,
        callId: data.callId,
        sdp: data.sdp,
        candidate: data.candidate
      });
      res.json({ videoSession: session });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Video signaling error.";
      const status = msg.startsWith("Forbidden") ? 403 : msg.includes("not found") ? 404 : 400;
      res.status(status).json({ error: msg });
    }
  });
  router.post("/recovery-rooms/:id/collection", requireAuth, async (req, res) => {
    const data = validateBody(ProposeCollectionSchema, req.body, res);
    if (!data) return;
    try {
      const result = await proposeCollectionArrangement({
        roomId: String(req.params.id),
        proposer: req.authUser,
        ...data
      });
      await logAudit({
        actor: req.authUser,
        action: "PROPOSE_COLLECTION",
        targetType: "CollectionArrangement",
        targetId: result.arrangement.id,
        details: `Room ${result.room.id}: ${data.collectionLocation}`
      });
      res.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Unable to propose collection details.";
      const status = msg.startsWith("Forbidden") ? 403 : msg.includes("not found") ? 404 : 400;
      res.status(status).json({ error: msg });
    }
  });
  router.post("/recovery-rooms/:id/collection/respond", requireAuth, async (req, res) => {
    const data = validateBody(RespondCollectionSchema, req.body, res);
    if (!data) return;
    try {
      const result = await respondToCollectionArrangement({
        roomId: String(req.params.id),
        owner: req.authUser,
        decision: data.decision,
        ownerNotes: data.ownerNotes
      });
      await logAudit({
        actor: req.authUser,
        action: "RESPOND_COLLECTION",
        targetType: "CollectionArrangement",
        targetId: result.arrangement.id,
        details: `Room ${result.room.id}: ${data.decision}`
      });
      res.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Unable to respond to collection proposal.";
      const status = msg.startsWith("Forbidden") ? 403 : msg.includes("not found") ? 404 : 400;
      res.status(status).json({ error: msg });
    }
  });
  router.post("/recovery-rooms/:id/confirm-handover", requireAuth, async (req, res) => {
    const data = validateBody(ConfirmHandoverPartySchema, req.body || {}, res);
    if (!data) return;
    try {
      const result = await confirmHandoverForParty({
        roomId: String(req.params.id),
        actor: req.authUser
      });
      await logAudit({
        actor: req.authUser,
        action: "CONFIRM_HANDOVER_PARTY",
        targetType: "RecoveryRoom",
        targetId: result.room.id,
        details: `Completed: ${result.confirmation.completed}`
      });
      res.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Unable to confirm handover.";
      const status = msg.startsWith("Forbidden") ? 403 : msg.startsWith("Conflict") ? 409 : msg.includes("not found") ? 404 : 400;
      res.status(status).json({ error: msg });
    }
  });
  router.post("/recovery-rooms/:id/feedback", requireAuth, async (req, res) => {
    const data = validateBody(SubmitRecoveryFeedbackSchema, req.body, res);
    if (!data) return;
    try {
      const result = await submitRoomFeedback({
        roomId: String(req.params.id),
        author: req.authUser,
        overallRating: data.overallRating,
        counterpartFeedback: data.counterpartFeedback,
        platformFeedback: data.platformFeedback,
        improvementSuggestions: data.improvementSuggestions,
        thankYouMessage: data.thankYouMessage,
        isPublicAppreciation: data.isPublicAppreciation,
        allowItemPhotoPublic: data.allowItemPhotoPublic
      });
      res.status(201).json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Unable to submit feedback.";
      const status = msg.startsWith("Forbidden") ? 403 : msg.startsWith("Conflict") ? 409 : msg.includes("not found") ? 404 : 400;
      res.status(status).json({ error: msg });
    }
  });
  router.post("/recovery-rooms/:id/flag-suspicious", requireAuth, async (req, res) => {
    const user = req.authUser;
    const roomId = String(req.params.id);
    const reason = typeof req.body?.reason === "string" ? req.body.reason.trim().slice(0, 300) : "Suspicious activity reported";
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const updated = await store.runTransaction((db) => {
      const r = db.recoveryRooms.find((x) => x.id === roomId);
      if (!r) return null;
      if (!canUserAccessRoom(r, user)) return "FORBIDDEN";
      r.suspiciousFlagged = true;
      r.updatedAt = now;
      db.recoveryTimeline.push({
        id: `RTL-${crypto9.randomUUID().slice(0, 10)}`,
        roomId: r.id,
        eventType: "SUSPICIOUS_FLAGGED",
        title: "Flagged for administrator review",
        description: reason,
        actorName: user.name,
        timestamp: now
      });
      const admins = db.users.filter(
        (u) => u.organizationId === r.organizationId && (u.role === "ORG_ADMIN" /* ORG_ADMIN */ || u.role === "PLATFORM_ADMIN" /* PLATFORM_ADMIN */)
      );
      for (const admin of admins) {
        db.notifications.unshift({
          id: `NOTIF-${crypto9.randomUUID().slice(0, 10)}`,
          userId: admin.id,
          organizationId: r.organizationId,
          type: "ADMIN_REVIEW",
          title: `Suspicious Activity Flagged (${r.id})`,
          message: `${user.name} flagged Recovery Room ${r.id}: ${reason}`,
          relatedId: r.id,
          recoveryRoomId: r.id,
          read: false,
          isDemo: r.isDemo,
          createdAt: now
        });
      }
      return r;
    });
    if (updated === null) {
      res.status(404).json({ error: "Recovery room not found." });
      return;
    }
    if (updated === "FORBIDDEN") {
      res.status(403).json({ error: "Forbidden." });
      return;
    }
    await logAudit({
      actor: user,
      action: "FLAG_SUSPICIOUS_ROOM",
      targetType: "RecoveryRoom",
      targetId: roomId,
      details: reason
    });
    realtimeBus.emit(roomId, "room:updated", updated);
    res.json({ room: updated });
  });
  router.get(
    "/admin/overview",
    requireAuth,
    requireRole("ORG_ADMIN" /* ORG_ADMIN */, "PLATFORM_ADMIN" /* PLATFORM_ADMIN */),
    (req, res) => {
      const user = req.authUser;
      const db = store.snapshot();
      const scopeByOrg = user.role !== "PLATFORM_ADMIN" /* PLATFORM_ADMIN */;
      const rooms = scopeByOrg ? db.recoveryRooms.filter((r) => r.organizationId === user.organizationId) : db.recoveryRooms;
      const roomIds = new Set(rooms.map((r) => r.id));
      const pendingEvidence = db.verificationEvidence.filter(
        (e) => roomIds.has(e.roomId) && e.reviewDecision === "PENDING"
      );
      const roomsNeedingReview = rooms.filter(
        (r) => r.status === "EVIDENCE_SUBMITTED" /* EVIDENCE_SUBMITTED */ || r.status === "HUMAN_REVIEW_PENDING" /* HUMAN_REVIEW_PENDING */ || r.suspiciousFlagged
      );
      const suspiciousRooms = rooms.filter((r) => r.suspiciousFlagged);
      const collections = db.collectionArrangements.filter((c) => roomIds.has(c.roomId));
      res.json({
        rooms,
        roomsNeedingReview,
        suspiciousRooms,
        pendingEvidence,
        collections,
        stats: {
          totalRooms: rooms.length,
          recoveredRooms: rooms.filter(
            (r) => r.status === "RECOVERED" /* RECOVERED */ || r.status === "CLOSED" /* CLOSED */
          ).length,
          flaggedCount: suspiciousRooms.length,
          pendingEvidenceCount: pendingEvidence.length
        }
      });
    }
  );
  return router;
}

// server/app.ts
function createApp() {
  const app = express2();
  const cfg = getServerConfig();
  app.set("trust proxy", 1);
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) {
          callback(null, true);
          return;
        }
        if (cfg.corsAllowedOrigins.includes(origin) || origin.endsWith(".run.app")) {
          callback(null, true);
          return;
        }
        callback(new Error("Not allowed by CORS policy"));
      },
      credentials: false,
      methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization"]
    })
  );
  app.use(express2.json({ limit: "10mb" }));
  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    next();
  });
  if (cfg.nodeEnv !== "test") {
    const apiLimiter = rateLimit({
      windowMs: 15 * 60 * 1e3,
      max: 400,
      standardHeaders: true,
      legacyHeaders: false,
      message: { error: "Too many requests, please retry shortly." }
    });
    const authLimiter = rateLimit({
      windowMs: 15 * 60 * 1e3,
      max: 60,
      standardHeaders: true,
      legacyHeaders: false,
      message: { error: "Too many authentication attempts, please wait." }
    });
    app.use("/api/auth", authLimiter);
    app.use("/api", apiLimiter);
  }
  app.get("/health", (_req, res) => {
    res.json({
      status: "ok",
      service: "findly-ai",
      geminiConfigured: isGeminiConfigured(),
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    });
  });
  app.use("/api", createApiRouter());
  app.use((err, _req, res, _next) => {
    console.error("Unhandled server error:", err.message);
    if (err.message === "Not allowed by CORS policy") {
      res.status(403).json({ error: "Origin not permitted." });
      return;
    }
    res.status(500).json({ error: "Internal server error." });
  });
  return app;
}

// server.ts
dotenv.config();
async function startServer() {
  const cfg = getServerConfig();
  const app = createApp();
  if (cfg.nodeEnv !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path4.resolve(process.cwd(), "dist");
    if (fs3.existsSync(distDir)) {
      app.use(express3.static(distDir));
      app.get("*", (_req, res) => {
        res.sendFile(path4.join(distDir, "index.html"));
      });
    }
  }
  const server = app.listen(cfg.port, "0.0.0.0", () => {
    console.log(`FINDLY AI server listening on port ${cfg.port} (${cfg.nodeEnv})`);
  });
  const shutdown = (signal) => {
    console.log(`Received ${signal}, shutting down gracefully...`);
    server.close(() => {
      console.log("HTTP server closed.");
      process.exit(0);
    });
    setTimeout(() => {
      process.exit(1);
    }, 1e4).unref();
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}
startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
