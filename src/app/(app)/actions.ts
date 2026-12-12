"use server";

import { redirect } from "next/navigation";
import { signOutCurrent } from "@/lib/auth/server";

export async function logout() {
  await signOutCurrent();
  redirect("/login");
}
