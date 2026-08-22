import { redirect } from "next/navigation";

export default function VenueNewRequestRedirect() {
  redirect("/d/venue/bookings/new");
}
