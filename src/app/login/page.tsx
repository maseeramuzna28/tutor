import AuthPageView from "@/components/Auth/AuthPageView";

export const metadata = {
  title: "Sign in — TUTO",
  description: "Sign in to your TUTO Student or Faculty account.",
};

export default function LoginPage() {
  return <AuthPageView mode="login" />;
}
