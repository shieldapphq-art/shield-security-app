/**
 * Shared layout + surface components for venue mobile screens.
 *
 * Venue and agency shells use the same flat operational design language, so
 * rather than duplicate ~700 lines of styling we re-export the agency chrome
 * primitives under Venue-prefixed names. Venue screens import from here, which
 * keeps their import surface self-describing and lets the two shells diverge
 * later without a churny rename.
 */

export {
  AGENCY_TAB_BAR_SPACE as VENUE_TAB_BAR_SPACE,
  AgencyStackShell as VenueStackShell,
  AgencyStackHeader as VenueStackHeader,
  AgencySegmentTabs as VenueSegmentTabs,
  AgencyScreenHeader as VenueScreenHeader,
  AgencyPrimaryButton as VenuePrimaryButton,
  AgencySectionTitle as VenueSectionTitle,
  AgencyGroupLabel as VenueGroupLabel,
  AgencySurface as VenueSurface,
  AgencyStatTile as VenueStatTile,
  AgencyQuickAction as VenueQuickAction,
  AgencySearchField as VenueSearchField,
  AgencyFilterPills as VenueFilterPills,
  AgencyMenuGroup as VenueMenuGroup,
  AgencyMenuItem as VenueMenuItem,
  AgencyEmptyState as VenueEmptyState,
  AgencyCountBadge as VenueCountBadge,
} from "../agency/AgencyChrome";
