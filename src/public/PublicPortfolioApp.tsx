import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { MotionConfig, motion } from 'motion/react';
import {
  Award,
  BookOpen,
  Briefcase,
  Calendar,
  Check,
  Code2,
  Copy,
  Database,
  Download,
  ExternalLink,
  GitFork,
  Github,
  GraduationCap,
  Layers,
  Linkedin,
  Mail,
  MapPin,
  Menu,
  Moon,
  Phone,
  Send,
  Server,
  ShieldCheck,
  Star,
  Sun,
  Wrench,
  X,
} from 'lucide-react';
import { publicApi, resolveAssetUrl, resolveDownloadUrl, sanitizeHref } from '../shared/api';
import type {
  CertificationItem,
  ProjectItem,
  PublicPortfolioPayload,
  SkillCategoryItem,
} from '../shared/types';
import { FeaturedProjectsSection } from './FeaturedProjectsSection';

interface PublicPortfolioAppProps {
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
}

const STRENGTH_BADGE_STYLES = [
  'bg-violet-500/10 border-violet-500/25 text-violet-700 dark:text-violet-300',
  'bg-indigo-500/10 border-indigo-500/25 text-indigo-700 dark:text-indigo-300',
  'bg-sky-500/10 border-sky-500/25 text-sky-700 dark:text-sky-300',
  'bg-emerald-500/10 border-emerald-500/25 text-emerald-700 dark:text-emerald-300',
];

function SkillCategoryIcon({ name }: { name: SkillCategoryItem['iconName'] }) {
  const cls = 'w-4 h-4 text-[#7C3AED] dark:text-[#A78BFA]';
  switch (name) {
    case 'layout':
      return <Code2 className={cls} />;
    case 'database':
      return <Database className={cls} />;
    case 'server':
      return <Server className={cls} />;
    case 'wrench':
      return <Wrench className={cls} />;
    case 'cubes':
      return <Layers className={cls} />;
    case 'code':
    default:
      return <Code2 className={cls} />;
  }
}

function formatDateLabel(iso: string): string {
  if (!iso) return 'Recently';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function SectionHeading({
  lead,
  accent,
  subtitle,
}: {
  lead: string;
  accent: string;
  subtitle?: string;
}) {
  return (
    <div className="mb-9 sm:mb-10">
      <div className="flex items-center justify-center gap-4 sm:gap-6 mb-2.5">
        <div className="hidden sm:flex items-center flex-1 max-w-[90px] sm:max-w-[160px]">
          <div className="h-[1.5px] w-full bg-gradient-to-r from-transparent via-[#8B5CF6]/45 to-[#A855F7]" />
          <span className="w-2 h-2 rounded-full bg-[#7C3AED] dark:bg-[#A855F7] shadow-[0_0_10px_rgba(168,85,247,0.85)] shrink-0" />
        </div>

        <h2 className="font-display text-[26px] sm:text-[34px] font-extrabold tracking-tight text-center text-[#0F172A] dark:text-[#F8FAFC] whitespace-nowrap shrink-0">
          {lead}{' '}
          <span className="text-[#7C3AED] dark:text-[#A855F7]">{accent}</span>
        </h2>

        <div className="hidden sm:flex items-center flex-1 max-w-[90px] sm:max-w-[160px]">
          <span className="w-2 h-2 rounded-full bg-[#7C3AED] dark:bg-[#A855F7] shadow-[0_0_10px_rgba(168,85,247,0.85)] shrink-0" />
          <div className="h-[1.5px] w-full bg-gradient-to-l from-transparent via-[#8B5CF6]/45 to-[#A855F7]" />
        </div>
      </div>

      {subtitle && (
        <p className="text-center text-xs sm:text-sm text-[#475569] dark:text-[#94A3B8] max-w-xl mx-auto">
          {subtitle}
        </p>
      )}
    </div>
  );
}

export function PublicPortfolioApp({ theme, onToggleTheme }: PublicPortfolioAppProps) {
  const isDark = theme === 'dark';
  const [data, setData] = useState<PublicPortfolioPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeNavId, setActiveNavId] = useState('hero');

  const [heroImgError, setHeroImgError] = useState(false);
  const [aboutImgError, setAboutImgError] = useState(false);
  const [brokenCertImgs, setBrokenCertImgs] = useState<Record<string, boolean>>({});
  const [brokenProjectImgs, setBrokenProjectImgs] = useState<Record<string, boolean>>({});

  const [credTab, setCredTab] = useState<'education' | 'certifications' | 'research'>('education');
  const [lightboxCert, setLightboxCert] = useState<CertificationItem | null>(null);
  const [selectedProject, setSelectedProject] = useState<ProjectItem | null>(null);

  // Fast Contact form state
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactSubject, setContactSubject] = useState('');
  const [contactMessage, setContactMessage] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [contactSending, setContactSending] = useState(false);
  const [contactError, setContactError] = useState<string | null>(null);
  const [contactSuccess, setContactSuccess] = useState<string | null>(null);
  const [copiedEmail, setCopiedEmail] = useState(false);

  useEffect(() => {
    let active = true;
    publicApi
      .getPortfolio()
      .then((res) => {
        if (active) {
          setData(res);
          setLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to load portfolio');
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const navItems = useMemo(() => {
    if (!data) return [];
    const { profile } = data;
    return [
      profile.showAboutSection && { id: 'about', label: 'About', href: '#about' },
      profile.showEducationSection && { id: 'education', label: 'Education', href: '#education' },
      profile.showExperienceSection && { id: 'experience', label: 'Experience', href: '#experience' },
      profile.showProjectsSection && { id: 'projects', label: 'Projects', href: '#projects' },
      profile.showSkillsSection && { id: 'skills', label: 'Skills', href: '#skills' },
      profile.showContactSection && { id: 'contact', label: 'Contact', href: '#contact' },
    ].filter((item): item is { id: string; label: string; href: string } => Boolean(item));
  }, [data]);

  useEffect(() => {
    if (!data) return;
    const ids = ['hero', ...navItems.map((n) => n.id)];
    const els = ids
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => el !== null);
    if (els.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => b.intersectionRect.height - a.intersectionRect.height);
        if (visible.length > 0 && visible[0].target.id) {
          setActiveNavId(visible[0].target.id);
        }
      },
      { rootMargin: '-20% 0px -60% 0px', threshold: 0 }
    );
    els.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [data, navItems]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedProject(null);
        setLightboxCert(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  async function handleCopyEmail(email: string) {
    try {
      await navigator.clipboard.writeText(email);
      setCopiedEmail(true);
      window.setTimeout(() => setCopiedEmail(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  }

  async function handleContactSubmit(e: FormEvent) {
    e.preventDefault();
    setContactError(null);
    setContactSuccess(null);

    const name = contactName.trim();
    const email = contactEmail.trim();
    const subject = contactSubject.trim();
    const message = contactMessage.trim();

    if (!name || !email || !subject || !message) {
      setContactError('Please complete all required fields before sending.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setContactError('Please enter a valid email address.');
      return;
    }
    if (message.length < 10) {
      setContactError('Please write a message of at least 10 characters.');
      return;
    }

    setContactSending(true);
    try {
      const res = await publicApi.sendContactMessage({
        name,
        email,
        subject,
        message,
        website: honeypot,
      });

      setContactSuccess(
        res.message ||
          `Thank you, ${name}. Your message has been sent to ${
            data?.profile.fullName || 'the portfolio owner'
          }.`
      );
      setContactName('');
      setContactEmail('');
      setContactSubject('');
      setContactMessage('');
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        setContactError('Request timed out. Please try again or use direct email below.');
      } else {
        setContactError(
          err instanceof Error
            ? err.message
            : 'Unable to send your message right now. Please try again.'
        );
      }
    } finally {
      setContactSending(false);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#06060b] text-[#0F172A] dark:text-[#F8FAFC] px-4 py-10">
        <div className="max-w-5xl mx-auto space-y-10 animate-pulse">
          <div className="h-14 border-b border-slate-200 dark:border-[#1e2130]" />
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-7 space-y-4">
              <div className="h-12 w-3/4 rounded bg-slate-200 dark:bg-[#0d0f17]" />
              <div className="h-5 w-2/3 rounded bg-slate-200 dark:bg-[#0d0f17]" />
              <div className="h-16 w-full rounded bg-slate-200 dark:bg-[#0d0f17]" />
            </div>
            <div className="lg:col-span-5 flex justify-center">
              <div className="w-64 h-80 rounded-2xl bg-slate-200 dark:bg-[#0d0f17]" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] dark:bg-[#06060b] text-[#0F172A] dark:text-[#F8FAFC] px-4">
        <div className="max-w-md text-center space-y-4 rounded-2xl border border-slate-200 dark:border-[#1e2130] bg-white dark:bg-[#0d0f17] p-8">
          <h1 className="font-display text-xl font-bold">Portfolio Unavailable</h1>
          <p className="text-sm text-[#475569] dark:text-[#94A3B8]">
            {error || 'Could not load portfolio data.'}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-5 py-2.5 rounded-lg text-sm font-semibold text-white bg-[#7C3AED] hover:bg-[#6D28D9] cursor-pointer"
          >
            Try Again
          </button>
        </div>
      </div>
    );
  }

  const { profile, projects, skills, certifications } = data;
  const statCards = [
    { value: `${projects.length}+`, label: 'Projects Built' },
    { value: profile.stats.expectedGraduation, label: 'Expected Graduation' },
    { value: profile.stats.internshipsCompleted, label: 'Internship Completed' },
  ];

  const mailtoFallback = `mailto:${profile.email}?subject=${encodeURIComponent(
    contactSubject || 'Portfolio Inquiry'
  )}&body=${encodeURIComponent(`Name: ${contactName}\nEmail: ${contactEmail}\n\n${contactMessage}`)}`;

  return (
    <MotionConfig reducedMotion="user">
      <div className="relative min-h-screen bg-[#F8FAFC] dark:bg-[#06060b] text-[#0F172A] dark:text-[#F8FAFC] transition-colors duration-200">
        {/* Strictly Read-Only Sticky Header (3-Zone Top Bar Contract) */}
        <header className="no-print sticky top-0 z-40 w-full border-b border-slate-200/80 dark:border-white/[0.08] bg-[#F8FAFC]/85 dark:bg-[#06060b]/85 backdrop-blur-xl">
          <div
            aria-hidden="true"
            className="h-[1.5px] w-full bg-gradient-to-r from-transparent via-[#7C3AED]/60 to-transparent"
          />
          <div className="max-w-[1160px] mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-6">
            <a
              href="#hero"
              className="group inline-flex items-center gap-2.5 whitespace-nowrap shrink-0"
            >
              <span className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#7C3AED] to-[#4F46E5] text-white font-display text-xs font-extrabold flex items-center justify-center shadow-[0_0_16px_rgba(124,58,237,0.45)] shrink-0">
                MA
              </span>
              <span className="font-display text-sm sm:text-[15px] font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC] group-hover:text-[#7C3AED] dark:group-hover:text-[#A78BFA] transition-colors truncate max-w-[175px] sm:max-w-none">
                {profile.brandName}
              </span>
            </a>

            <nav
              aria-label="Primary navigation"
              className="hidden lg:flex items-center gap-1 p-1 rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white/75 dark:bg-[#0b0d14]/80"
            >
              {navItems.map((item) => {
                const isActive = activeNavId === item.id;
                return (
                  <a
                    key={item.href}
                    href={item.href}
                    onClick={(e) => {
                      e.preventDefault();
                      setActiveNavId(item.id);
                      document.getElementById(item.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }}
                    aria-current={isActive ? 'page' : undefined}
                    className={`relative px-3.5 py-1.5 rounded-lg text-xs sm:text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isActive
                        ? 'text-white'
                        : 'text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC]'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="navActivePill"
                        transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                        className="pointer-events-none absolute inset-0 rounded-lg bg-[#7C3AED] shadow-[0_0_16px_rgba(124,58,237,0.4)]"
                      />
                    )}
                    <span className="relative z-10">{item.label}</span>
                  </a>
                );
              })}
            </nav>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onToggleTheme}
                aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
                title={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
                className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0b0d14] text-[#0F172A] dark:text-[#F8FAFC] hover:border-[#8B5CF6]/60 transition-colors cursor-pointer"
              >
                {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>

              <button
                type="button"
                onClick={() => setMobileMenuOpen((v) => !v)}
                aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
                aria-expanded={mobileMenuOpen}
                className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0b0d14] text-[#0F172A] dark:text-[#F8FAFC] cursor-pointer"
              >
                {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {mobileMenuOpen && (
            <div className="lg:hidden border-t border-slate-200 dark:border-white/[0.08] bg-white/95 dark:bg-[#0b0d14]/95 px-4 py-3 space-y-1">
              {navItems.map((item) => {
                const isActive = activeNavId === item.id;
                return (
                  <a
                    key={item.href}
                    href={item.href}
                    onClick={(e) => {
                      e.preventDefault();
                      setMobileMenuOpen(false);
                      setActiveNavId(item.id);
                      document.getElementById(item.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }}
                    className={`block px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                      isActive
                        ? 'bg-[#7C3AED]/15 text-[#7C3AED] dark:text-[#A78BFA]'
                        : 'text-[#475569] dark:text-[#94A3B8] hover:text-[#7C3AED] dark:hover:text-[#A78BFA]'
                    }`}
                  >
                    {item.label}
                  </a>
                );
              })}
            </div>
          )}
        </header>

        <main className="relative z-10">
          {/* Hero Section */}
          <section id="hero" className="relative pt-14 pb-16 sm:pt-20 sm:pb-24 overflow-hidden">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-[440px] flex justify-center z-0"
            >
              <div className="w-[540px] h-[360px] rounded-full bg-[radial-gradient(ellipse_at_center,rgba(124,58,237,0.28),rgba(99,102,241,0.1)_48%,transparent_72%)] blur-2xl" />
            </div>

            <div className="relative z-10 max-w-5xl mx-auto px-4 sm:px-6">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
                <motion.div
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                  className="lg:col-span-7 flex flex-col items-center lg:items-start text-center lg:text-left order-2 lg:order-1"
                >
                  <h1 className="font-display text-[36px] sm:text-[48px] lg:text-[54px] font-extrabold tracking-[-0.025em] text-[#0F172A] dark:text-[#F8FAFC] leading-[1.08] mb-3 [text-wrap:balance]">
                    {profile.fullName}
                  </h1>

                  <p className="text-sm sm:text-base font-semibold text-[#6D28D9] dark:text-[#A78BFA] mb-3 [text-wrap:balance]">
                    {profile.roleHeadline}
                  </p>

                  <p className="text-sm sm:text-[15px] text-[#475569] dark:text-[#94A3B8] max-w-xl mb-7 leading-relaxed">
                    {profile.heroSummary}
                  </p>

                  <div className="flex flex-wrap items-center justify-center lg:justify-start gap-3 mb-6">
                    {resolveDownloadUrl(profile.cvPdfPath, profile.cvDownloadName || 'CV.pdf') && (
                      <a
                        href={resolveDownloadUrl(profile.cvPdfPath, profile.cvDownloadName || 'CV.pdf')}
                        download={profile.cvDownloadName || 'CV.pdf'}
                        className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg text-xs sm:text-sm font-semibold text-white bg-[#7C3AED] hover:bg-[#6D28D9] transition-colors duration-150 whitespace-nowrap shrink-0 shadow-[0_0_20px_rgba(124,58,237,0.35)]"
                      >
                        <Download className="w-4 h-4" />
                        <span>Download CV</span>
                      </a>
                    )}
                    {profile.showContactSection && (
                      <a
                        href="#contact"
                        className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg text-xs sm:text-sm font-semibold border border-slate-300 dark:border-[#1e2130] bg-white dark:bg-[#0d0f17] text-[#0F172A] dark:text-[#F8FAFC] hover:border-[#8B5CF6]/60 transition-colors duration-150 whitespace-nowrap shrink-0"
                      >
                        <Mail className="w-4 h-4" />
                        <span>Contact Me</span>
                      </a>
                    )}
                  </div>

                  <div className="flex items-center justify-center lg:justify-start gap-2.5">
                    {profile.linkedinUrl && (
                      <a
                        href={sanitizeHref(profile.linkedinUrl)}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label="LinkedIn"
                        className="w-9 h-9 rounded-md border border-slate-200 dark:border-[#1e2130] bg-white dark:bg-[#0d0f17] text-[#475569] dark:text-[#94A3B8] hover:text-[#7C3AED] dark:hover:text-[#F8FAFC] hover:border-[#8B5CF6]/60 flex items-center justify-center transition-colors"
                      >
                        <Linkedin className="w-4 h-4" />
                      </a>
                    )}
                    {profile.githubUrl && (
                      <a
                        href={sanitizeHref(profile.githubUrl)}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label="GitHub"
                        className="w-9 h-9 rounded-md border border-slate-200 dark:border-[#1e2130] bg-white dark:bg-[#0d0f17] text-[#475569] dark:text-[#94A3B8] hover:text-[#7C3AED] dark:hover:text-[#F8FAFC] hover:border-[#8B5CF6]/60 flex items-center justify-center transition-colors"
                      >
                        <Github className="w-4 h-4" />
                      </a>
                    )}
                    {profile.email && (
                      <a
                        href={`mailto:${profile.email}`}
                        aria-label="Email"
                        className="w-9 h-9 rounded-md border border-slate-200 dark:border-[#1e2130] bg-white dark:bg-[#0d0f17] text-[#475569] dark:text-[#94A3B8] hover:text-[#7C3AED] dark:hover:text-[#F8FAFC] hover:border-[#8B5CF6]/60 flex items-center justify-center transition-colors"
                      >
                        <Mail className="w-4 h-4" />
                      </a>
                    )}
                    {profile.phone && (
                      <a
                        href={`tel:${profile.phone}`}
                        aria-label="Phone"
                        className="w-9 h-9 rounded-md border border-slate-200 dark:border-[#1e2130] bg-white dark:bg-[#0d0f17] text-[#475569] dark:text-[#94A3B8] hover:text-[#7C3AED] dark:hover:text-[#F8FAFC] hover:border-[#8B5CF6]/60 flex items-center justify-center transition-colors"
                      >
                        <Phone className="w-4 h-4" />
                      </a>
                    )}
                  </div>
                </motion.div>

                <motion.div
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.38, delay: 0.05, ease: [0.16, 1, 0.3, 1] }}
                  className="lg:col-span-5 flex justify-center lg:justify-end order-1 lg:order-2"
                >
                  <div className="relative w-[240px] sm:w-[275px] aspect-[3/4] rounded-2xl p-1.5 border border-[#8B5CF6]/40 bg-white dark:bg-[#0b0d14] shadow-[0_0_50px_-14px_rgba(124,58,237,0.5)]">
                    <div className="w-full h-full rounded-xl overflow-hidden bg-slate-100 dark:bg-[#07080f] flex items-center justify-center">
                      {heroImgError || !profile.avatarPath ? (
                        <div className="w-full h-full flex items-center justify-center font-display text-3xl font-bold text-[#94A3B8]">
                          MA
                        </div>
                      ) : (
                        <img
                          src={resolveAssetUrl(profile.avatarPath)}
                          alt={profile.fullName}
                          decoding="async"
                          referrerPolicy="no-referrer"
                          onError={() => setHeroImgError(true)}
                          className="w-full h-full object-contain"
                        />
                      )}
                    </div>
                  </div>
                </motion.div>
              </div>
            </div>
          </section>

          {/* About Me Section */}
          {profile.showAboutSection && (
            <section id="about" className="scroll-mt-20 relative z-10 py-14 sm:py-20">
              <div className="max-w-4xl mx-auto px-4 sm:px-6">
                <SectionHeading
                  lead="About"
                  accent="Me"
                  subtitle="Full-stack engineering discipline grounded in Computer Science and real-world product delivery."
                />

                <motion.div
                  initial={{ opacity: 0, y: 12 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.1 }}
                  transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
                  className="rounded-2xl border border-slate-200/90 dark:border-white/[0.08] bg-white/95 dark:bg-[#0b0d14]/95 p-6 sm:p-8 shadow-sm dark:shadow-[0_24px_60px_-25px_rgba(0,0,0,0.75)]"
                >
                  <div className="flex flex-col sm:flex-row items-center gap-6 mb-6">
                    <div className="w-[140px] sm:w-[165px] aspect-[3/4] rounded-2xl p-1 border border-[#8B5CF6]/35 bg-slate-50 dark:bg-[#07080f] shadow-[0_0_28px_-10px_rgba(124,58,237,0.4)] shrink-0">
                      <div className="w-full h-full rounded-xl overflow-hidden bg-slate-100 dark:bg-[#07080f] flex items-center justify-center">
                        {aboutImgError || !profile.avatarPath ? (
                          <div className="w-full h-full flex items-center justify-center font-display text-xl font-bold text-[#94A3B8]">
                            MA
                          </div>
                        ) : (
                          <img
                            src={resolveAssetUrl(profile.avatarPath)}
                            alt={profile.fullName}
                            decoding="async"
                            referrerPolicy="no-referrer"
                            onError={() => setAboutImgError(true)}
                            className="w-full h-full object-contain"
                          />
                        )}
                      </div>
                    </div>

                    <div className="min-w-0 text-center sm:text-left">
                      <h3 className="font-display text-lg sm:text-xl font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                        {profile.fullName}
                      </h3>
                      <p className="text-xs sm:text-sm font-medium text-[#7C3AED] dark:text-[#A78BFA] mt-0.5 mb-2">
                        {profile.roleHeadline}
                      </p>
                      <p className="text-xs sm:text-sm text-[#475569] dark:text-[#94A3B8] leading-relaxed">
                        {profile.heroSummary}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-3 text-sm text-[#475569] dark:text-[#CBD5E1] leading-relaxed mb-7">
                    <p>{profile.aboutParagraph}</p>
                    <p>
                      <span className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                        Career Goals:{' '}
                      </span>
                      {profile.careerGoals}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-6 border-t border-slate-200/80 dark:border-white/[0.08]">
                    {statCards.map((stat) => (
                      <div
                        key={stat.label}
                        className="rounded-xl bg-slate-50 dark:bg-[#07080f] border border-slate-200/80 dark:border-white/[0.08] p-4 text-center hover:border-[#8B5CF6]/45 transition-colors"
                      >
                        <div className="font-display text-2xl sm:text-[28px] font-bold text-[#7C3AED] dark:text-[#A78BFA] tabular-nums mb-1">
                          {stat.value}
                        </div>
                        <div className="text-xs text-[#475569] dark:text-[#94A3B8]">
                          {stat.label}
                        </div>
                      </div>
                    ))}
                  </div>
                </motion.div>
              </div>
            </section>
          )}

          {/* Education, Certifications & Research Section */}
          {profile.showEducationSection && (
            <section id="education" className="scroll-mt-20 relative z-10 py-14 sm:py-20">
              <div className="max-w-4xl mx-auto px-4 sm:px-6">
                <SectionHeading
                  lead="Education &"
                  accent="Credentials"
                  subtitle="Academic foundation, verified cybersecurity certifications, and engineering focus."
                />

                <div className="flex justify-center mb-8">
                  <div
                    role="tablist"
                    aria-label="Credentials view"
                    className="inline-flex items-center gap-1 p-1 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0b0d14]"
                  >
                    {(
                      [
                        { id: 'education', label: 'Education' },
                        { id: 'certifications', label: `Certifications (${certifications.length})` },
                        { id: 'research', label: 'Research Papers' },
                      ] as const
                    ).map((tab) => {
                      const active = credTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setCredTab(tab.id)}
                          className={`relative px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                            active
                              ? 'text-white'
                              : 'text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC]'
                          }`}
                        >
                          {active && (
                            <motion.span
                              layoutId="credActiveTab"
                              transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                              className="pointer-events-none absolute inset-0 rounded-lg bg-[#7C3AED] shadow-[0_0_16px_rgba(124,58,237,0.35)]"
                            />
                          )}
                          <span className="relative z-10">{tab.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {credTab === 'education' && (
                  <div className="space-y-4">
                    <article className="rounded-2xl border border-slate-200 dark:border-[#1e2130] bg-white dark:bg-[#0d0f17] p-6 sm:p-8">
                      <div className="flex flex-wrap items-start justify-between gap-4 mb-5">
                        <div className="flex items-start gap-3.5">
                          <div className="w-10 h-10 rounded-lg bg-[#8B5CF6]/15 border border-[#8B5CF6]/25 text-[#7C3AED] dark:text-[#A78BFA] flex items-center justify-center shrink-0 mt-0.5">
                            <GraduationCap className="w-5 h-5" />
                          </div>
                          <div>
                            <h3 className="font-display text-base sm:text-lg font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                              {profile.education.degree}
                            </h3>
                            <p className="text-xs sm:text-sm text-[#475569] dark:text-[#CBD5E1] mt-0.5">
                              <span className="font-semibold text-[#7C3AED] dark:text-[#A78BFA]">
                                {profile.education.institution}
                              </span>{' '}
                              · {profile.education.department}
                            </p>
                            <p className="inline-flex items-center gap-1 text-xs text-[#475569] dark:text-[#94A3B8] mt-1">
                              <MapPin className="w-3 h-3 shrink-0" />
                              <span>{profile.education.location}</span>
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 text-xs tabular-nums">
                          <span className="inline-flex items-center gap-1.5 text-[#475569] dark:text-[#94A3B8]">
                            <Calendar className="w-3.5 h-3.5 text-[#8B5CF6]" />
                            <span>{profile.education.expected}</span>
                          </span>
                          <span className="px-2 py-0.5 rounded-md font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/25">
                            {profile.education.status}
                          </span>
                        </div>
                      </div>

                      <p className="text-xs sm:text-sm text-[#475569] dark:text-[#CBD5E1] leading-relaxed mb-5">
                        {profile.education.description}
                      </p>

                      <div className="mb-5">
                        <h4 className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC] mb-2.5">
                          Relevant Coursework
                        </h4>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-2 text-xs sm:text-sm text-[#475569] dark:text-[#94A3B8]">
                          <ul className="space-y-1.5">
                            {profile.education.keyAreasLeft.map((area) => (
                              <li key={area} className="flex items-center gap-2">
                                <span className="w-1.5 h-1.5 rounded-full bg-[#8B5CF6] shrink-0" />
                                <span>{area}</span>
                              </li>
                            ))}
                          </ul>
                          <ul className="space-y-1.5">
                            {profile.education.keyAreasRight.map((area) => (
                              <li key={area} className="flex items-center gap-2">
                                <span className="w-1.5 h-1.5 rounded-full bg-[#6366F1] shrink-0" />
                                <span>{area}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      </div>

                      <div className="rounded-xl border border-slate-200 dark:border-[#1e2130] bg-slate-50 dark:bg-[#080a10] p-4 text-xs text-[#475569] dark:text-[#94A3B8] leading-relaxed mb-4">
                        <span className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                          Academic &amp; Security Focus:{' '}
                        </span>
                        {profile.education.securityFocus}
                      </div>

                      <div className="rounded-xl border border-slate-200 dark:border-[#1e2130] bg-slate-50 dark:bg-[#080a10] p-4 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div>
                          <span className="font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                            {profile.education.hscTitle}
                          </span>
                          <span className="text-[#475569] dark:text-[#94A3B8]">
                            {' '}
                            — {profile.education.hscInstitution}
                          </span>
                        </div>
                        <span className="font-mono text-[#7C3AED] dark:text-[#A78BFA] tabular-nums">
                          {profile.education.hscYear}
                        </span>
                      </div>
                    </article>
                  </div>
                )}

                {credTab === 'certifications' && (
                  <div className="space-y-5">
                    {certifications.length === 0 ? (
                      <div className="rounded-2xl border border-slate-200 dark:border-[#1e2130] bg-white dark:bg-[#0d0f17] p-10 text-center text-sm text-[#475569] dark:text-[#94A3B8]">
                        No visible certifications at the moment.
                      </div>
                    ) : (
                      certifications.map((cert) => (
                        <article
                          key={cert.id}
                          className="rounded-2xl border border-slate-200/90 dark:border-white/[0.08] bg-white/95 dark:bg-[#0b0d14]/95 p-6 sm:p-7"
                        >
                          <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
                            <div className="md:col-span-5">
                              <button
                                type="button"
                                onClick={() => setLightboxCert(cert)}
                                className="w-full overflow-hidden rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-100 dark:bg-[#07080f] p-1.5 aspect-[4/3] flex items-center justify-center hover:border-[#8B5CF6]/60 transition-colors cursor-pointer"
                              >
                                {resolveAssetUrl(cert.imagePath) && !brokenCertImgs[cert.id] ? (
                                  <img
                                    src={resolveAssetUrl(cert.imagePath)}
                                    alt={cert.title}
                                    referrerPolicy="no-referrer"
                                    onError={() =>
                                      setBrokenCertImgs((prev) => ({ ...prev, [cert.id]: true }))
                                    }
                                    className="max-w-full max-h-full w-auto h-auto object-contain rounded-lg"
                                  />
                                ) : (
                                  <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center">
                                    <Award className="w-8 h-8 text-[#7C3AED] dark:text-[#A78BFA] mb-2" />
                                    <span className="text-xs font-medium">{cert.issuer}</span>
                                  </div>
                                )}
                              </button>
                            </div>

                            <div className="md:col-span-7 space-y-3">
                              <div className="flex flex-wrap items-center gap-2 text-xs text-[#7C3AED] dark:text-[#A78BFA] font-semibold">
                                <Award className="w-4 h-4" />
                                <span>{cert.issuer}</span>
                                {cert.issuedDate && (
                                  <span className="text-[#475569] dark:text-[#94A3B8] font-normal tabular-nums">
                                    · Issued {cert.issuedDate}
                                  </span>
                                )}
                              </div>

                              <h3 className="font-display text-lg font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                                {cert.title}
                              </h3>

                              <p className="text-xs sm:text-sm text-[#475569] dark:text-[#CBD5E1] leading-relaxed">
                                {cert.description}
                              </p>

                              <div className="text-xs text-[#475569] dark:text-[#94A3B8] space-y-1">
                                {cert.verificationNo && (
                                  <p>
                                    Verification No:{' '}
                                    <span className="font-mono font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                                      {cert.verificationNo}
                                    </span>
                                  </p>
                                )}
                                {cert.headOfDepartment && (
                                  <p>Head of Department: {cert.headOfDepartment}</p>
                                )}
                              </div>

                              {cert.tags.length > 0 && (
                                <div className="text-[11px] font-mono text-[#64748B] dark:text-[#94A3B8] pt-1">
                                  {cert.tags.join(' · ')}
                                </div>
                              )}

                              <div>
                                <button
                                  type="button"
                                  onClick={() => setLightboxCert(cert)}
                                  className="text-xs font-semibold text-[#7C3AED] dark:text-[#A78BFA] hover:underline cursor-pointer"
                                >
                                  View Full Certificate
                                </button>
                              </div>
                            </div>
                          </div>
                        </article>
                      ))
                    )}
                  </div>
                )}

                {credTab === 'research' && (
                  <div className="space-y-4">
                    {profile.researchPapers.length === 0 ? (
                      <div className="rounded-2xl border border-slate-200 dark:border-[#1e2130] bg-white dark:bg-[#0d0f17] p-10 text-center space-y-2">
                        <BookOpen className="w-8 h-8 text-[#8B5CF6] mx-auto mb-2" />
                        <h3 className="font-display text-base font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                          Research Publications Coming Soon
                        </h3>
                        <p className="text-xs sm:text-sm text-[#475569] dark:text-[#94A3B8] max-w-md mx-auto">
                          Currently exploring full-stack architecture, web security, and applied AI engineering topics at North South University.
                        </p>
                      </div>
                    ) : (
                      profile.researchPapers.map((paper) => (
                        <article
                          key={paper.id}
                          className="rounded-2xl border border-slate-200 dark:border-[#1e2130] bg-white dark:bg-[#0d0f17] p-6 space-y-2"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#7C3AED] dark:text-[#A78BFA]">
                            <span>{paper.venue}</span>
                            <span className="font-mono tabular-nums">{paper.year}</span>
                          </div>
                          <h3 className="font-display text-lg font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                            {paper.title}
                          </h3>
                          <p className="text-xs text-[#475569] dark:text-[#94A3B8]">{paper.authors}</p>
                          <p className="text-sm text-[#475569] dark:text-[#CBD5E1]">{paper.abstract}</p>
                          {paper.paperUrl && (
                            <a
                              href={sanitizeHref(paper.paperUrl)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-semibold text-[#7C3AED] dark:text-[#A78BFA] hover:underline pt-1"
                            >
                              <span>Read Paper</span>
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          )}
                        </article>
                      ))
                    )}
                  </div>
                )}
              </div>
            </section>
          )}

          {/* Experience Section */}
          {profile.showExperienceSection && (
            <section id="experience" className="scroll-mt-20 relative z-10 py-14 sm:py-20">
              <div className="max-w-4xl mx-auto px-4 sm:px-6">
                <SectionHeading
                  lead="Professional"
                  accent="Experience"
                  subtitle="Hands-on engineering experience delivering full-stack applications and client solutions."
                />

                <motion.div
                  initial={{ opacity: 0, y: 12 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.1 }}
                  transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
                  className="rounded-2xl border border-slate-200/90 dark:border-white/[0.08] bg-white/95 dark:bg-[#0b0d14]/95 p-6 sm:p-8 shadow-sm dark:shadow-[0_24px_60px_-25px_rgba(0,0,0,0.75)]"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4 mb-4">
                    <div className="flex items-start gap-3.5">
                      <div className="w-9 h-9 rounded-lg bg-[#8B5CF6]/15 border border-[#8B5CF6]/25 text-[#7C3AED] dark:text-[#A78BFA] flex items-center justify-center shrink-0 mt-0.5">
                        <Briefcase className="w-4 h-4" />
                      </div>
                      <div>
                        <h3 className="font-display text-base sm:text-lg font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                          {profile.experience.title}
                        </h3>
                        <p className="text-xs sm:text-sm text-[#7C3AED] dark:text-[#A78BFA] font-medium">
                          {profile.experience.subtitle}
                        </p>
                      </div>
                    </div>

                    <div className="text-xs text-[#475569] dark:text-[#94A3B8] text-left sm:text-right tabular-nums">
                      <div className="font-medium text-[#0F172A] dark:text-[#F8FAFC]">
                        {profile.experience.period}
                      </div>
                      <div>{profile.experience.location}</div>
                    </div>
                  </div>

                  <p className="text-xs sm:text-sm text-[#475569] dark:text-[#CBD5E1] leading-relaxed mb-5">
                    {profile.experience.description}
                  </p>

                  <h4 className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC] mb-2.5">
                    Key Highlights:
                  </h4>
                  <ul className="space-y-1.5 mb-6 text-xs sm:text-sm text-[#475569] dark:text-[#94A3B8]">
                    {profile.experience.highlights.map((item) => (
                      <li key={item} className="flex items-center gap-2.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#8B5CF6] shrink-0" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>

                  <div className="flex flex-wrap gap-2 pt-5 border-t border-slate-200 dark:border-[#1e2130]">
                    {profile.experience.stack.map((tech) => (
                      <span
                        key={tech}
                        className="px-2.5 py-1 rounded-md text-xs font-medium bg-slate-100 dark:bg-[#080a10] border border-slate-200 dark:border-[#1e2130] text-[#475569] dark:text-[#94A3B8]"
                      >
                        {tech}
                      </span>
                    ))}
                  </div>
                </motion.div>
              </div>
            </section>
          )}

          {/* Featured Projects Section (Cosmic 4-Tab Design, Strictly Read-Only) */}
          {profile.showProjectsSection && (
            <FeaturedProjectsSection
              projects={projects}
              brokenProjectImgs={brokenProjectImgs}
              onImageError={(projectId) =>
                setBrokenProjectImgs((prev) => ({ ...prev, [projectId]: true }))
              }
              onSelectProject={setSelectedProject}
            />
          )}

          {/* Technical Skills Section */}
          {profile.showSkillsSection && (
            <section id="skills" className="scroll-mt-20 relative z-10 py-14 sm:py-20">
              <div className="max-w-5xl mx-auto px-4 sm:px-6">
                <SectionHeading
                  lead="Technical"
                  accent="Skills"
                  subtitle="Core languages, frameworks, databases, and tooling used across production projects."
                />

                <motion.div
                  initial={{ opacity: 0, y: 12 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.1 }}
                  transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
                  className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 mb-5"
                >
                  {skills.map((cat) => (
                    <article
                      key={cat.id}
                      className="rounded-2xl border border-slate-200/90 dark:border-white/[0.08] bg-white/95 dark:bg-[#0b0d14]/95 p-5 hover:border-[#8B5CF6]/55 hover:-translate-y-0.5 transition-all duration-200"
                    >
                      <h3 className="font-display text-sm sm:text-base font-bold text-[#0F172A] dark:text-[#F8FAFC] mb-4 flex items-center gap-2.5">
                        <span className="w-7 h-7 rounded-lg bg-[#8B5CF6]/15 border border-[#8B5CF6]/25 flex items-center justify-center shrink-0">
                          <SkillCategoryIcon name={cat.iconName} />
                        </span>
                        <span>{cat.category}</span>
                      </h3>

                      <div className="flex flex-wrap gap-2">
                        {cat.items.map((item) => (
                          <span
                            key={item.name}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium bg-slate-100 dark:bg-[#07080f] border border-slate-200/80 dark:border-white/[0.08] text-[#0F172A] dark:text-[#CBD5E1]"
                          >
                            <span>{item.name}</span>
                          </span>
                        ))}
                      </div>
                    </article>
                  ))}
                </motion.div>

                {profile.strengths.length > 0 && (
                  <div className="rounded-2xl border border-slate-200/90 dark:border-white/[0.08] bg-white/95 dark:bg-[#0b0d14]/95 p-5 sm:p-6 text-center">
                    <h3 className="font-display text-sm sm:text-base font-bold text-[#0F172A] dark:text-[#F8FAFC] mb-4">
                      Professional Strengths
                    </h3>
                    <div className="flex flex-wrap items-center justify-center gap-2.5">
                      {profile.strengths.map((str, idx) => (
                        <span
                          key={str}
                          className={`px-3 py-1.5 rounded-md text-xs font-medium border ${
                            STRENGTH_BADGE_STYLES[idx % STRENGTH_BADGE_STYLES.length]
                          }`}
                        >
                          {str}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </section>
          )}

          {/* Fast Get In Touch Contact Section */}
          {profile.showContactSection && (
            <section id="contact" className="scroll-mt-20 relative z-10 py-14 sm:py-20">
              <div className="max-w-4xl mx-auto px-4 sm:px-6">
                <div className="text-center max-w-xl mx-auto mb-8">
                  <SectionHeading
                    lead="Get In"
                    accent="Touch"
                    subtitle="I'm always open to discussing new opportunities, collaborations, or having a chat about software engineering."
                  />
                  {profile.availabilityBadge && (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md border border-emerald-500/25 bg-emerald-500/10 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 -mt-5">
                      <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                      <span>{profile.availabilityBadge}</span>
                    </span>
                  )}
                </div>

                <motion.div
                  initial={{ opacity: 0, y: 12 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.1 }}
                  transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
                  className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch"
                >
                  <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-[#1e2130] bg-white dark:bg-[#0d0f17] p-6 flex flex-col justify-between space-y-6">
                    <div>
                      <h3 className="font-display text-base sm:text-lg font-bold text-[#0F172A] dark:text-[#F8FAFC] mb-5">
                        Contact Information
                      </h3>

                      <div className="space-y-4">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-9 h-9 rounded-lg bg-[#8B5CF6]/15 border border-[#8B5CF6]/25 text-[#7C3AED] dark:text-[#A78BFA] flex items-center justify-center shrink-0">
                              <Mail className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <span className="block text-[11px] text-[#475569] dark:text-[#94A3B8]">
                                Email
                              </span>
                              <a
                                href={`mailto:${profile.email}`}
                                className="text-xs sm:text-sm font-medium text-[#0F172A] dark:text-[#F8FAFC] hover:text-[#8B5CF6] truncate block"
                              >
                                {profile.email}
                              </a>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleCopyEmail(profile.email)}
                            aria-label="Copy email address"
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border border-slate-200 dark:border-[#1e2130] text-[#475569] dark:text-[#94A3B8] hover:border-[#8B5CF6] cursor-pointer shrink-0"
                          >
                            {copiedEmail ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-500" />
                                <span>Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                <span>Copy</span>
                              </>
                            )}
                          </button>
                        </div>

                        {profile.phone && (
                          <div className="flex items-center gap-3">
                            <div className="w-9 h-9 rounded-lg bg-[#8B5CF6]/15 border border-[#8B5CF6]/25 text-[#7C3AED] dark:text-[#A78BFA] flex items-center justify-center shrink-0">
                              <Phone className="w-4 h-4" />
                            </div>
                            <div>
                              <span className="block text-[11px] text-[#475569] dark:text-[#94A3B8]">
                                Phone / WhatsApp
                              </span>
                              <a
                                href={`tel:${profile.phone}`}
                                className="text-xs sm:text-sm font-medium text-[#0F172A] dark:text-[#F8FAFC] tabular-nums hover:text-[#8B5CF6]"
                              >
                                {profile.phone}
                              </a>
                            </div>
                          </div>
                        )}

                        {profile.location && (
                          <div className="flex items-center gap-3">
                            <div className="w-9 h-9 rounded-lg bg-[#8B5CF6]/15 border border-[#8B5CF6]/25 text-[#7C3AED] dark:text-[#A78BFA] flex items-center justify-center shrink-0">
                              <MapPin className="w-4 h-4" />
                            </div>
                            <div>
                              <span className="block text-[11px] text-[#475569] dark:text-[#94A3B8]">
                                Location
                              </span>
                              <span className="text-xs sm:text-sm font-medium text-[#0F172A] dark:text-[#F8FAFC]">
                                {profile.location}
                              </span>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="pt-4 border-t border-slate-200 dark:border-[#1e2130] flex items-center gap-2.5">
                      {profile.linkedinUrl && (
                        <a
                          href={sanitizeHref(profile.linkedinUrl)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-[#1e2130] bg-slate-50 dark:bg-[#080a10] hover:border-[#8B5CF6]/60"
                        >
                          <Linkedin className="w-3.5 h-3.5" />
                          <span>LinkedIn</span>
                        </a>
                      )}
                      {profile.githubUrl && (
                        <a
                          href={sanitizeHref(profile.githubUrl)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-[#1e2130] bg-slate-50 dark:bg-[#080a10] hover:border-[#8B5CF6]/60"
                        >
                          <Github className="w-3.5 h-3.5" />
                          <span>GitHub</span>
                        </a>
                      )}
                    </div>
                  </div>

                  <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-[#1e2130] bg-white dark:bg-[#0d0f17] p-6">
                    <form onSubmit={handleContactSubmit} className="space-y-4">
                      {/* Honeypot field */}
                      <input
                        type="text"
                        tabIndex={-1}
                        autoComplete="off"
                        value={honeypot}
                        onChange={(e) => setHoneypot(e.target.value)}
                        className="hidden"
                        aria-hidden="true"
                      />

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <label
                            htmlFor="c-name"
                            className="block text-xs font-medium text-[#475569] dark:text-[#94A3B8]"
                          >
                            Your Name *
                          </label>
                          <input
                            id="c-name"
                            type="text"
                            required
                            value={contactName}
                            onChange={(e) => setContactName(e.target.value)}
                            placeholder="Enter your name"
                            className="w-full rounded-lg border border-slate-200 dark:border-[#1e2130] bg-slate-50 dark:bg-[#080a10] px-3.5 py-2.5 text-sm text-[#0F172A] dark:text-[#F8FAFC] focus:border-[#8B5CF6] focus:outline-none"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label
                            htmlFor="c-email"
                            className="block text-xs font-medium text-[#475569] dark:text-[#94A3B8]"
                          >
                            Your Email *
                          </label>
                          <input
                            id="c-email"
                            type="email"
                            required
                            value={contactEmail}
                            onChange={(e) => setContactEmail(e.target.value)}
                            placeholder="name@example.com"
                            className="w-full rounded-lg border border-slate-200 dark:border-[#1e2130] bg-slate-50 dark:bg-[#080a10] px-3.5 py-2.5 text-sm text-[#0F172A] dark:text-[#F8FAFC] focus:border-[#8B5CF6] focus:outline-none"
                          />
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="c-subject"
                          className="block text-xs font-medium text-[#475569] dark:text-[#94A3B8]"
                        >
                          Subject *
                        </label>
                        <input
                          id="c-subject"
                          type="text"
                          required
                          value={contactSubject}
                          onChange={(e) => setContactSubject(e.target.value)}
                          placeholder="Project inquiry or collaboration"
                          className="w-full rounded-lg border border-slate-200 dark:border-[#1e2130] bg-slate-50 dark:bg-[#080a10] px-3.5 py-2.5 text-sm text-[#0F172A] dark:text-[#F8FAFC] focus:border-[#8B5CF6] focus:outline-none"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor="c-msg"
                          className="block text-xs font-medium text-[#475569] dark:text-[#94A3B8]"
                        >
                          Message *
                        </label>
                        <textarea
                          id="c-msg"
                          rows={4}
                          required
                          value={contactMessage}
                          onChange={(e) => setContactMessage(e.target.value)}
                          placeholder="Tell me about your project or opportunity..."
                          className="w-full rounded-lg border border-slate-200 dark:border-[#1e2130] bg-slate-50 dark:bg-[#080a10] px-3.5 py-2.5 text-sm text-[#0F172A] dark:text-[#F8FAFC] focus:border-[#8B5CF6] focus:outline-none"
                        />
                      </div>

                      {contactError && (
                        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300 space-y-1">
                          <p>{contactError}</p>
                          <a href={mailtoFallback} className="underline font-medium inline-block">
                            Send directly via email app
                          </a>
                        </div>
                      )}

                      {contactSuccess && (
                        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-700 dark:text-emerald-300">
                          {contactSuccess}
                        </div>
                      )}

                      <button
                        type="submit"
                        disabled={contactSending}
                        className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#7C3AED] hover:bg-[#6D28D9] px-5 py-2.5 text-sm font-semibold text-white transition-colors disabled:opacity-60 cursor-pointer shadow-[0_0_20px_rgba(124,58,237,0.3)]"
                      >
                        <Send className="w-4 h-4" />
                        <span>{contactSending ? 'Sending...' : 'Send Message'}</span>
                      </button>
                    </form>
                  </div>
                </motion.div>
              </div>
            </section>
          )}
        </main>

        {/* Footer (Zero Admin / Edit / Delete Links) */}
        <footer className="no-print relative z-10 border-t border-slate-200 dark:border-white/5 py-7 bg-white/60 dark:bg-[#06060b]">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#475569] dark:text-[#94A3B8]">
            <p>© 2026 {profile.fullName}.</p>

            <div className="flex flex-wrap items-center justify-center gap-4">
              <div className="flex items-center gap-3">
                {profile.linkedinUrl && (
                  <a
                    href={sanitizeHref(profile.linkedinUrl)}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="LinkedIn"
                    className="hover:text-[#0F172A] dark:hover:text-[#F8FAFC] transition-colors"
                  >
                    <Linkedin className="w-3.5 h-3.5" />
                  </a>
                )}
                {profile.githubUrl && (
                  <a
                    href={sanitizeHref(profile.githubUrl)}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="GitHub"
                    className="hover:text-[#0F172A] dark:hover:text-[#F8FAFC] transition-colors"
                  >
                    <Github className="w-3.5 h-3.5" />
                  </a>
                )}
                {profile.email && (
                  <a
                    href={`mailto:${profile.email}`}
                    aria-label="Email"
                    className="hover:text-[#0F172A] dark:hover:text-[#F8FAFC] transition-colors"
                  >
                    <Mail className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>

              <span aria-hidden="true" className="text-slate-300 dark:text-[#1e2130]">
                ·
              </span>

              {profile.showProjectsSection && (
                <a
                  href="#projects"
                  onClick={(e) => {
                    e.preventDefault();
                    setActiveNavId('projects');
                    document.getElementById('projects')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                  className="hover:text-[#0F172A] dark:hover:text-[#F8FAFC] transition-colors cursor-pointer"
                >
                  Projects
                </a>
              )}
              {profile.showContactSection && (
                <a
                  href="#contact"
                  onClick={(e) => {
                    e.preventDefault();
                    setActiveNavId('contact');
                    document.getElementById('contact')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                  className="hover:text-[#0F172A] dark:hover:text-[#F8FAFC] transition-colors cursor-pointer"
                >
                  Contact
                </a>
              )}
            </div>
          </div>
        </footer>

        {/* Project Details Modal */}
        {selectedProject && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-labelledby="project-modal-title"
            onClick={() => setSelectedProject(null)}
          >
            <div
              className="w-full max-w-2xl rounded-2xl border border-slate-200 dark:border-[#1e2130] bg-white dark:bg-[#0d0f17] shadow-2xl overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-slate-200 dark:border-[#1e2130]">
                <div className="min-w-0">
                  <span className="text-[11px] font-medium text-[#7C3AED] dark:text-[#A78BFA]">
                    {selectedProject.language || 'Public Repository'}
                  </span>
                  <h3 id="project-modal-title" className="font-display text-lg font-bold truncate">
                    {selectedProject.title}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedProject(null)}
                  aria-label="Close project details"
                  className="w-8 h-8 rounded-lg border border-slate-200 dark:border-[#1e2130] flex items-center justify-center text-[#475569] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-6 space-y-4 max-h-[78vh] overflow-y-auto">
                {resolveAssetUrl(selectedProject.imageUrl) &&
                  !brokenProjectImgs[selectedProject.id] && (
                    <div className="overflow-y-auto max-h-[52vh] rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-100 dark:bg-[#07080f] p-2 flex justify-center">
                      <img
                        src={resolveAssetUrl(selectedProject.imageUrl)}
                        alt={selectedProject.title}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setBrokenProjectImgs((prev) => ({
                            ...prev,
                            [selectedProject.id]: true,
                          }))
                        }
                        className="w-full h-auto object-contain rounded-lg"
                      />
                    </div>
                  )}

                <p className="text-sm text-[#475569] dark:text-[#CBD5E1] leading-relaxed">
                  {selectedProject.description || 'Public repository synced with portfolio.'}
                </p>

                {selectedProject.topics.length > 0 && (
                  <div className="text-xs font-mono text-[#64748B] dark:text-[#94A3B8]">
                    {selectedProject.topics.join(' · ')}
                  </div>
                )}

                <div className="flex items-center gap-4 text-xs text-[#475569] dark:text-[#94A3B8] tabular-nums pt-2 border-t border-slate-200 dark:border-[#1e2130]">
                  <span className="inline-flex items-center gap-1">
                    <Star className="w-3.5 h-3.5 text-amber-500" />
                    {selectedProject.stargazersCount} stars
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <GitFork className="w-3.5 h-3.5" />
                    {selectedProject.forksCount} forks
                  </span>
                  <span>Updated {formatDateLabel(selectedProject.repoUpdatedAt)}</span>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-2">
                  {selectedProject.githubUrl && (
                    <a
                      href={sanitizeHref(selectedProject.githubUrl)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold border border-slate-200 dark:border-[#1e2130] bg-slate-50 dark:bg-[#080a10] hover:border-[#8B5CF6]"
                    >
                      <Github className="w-4 h-4" />
                      <span>View on GitHub</span>
                    </a>
                  )}
                  {selectedProject.liveUrl && (
                    <a
                      href={sanitizeHref(selectedProject.liveUrl)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold text-white bg-[#7C3AED] hover:bg-[#6D28D9]"
                    >
                      <ExternalLink className="w-4 h-4" />
                      <span>Open Live Demo</span>
                    </a>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Certificate Lightbox Modal */}
        {lightboxCert && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-labelledby="cert-lightbox-title"
            onClick={() => setLightboxCert(null)}
          >
            <div
              className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-[#1e2130] bg-white dark:bg-[#0d0f17] shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-slate-200 dark:border-[#1e2130]">
                <h3 id="cert-lightbox-title" className="font-display text-base font-bold">
                  {lightboxCert.title}
                </h3>
                <button
                  type="button"
                  onClick={() => setLightboxCert(null)}
                  aria-label="Close certificate lightbox"
                  className="w-8 h-8 rounded-lg border border-slate-200 dark:border-[#1e2130] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {resolveAssetUrl(lightboxCert.imagePath) && (
                <div className="p-4 bg-slate-100 dark:bg-[#080a10]">
                  <img
                    src={resolveAssetUrl(lightboxCert.imagePath)}
                    alt={lightboxCert.title}
                    referrerPolicy="no-referrer"
                    className="w-full rounded-lg object-contain max-h-[70vh]"
                  />
                </div>
              )}
              <div className="px-6 py-4 text-xs text-[#475569] dark:text-[#94A3B8] flex flex-wrap items-center justify-between gap-2">
                <span>
                  {lightboxCert.issuer} · Issued {lightboxCert.issuedDate}
                </span>
                {lightboxCert.verificationNo && (
                  <span className="font-mono">Verification ID: {lightboxCert.verificationNo}</span>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </MotionConfig>
  );
}
