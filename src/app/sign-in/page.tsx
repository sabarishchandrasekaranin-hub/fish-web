import type { Metadata } from "next";
import AuthForm from "@/components/sites/campus-lost-found/AuthForm";

export const metadata: Metadata = {
  title: "Sign In | Fish Web",
  description: "Sign in to Fish Web to check reports, submit ownership claims, and access handover passes.",
};

export default function SignInPage() {
  return <AuthForm mode="sign-in" />;
}
