import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import type {
  CertificationItem,
  ContactMessageItem,
  GitHubSyncStatus,
  PortfolioProfile,
  ProjectItem,
  SkillCategoryItem,
} from '../src/shared/types.ts';
import {
  AdminCredentialModel,
  CertificationModel,
  ContactMessageModel,
  MediaAssetModel,
  PortfolioProfileModel,
  ProjectModel,
  SkillCategoryModel,
} from './models.ts';
import {
  SEED_CERTIFICATIONS,
  SEED_MESSAGES,
  SEED_PROFILE,
  SEED_PROJECTS,
  SEED_SKILLS,
} from './seedData.ts';

export interface StoredMediaAsset {
  id: string;
  mimeType: string;
  dataBase64: string;
  createdAt: string;
}

export interface PortfolioDatabase {
  profile: PortfolioProfile;
  projects: ProjectItem[];
  deletedRepoNames: string[];
  skills: SkillCategoryItem[];
  certifications: CertificationItem[];
  messages: ContactMessageItem[];
  media: Record<string, StoredMediaAsset>;
  githubSync: GitHubSyncStatus;
  adminPasscodeHash?: string;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'portfolio-db.json');

const globalCache = globalThis as typeof globalThis & {
  __portfolioMongo?: {
    conn: typeof mongoose | null;
    promise: Promise<typeof mongoose> | null;
    seeded: boolean;
  };
  __ephemeralSessionSecret?: string;
};

if (!globalCache.__portfolioMongo) {
  globalCache.__portfolioMongo = { conn: null, promise: null, seeded: false };
}

function getMongoUri(): string {
  return (process.env.MONGODB_URI || '').trim();
}

export function isMongoEnabled(): boolean {
  return getMongoUri().length > 0;
}

function resolveDbName(uri: string): string | undefined {
  try {
    const withoutQuery = uri.split('?')[0];
    const afterHost = withoutQuery.replace(/^mongodb(?:\+srv)?:\/\/[^/]+/, '');
    const dbPart = afterHost.replace(/^\/+/, '').trim();
    return dbPart || 'portfolio';
  } catch {
    return 'portfolio';
  }
}

export async function connectToMongo(): Promise<typeof mongoose> {
  const uri = getMongoUri();
  if (!uri) {
    throw new Error(
      'MONGODB_URI is not configured. Add MONGODB_URI to your Vercel Environment Variables.'
    );
  }

  const cache = globalCache.__portfolioMongo!;
  if (cache.conn && mongoose.connection.readyState === 1) {
    return cache.conn;
  }

  if (!cache.promise || mongoose.connection.readyState === 0 || mongoose.connection.readyState === 3) {
    cache.promise = mongoose
      .connect(uri, {
        dbName: resolveDbName(uri),
        bufferCommands: false,
        serverSelectionTimeoutMS: 8000,
        connectTimeoutMS: 8000,
        maxPoolSize: 5,
      })
      .then((m) => {
        cache.conn = m;
        return m;
      })
      .catch((err) => {
        cache.conn = null;
        cache.promise = null;
        throw err;
      });
  }

  return cache.promise;
}

export function sortProjectsByDate(projects: ProjectItem[]): ProjectItem[] {
  return [...projects].sort((a, b) => {
    const timeA = new Date(a.repoUpdatedAt || a.createdAt || 0).getTime();
    const timeB = new Date(b.repoUpdatedAt || b.createdAt || 0).getTime();
    if (timeB !== timeA) return timeB - timeA;
    return a.name.localeCompare(b.name);
  });
}

function stripMongoInternal<T extends Record<string, unknown>>(doc: T): Omit<T, '_id' | '__v' | 'key'> & { id: string } {
  const { _id, __v, key: _key, ...rest } = doc;
  const normalizedId =
    typeof rest.id === 'string' && rest.id.trim().length > 0
      ? rest.id
      : _id
      ? String(_id)
      : '';
  return {
    ...(rest as Omit<T, '_id' | '__v' | 'key'>),
    id: normalizedId,
  };
}

function normalizeProfile(raw?: Record<string, unknown> | null): PortfolioProfile {
  const seed = structuredClone(SEED_PROFILE);
  if (!raw) return seed;

  const {
    _id: _ignoredId,
    __v: _ignoredV,
    key: _ignoredKey,
    deletedRepoNames: _ignoredDeleted,
    githubSync: _ignoredSync,
    ...rest
  } = raw;

  const rawStats = (rest.stats && typeof rest.stats === 'object' ? rest.stats : {}) as Partial<PortfolioProfile['stats']>;
  const rawEdu = (rest.education && typeof rest.education === 'object' ? rest.education : {}) as Partial<PortfolioProfile['education']>;
  const rawExp = (rest.experience && typeof rest.experience === 'object' ? rest.experience : {}) as Partial<PortfolioProfile['experience']>;

  return {
    ...seed,
    ...(rest as Partial<PortfolioProfile>),
    stats: {
      ...seed.stats,
      ...rawStats,
    },
    education: {
      ...seed.education,
      ...rawEdu,
      keyAreasLeft: Array.isArray(rawEdu.keyAreasLeft) ? rawEdu.keyAreasLeft : seed.education.keyAreasLeft,
      keyAreasRight: Array.isArray(rawEdu.keyAreasRight) ? rawEdu.keyAreasRight : seed.education.keyAreasRight,
    },
    experience: {
      ...seed.experience,
      ...rawExp,
      highlights: Array.isArray(rawExp.highlights) ? rawExp.highlights : seed.experience.highlights,
      stack: Array.isArray(rawExp.stack) ? rawExp.stack : seed.experience.stack,
    },
    strengths: Array.isArray(rest.strengths) ? (rest.strengths as string[]) : seed.strengths,
    researchPapers: Array.isArray(rest.researchPapers)
      ? (rest.researchPapers as PortfolioProfile['researchPapers'])
      : seed.researchPapers,
  };
}

function buildIdFilter(id: string): Record<string, unknown> {
  if (mongoose.isValidObjectId(id)) {
    return { $or: [{ id }, { _id: id }] };
  }
  return { id };
}

// --- Local JSON fallback (ONLY when running locally without MONGODB_URI) ---
let localCachedDb: PortfolioDatabase | null = null;

function ensureLocalDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function getLocalDb(): PortfolioDatabase {
  if (process.env.VERCEL) {
    throw new Error(
      'MONGODB_URI is required on Vercel. Please add MONGODB_URI in Vercel Project Settings -> Environment Variables and redeploy.'
    );
  }
  if (localCachedDb) return localCachedDb;
  ensureLocalDataDir();
  if (fs.existsSync(DB_FILE)) {
    try {
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PortfolioDatabase>;
      localCachedDb = {
        profile: normalizeProfile((parsed.profile ?? null) as Record<string, unknown> | null),
        projects: sortProjectsByDate(
          Array.isArray(parsed.projects) ? parsed.projects : structuredClone(SEED_PROJECTS)
        ),
        deletedRepoNames: Array.isArray(parsed.deletedRepoNames) ? parsed.deletedRepoNames : [],
        skills: Array.isArray(parsed.skills) ? parsed.skills : structuredClone(SEED_SKILLS),
        certifications: Array.isArray(parsed.certifications)
          ? parsed.certifications
          : structuredClone(SEED_CERTIFICATIONS),
        messages: Array.isArray(parsed.messages) ? parsed.messages : structuredClone(SEED_MESSAGES),
        media: parsed.media && typeof parsed.media === 'object' ? parsed.media : {},
        githubSync: parsed.githubSync ?? {
          username: SEED_PROFILE.githubUsername,
          lastSyncedAt: null,
          totalRepos: SEED_PROJECTS.length,
          autoSyncEnabled: true,
          syncError: null,
        },
        adminPasscodeHash: parsed.adminPasscodeHash,
      };
      return localCachedDb;
    } catch {
      // Fall through to seed
    }
  }
  localCachedDb = {
    profile: structuredClone(SEED_PROFILE),
    projects: sortProjectsByDate(structuredClone(SEED_PROJECTS)),
    deletedRepoNames: [],
    skills: structuredClone(SEED_SKILLS),
    certifications: structuredClone(SEED_CERTIFICATIONS),
    messages: structuredClone(SEED_MESSAGES),
    media: {},
    githubSync: {
      username: SEED_PROFILE.githubUsername,
      lastSyncedAt: null,
      totalRepos: SEED_PROJECTS.length,
      autoSyncEnabled: true,
      syncError: null,
    },
  };
  saveLocalDb(localCachedDb);
  return localCachedDb;
}

function saveLocalDb(db: PortfolioDatabase): void {
  if (process.env.VERCEL) {
    throw new Error('MONGODB_URI is required on Vercel.');
  }
  ensureLocalDataDir();
  localCachedDb = db;
  const tmpFile = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpFile, DB_FILE);
}

// --- MongoDB Initial Seed (runs only when portfolioprofiles is completely empty) ---
async function ensureMongoSeeded(): Promise<void> {
  await connectToMongo();
  const cache = globalCache.__portfolioMongo!;
  if (cache.seeded) return;

  const profileCount = await PortfolioProfileModel.countDocuments();
  if (profileCount === 0) {
    const [projCount, skillCount, certCount] = await Promise.all([
      ProjectModel.countDocuments(),
      SkillCategoryModel.countDocuments(),
      CertificationModel.countDocuments(),
    ]);

    await PortfolioProfileModel.create({
      key: 'main',
      ...structuredClone(SEED_PROFILE),
      deletedRepoNames: [],
      githubSync: {
        username: SEED_PROFILE.githubUsername,
        lastSyncedAt: null,
        totalRepos: SEED_PROJECTS.length,
        autoSyncEnabled: true,
        syncError: null,
      },
    });

    if (projCount === 0) {
      await ProjectModel.insertMany(structuredClone(SEED_PROJECTS));
    }
    if (skillCount === 0) {
      await SkillCategoryModel.insertMany(structuredClone(SEED_SKILLS));
    }
    if (certCount === 0) {
      await CertificationModel.insertMany(structuredClone(SEED_CERTIFICATIONS));
    }
  }

  cache.seeded = true;
}

async function getMongoProfileDoc(): Promise<Record<string, unknown> | null> {
  await ensureMongoSeeded();
  const main = await PortfolioProfileModel.findOne({ key: 'main' }).lean();
  if (main) return main as unknown as Record<string, unknown>;
  const anyDoc = await PortfolioProfileModel.findOne({}).lean();
  return (anyDoc as unknown as Record<string, unknown> | null) ?? null;
}

// --- Unified Store Snapshot & Mutations ---
export async function getPortfolioSnapshot(): Promise<{
  profile: PortfolioProfile;
  projects: ProjectItem[];
  deletedRepoNames: string[];
  skills: SkillCategoryItem[];
  certifications: CertificationItem[];
  messages: ContactMessageItem[];
  githubSync: GitHubSyncStatus;
}> {
  if (!isMongoEnabled()) {
    const db = getLocalDb();
    return {
      profile: db.profile,
      projects: sortProjectsByDate(db.projects),
      deletedRepoNames: db.deletedRepoNames,
      skills: [...db.skills].sort((a, b) => a.order - b.order),
      certifications: [...db.certifications].sort((a, b) => a.order - b.order),
      messages: db.messages,
      githubSync: db.githubSync,
    };
  }

  const profileDoc = await getMongoProfileDoc();
  const profile = normalizeProfile(profileDoc);
  const deletedRepoNames = Array.isArray(profileDoc?.deletedRepoNames)
    ? (profileDoc.deletedRepoNames as string[])
    : [];
  const githubSync: GitHubSyncStatus =
    profileDoc?.githubSync && typeof profileDoc.githubSync === 'object'
      ? {
          username:
            String((profileDoc.githubSync as GitHubSyncStatus).username || profile.githubUsername),
          lastSyncedAt: (profileDoc.githubSync as GitHubSyncStatus).lastSyncedAt ?? null,
          totalRepos: Number((profileDoc.githubSync as GitHubSyncStatus).totalRepos || 0),
          autoSyncEnabled: Boolean((profileDoc.githubSync as GitHubSyncStatus).autoSyncEnabled ?? true),
          syncError: (profileDoc.githubSync as GitHubSyncStatus).syncError ?? null,
        }
      : {
          username: profile.githubUsername,
          lastSyncedAt: null,
          totalRepos: 0,
          autoSyncEnabled: true,
          syncError: null,
        };

  const [rawProjects, rawSkills, rawCerts, rawMessages] = await Promise.all([
    ProjectModel.find({}).lean(),
    SkillCategoryModel.find({}).lean(),
    CertificationModel.find({}).lean(),
    ContactMessageModel.find({}).lean(),
  ]);

  const projects = sortProjectsByDate(
    rawProjects.map((doc) => stripMongoInternal(doc as unknown as Record<string, unknown>) as unknown as ProjectItem)
  );
  const skills = rawSkills
    .map((doc) => stripMongoInternal(doc as unknown as Record<string, unknown>) as unknown as SkillCategoryItem)
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const certifications = rawCerts
    .map((doc) => stripMongoInternal(doc as unknown as Record<string, unknown>) as unknown as CertificationItem)
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const messages = rawMessages
    .map((doc) => stripMongoInternal(doc as unknown as Record<string, unknown>) as unknown as ContactMessageItem)
    .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());

  return {
    profile,
    projects,
    deletedRepoNames,
    skills,
    certifications,
    messages,
    githubSync,
  };
}

export async function saveProfileData(
  updater: (current: PortfolioProfile) => PortfolioProfile
): Promise<PortfolioProfile> {
  if (!isMongoEnabled()) {
    const db = getLocalDb();
    db.profile = updater(db.profile);
    db.profile.updatedAt = new Date().toISOString();
    saveLocalDb(db);
    return db.profile;
  }

  const existingDoc = await getMongoProfileDoc();
  const current = normalizeProfile(existingDoc);
  const next = updater(current);
  next.updatedAt = new Date().toISOString();

  const filter = existingDoc?._id ? { _id: existingDoc._id } : { key: 'main' };
  await PortfolioProfileModel.updateOne(
    filter,
    {
      $set: {
        ...next,
        key: (existingDoc?.key as string) || 'main',
      },
    },
    { upsert: true }
  );

  return next;
}

export async function clearDeletedRepoNames(): Promise<void> {
  if (!isMongoEnabled()) {
    const db = getLocalDb();
    db.deletedRepoNames = [];
    saveLocalDb(db);
    return;
  }

  const existingDoc = await getMongoProfileDoc();
  const filter = existingDoc?._id ? { _id: existingDoc._id } : { key: 'main' };
  await PortfolioProfileModel.updateOne(filter, { $set: { deletedRepoNames: [] } }, { upsert: true });
}

export async function saveGitHubSyncState(params: {
  projects?: ProjectItem[];
  githubSync: GitHubSyncStatus;
  overrideUsername?: string;
}): Promise<void> {
  if (!isMongoEnabled()) {
    const db = getLocalDb();
    if (params.projects) {
      db.projects = sortProjectsByDate(params.projects);
    }
    if (params.overrideUsername) {
      db.profile.githubUsername = params.overrideUsername;
      db.profile.githubUrl = `https://github.com/${params.overrideUsername}`;
    }
    db.githubSync = params.githubSync;
    saveLocalDb(db);
    return;
  }

  const existingDoc = await getMongoProfileDoc();
  const filter = existingDoc?._id ? { _id: existingDoc._id } : { key: 'main' };

  const profileSet: Record<string, unknown> = {
    githubSync: params.githubSync,
  };
  if (params.overrideUsername) {
    profileSet.githubUsername = params.overrideUsername;
    profileSet.githubUrl = `https://github.com/${params.overrideUsername}`;
  }
  await PortfolioProfileModel.updateOne(filter, { $set: profileSet }, { upsert: true });

  if (params.projects && params.projects.length > 0) {
    const ops = params.projects.map((p) => ({
      updateOne: {
        filter: { $or: [{ id: p.id }, { name: p.name }] },
        update: { $set: p },
        upsert: true,
      },
    }));
    await ProjectModel.bulkWrite(ops, { ordered: false });
  }
}

export async function createProjectItem(project: ProjectItem): Promise<ProjectItem> {
  if (!isMongoEnabled()) {
    const db = getLocalDb();
    db.projects.unshift(project);
    db.projects = sortProjectsByDate(db.projects);
    saveLocalDb(db);
    return project;
  }

  await ensureMongoSeeded();
  await ProjectModel.create(project);
  return project;
}

export async function findProjectById(id: string): Promise<ProjectItem | null> {
  if (!isMongoEnabled()) {
    const db = getLocalDb();
    return db.projects.find((p) => p.id === id) ?? null;
  }

  await ensureMongoSeeded();
  const doc = await ProjectModel.findOne(buildIdFilter(id)).lean();
  if (!doc) return null;
  return stripMongoInternal(doc as unknown as Record<string, unknown>) as unknown as ProjectItem;
}

export async function updateProjectItem(id: string, updated: ProjectItem): Promise<ProjectItem> {
  if (!isMongoEnabled()) {
    const db = getLocalDb();
    const idx = db.projects.findIndex((p) => p.id === id);
    if (idx !== -1) {
      db.projects[idx] = updated;
      db.projects = sortProjectsByDate(db.projects);
      saveLocalDb(db);
    }
    return updated;
  }

  await ensureMongoSeeded();
  await ProjectModel.updateOne(buildIdFilter(id), { $set: updated });
  return updated;
}

export async function deleteProjectItem(id: string): Promise<boolean> {
  if (!isMongoEnabled()) {
    const db = getLocalDb();
    const target = db.projects.find((p) => p.id === id);
    if (!target) return false;
    db.projects = db.projects.filter((p) => p.id !== id);
    const lowerName = target.name.toLowerCase();
    if (!db.deletedRepoNames.includes(lowerName)) {
      db.deletedRepoNames.push(lowerName);
    }
    saveLocalDb(db);
    return true;
  }

  const existingDoc = await getMongoProfileDoc();
  const target = await ProjectModel.findOne(buildIdFilter(id)).lean();
  if (!target) return false;

  await ProjectModel.deleteOne(buildIdFilter(id));
  const lowerName = String((target as { name?: string }).name || '').toLowerCase();
  if (lowerName) {
    const filter = existingDoc?._id ? { _id: existingDoc._id } : { key: 'main' };
    await PortfolioProfileModel.updateOne(
      filter,
      { $addToSet: { deletedRepoNames: lowerName } },
      { upsert: true }
    );
  }
  return true;
}

export async function saveMediaAsset(asset: StoredMediaAsset): Promise<void> {
  if (!isMongoEnabled()) {
    const db = getLocalDb();
    db.media[asset.id] = asset;
    saveLocalDb(db);
    return;
  }

  await connectToMongo();
  await MediaAssetModel.updateOne(
    { id: asset.id },
    { $set: asset },
    { upsert: true }
  );
}

export async function getMediaAsset(id: string): Promise<StoredMediaAsset | null> {
  if (!isMongoEnabled()) {
    const db = getLocalDb();
    return db.media[id] ?? null;
  }

  await connectToMongo();
  const doc = await MediaAssetModel.findOne(buildIdFilter(id)).lean();
  if (!doc) return null;

  const raw = doc as unknown as Record<string, unknown>;
  let mimeType = typeof raw.mimeType === 'string' ? raw.mimeType : '';
  let dataBase64 = typeof raw.dataBase64 === 'string' ? raw.dataBase64 : '';

  // Support legacy media docs if stored as dataUrl
  if (!dataBase64 && typeof raw.dataUrl === 'string') {
    const match = /^data:([^;]+);base64,(.+)$/.exec(raw.dataUrl);
    if (match) {
      mimeType = mimeType || match[1];
      dataBase64 = match[2];
    }
  }

  if (!dataBase64) return null;
  return {
    id: typeof raw.id === 'string' ? raw.id : id,
    mimeType: mimeType || 'application/octet-stream',
    dataBase64,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : new Date().toISOString(),
  };
}

export async function createCertificationItem(item: CertificationItem): Promise<CertificationItem> {
  if (!isMongoEnabled()) {
    const db = getLocalDb();
    db.certifications.push(item);
    saveLocalDb(db);
    return item;
  }

  await ensureMongoSeeded();
  await CertificationModel.create(item);
  return item;
}

export async function findCertificationById(id: string): Promise<CertificationItem | null> {
  if (!isMongoEnabled()) {
    const db = getLocalDb();
    return db.certifications.find((c) => c.id === id) ?? null;
  }

  await ensureMongoSeeded();
  const doc = await CertificationModel.findOne(buildIdFilter(id)).lean();
  if (!doc) return null;
  return stripMongoInternal(doc as unknown as Record<string, unknown>) as unknown as CertificationItem;
}

export async function updateCertificationItem(id: string, updated: CertificationItem): Promise<CertificationItem> {
  if (!isMongoEnabled()) {
    const db = getLocalDb();
    const idx = db.certifications.findIndex((c) => c.id === id);
    if (idx !== -1) {
      db.certifications[idx] = updated;
      saveLocalDb(db);
    }
    return updated;
  }

  await ensureMongoSeeded();
  await CertificationModel.updateOne(buildIdFilter(id), { $set: updated });
  return updated;
}

export async function deleteCertificationItem(id: string): Promise<boolean> {
  if (!isMongoEnabled()) {
    const db = getLocalDb();
    const before = db.certifications.length;
    db.certifications = db.certifications.filter((c) => c.id !== id);
    if (db.certifications.length === before) return false;
    saveLocalDb(db);
    return true;
  }

  await ensureMongoSeeded();
  const res = await CertificationModel.deleteOne(buildIdFilter(id));
  return (res.deletedCount ?? 0) > 0;
}

export async function createSkillCategoryItem(item: SkillCategoryItem): Promise<SkillCategoryItem> {
  if (!isMongoEnabled()) {
    const db = getLocalDb();
    db.skills.push(item);
    saveLocalDb(db);
    return item;
  }

  await ensureMongoSeeded();
  await SkillCategoryModel.create(item);
  return item;
}

export async function findSkillCategoryById(id: string): Promise<SkillCategoryItem | null> {
  if (!isMongoEnabled()) {
    const db = getLocalDb();
    return db.skills.find((s) => s.id === id) ?? null;
  }

  await ensureMongoSeeded();
  const doc = await SkillCategoryModel.findOne(buildIdFilter(id)).lean();
  if (!doc) return null;
  return stripMongoInternal(doc as unknown as Record<string, unknown>) as unknown as SkillCategoryItem;
}

export async function updateSkillCategoryItem(id: string, updated: SkillCategoryItem): Promise<SkillCategoryItem> {
  if (!isMongoEnabled()) {
    const db = getLocalDb();
    const idx = db.skills.findIndex((s) => s.id === id);
    if (idx !== -1) {
      db.skills[idx] = updated;
      saveLocalDb(db);
    }
    return updated;
  }

  await ensureMongoSeeded();
  await SkillCategoryModel.updateOne(buildIdFilter(id), { $set: updated });
  return updated;
}

export async function deleteSkillCategoryItem(id: string): Promise<boolean> {
  if (!isMongoEnabled()) {
    const db = getLocalDb();
    const before = db.skills.length;
    db.skills = db.skills.filter((s) => s.id !== id);
    if (db.skills.length === before) return false;
    saveLocalDb(db);
    return true;
  }

  await ensureMongoSeeded();
  const res = await SkillCategoryModel.deleteOne(buildIdFilter(id));
  return (res.deletedCount ?? 0) > 0;
}

export async function createContactMessageItem(msg: ContactMessageItem): Promise<string> {
  if (!isMongoEnabled()) {
    const db = getLocalDb();
    db.messages.unshift(msg);
    saveLocalDb(db);
    return db.profile.email;
  }

  const profileDoc = await getMongoProfileDoc();
  const profile = normalizeProfile(profileDoc);
  await ContactMessageModel.create(msg);
  return profile.email;
}

export async function updateContactMessageStatus(
  id: string,
  status: ContactMessageItem['status']
): Promise<ContactMessageItem | null> {
  if (!isMongoEnabled()) {
    const db = getLocalDb();
    const idx = db.messages.findIndex((m) => m.id === id);
    if (idx === -1) return null;
    db.messages[idx].status = status;
    saveLocalDb(db);
    return db.messages[idx];
  }

  await ensureMongoSeeded();
  const doc = await ContactMessageModel.findOne(buildIdFilter(id)).lean();
  if (!doc) return null;
  await ContactMessageModel.updateOne(buildIdFilter(id), { $set: { status } });
  const normalized = stripMongoInternal(doc as unknown as Record<string, unknown>) as unknown as ContactMessageItem;
  return { ...normalized, status };
}

export async function deleteContactMessageItem(id: string): Promise<void> {
  if (!isMongoEnabled()) {
    const db = getLocalDb();
    db.messages = db.messages.filter((m) => m.id !== id);
    saveLocalDb(db);
    return;
  }

  await ensureMongoSeeded();
  await ContactMessageModel.deleteOne(buildIdFilter(id));
}

// --- Password & Session Token Helpers ---
export function hashPasscode(passcode: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(passcode, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPasscode(passcode: string, storedHash: string): boolean {
  const [salt, key] = storedHash.split(':');
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(passcode, salt, 64);
  const keyBuf = Buffer.from(key, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

async function getStoredPasscodeHash(): Promise<string | undefined> {
  if (!isMongoEnabled()) {
    return getLocalDb().adminPasscodeHash;
  }
  await connectToMongo();
  const doc =
    (await AdminCredentialModel.findOne({ key: 'admin' }).lean()) ||
    (await AdminCredentialModel.findOne({}).lean());
  if (!doc) return undefined;
  const raw = doc as unknown as { passcodeHash?: string; passwordHash?: string; hash?: string };
  return raw.passcodeHash || raw.passwordHash || raw.hash;
}

export async function saveAdminPasscodeHash(passcodeHash: string): Promise<void> {
  if (!isMongoEnabled()) {
    const db = getLocalDb();
    db.adminPasscodeHash = passcodeHash;
    saveLocalDb(db);
    return;
  }

  await connectToMongo();
  await AdminCredentialModel.updateOne(
    { key: 'admin' },
    { $set: { key: 'admin', passcodeHash, updatedAt: new Date().toISOString() } },
    { upsert: true }
  );
}

async function getSessionSecret(): Promise<string> {
  const envSecret = (process.env.ADMIN_SESSION_SECRET || process.env.SESSION_SECRET || '').trim();
  if (envSecret) {
    return envSecret;
  }
  const envPassword = (process.env.ADMIN_PASSWORD || '').trim();
  if (envPassword) {
    return crypto.createHash('sha256').update(envPassword).digest('hex');
  }
  const dbHash = await getStoredPasscodeHash().catch(() => undefined);
  if (dbHash) {
    return crypto.createHash('sha256').update(dbHash).digest('hex');
  }
  if (!globalCache.__ephemeralSessionSecret) {
    globalCache.__ephemeralSessionSecret = crypto.randomBytes(32).toString('hex');
  }
  return globalCache.__ephemeralSessionSecret;
}

export async function createAdminSessionToken(): Promise<string> {
  const expiresAt = Date.now() + 7 * 24 * 60 * 60 * 1000;
  const payload = Buffer.from(JSON.stringify({ role: 'admin', exp: expiresAt })).toString('base64url');
  const secret = await getSessionSecret();
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export async function verifyAdminSessionToken(token?: string): Promise<boolean> {
  if (!token) return false;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return false;
  const secret = await getSessionSecret();
  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(payload)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return false;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      role?: string;
      exp?: number;
    };
    return parsed.role === 'admin' && typeof parsed.exp === 'number' && parsed.exp > Date.now();
  } catch {
    return false;
  }
}

export async function isAdminConfigured(): Promise<{ configured: boolean; envLocked: boolean }> {
  if (process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.trim().length > 0) {
    return { configured: true, envLocked: true };
  }
  const hash = await getStoredPasscodeHash();
  return { configured: Boolean(hash), envLocked: false };
}

export async function verifyAdminCredentials(passcode: string): Promise<boolean> {
  if (process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.trim().length > 0) {
    const a = Buffer.from(passcode);
    const b = Buffer.from(process.env.ADMIN_PASSWORD.trim());
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  const hash = await getStoredPasscodeHash();
  if (!hash) return false;
  return verifyPasscode(passcode, hash);
}
