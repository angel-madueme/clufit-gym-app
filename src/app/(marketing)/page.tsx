import type { Metadata } from "next";
import { WelcomePageContent } from "./welcome-page-content";

export const metadata: Metadata = {
  title: {
    absolute: "Clufit | Gym Membership, Answered Anytime",
  },
  description:
    "Get reliable answers from your gym's records, check in, track your visits and renew your membership from your phone.",
};

export default function WelcomePage() {
  return <WelcomePageContent />;
}
