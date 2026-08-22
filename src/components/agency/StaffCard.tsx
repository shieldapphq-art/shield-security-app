"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { CallButton } from "@/components/calling";
import { PersonnelAvatar } from "@/components/ui/PersonnelAvatar";
import type { AgencyStaffWithPersonnel } from "@/types/database";
import { roleLabel } from "@/lib/roles";

interface StaffCardProps {
  staff: AgencyStaffWithPersonnel;
  onMessage?: () => void;
  onRemove?: () => void;
  showCallButton?: boolean;
}

export function StaffCard({ staff, onMessage, onRemove, showCallButton = true }: StaffCardProps) {
  const { personnel } = staff;
  const avatarUrl = (personnel as { avatar_url?: string | null }).avatar_url ?? null;

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="glass group rounded-xl p-4 transition-all hover:shadow-glow-sm"
    >
      <div className="flex items-start gap-4">
        <PersonnelAvatar name={personnel.display_name} avatarUrl={avatarUrl} size="md" />

        {/* Info */}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <Link
              href={`/d/agency/staff/${staff.id}`}
              className="font-medium text-white hover:text-shield-400"
            >
              {personnel.display_name}
            </Link>
            <StaffStatusBadge active={staff.is_active} />
          </div>
          <p className="mt-0.5 text-sm text-zinc-400">
            {personnel.hourly_rate != null && <span>£{personnel.hourly_rate.toFixed(2)}/hr</span>}
            {staff.commission_rate != null && (
              <span className="ml-2 text-shield-400">{staff.commission_rate}% commission</span>
            )}
          </p>
          {personnel.skills && personnel.skills.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1">
              {personnel.skills.slice(0, 3).map((cert) => (
                <span
                  key={cert}
                  className="inline-block rounded-md bg-white/5 px-2 py-0.5 text-xs text-zinc-400"
                >
                  {roleLabel(cert)}
                </span>
              ))}
              {personnel.skills.length > 3 && (
                <span className="inline-block rounded-md bg-white/5 px-2 py-0.5 text-xs text-zinc-500">
                  +{personnel.skills.length - 3}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="flex shrink-0 items-center gap-2">
          {showCallButton && personnel.user_id && (
            <CallButton
              userId={personnel.user_id}
              name={personnel.display_name}
              role="personnel"
              variant="icon"
            />
          )}
          {onMessage && (
            <button
              onClick={onMessage}
              className="rounded-lg p-2 text-zinc-400 transition hover:bg-white/5 hover:text-white"
              title="Message"
            >
              <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
              </svg>
            </button>
          )}
          <Link
            href={`/d/agency/staff/${staff.id}`}
            className="rounded-lg p-2 text-zinc-400 transition hover:bg-white/5 hover:text-white"
            title="View details"
          >
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 5l7 7-7 7" />
            </svg>
          </Link>
        </div>
      </div>
    </motion.div>
  );
}

export function StaffStatusBadge({ active }: { active: boolean }) {
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-xs font-medium ${
        active ? "bg-emerald-500/20 text-emerald-400" : "bg-zinc-500/20 text-zinc-400"
      }`}
    >
      {active ? "Active" : "Inactive"}
    </span>
  );
}

// Compact version for lists
export function StaffListItem({ staff, selected, onSelect }: { 
  staff: AgencyStaffWithPersonnel; 
  selected?: boolean;
  onSelect?: () => void;
}) {
  const { personnel } = staff;
  const avatarUrl = (personnel as { avatar_url?: string | null }).avatar_url ?? null;

  return (
    <button
      onClick={onSelect}
      className={`flex w-full items-center gap-3 rounded-lg p-3 text-left transition ${
        selected
          ? "bg-shield-500/20 ring-1 ring-shield-500/50"
          : "hover:bg-white/[0.03]"
      }`}
    >
      <PersonnelAvatar name={personnel.display_name} avatarUrl={avatarUrl} size="sm" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-white">{personnel.display_name}</p>
        <p className="truncate text-xs text-zinc-400">
          {personnel.skills?.slice(0, 2).map(roleLabel).join(", ")}
        </p>
      </div>
      {selected && (
        <svg className="h-5 w-5 shrink-0 text-shield-400" fill="currentColor" viewBox="0 0 20 20">
          <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
        </svg>
      )}
    </button>
  );
}
