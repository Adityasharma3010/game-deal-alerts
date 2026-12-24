-- Add shareable read-only link columns to public.wishlists
ALTER TABLE public.wishlists
  ADD COLUMN IF NOT EXISTS share_token text UNIQUE,
  ADD COLUMN IF NOT EXISTS is_public boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_wishlists_public_share_token
  ON public.wishlists (share_token)
  WHERE is_public = true AND share_token IS NOT NULL;

-- Read-only SECURITY DEFINER RPC that exposes ONLY public wishlist metadata,
-- game catalog info, and latest store prices. Never exposes email, rules, or secrets.
CREATE OR REPLACE FUNCTION public.get_shared_wishlist(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_wishlist record;
  v_games jsonb;
BEGIN
  IF p_token IS NULL OR btrim(p_token) = '' THEN
    RETURN NULL;
  END IF;

  SELECT
    w.id,
    w.name,
    w.color,
    w.created_at,
    coalesce(nullif(btrim(p.display_name), ''), 'GamePulse Collector') AS owner_name
  INTO v_wishlist
  FROM public.wishlists w
  LEFT JOIN public.profiles p ON p.id = w.user_id
  WHERE w.share_token = btrim(p_token)
    AND w.is_public = true
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT coalesce(jsonb_agg(item ORDER BY item->>'created_at' DESC), '[]'::jsonb)
  INTO v_games
  FROM (
    SELECT jsonb_build_object(
      'id', tg.id,
      'title', gc.title,
      'edition', tg.edition,
      'cover_image_url', gc.cover_image_url,
      'steam_app_id', gc.steam_app_id,
      'created_at', tg.created_at,
      'stores', coalesce((
        SELECT jsonb_agg(
          jsonb_build_object(
            'store', sp.store,
            'product_url', sp.product_url,
            'currency', coalesce(ph.currency, sp.currency),
            'price', ph.price,
            'original_price', ph.original_price,
            'discount_percent', coalesce(ph.discount_percent, 0)
          )
          ORDER BY sp.store
        )
        FROM (
          SELECT DISTINCT ON (sp_inner.store)
            sp_inner.id,
            sp_inner.store,
            sp_inner.product_url,
            sp_inner.currency
          FROM public.store_products sp_inner
          WHERE sp_inner.game_id = tg.game_id
            AND sp_inner.region_code = tg.gmg_region_code
            AND (
              (tg.steam_package_id IS NOT NULL AND sp_inner.steam_package_id = tg.steam_package_id)
              OR (tg.steam_package_id IS NULL AND lower(coalesce(sp_inner.edition, '')) = lower(coalesce(tg.edition, '')))
              OR sp_inner.store <> 'steam'
            )
          ORDER BY sp_inner.store, sp_inner.last_checked_at DESC NULLS LAST, sp_inner.created_at DESC
        ) sp
        LEFT JOIN LATERAL (
          SELECT ph_inner.price, ph_inner.original_price, ph_inner.discount_percent, ph_inner.currency
          FROM public.price_history ph_inner
          WHERE ph_inner.store_product_id = sp.id
          ORDER BY ph_inner.recorded_at DESC
          LIMIT 1
        ) ph ON true
      ), '[]'::jsonb)
    ) AS item
    FROM public.tracked_games tg
    INNER JOIN public.game_catalog gc ON gc.id = tg.game_id
    WHERE tg.wishlist_id = v_wishlist.id
  ) sub;

  RETURN jsonb_build_object(
    'id', v_wishlist.id,
    'name', v_wishlist.name,
    'color', v_wishlist.color,
    'owner_name', v_wishlist.owner_name,
    'created_at', v_wishlist.created_at,
    'games', v_games
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_shared_wishlist(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_shared_wishlist(text) TO anon, authenticated;
