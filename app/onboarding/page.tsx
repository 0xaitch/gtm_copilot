import type { Metadata } from "next";
import { Onboarding } from "./onboarding-form";

export const metadata: Metadata = {
  title: "Set up your firm · Security GTM Copilot",
  description: "Tell us about your security firm so every analysis is tailored to what you sell.",
};

export default function OnboardingPage() {
  return <Onboarding />;
}
