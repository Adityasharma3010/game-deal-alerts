import { supabase } from "../lib/supabase";
import type { UserProfile } from "../types/domain";

export async function getMyProfile(): Promise<UserProfile> {
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError) throw userError;
  const user = userData.user;
  if (!user) throw new Error("You must be signed in to view your profile.");

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("display_name, default_region_code, default_currency")
    .eq("id", user.id)
    .maybeSingle();
  if (profileError) throw profileError;

  return {
    id: user.id,
    email: user.email || "",
    displayName: String(profile?.display_name ?? user.user_metadata?.display_name ?? ""),
    regionCode: String(profile?.default_region_code || "IN"),
    currency: String(profile?.default_currency || "INR"),
  };
}

export async function updateMyProfile({
  displayName,
  email,
}: {
  displayName: string;
  email: string;
}): Promise<{ displayName: string; email: string; emailChanged: boolean }> {
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError) throw userError;
  const user = userData.user;
  if (!user) throw new Error("You must be signed in to update your profile.");

  const cleanName = String(displayName ?? "").trim();
  const cleanEmail = String(email ?? "").trim();
  if (!cleanName) throw new Error("Display name cannot be empty.");
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error("Enter a valid email address.");
  }

  const { error: profileError } = await supabase
    .from("profiles")
    .update({ display_name: cleanName, updated_at: new Date().toISOString() })
    .eq("id", user.id);
  if (profileError) throw profileError;

  const authUpdates: { data: { display_name: string }; email?: string } = {
    data: { display_name: cleanName },
  };
  const emailChanged = cleanEmail.toLowerCase() !== String(user.email || "").toLowerCase();
  if (emailChanged) {
    authUpdates.email = cleanEmail;
  }

  const { error: authError } = await supabase.auth.updateUser(authUpdates);
  if (authError) throw authError;

  return { displayName: cleanName, email: cleanEmail, emailChanged };
}

export async function updateMyPassword({
  newPassword,
  confirmPassword,
}: {
  newPassword: string;
  confirmPassword: string;
}): Promise<void> {
  const password = String(newPassword ?? "");
  const confirm = String(confirmPassword ?? "");
  if (password.length < 8) {
    throw new Error("New password must be at least 8 characters long.");
  }
  if (password !== confirm) {
    throw new Error("Passwords do not match.");
  }

  const { error } = await supabase.auth.updateUser({ password });
  if (error) throw error;
}
