import type { Metadata } from "next";
import { AuthScreen } from "./screen";

export const metadata: Metadata = {
  title: "Sign in",
  robots: {
    index: false,
    follow: false,
  },
};

export default function AuthPage() {
  return <AuthScreen />;
}
