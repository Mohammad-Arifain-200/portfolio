import mongoose, { Schema, type Model } from 'mongoose';

// Explicit collection names matching the MongoDB Atlas `portfolio` database
export interface ProfileDoc {
  key?: string;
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
  stats: {
    expectedGraduation: string;
    internshipsCompleted: string;
  };
  education: {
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
  };
  experience: {
    title: string;
    subtitle: string;
    period: string;
    location: string;
    description: string;
    highlights: string[];
    stack: string[];
  };
  strengths: string[];
  researchPapers: Array<{
    id: string;
    title: string;
    authors: string;
    venue: string;
    year: string;
    abstract: string;
    paperUrl: string;
  }>;
  showAboutSection: boolean;
  showEducationSection: boolean;
  showExperienceSection: boolean;
  showProjectsSection: boolean;
  showSkillsSection: boolean;
  showContactSection: boolean;
  deletedRepoNames?: string[];
  githubSync?: {
    username: string;
    lastSyncedAt: string | null;
    totalRepos: number;
    autoSyncEnabled: boolean;
    syncError?: string | null;
  };
  updatedAt?: string;
}

export interface ProjectDoc {
  id: string;
  name: string;
  title: string;
  description: string;
  category: string;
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

export interface SkillCategoryDoc {
  id: string;
  category: string;
  iconName: string;
  items: Array<{ name: string; slug?: string }>;
  isVisible: boolean;
  order: number;
}

export interface CertificationDoc {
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

export interface ContactMessageDoc {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  status: 'unread' | 'read' | 'archived';
  deliveryNote?: string;
  createdAt: string;
}

export interface MediaAssetDoc {
  id: string;
  mimeType: string;
  dataBase64: string;
  createdAt: string;
}

export interface AdminCredentialDoc {
  key: string;
  passcodeHash: string;
  updatedAt: string;
}

const ProfileSchema = new Schema<ProfileDoc>(
  {
    key: { type: String, index: true },
    brandName: String,
    fullName: String,
    roleHeadline: String,
    heroSummary: String,
    avatarPath: String,
    cvPdfPath: String,
    cvDownloadName: String,
    aboutParagraph: String,
    careerGoals: String,
    githubUrl: String,
    linkedinUrl: String,
    githubUsername: String,
    email: String,
    phone: String,
    location: String,
    availabilityBadge: String,
    stats: { type: Schema.Types.Mixed },
    education: { type: Schema.Types.Mixed },
    experience: { type: Schema.Types.Mixed },
    strengths: { type: [String], default: [] },
    researchPapers: { type: Schema.Types.Mixed, default: [] },
    showAboutSection: { type: Boolean, default: true },
    showEducationSection: { type: Boolean, default: true },
    showExperienceSection: { type: Boolean, default: true },
    showProjectsSection: { type: Boolean, default: true },
    showSkillsSection: { type: Boolean, default: true },
    showContactSection: { type: Boolean, default: true },
    deletedRepoNames: { type: [String], default: [] },
    githubSync: { type: Schema.Types.Mixed },
    updatedAt: String,
  },
  { strict: false, versionKey: false, collection: 'portfolioprofiles' }
);

const ProjectSchema = new Schema<ProjectDoc>(
  {
    id: { type: String, index: true },
    name: { type: String, index: true },
    title: String,
    description: String,
    category: String,
    language: String,
    topics: { type: [String], default: [] },
    githubUrl: String,
    liveUrl: String,
    imageUrl: String,
    stargazersCount: { type: Number, default: 0 },
    forksCount: { type: Number, default: 0 },
    archived: { type: Boolean, default: false },
    featured: { type: Boolean, default: false },
    isVisible: { type: Boolean, default: true },
    autoSynced: Boolean,
    categoryLocked: Boolean,
    classifierVersion: Number,
    inspectedPushedAt: String,
    isEmptyRepo: Boolean,
    order: { type: Number, default: 0 },
    repoUpdatedAt: String,
    createdAt: String,
    updatedAt: String,
  },
  { strict: false, versionKey: false, collection: 'projects' }
);

const SkillCategorySchema = new Schema<SkillCategoryDoc>(
  {
    id: { type: String, index: true },
    category: String,
    iconName: String,
    items: { type: Schema.Types.Mixed, default: [] },
    isVisible: { type: Boolean, default: true },
    order: { type: Number, default: 0 },
  },
  { strict: false, versionKey: false, collection: 'skillcategories' }
);

const CertificationSchema = new Schema<CertificationDoc>(
  {
    id: { type: String, index: true },
    title: String,
    issuer: String,
    issuedDate: String,
    verificationNo: String,
    headOfDepartment: String,
    description: String,
    imagePath: String,
    tags: { type: [String], default: [] },
    isVisible: { type: Boolean, default: true },
    order: { type: Number, default: 0 },
  },
  { strict: false, versionKey: false, collection: 'certifications' }
);

const ContactMessageSchema = new Schema<ContactMessageDoc>(
  {
    id: { type: String, index: true },
    name: String,
    email: String,
    subject: String,
    message: String,
    status: { type: String, default: 'unread' },
    deliveryNote: String,
    createdAt: String,
  },
  { strict: false, versionKey: false, collection: 'contactmessages' }
);

const MediaAssetSchema = new Schema<MediaAssetDoc>(
  {
    id: { type: String, index: true },
    mimeType: String,
    dataBase64: String,
    createdAt: String,
  },
  { strict: false, versionKey: false, collection: 'mediaassets' }
);

const AdminCredentialSchema = new Schema<AdminCredentialDoc>(
  {
    key: { type: String, index: true },
    passcodeHash: String,
    updatedAt: String,
  },
  { strict: false, versionKey: false, collection: 'admincredentials' }
);

export const PortfolioProfileModel: Model<ProfileDoc> =
  (mongoose.models.PortfolioProfile as Model<ProfileDoc>) ||
  mongoose.model<ProfileDoc>('PortfolioProfile', ProfileSchema);

export const ProjectModel: Model<ProjectDoc> =
  (mongoose.models.Project as Model<ProjectDoc>) ||
  mongoose.model<ProjectDoc>('Project', ProjectSchema);

export const SkillCategoryModel: Model<SkillCategoryDoc> =
  (mongoose.models.SkillCategory as Model<SkillCategoryDoc>) ||
  mongoose.model<SkillCategoryDoc>('SkillCategory', SkillCategorySchema);

export const CertificationModel: Model<CertificationDoc> =
  (mongoose.models.Certification as Model<CertificationDoc>) ||
  mongoose.model<CertificationDoc>('Certification', CertificationSchema);

export const ContactMessageModel: Model<ContactMessageDoc> =
  (mongoose.models.ContactMessage as Model<ContactMessageDoc>) ||
  mongoose.model<ContactMessageDoc>('ContactMessage', ContactMessageSchema);

export const MediaAssetModel: Model<MediaAssetDoc> =
  (mongoose.models.MediaAsset as Model<MediaAssetDoc>) ||
  mongoose.model<MediaAssetDoc>('MediaAsset', MediaAssetSchema);

export const AdminCredentialModel: Model<AdminCredentialDoc> =
  (mongoose.models.AdminCredential as Model<AdminCredentialDoc>) ||
  mongoose.model<AdminCredentialDoc>('AdminCredential', AdminCredentialSchema);
