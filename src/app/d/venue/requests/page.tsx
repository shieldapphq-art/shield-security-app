import { redirect } from "next/navigation";

/** Agency RFP is on hold for venues+guards GTM. Keep the route so old links don't 404. */
export default function VenueRequestsHoldRedirect() {
  redirect("/d/venue/bookings");
}
