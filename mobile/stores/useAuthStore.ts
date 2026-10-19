import { create } from "zustand";
import {
  clearInvalidAuthSession,
  isInvalidRefreshTokenError,
  supabase,
} from "../lib/supabase";

export type AuthUser = {
  id: string;
  email?: string;
} | null;

export type PersonnelRecord = {
  id: string;
  user_id: string;
  display_name: string;
  city?: string;
  postcode?: string | null;
  review_status?: string | null;
  review_notes?: string | null;
} | null;

export type VenueInfo = {
  id: string;
  name: string;
  user_id: string;
  review_status?: string | null;
  review_notes?: string | null;
} | null;

export type AgencyInfo = {
  id: string;
  name: string;
  user_id: string;
  review_status?: string | null;
  review_notes?: string | null;
} | null;

interface AuthState {
  user: AuthUser;
  /** profiles.role — used to keep agency/venue users out of the guard shell. */
  profileRole: string | null;
  personnelId: string | null;
  personnelRecord: PersonnelRecord;
  venueId: string | null;
  venueInfo: VenueInfo;
  agencyId: string | null;
  agencyInfo: AgencyInfo;
  loaded: boolean;
  setUser: (user: AuthUser) => void;
  setPersonnel: (id: string | null, record: PersonnelRecord) => void;
  setVenue: (id: string | null, info: VenueInfo) => void;
  setAgency: (id: string | null, info: AgencyInfo) => void;
  loadAuth: () => Promise<void>;
  clear: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  profileRole: null,
  personnelId: null,
  personnelRecord: null,
  venueId: null,
  venueInfo: null,
  agencyId: null,
  agencyInfo: null,
  loaded: false,

  setUser: (user) => set({ user }),

  setPersonnel: (personnelId, personnelRecord) => set({ personnelId, personnelRecord }),

  setVenue: (venueId, venueInfo) => set({ venueId, venueInfo }),

  setAgency: (agencyId, agencyInfo) => set({ agencyId, agencyInfo }),

  loadAuth: async () => {
    if (!supabase) {
      set({ loaded: true });
      return;
    }
    try {
      const {
        data: { user },
        error,
      } = await supabase.auth.getUser();
      if (error || !user) {
        if (isInvalidRefreshTokenError(error)) {
          await clearInvalidAuthSession();
        }
        set({
          user: null,
          profileRole: null,
          personnelId: null,
          personnelRecord: null,
          venueId: null,
          venueInfo: null,
          agencyId: null,
          agencyInfo: null,
          loaded: true,
        });
        return;
      }
      set({ user: { id: user.id, email: user.email ?? undefined } });

      // Ownership FKs may use auth.uid() or profiles.id — resolve both.
      const { data: profile } = await supabase
        .from("profiles")
        .select("id, role")
        .or(`user_id.eq.${user.id},id.eq.${user.id}`)
        .maybeSingle();
      const ownerIds = [...new Set([user.id, profile?.id].filter(Boolean))] as string[];
      const profileRole =
        typeof profile?.role === "string" ? profile.role : null;

      const [personnelRes, venueRes, agencyRes] = await Promise.all([
        supabase
          .from("personnel")
          .select("id, user_id, display_name, city, postcode, review_status, review_notes")
          .in("user_id", ownerIds)
          .limit(1)
          .maybeSingle(),
        supabase
          .from("venues")
          .select("id, name, user_id, review_status, review_notes")
          .in("user_id", ownerIds)
          .limit(1)
          .maybeSingle(),
        supabase
          .from("agencies")
          .select("id, name, user_id, review_status, review_notes")
          .in("user_id", ownerIds)
          .limit(1)
          .maybeSingle(),
      ]);

      const personnel = personnelRes.data;
      const venue = venueRes.data;
      const agency = agencyRes.data;

      set({
        profileRole,
        personnelId: personnel?.id ?? null,
        personnelRecord: personnel
          ? {
              id: personnel.id,
              user_id: personnel.user_id,
              display_name: personnel.display_name ?? "Staff",
              city: personnel.city,
              postcode: personnel.postcode,
              review_status: personnel.review_status ?? "pending",
              review_notes: personnel.review_notes ?? null,
            }
          : null,
        venueId: venue?.id ?? null,
        venueInfo: venue
          ? {
              id: venue.id,
              name: venue.name,
              user_id: venue.user_id,
              review_status: venue.review_status ?? "pending",
              review_notes: venue.review_notes ?? null,
            }
          : null,
        agencyId: agency?.id ?? null,
        agencyInfo: agency
          ? {
              id: agency.id,
              name: agency.name ?? "Agency",
              user_id: agency.user_id,
              review_status: agency.review_status ?? "pending",
              review_notes: agency.review_notes ?? null,
            }
          : null,
        loaded: true,
      });
    } catch (e) {
      if (isInvalidRefreshTokenError(e)) {
        await clearInvalidAuthSession();
      }
      set({
        user: null,
        profileRole: null,
        personnelId: null,
        personnelRecord: null,
        venueId: null,
        venueInfo: null,
        agencyId: null,
        agencyInfo: null,
        loaded: true,
      });
    }
  },

  clear: () =>
    set({
      user: null,
      profileRole: null,
      personnelId: null,
      personnelRecord: null,
      venueId: null,
      venueInfo: null,
      agencyId: null,
      agencyInfo: null,
      loaded: true,
    }),
}));
