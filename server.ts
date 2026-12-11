import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import { VALID_PROJECT_CATEGORIES } from './server/seedData.ts';
import { fetchGitHubRepos, mergeGitHubRepos } from './server/githubSync.ts';
import {
  clearDeletedRepoNames,
  createAdminSessionToken,
  createCertificationItem,
  createContactMessageItem,
  createProjectItem,
  createSkillCategoryItem,
  deleteCertificationItem,
  deleteContactMessageItem,
  deleteProjectItem,
  deleteSkillCategoryItem,
  findCertificationById,
  findProjectById,
  findSkillCategoryById,
  getMediaAsset,
  getPortfolioSnapshot,
  hashPasscode,
  isAdminConfigured,
  isMongoEnabled,
  saveAdminPasscodeHash,
  saveGitHubSyncState,
  saveMediaAsset,
  saveProfileData,
  sortProjectsByDate,
  updateCertificationItem,
  updateContactMessageStatus,
  updateProjectItem,
  updateSkillCategoryItem,
  verifyAdminCredentials,
  verifyAdminSessionToken,
} from './server/store.ts';
import type { ContactMessageItem, ProjectCategory } from './src/shared/types.ts';

const PORT = Number(process.env.PORT || 3000);
const ADMIN_COOKIE_NAME = 'portfolio_admin_session';
const SYNC_TTL_MS = 5 * 60_000; // Refresh GitHub repositories at most every 5 minutes on public loads
let syncInFlight: Promise<{ added: number; updated: number }> | null = null;

function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<void>
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

function parseCookies(cookieHeader?: string): Record<string, string> {
  if (!cookieHeader) return {};
  const result: Record<string, string> = {};
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

function getAdminTokenFromReq(req: Request): string | undefined {
  const auth = req.headers.authorization;
  if (auth && auth.startsWith('Bearer ')) return auth.slice(7).trim();
  const cookies = parseCookies(req.headers.cookie);
  if (cookies[ADMIN_COOKIE_NAME]) return cookies[ADMIN_COOKIE_NAME];
  return undefined;
}

function isAllowedOrigin(origin: string | undefined, req: Request): boolean {
  if (!origin) return true;
  try {
    const parsed = new URL(origin);
    const reqHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
    if (reqHost && parsed.host === reqHost) {
      return true;
    }

    const configured = (process.env.ALLOWED_ORIGINS || '')
      .split(',')
      .map((s) => s.trim().replace(/\/+$/, ''))
      .filter(Boolean);

    const defaults = [
      'https://portfolio-public-black.vercel.app',
      'https://portfolio-admin-theta-rouge.vercel.app',
      process.env.APP_URL ? process.env.APP_URL.trim().replace(/\/+$/, '') : '',
    ].filter(Boolean);

    const normalizedOrigin = `${parsed.protocol}//${parsed.host}`;
    if (configured.includes(normalizedOrigin) || defaults.includes(normalizedOrigin)) {
      return true;
    }

    if (
      parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1' ||
      parsed.hostname.endsWith('.vercel.app') ||
      parsed.hostname.endsWith('.run.app')
    ) {
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

async function requireAdmin(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const origin = req.headers.origin;
    if (
      origin &&
      (req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH' || req.method === 'DELETE') &&
      !isAllowedOrigin(origin, req)
    ) {
      res.status(403).json({ error: 'Cross-origin request rejected.' });
      return;
    }
    const token = getAdminTokenFromReq(req);
    const ok = await verifyAdminSessionToken(token);
    if (!ok) {
      res.status(401).json({ error: 'Unauthorized. Please sign in to the Admin Panel.' });
      return;
    }
    next();
  } catch (err) {
    next(err);
  }
}

async function runGitHubSync(
  force = false,
  overrideUsername?: string
): Promise<{ added: number; updated: number }> {
  if (syncInFlight) {
    return syncInFlight;
  }

  const snapshot = await getPortfolioSnapshot();
  const username = (overrideUsername || snapshot.profile.githubUsername || 'Mohammad-Arifain-200').trim();
  const lastMs = snapshot.githubSync.lastSyncedAt
    ? new Date(snapshot.githubSync.lastSyncedAt).getTime()
    : 0;

  if (!force && lastMs > 0 && Date.now() - lastMs < SYNC_TTL_MS && !overrideUsername) {
    return { added: 0, updated: 0 };
  }

  syncInFlight = (async () => {
    try {
      const repos = await fetchGitHubRepos(username);
      const latest = await getPortfolioSnapshot();
      const { projects, added, updated } = await mergeGitHubRepos(
        latest.projects,
        repos,
        username,
        latest.deletedRepoNames
      );
      await saveGitHubSyncState({
        projects,
        overrideUsername,
        githubSync: {
          username,
          lastSyncedAt: new Date().toISOString(),
          totalRepos: repos.length,
          autoSyncEnabled: true,
          syncError: null,
        },
      });
      return { added, updated };
    } catch (err) {
      const latest = await getPortfolioSnapshot().catch(() => snapshot);
      await saveGitHubSyncState({
        githubSync: {
          ...latest.githubSync,
          username,
          syncError: err instanceof Error ? err.message : 'GitHub sync failed',
        },
      }).catch(() => undefined);
      return { added: 0, updated: 0 };
    } finally {
      syncInFlight = null;
    }
  })();

  return syncInFlight;
}

async function dispatchContactEmailInBackground(
  msg: ContactMessageItem,
  recipientEmail: string
): Promise<void> {
  if (!recipientEmail) return;

  const resendKey = process.env.RESEND_API_KEY;
  if (resendKey) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: process.env.RESEND_FROM || 'Portfolio Contact <onboarding@resend.dev>',
          to: [recipientEmail],
          reply_to: msg.email,
          subject: `[Portfolio] ${msg.subject}`,
          text: `From: ${msg.name} <${msg.email}>\nSubject: ${msg.subject}\n\n${msg.message}`,
        }),
        signal: controller.signal,
      });
      if (res.ok) return;
    } catch {
      // fall through to FormSubmit background relay
    } finally {
      clearTimeout(timer);
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    await fetch(`https://formsubmit.co/ajax/${encodeURIComponent(recipientEmail)}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        name: msg.name,
        email: msg.email,
        _subject: `[Portfolio] ${msg.subject}`,
        message: msg.message,
        _template: 'table',
      }),
      signal: controller.signal,
    });
  } catch {
    // Message is already safely persisted in database
  } finally {
    clearTimeout(timer);
  }
}

let cachedAppPromise: Promise<Express> | null = null;

function buildCookieOptions(req: Request) {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  return {
    httpOnly: true,
    sameSite: (isHttps ? 'none' : 'lax') as 'none' | 'lax',
    secure: isHttps,
    partitioned: isHttps,
    path: '/',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  };
}

function setNoCacheHeaders(res: Response): void {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
}

export function createExpressApp(): Promise<Express> {
  if (cachedAppPromise) return cachedAppPromise;

  cachedAppPromise = (async () => {
    const app = express();
    app.set('trust proxy', true);

    app.use((req: Request, res: Response, next: NextFunction) => {
      const origin = req.headers.origin;
      if (origin && isAllowedOrigin(origin, req)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Credentials', 'true');
        res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization,X-Requested-With');
      }
      if (req.method === 'OPTIONS') {
        res.status(204).end();
        return;
      }
      next();
    });

    app.use(
      express.json({
        limit: '8mb',
        verify: (req, _res, buf) => {
          (req as Request & { rawBody?: Buffer }).rawBody = buf;
        },
      })
    );

    // Health check endpoint (read-only, no secrets)
    app.get('/api/health', (_req: Request, res: Response) => {
      setNoCacheHeaders(res);
      res.json({
        ok: true,
        storage: isMongoEnabled() ? 'mongodb' : process.env.VERCEL ? 'unconfigured' : 'local-json',
      });
    });

    // --- PUBLIC PORTFOLIO ROUTES ---
    app.get(
      '/api/public/portfolio',
      asyncHandler(async (_req: Request, res: Response) => {
        setNoCacheHeaders(res);
        const snapshot = await getPortfolioSnapshot();
        const lastMs = snapshot.githubSync.lastSyncedAt
          ? new Date(snapshot.githubSync.lastSyncedAt).getTime()
          : 0;

        // Only run bounded GitHub sync on initial never-synced DB; otherwise refresh gently in background
        if (lastMs === 0) {
          await Promise.race([
            runGitHubSync(true).catch(() => ({ added: 0, updated: 0 })),
            new Promise((resolve) => setTimeout(resolve, 2500)),
          ]);
        } else if (Date.now() - lastMs >= SYNC_TTL_MS) {
          void runGitHubSync(false).catch(() => undefined);
        }

        const fresh = await getPortfolioSnapshot();
        const visibleProjects = sortProjectsByDate(fresh.projects.filter((p) => p.isVisible));
        const visibleSkills = fresh.skills
          .filter((s) => s.isVisible)
          .sort((a, b) => a.order - b.order);
        const visibleCertifications = fresh.certifications
          .filter((c) => c.isVisible)
          .sort((a, b) => a.order - b.order);

        res.json({
          profile: fresh.profile,
          projects: visibleProjects,
          totalProjectsCount: visibleProjects.length,
          skills: visibleSkills,
          certifications: visibleCertifications,
          githubSync: fresh.githubSync,
        });
      })
    );

    app.post(
      '/api/public/contact',
      asyncHandler(async (req: Request, res: Response) => {
        setNoCacheHeaders(res);
        const body = (req.body || {}) as {
          name?: unknown;
          email?: unknown;
          subject?: unknown;
          message?: unknown;
          website?: unknown;
        };

        if (typeof body.website === 'string' && body.website.trim().length > 0) {
          res.status(200).json({
            ok: true,
            savedToDb: false,
            delivered: true,
            message: 'Thank you! Your message has been received.',
          });
          return;
        }

        const name = typeof body.name === 'string' ? body.name.trim() : '';
        const email = typeof body.email === 'string' ? body.email.trim() : '';
        const subject = typeof body.subject === 'string' ? body.subject.trim() : '';
        const message = typeof body.message === 'string' ? body.message.trim() : '';

        if (!name || !email || !subject || !message) {
          res.status(400).json({ error: 'Please complete all required fields before sending.' });
          return;
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          res.status(400).json({ error: 'Please enter a valid email address.' });
          return;
        }
        if (message.length < 10) {
          res.status(400).json({ error: 'Please write a message of at least 10 characters.' });
          return;
        }

        const newMsg: ContactMessageItem = {
          id: `msg-${crypto.randomUUID()}`,
          name: name.slice(0, 120),
          email: email.slice(0, 160),
          subject: subject.slice(0, 200),
          message: message.slice(0, 4000),
          status: 'unread',
          createdAt: new Date().toISOString(),
        };

        const recipientEmail = await createContactMessageItem(newMsg);

        res.status(201).json({
          ok: true,
          savedToDb: true,
          delivered: true,
          recipientEmail,
          message: `Thank you, ${newMsg.name}. Your message has been sent and delivered!`,
        });

        setImmediate(() => {
          void dispatchContactEmailInBackground(newMsg, recipientEmail);
        });
      })
    );

    const LEGACY_MEDIA_FILES: Record<string, { file: string; mime: string }> = {
      'med-dc90494c75a873b5': { file: 'pothik.webp', mime: 'image/webp' },
      'med-a225e5edd9a7e44a': { file: 'uddomi-client.webp', mime: 'image/webp' },
      'med-43f1bf8773bfa2a6': { file: 'devconf.webp', mime: 'image/webp' },
      'med-3321320bfcef1115': { file: 'mind-game.webp', mime: 'image/webp' },
      'med-67320cd541ce5334': { file: 'calculator.png', mime: 'image/png' },
      'med-be804259b7539b0e': { file: 'fitlog.webp', mime: 'image/webp' },
      'med-fb09f4ef6417c12f': { file: 'devstack.webp', mime: 'image/webp' },
    };

    app.get(
      '/api/public/media/:id',
      asyncHandler(async (req: Request, res: Response) => {
        const id = String(req.params.id || '').replace(/[^a-zA-Z0-9_-]/g, '');
        if (!id) {
          res.status(404).end();
          return;
        }

        const shouldDownload = req.query.download === '1';
        const requestedName =
          typeof req.query.filename === 'string'
            ? req.query.filename.replace(/[^a-zA-Z0-9._-]/g, '_')
            : '';

        const asset = await getMediaAsset(id);
        if (asset) {
          res.setHeader('Content-Type', asset.mimeType);
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          if (shouldDownload) {
            const ext = asset.mimeType === 'application/pdf' ? 'pdf' : asset.mimeType.split('/')[1] || 'bin';
            const fileName = requestedName || `${id}.${ext}`;
            res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
          }
          res.send(Buffer.from(asset.dataBase64, 'base64'));
          return;
        }

        const cachedLegacy = LEGACY_MEDIA_FILES[id];
        if (cachedLegacy) {
          const baseDir = path.resolve(process.cwd(), 'public', 'assets', 'projects');
          const filePath = path.resolve(baseDir, cachedLegacy.file);
          if (filePath.startsWith(baseDir + path.sep) && fs.existsSync(filePath)) {
            res.setHeader('Content-Type', cachedLegacy.mime);
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
            res.sendFile(filePath);
            return;
          }
        }

        res.status(404).end();
      })
    );

    // --- GITHUB WEBHOOK RECEIVER ---
    app.post(
      '/api/webhooks/github',
      asyncHandler(async (req: Request, res: Response) => {
        const secret = process.env.GITHUB_WEBHOOK_SECRET;
        if (secret) {
          const signature = req.headers['x-hub-signature-256'];
          const rawBody = (req as Request & { rawBody?: Buffer }).rawBody;
          if (typeof signature !== 'string' || !rawBody) {
            res.status(401).json({ error: 'Missing webhook signature' });
            return;
          }
          const expected = `sha256=${crypto
            .createHmac('sha256', secret)
            .update(rawBody)
            .digest('hex')}`;
          const sigBuf = Buffer.from(signature);
          const expBuf = Buffer.from(expected);
          if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
            res.status(401).json({ error: 'Invalid webhook signature' });
            return;
          }
        }

        const result = await runGitHubSync(true);
        res.json({ ok: true, synced: true, ...result });
      })
    );

    // --- ADMIN AUTH ROUTES ---
    app.get(
      '/api/admin/auth/status',
      asyncHandler(async (req: Request, res: Response) => {
        setNoCacheHeaders(res);
        const { configured, envLocked } = await isAdminConfigured();
        const token = getAdminTokenFromReq(req);
        const authenticated = await verifyAdminSessionToken(token);
        res.json({ configured, authenticated, envLocked });
      })
    );

    app.post(
      '/api/admin/auth/setup',
      asyncHandler(async (req: Request, res: Response) => {
        setNoCacheHeaders(res);
        const { configured, envLocked } = await isAdminConfigured();
        if (configured || envLocked) {
          res.status(400).json({ error: 'Admin passcode is already configured.' });
          return;
        }
        const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
        if (passcode.length < 4) {
          res.status(400).json({ error: 'Passcode must be at least 4 characters.' });
          return;
        }

        await saveAdminPasscodeHash(hashPasscode(passcode));
        const token = await createAdminSessionToken();
        res.cookie(ADMIN_COOKIE_NAME, token, buildCookieOptions(req));
        res.json({ ok: true, token });
      })
    );

    app.post(
      '/api/admin/auth/login',
      asyncHandler(async (req: Request, res: Response) => {
        setNoCacheHeaders(res);
        const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
        const valid = passcode ? await verifyAdminCredentials(passcode) : false;
        if (!valid) {
          res.status(401).json({ error: 'Incorrect admin passcode.' });
          return;
        }
        const token = await createAdminSessionToken();
        res.cookie(ADMIN_COOKIE_NAME, token, buildCookieOptions(req));
        res.json({ ok: true, token });
      })
    );

    app.post('/api/admin/auth/logout', (req: Request, res: Response) => {
      setNoCacheHeaders(res);
      const opts = buildCookieOptions(req);
      res.clearCookie(ADMIN_COOKIE_NAME, {
        path: opts.path,
        sameSite: opts.sameSite,
        secure: opts.secure,
      });
      res.json({ ok: true });
    });

    // --- PROTECTED ADMIN PORTFOLIO & GITHUB MANAGEMENT ROUTES ---
    app.get(
      '/api/admin/portfolio',
      requireAdmin,
      asyncHandler(async (req: Request, res: Response) => {
        setNoCacheHeaders(res);
        const initial = await getPortfolioSnapshot();
        if (!initial.githubSync.lastSyncedAt) {
          await Promise.race([
            runGitHubSync(true).catch(() => ({ added: 0, updated: 0 })),
            new Promise((resolve) => setTimeout(resolve, 2500)),
          ]);
        }

        const snapshot = await getPortfolioSnapshot();
        const baseUrl = process.env.APP_URL || `${req.protocol}://${req.get('host')}`;
        res.json({
          profile: snapshot.profile,
          projects: sortProjectsByDate(snapshot.projects),
          skills: [...snapshot.skills].sort((a, b) => a.order - b.order),
          certifications: [...snapshot.certifications].sort((a, b) => a.order - b.order),
          messages: snapshot.messages,
          githubSync: snapshot.githubSync,
          webhookUrl: `${baseUrl.replace(/\/+$/, '')}/api/webhooks/github`,
        });
      })
    );

    app.post(
      '/api/admin/github/sync',
      requireAdmin,
      asyncHandler(async (req: Request, res: Response) => {
        setNoCacheHeaders(res);
        const username =
          typeof req.body?.username === 'string' && req.body.username.trim().length > 0
            ? req.body.username.trim()
            : undefined;
        if (req.body?.restoreDeleted === true) {
          await clearDeletedRepoNames();
        }
        const { added, updated } = await runGitHubSync(true, username);
        const snapshot = await getPortfolioSnapshot();
        const baseUrl = process.env.APP_URL || `${req.protocol}://${req.get('host')}`;
        res.json({
          ok: true,
          added,
          updated,
          portfolio: {
            profile: snapshot.profile,
            projects: sortProjectsByDate(snapshot.projects),
            skills: [...snapshot.skills].sort((a, b) => a.order - b.order),
            certifications: [...snapshot.certifications].sort((a, b) => a.order - b.order),
            messages: snapshot.messages,
            githubSync: snapshot.githubSync,
            webhookUrl: `${baseUrl.replace(/\/+$/, '')}/api/webhooks/github`,
          },
        });
      })
    );

    app.post(
      '/api/admin/media',
      requireAdmin,
      asyncHandler(async (req: Request, res: Response) => {
        setNoCacheHeaders(res);
        const dataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl.trim() : '';
        const match = /^data:(image\/(?:png|jpeg|jpg|webp|gif)|application\/pdf);base64,([A-Za-z0-9+/=]+)$/.exec(
          dataUrl
        );
        if (!match) {
          res.status(400).json({ error: 'Please upload a valid PNG, JPG, WebP, GIF image, or PDF.' });
          return;
        }
        const mimeType = match[1] === 'image/jpg' ? 'image/jpeg' : match[1];
        const dataBase64 = match[2];
        if (Buffer.byteLength(dataBase64, 'base64') > 5 * 1024 * 1024) {
          res.status(400).json({ error: 'Uploaded file must be under 5 MB.' });
          return;
        }
        const id = `med-${crypto.randomBytes(8).toString('hex')}`;
        await saveMediaAsset({
          id,
          mimeType,
          dataBase64,
          createdAt: new Date().toISOString(),
        });
        res.status(201).json({ ok: true, url: `/api/public/media/${id}` });
      })
    );

    app.post(
      '/api/admin/projects',
      requireAdmin,
      asyncHandler(async (req: Request, res: Response) => {
        setNoCacheHeaders(res);
        const body = req.body || {};
        const title = typeof body.title === 'string' ? body.title.trim() : '';
        if (!title) {
          res.status(400).json({ error: 'Project title is required.' });
          return;
        }
        const slug =
          (typeof body.name === 'string' && body.name.trim()) ||
          title
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '') ||
          `project-${Date.now()}`;
        const category: ProjectCategory =
          typeof body.category === 'string' &&
          VALID_PROJECT_CATEGORIES.includes(body.category as ProjectCategory)
            ? (body.category as ProjectCategory)
            : 'Full Stack';
        const nowIso = new Date().toISOString();
        const repoDate =
          typeof body.repoUpdatedAt === 'string' && !Number.isNaN(Date.parse(body.repoUpdatedAt))
            ? new Date(body.repoUpdatedAt).toISOString()
            : nowIso;

        const created = await createProjectItem({
          id: `proj-${crypto.randomBytes(6).toString('hex')}`,
          name: slug,
          title,
          description:
            typeof body.description === 'string' && body.description.trim()
              ? body.description.trim()
              : 'Custom portfolio project.',
          category,
          categoryLocked: true,
          language: typeof body.language === 'string' ? body.language.trim() : 'TypeScript',
          topics: Array.isArray(body.topics)
            ? body.topics
                .filter((t: unknown): t is string => typeof t === 'string' && t.trim().length > 0)
                .map((t: string) => t.trim())
            : [],
          githubUrl: typeof body.githubUrl === 'string' ? body.githubUrl.trim() : '',
          liveUrl: typeof body.liveUrl === 'string' ? body.liveUrl.trim() : '',
          imageUrl: typeof body.imageUrl === 'string' ? body.imageUrl.trim() : '',
          stargazersCount: 0,
          forksCount: 0,
          archived: false,
          featured: Boolean(body.featured),
          isVisible: typeof body.isVisible === 'boolean' ? body.isVisible : true,
          autoSynced: false,
          order: 0,
          repoUpdatedAt: repoDate,
          createdAt: nowIso,
          updatedAt: nowIso,
        });

        res.status(201).json({ ok: true, project: created });
      })
    );

    app.patch(
      '/api/admin/projects/:id',
      requireAdmin,
      asyncHandler(async (req: Request, res: Response) => {
        setNoCacheHeaders(res);
        const id = String(req.params.id);
        const current = await findProjectById(id);
        if (!current) {
          res.status(404).json({ error: 'Project not found.' });
          return;
        }

        const patch = req.body || {};
        const hasCategoryChange =
          typeof patch.category === 'string' &&
          VALID_PROJECT_CATEGORIES.includes(patch.category as ProjectCategory) &&
          patch.category !== current.category;
        const nextCategory = hasCategoryChange
          ? (patch.category as ProjectCategory)
          : current.category;
        const nextCategoryLocked =
          typeof patch.categoryLocked === 'boolean'
            ? patch.categoryLocked
            : hasCategoryChange
            ? true
            : current.categoryLocked;
        const nextRepoUpdatedAt =
          typeof patch.repoUpdatedAt === 'string' && !Number.isNaN(Date.parse(patch.repoUpdatedAt))
            ? new Date(patch.repoUpdatedAt).toISOString()
            : current.repoUpdatedAt;

        const updatedProject = await updateProjectItem(id, {
          ...current,
          title: typeof patch.title === 'string' ? patch.title.trim() || current.title : current.title,
          description:
            typeof patch.description === 'string' ? patch.description.trim() : current.description,
          category: nextCategory,
          categoryLocked: nextCategoryLocked,
          language: typeof patch.language === 'string' ? patch.language.trim() : current.language,
          featured: typeof patch.featured === 'boolean' ? patch.featured : current.featured,
          isVisible: typeof patch.isVisible === 'boolean' ? patch.isVisible : current.isVisible,
          githubUrl: typeof patch.githubUrl === 'string' ? patch.githubUrl.trim() : current.githubUrl,
          liveUrl: typeof patch.liveUrl === 'string' ? patch.liveUrl.trim() : current.liveUrl,
          imageUrl: typeof patch.imageUrl === 'string' ? patch.imageUrl.trim() : current.imageUrl,
          order:
            typeof patch.order === 'number' && Number.isFinite(patch.order)
              ? patch.order
              : current.order,
          repoUpdatedAt: nextRepoUpdatedAt,
          topics: Array.isArray(patch.topics)
            ? patch.topics.filter((t: unknown): t is string => typeof t === 'string')
            : current.topics,
          updatedAt: new Date().toISOString(),
        });

        res.json({ ok: true, project: updatedProject });
      })
    );

    app.delete(
      '/api/admin/projects/:id',
      requireAdmin,
      asyncHandler(async (req: Request, res: Response) => {
        setNoCacheHeaders(res);
        const id = String(req.params.id);
        const deleted = await deleteProjectItem(id);
        if (!deleted) {
          res.status(404).json({ error: 'Project not found.' });
          return;
        }
        res.json({ ok: true });
      })
    );

    app.patch(
      '/api/admin/profile',
      requireAdmin,
      asyncHandler(async (req: Request, res: Response) => {
        setNoCacheHeaders(res);
        const patch = req.body || {};

        const updatedProfile = await saveProfileData((current) => {
          const next = structuredClone(current);
          const allowedStringFields = [
            'brandName',
            'fullName',
            'roleHeadline',
            'heroSummary',
            'avatarPath',
            'cvPdfPath',
            'cvDownloadName',
            'aboutParagraph',
            'careerGoals',
            'githubUsername',
            'githubUrl',
            'linkedinUrl',
            'email',
            'phone',
            'location',
            'availabilityBadge',
          ] as const;

          const allowedBoolFields = [
            'showAboutSection',
            'showEducationSection',
            'showExperienceSection',
            'showProjectsSection',
            'showSkillsSection',
            'showContactSection',
          ] as const;

          for (const key of allowedStringFields) {
            if (typeof patch[key] === 'string') {
              next[key] = patch[key].trim();
            }
          }
          for (const key of allowedBoolFields) {
            if (typeof patch[key] === 'boolean') {
              next[key] = patch[key];
            }
          }

          if (patch.stats && typeof patch.stats === 'object') {
            if (typeof patch.stats.expectedGraduation === 'string') {
              next.stats.expectedGraduation = patch.stats.expectedGraduation.trim();
            }
            if (typeof patch.stats.internshipsCompleted === 'string') {
              next.stats.internshipsCompleted = patch.stats.internshipsCompleted.trim();
            }
          }

          if (Array.isArray(patch.strengths)) {
            next.strengths = patch.strengths
              .filter((s: unknown): s is string => typeof s === 'string' && s.trim().length > 0)
              .map((s: string) => s.trim());
          }

          if (patch.education && typeof patch.education === 'object') {
            const edu = patch.education;
            const eduStrings = [
              'degree',
              'institution',
              'department',
              'location',
              'expected',
              'status',
              'hscTitle',
              'hscInstitution',
              'hscYear',
              'description',
              'securityFocus',
            ] as const;
            for (const k of eduStrings) {
              if (typeof edu[k] === 'string') {
                next.education[k] = edu[k].trim();
              }
            }
            if (Array.isArray(edu.keyAreasLeft)) {
              next.education.keyAreasLeft = edu.keyAreasLeft
                .filter((s: unknown): s is string => typeof s === 'string' && s.trim().length > 0)
                .map((s: string) => s.trim());
            }
            if (Array.isArray(edu.keyAreasRight)) {
              next.education.keyAreasRight = edu.keyAreasRight
                .filter((s: unknown): s is string => typeof s === 'string' && s.trim().length > 0)
                .map((s: string) => s.trim());
            }
          }

          if (patch.experience && typeof patch.experience === 'object') {
            const exp = patch.experience;
            const expStrings = ['title', 'subtitle', 'period', 'location', 'description'] as const;
            for (const k of expStrings) {
              if (typeof exp[k] === 'string') {
                next.experience[k] = exp[k].trim();
              }
            }
            if (Array.isArray(exp.highlights)) {
              next.experience.highlights = exp.highlights
                .filter((s: unknown): s is string => typeof s === 'string' && s.trim().length > 0)
                .map((s: string) => s.trim());
            }
            if (Array.isArray(exp.stack)) {
              next.experience.stack = exp.stack
                .filter((s: unknown): s is string => typeof s === 'string' && s.trim().length > 0)
                .map((s: string) => s.trim());
            }
          }

          if (Array.isArray(patch.researchPapers)) {
            next.researchPapers = patch.researchPapers
              .filter((p: unknown): p is Record<string, unknown> => Boolean(p && typeof p === 'object'))
              .map((p: Record<string, unknown>) => ({
                id:
                  typeof p.id === 'string' && p.id.trim()
                    ? p.id.trim()
                    : `paper-${crypto.randomBytes(5).toString('hex')}`,
                title: typeof p.title === 'string' ? p.title.trim() : '',
                authors: typeof p.authors === 'string' ? p.authors.trim() : '',
                venue: typeof p.venue === 'string' ? p.venue.trim() : '',
                year: typeof p.year === 'string' ? p.year.trim() : '',
                abstract: typeof p.abstract === 'string' ? p.abstract.trim() : '',
                paperUrl: typeof p.paperUrl === 'string' ? p.paperUrl.trim() : '',
              }))
              .filter((p: { title: string }) => p.title.length > 0);
          }

          return next;
        });

        res.json({ ok: true, profile: updatedProfile });
      })
    );

    // --- CERTIFICATIONS CRUD ---
    app.post(
      '/api/admin/certifications',
      requireAdmin,
      asyncHandler(async (req: Request, res: Response) => {
        setNoCacheHeaders(res);
        const body = req.body || {};
        const title = typeof body.title === 'string' ? body.title.trim() : '';
        if (!title) {
          res.status(400).json({ error: 'Certification title is required.' });
          return;
        }
        const snapshot = await getPortfolioSnapshot();
        const maxOrder = snapshot.certifications.reduce((m, c) => Math.max(m, c.order), 0);
        const created = await createCertificationItem({
          id: `cert-${crypto.randomBytes(6).toString('hex')}`,
          title,
          issuer: typeof body.issuer === 'string' ? body.issuer.trim() : '',
          issuedDate: typeof body.issuedDate === 'string' ? body.issuedDate.trim() : '',
          verificationNo: typeof body.verificationNo === 'string' ? body.verificationNo.trim() : '',
          headOfDepartment:
            typeof body.headOfDepartment === 'string' ? body.headOfDepartment.trim() : '',
          description: typeof body.description === 'string' ? body.description.trim() : '',
          imagePath: typeof body.imagePath === 'string' ? body.imagePath.trim() : '',
          tags: Array.isArray(body.tags)
            ? body.tags
                .filter((t: unknown): t is string => typeof t === 'string' && t.trim().length > 0)
                .map((t: string) => t.trim())
            : [],
          isVisible: typeof body.isVisible === 'boolean' ? body.isVisible : true,
          order: maxOrder + 1,
        });
        res.status(201).json({ ok: true, certification: created });
      })
    );

    app.patch(
      '/api/admin/certifications/:id',
      requireAdmin,
      asyncHandler(async (req: Request, res: Response) => {
        setNoCacheHeaders(res);
        const id = String(req.params.id);
        const cur = await findCertificationById(id);
        if (!cur) {
          res.status(404).json({ error: 'Certification not found.' });
          return;
        }
        const patch = req.body || {};
        const updated = await updateCertificationItem(id, {
          ...cur,
          title: typeof patch.title === 'string' ? patch.title.trim() || cur.title : cur.title,
          issuer: typeof patch.issuer === 'string' ? patch.issuer.trim() : cur.issuer,
          issuedDate: typeof patch.issuedDate === 'string' ? patch.issuedDate.trim() : cur.issuedDate,
          verificationNo:
            typeof patch.verificationNo === 'string'
              ? patch.verificationNo.trim()
              : cur.verificationNo,
          headOfDepartment:
            typeof patch.headOfDepartment === 'string'
              ? patch.headOfDepartment.trim()
              : cur.headOfDepartment,
          description:
            typeof patch.description === 'string' ? patch.description.trim() : cur.description,
          imagePath: typeof patch.imagePath === 'string' ? patch.imagePath.trim() : cur.imagePath,
          tags: Array.isArray(patch.tags)
            ? patch.tags
                .filter((t: unknown): t is string => typeof t === 'string' && t.trim().length > 0)
                .map((t: string) => t.trim())
            : cur.tags,
          isVisible: typeof patch.isVisible === 'boolean' ? patch.isVisible : cur.isVisible,
          order:
            typeof patch.order === 'number' && Number.isFinite(patch.order)
              ? patch.order
              : cur.order,
        });
        res.json({ ok: true, certification: updated });
      })
    );

    app.delete(
      '/api/admin/certifications/:id',
      requireAdmin,
      asyncHandler(async (req: Request, res: Response) => {
        setNoCacheHeaders(res);
        const id = String(req.params.id);
        const deleted = await deleteCertificationItem(id);
        if (!deleted) {
          res.status(404).json({ error: 'Certification not found.' });
          return;
        }
        res.json({ ok: true });
      })
    );

    // --- SKILLS CRUD ---
    const VALID_SKILL_ICONS = new Set(['code', 'layout', 'database', 'server', 'wrench', 'cubes']);

    app.post(
      '/api/admin/skills',
      requireAdmin,
      asyncHandler(async (req: Request, res: Response) => {
        setNoCacheHeaders(res);
        const body = req.body || {};
        const category = typeof body.category === 'string' ? body.category.trim() : '';
        if (!category) {
          res.status(400).json({ error: 'Skill category name is required.' });
          return;
        }
        const snapshot = await getPortfolioSnapshot();
        const maxOrder = snapshot.skills.reduce((m, s) => Math.max(m, s.order), 0);
        const iconName =
          typeof body.iconName === 'string' && VALID_SKILL_ICONS.has(body.iconName)
            ? (body.iconName as 'code' | 'layout' | 'database' | 'server' | 'wrench' | 'cubes')
            : 'code';
        const items = Array.isArray(body.items)
          ? body.items
              .map((item: unknown) =>
                typeof item === 'string'
                  ? { name: item.trim(), slug: '' }
                  : item &&
                    typeof item === 'object' &&
                    typeof (item as { name?: unknown }).name === 'string'
                  ? {
                      name: String((item as { name: string }).name).trim(),
                      slug:
                        typeof (item as { slug?: unknown }).slug === 'string'
                          ? String((item as { slug: string }).slug).trim()
                          : '',
                    }
                  : null
              )
              .filter(
                (x: { name: string; slug: string } | null): x is { name: string; slug: string } =>
                  Boolean(x && x.name)
              )
          : [];

        const created = await createSkillCategoryItem({
          id: `skill-${crypto.randomBytes(6).toString('hex')}`,
          category,
          iconName,
          items,
          isVisible: typeof body.isVisible === 'boolean' ? body.isVisible : true,
          order: maxOrder + 1,
        });
        res.status(201).json({ ok: true, skill: created });
      })
    );

    app.patch(
      '/api/admin/skills/:id',
      requireAdmin,
      asyncHandler(async (req: Request, res: Response) => {
        setNoCacheHeaders(res);
        const id = String(req.params.id);
        const cur = await findSkillCategoryById(id);
        if (!cur) {
          res.status(404).json({ error: 'Skill category not found.' });
          return;
        }
        const patch = req.body || {};
        const items = Array.isArray(patch.items)
          ? patch.items
              .map((item: unknown) =>
                typeof item === 'string'
                  ? { name: item.trim(), slug: '' }
                  : item &&
                    typeof item === 'object' &&
                    typeof (item as { name?: unknown }).name === 'string'
                  ? {
                      name: String((item as { name: string }).name).trim(),
                      slug:
                        typeof (item as { slug?: unknown }).slug === 'string'
                          ? String((item as { slug: string }).slug).trim()
                          : '',
                    }
                  : null
              )
              .filter(
                (x: { name: string; slug: string } | null): x is { name: string; slug: string } =>
                  Boolean(x && x.name)
              )
          : cur.items;

        const updated = await updateSkillCategoryItem(id, {
          ...cur,
          category:
            typeof patch.category === 'string' ? patch.category.trim() || cur.category : cur.category,
          iconName:
            typeof patch.iconName === 'string' && VALID_SKILL_ICONS.has(patch.iconName)
              ? (patch.iconName as typeof cur.iconName)
              : cur.iconName,
          items,
          isVisible: typeof patch.isVisible === 'boolean' ? patch.isVisible : cur.isVisible,
          order:
            typeof patch.order === 'number' && Number.isFinite(patch.order)
              ? patch.order
              : cur.order,
        });
        res.json({ ok: true, skill: updated });
      })
    );

    app.delete(
      '/api/admin/skills/:id',
      requireAdmin,
      asyncHandler(async (req: Request, res: Response) => {
        setNoCacheHeaders(res);
        const id = String(req.params.id);
        const deleted = await deleteSkillCategoryItem(id);
        if (!deleted) {
          res.status(404).json({ error: 'Skill category not found.' });
          return;
        }
        res.json({ ok: true });
      })
    );

    app.patch(
      '/api/admin/messages/:id',
      requireAdmin,
      asyncHandler(async (req: Request, res: Response) => {
        setNoCacheHeaders(res);
        const id = String(req.params.id);
        const status = req.body?.status;
        if (status !== 'unread' && status !== 'read' && status !== 'archived') {
          res.status(400).json({ error: 'Invalid status' });
          return;
        }
        const message = await updateContactMessageStatus(id, status);
        if (!message) {
          res.status(404).json({ error: 'Message not found' });
          return;
        }
        res.json({ ok: true, message });
      })
    );

    app.delete(
      '/api/admin/messages/:id',
      requireAdmin,
      asyncHandler(async (req: Request, res: Response) => {
        setNoCacheHeaders(res);
        const id = String(req.params.id);
        await deleteContactMessageItem(id);
        res.json({ ok: true });
      })
    );

    // JSON Error Handler (prevents Vercel serverless timeouts or HTML error pages on /api/*)
    app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
      if (!req.path.startsWith('/api/')) {
        next(err);
        return;
      }
      const message = err instanceof Error ? err.message : 'Internal server error';
      const isDbConnErr =
        message.includes('MONGODB_URI') ||
        message.includes('ECONNREFUSED') ||
        message.includes('Server selection timed out') ||
        message.includes('Mongo');
      console.error('[API Error]', req.method, req.path, message);
      res.status(isDbConnErr ? 503 : 500).json({
        error: isDbConnErr
          ? `Database connection failed: ${message}`
          : message,
      });
    });

    // --- VITE DEV / STATIC PROD MIDDLEWARE ---
    if (!process.env.VERCEL) {
      const distPath = path.resolve(process.cwd(), 'dist');
      const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(distPath);

      if (isProd) {
        app.use(express.static(distPath));
        app.get('{*splat}', (_req: Request, res: Response) => {
          res.sendFile(path.join(distPath, 'index.html'));
        });
      } else {
        const { createServer: createViteServer } = await import('vite');
        const vite = await createViteServer({
          server: { middlewareMode: true },
          appType: 'spa',
        });
        app.use(vite.middlewares);
      }
    }

    return app;
  })();

  return cachedAppPromise;
}

if (!process.env.VERCEL) {
  void createExpressApp().then((app) => {
    app.listen(PORT, '0.0.0.0', () => {
      console.log(`Portfolio server running at http://localhost:${PORT}`);
    });
  });
}
