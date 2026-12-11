import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import {
  Archive,
  Award,
  BookOpen,
  Briefcase,
  Calendar,
  Check,
  Code2,
  Copy,
  Database,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  FolderGit2,
  Github,
  GraduationCap,
  ImagePlus,
  LayoutGrid,
  Lock,
  LogOut,
  Mail,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Server,
  Star,
  Trash2,
  Upload,
  User,
  Wrench,
  X,
} from 'lucide-react';
import { adminApi, resolveAssetUrl, sanitizeHref } from '../shared/api';
import { optimizeImageForUpload, readFileAsDataUrl } from '../shared/mediaUpload';
import type {
  AdminAuthStatus,
  AdminPortfolioPayload,
  CertificationItem,
  PortfolioProfile,
  ProjectCategory,
  ProjectItem,
  ResearchPaperItem,
  SkillCategoryItem,
} from '../shared/types';

interface AdminDashboardProps {
  onNavigatePublic: () => void;
}

type AdminTab =
  | 'projects'
  | 'identity'
  | 'education'
  | 'certifications'
  | 'experience'
  | 'skills'
  | 'messages';

type SkillIconName = SkillCategoryItem['iconName'];

interface ProjectDraft {
  id: string | null;
  name: string;
  title: string;
  description: string;
  category: ProjectCategory;
  language: string;
  topicsText: string;
  githubUrl: string;
  liveUrl: string;
  imageUrl: string;
  repoDate: string;
  featured: boolean;
  isVisible: boolean;
}

interface CertificationDraft {
  id: string | null;
  title: string;
  issuer: string;
  issuedDate: string;
  verificationNo: string;
  headOfDepartment: string;
  description: string;
  imagePath: string;
  tagsText: string;
  isVisible: boolean;
}

interface SkillCategoryDraft {
  id: string | null;
  category: string;
  iconName: SkillIconName;
  itemsText: string;
  isVisible: boolean;
}

interface ResearchPaperDraft {
  id: string | null;
  title: string;
  authors: string;
  venue: string;
  year: string;
  abstract: string;
  paperUrl: string;
}

const CATEGORIES: ProjectCategory[] = ['Frontend', 'Full Stack', 'Backend', 'UI/UX Design'];
const SKILL_ICON_OPTIONS: { value: SkillIconName; label: string }[] = [
  { value: 'code', label: 'Code / Languages' },
  { value: 'layout', label: 'Frontend / UI' },
  { value: 'server', label: 'Backend / Server' },
  { value: 'database', label: 'Database / Storage' },
  { value: 'wrench', label: 'Tools / DevOps' },
  { value: 'cubes', label: 'Architecture / Core' },
];

function formatDateLabel(iso: string): string {
  if (!iso) return 'Recently';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function toDateInputValue(iso?: string): string {
  if (!iso) return new Date().toISOString().slice(0, 10);
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return new Date().toISOString().slice(0, 10);
  return d.toISOString().slice(0, 10);
}

function renderSkillIcon(iconName: SkillIconName) {
  switch (iconName) {
    case 'code':
      return <Code2 className="w-4 h-4" />;
    case 'layout':
      return <LayoutGrid className="w-4 h-4" />;
    case 'database':
      return <Database className="w-4 h-4" />;
    case 'server':
      return <Server className="w-4 h-4" />;
    case 'wrench':
      return <Wrench className="w-4 h-4" />;
    default:
      return <Code2 className="w-4 h-4" />;
  }
}

export function AdminDashboard({ onNavigatePublic }: AdminDashboardProps) {
  const [auth, setAuth] = useState<AdminAuthStatus | null>(null);
  const [passcode, setPasscode] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  const [data, setData] = useState<AdminPortfolioPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<AdminTab>('projects');

  // GitHub Sync
  const [syncing, setSyncing] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [githubInput, setGithubInput] = useState('');
  const [copiedWebhook, setCopiedWebhook] = useState(false);

  // Global feedbacks
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Projects state
  const [projectFilter, setProjectFilter] = useState<'All' | 'Visible' | 'Hidden'>('All');
  const [projectSearch, setProjectSearch] = useState('');
  const [tallAdminProjectImgs, setTallAdminProjectImgs] = useState<Record<string, boolean>>({});
  const [confirmDeleteProjectId, setConfirmDeleteProjectId] = useState<string | null>(null);
  const [projectDraft, setProjectDraft] = useState<ProjectDraft | null>(null);
  const [savingProject, setSavingProject] = useState(false);
  const [uploadingProjectImage, setUploadingProjectImage] = useState(false);
  const [projectImageNotice, setProjectImageNotice] = useState<string | null>(null);
  const [projectModalError, setProjectModalError] = useState<string | null>(null);
  const projectFileInputRef = useRef<HTMLInputElement | null>(null);

  // Identity / About / Contact / Visibility
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileSavedMsg, setProfileSavedMsg] = useState<string | null>(null);
  const [profileErrorMsg, setProfileErrorMsg] = useState<string | null>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [uploadingCv, setUploadingCv] = useState(false);
  const avatarFileInputRef = useRef<HTMLInputElement | null>(null);
  const cvFileInputRef = useRef<HTMLInputElement | null>(null);
  const [newStrength, setNewStrength] = useState('');

  // Education & Research state
  const [newLeftArea, setNewLeftArea] = useState('');
  const [newRightArea, setNewRightArea] = useState('');
  const [paperDraft, setPaperDraft] = useState<ResearchPaperDraft | null>(null);
  const [savingPaper, setSavingPaper] = useState(false);
  const [confirmDeletePaperId, setConfirmDeletePaperId] = useState<string | null>(null);

  // Experience state
  const [newHighlight, setNewHighlight] = useState('');
  const [newStackTag, setNewStackTag] = useState('');

  // Certifications state
  const [certDraft, setCertDraft] = useState<CertificationDraft | null>(null);
  const [savingCert, setSavingCert] = useState(false);
  const [uploadingCertImage, setUploadingCertImage] = useState(false);
  const [certModalError, setCertModalError] = useState<string | null>(null);
  const [confirmDeleteCertId, setConfirmDeleteCertId] = useState<string | null>(null);
  const certFileInputRef = useRef<HTMLInputElement | null>(null);

  // Technical Skills state
  const [skillDraft, setSkillDraft] = useState<SkillCategoryDraft | null>(null);
  const [savingSkill, setSavingSkill] = useState(false);
  const [skillModalError, setSkillModalError] = useState<string | null>(null);
  const [confirmDeleteSkillId, setConfirmDeleteSkillId] = useState<string | null>(null);
  const [inlineSkillInputs, setInlineSkillInputs] = useState<Record<string, string>>({});

  // Messages state
  const [confirmDeleteMessageId, setConfirmDeleteMessageId] = useState<string | null>(null);

  const loadPortfolio = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const payload = await adminApi.getPortfolio();
      setData(payload);
      setGithubInput(payload.profile.githubUsername || '');
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load portfolio data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    adminApi
      .getAuthStatus()
      .then((status) => {
        setAuth(status);
        if (status.authenticated) {
          void loadPortfolio();
        } else {
          setLoading(false);
        }
      })
      .catch(() => {
        setAuth({ configured: true, authenticated: false, envLocked: false });
        setLoading(false);
      });
  }, [loadPortfolio]);

  async function handleAuthSubmit(e: FormEvent) {
    e.preventDefault();
    setAuthError(null);
    setAuthBusy(true);
    try {
      if (auth && !auth.configured) {
        await adminApi.setupPasscode(passcode);
      } else {
        await adminApi.login(passcode);
      }
      setAuth({ configured: true, authenticated: true, envLocked: auth?.envLocked ?? false });
      setPasscode('');
      await loadPortfolio();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleLogout() {
    await adminApi.logout();
    setAuth((prev) => (prev ? { ...prev, authenticated: false } : prev));
    setData(null);
  }

  function updateProfileDraft(updater: (prev: PortfolioProfile) => PortfolioProfile) {
    setProfileSavedMsg(null);
    setProfileErrorMsg(null);
    setData((prev) => (prev ? { ...prev, profile: updater(prev.profile) } : prev));
  }

  async function persistProfilePatch(patch: Partial<PortfolioProfile>, successText: string) {
    setProfileSaving(true);
    setProfileSavedMsg(null);
    setProfileErrorMsg(null);
    try {
      const res = await adminApi.updateProfile(patch);
      setData((prev) => (prev ? { ...prev, profile: res.profile } : prev));
      setProfileSavedMsg(successText);
    } catch (err) {
      setProfileErrorMsg(err instanceof Error ? err.message : 'Failed to save changes.');
    } finally {
      setProfileSaving(false);
    }
  }

  // --- Projects Handlers ---

  async function handleSyncGitHub(restoreDeleted = false) {
    setSyncing(true);
    setSyncNotice(null);
    try {
      const res = await adminApi.syncGitHub(
        githubInput.trim() || undefined,
        restoreDeleted
      );
      setData(res.portfolio);
      setSyncNotice(
        restoreDeleted
          ? `GitHub synced with restore: ${res.added} restored/added, ${res.updated} updated.`
          : `GitHub synced: ${res.added} new repository added, ${res.updated} updated.`
      );
    } catch (err) {
      setSyncNotice(err instanceof Error ? err.message : 'GitHub sync failed.');
    } finally {
      setSyncing(false);
    }
  }

  async function handleToggleVisibility(project: ProjectItem) {
    const prevVisible = project.isVisible;
    const nextVisible = !prevVisible;
    setActionError(null);
    setActionBusyId(project.id);
    setData((prev) =>
      prev
        ? {
            ...prev,
            projects: prev.projects.map((p) =>
              p.id === project.id ? { ...p, isVisible: nextVisible } : p
            ),
          }
        : prev
    );
    try {
      const res = await adminApi.updateProject(project.id, { isVisible: nextVisible });
      setData((prev) =>
        prev
          ? {
              ...prev,
              projects: prev.projects.map((p) => (p.id === res.project.id ? res.project : p)),
            }
          : prev
      );
    } catch (err) {
      setData((prev) =>
        prev
          ? {
              ...prev,
              projects: prev.projects.map((p) =>
                p.id === project.id ? { ...p, isVisible: prevVisible } : p
              ),
            }
          : prev
      );
      setActionError(err instanceof Error ? err.message : 'Failed to update visibility.');
    } finally {
      setActionBusyId(null);
    }
  }

  async function handleToggleFeatured(project: ProjectItem) {
    const prevFeatured = project.featured;
    const nextFeatured = !prevFeatured;
    setActionError(null);
    setActionBusyId(project.id);
    setData((prev) =>
      prev
        ? {
            ...prev,
            projects: prev.projects.map((p) =>
              p.id === project.id ? { ...p, featured: nextFeatured } : p
            ),
          }
        : prev
    );
    try {
      const res = await adminApi.updateProject(project.id, { featured: nextFeatured });
      setData((prev) =>
        prev
          ? {
              ...prev,
              projects: prev.projects.map((p) => (p.id === res.project.id ? res.project : p)),
            }
          : prev
      );
    } catch (err) {
      setData((prev) =>
        prev
          ? {
              ...prev,
              projects: prev.projects.map((p) =>
                p.id === project.id ? { ...p, featured: prevFeatured } : p
              ),
            }
          : prev
      );
      setActionError(err instanceof Error ? err.message : 'Failed to update featured status.');
    } finally {
      setActionBusyId(null);
    }
  }

  async function handleProjectImageChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !projectDraft) return;
    setProjectModalError(null);
    setProjectImageNotice(null);
    setUploadingProjectImage(true);
    try {
      const dataUrl = await optimizeImageForUpload(file);
      const uploaded = await adminApi.uploadMedia(dataUrl);
      setProjectDraft((prev) => (prev ? { ...prev, imageUrl: uploaded.url } : prev));
      setProjectImageNotice('Screenshot uploaded & optimized cleanly. Click Save below to apply.');
    } catch (err) {
      setProjectModalError(err instanceof Error ? err.message : 'Image upload failed.');
    } finally {
      setUploadingProjectImage(false);
      if (projectFileInputRef.current) projectFileInputRef.current.value = '';
    }
  }

  function openNewProjectModal() {
    setProjectModalError(null);
    setProjectImageNotice(null);
    setProjectDraft({
      id: null,
      name: '',
      title: '',
      description: '',
      category: 'Full Stack',
      language: 'TypeScript',
      topicsText: '',
      githubUrl: '',
      liveUrl: '',
      imageUrl: '',
      repoDate: new Date().toISOString().slice(0, 10),
      featured: true,
      isVisible: true,
    });
  }

  function openEditProjectModal(project: ProjectItem) {
    setProjectModalError(null);
    setProjectImageNotice(null);
    setProjectDraft({
      id: project.id,
      name: project.name,
      title: project.title,
      description: project.description,
      category: project.category,
      language: project.language,
      topicsText: project.topics.join(', '),
      githubUrl: project.githubUrl,
      liveUrl: project.liveUrl,
      imageUrl: project.imageUrl || '',
      repoDate: toDateInputValue(project.repoUpdatedAt),
      featured: project.featured,
      isVisible: project.isVisible,
    });
  }

  async function handleSaveProjectDraft(e: FormEvent) {
    e.preventDefault();
    if (!projectDraft) return;
    setSavingProject(true);
    setProjectModalError(null);

    const parsedTopics = projectDraft.topicsText
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    const isoDate = projectDraft.repoDate
      ? new Date(`${projectDraft.repoDate}T12:00:00.000Z`).toISOString()
      : new Date().toISOString();

    try {
      if (projectDraft.id === null) {
        await adminApi.createProject({
          title: projectDraft.title.trim(),
          name: projectDraft.name.trim() || undefined,
          description: projectDraft.description.trim(),
          category: projectDraft.category,
          language: projectDraft.language.trim() || 'TypeScript',
          topics: parsedTopics,
          githubUrl: projectDraft.githubUrl.trim(),
          liveUrl: projectDraft.liveUrl.trim(),
          imageUrl: projectDraft.imageUrl.trim(),
          featured: projectDraft.featured,
          isVisible: projectDraft.isVisible,
          repoUpdatedAt: isoDate,
        });
        const refreshed = await adminApi.getPortfolio();
        setData(refreshed);
      } else {
        await adminApi.updateProject(projectDraft.id, {
          title: projectDraft.title.trim(),
          description: projectDraft.description.trim(),
          category: projectDraft.category,
          language: projectDraft.language.trim(),
          topics: parsedTopics,
          githubUrl: projectDraft.githubUrl.trim(),
          liveUrl: projectDraft.liveUrl.trim(),
          imageUrl: projectDraft.imageUrl.trim(),
          featured: projectDraft.featured,
          isVisible: projectDraft.isVisible,
          repoUpdatedAt: isoDate,
        });
        const refreshed = await adminApi.getPortfolio();
        setData(refreshed);
      }
      setProjectDraft(null);
    } catch (err) {
      setProjectModalError(err instanceof Error ? err.message : 'Failed to save project.');
    } finally {
      setSavingProject(false);
    }
  }

  async function handleDeleteProject(id: string) {
    setActionError(null);
    setActionBusyId(id);
    try {
      await adminApi.deleteProject(id);
      setData((prev) =>
        prev ? { ...prev, projects: prev.projects.filter((p) => p.id !== id) } : prev
      );
      setConfirmDeleteProjectId(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to delete project.');
    } finally {
      setActionBusyId(null);
    }
  }

  // --- Media Uploads for Avatar & CV ---

  async function handleAvatarUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setProfileErrorMsg(null);
    setUploadingAvatar(true);
    try {
      const dataUrl = await optimizeImageForUpload(file);
      const uploaded = await adminApi.uploadMedia(dataUrl);
      updateProfileDraft((prev) => ({ ...prev, avatarPath: uploaded.url }));
      setProfileSavedMsg('Avatar uploaded! Click "Save Identity & Settings" below to publish.');
    } catch (err) {
      setProfileErrorMsg(err instanceof Error ? err.message : 'Avatar upload failed.');
    } finally {
      setUploadingAvatar(false);
      if (avatarFileInputRef.current) avatarFileInputRef.current.value = '';
    }
  }

  async function handleCvUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setProfileErrorMsg(null);
    if (file.size > 4.5 * 1024 * 1024) {
      setProfileErrorMsg('CV PDF must be 4.5 MB or smaller.');
      return;
    }
    setUploadingCv(true);
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const uploaded = await adminApi.uploadMedia(dataUrl);
      updateProfileDraft((prev) => ({
        ...prev,
        cvPdfPath: uploaded.url,
        cvDownloadName: file.name || prev.cvDownloadName,
      }));
      setProfileSavedMsg('CV PDF uploaded! Click "Save Identity & Settings" below to publish.');
    } catch (err) {
      setProfileErrorMsg(err instanceof Error ? err.message : 'CV upload failed.');
    } finally {
      setUploadingCv(false);
      if (cvFileInputRef.current) cvFileInputRef.current.value = '';
    }
  }

  // --- Research Papers CRUD ---

  function openNewPaperModal() {
    setPaperDraft({
      id: null,
      title: '',
      authors: data?.profile.fullName || '',
      venue: '',
      year: String(new Date().getFullYear()),
      abstract: '',
      paperUrl: '',
    });
  }

  function openEditPaperModal(paper: ResearchPaperItem) {
    setPaperDraft({
      id: paper.id,
      title: paper.title,
      authors: paper.authors,
      venue: paper.venue,
      year: paper.year,
      abstract: paper.abstract,
      paperUrl: paper.paperUrl,
    });
  }

  async function handleSavePaper(e: FormEvent) {
    e.preventDefault();
    if (!data || !paperDraft) return;
    setSavingPaper(true);
    setProfileErrorMsg(null);
    const currentPapers = data.profile.researchPapers || [];
    const nextItem: ResearchPaperItem = {
      id: paperDraft.id || `paper-${Date.now()}`,
      title: paperDraft.title.trim(),
      authors: paperDraft.authors.trim(),
      venue: paperDraft.venue.trim(),
      year: paperDraft.year.trim(),
      abstract: paperDraft.abstract.trim(),
      paperUrl: paperDraft.paperUrl.trim(),
    };

    const nextPapers =
      paperDraft.id === null
        ? [...currentPapers, nextItem]
        : currentPapers.map((p) => (p.id === paperDraft.id ? nextItem : p));

    try {
      const res = await adminApi.updateProfile({ researchPapers: nextPapers });
      setData((prev) => (prev ? { ...prev, profile: res.profile } : prev));
      setPaperDraft(null);
      setProfileSavedMsg('Research paper saved.');
    } catch (err) {
      setProfileErrorMsg(err instanceof Error ? err.message : 'Failed to save research paper.');
    } finally {
      setSavingPaper(false);
    }
  }

  async function handleDeletePaper(paperId: string) {
    if (!data) return;
    const nextPapers = data.profile.researchPapers.filter((p) => p.id !== paperId);
    await persistProfilePatch({ researchPapers: nextPapers }, 'Research paper removed.');
    setConfirmDeletePaperId(null);
  }

  // --- Certifications CRUD ---

  function openNewCertModal() {
    setCertModalError(null);
    setCertDraft({
      id: null,
      title: '',
      issuer: '',
      issuedDate: '',
      verificationNo: '',
      headOfDepartment: '',
      description: '',
      imagePath: '',
      tagsText: '',
      isVisible: true,
    });
  }

  function openEditCertModal(cert: CertificationItem) {
    setCertModalError(null);
    setCertDraft({
      id: cert.id,
      title: cert.title,
      issuer: cert.issuer,
      issuedDate: cert.issuedDate,
      verificationNo: cert.verificationNo,
      headOfDepartment: cert.headOfDepartment,
      description: cert.description,
      imagePath: cert.imagePath,
      tagsText: cert.tags.join(', '),
      isVisible: cert.isVisible,
    });
  }

  async function handleCertImageChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !certDraft) return;
    setCertModalError(null);
    setUploadingCertImage(true);
    try {
      const dataUrl = await optimizeImageForUpload(file);
      const uploaded = await adminApi.uploadMedia(dataUrl);
      setCertDraft((prev) => (prev ? { ...prev, imagePath: uploaded.url } : prev));
    } catch (err) {
      setCertModalError(err instanceof Error ? err.message : 'Image upload failed.');
    } finally {
      setUploadingCertImage(false);
      if (certFileInputRef.current) certFileInputRef.current.value = '';
    }
  }

  async function handleSaveCertDraft(e: FormEvent) {
    e.preventDefault();
    if (!certDraft) return;
    setSavingCert(true);
    setCertModalError(null);
    const tags = certDraft.tagsText
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    const payload = {
      title: certDraft.title.trim(),
      issuer: certDraft.issuer.trim(),
      issuedDate: certDraft.issuedDate.trim(),
      verificationNo: certDraft.verificationNo.trim(),
      headOfDepartment: certDraft.headOfDepartment.trim(),
      description: certDraft.description.trim(),
      imagePath: certDraft.imagePath.trim(),
      tags,
      isVisible: certDraft.isVisible,
    };

    try {
      if (certDraft.id === null) {
        const res = await adminApi.createCertification(payload);
        setData((prev) =>
          prev ? { ...prev, certifications: [...prev.certifications, res.certification] } : prev
        );
      } else {
        const res = await adminApi.updateCertification(certDraft.id, payload);
        setData((prev) =>
          prev
            ? {
                ...prev,
                certifications: prev.certifications.map((c) =>
                  c.id === res.certification.id ? res.certification : c
                ),
              }
            : prev
        );
      }
      setCertDraft(null);
    } catch (err) {
      setCertModalError(err instanceof Error ? err.message : 'Failed to save certification.');
    } finally {
      setSavingCert(false);
    }
  }

  async function handleToggleCertVisibility(cert: CertificationItem) {
    setActionBusyId(cert.id);
    setActionError(null);
    try {
      const res = await adminApi.updateCertification(cert.id, { isVisible: !cert.isVisible });
      setData((prev) =>
        prev
          ? {
              ...prev,
              certifications: prev.certifications.map((c) =>
                c.id === res.certification.id ? res.certification : c
              ),
            }
          : prev
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to update certification.');
    } finally {
      setActionBusyId(null);
    }
  }

  async function handleDeleteCert(id: string) {
    setActionBusyId(id);
    setActionError(null);
    try {
      await adminApi.deleteCertification(id);
      setData((prev) =>
        prev
          ? { ...prev, certifications: prev.certifications.filter((c) => c.id !== id) }
          : prev
      );
      setConfirmDeleteCertId(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to delete certification.');
    } finally {
      setActionBusyId(null);
    }
  }

  // --- Technical Skills CRUD ---

  function openNewSkillModal() {
    setSkillModalError(null);
    setSkillDraft({
      id: null,
      category: '',
      iconName: 'code',
      itemsText: '',
      isVisible: true,
    });
  }

  function openEditSkillModal(skill: SkillCategoryItem) {
    setSkillModalError(null);
    setSkillDraft({
      id: skill.id,
      category: skill.category,
      iconName: skill.iconName,
      itemsText: skill.items.map((i) => i.name).join(', '),
      isVisible: skill.isVisible,
    });
  }

  async function handleSaveSkillDraft(e: FormEvent) {
    e.preventDefault();
    if (!skillDraft) return;
    setSavingSkill(true);
    setSkillModalError(null);

    const items = skillDraft.itemsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((name) => ({ name }));

    const payload = {
      category: skillDraft.category.trim(),
      iconName: skillDraft.iconName,
      items,
      isVisible: skillDraft.isVisible,
    };

    try {
      if (skillDraft.id === null) {
        const res = await adminApi.createSkill(payload);
        setData((prev) =>
          prev ? { ...prev, skills: [...prev.skills, res.skill] } : prev
        );
      } else {
        const res = await adminApi.updateSkill(skillDraft.id, payload);
        setData((prev) =>
          prev
            ? {
                ...prev,
                skills: prev.skills.map((s) => (s.id === res.skill.id ? res.skill : s)),
              }
            : prev
        );
      }
      setSkillDraft(null);
    } catch (err) {
      setSkillModalError(err instanceof Error ? err.message : 'Failed to save skill category.');
    } finally {
      setSavingSkill(false);
    }
  }

  async function handleToggleSkillVisibility(skill: SkillCategoryItem) {
    setActionBusyId(skill.id);
    setActionError(null);
    try {
      const res = await adminApi.updateSkill(skill.id, { isVisible: !skill.isVisible });
      setData((prev) =>
        prev
          ? {
              ...prev,
              skills: prev.skills.map((s) => (s.id === res.skill.id ? res.skill : s)),
            }
          : prev
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to update skill visibility.');
    } finally {
      setActionBusyId(null);
    }
  }

  async function handleAddInlineSkillItem(skill: SkillCategoryItem) {
    const val = (inlineSkillInputs[skill.id] || '').trim();
    if (!val) return;
    setActionBusyId(skill.id);
    setActionError(null);
    try {
      const nextItems = [...skill.items, { name: val }];
      const res = await adminApi.updateSkill(skill.id, { items: nextItems });
      setData((prev) =>
        prev
          ? {
              ...prev,
              skills: prev.skills.map((s) => (s.id === res.skill.id ? res.skill : s)),
            }
          : prev
      );
      setInlineSkillInputs((prev) => ({ ...prev, [skill.id]: '' }));
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to add skill item.');
    } finally {
      setActionBusyId(null);
    }
  }

  async function handleRemoveInlineSkillItem(skill: SkillCategoryItem, index: number) {
    setActionBusyId(skill.id);
    setActionError(null);
    try {
      const nextItems = skill.items.filter((_, idx) => idx !== index);
      const res = await adminApi.updateSkill(skill.id, { items: nextItems });
      setData((prev) =>
        prev
          ? {
              ...prev,
              skills: prev.skills.map((s) => (s.id === res.skill.id ? res.skill : s)),
            }
          : prev
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to remove skill item.');
    } finally {
      setActionBusyId(null);
    }
  }

  async function handleDeleteSkill(id: string) {
    setActionBusyId(id);
    setActionError(null);
    try {
      await adminApi.deleteSkill(id);
      setData((prev) =>
        prev ? { ...prev, skills: prev.skills.filter((s) => s.id !== id) } : prev
      );
      setConfirmDeleteSkillId(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to delete skill category.');
    } finally {
      setActionBusyId(null);
    }
  }

  // --- Messages Handlers ---

  async function handleMessageStatus(id: string, status: 'unread' | 'read' | 'archived') {
    const res = await adminApi.updateMessageStatus(id, status);
    setData((prev) =>
      prev
        ? {
            ...prev,
            messages: prev.messages.map((m) => (m.id === id ? res.message : m)),
          }
        : prev
    );
  }

  async function handleDeleteMessage(id: string) {
    await adminApi.deleteMessage(id);
    setData((prev) =>
      prev ? { ...prev, messages: prev.messages.filter((m) => m.id !== id) } : prev
    );
    setConfirmDeleteMessageId(null);
  }

  const filteredProjects = useMemo(() => {
    if (!data) return [];
    const q = projectSearch.trim().toLowerCase();
    return data.projects.filter((p) => {
      if (projectFilter === 'Visible' && !p.isVisible) return false;
      if (projectFilter === 'Hidden' && p.isVisible) return false;
      if (!q) return true;
      return [p.name, p.title, p.description, p.language].some((f) =>
        f.toLowerCase().includes(q)
      );
    });
  }, [data, projectFilter, projectSearch]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#06060b] text-slate-100 flex items-center justify-center">
        <div className="text-sm text-slate-400">Loading Admin Studio...</div>
      </div>
    );
  }

  if (!auth?.authenticated) {
    return (
      <div className="min-h-screen bg-[#06060b] text-slate-100 flex items-center justify-center p-4 relative overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[480px] h-[280px] rounded-full bg-[radial-gradient(ellipse_at_center,rgba(124,58,237,0.28),transparent_70%)] blur-2xl"
        />
        <div className="relative z-10 w-full max-w-md rounded-2xl border border-white/10 bg-[#0b0d14] p-7 space-y-6 shadow-2xl">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#7C3AED] to-[#4F46E5] text-white flex items-center justify-center shadow-[0_0_20px_rgba(124,58,237,0.45)]">
              <Lock className="w-4 h-4" />
            </div>
            <div>
              <h1 className="font-display text-lg font-bold text-white">
                {auth && !auth.configured ? 'Set Admin Passcode' : 'Portfolio Admin'}
              </h1>
              <p className="text-xs text-slate-400">
                {auth && !auth.configured
                  ? 'Create a passcode to lock editing, hiding, and deletion.'
                  : 'Sign in to manage all portfolio sections, projects, skills & inbox.'}
              </p>
            </div>
          </div>

          <form onSubmit={handleAuthSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="admin-pass" className="block text-xs font-medium text-slate-300">
                {auth && !auth.configured ? 'New Passcode (min 4 characters)' : 'Admin Passcode'}
              </label>
              <input
                id="admin-pass"
                type="password"
                required
                minLength={4}
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder="Enter passcode"
                className="w-full rounded-lg border border-white/10 bg-[#07080f] px-3.5 py-2.5 text-sm text-white focus:border-[#8B5CF6] focus:outline-none"
              />
            </div>

            {authError && (
              <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-300">
                {authError}
              </div>
            )}

            <button
              type="submit"
              disabled={authBusy}
              className="w-full rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] px-4 py-2.5 text-sm font-semibold text-white transition-colors cursor-pointer disabled:opacity-60 shadow-[0_0_20px_rgba(124,58,237,0.35)]"
            >
              {authBusy
                ? 'Please wait...'
                : auth && !auth.configured
                ? 'Save Passcode & Enter'
                : 'Sign In'}
            </button>
          </form>

          <button
            type="button"
            onClick={onNavigatePublic}
            className="w-full text-center text-xs text-slate-400 hover:text-white cursor-pointer"
          >
            Back to Public Portfolio
          </button>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="min-h-screen bg-[#06060b] text-slate-100 flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl border border-rose-500/30 bg-[#0b0d14] p-6 space-y-4">
          <h2 className="font-display text-base font-bold text-white">
            Could not load Admin Portfolio
          </h2>
          <p className="text-xs text-rose-300 leading-relaxed">
            {loadError || 'Unable to connect to the portfolio database.'}
          </p>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => void loadPortfolio()}
              className="px-4 py-2 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] text-xs font-semibold text-white cursor-pointer"
            >
              Retry
            </button>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="px-4 py-2 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 text-xs font-medium text-slate-300 cursor-pointer"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  const unreadCount = data.messages.filter((m) => m.status === 'unread').length;
  const visibleCount = data.projects.filter((p) => p.isVisible).length;
  const hiddenCount = data.projects.length - visibleCount;

  const navTabs: { id: AdminTab; label: string; icon: typeof FolderGit2 }[] = [
    { id: 'projects', label: `Projects (${data.projects.length})`, icon: FolderGit2 },
    { id: 'identity', label: 'Hero, About & Visibility', icon: User },
    { id: 'education', label: 'Education & Research', icon: GraduationCap },
    { id: 'certifications', label: `Certifications (${data.certifications.length})`, icon: Award },
    { id: 'experience', label: 'Experience', icon: Briefcase },
    { id: 'skills', label: `Technical Skills (${data.skills.length})`, icon: Code2 },
    { id: 'messages', label: `Inbox (${unreadCount} unread)`, icon: Mail },
  ];

  return (
    <div className="min-h-screen bg-[#06060b] text-slate-100">
      {/* Top Admin Header */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#06060b]/90 backdrop-blur-xl">
        <div
          aria-hidden="true"
          className="h-[1.5px] w-full bg-gradient-to-r from-transparent via-[#7C3AED]/65 to-transparent"
        />
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#7C3AED] to-[#4F46E5] text-white font-display text-xs font-extrabold flex items-center justify-center shadow-[0_0_14px_rgba(124,58,237,0.4)] shrink-0">
              {data.profile.brandName || 'MA'}
            </span>
            <div>
              <span className="font-display text-sm sm:text-base font-bold text-white block leading-tight">
                Portfolio Admin Studio
              </span>
              <span className="text-[11px] text-slate-400 hidden sm:block tabular-nums">
                {visibleCount} visible projects · {data.certifications.length} certs · {data.skills.length} skill groups · {unreadCount} unread
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onNavigatePublic}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-white/10 bg-[#0b0d14] text-slate-200 hover:border-[#8B5CF6] cursor-pointer whitespace-nowrap shrink-0 transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5 text-[#A78BFA]" />
              <span>Public Site</span>
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-white/10 bg-[#0b0d14] text-slate-300 hover:text-white hover:border-rose-500/40 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* 4-Card KPI Summary Strip */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          {[
            {
              label: 'Total Projects',
              value: data.projects.length,
              icon: FolderGit2,
              accent: 'text-[#A78BFA]',
            },
            {
              label: 'Visible / Hidden',
              value: `${visibleCount} / ${hiddenCount}`,
              icon: Eye,
              accent: 'text-emerald-400',
            },
            {
              label: 'Skills & Certs',
              value: `${data.skills.length} / ${data.certifications.length}`,
              icon: Award,
              accent: 'text-amber-400',
            },
            {
              label: 'Unread Messages',
              value: unreadCount,
              icon: Mail,
              accent: 'text-sky-400',
            },
          ].map((stat) => {
            const Icon = stat.icon;
            return (
              <div
                key={stat.label}
                className="rounded-xl border border-white/10 bg-[#0b0d14] p-4 flex items-center justify-between gap-3"
              >
                <div>
                  <span className="block text-[11px] text-slate-400">{stat.label}</span>
                  <span className="font-display text-xl sm:text-2xl font-bold text-white tabular-nums mt-0.5 block">
                    {stat.value}
                  </span>
                </div>
                <div className={`w-9 h-9 rounded-lg bg-white/[0.04] border border-white/10 flex items-center justify-center shrink-0 ${stat.accent}`}>
                  <Icon className="w-4 h-4" />
                </div>
              </div>
            );
          })}
        </section>

        {/* Full-Portfolio Section Navigation Tabs */}
        <nav aria-label="Portfolio sections" className="flex flex-wrap items-center gap-2 border-b border-white/10 pb-4">
          {navTabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActionError(null);
                  setProfileSavedMsg(null);
                  setProfileErrorMsg(null);
                  setActiveTab(tab.id);
                }}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#7C3AED] text-white shadow-[0_0_16px_rgba(124,58,237,0.35)]'
                    : 'bg-[#0b0d14] text-slate-300 border border-white/10 hover:text-white hover:border-white/20'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>

        {actionError && (
          <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-300">
            {actionError}
          </div>
        )}

        {/* 1. PROJECTS & GITHUB AUTO-SYNC TAB */}
        {activeTab === 'projects' && (
          <div className="space-y-6">
            {/* GitHub Auto-Sync Panel */}
            <section className="rounded-2xl border border-white/10 bg-[#0b0d14] p-5 sm:p-6 space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
                    <Github className="w-4 h-4 text-[#A78BFA]" />
                    <span>GitHub Auto-Sync &amp; Project Manager</span>
                  </h2>
                  <p className="text-xs text-slate-400 mt-1">
                    New repositories pushed to GitHub sync automatically by date. Add custom projects, upload screenshots, hide, edit, or delete anytime.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={githubInput}
                    onChange={(e) => setGithubInput(e.target.value)}
                    placeholder="GitHub username"
                    aria-label="GitHub username"
                    className="rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-xs text-white focus:border-[#8B5CF6] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void handleSyncGitHub(false)}
                    disabled={syncing}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-[#7C3AED] hover:bg-[#6D28D9] text-white cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                    <span>{syncing ? 'Syncing...' : 'Sync GitHub Now'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSyncGitHub(true)}
                    disabled={syncing}
                    title="Re-import any previously deleted GitHub repositories"
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-white/10 bg-[#07080f] text-slate-300 hover:text-white hover:border-[#8B5CF6] cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Restore Deleted</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-3 border-t border-white/5 text-xs text-slate-400">
                <div>
                  <span className="text-slate-300 font-medium">Last Auto-Sync:</span>{' '}
                  <span className="tabular-nums">
                    {data.githubSync.lastSyncedAt
                      ? new Date(data.githubSync.lastSyncedAt).toLocaleString()
                      : 'Pending'}
                  </span>
                  {data.githubSync.syncError && (
                    <span className="text-rose-400 ml-2">({data.githubSync.syncError})</span>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 bg-[#07080f] border border-white/10 rounded-lg px-3 py-1.5">
                  <span className="truncate font-mono text-[11px] text-slate-300">
                    Webhook: {data.webhookUrl}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(data.webhookUrl);
                      setCopiedWebhook(true);
                      window.setTimeout(() => setCopiedWebhook(false), 2000);
                    }}
                    className="inline-flex items-center gap-1 text-[11px] text-[#A78BFA] hover:underline cursor-pointer shrink-0"
                  >
                    {copiedWebhook ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedWebhook ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>

              {syncNotice && (
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2 text-xs text-emerald-300">
                  {syncNotice}
                </div>
              )}
            </section>

            {/* Filter, Add Custom Project & Search Bar */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {(['All', 'Visible', 'Hidden'] as const).map((filter) => (
                  <button
                    key={filter}
                    type="button"
                    onClick={() => setProjectFilter(filter)}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                      projectFilter === filter
                        ? 'bg-[#7C3AED] text-white'
                        : 'bg-[#0b0d14] text-slate-300 border border-white/10 hover:text-white'
                    }`}
                  >
                    {filter}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={openNewProjectModal}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Custom Project</span>
                </button>
              </div>

              <div className="relative w-full sm:w-72">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={projectSearch}
                  onChange={(e) => setProjectSearch(e.target.value)}
                  placeholder="Filter repositories..."
                  className="w-full pl-9 pr-3 py-2 rounded-lg border border-white/10 bg-[#0b0d14] text-xs text-white focus:border-[#8B5CF6] focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-3">
              {filteredProjects.map((project) => {
                const thumbSrc = resolveAssetUrl(project.imageUrl);
                const isConfirmingDelete = confirmDeleteProjectId === project.id;
                const isBusy = actionBusyId === project.id;

                return (
                  <article
                    key={project.id}
                    className={`rounded-xl border p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 transition-colors ${
                      project.isVisible
                        ? 'border-white/10 bg-[#0b0d14]'
                        : 'border-amber-500/25 bg-[#0b0d14]/65'
                    }`}
                  >
                    <div className="flex items-start sm:items-center gap-4 min-w-0 flex-1">
                      <div className="w-28 sm:w-36 aspect-[16/10] rounded-lg border border-white/10 bg-[#07080f] flex items-center justify-center shrink-0 overflow-hidden p-1">
                        {thumbSrc ? (
                          <img
                            src={thumbSrc}
                            alt={project.title}
                            referrerPolicy="no-referrer"
                            onLoad={(e) => {
                              const img = e.currentTarget;
                              if (img.naturalWidth > 0 && img.naturalHeight > img.naturalWidth * 1.15) {
                                setTallAdminProjectImgs((prev) =>
                                  prev[project.id] ? prev : { ...prev, [project.id]: true }
                                );
                              }
                            }}
                            className={
                              tallAdminProjectImgs[project.id]
                                ? 'w-full h-full object-cover object-top rounded'
                                : 'w-full h-full object-contain rounded'
                            }
                          />
                        ) : (
                          <span className="text-[11px] font-mono text-slate-500 text-center px-1 truncate">
                            {project.language || 'No Image'}
                          </span>
                        )}
                      </div>

                      <div className="min-w-0 space-y-1 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-display text-sm font-bold text-white truncate">
                            {project.title}
                          </h3>
                          <span className="text-[11px] font-mono text-slate-400">
                            ({project.name})
                          </span>
                          <span
                            className={`text-[11px] font-semibold px-2 py-0.5 rounded ${
                              project.isVisible
                                ? 'bg-emerald-500/15 text-emerald-300'
                                : 'bg-amber-500/15 text-amber-300'
                            }`}
                          >
                            {project.isVisible
                              ? 'Visible on Public'
                              : project.isEmptyRepo
                              ? 'Hidden (Empty Repo)'
                              : 'Hidden'}
                          </span>
                        </div>

                        <p className="text-xs text-slate-400 line-clamp-2">{project.description}</p>

                        <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 tabular-nums">
                          <span className="inline-flex items-center gap-1 text-slate-400">
                            <Calendar className="w-3 h-3 text-[#A78BFA]" />
                            {formatDateLabel(project.repoUpdatedAt)}
                          </span>
                          <span>·</span>
                          <span>{project.language || (project.isEmptyRepo ? 'No code pushed yet' : 'Unknown')}</span>
                          {project.githubUrl && (
                            <>
                              <span>·</span>
                              <a
                                href={sanitizeHref(project.githubUrl)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-[#A78BFA] hover:underline"
                              >
                                GitHub Repo
                              </a>
                            </>
                          )}
                          {project.liveUrl && (
                            <>
                              <span>·</span>
                              <a
                                href={sanitizeHref(project.liveUrl)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-[#A78BFA] hover:underline"
                              >
                                Live URL
                              </a>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleToggleVisibility(project)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors disabled:opacity-60 ${
                          project.isVisible
                            ? 'border border-amber-500/30 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20'
                            : 'border border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20'
                        }`}
                      >
                        {project.isVisible ? (
                          <>
                            <EyeOff className="w-3.5 h-3.5" />
                            <span>Hide</span>
                          </>
                        ) : (
                          <>
                            <Eye className="w-3.5 h-3.5" />
                            <span>Show</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleToggleFeatured(project)}
                        title="Toggle featured"
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border cursor-pointer disabled:opacity-60 ${
                          project.featured
                            ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                            : 'border-white/10 bg-[#07080f] text-slate-400 hover:text-white'
                        }`}
                      >
                        <Star className={`w-3.5 h-3.5 ${project.featured ? 'fill-current' : ''}`} />
                      </button>

                      <button
                        type="button"
                        onClick={() => openEditProjectModal(project)}
                        title="Edit project & upload full screenshot"
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium border border-white/10 bg-[#07080f] text-slate-200 hover:border-[#8B5CF6] cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </button>

                      {isConfirmingDelete ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleDeleteProject(project.id)}
                            className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white cursor-pointer"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteProjectId(null)}
                            className="px-2.5 py-1.5 rounded-lg text-xs font-medium border border-white/10 bg-[#07080f] text-slate-300 hover:text-white cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteProjectId(project.id)}
                          title="Delete project permanently"
                          className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-rose-500/25 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        )}

        {/* 2. IDENTITY, HERO, ABOUT, CV, STRENGTHS & SECTION VISIBILITY TAB */}
        {activeTab === 'identity' && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void persistProfilePatch(data.profile, 'Identity, Hero, About, Contact & section visibility saved.');
            }}
            className="space-y-6"
          >
            {/* Hero & Identity */}
            <section className="rounded-2xl border border-white/10 bg-[#0b0d14] p-6 space-y-5">
              <h2 className="font-display text-base font-bold text-white">
                Hero &amp; Identity Details
              </h2>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-300">Brand Monogram</label>
                  <input
                    type="text"
                    value={data.profile.brandName}
                    onChange={(e) =>
                      updateProfileDraft((p) => ({ ...p, brandName: e.target.value }))
                    }
                    className="w-full rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-sm text-white focus:border-[#8B5CF6] focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-300">Full Name</label>
                  <input
                    type="text"
                    value={data.profile.fullName}
                    onChange={(e) =>
                      updateProfileDraft((p) => ({ ...p, fullName: e.target.value }))
                    }
                    className="w-full rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-sm text-white focus:border-[#8B5CF6] focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-300">Role Headline</label>
                  <input
                    type="text"
                    value={data.profile.roleHeadline}
                    onChange={(e) =>
                      updateProfileDraft((p) => ({ ...p, roleHeadline: e.target.value }))
                    }
                    className="w-full rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-sm text-white focus:border-[#8B5CF6] focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-300">Availability Badge</label>
                  <input
                    type="text"
                    value={data.profile.availabilityBadge}
                    onChange={(e) =>
                      updateProfileDraft((p) => ({ ...p, availabilityBadge: e.target.value }))
                    }
                    className="w-full rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-sm text-white focus:border-[#8B5CF6] focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-300">Hero Summary</label>
                <textarea
                  rows={2}
                  value={data.profile.heroSummary}
                  onChange={(e) =>
                    updateProfileDraft((p) => ({ ...p, heroSummary: e.target.value }))
                  }
                  className="w-full rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-sm text-white focus:border-[#8B5CF6] focus:outline-none"
                />
              </div>

              {/* Avatar & CV PDF Uploads */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2 border-t border-white/10">
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-medium text-slate-300">Profile Photo</label>
                    <div>
                      <input
                        ref={avatarFileInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        onChange={handleAvatarUpload}
                        className="hidden"
                      />
                      <button
                        type="button"
                        disabled={uploadingAvatar}
                        onClick={() => avatarFileInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#7C3AED] hover:bg-[#6D28D9] text-white cursor-pointer disabled:opacity-60"
                      >
                        <ImagePlus className="w-3.5 h-3.5" />
                        <span>{uploadingAvatar ? 'Uploading...' : 'Upload Photo'}</span>
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="w-16 h-20 rounded-lg border border-white/10 bg-[#07080f] overflow-hidden flex items-center justify-center shrink-0">
                      {resolveAssetUrl(data.profile.avatarPath) ? (
                        <img
                          src={resolveAssetUrl(data.profile.avatarPath)}
                          alt="Profile preview"
                          className="w-full h-full object-contain"
                        />
                      ) : (
                        <span className="text-[11px] text-slate-500">None</span>
                      )}
                    </div>
                    <input
                      type="text"
                      value={data.profile.avatarPath}
                      onChange={(e) =>
                        updateProfileDraft((p) => ({ ...p, avatarPath: e.target.value }))
                      }
                      placeholder="/assets/aistudio/... or uploaded URL"
                      className="w-full rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-xs text-white focus:border-[#8B5CF6] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-medium text-slate-300">Resume / CV PDF</label>
                    <div>
                      <input
                        ref={cvFileInputRef}
                        type="file"
                        accept="application/pdf"
                        onChange={handleCvUpload}
                        className="hidden"
                      />
                      <button
                        type="button"
                        disabled={uploadingCv}
                        onClick={() => cvFileInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#7C3AED] hover:bg-[#6D28D9] text-white cursor-pointer disabled:opacity-60"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>{uploadingCv ? 'Uploading...' : 'Upload PDF'}</span>
                      </button>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <input
                      type="text"
                      value={data.profile.cvDownloadName}
                      onChange={(e) =>
                        updateProfileDraft((p) => ({ ...p, cvDownloadName: e.target.value }))
                      }
                      placeholder="Download filename (e.g. Mohammad-Arifain-CV.pdf)"
                      className="w-full rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-xs text-white focus:border-[#8B5CF6] focus:outline-none"
                    />
                    <input
                      type="text"
                      value={data.profile.cvPdfPath}
                      onChange={(e) =>
                        updateProfileDraft((p) => ({ ...p, cvPdfPath: e.target.value }))
                      }
                      placeholder="/assets/... or /api/public/media/..."
                      className="w-full rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-xs text-white focus:border-[#8B5CF6] focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            </section>

            {/* About Me, Stats & Strengths */}
            <section className="rounded-2xl border border-white/10 bg-[#0b0d14] p-6 space-y-5">
              <h2 className="font-display text-base font-bold text-white">
                About Me, Career Stats &amp; Strengths
              </h2>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-300">About Paragraph</label>
                <textarea
                  rows={3}
                  value={data.profile.aboutParagraph}
                  onChange={(e) =>
                    updateProfileDraft((p) => ({ ...p, aboutParagraph: e.target.value }))
                  }
                  className="w-full rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-sm text-white focus:border-[#8B5CF6] focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-300">Career Goals</label>
                <textarea
                  rows={2}
                  value={data.profile.careerGoals}
                  onChange={(e) =>
                    updateProfileDraft((p) => ({ ...p, careerGoals: e.target.value }))
                  }
                  className="w-full rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-sm text-white focus:border-[#8B5CF6] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-300">
                    Expected Graduation Stat
                  </label>
                  <input
                    type="text"
                    value={data.profile.stats.expectedGraduation}
                    onChange={(e) =>
                      updateProfileDraft((p) => ({
                        ...p,
                        stats: { ...p.stats, expectedGraduation: e.target.value },
                      }))
                    }
                    className="w-full rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-sm text-white focus:border-[#8B5CF6] focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-300">
                    Internships Completed Stat
                  </label>
                  <input
                    type="text"
                    value={data.profile.stats.internshipsCompleted}
                    onChange={(e) =>
                      updateProfileDraft((p) => ({
                        ...p,
                        stats: { ...p.stats, internshipsCompleted: e.target.value },
                      }))
                    }
                    className="w-full rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-sm text-white focus:border-[#8B5CF6] focus:outline-none"
                  />
                </div>
              </div>

              {/* Professional Strengths */}
              <div className="space-y-2.5 pt-2 border-t border-white/10">
                <label className="block text-xs font-medium text-slate-300">
                  Professional Strengths (Shown under Technical Skills)
                </label>
                <div className="flex flex-wrap gap-2">
                  {data.profile.strengths.map((item, idx) => (
                    <span
                      key={`${item}-${idx}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs border border-white/10 bg-[#07080f] text-slate-200"
                    >
                      <span>{item}</span>
                      <button
                        type="button"
                        onClick={() =>
                          updateProfileDraft((p) => ({
                            ...p,
                            strengths: p.strengths.filter((_, i) => i !== idx),
                          }))
                        }
                        aria-label={`Remove ${item}`}
                        className="text-slate-400 hover:text-rose-400 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </span>
                  ))}
                </div>
                <div className="flex gap-2 max-w-md">
                  <input
                    type="text"
                    value={newStrength}
                    onChange={(e) => setNewStrength(e.target.value)}
                    placeholder="Add strength (e.g. REST API Security)"
                    className="flex-1 rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-xs text-white focus:border-[#8B5CF6] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const trimmed = newStrength.trim();
                      if (!trimmed) return;
                      updateProfileDraft((p) => ({
                        ...p,
                        strengths: [...p.strengths, trimmed],
                      }));
                      setNewStrength('');
                    }}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-lg text-xs font-semibold border border-white/10 bg-[#07080f] text-slate-200 hover:border-[#8B5CF6] cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add</span>
                  </button>
                </div>
              </div>
            </section>

            {/* Contact & Social Links */}
            <section className="rounded-2xl border border-white/10 bg-[#0b0d14] p-6 space-y-4">
              <h2 className="font-display text-base font-bold text-white">
                Contact Info &amp; Social Links
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-300">Email</label>
                  <input
                    type="email"
                    value={data.profile.email}
                    onChange={(e) =>
                      updateProfileDraft((p) => ({ ...p, email: e.target.value }))
                    }
                    className="w-full rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-sm text-white focus:border-[#8B5CF6] focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-300">Phone</label>
                  <input
                    type="text"
                    value={data.profile.phone}
                    onChange={(e) =>
                      updateProfileDraft((p) => ({ ...p, phone: e.target.value }))
                    }
                    className="w-full rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-sm text-white focus:border-[#8B5CF6] focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-300">Location</label>
                  <input
                    type="text"
                    value={data.profile.location}
                    onChange={(e) =>
                      updateProfileDraft((p) => ({ ...p, location: e.target.value }))
                    }
                    className="w-full rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-sm text-white focus:border-[#8B5CF6] focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-300">GitHub Username</label>
                  <input
                    type="text"
                    value={data.profile.githubUsername}
                    onChange={(e) =>
                      updateProfileDraft((p) => ({ ...p, githubUsername: e.target.value }))
                    }
                    className="w-full rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-sm text-white focus:border-[#8B5CF6] focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-300">GitHub URL</label>
                  <input
                    type="url"
                    value={data.profile.githubUrl}
                    onChange={(e) =>
                      updateProfileDraft((p) => ({ ...p, githubUrl: e.target.value }))
                    }
                    className="w-full rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-sm text-white focus:border-[#8B5CF6] focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-300">LinkedIn URL</label>
                  <input
                    type="url"
                    value={data.profile.linkedinUrl}
                    onChange={(e) =>
                      updateProfileDraft((p) => ({ ...p, linkedinUrl: e.target.value }))
                    }
                    className="w-full rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-sm text-white focus:border-[#8B5CF6] focus:outline-none"
                  />
                </div>
              </div>
            </section>

            {/* Section Visibility Switches */}
            <section className="rounded-2xl border border-white/10 bg-[#0b0d14] p-6 space-y-4">
              <h2 className="font-display text-base font-bold text-white">
                Public Section Visibility
              </h2>
              <p className="text-xs text-slate-400">
                Uncheck any section below to hide it completely from your public portfolio.
              </p>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {(
                  [
                    ['showAboutSection', 'About Section'],
                    ['showEducationSection', 'Education & Credentials'],
                    ['showExperienceSection', 'Experience Section'],
                    ['showProjectsSection', 'Featured Projects'],
                    ['showSkillsSection', 'Technical Skills'],
                    ['showContactSection', 'Get In Touch Contact'],
                  ] as const
                ).map(([key, label]) => (
                  <label
                    key={key}
                    className="flex items-center gap-2.5 rounded-lg border border-white/10 bg-[#07080f] px-3 py-2.5 text-xs text-slate-200 cursor-pointer hover:border-[#8B5CF6]/50"
                  >
                    <input
                      type="checkbox"
                      checked={data.profile[key]}
                      onChange={(e) =>
                        updateProfileDraft((p) => ({ ...p, [key]: e.target.checked }))
                      }
                      className="accent-[#7C3AED]"
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </section>

            {profileErrorMsg && (
              <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-300">
                {profileErrorMsg}
              </div>
            )}
            {profileSavedMsg && (
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-300">
                {profileSavedMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={profileSaving}
              className="px-6 py-2.5 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] text-sm font-semibold text-white cursor-pointer disabled:opacity-60 shadow-[0_0_20px_rgba(124,58,237,0.35)]"
            >
              {profileSaving ? 'Saving...' : 'Save Identity & Settings'}
            </button>
          </form>
        )}

        {/* 3. EDUCATION & RESEARCH PAPERS TAB */}
        {activeTab === 'education' && (
          <div className="space-y-6">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void persistProfilePatch(
                  { education: data.profile.education },
                  'Education & coursework saved.'
                );
              }}
              className="rounded-2xl border border-white/10 bg-[#0b0d14] p-6 space-y-5"
            >
              <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
                <GraduationCap className="w-4 h-4 text-[#A78BFA]" />
                <span>University &amp; HSC Education</span>
              </h2>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-300">Degree Title</label>
                  <input
                    type="text"
                    value={data.profile.education.degree}
                    onChange={(e) =>
                      updateProfileDraft((p) => ({
                        ...p,
                        education: { ...p.education, degree: e.target.value },
                      }))
                    }
                    className="w-full rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-sm text-white focus:border-[#8B5CF6] focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-300">Institution</label>
                  <input
                    type="text"
                    value={data.profile.education.institution}
                    onChange={(e) =>
                      updateProfileDraft((p) => ({
                        ...p,
                        education: { ...p.education, institution: e.target.value },
                      }))
                    }
                    className="w-full rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-sm text-white focus:border-[#8B5CF6] focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-300">Department</label>
                  <input
                    type="text"
                    value={data.profile.education.department}
                    onChange={(e) =>
                      updateProfileDraft((p) => ({
                        ...p,
                        education: { ...p.education, department: e.target.value },
                      }))
                    }
                    className="w-full rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-sm text-white focus:border-[#8B5CF6] focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-300">Campus Location</label>
                  <input
                    type="text"
                    value={data.profile.education.location}
                    onChange={(e) =>
                      updateProfileDraft((p) => ({
                        ...p,
                        education: { ...p.education, location: e.target.value },
                      }))
                    }
                    className="w-full rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-sm text-white focus:border-[#8B5CF6] focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-300">Expected Label</label>
                  <input
                    type="text"
                    value={data.profile.education.expected}
                    onChange={(e) =>
                      updateProfileDraft((p) => ({
                        ...p,
                        education: { ...p.education, expected: e.target.value },
                      }))
                    }
                    className="w-full rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-sm text-white focus:border-[#8B5CF6] focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-300">Status</label>
                  <input
                    type="text"
                    value={data.profile.education.status}
                    onChange={(e) =>
                      updateProfileDraft((p) => ({
                        ...p,
                        education: { ...p.education, status: e.target.value },
                      }))
                    }
                    className="w-full rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-sm text-white focus:border-[#8B5CF6] focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-300">Education Description</label>
                <textarea
                  rows={2}
                  value={data.profile.education.description}
                  onChange={(e) =>
                    updateProfileDraft((p) => ({
                      ...p,
                      education: { ...p.education, description: e.target.value },
                    }))
                  }
                  className="w-full rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-sm text-white focus:border-[#8B5CF6] focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-300">Academic &amp; Security Focus</label>
                <textarea
                  rows={2}
                  value={data.profile.education.securityFocus}
                  onChange={(e) =>
                    updateProfileDraft((p) => ({
                      ...p,
                      education: { ...p.education, securityFocus: e.target.value },
                    }))
                  }
                  className="w-full rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-sm text-white focus:border-[#8B5CF6] focus:outline-none"
                />
              </div>

              {/* HSC Details */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-white/10">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-300">HSC Title</label>
                  <input
                    type="text"
                    value={data.profile.education.hscTitle}
                    onChange={(e) =>
                      updateProfileDraft((p) => ({
                        ...p,
                        education: { ...p.education, hscTitle: e.target.value },
                      }))
                    }
                    className="w-full rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-sm text-white focus:border-[#8B5CF6] focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-300">HSC Institution</label>
                  <input
                    type="text"
                    value={data.profile.education.hscInstitution}
                    onChange={(e) =>
                      updateProfileDraft((p) => ({
                        ...p,
                        education: { ...p.education, hscInstitution: e.target.value },
                      }))
                    }
                    className="w-full rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-sm text-white focus:border-[#8B5CF6] focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-300">HSC Year</label>
                  <input
                    type="text"
                    value={data.profile.education.hscYear}
                    onChange={(e) =>
                      updateProfileDraft((p) => ({
                        ...p,
                        education: { ...p.education, hscYear: e.target.value },
                      }))
                    }
                    className="w-full rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-sm text-white focus:border-[#8B5CF6] focus:outline-none"
                  />
                </div>
              </div>

              {/* Key Coursework Columns */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2 border-t border-white/10">
                <div className="space-y-2.5">
                  <label className="block text-xs font-medium text-slate-300">
                    Key Coursework (Left Column)
                  </label>
                  <div className="space-y-1.5">
                    {data.profile.education.keyAreasLeft.map((area, idx) => (
                      <div
                        key={`${area}-${idx}`}
                        className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#07080f] px-3 py-1.5 text-xs text-slate-200"
                      >
                        <span className="truncate">{area}</span>
                        <button
                          type="button"
                          onClick={() =>
                            updateProfileDraft((p) => ({
                              ...p,
                              education: {
                                ...p.education,
                                keyAreasLeft: p.education.keyAreasLeft.filter((_, i) => i !== idx),
                              },
                            }))
                          }
                          className="text-slate-400 hover:text-rose-400 cursor-pointer shrink-0"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newLeftArea}
                      onChange={(e) => setNewLeftArea(e.target.value)}
                      placeholder="Add coursework..."
                      className="flex-1 rounded-lg border border-white/10 bg-[#07080f] px-3 py-1.5 text-xs text-white focus:border-[#8B5CF6] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const v = newLeftArea.trim();
                        if (!v) return;
                        updateProfileDraft((p) => ({
                          ...p,
                          education: {
                            ...p.education,
                            keyAreasLeft: [...p.education.keyAreasLeft, v],
                          },
                        }));
                        setNewLeftArea('');
                      }}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-white/10 bg-[#07080f] hover:border-[#8B5CF6] cursor-pointer"
                    >
                      Add
                    </button>
                  </div>
                </div>

                <div className="space-y-2.5">
                  <label className="block text-xs font-medium text-slate-300">
                    Key Coursework (Right Column)
                  </label>
                  <div className="space-y-1.5">
                    {data.profile.education.keyAreasRight.map((area, idx) => (
                      <div
                        key={`${area}-${idx}`}
                        className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#07080f] px-3 py-1.5 text-xs text-slate-200"
                      >
                        <span className="truncate">{area}</span>
                        <button
                          type="button"
                          onClick={() =>
                            updateProfileDraft((p) => ({
                              ...p,
                              education: {
                                ...p.education,
                                keyAreasRight: p.education.keyAreasRight.filter((_, i) => i !== idx),
                              },
                            }))
                          }
                          className="text-slate-400 hover:text-rose-400 cursor-pointer shrink-0"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newRightArea}
                      onChange={(e) => setNewRightArea(e.target.value)}
                      placeholder="Add coursework..."
                      className="flex-1 rounded-lg border border-white/10 bg-[#07080f] px-3 py-1.5 text-xs text-white focus:border-[#8B5CF6] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const v = newRightArea.trim();
                        if (!v) return;
                        updateProfileDraft((p) => ({
                          ...p,
                          education: {
                            ...p.education,
                            keyAreasRight: [...p.education.keyAreasRight, v],
                          },
                        }));
                        setNewRightArea('');
                      }}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-white/10 bg-[#07080f] hover:border-[#8B5CF6] cursor-pointer"
                    >
                      Add
                    </button>
                  </div>
                </div>
              </div>

              {profileSavedMsg && (
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2 text-xs text-emerald-300">
                  {profileSavedMsg}
                </div>
              )}

              <button
                type="submit"
                disabled={profileSaving}
                className="px-5 py-2.5 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] text-sm font-semibold text-white cursor-pointer disabled:opacity-60"
              >
                {profileSaving ? 'Saving...' : 'Save Education Settings'}
              </button>
            </form>

            {/* Research Papers Manager */}
            <section className="rounded-2xl border border-white/10 bg-[#0b0d14] p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
                    <BookOpen className="w-4 h-4 text-[#A78BFA]" />
                    <span>Research Papers ({data.profile.researchPapers.length})</span>
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Add, edit, or delete research papers shown under the Research Papers tab.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={openNewPaperModal}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#7C3AED] hover:bg-[#6D28D9] text-white cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Research Paper</span>
                </button>
              </div>

              {data.profile.researchPapers.length === 0 ? (
                <div className="rounded-xl border border-dashed border-white/15 bg-[#07080f] p-8 text-center text-xs text-slate-400">
                  No research papers added yet. Click &ldquo;Add Research Paper&rdquo; to publish one.
                </div>
              ) : (
                <div className="space-y-3">
                  {data.profile.researchPapers.map((paper) => {
                    const confirming = confirmDeletePaperId === paper.id;
                    return (
                      <article
                        key={paper.id}
                        className="rounded-xl border border-white/10 bg-[#07080f] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                      >
                        <div className="space-y-1 min-w-0 flex-1">
                          <div className="flex items-center gap-2 text-xs text-[#A78BFA]">
                            <span>{paper.venue || 'Publication'}</span>
                            {paper.year && <span className="font-mono">· {paper.year}</span>}
                          </div>
                          <h3 className="font-display text-sm font-bold text-white">{paper.title}</h3>
                          <p className="text-xs text-slate-400">{paper.authors}</p>
                          <p className="text-xs text-slate-300 line-clamp-2">{paper.abstract}</p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => openEditPaperModal(paper)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium border border-white/10 bg-[#0b0d14] text-slate-200 hover:border-[#8B5CF6] cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>Edit</span>
                          </button>
                          {confirming ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => void handleDeletePaper(paper.id)}
                                className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-rose-600 text-white cursor-pointer"
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeletePaperId(null)}
                                className="px-2.5 py-1.5 rounded-lg text-xs border border-white/10 text-slate-300 cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeletePaperId(paper.id)}
                              className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-rose-500/25 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}

        {/* 4. CERTIFICATIONS TAB */}
        {activeTab === 'certifications' && (
          <div className="space-y-5">
            <div className="rounded-2xl border border-white/10 bg-[#0b0d14] p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
                  <Award className="w-4 h-4 text-[#A78BFA]" />
                  <span>Certifications ({data.certifications.length})</span>
                </h2>
                <p className="text-xs text-slate-400 mt-1">
                  Add new certificates with uploaded images, update verification details, hide/show, or delete anytime.
                </p>
              </div>
              <button
                type="button"
                onClick={openNewCertModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-[#7C3AED] hover:bg-[#6D28D9] text-white cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Certification</span>
              </button>
            </div>

            {data.certifications.length === 0 ? (
              <div className="rounded-2xl border border-white/10 bg-[#0b0d14] p-10 text-center text-xs text-slate-400">
                No certifications added yet.
              </div>
            ) : (
              <div className="space-y-3">
                {data.certifications.map((cert) => {
                  const thumb = resolveAssetUrl(cert.imagePath);
                  const confirming = confirmDeleteCertId === cert.id;
                  const busy = actionBusyId === cert.id;

                  return (
                    <article
                      key={cert.id}
                      className={`rounded-xl border p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
                        cert.isVisible
                          ? 'border-white/10 bg-[#0b0d14]'
                          : 'border-amber-500/25 bg-[#0b0d14]/65'
                      }`}
                    >
                      <div className="flex items-start sm:items-center gap-4 min-w-0 flex-1">
                        <div className="w-24 sm:w-28 aspect-[4/3] rounded-lg border border-white/10 bg-[#07080f] flex items-center justify-center shrink-0 overflow-hidden p-1">
                          {thumb ? (
                            <img
                              src={thumb}
                              alt={cert.title}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-contain"
                            />
                          ) : (
                            <Award className="w-6 h-6 text-[#A78BFA]" />
                          )}
                        </div>

                        <div className="min-w-0 space-y-1 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-display text-sm font-bold text-white">
                              {cert.title}
                            </h3>
                            <span
                              className={`text-[11px] font-semibold px-2 py-0.5 rounded ${
                                cert.isVisible
                                  ? 'bg-emerald-500/15 text-emerald-300'
                                  : 'bg-amber-500/15 text-amber-300'
                              }`}
                            >
                              {cert.isVisible ? 'Visible' : 'Hidden'}
                            </span>
                          </div>
                          <p className="text-xs text-[#A78BFA]">
                            {cert.issuer} {cert.issuedDate ? `· Issued ${cert.issuedDate}` : ''}
                          </p>
                          <p className="text-xs text-slate-400 line-clamp-2">{cert.description}</p>
                          {cert.verificationNo && (
                            <p className="text-[11px] font-mono text-slate-400">
                              ID: {cert.verificationNo}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleToggleCertVisibility(cert)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                            cert.isVisible
                              ? 'border border-amber-500/30 bg-amber-500/10 text-amber-300'
                              : 'border border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                          }`}
                        >
                          {cert.isVisible ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          <span>{cert.isVisible ? 'Hide' : 'Show'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => openEditCertModal(cert)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium border border-white/10 bg-[#07080f] text-slate-200 hover:border-[#8B5CF6] cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>Edit</span>
                        </button>

                        {confirming ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleDeleteCert(cert.id)}
                              className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-rose-600 text-white cursor-pointer"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteCertId(null)}
                              className="px-2.5 py-1.5 rounded-lg text-xs border border-white/10 text-slate-300 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteCertId(cert.id)}
                            className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-rose-500/25 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* 5. EXPERIENCE TAB */}
        {activeTab === 'experience' && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void persistProfilePatch(
                { experience: data.profile.experience },
                'Experience details saved.'
              );
            }}
            className="rounded-2xl border border-white/10 bg-[#0b0d14] p-6 space-y-5"
          >
            <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
              <Briefcase className="w-4 h-4 text-[#A78BFA]" />
              <span>Professional Experience</span>
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-300">Role Title</label>
                <input
                  type="text"
                  value={data.profile.experience.title}
                  onChange={(e) =>
                    updateProfileDraft((p) => ({
                      ...p,
                      experience: { ...p.experience, title: e.target.value },
                    }))
                  }
                  className="w-full rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-sm text-white focus:border-[#8B5CF6] focus:outline-none"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-300">Company / Subtitle</label>
                <input
                  type="text"
                  value={data.profile.experience.subtitle}
                  onChange={(e) =>
                    updateProfileDraft((p) => ({
                      ...p,
                      experience: { ...p.experience, subtitle: e.target.value },
                    }))
                  }
                  className="w-full rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-sm text-white focus:border-[#8B5CF6] focus:outline-none"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-300">Period</label>
                <input
                  type="text"
                  value={data.profile.experience.period}
                  onChange={(e) =>
                    updateProfileDraft((p) => ({
                      ...p,
                      experience: { ...p.experience, period: e.target.value },
                    }))
                  }
                  className="w-full rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-sm text-white focus:border-[#8B5CF6] focus:outline-none"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-300">Location</label>
                <input
                  type="text"
                  value={data.profile.experience.location}
                  onChange={(e) =>
                    updateProfileDraft((p) => ({
                      ...p,
                      experience: { ...p.experience, location: e.target.value },
                    }))
                  }
                  className="w-full rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-sm text-white focus:border-[#8B5CF6] focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-300">Experience Summary</label>
              <textarea
                rows={3}
                value={data.profile.experience.description}
                onChange={(e) =>
                  updateProfileDraft((p) => ({
                    ...p,
                    experience: { ...p.experience, description: e.target.value },
                  }))
                }
                className="w-full rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-sm text-white focus:border-[#8B5CF6] focus:outline-none"
              />
            </div>

            {/* Key Highlights */}
            <div className="space-y-2.5 pt-2 border-t border-white/10">
              <label className="block text-xs font-medium text-slate-300">Key Highlights</label>
              <div className="space-y-2">
                {data.profile.experience.highlights.map((item, idx) => (
                  <div
                    key={idx}
                    className="flex items-center gap-2"
                  >
                    <input
                      type="text"
                      value={item}
                      onChange={(e) =>
                        updateProfileDraft((p) => ({
                          ...p,
                          experience: {
                            ...p.experience,
                            highlights: p.experience.highlights.map((h, i) =>
                              i === idx ? e.target.value : h
                            ),
                          },
                        }))
                      }
                      className="flex-1 rounded-lg border border-white/10 bg-[#07080f] px-3 py-1.5 text-xs text-white focus:border-[#8B5CF6] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updateProfileDraft((p) => ({
                          ...p,
                          experience: {
                            ...p.experience,
                            highlights: p.experience.highlights.filter((_, i) => i !== idx),
                          },
                        }))
                      }
                      className="w-8 h-8 rounded-lg border border-rose-500/25 bg-rose-500/10 text-rose-300 flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newHighlight}
                  onChange={(e) => setNewHighlight(e.target.value)}
                  placeholder="Add new highlight..."
                  className="flex-1 rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-xs text-white focus:border-[#8B5CF6] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    const v = newHighlight.trim();
                    if (!v) return;
                    updateProfileDraft((p) => ({
                      ...p,
                      experience: {
                        ...p.experience,
                        highlights: [...p.experience.highlights, v],
                      },
                    }));
                    setNewHighlight('');
                  }}
                  className="px-3.5 py-2 rounded-lg text-xs font-semibold border border-white/10 bg-[#07080f] hover:border-[#8B5CF6] cursor-pointer"
                >
                  Add Highlight
                </button>
              </div>
            </div>

            {/* Tech Stack */}
            <div className="space-y-2.5 pt-2 border-t border-white/10">
              <label className="block text-xs font-medium text-slate-300">Tech Stack Tags</label>
              <div className="flex flex-wrap gap-2">
                {data.profile.experience.stack.map((tech, idx) => (
                  <span
                    key={`${tech}-${idx}`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs border border-white/10 bg-[#07080f] text-slate-200"
                  >
                    <span>{tech}</span>
                    <button
                      type="button"
                      onClick={() =>
                        updateProfileDraft((p) => ({
                          ...p,
                          experience: {
                            ...p.experience,
                            stack: p.experience.stack.filter((_, i) => i !== idx),
                          },
                        }))
                      }
                      className="text-slate-400 hover:text-rose-400 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </span>
                ))}
              </div>
              <div className="flex gap-2 max-w-md">
                <input
                  type="text"
                  value={newStackTag}
                  onChange={(e) => setNewStackTag(e.target.value)}
                  placeholder="Add tech (e.g. Docker)"
                  className="flex-1 rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-xs text-white focus:border-[#8B5CF6] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    const v = newStackTag.trim();
                    if (!v) return;
                    updateProfileDraft((p) => ({
                      ...p,
                      experience: {
                        ...p.experience,
                        stack: [...p.experience.stack, v],
                      },
                    }));
                    setNewStackTag('');
                  }}
                  className="px-3.5 py-2 rounded-lg text-xs font-semibold border border-white/10 bg-[#07080f] hover:border-[#8B5CF6] cursor-pointer"
                >
                  Add Tag
                </button>
              </div>
            </div>

            {profileSavedMsg && (
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2 text-xs text-emerald-300">
                {profileSavedMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={profileSaving}
              className="px-5 py-2.5 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] text-sm font-semibold text-white cursor-pointer disabled:opacity-60"
            >
              {profileSaving ? 'Saving...' : 'Save Experience Settings'}
            </button>
          </form>
        )}

        {/* 6. TECHNICAL SKILLS TAB */}
        {activeTab === 'skills' && (
          <div className="space-y-5">
            <div className="rounded-2xl border border-white/10 bg-[#0b0d14] p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
                  <Code2 className="w-4 h-4 text-[#A78BFA]" />
                  <span>Technical Skills Categories ({data.skills.length})</span>
                </h2>
                <p className="text-xs text-slate-400 mt-1">
                  Add, edit, hide, or delete skill categories and add/remove individual tools inside any group.
                </p>
              </div>
              <button
                type="button"
                onClick={openNewSkillModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-[#7C3AED] hover:bg-[#6D28D9] text-white cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Skill Category</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {data.skills.map((group) => {
                const confirming = confirmDeleteSkillId === group.id;
                const busy = actionBusyId === group.id;

                return (
                  <article
                    key={group.id}
                    className={`rounded-xl border p-5 space-y-4 ${
                      group.isVisible
                        ? 'border-white/10 bg-[#0b0d14]'
                        : 'border-amber-500/25 bg-[#0b0d14]/65'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-lg bg-[#8B5CF6]/15 border border-[#8B5CF6]/25 text-[#A78BFA] flex items-center justify-center shrink-0">
                          {renderSkillIcon(group.iconName)}
                        </div>
                        <div>
                          <h3 className="font-display text-sm font-bold text-white">
                            {group.category}
                          </h3>
                          <span
                            className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                              group.isVisible
                                ? 'bg-emerald-500/15 text-emerald-300'
                                : 'bg-amber-500/15 text-amber-300'
                            }`}
                          >
                            {group.isVisible ? 'Visible' : 'Hidden'}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleToggleSkillVisibility(group)}
                          title={group.isVisible ? 'Hide group' : 'Show group'}
                          className="w-8 h-8 rounded-lg border border-white/10 bg-[#07080f] text-slate-300 hover:text-white flex items-center justify-center cursor-pointer"
                        >
                          {group.isVisible ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditSkillModal(group)}
                          title="Edit category"
                          className="w-8 h-8 rounded-lg border border-white/10 bg-[#07080f] text-slate-300 hover:border-[#8B5CF6] flex items-center justify-center cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        {confirming ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleDeleteSkill(group.id)}
                              className="px-2 py-1 rounded text-[11px] font-semibold bg-rose-600 text-white cursor-pointer"
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteSkillId(null)}
                              className="px-2 py-1 rounded text-[11px] border border-white/10 text-slate-300 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteSkillId(group.id)}
                            title="Delete category"
                            className="w-8 h-8 rounded-lg border border-rose-500/25 bg-rose-500/10 text-rose-300 flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {group.items.map((item, idx) => (
                        <span
                          key={`${item.name}-${idx}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs border border-white/10 bg-[#07080f] text-slate-200"
                        >
                          <span>{item.name}</span>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleRemoveInlineSkillItem(group, idx)}
                            aria-label={`Remove ${item.name}`}
                            className="text-slate-400 hover:text-rose-400 cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>

                    <div className="flex gap-2 pt-2 border-t border-white/5">
                      <input
                        type="text"
                        value={inlineSkillInputs[group.id] || ''}
                        onChange={(e) =>
                          setInlineSkillInputs((prev) => ({
                            ...prev,
                            [group.id]: e.target.value,
                          }))
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleAddInlineSkillItem(group);
                          }
                        }}
                        placeholder={`Add skill to ${group.category}...`}
                        className="flex-1 rounded-lg border border-white/10 bg-[#07080f] px-3 py-1.5 text-xs text-white focus:border-[#8B5CF6] focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleAddInlineSkillItem(group)}
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-white/5 border border-white/10 hover:border-[#8B5CF6] text-slate-200 cursor-pointer"
                      >
                        Add
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        )}

        {/* 7. MESSAGES INBOX TAB */}
        {activeTab === 'messages' && (
          <div className="space-y-4">
            {data.messages.length === 0 ? (
              <div className="rounded-2xl border border-white/10 bg-[#0b0d14] p-10 text-center space-y-2">
                <Mail className="w-8 h-8 text-[#A78BFA] mx-auto" />
                <h3 className="font-display text-base font-bold text-white">No messages yet</h3>
                <p className="text-xs text-slate-400">
                  Messages submitted from the Get In Touch contact form appear here instantaneously.
                </p>
              </div>
            ) : (
              data.messages.map((msg) => {
                const confirming = confirmDeleteMessageId === msg.id;
                return (
                  <article
                    key={msg.id}
                    className="rounded-xl border border-white/10 bg-[#0b0d14] p-5 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="font-display text-sm font-bold text-white">
                            {msg.subject}
                          </h3>
                          <span
                            className={`text-[11px] px-2 py-0.5 rounded font-medium ${
                              msg.status === 'unread'
                                ? 'bg-[#7C3AED]/25 text-[#C4B5FD]'
                                : 'bg-slate-800 text-slate-400'
                            }`}
                          >
                            {msg.status}
                          </span>
                        </div>
                        <p className="text-xs text-slate-400 mt-0.5 tabular-nums">
                          {msg.name} ·{' '}
                          <a href={`mailto:${msg.email}`} className="text-[#A78BFA] hover:underline">
                            {msg.email}
                          </a>{' '}
                          · {new Date(msg.createdAt).toLocaleString()}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        {msg.status === 'unread' && (
                          <button
                            type="button"
                            onClick={() => void handleMessageStatus(msg.id, 'read')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs border border-white/10 bg-[#07080f] text-slate-200 hover:border-[#8B5CF6] cursor-pointer"
                          >
                            <Check className="w-3 h-3" />
                            <span>Mark Read</span>
                          </button>
                        )}
                        {msg.status !== 'archived' && (
                          <button
                            type="button"
                            onClick={() => void handleMessageStatus(msg.id, 'archived')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs border border-white/10 bg-[#07080f] text-slate-300 hover:text-white cursor-pointer"
                          >
                            <Archive className="w-3 h-3" />
                            <span>Archive</span>
                          </button>
                        )}
                        {confirming ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => void handleDeleteMessage(msg.id)}
                              className="px-2.5 py-1 rounded-md text-xs font-semibold bg-rose-600 text-white cursor-pointer"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteMessageId(null)}
                              className="px-2 py-1 rounded-md text-xs border border-white/10 text-slate-300 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteMessageId(msg.id)}
                            aria-label="Delete message"
                            className="inline-flex items-center justify-center w-7 h-7 rounded-md border border-rose-500/30 bg-rose-500/10 text-rose-300 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                    <p className="text-sm text-slate-200 whitespace-pre-wrap leading-relaxed">
                      {msg.message}
                    </p>
                  </article>
                );
              })
            )}
          </div>
        )}
      </main>

      {/* ADD / EDIT PROJECT MODAL */}
      {projectDraft && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm"
          onClick={() => setProjectDraft(null)}
        >
          <form
            onSubmit={handleSaveProjectDraft}
            className="w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0b0d14] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 px-6 py-4 shrink-0">
              <div>
                <h3 className="font-display text-base font-bold text-white">
                  {projectDraft.id === null
                    ? 'Add Custom Project'
                    : `Edit Project: ${projectDraft.name}`}
                </h3>
                <p className="text-[11px] text-slate-400">
                  Large screenshots are automatically optimized so your full preview displays sharply.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setProjectDraft(null)}
                className="w-8 h-8 rounded-lg border border-white/10 flex items-center justify-center text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 overflow-y-auto flex-1">
              {/* Screenshot Upload */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-medium text-slate-300">
                    Project Screenshot (Auto-Optimized up to 25 MB)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      ref={projectFileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleProjectImageChange}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={uploadingProjectImage}
                      onClick={() => projectFileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#7C3AED] hover:bg-[#6D28D9] text-white cursor-pointer disabled:opacity-60"
                    >
                      <ImagePlus className="w-3.5 h-3.5" />
                      <span>{uploadingProjectImage ? 'Optimizing & Uploading...' : 'Upload Image'}</span>
                    </button>
                    {projectDraft.imageUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          setProjectImageNotice(null);
                          setProjectDraft({ ...projectDraft, imageUrl: '' });
                        }}
                        className="px-2.5 py-1.5 rounded-lg text-xs border border-white/10 text-slate-300 hover:text-white cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>

                {projectDraft.imageUrl ? (
                  <div className="rounded-xl border border-white/10 bg-[#07080f] p-2 max-h-[36vh] overflow-y-auto flex justify-center">
                    <img
                      src={resolveAssetUrl(projectDraft.imageUrl)}
                      alt={projectDraft.title || 'Preview'}
                      referrerPolicy="no-referrer"
                      className="w-full h-auto object-contain rounded-lg"
                    />
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-white/15 bg-[#07080f] py-6 text-center text-xs text-slate-500">
                    No screenshot set yet. Click &ldquo;Upload Image&rdquo; above or paste an image URL below.
                  </div>
                )}

                {projectImageNotice && (
                  <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs text-emerald-300">
                    {projectImageNotice}
                  </div>
                )}

                <input
                  type="text"
                  value={projectDraft.imageUrl}
                  onChange={(e) => setProjectDraft({ ...projectDraft, imageUrl: e.target.value })}
                  placeholder="/assets/projects/... or /api/public/media/... or https://..."
                  className="w-full rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-xs text-white focus:border-[#8B5CF6] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs text-slate-300">Display Title</label>
                  <input
                    type="text"
                    required
                    value={projectDraft.title}
                    onChange={(e) => setProjectDraft({ ...projectDraft, title: e.target.value })}
                    className="w-full rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-sm text-white focus:border-[#8B5CF6] focus:outline-none"
                  />
                </div>
                {projectDraft.id === null ? (
                  <div className="space-y-1">
                    <label className="block text-xs text-slate-300">Repo / Slug Name (optional)</label>
                    <input
                      type="text"
                      value={projectDraft.name}
                      onChange={(e) => setProjectDraft({ ...projectDraft, name: e.target.value })}
                      placeholder="my-awesome-app"
                      className="w-full rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-sm text-white focus:border-[#8B5CF6] focus:outline-none"
                    />
                  </div>
                ) : (
                  <div className="space-y-1">
                    <label className="block text-xs text-slate-300">Primary Language</label>
                    <input
                      type="text"
                      value={projectDraft.language}
                      onChange={(e) => setProjectDraft({ ...projectDraft, language: e.target.value })}
                      className="w-full rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-sm text-white focus:border-[#8B5CF6] focus:outline-none"
                    />
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs text-slate-300">Live Demo URL</label>
                  <input
                    type="url"
                    value={projectDraft.liveUrl}
                    onChange={(e) => setProjectDraft({ ...projectDraft, liveUrl: e.target.value })}
                    placeholder="https://..."
                    className="w-full rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-sm text-white focus:border-[#8B5CF6] focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs text-slate-300">GitHub URL</label>
                  <input
                    type="url"
                    value={projectDraft.githubUrl}
                    onChange={(e) => setProjectDraft({ ...projectDraft, githubUrl: e.target.value })}
                    placeholder="https://github.com/..."
                    className="w-full rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-sm text-white focus:border-[#8B5CF6] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {projectDraft.id === null && (
                  <div className="space-y-1">
                    <label className="block text-xs text-slate-300">Primary Language</label>
                    <input
                      type="text"
                      value={projectDraft.language}
                      onChange={(e) => setProjectDraft({ ...projectDraft, language: e.target.value })}
                      className="w-full rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-sm text-white focus:border-[#8B5CF6] focus:outline-none"
                    />
                  </div>
                )}
                <div className="space-y-1">
                  <label className="block text-xs text-slate-300">Project Date (Chronological Order)</label>
                  <input
                    type="date"
                    value={projectDraft.repoDate}
                    onChange={(e) => setProjectDraft({ ...projectDraft, repoDate: e.target.value })}
                    className="w-full rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-sm text-white focus:border-[#8B5CF6] focus:outline-none"
                  />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <label className="block text-xs text-slate-300">Topics (comma separated)</label>
                  <input
                    type="text"
                    value={projectDraft.topicsText}
                    onChange={(e) => setProjectDraft({ ...projectDraft, topicsText: e.target.value })}
                    placeholder="react, typescript, nodejs, postgresql"
                    className="w-full rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-xs text-white focus:border-[#8B5CF6] focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-xs text-slate-300">Description</label>
                <textarea
                  rows={3}
                  value={projectDraft.description}
                  onChange={(e) => setProjectDraft({ ...projectDraft, description: e.target.value })}
                  className="w-full rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-sm text-white focus:border-[#8B5CF6] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center pt-1">
                <label className="flex items-center gap-2 rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-xs text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={projectDraft.isVisible}
                    onChange={(e) =>
                      setProjectDraft({ ...projectDraft, isVisible: e.target.checked })
                    }
                    className="accent-[#7C3AED]"
                  />
                  <span>Visible on Public</span>
                </label>

                <label className="flex items-center gap-2 rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-xs text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={projectDraft.featured}
                    onChange={(e) =>
                      setProjectDraft({ ...projectDraft, featured: e.target.checked })
                    }
                    className="accent-[#7C3AED]"
                  />
                  <span>Featured Star</span>
                </label>

                <select
                  aria-label="Internal project category"
                  value={projectDraft.category}
                  onChange={(e) =>
                    setProjectDraft({
                      ...projectDraft,
                      category: e.target.value as ProjectCategory,
                    })
                  }
                  className="w-full rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-xs text-slate-300 focus:border-[#8B5CF6] focus:outline-none"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              {projectModalError && (
                <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-300">
                  {projectModalError}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 px-6 py-4 border-t border-white/10 bg-[#0b0d14] shrink-0">
              <button
                type="button"
                onClick={() => setProjectDraft(null)}
                className="px-4 py-2 rounded-lg text-xs font-medium border border-white/10 text-slate-300 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingProject || uploadingProjectImage}
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#7C3AED] hover:bg-[#6D28D9] text-white cursor-pointer disabled:opacity-60"
              >
                {savingProject
                  ? 'Saving...'
                  : projectDraft.id === null
                  ? 'Create Project'
                  : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ADD / EDIT CERTIFICATION MODAL */}
      {certDraft && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm"
          onClick={() => setCertDraft(null)}
        >
          <div
            className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl border border-white/10 bg-[#0b0d14] p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h3 className="font-display text-base font-bold text-white">
                {certDraft.id === null ? 'Add Certification' : 'Edit Certification'}
              </h3>
              <button
                type="button"
                onClick={() => setCertDraft(null)}
                className="w-8 h-8 rounded-lg border border-white/10 flex items-center justify-center text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveCertDraft} className="space-y-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-medium text-slate-300">Certificate Image</label>
                  <div className="flex items-center gap-2">
                    <input
                      ref={certFileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      onChange={handleCertImageChange}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={uploadingCertImage}
                      onClick={() => certFileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#7C3AED] hover:bg-[#6D28D9] text-white cursor-pointer disabled:opacity-60"
                    >
                      <ImagePlus className="w-3.5 h-3.5" />
                      <span>{uploadingCertImage ? 'Uploading...' : 'Upload Certificate'}</span>
                    </button>
                    {certDraft.imagePath && (
                      <button
                        type="button"
                        onClick={() => setCertDraft({ ...certDraft, imagePath: '' })}
                        className="px-2.5 py-1.5 rounded-lg text-xs border border-white/10 text-slate-300 hover:text-white cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>
                {certDraft.imagePath && (
                  <div className="rounded-xl border border-white/10 bg-[#07080f] p-2 max-h-[30vh] overflow-y-auto flex justify-center">
                    <img
                      src={resolveAssetUrl(certDraft.imagePath)}
                      alt="Certificate preview"
                      className="max-h-[26vh] w-auto object-contain rounded-lg"
                    />
                  </div>
                )}
                <input
                  type="text"
                  value={certDraft.imagePath}
                  onChange={(e) => setCertDraft({ ...certDraft, imagePath: e.target.value })}
                  placeholder="/assets/... or uploaded URL"
                  className="w-full rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-xs text-white focus:border-[#8B5CF6] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1 sm:col-span-2">
                  <label className="block text-xs text-slate-300">Certificate Title</label>
                  <input
                    type="text"
                    required
                    value={certDraft.title}
                    onChange={(e) => setCertDraft({ ...certDraft, title: e.target.value })}
                    className="w-full rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-sm text-white focus:border-[#8B5CF6] focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs text-slate-300">Issuer</label>
                  <input
                    type="text"
                    value={certDraft.issuer}
                    onChange={(e) => setCertDraft({ ...certDraft, issuer: e.target.value })}
                    className="w-full rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-sm text-white focus:border-[#8B5CF6] focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs text-slate-300">Issued Date</label>
                  <input
                    type="text"
                    value={certDraft.issuedDate}
                    onChange={(e) => setCertDraft({ ...certDraft, issuedDate: e.target.value })}
                    placeholder="e.g. Oct 2025"
                    className="w-full rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-sm text-white focus:border-[#8B5CF6] focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs text-slate-300">Verification No</label>
                  <input
                    type="text"
                    value={certDraft.verificationNo}
                    onChange={(e) => setCertDraft({ ...certDraft, verificationNo: e.target.value })}
                    className="w-full rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-sm text-white focus:border-[#8B5CF6] focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs text-slate-300">Head of Department</label>
                  <input
                    type="text"
                    value={certDraft.headOfDepartment}
                    onChange={(e) =>
                      setCertDraft({ ...certDraft, headOfDepartment: e.target.value })
                    }
                    className="w-full rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-sm text-white focus:border-[#8B5CF6] focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-xs text-slate-300">Description</label>
                <textarea
                  rows={3}
                  value={certDraft.description}
                  onChange={(e) => setCertDraft({ ...certDraft, description: e.target.value })}
                  className="w-full rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-sm text-white focus:border-[#8B5CF6] focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs text-slate-300">Tags (comma separated)</label>
                <input
                  type="text"
                  value={certDraft.tagsText}
                  onChange={(e) => setCertDraft({ ...certDraft, tagsText: e.target.value })}
                  placeholder="Python, Web Development, APIs"
                  className="w-full rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-xs text-white focus:border-[#8B5CF6] focus:outline-none"
                />
              </div>

              <label className="flex items-center gap-2 rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-xs text-slate-200 cursor-pointer w-fit">
                <input
                  type="checkbox"
                  checked={certDraft.isVisible}
                  onChange={(e) => setCertDraft({ ...certDraft, isVisible: e.target.checked })}
                  className="accent-[#7C3AED]"
                />
                <span>Visible on Public Site</span>
              </label>

              {certModalError && (
                <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-300">
                  {certModalError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => setCertDraft(null)}
                  className="px-4 py-2 rounded-lg text-xs font-medium border border-white/10 text-slate-300 hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingCert || uploadingCertImage}
                  className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#7C3AED] hover:bg-[#6D28D9] text-white cursor-pointer disabled:opacity-60"
                >
                  {savingCert ? 'Saving...' : 'Save Certification'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ADD / EDIT SKILL CATEGORY MODAL */}
      {skillDraft && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm"
          onClick={() => setSkillDraft(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-white/10 bg-[#0b0d14] p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h3 className="font-display text-base font-bold text-white">
                {skillDraft.id === null ? 'Add Skill Category' : 'Edit Skill Category'}
              </h3>
              <button
                type="button"
                onClick={() => setSkillDraft(null)}
                className="w-8 h-8 rounded-lg border border-white/10 flex items-center justify-center text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveSkillDraft} className="space-y-4">
              <div className="space-y-1">
                <label className="block text-xs text-slate-300">Category Name</label>
                <input
                  type="text"
                  required
                  value={skillDraft.category}
                  onChange={(e) => setSkillDraft({ ...skillDraft, category: e.target.value })}
                  placeholder="e.g. Cloud & DevOps"
                  className="w-full rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-sm text-white focus:border-[#8B5CF6] focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs text-slate-300">Icon Style</label>
                <select
                  value={skillDraft.iconName}
                  onChange={(e) =>
                    setSkillDraft({
                      ...skillDraft,
                      iconName: e.target.value as SkillIconName,
                    })
                  }
                  className="w-full rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-sm text-white focus:border-[#8B5CF6] focus:outline-none"
                >
                  {SKILL_ICON_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="block text-xs text-slate-300">Skills (comma separated)</label>
                <textarea
                  rows={3}
                  value={skillDraft.itemsText}
                  onChange={(e) => setSkillDraft({ ...skillDraft, itemsText: e.target.value })}
                  placeholder="Docker, Vercel, GitHub Actions, Nginx"
                  className="w-full rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-sm text-white focus:border-[#8B5CF6] focus:outline-none"
                />
              </div>

              <label className="flex items-center gap-2 rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-xs text-slate-200 cursor-pointer w-fit">
                <input
                  type="checkbox"
                  checked={skillDraft.isVisible}
                  onChange={(e) => setSkillDraft({ ...skillDraft, isVisible: e.target.checked })}
                  className="accent-[#7C3AED]"
                />
                <span>Visible on Public Site</span>
              </label>

              {skillModalError && (
                <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-300">
                  {skillModalError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => setSkillDraft(null)}
                  className="px-4 py-2 rounded-lg text-xs font-medium border border-white/10 text-slate-300 hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingSkill}
                  className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#7C3AED] hover:bg-[#6D28D9] text-white cursor-pointer disabled:opacity-60"
                >
                  {savingSkill ? 'Saving...' : 'Save Skill Group'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ADD / EDIT RESEARCH PAPER MODAL */}
      {paperDraft && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm"
          onClick={() => setPaperDraft(null)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-white/10 bg-[#0b0d14] p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
                <FileText className="w-4 h-4 text-[#A78BFA]" />
                <span>{paperDraft.id === null ? 'Add Research Paper' : 'Edit Research Paper'}</span>
              </h3>
              <button
                type="button"
                onClick={() => setPaperDraft(null)}
                className="w-8 h-8 rounded-lg border border-white/10 flex items-center justify-center text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSavePaper} className="space-y-3.5">
              <div className="space-y-1">
                <label className="block text-xs text-slate-300">Paper Title</label>
                <input
                  type="text"
                  required
                  value={paperDraft.title}
                  onChange={(e) => setPaperDraft({ ...paperDraft, title: e.target.value })}
                  className="w-full rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-sm text-white focus:border-[#8B5CF6] focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs text-slate-300">Authors</label>
                <input
                  type="text"
                  value={paperDraft.authors}
                  onChange={(e) => setPaperDraft({ ...paperDraft, authors: e.target.value })}
                  className="w-full rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-sm text-white focus:border-[#8B5CF6] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs text-slate-300">Conference / Journal</label>
                  <input
                    type="text"
                    value={paperDraft.venue}
                    onChange={(e) => setPaperDraft({ ...paperDraft, venue: e.target.value })}
                    className="w-full rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-sm text-white focus:border-[#8B5CF6] focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs text-slate-300">Year</label>
                  <input
                    type="text"
                    value={paperDraft.year}
                    onChange={(e) => setPaperDraft({ ...paperDraft, year: e.target.value })}
                    className="w-full rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-sm text-white focus:border-[#8B5CF6] focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-xs text-slate-300">Paper Link (DOI / PDF URL)</label>
                <input
                  type="url"
                  value={paperDraft.paperUrl}
                  onChange={(e) => setPaperDraft({ ...paperDraft, paperUrl: e.target.value })}
                  placeholder="https://..."
                  className="w-full rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-sm text-white focus:border-[#8B5CF6] focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs text-slate-300">Abstract</label>
                <textarea
                  rows={3}
                  value={paperDraft.abstract}
                  onChange={(e) => setPaperDraft({ ...paperDraft, abstract: e.target.value })}
                  className="w-full rounded-lg border border-white/10 bg-[#07080f] px-3 py-2 text-sm text-white focus:border-[#8B5CF6] focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => setPaperDraft(null)}
                  className="px-4 py-2 rounded-lg text-xs font-medium border border-white/10 text-slate-300 hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingPaper}
                  className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#7C3AED] hover:bg-[#6D28D9] text-white cursor-pointer disabled:opacity-60"
                >
                  {savingPaper ? 'Saving...' : 'Save Paper'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
