import type {
  AdminAuthStatus,
  AdminPortfolioPayload,
  CertificationItem,
  ContactMessageItem,
  PortfolioProfile,
  ProjectItem,
  PublicPortfolioPayload,
  SkillCategoryItem,
} from './types';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');

// Held strictly in JS memory (never localStorage) as a fallback when third-party cookies are restricted
let inMemoryAdminToken: string | null = null;

function adminHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'PortfolioAdminClient',
    ...(extra || {}),
  };
  if (inMemoryAdminToken) {
    headers.Authorization = `Bearer ${inMemoryAdminToken}`;
  }
  return headers;
}

async function parseJsonOrThrow<T>(res: Response): Promise<T> {
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    if (res.ok) {
      throw new Error('Unexpected response format from server.');
    }
    throw new Error(`Request failed (${res.status})`);
  }
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export const publicApi = {
  async getPortfolio(): Promise<PublicPortfolioPayload> {
    const res = await fetch(`${API_BASE}/api/public/portfolio`, {
      cache: 'no-store',
    });
    return parseJsonOrThrow<PublicPortfolioPayload>(res);
  },

  async sendContactMessage(payload: {
    name: string;
    email: string;
    subject: string;
    message: string;
    website?: string;
  }): Promise<{
    ok: boolean;
    savedToDb?: boolean;
    delivered?: boolean;
    recipientEmail?: string;
    message: string;
  }> {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch(`${API_BASE}/api/public/contact`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      return parseJsonOrThrow(res);
    } finally {
      window.clearTimeout(timeoutId);
    }
  },
};

export const adminApi = {
  async getAuthStatus(): Promise<AdminAuthStatus> {
    const res = await fetch(`${API_BASE}/api/admin/auth/status`, {
      headers: adminHeaders(),
      credentials: 'include',
      cache: 'no-store',
    });
    return parseJsonOrThrow<AdminAuthStatus>(res);
  },

  async setupPasscode(passcode: string): Promise<{ ok: boolean; token?: string }> {
    const res = await fetch(`${API_BASE}/api/admin/auth/setup`, {
      method: 'POST',
      headers: adminHeaders({ 'Content-Type': 'application/json' }),
      credentials: 'include',
      body: JSON.stringify({ passcode }),
    });
    const data = await parseJsonOrThrow<{ ok: boolean; token?: string }>(res);
    if (data.token) inMemoryAdminToken = data.token;
    return data;
  },

  async login(passcode: string): Promise<{ ok: boolean; token?: string }> {
    const res = await fetch(`${API_BASE}/api/admin/auth/login`, {
      method: 'POST',
      headers: adminHeaders({ 'Content-Type': 'application/json' }),
      credentials: 'include',
      body: JSON.stringify({ passcode }),
    });
    const data = await parseJsonOrThrow<{ ok: boolean; token?: string }>(res);
    if (data.token) inMemoryAdminToken = data.token;
    return data;
  },

  async logout(): Promise<{ ok: boolean }> {
    inMemoryAdminToken = null;
    const res = await fetch(`${API_BASE}/api/admin/auth/logout`, {
      method: 'POST',
      headers: adminHeaders(),
      credentials: 'include',
    });
    return parseJsonOrThrow(res);
  },

  async getPortfolio(): Promise<AdminPortfolioPayload> {
    const res = await fetch(`${API_BASE}/api/admin/portfolio`, {
      headers: adminHeaders(),
      credentials: 'include',
      cache: 'no-store',
    });
    return parseJsonOrThrow<AdminPortfolioPayload>(res);
  },

  async syncGitHub(
    username?: string,
    restoreDeleted = false
  ): Promise<{
    ok: boolean;
    added: number;
    updated: number;
    portfolio: AdminPortfolioPayload;
  }> {
    const res = await fetch(`${API_BASE}/api/admin/github/sync`, {
      method: 'POST',
      headers: adminHeaders({ 'Content-Type': 'application/json' }),
      credentials: 'include',
      body: JSON.stringify({ username, restoreDeleted }),
    });
    return parseJsonOrThrow(res);
  },

  async uploadMedia(dataUrl: string): Promise<{ ok: boolean; url: string }> {
    const res = await fetch(`${API_BASE}/api/admin/media`, {
      method: 'POST',
      headers: adminHeaders({ 'Content-Type': 'application/json' }),
      credentials: 'include',
      body: JSON.stringify({ dataUrl }),
    });
    return parseJsonOrThrow(res);
  },

  async createProject(payload: {
    title: string;
    name?: string;
    description?: string;
    category?: ProjectItem['category'];
    language?: string;
    topics?: string[];
    githubUrl?: string;
    liveUrl?: string;
    imageUrl?: string;
    featured?: boolean;
    isVisible?: boolean;
    repoUpdatedAt?: string;
  }): Promise<{ ok: boolean; project: ProjectItem }> {
    const res = await fetch(`${API_BASE}/api/admin/projects`, {
      method: 'POST',
      headers: adminHeaders({ 'Content-Type': 'application/json' }),
      credentials: 'include',
      body: JSON.stringify(payload),
    });
    return parseJsonOrThrow(res);
  },

  async updateProject(
    id: string,
    patch: Partial<
      Pick<
        ProjectItem,
        | 'title'
        | 'description'
        | 'category'
        | 'categoryLocked'
        | 'language'
        | 'featured'
        | 'isVisible'
        | 'githubUrl'
        | 'liveUrl'
        | 'imageUrl'
        | 'order'
        | 'topics'
        | 'repoUpdatedAt'
      >
    >
  ): Promise<{ ok: boolean; project: ProjectItem }> {
    const res = await fetch(`${API_BASE}/api/admin/projects/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: adminHeaders({ 'Content-Type': 'application/json' }),
      credentials: 'include',
      body: JSON.stringify(patch),
    });
    return parseJsonOrThrow(res);
  },

  async deleteProject(id: string): Promise<{ ok: boolean }> {
    const res = await fetch(`${API_BASE}/api/admin/projects/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: adminHeaders(),
      credentials: 'include',
    });
    return parseJsonOrThrow(res);
  },

  async updateProfile(
    patch: Partial<PortfolioProfile>
  ): Promise<{ ok: boolean; profile: PortfolioProfile }> {
    const res = await fetch(`${API_BASE}/api/admin/profile`, {
      method: 'PATCH',
      headers: adminHeaders({ 'Content-Type': 'application/json' }),
      credentials: 'include',
      body: JSON.stringify(patch),
    });
    return parseJsonOrThrow(res);
  },

  async createCertification(
    payload: Omit<CertificationItem, 'id' | 'order'>
  ): Promise<{ ok: boolean; certification: CertificationItem }> {
    const res = await fetch(`${API_BASE}/api/admin/certifications`, {
      method: 'POST',
      headers: adminHeaders({ 'Content-Type': 'application/json' }),
      credentials: 'include',
      body: JSON.stringify(payload),
    });
    return parseJsonOrThrow(res);
  },

  async updateCertification(
    id: string,
    patch: Partial<CertificationItem>
  ): Promise<{ ok: boolean; certification: CertificationItem }> {
    const res = await fetch(`${API_BASE}/api/admin/certifications/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: adminHeaders({ 'Content-Type': 'application/json' }),
      credentials: 'include',
      body: JSON.stringify(patch),
    });
    return parseJsonOrThrow(res);
  },

  async deleteCertification(id: string): Promise<{ ok: boolean }> {
    const res = await fetch(`${API_BASE}/api/admin/certifications/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: adminHeaders(),
      credentials: 'include',
    });
    return parseJsonOrThrow(res);
  },

  async createSkill(
    payload: Omit<SkillCategoryItem, 'id' | 'order'>
  ): Promise<{ ok: boolean; skill: SkillCategoryItem }> {
    const res = await fetch(`${API_BASE}/api/admin/skills`, {
      method: 'POST',
      headers: adminHeaders({ 'Content-Type': 'application/json' }),
      credentials: 'include',
      body: JSON.stringify(payload),
    });
    return parseJsonOrThrow(res);
  },

  async updateSkill(
    id: string,
    patch: Partial<SkillCategoryItem>
  ): Promise<{ ok: boolean; skill: SkillCategoryItem }> {
    const res = await fetch(`${API_BASE}/api/admin/skills/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: adminHeaders({ 'Content-Type': 'application/json' }),
      credentials: 'include',
      body: JSON.stringify(patch),
    });
    return parseJsonOrThrow(res);
  },

  async deleteSkill(id: string): Promise<{ ok: boolean }> {
    const res = await fetch(`${API_BASE}/api/admin/skills/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: adminHeaders(),
      credentials: 'include',
    });
    return parseJsonOrThrow(res);
  },

  async updateMessageStatus(
    id: string,
    status: ContactMessageItem['status']
  ): Promise<{ ok: boolean; message: ContactMessageItem }> {
    const res = await fetch(`${API_BASE}/api/admin/messages/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: adminHeaders({ 'Content-Type': 'application/json' }),
      credentials: 'include',
      body: JSON.stringify({ status }),
    });
    return parseJsonOrThrow(res);
  },

  async deleteMessage(id: string): Promise<{ ok: boolean }> {
    const res = await fetch(`${API_BASE}/api/admin/messages/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: adminHeaders(),
      credentials: 'include',
    });
    return parseJsonOrThrow(res);
  },
};

export function sanitizeHref(url: string): string {
  const trimmed = (url || '').trim();
  if (!trimmed) return '#';
  if (
    trimmed.startsWith('/src/assets/') ||
    trimmed.startsWith('/assets/aistudio/') ||
    trimmed.startsWith('/assets/projects/')
  ) {
    return trimmed;
  }
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) {
    return trimmed;
  }
  if (/^\/api\/public\/media\/[a-zA-Z0-9_-]+$/.test(trimmed)) {
    return `${API_BASE}${trimmed}`;
  }
  try {
    const candidate =
      /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(candidate);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:' || parsed.protocol === 'mailto:') {
      return parsed.toString();
    }
    return '#';
  } catch {
    return '#';
  }
}

export function resolveAssetUrl(url?: string): string {
  if (!url) return '';
  const safe = sanitizeHref(url);
  return safe === '#' ? '' : safe;
}

export function resolveDownloadUrl(url?: string, filename?: string): string {
  const resolved = resolveAssetUrl(url);
  if (!resolved) return '';
  if (url && /^\/api\/public\/media\/[a-zA-Z0-9_-]+$/.test(url.trim())) {
    const params = new URLSearchParams({ download: '1' });
    if (filename && filename.trim()) {
      params.set('filename', filename.trim());
    }
    return `${resolved}?${params.toString()}`;
  }
  return resolved;
}
