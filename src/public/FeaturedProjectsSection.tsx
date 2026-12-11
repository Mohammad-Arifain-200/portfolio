import { useMemo, useState } from 'react';
import { ArrowDownUp, Calendar, ExternalLink, Github, Search } from 'lucide-react';
import type { ProjectItem } from '../shared/types';
import { resolveAssetUrl, sanitizeHref } from '../shared/api';

interface FeaturedProjectsSectionProps {
  projects: ProjectItem[];
  brokenProjectImgs: Record<string, boolean>;
  onImageError: (projectId: string) => void;
  onSelectProject: (project: ProjectItem) => void;
}

function formatDateLabel(iso: string): string {
  if (!iso) return 'Recently';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function toTimestamp(iso: string): number {
  const ts = Date.parse(iso);
  return Number.isNaN(ts) ? 0 : ts;
}

export function FeaturedProjectsSection({
  projects,
  brokenProjectImgs,
  onImageError,
  onSelectProject,
}: FeaturedProjectsSectionProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');
  const [tallImgs, setTallImgs] = useState<Record<string, boolean>>({});

  const orderedAndFilteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = !q
      ? [...projects]
      : projects.filter((p) =>
          [p.name, p.title, p.description, p.language, ...p.topics].some((field) =>
            field.toLowerCase().includes(q)
          )
        );

    return filtered.sort((a, b) => {
      const diff = toTimestamp(a.repoUpdatedAt) - toTimestamp(b.repoUpdatedAt);
      if (diff !== 0) {
        return sortOrder === 'newest' ? -diff : diff;
      }
      return a.name.localeCompare(b.name);
    });
  }, [projects, searchQuery, sortOrder]);

  return (
    <section
      id="projects"
      className="scroll-mt-20 relative z-10 py-16 sm:py-24 overflow-hidden bg-slate-50/75 dark:bg-[#05040b]"
    >
      {/* Subtle cosmic corner spheres & radial backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none hidden dark:block absolute -top-24 -left-24 w-72 h-72 rounded-full bg-[radial-gradient(circle_at_70%_70%,rgba(124,58,237,0.55),rgba(79,70,229,0.22)_45%,transparent_72%)] blur-xl opacity-75"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none hidden dark:block absolute -bottom-28 -right-24 w-80 h-80 rounded-full bg-[radial-gradient(circle_at_30%_30%,rgba(139,92,246,0.5),rgba(91,33,182,0.18)_48%,transparent_72%)] blur-xl opacity-75"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none hidden dark:block absolute inset-x-0 top-10 h-64 bg-[radial-gradient(ellipse_at_center,rgba(139,92,246,0.14),transparent_68%)]"
      />

      <div className="relative z-10 max-w-5xl mx-auto px-4 sm:px-6">
        {/* Heading with glowing horizontal lines + dot endpoints */}
        <div className="flex items-center justify-center gap-4 sm:gap-6 mb-3">
          <div className="hidden sm:flex items-center flex-1 max-w-[110px] sm:max-w-[200px]">
            <div className="h-[1.5px] w-full bg-gradient-to-r from-transparent via-[#8B5CF6]/50 to-[#A855F7]" />
            <span className="w-2.5 h-2.5 rounded-full bg-[#9333EA] dark:bg-[#A855F7] shadow-[0_0_12px_rgba(168,85,247,0.9)] shrink-0" />
          </div>

          <h2 className="font-display text-[28px] sm:text-[38px] font-extrabold tracking-tight text-center text-[#0F172A] dark:text-white whitespace-nowrap shrink-0">
            Featured{' '}
            <span className="text-[#7C3AED] dark:text-[#A855F7]">Projects</span>
          </h2>

          <div className="hidden sm:flex items-center flex-1 max-w-[110px] sm:max-w-[200px]">
            <span className="w-2.5 h-2.5 rounded-full bg-[#9333EA] dark:bg-[#A855F7] shadow-[0_0_12px_rgba(168,85,247,0.9)] shrink-0" />
            <div className="h-[1.5px] w-full bg-gradient-to-l from-transparent via-[#8B5CF6]/50 to-[#A855F7]" />
          </div>
        </div>

        <p className="text-center text-xs sm:text-sm text-[#475569] dark:text-[#94A3B8] max-w-xl mx-auto mb-8">
          Automatically synced from GitHub and ordered chronologically by repository date.
        </p>

        {/* Unified Search, Chronological Sort & Count Bar (All Projects Shown Together) */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 mb-7">
          <div className="flex flex-wrap items-center justify-between sm:justify-start gap-3">
            <p className="text-xs font-medium text-[#475569] dark:text-[#94A3B8] tabular-nums">
              Showing {orderedAndFilteredProjects.length} of {projects.length} projects
            </p>

            <button
              type="button"
              onClick={() =>
                setSortOrder((prev) => (prev === 'newest' ? 'oldest' : 'newest'))
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#1e2130] bg-white dark:bg-[#0d0f17] text-xs font-medium text-[#0F172A] dark:text-[#CBD5E1] hover:border-[#8B5CF6]/60 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              title="Toggle chronological order by repository date"
            >
              <ArrowDownUp className="w-3.5 h-3.5 text-[#7C3AED] dark:text-[#A78BFA]" />
              <span>{sortOrder === 'newest' ? 'Newest First' : 'Oldest First'}</span>
            </button>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search repositories..."
              aria-label="Search visible GitHub repositories"
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-[#1e2130] bg-white dark:bg-[#0d0f17] text-xs sm:text-sm text-[#0F172A] dark:text-[#F8FAFC] placeholder:text-[#64748B] focus:outline-none focus:border-[#8B5CF6] transition-colors"
            />
          </div>
        </div>

        {/* Read-only Unified Project Grid */}
        {orderedAndFilteredProjects.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 dark:border-[#1e2130] bg-white dark:bg-[#0d0f17] p-10 text-center max-w-xl mx-auto">
            <Search className="w-8 h-8 text-[#94A3B8] mx-auto mb-3" />
            <h3 className="font-display text-lg font-bold text-[#0F172A] dark:text-[#F8FAFC] mb-2">
              No matching repositories
            </h3>
            <p className="text-sm text-[#475569] dark:text-[#94A3B8] mb-5">
              Try clearing your search query to view all synced projects.
            </p>
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium border border-slate-200 dark:border-[#1e2130] text-[#0F172A] dark:text-[#F8FAFC] hover:border-[#8B5CF6] cursor-pointer"
            >
              Clear Search
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {orderedAndFilteredProjects.map((project) => {
              const projImgSrc = resolveAssetUrl(project.imageUrl);
              const showProjectImage = Boolean(projImgSrc) && !brokenProjectImgs[project.id];
              const isTallScreenshot = Boolean(tallImgs[project.id]);
              const techList =
                project.topics.length > 0
                  ? project.topics.slice(0, 4)
                  : project.language
                  ? [project.language]
                  : [];

              return (
                <article
                  key={project.id}
                  className="group relative rounded-2xl border border-slate-200/90 dark:border-white/[0.08] bg-white/95 dark:bg-[#0b0d14]/95 p-5 hover:-translate-y-0.5 hover:border-[#8B5CF6]/60 hover:shadow-[0_14px_38px_-14px_rgba(124,58,237,0.28)] transition-all duration-200 flex flex-col justify-between"
                >
                  <div>
                    {showProjectImage ? (
                      <button
                        type="button"
                        onClick={() => onSelectProject(project)}
                        aria-label={`View full preview for ${project.title}`}
                        className={`relative w-full mb-4 overflow-hidden rounded-xl border border-slate-200/90 dark:border-white/[0.1] bg-slate-100/90 dark:bg-[#07080f] aspect-[16/10] flex items-center justify-center cursor-pointer shadow-inner ${
                          isTallScreenshot ? 'p-0' : 'p-1'
                        }`}
                      >
                        <img
                          src={projImgSrc}
                          alt={project.title}
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          onLoad={(e) => {
                            const img = e.currentTarget;
                            if (img.naturalWidth > 0 && img.naturalHeight > img.naturalWidth * 1.15) {
                              setTallImgs((prev) =>
                                prev[project.id] ? prev : { ...prev, [project.id]: true }
                              );
                            }
                          }}
                          onError={() => onImageError(project.id)}
                          className={
                            isTallScreenshot
                              ? 'w-full h-full object-cover object-top group-hover:scale-[1.02] transition-transform duration-300'
                              : 'w-full h-full object-contain rounded-lg group-hover:scale-[1.015] transition-transform duration-300'
                          }
                        />
                        <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-200 absolute bottom-2 right-2 rounded-md bg-slate-950/85 border border-white/15 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur-sm">
                          Full Preview
                        </span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onSelectProject(project)}
                        className="w-full mb-4 overflow-hidden rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-gradient-to-br from-violet-500/10 via-indigo-500/10 to-slate-100 dark:from-[#15112a] dark:via-[#0d0c1d] dark:to-[#07080f] aspect-[3/2] p-4 flex flex-col justify-between text-left cursor-pointer"
                      >
                        <div className="flex items-center justify-between w-full text-[11px] font-mono text-[#7C3AED] dark:text-[#A78BFA]">
                          <span>{project.name}</span>
                          <span>{project.language || 'Repository'}</span>
                        </div>
                        <div className="space-y-1">
                          <div className="font-display text-lg font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC] truncate w-full">
                            {project.title}
                          </div>
                          {project.liveUrl && (
                            <div className="text-[11px] font-mono text-[#475569] dark:text-[#94A3B8] truncate">
                              {project.liveUrl.replace(/^https?:\/\//, '')}
                            </div>
                          )}
                        </div>
                      </button>
                    )}

                    {/* Zero-pill unboxed metadata */}
                    {(project.language || project.featured) && (
                      <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#475569] dark:text-[#94A3B8] mb-1.5">
                        {project.language && <span>{project.language}</span>}
                        {project.language && project.featured && (
                          <span aria-hidden="true">·</span>
                        )}
                        {project.featured && (
                          <span className="text-amber-600 dark:text-amber-400">Featured</span>
                        )}
                      </div>
                    )}

                    <h3 className="font-display text-base sm:text-[17px] font-bold text-[#0F172A] dark:text-[#F8FAFC] mb-2 truncate">
                      {project.title}
                    </h3>

                    <p className="text-xs sm:text-[13px] text-[#475569] dark:text-[#94A3B8] leading-relaxed line-clamp-3 mb-4">
                      {project.description}
                    </p>
                  </div>

                  <div>
                    {techList.length > 0 && (
                      <div className="text-[11px] font-mono text-[#64748B] dark:text-[#94A3B8] mb-2 truncate">
                        {techList.join(' · ')}
                      </div>
                    )}

                    <div className="inline-flex items-center gap-1.5 text-[11px] text-[#475569] dark:text-[#94A3B8] mb-3 tabular-nums">
                      <Calendar className="w-3 h-3 text-[#7C3AED] dark:text-[#A78BFA] shrink-0" />
                      <span>Updated {formatDateLabel(project.repoUpdatedAt)}</span>
                    </div>

                    <div className="pt-3 border-t border-slate-200/80 dark:border-white/[0.08] flex items-center justify-between gap-2 relative z-10">
                      <div className="flex items-center gap-2">
                        {project.githubUrl && (
                          <a
                            href={sanitizeHref(project.githubUrl)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#07080f] text-[#0F172A] dark:text-[#F8FAFC] hover:border-[#8B5CF6]/60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Github className="w-3.5 h-3.5" />
                            <span>Code</span>
                          </a>
                        )}
                        {project.liveUrl && (
                          <a
                            href={sanitizeHref(project.liveUrl)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#07080f] text-[#0F172A] dark:text-[#F8FAFC] hover:border-[#8B5CF6]/60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>Demo</span>
                          </a>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => onSelectProject(project)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-semibold text-[#7C3AED] dark:text-[#C4B5FD] bg-[#7C3AED]/10 hover:bg-[#7C3AED] hover:text-white border border-[#7C3AED]/25 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Details
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
