import { redirect } from "next/navigation";

export default function VenueRequestDetailHoldRedirect() {
  redirect("/d/venue/bookings");
}
