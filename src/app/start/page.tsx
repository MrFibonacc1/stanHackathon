import { redirect } from "next/navigation";

/** Old entry page: "Get started" always opens the three-way choice (creator, explore, business). */
export default function StartPage() {
  redirect("/onboarding");
}
