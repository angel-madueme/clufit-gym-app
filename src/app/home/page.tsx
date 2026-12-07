import type { Metadata } from "next";
import { HomeScreen, type HomeStatusData } from "./home-screen";

export const metadata: Metadata = {
  title: "Home",
};

const SAMPLE_HOME_STATUS: HomeStatusData = {
  state: "success",
  tier: "Basic",
  expiryDateIso: "2026-01-15",
  daysTrainedThisMonth: 12,
  suggestedQuestions: [
    {
      id: "days-trained-this-month",
      text: "Days I trained this month",
      intent: "PRIVATE_ATTENDANCE",
    },
  ],
};

export default function HomePage() {
  return <HomeScreen data={SAMPLE_HOME_STATUS} />;
}
