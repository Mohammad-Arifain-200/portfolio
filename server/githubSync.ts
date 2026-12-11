import type { ProjectCategory, ProjectItem } from '../src/shared/types.ts';

export const CLASSIFIER_VERSION = 2;

export interface GitHubRepoRaw {
  id: number;
  name: string;
  full_name: string;
  description: string | null;
  html_url: string;
  homepage: string | null;
  language: string | null;
  topics?: string[];
  size?: number;
  default_branch?: string;
  stargazers_count: number;
  forks_count: number;
  archived: boolean;
  fork: boolean;
  pushed_at: string;
  updated_at: string;
  created_at: string;
}

interface RepoInspectionSignals {
  rootFiles: Set<string>;
  rootDirs: Set<string>;
  deps: Set<string>;
  scriptsText: string;
  readmeSnippet: string;
}

function getGitHubHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'Arifain-Portfolio-Sync/2.0',
  };
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }
  return headers;
}

async function fetchJsonWithTimeout<T>(url: string, headers: Record<string, string>, timeoutMs = 4000): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers, signal: controller.signal });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchTextWithTimeout(url: string, headers: Record<string, string>, timeoutMs = 3500): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers, signal: controller.signal });
    if (!res.ok) return '';
    return await res.text();
  } catch {
    return '';
  } finally {
    clearTimeout(timer);
  }
}

async function inspectRepoContents(owner: string, repo: GitHubRepoRaw): Promise<RepoInspectionSignals> {
  const headers = getGitHubHeaders();
  const branch = repo.default_branch || 'main';
  const rootFiles = new Set<string>();
  const rootDirs = new Set<string>();
  const deps = new Set<string>();
  let scriptsText = '';
  let readmeSnippet = '';

  const contents = await fetchJsonWithTimeout<Array<{ name: string; type: string; download_url?: string }>>(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo.name)}/contents`,
    headers,
    4000
  );

  if (Array.isArray(contents)) {
    for (const item of contents) {
      const lower = item.name.toLowerCase();
      if (item.type === 'dir') {
        rootDirs.add(lower);
      } else {
        rootFiles.add(lower);
      }
    }
  }

  const tasks: Promise<void>[] = [];

  if (rootFiles.has('package.json')) {
    tasks.push(
      (async () => {
        const pkgUrl = `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo.name)}/${encodeURIComponent(branch)}/package.json`;
        const raw = await fetchTextWithTimeout(pkgUrl, { 'User-Agent': headers['User-Agent'] });
        if (!raw) return;
        try {
          const pkg = JSON.parse(raw) as {
            dependencies?: Record<string, string>;
            devDependencies?: Record<string, string>;
            scripts?: Record<string, string>;
          };
          for (const d of Object.keys(pkg.dependencies || {})) deps.add(d.toLowerCase());
          for (const d of Object.keys(pkg.devDependencies || {})) deps.add(d.toLowerCase());
          if (pkg.scripts) {
            scriptsText = Object.values(pkg.scripts).join(' ').toLowerCase();
          }
        } catch {
          // ignore invalid package.json
        }
      })()
    );
  }

  if (rootFiles.has('readme.md')) {
    tasks.push(
      (async () => {
        const readmeUrl = `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo.name)}/${encodeURIComponent(branch)}/README.md`;
        const txt = await fetchTextWithTimeout(readmeUrl, { 'User-Agent': headers['User-Agent'] });
        readmeSnippet = txt.slice(0, 1200).toLowerCase();
      })()
    );
  }

  await Promise.all(tasks);

  return { rootFiles, rootDirs, deps, scriptsText, readmeSnippet };
}

export function classifyRepository(
  repo: {
    name: string;
    description: string;
    language: string;
    topics: string[];
  },
  signals?: RepoInspectionSignals
): ProjectCategory {
  const lowerName = repo.name.toLowerCase();
  const lowerTopics = repo.topics.map((t) => t.toLowerCase());
  const lowerDesc = repo.description.toLowerCase();
  const metaText = `${lowerName} ${lowerDesc} ${lowerTopics.join(' ')}`;

  // 1. Explicit UI/UX Design tags or keywords (name, topics, or description)
  const hasExplicitUiUx =
    lowerTopics.some((t) => ['ui-ux', 'ui_ux', 'uiux', 'ui-design', 'ux-design', 'figma', 'design-system', 'wireframe'].includes(t)) ||
    /(ui\/ux|ui-ux|ui_ux|figma|wireframe|prototype|mockup|design-system)/.test(metaText);

  if (hasExplicitUiUx) {
    return 'UI/UX Design';
  }

  // 2. Explicit Full Stack tags or keywords
  const hasExplicitFullStack =
    lowerTopics.some((t) => ['fullstack', 'full-stack', 'mern', 'pern'].includes(t)) ||
    /(fullstack|full-stack|\bmern\b|\bpern\b)/.test(metaText);

  if (hasExplicitFullStack) {
    return 'Full Stack';
  }

  // 3. Explicit split Client/Frontend vs Server/Backend naming or topics
  const hasClientName = /(^|[-_])(client|frontend)([-_]|$)/.test(lowerName);
  const hasServerName = /(^|[-_])(server|backend|api)([-_]|$)/.test(lowerName);

  if (hasServerName && !hasClientName) {
    return 'Backend';
  }
  if (hasClientName && !hasServerName) {
    return 'Frontend';
  }
  if (lowerTopics.includes('backend') && !lowerTopics.includes('frontend')) {
    return 'Backend';
  }
  if (lowerTopics.includes('frontend') && !lowerTopics.includes('backend')) {
    return 'Frontend';
  }

  // 4. Deep codebase inspection via package.json + root files/dirs
  if (signals) {
    const { rootFiles, rootDirs, deps, scriptsText, readmeSnippet } = signals;

    const frontendFrameworkDeps = [
      'react',
      'react-dom',
      'next',
      'vue',
      'nuxt',
      'svelte',
      '@sveltejs/kit',
      '@angular/core',
      'astro',
      'solid-js',
      '@vitejs/plugin-react',
    ];
    const hasFrontendFramework = frontendFrameworkDeps.some((d) => deps.has(d));

    const dbOrOrmDeps = [
      'mongodb',
      'mongoose',
      'prisma',
      '@prisma/client',
      'drizzle-orm',
      'pg',
      'mysql2',
      'sqlite3',
      'better-sqlite3',
      'typeorm',
      'sequelize',
      'firebase-admin',
      '@better-auth/mongo-adapter',
    ];
    const hasDatabaseOrOrm = dbOrOrmDeps.some((d) => deps.has(d));

    const serverFrameworkDeps = [
      'express',
      'fastify',
      '@nestjs/core',
      'koa',
      'hono',
      '@trpc/server',
    ];
    const hasServerFrameworkDep = serverFrameworkDeps.some((d) => deps.has(d));

    const hasServerFilesOrDirs =
      rootFiles.has('server.ts') ||
      rootFiles.has('server.js') ||
      rootFiles.has('app.ts') ||
      rootDirs.has('server') ||
      rootDirs.has('backend') ||
      rootDirs.has('controllers') ||
      rootDirs.has('routes') ||
      rootDirs.has('middleware') ||
      rootDirs.has('models') ||
      rootDirs.has('prisma') ||
      rootDirs.has('drizzle') ||
      rootFiles.has('requirements.txt') ||
      rootFiles.has('pyproject.toml') ||
      rootFiles.has('go.mod') ||
      rootFiles.has('pom.xml') ||
      rootFiles.has('composer.json') ||
      /(^|\s)(tsx\s+server|node\s+server|nodemon|uvicorn|gunicorn|flask\s+run|django)/.test(scriptsText);

    const hasApiFolder = rootDirs.has('api');

    // Note: some frontend templates include 'express' in package.json without any server.ts/server/routes/DB.
    // We only count Backend code when there's an actual DB/ORM OR actual server files/dirs/scripts.
    const hasBackendCode =
      hasDatabaseOrOrm ||
      hasServerFilesOrDirs ||
      (hasServerFrameworkDep && (hasApiFolder || hasServerFilesOrDirs));

    const hasMonorepoBoth =
      (rootDirs.has('client') || rootDirs.has('frontend')) &&
      (rootDirs.has('server') || rootDirs.has('backend') || rootDirs.has('api'));

    if (hasMonorepoBoth || (hasFrontendFramework && hasBackendCode)) {
      return 'Full Stack';
    }

    if (hasBackendCode && !hasFrontendFramework) {
      return 'Backend';
    }

    // Pure HTML + CSS visual/landing page without JS app framework or backend
    const hasJsFiles =
      rootFiles.has('script.js') ||
      rootFiles.has('app.js') ||
      rootFiles.has('main.js') ||
      rootFiles.has('index.js') ||
      rootDirs.has('src') ||
      rootDirs.has('app');

    const isStaticHtmlCssDesign =
      (rootFiles.has('index.html') && (rootFiles.has('style.css') || rootFiles.has('styles.css')) && !hasJsFiles && !hasFrontendFramework) ||
      (repo.language.toLowerCase() === 'css' && !hasFrontendFramework && !hasBackendCode);

    if (isStaticHtmlCssDesign || /figma\.com|ui\/ux design|ui design showcase/.test(readmeSnippet)) {
      return 'UI/UX Design';
    }

    if (hasFrontendFramework || rootFiles.has('index.html') || hasJsFiles) {
      return 'Frontend';
    }
  }

  // 5. Fallback heuristic when inspection wasn't available
  if (/(server|backend|rest-api|express|mongoose|django|fastapi)/.test(metaText)) {
    return 'Backend';
  }
  if (repo.language.toLowerCase() === 'css') {
    return 'UI/UX Design';
  }
  return 'Frontend';
}

export function formatRepoTitle(name: string): string {
  return name
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function fetchGitHubRepos(username: string): Promise<GitHubRepoRaw[]> {
  const cleanUser = username.trim();
  if (!cleanUser) return [];

  const headers = getGitHubHeaders();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);

  try {
    const res = await fetch(
      `https://api.github.com/users/${encodeURIComponent(cleanUser)}/repos?per_page=100&sort=updated`,
      {
        headers,
        signal: controller.signal,
      }
    );

    if (!res.ok) {
      throw new Error(`GitHub API responded with ${res.status}`);
    }

    const repos = (await res.json()) as GitHubRepoRaw[];
    return Array.isArray(repos) ? repos : [];
  } finally {
    clearTimeout(timer);
  }
}

export async function mergeGitHubRepos(
  existingProjects: ProjectItem[],
  githubRepos: GitHubRepoRaw[],
  githubUsername: string,
  deletedRepoNames: string[] = []
): Promise<{ projects: ProjectItem[]; added: number; updated: number }> {
  const deletedSet = new Set(deletedRepoNames.map((n) => n.toLowerCase()));
  const byRepoName = new Map<string, ProjectItem>();
  for (const p of existingProjects) {
    if (!deletedSet.has(p.name.toLowerCase())) {
      byRepoName.set(p.name.toLowerCase(), p);
    }
  }

  let added = 0;
  let updated = 0;
  const nowIso = new Date().toISOString();
  let minOrder = existingProjects.reduce((min, p) => Math.min(min, p.order), 1);

  // Inspect only repos that are new, changed (new pushed_at), or need reclassification with updated classifier
  const inspections = new Map<string, RepoInspectionSignals>();
  const toInspect = githubRepos.filter((repo) => {
    if (deletedSet.has(repo.name.toLowerCase())) return false;
    if ((repo.size ?? 1) === 0) return false;
    const isProfileRepo = repo.name.toLowerCase() === githubUsername.toLowerCase();
    if (isProfileRepo) return false;
    const existing = byRepoName.get(repo.name.toLowerCase());
    if (!existing) return true;
    if (existing.categoryLocked) return false;
    const pushedAt = repo.pushed_at || repo.updated_at;
    return (
      existing.classifierVersion !== CLASSIFIER_VERSION ||
      existing.inspectedPushedAt !== pushedAt
    );
  });

  // Run inspections concurrently in bounded batches of 5
  for (let i = 0; i < toInspect.length; i += 5) {
    const batch = toInspect.slice(i, i + 5);
    await Promise.all(
      batch.map(async (repo) => {
        const signals = await inspectRepoContents(githubUsername, repo);
        inspections.set(repo.name.toLowerCase(), signals);
      })
    );
  }

  for (const repo of githubRepos) {
    const lowerName = repo.name.toLowerCase();
    if (deletedSet.has(lowerName)) continue;
    const isProfileRepo = lowerName === githubUsername.toLowerCase();
    const isPortfolioRepo =
      lowerName === 'portfolio-public' || lowerName === 'portfolio-admin-';
    const isEmpty = (repo.size ?? 1) === 0;

    const existing = byRepoName.get(lowerName);
    const language = repo.language || (existing?.language ?? (isEmpty ? '' : 'TypeScript'));
    const topics =
      Array.isArray(repo.topics) && repo.topics.length > 0
        ? repo.topics
        : existing?.topics ?? [];
    const pushedAt = repo.pushed_at || repo.updated_at || nowIso;
    const signals = inspections.get(lowerName);

    if (existing) {
      let nextCategory = existing.category;
      let nextInspectedAt = existing.inspectedPushedAt;
      let nextClassifierVer = existing.classifierVersion;
      let nextVisible = existing.isVisible;

      // Re-classify automatically ONLY when the admin has NOT manually locked the category
      if (!existing.categoryLocked && !isEmpty && signals) {
        nextCategory = classifyRepository(
          {
            name: repo.name,
            description: repo.description || existing.description || '',
            language,
            topics,
          },
          signals
        );
        nextInspectedAt = pushedAt;
        nextClassifierVer = CLASSIFIER_VERSION;
      }

      // If an empty repo now has code pushed to it, auto-reveal it (unless profile/portfolio repo)
      if (existing.isEmptyRepo && !isEmpty && !isProfileRepo && !isPortfolioRepo) {
        nextVisible = true;
      }

      const nextProject: ProjectItem = {
        ...existing,
        category: nextCategory,
        classifierVersion: nextClassifierVer,
        inspectedPushedAt: nextInspectedAt,
        isEmptyRepo: isEmpty,
        isVisible: nextVisible,
        githubUrl: repo.html_url || existing.githubUrl,
        liveUrl: existing.liveUrl || (repo.homepage ? repo.homepage.trim() : ''),
        language: repo.language || existing.language,
        topics: topics.length > 0 ? topics : existing.topics,
        description:
          existing.description ||
          repo.description ||
          `GitHub repository ${repo.name}.`,
        stargazersCount: repo.stargazers_count ?? existing.stargazersCount,
        forksCount: repo.forks_count ?? existing.forksCount,
        archived: Boolean(repo.archived),
        repoUpdatedAt: pushedAt,
        updatedAt: nowIso,
      };
      byRepoName.set(lowerName, nextProject);
      updated += 1;
    } else {
      const description =
        repo.description?.trim() ||
        (isEmpty
          ? `Repository ${formatRepoTitle(repo.name)} initialized on GitHub (awaiting first push).`
          : `Repository ${formatRepoTitle(repo.name)} synced automatically from GitHub.`);

      const category = classifyRepository(
        {
          name: repo.name,
          description,
          language,
          topics,
        },
        signals
      );

      // Hide profile README, portfolio meta-repos, and empty uninitialized repos by default
      const defaultVisible = !isProfileRepo && !isPortfolioRepo && !isEmpty;
      minOrder -= 1;

      const created: ProjectItem = {
        id: `gh-${repo.id}`,
        name: repo.name,
        title: formatRepoTitle(repo.name),
        description,
        category,
        language,
        topics,
        githubUrl: repo.html_url,
        liveUrl: repo.homepage ? repo.homepage.trim() : '',
        imageUrl: '',
        stargazersCount: repo.stargazers_count ?? 0,
        forksCount: repo.forks_count ?? 0,
        archived: Boolean(repo.archived),
        featured: false,
        isVisible: defaultVisible,
        autoSynced: true,
        categoryLocked: false,
        classifierVersion: isEmpty ? undefined : CLASSIFIER_VERSION,
        inspectedPushedAt: isEmpty ? undefined : pushedAt,
        isEmptyRepo: isEmpty,
        order: defaultVisible ? minOrder : 999,
        repoUpdatedAt: pushedAt,
        createdAt: repo.created_at || nowIso,
        updatedAt: nowIso,
      };

      byRepoName.set(lowerName, created);
      added += 1;
    }
  }

  const merged = Array.from(byRepoName.values()).sort((a, b) => {
    const timeA = new Date(a.repoUpdatedAt || a.createdAt || 0).getTime();
    const timeB = new Date(b.repoUpdatedAt || b.createdAt || 0).getTime();
    if (timeB !== timeA) return timeB - timeA;
    return a.name.localeCompare(b.name);
  });

  return { projects: merged, added, updated };
}
