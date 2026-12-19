import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthPage } from "@/components/layout";
import { Spinner } from "@/components/ui";
import RegisterForm from "./_components/RegisterForm";

export const metadata: Metadata = {
  title: "Register",
  description:
    "Create your SparesX account to list spare parts, request parts, and connect with verified technicians.",
  alternates: {
    canonical: "/register",
  },
  robots: {
    index: false,
    follow: true,
  },
};

export default function RegisterPage() {
  return (
    <AuthPage className="items-start">
      <Suspense
        fallback={
          <div className="flex justify-center py-12">
            <Spinner size="lg" className="text-[var(--brand)]" />
          </div>
        }
      >
        <RegisterForm />
      </Suspense>
    </AuthPage>
  );
}
