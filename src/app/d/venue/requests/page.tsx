import { redirect } from "next/navigation";

export default function VenueRequestsRedirect() {
  redirect("/d/venue/bookings");
}
