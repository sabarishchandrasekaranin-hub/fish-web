import AuthForm from "@/components/sites/campus-lost-found/AuthForm";

export const metadata = {
  title: "Join Campus | Campus Lost & Found",
  description: "Register for Campus Lost & Found with DPDP notice consent to file lost or found reports and track claims.",
};

export default function SignupPage() {
  return <AuthForm mode="signup" />;
}
