import { supabase } from "../lib/supabase";
import type { UserProfile } from "../types/domain";

export async function getMyProfile(): Promise<UserProfile> {
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError) throw userError;
  const user = userData.user;
  if (!user) throw new Error("You must be signed in to view your profile.");

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select(
      "display_name, default_region_code, default_currency, discord_webhook_url, telegram_bot_token, telegram_chat_id, webhook_alerts_enabled, weekly_digest_enabled, last_digest_sent_at",
    )
    .eq("id", user.id)
    .maybeSingle();
  if (profileError) throw profileError;

  return {
    id: user.id,
    email: user.email || "",
    displayName: String(profile?.display_name ?? user.user_metadata?.display_name ?? ""),
    regionCode: String(profile?.default_region_code || "IN"),
    currency: String(profile?.default_currency || "INR"),
    discordWebhookUrl: String(profile?.discord_webhook_url || ""),
    telegramBotToken: String(profile?.telegram_bot_token || ""),
    telegramChatId: String(profile?.telegram_chat_id || ""),
    webhookAlertsEnabled: Boolean(profile?.webhook_alerts_enabled),
    weeklyDigestEnabled: Boolean(profile?.weekly_digest_enabled),
    lastDigestSentAt: profile?.last_digest_sent_at ? String(profile.last_digest_sent_at) : null,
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

export async function updateMyWebhookSettings({
  discordWebhookUrl,
  telegramBotToken,
  telegramChatId,
  webhookAlertsEnabled,
}: {
  discordWebhookUrl: string;
  telegramBotToken: string;
  telegramChatId: string;
  webhookAlertsEnabled: boolean;
}): Promise<void> {
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError) throw userError;
  const user = userData.user;
  if (!user) throw new Error("You must be signed in to update webhook settings.");

  const cleanDiscord = discordWebhookUrl.trim();
  const cleanToken = telegramBotToken.trim();
  const cleanChatId = telegramChatId.trim();

  if (
    cleanDiscord &&
    !/^https:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/api\/webhooks\/[0-9]+\/[A-Za-z0-9_-]+/i.test(cleanDiscord)
  ) {
    throw new Error("Discord webhook URL must start with https://discord.com/api/webhooks/");
  }
  if ((cleanToken && !cleanChatId) || (!cleanToken && cleanChatId)) {
    throw new Error("Enter both your Telegram bot token and chat ID, or leave both blank.");
  }

  const { error } = await supabase
    .from("profiles")
    .update({
      discord_webhook_url: cleanDiscord || null,
      telegram_bot_token: cleanToken || null,
      telegram_chat_id: cleanChatId || null,
      webhook_alerts_enabled: webhookAlertsEnabled,
      updated_at: new Date().toISOString(),
    })
    .eq("id", user.id);
  if (error) throw error;
}

export async function sendTestWebhook({
  discordWebhookUrl,
  telegramBotToken,
  telegramChatId,
}: {
  discordWebhookUrl: string;
  telegramBotToken: string;
  telegramChatId: string;
}): Promise<{ sent: string[]; errors: string[] }> {
  const res = await fetch("/api/region?action=test-webhook", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      discordWebhookUrl: discordWebhookUrl.trim(),
      telegramBotToken: telegramBotToken.trim(),
      telegramChatId: telegramChatId.trim(),
    }),
  });
  const payload = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    sent?: string[];
    errors?: string[];
    error?: string;
  };
  if (!res.ok) {
    throw new Error(payload.error || "Test webhook failed.");
  }
  return { sent: payload.sent || [], errors: payload.errors || [] };
}

export async function updateMyDigestPreference(enabled: boolean): Promise<void> {
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError) throw userError;
  const user = userData.user;
  if (!user) throw new Error("You must be signed in to update digest settings.");

  const { error } = await supabase
    .from("profiles")
    .update({
      weekly_digest_enabled: enabled,
      updated_at: new Date().toISOString(),
    })
    .eq("id", user.id);
  if (error) throw error;
}
