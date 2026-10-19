import { redirect } from "next/navigation";

export default function VenueNewRequestHoldRedirect() {
  redirect("/d/venue/bookings/new");
}
