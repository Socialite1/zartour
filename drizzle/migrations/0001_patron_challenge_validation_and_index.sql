CREATE INDEX patron_pin_attempts_vendor_idx ON public.patron_pin_attempts (vendor_id);
ALTER TABLE public.patron_reward_claims
  ADD CONSTRAINT patron_reward_claims_shirt_size_required_check
  CHECK (
    (reward_type = 'shirt' AND shirt_size IS NOT NULL AND shirt_size IN ('S', 'M', 'L', 'XL', 'XXL'))
    OR (reward_type <> 'shirt' AND shirt_size IS NULL)
  );
CREATE OR REPLACE FUNCTION public.create_patron_reward_claim(p_reward_type text, p_shirt_size text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_active_sites integer;
  v_visited_sites integer;
  v_approved_vendors integer;
  v_claim public.patron_reward_claims%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('error', 'Not authenticated');
  END IF;
  IF p_reward_type IS NULL OR p_reward_type NOT IN ('cap', 'shirt', 'bag', 'cup') THEN
    RETURN jsonb_build_object('error', 'Choose a listed merchandise reward');
  END IF;
  IF p_reward_type = 'shirt' AND (p_shirt_size IS NULL OR p_shirt_size NOT IN ('S', 'M', 'L', 'XL', 'XXL')) THEN
    RETURN jsonb_build_object('error', 'Choose a shirt size');
  ELSIF p_reward_type <> 'shirt' AND p_shirt_size IS NOT NULL THEN
    RETURN jsonb_build_object('error', 'Only shirts use a size');
  END IF;
  SELECT count(*) INTO v_active_sites FROM public.patron_challenge_sites WHERE is_active;
  SELECT count(DISTINCT v.location_id) INTO v_visited_sites
  FROM public.patron_site_visits v
  JOIN public.patron_challenge_sites s ON s.location_id = v.location_id AND s.is_active
  WHERE v.user_id = v_uid;
  SELECT count(DISTINCT vendor_id) INTO v_approved_vendors
  FROM public.patron_vendor_purchases
  WHERE user_id = v_uid AND status = 'approved';
  IF v_active_sites <> 7 OR v_visited_sites < 7 OR v_approved_vendors < 7 THEN
    RETURN jsonb_build_object(
      'error', 'Complete all seven site visits and seven verified vendor purchases first',
      'sites_required', 7, 'sites_completed', v_visited_sites,
      'purchases_required', 7, 'purchases_completed', v_approved_vendors
    );
  END IF;

  INSERT INTO public.patron_reward_claims (user_id, reward_type, shirt_size, redemption_code)
  VALUES (v_uid, p_reward_type, p_shirt_size, lower(encode(extensions.gen_random_bytes(6), 'hex')))
  ON CONFLICT (user_id) DO NOTHING
  RETURNING * INTO v_claim;
  IF v_claim.id IS NULL THEN
    SELECT * INTO v_claim FROM public.patron_reward_claims WHERE user_id = v_uid;
  END IF;
  RETURN jsonb_build_object(
    'success', true,
    'claim_id', v_claim.id,
    'reward_type', v_claim.reward_type,
    'shirt_size', v_claim.shirt_size,
    'redemption_code', v_claim.redemption_code,
    'status', v_claim.status
  );
END;
$function$;