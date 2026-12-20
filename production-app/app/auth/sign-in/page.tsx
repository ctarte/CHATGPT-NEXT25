import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import SignInForm from "./sign-in-form";
import ForgotPasswordForm from "./forgot-password-form";
import { Chrome } from "../../components/SiteChrome";

export default async function SignIn({searchParams}:{searchParams:Promise<{returnTo?:string}>}) {
  const destination=(await searchParams).returnTo==="pricing"?"/pricing":"/dashboard";
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (user) redirect(destination);

  return (
    <Chrome><main className="cardpage">
      <section className="signin-card">
        <p className="eyebrow">CUSTOMER ACCESS</p>
        <h1>Welcome back to Discovered by Design™.</h1>
        <p className="lead">
          {destination==="/pricing"?"Sign in to return to your purchase options and complete secure checkout.":"Sign in to continue your private discovery and Blueprint experience."}
        </p>
        <SignInForm destination={destination} />
        <ForgotPasswordForm />
      </section>
    </main></Chrome>
  );
}
