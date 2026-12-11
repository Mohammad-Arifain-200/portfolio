export type ProjectCategory = 'Frontend' | 'Full Stack' | 'Backend' | 'UI/UX Design';

export interface PortfolioStats {
  expectedGraduation: string;
  internshipsCompleted: string;
}

export interface EducationInfo {
  degree: string;
  institution: string;
  department: string;
  location: string;
  expected: string;
  status: string;
  hscTitle: string;
  hscInstitution: string;
  hscYear: string;
  description: string;
  keyAreasLeft: string[];
  keyAreasRight: string[];
  securityFocus: string;
}

export interface ResearchPaperItem {
  id: string;
  title: string;
  authors: string;
  venue: string;
  year: string;
  abstract: string;
  paperUrl: string;
}

export interface ExperienceInfo {
  title: string;
  subtitle: string;
  period: string;
  location: string;
  description: string;
  highlights: string[];
  stack: string[];
}

export interface PortfolioProfile {
  brandName: string;
  fullName: string;
  roleHeadline: string;
  heroSummary: string;
  avatarPath: string;
  cvPdfPath: string;
  cvDownloadName: string;
  aboutParagraph: string;
  careerGoals: string;
  githubUrl: string;
  linkedinUrl: string;
  githubUsername: string;
  email: string;
  phone: string;
  location: string;
  availabilityBadge: string;
  stats: PortfolioStats;
  education: EducationInfo;
  experience: ExperienceInfo;
  strengths: string[];
  researchPapers: ResearchPaperItem[];
  showAboutSection: boolean;
  showEducationSection: boolean;
  showExperienceSection: boolean;
  showProjectsSection: boolean;
  showSkillsSection: boolean;
  showContactSection: boolean;
  updatedAt?: string;
}

export interface ProjectItem {
  id: string;
  name: string;
  title: string;
  description: string;
  category: ProjectCategory;
  language: string;
  topics: string[];
  githubUrl: string;
  liveUrl: string;
  imageUrl?: string;
  stargazersCount: number;
  forksCount: number;
  archived: boolean;
  featured: boolean;
  isVisible: boolean;
  autoSynced?: boolean;
  categoryLocked?: boolean;
  classifierVersion?: number;
  inspectedPushedAt?: string;
  isEmptyRepo?: boolean;
  order: number;
  repoUpdatedAt: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface SkillItem {
  name: string;
  slug?: string;
}

export interface SkillCategoryItem {
  id: string;
  category: string;
  iconName: 'code' | 'layout' | 'database' | 'server' | 'wrench' | 'cubes';
  items: SkillItem[];
  isVisible: boolean;
  order: number;
}

export interface CertificationItem {
  id: string;
  title: string;
  issuer: string;
  issuedDate: string;
  verificationNo: string;
  headOfDepartment: string;
  description: string;
  imagePath: string;
  tags: string[];
  isVisible: boolean;
  order: number;
}

export interface ContactMessageItem {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  status: 'unread' | 'read' | 'archived';
  deliveryNote?: string;
  createdAt: string;
}

export interface GitHubSyncStatus {
  username: string;
  lastSyncedAt: string | null;
  totalRepos: number;
  autoSyncEnabled: boolean;
  syncError?: string | null;
}

export interface PublicPortfolioPayload {
  profile: PortfolioProfile;
  projects: ProjectItem[];
  totalProjectsCount: number;
  skills: SkillCategoryItem[];
  certifications: CertificationItem[];
  githubSync: GitHubSyncStatus;
}

export interface AdminPortfolioPayload {
  profile: PortfolioProfile;
  projects: ProjectItem[];
  skills: SkillCategoryItem[];
  certifications: CertificationItem[];
  messages: ContactMessageItem[];
  githubSync: GitHubSyncStatus;
  webhookUrl: string;
}

export interface AdminAuthStatus {
  configured: boolean;
  authenticated: boolean;
  envLocked: boolean;
}
