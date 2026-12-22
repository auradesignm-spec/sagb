import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Inbox, MessageSquareText, Star, Users } from 'lucide-react';
import { usePortal } from '../context/PortalContext';
import {
  HANDOFF_UPDATED_EVENT,
  loadIdeaHandoffSnapshots,
  type IdeaHandoffItem,
  type IdeaHandoffSnapshot,
} from '../lib/ideaHandoffs';
import { formatPortalDate, ideaCategoryLabel, pickText, useLang } from '../lib/i18n';
import type { MemberProfile } from '../types/sagb';
import { AvatarWithFlame } from './AvatarWithFlame';
import { MaroonBadgeStrip } from './MemberIdentityRow';

const ScoreDistributionStrip: React.FC<{
  distribution: Record<string, number>;
  votersCount: number;
}> = ({ distribution, votersCount }) => {
  const entries = Object.entries(distribution)
    .map(([score, count]) => ({ score: Number(score), count }))
    .filter((item) => item.count > 0 && Number.isFinite(item.score))
    .sort((a, b) => b.score - a.score);

  if (entries.length === 0) return null;

  const safeTotal = Math.max(1, votersCount || entries.reduce((sum, e) => sum + e.count, 0));

  return (
    <div className="space-y-1.5 pt-2">
      <div className="flex h-2 w-full overflow-hidden rounded-full bg-[var(--hover-bg)]">
        {entries.map(({ score, count }) => (
          <div
            key={score}
            title={`${score}/10 — ${count}`}
            style={{ width: `${Math.max(4, Math.round((count / safeTotal) * 100))}%` }}
            className={
              score >= 9
                ? 'bg-[#5A0A0E]'
                : score >= 7
                ? 'bg-[#6E0C12]/70'
                : 'bg-[var(--text)]/35'
            }
          />
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] font-mono tabular-nums text-[#A1A1AA]">
        {entries.map(({ score, count }) => (
          <span key={score}>
            {score}: {count}
          </span>
        ))}
      </div>
    </div>
  );
};

const HandoffIdeaCard: React.FC<{
  item: IdeaHandoffItem;
  memberByName: Map<string, MemberProfile>;
}> = ({ item, memberByName }) => {
  const lang = useLang();
  const [commentsOpen, setCommentsOpen] = useState(false);
  const commentCount = item.comments.length;
  const authorMember = memberByName.get(item.authorName.trim().toLowerCase()) || null;

  return (
    <article className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] p-4 space-y-3 min-w-0">
      <div className="flex flex-wrap items-start justify-between gap-2.5">
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex items-start gap-2.5 min-w-0">
            <AvatarWithFlame
              member={authorMember}
              name={item.authorName}
              size="sm"
            />
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="font-bold text-[var(--text)] truncate">
                  {item.authorName}
                </span>
                <span className="px-2 py-0.5 rounded-md border border-[#5A0A0E]/35 bg-[#5A0A0E]/10 text-[#5A0A0E] font-bold">
                  {ideaCategoryLabel(item.category, lang, item.category)}
                </span>
              </div>
              <MaroonBadgeStrip member={authorMember} maxBadges={2} compact />
            </div>
          </div>
          <h4 className="text-sm font-extrabold text-[var(--text)] break-words">
            {item.title}
          </h4>
        </div>

        {/* Aggregated anonymous rating summary ONLY (no raterId / raterName) */}
        <div className="shrink-0 rounded-lg border border-[var(--border)] bg-[var(--hover-bg)] px-3 py-1.5 text-center tabular-nums">
          <div className="flex items-center justify-center gap-1 text-xs font-extrabold text-[var(--text)] font-mono">
            <Star className="w-3.5 h-3.5 text-[#5A0A0E] fill-[#5A0A0E]" aria-hidden="true" />
            <span>
              {item.rating.votersCount > 0 ? `${item.rating.averageRating.toFixed(1)} / 10` : '—'}
            </span>
          </div>
          <div className="mt-0.5 flex items-center justify-center gap-1 text-[10px] text-[#A1A1AA]">
            <Users className="w-3 h-3" aria-hidden="true" />
            <span>
              {pickText(lang, `${item.rating.votersCount} مقيّم`, `${item.rating.votersCount} voters`)}
            </span>
          </div>
        </div>
      </div>

      <p className="text-xs text-[#A1A1AA] leading-relaxed break-words">{item.description}</p>

      {item.rating.scoreDistribution && (
        <ScoreDistributionStrip
          distribution={item.rating.scoreDistribution}
          votersCount={item.rating.votersCount}
        />
      )}

      {/* Collapsible Ideas Dept Comments Snapshot */}
      <div className="pt-2 border-t border-[var(--border-subtle)]">
        <button
          type="button"
          onClick={() => setCommentsOpen((prev) => !prev)}
          aria-expanded={commentsOpen}
          className="w-full flex items-center justify-between gap-2 text-xs font-bold text-[var(--text)] hover:text-[#5A0A0E] transition-colors cursor-pointer py-1"
        >
          <span className="inline-flex items-center gap-1.5">
            <MessageSquareText className="w-3.5 h-3.5 text-[#5A0A0E] shrink-0" aria-hidden="true" />
            <span>
              {pickText(
                lang,
                `تعليقات قسم الأفكار (${commentCount})`,
                `Ideas Dept Comments (${commentCount})`
              )}
            </span>
          </span>
          {commentsOpen ? (
            <ChevronUp className="w-4 h-4 shrink-0" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-4 h-4 shrink-0" aria-hidden="true" />
          )}
        </button>

        {commentsOpen && (
          <div className="mt-2.5 space-y-2">
            {commentCount === 0 ? (
              <p className="text-xs text-[#A1A1AA] py-2">
                {pickText(
                  lang,
                  'لا توجد تعليقات مرفقة مع هذه الفكرة عند التحويل.',
                  'No comments were attached when this idea was handed off.'
                )}
              </p>
            ) : (
              item.comments.map((comment, idx) => {
                const cMember = memberByName.get(comment.authorName.trim().toLowerCase()) || null;
                return (
                  <div
                    key={`${item.id}_c_${idx}`}
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--hover-bg)] px-3 py-2.5 space-y-1.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <div className="flex items-center gap-2 min-w-0">
                        <AvatarWithFlame member={cMember} name={comment.authorName} size="sm" />
                        <div className="min-w-0">
                          <span className="font-bold text-[var(--text)] block truncate">
                            {comment.authorName}
                          </span>
                          <MaroonBadgeStrip member={cMember} maxBadges={2} compact className="mt-0.5" />
                        </div>
                      </div>
                      <span className="text-[#A1A1AA] font-mono tabular-nums">
                        {formatPortalDate(comment.createdAt, lang)}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--text)]/85 leading-relaxed break-words">
                      {comment.text}
                    </p>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
    </article>
  );
};

export const PlanningInboxSection: React.FC = () => {
  const { members } = usePortal();
  const lang = useLang();
  const [snapshots, setSnapshots] = useState<IdeaHandoffSnapshot[]>(() =>
    loadIdeaHandoffSnapshots()
  );
  const [expanded, setExpanded] = useState(true);

  const memberByName = useMemo(() => {
    const map = new Map<string, MemberProfile>();
    for (const m of members) {
      if (m.displayName) map.set(m.displayName.trim().toLowerCase(), m);
    }
    return map;
  }, [members]);

  useEffect(() => {
    const refresh = () => setSnapshots(loadIdeaHandoffSnapshots());
    window.addEventListener(HANDOFF_UPDATED_EVENT, refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener(HANDOFF_UPDATED_EVENT, refresh);
      window.removeEventListener('storage', refresh);
    };
  }, []);

  if (snapshots.length === 0) {
    return null;
  }

  const latest = snapshots[0];

  return (
    <section className="sagb-panel rounded-xl p-4 sm:p-6 space-y-4">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        className="w-full flex flex-wrap items-center justify-between gap-3 cursor-pointer text-start"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-[#5A0A0E]/15 border border-[#5A0A0E]/30 flex items-center justify-center shrink-0">
            <Inbox className="w-4 h-4 text-[#5A0A0E]" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h3 className="text-base font-extrabold text-[var(--text)] flex flex-wrap items-center gap-2">
              <span>{pickText(lang, 'صندوق التخطيط (الأفكار المحوّلة)', 'Planning Inbox (Handed-off Ideas)')}</span>
              <span className="font-mono text-xs px-2 py-0.5 rounded-full bg-[var(--hover-bg)] text-[var(--text)] tabular-nums">
                {latest.items.length}
              </span>
            </h3>
            <p className="text-xs text-[#A1A1AA] truncate">
              {pickText(
                lang,
                `آخر تحويل بواسطة ${latest.createdByName} · ${formatPortalDate(latest.createdAt, lang)} · التقييمات مجهولة الهوية`,
                `Latest handoff by ${latest.createdByName} · ${formatPortalDate(latest.createdAt, lang)} · Anonymous ratings`
              )}
            </p>
          </div>
        </div>
        {expanded ? (
          <ChevronUp className="w-4 h-4 text-[#A1A1AA] shrink-0" aria-hidden="true" />
        ) : (
          <ChevronDown className="w-4 h-4 text-[#A1A1AA] shrink-0" aria-hidden="true" />
        )}
      </button>

      {expanded && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-[var(--border-subtle)]">
          {latest.items.map((item) => (
            <HandoffIdeaCard key={item.id} item={item} memberByName={memberByName} />
          ))}
        </div>
      )}
    </section>
  );
};
