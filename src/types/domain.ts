export type StoreId = "steam" | "epic" | "xbox" | "ps";
export type LegacyStoreId = StoreId | "both" | "gmg";

export type AlertType =
  | "target_price"
  | "minimum_discount"
  | "smaller_deal"
  | "first_listing";

export interface RegionInfo {
  code: string;
  name: string;
  currency: string;
}

export interface AlertRuleInput {
  type: AlertType;
  targetPrice?: number | string | null;
  minimumDiscount?: number | string | null;
}

export interface TrackedAlertRule {
  id: string;
  store: LegacyStoreId;
  type: AlertType;
  targetPrice: number | null;
  minimumDiscount: number | null;
  currency: string | null;
  enabled: boolean;
  notifyOnFirstListing: boolean;
}

export type RulesByStore = Partial<Record<StoreId, AlertRuleInput[]>>;

export interface StoreUrls {
  steam: string;
  epic: string;
  xbox: string;
  ps: string;
}

export interface TrackedGame {
  id: string;
  gameId: string;
  title: string;
  edition: string;
  steamPackageId: number | null;
  gmgRegionCode: string;
  wishlistId: string | null;
  coverImageUrl: string | null;
  steamAppId: number | null;
  createdAt: string;
  updatedAt: string;
  storeUrls: StoreUrls;
  rules: TrackedAlertRule[];
}

export interface WishlistColorMeta {
  id: string;
  label: string;
  dot: string;
  ring: string;
}

export interface Wishlist {
  id: string;
  name: string;
  color: string;
  created_at: string;
  share_token?: string | null;
  is_public?: boolean;
}

export interface SharedWishlistStorePrice {
  store: StoreId | string;
  product_url: string | null;
  currency: string;
  price: number | null;
  original_price: number | null;
  discount_percent: number;
}

export interface SharedWishlistGame {
  id: string;
  title: string;
  edition: string;
  cover_image_url: string | null;
  steam_app_id: number | null;
  created_at: string;
  stores: SharedWishlistStorePrice[];
}

export interface SharedWishlistPayload {
  id: string;
  name: string;
  color: string;
  owner_name: string;
  created_at: string;
  games: SharedWishlistGame[];
}

export interface CommunityDealRow {
  id: string;
  user_id: string;
  title: string;
  store: StoreId | "other" | string;
  region_code: string;
  currency: string;
  price: number;
  original_price: number | null;
  discount_percent: number;
  deal_url: string;
  note: string | null;
  created_at: string;
}

export interface CommunityDeal extends CommunityDealRow {
  voteCount: number;
  hasVoted: boolean;
  isOwner: boolean;
}

export interface UserProfile {
  id: string;
  email: string;
  displayName: string;
  regionCode: string;
  currency: string;
  discordWebhookUrl?: string;
  telegramBotToken?: string;
  telegramChatId?: string;
  webhookAlertsEnabled?: boolean;
  weeklyDigestEnabled?: boolean;
  lastDigestSentAt?: string | null;
}
