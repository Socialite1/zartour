CREATE TABLE public.patron_challenge_sites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  location_id uuid NOT NULL REFERENCES public.locations(id) ON DELETE CASCADE,
  sort_order integer NOT NULL CHECK (sort_order BETWEEN 1 AND 7),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT patron_challenge_sites_location_key UNIQUE (location_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.patron_challenge_sites TO authenticated;
GRANT ALL ON public.patron_challenge_sites TO service_role;
ALTER TABLE public.patron_challenge_sites ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.patron_vendors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_name text NOT NULL,
  category text NOT NULL DEFAULT 'Local business',
  description text,
  qr_code_id text NOT NULL UNIQUE DEFAULT ('vendor_' || replace(gen_random_uuid()::text, '-', '')),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT patron_vendors_name_nonempty CHECK (length(trim(business_name)) > 0)
);
GRANT SELECT, INSERT, UPDATE ON public.patron_vendors TO authenticated;
GRANT ALL ON public.patron_vendors TO service_role;
ALTER TABLE public.patron_vendors ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.patron_vendor_secrets (
  vendor_id uuid PRIMARY KEY REFERENCES public.patron_vendors(id) ON DELETE CASCADE,
  pin_salt text NOT NULL,
  pin_hash text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.patron_vendor_secrets TO service_role;
ALTER TABLE public.patron_vendor_secrets ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.patron_pin_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  vendor_id uuid NOT NULL REFERENCES public.patron_vendors(id) ON DELETE CASCADE,
  attempted_at timestamptz NOT NULL DEFAULT now(),
  succeeded boolean NOT NULL DEFAULT false
);
GRANT ALL ON public.patron_pin_attempts TO service_role;
ALTER TABLE public.patron_pin_attempts ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.patron_vendor_purchases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  vendor_id uuid NOT NULL REFERENCES public.patron_vendors(id),
  verification_method text NOT NULL CHECK (verification_method IN ('pin', 'receipt')),
  receipt_path text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  purchase_date date NOT NULL DEFAULT ((now() AT TIME ZONE 'UTC')::date),
  submitted_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  reviewed_by uuid,
  CONSTRAINT patron_vendor_purchase_proof_check CHECK (
    (verification_method = 'pin' AND receipt_path IS NULL)
    OR (verification_method = 'receipt' AND receipt_path IS NOT NULL)
  ),
  CONSTRAINT patron_vendor_purchase_status_check CHECK (
    (verification_method = 'pin' AND status = 'approved')
    OR (verification_method = 'receipt' AND status IN ('pending', 'approved', 'rejected'))
  ),
  CONSTRAINT patron_vendor_purchases_daily_key UNIQUE (user_id, vendor_id, purchase_date)
);
GRANT SELECT ON public.patron_vendor_purchases TO authenticated;
GRANT ALL ON public.patron_vendor_purchases TO service_role;
ALTER TABLE public.patron_vendor_purchases ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.patron_site_visits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  location_id uuid NOT NULL REFERENCES public.locations(id) ON DELETE CASCADE,
  checkin_id uuid NOT NULL REFERENCES public.checkins(id) ON DELETE CASCADE,
  visited_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT patron_site_visits_user_location_key UNIQUE (user_id, location_id),
  CONSTRAINT patron_site_visits_checkin_key UNIQUE (checkin_id)
);
GRANT SELECT ON public.patron_site_visits TO authenticated;
GRANT ALL ON public.patron_site_visits TO service_role;
ALTER TABLE public.patron_site_visits ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.patron_reward_claims (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE,
  reward_type text NOT NULL CHECK (reward_type IN ('cap', 'shirt', 'bag', 'cup')),
  shirt_size text,
  redemption_code text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'ready' CHECK (status IN ('ready', 'collected')),
  created_at timestamptz NOT NULL DEFAULT now(),
  collected_at timestamptz,
  collected_by uuid,
  CONSTRAINT patron_reward_claims_shirt_size_check CHECK (
    (reward_type = 'shirt' AND shirt_size IN ('S', 'M', 'L', 'XL', 'XXL'))
    OR (reward_type <> 'shirt' AND shirt_size IS NULL)
  )
);
GRANT SELECT ON public.patron_reward_claims TO authenticated;
GRANT ALL ON public.patron_reward_claims TO service_role;
ALTER TABLE public.patron_reward_claims ENABLE ROW LEVEL SECURITY;

CREATE INDEX patron_challenge_sites_location_idx ON public.patron_challenge_sites (location_id);
CREATE UNIQUE INDEX patron_challenge_sites_active_order_idx ON public.patron_challenge_sites (sort_order) WHERE is_active;
CREATE INDEX patron_pin_attempts_user_vendor_time_idx ON public.patron_pin_attempts (user_id, vendor_id, attempted_at DESC);
CREATE INDEX patron_vendor_purchases_user_time_idx ON public.patron_vendor_purchases (user_id, submitted_at DESC);
CREATE INDEX patron_vendor_purchases_vendor_date_idx ON public.patron_vendor_purchases (vendor_id, purchase_date DESC);
CREATE INDEX patron_vendor_purchases_status_idx ON public.patron_vendor_purchases (status, submitted_at DESC);
CREATE INDEX patron_site_visits_user_time_idx ON public.patron_site_visits (user_id, visited_at DESC);
CREATE INDEX patron_site_visits_location_idx ON public.patron_site_visits (location_id);
CREATE INDEX patron_reward_claims_status_idx ON public.patron_reward_claims (status, created_at DESC);

CREATE POLICY patron_challenge_sites_read_active_or_admin ON public.patron_challenge_sites
  FOR SELECT TO authenticated
  USING (is_active OR (select public.has_role((select auth.uid()), 'admin'::public.app_role)));
CREATE POLICY patron_challenge_sites_admin_insert ON public.patron_challenge_sites
  FOR INSERT TO authenticated
  WITH CHECK ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));
CREATE POLICY patron_challenge_sites_admin_update ON public.patron_challenge_sites
  FOR UPDATE TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin'::public.app_role)))
  WITH CHECK ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));
CREATE POLICY patron_challenge_sites_admin_delete ON public.patron_challenge_sites
  FOR DELETE TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));

CREATE POLICY patron_vendors_read_active_or_admin ON public.patron_vendors
  FOR SELECT TO authenticated
  USING (is_active OR (select public.has_role((select auth.uid()), 'admin'::public.app_role)));
CREATE POLICY patron_vendors_admin_insert ON public.patron_vendors
  FOR INSERT TO authenticated
  WITH CHECK ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));
CREATE POLICY patron_vendors_admin_update ON public.patron_vendors
  FOR UPDATE TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin'::public.app_role)))
  WITH CHECK ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));

CREATE POLICY patron_vendor_purchases_owner_or_admin_read ON public.patron_vendor_purchases
  FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()) OR (select public.has_role((select auth.uid()), 'admin'::public.app_role)));
CREATE POLICY patron_site_visits_owner_or_admin_read ON public.patron_site_visits
  FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()) OR (select public.has_role((select auth.uid()), 'admin'::public.app_role)));
CREATE POLICY patron_reward_claims_owner_or_admin_read ON public.patron_reward_claims
  FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()) OR (select public.has_role((select auth.uid()), 'admin'::public.app_role)));

CREATE POLICY patron_receipts_owner_or_admin_read ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'patron-receipts'
    AND (
      (storage.foldername(name))[1] = (select auth.uid())::text
      OR (select public.has_role((select auth.uid()), 'admin'::public.app_role))
    )
  );
CREATE POLICY patron_receipts_owner_upload ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'patron-receipts'
    AND (storage.foldername(name))[1] = (select auth.uid())::text
  );

CREATE OR REPLACE FUNCTION public.enforce_patron_site_limit()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $function$
DECLARE
  v_active_count integer;
BEGIN
  IF NEW.is_active AND (TG_OP = 'INSERT' OR NOT OLD.is_active) THEN
    SELECT count(*) INTO v_active_count
    FROM public.patron_challenge_sites
    WHERE is_active;
    IF v_active_count >= 7 THEN
      RAISE EXCEPTION 'Only seven challenge sites may be active';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.sync_patron_site_visits()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
BEGIN
  INSERT INTO public.patron_site_visits (user_id, location_id, checkin_id, visited_at)
  SELECT NEW.user_id, NEW.location_id, NEW.id, NEW.created_at
  WHERE EXISTS (
    SELECT 1 FROM public.patron_challenge_sites s
    WHERE s.location_id = NEW.location_id AND s.is_active
  )
  ON CONFLICT (user_id, location_id) DO NOTHING;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.backfill_patron_site_visits()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
BEGIN
  IF NEW.is_active THEN
    INSERT INTO public.patron_site_visits (user_id, location_id, checkin_id, visited_at)
    SELECT c.user_id, c.location_id, c.id, c.created_at
    FROM public.checkins c
    WHERE c.location_id = NEW.location_id
    ORDER BY c.created_at
    ON CONFLICT (user_id, location_id) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$function$;

CREATE TRIGGER patron_challenge_sites_limit
  BEFORE INSERT OR UPDATE OF is_active ON public.patron_challenge_sites
  FOR EACH ROW EXECUTE FUNCTION public.enforce_patron_site_limit();
CREATE TRIGGER patron_challenge_sites_backfill
  AFTER INSERT OR UPDATE OF is_active ON public.patron_challenge_sites
  FOR EACH ROW EXECUTE FUNCTION public.backfill_patron_site_visits();
CREATE TRIGGER patron_checkin_visit
  AFTER INSERT ON public.checkins
  FOR EACH ROW EXECUTE FUNCTION public.sync_patron_site_visits();

CREATE OR REPLACE FUNCTION public.configure_patron_challenge_sites(p_location_ids uuid[])
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_ids uuid[] := COALESCE(p_location_ids, ARRAY[]::uuid[]);
  v_count integer;
  v_found integer;
  v_location_id uuid;
  v_order integer := 0;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RETURN jsonb_build_object('error', 'Not authorized');
  END IF;
  SELECT count(DISTINCT value) INTO v_count FROM unnest(v_ids) AS value;
  IF cardinality(v_ids) > 7 OR v_count <> cardinality(v_ids) THEN
    RETURN jsonb_build_object('error', 'Choose no more than seven different locations');
  END IF;
  SELECT count(*) INTO v_found FROM public.locations WHERE id = ANY(v_ids);
  IF v_found <> cardinality(v_ids) THEN
    RETURN jsonb_build_object('error', 'One or more locations were not found');
  END IF;

  UPDATE public.patron_challenge_sites SET is_active = false WHERE is_active;
  FOREACH v_location_id IN ARRAY v_ids LOOP
    v_order := v_order + 1;
    INSERT INTO public.patron_challenge_sites (location_id, sort_order, is_active)
    VALUES (v_location_id, v_order, true)
    ON CONFLICT (location_id) DO UPDATE
      SET sort_order = EXCLUDED.sort_order, is_active = true;
  END LOOP;
  RETURN jsonb_build_object('saved', true, 'sites_configured', cardinality(v_ids), 'ready', cardinality(v_ids) = 7);
END;
$function$;

CREATE OR REPLACE FUNCTION public.set_patron_vendor_pin(p_vendor_id uuid, p_pin text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $function$
DECLARE
  v_salt text;
  v_hash text;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RETURN jsonb_build_object('error', 'Not authorized');
  END IF;
  IF p_pin IS NULL OR p_pin !~ '^[0-9]{4}$' THEN
    RETURN jsonb_build_object('error', 'PIN must contain exactly four digits');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.patron_vendors WHERE id = p_vendor_id) THEN
    RETURN jsonb_build_object('error', 'Vendor not found');
  END IF;
  v_salt := encode(extensions.gen_random_bytes(16), 'hex');
  v_hash := encode(extensions.digest(p_pin || v_salt, 'sha256'), 'hex');
  INSERT INTO public.patron_vendor_secrets (vendor_id, pin_salt, pin_hash, updated_at)
  VALUES (p_vendor_id, v_salt, v_hash, now())
  ON CONFLICT (vendor_id) DO UPDATE
    SET pin_salt = EXCLUDED.pin_salt, pin_hash = EXCLUDED.pin_hash, updated_at = now();
  RETURN jsonb_build_object('success', true);
END;
$function$;

CREATE OR REPLACE FUNCTION public.submit_patron_vendor_purchase(
  p_vendor_qr_code_id text,
  p_method text,
  p_pin text DEFAULT NULL,
  p_receipt_path text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_vendor_id uuid;
  v_pin_salt text;
  v_pin_hash text;
  v_attempt_count integer;
  v_purchase_id uuid;
  v_status text;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('error', 'Not authenticated');
  END IF;
  IF p_method NOT IN ('pin', 'receipt') THEN
    RETURN jsonb_build_object('error', 'Choose PIN or receipt photo');
  END IF;
  SELECT id INTO v_vendor_id FROM public.patron_vendors
  WHERE qr_code_id = p_vendor_qr_code_id AND is_active;
  IF v_vendor_id IS NULL THEN
    RETURN jsonb_build_object('error', 'Vendor QR code is not active');
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.patron_vendor_purchases
    WHERE user_id = v_uid AND vendor_id = v_vendor_id
      AND purchase_date = (now() AT TIME ZONE 'UTC')::date
  ) THEN
    RETURN jsonb_build_object('error', 'This vendor purchase was already submitted today');
  END IF;

  IF p_method = 'pin' THEN
    PERFORM pg_advisory_xact_lock(hashtext(v_uid::text), hashtext(v_vendor_id::text));
    SELECT count(*) INTO v_attempt_count FROM public.patron_pin_attempts
    WHERE user_id = v_uid AND vendor_id = v_vendor_id
      AND attempted_at > now() - interval '15 minutes';
    IF v_attempt_count >= 5 THEN
      RETURN jsonb_build_object('error', 'Too many PIN attempts. Try again in 15 minutes.');
    END IF;
    SELECT pin_salt, pin_hash INTO v_pin_salt, v_pin_hash
    FROM public.patron_vendor_secrets WHERE vendor_id = v_vendor_id;
    IF v_pin_salt IS NULL OR p_pin IS NULL OR p_pin !~ '^[0-9]{4}$'
       OR encode(extensions.digest(p_pin || COALESCE(v_pin_salt, ''), 'sha256'), 'hex') IS DISTINCT FROM v_pin_hash THEN
      INSERT INTO public.patron_pin_attempts (user_id, vendor_id, succeeded)
      VALUES (v_uid, v_vendor_id, false);
      RETURN jsonb_build_object('error', 'PIN could not be verified');
    END IF;
    INSERT INTO public.patron_pin_attempts (user_id, vendor_id, succeeded)
    VALUES (v_uid, v_vendor_id, true);
    v_status := 'approved';
  ELSE
    IF p_receipt_path IS NULL OR p_receipt_path !~ ('^' || v_uid::text || '/[^/]+$') THEN
      RETURN jsonb_build_object('error', 'Upload a receipt photo first');
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM storage.objects
      WHERE bucket_id = 'patron-receipts' AND name = p_receipt_path
    ) THEN
      RETURN jsonb_build_object('error', 'Receipt photo could not be found');
    END IF;
    v_status := 'pending';
  END IF;

  INSERT INTO public.patron_vendor_purchases (
    user_id, vendor_id, verification_method, receipt_path, status
  ) VALUES (
    v_uid, v_vendor_id, p_method,
    CASE WHEN p_method = 'receipt' THEN p_receipt_path ELSE NULL END,
    v_status
  )
  ON CONFLICT (user_id, vendor_id, purchase_date) DO NOTHING
  RETURNING id INTO v_purchase_id;
  IF v_purchase_id IS NULL THEN
    RETURN jsonb_build_object('error', 'This vendor purchase was already submitted today');
  END IF;
  RETURN jsonb_build_object('success', true, 'purchase_id', v_purchase_id, 'status', v_status);
END;
$function$;

CREATE OR REPLACE FUNCTION public.review_patron_vendor_purchase(p_purchase_id uuid, p_decision text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_updated_id uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RETURN jsonb_build_object('error', 'Not authorized');
  END IF;
  IF p_decision NOT IN ('approved', 'rejected') THEN
    RETURN jsonb_build_object('error', 'Invalid review decision');
  END IF;
  UPDATE public.patron_vendor_purchases
  SET status = p_decision, reviewed_at = now(), reviewed_by = auth.uid()
  WHERE id = p_purchase_id AND status = 'pending' AND verification_method = 'receipt'
  RETURNING id INTO v_updated_id;
  IF v_updated_id IS NULL THEN
    RETURN jsonb_build_object('error', 'Pending receipt submission not found');
  END IF;
  RETURN jsonb_build_object('success', true, 'status', p_decision);
END;
$function$;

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
  IF p_reward_type NOT IN ('cap', 'shirt', 'bag', 'cup') THEN
    RETURN jsonb_build_object('error', 'Choose a listed merchandise reward');
  END IF;
  IF p_reward_type = 'shirt' AND p_shirt_size NOT IN ('S', 'M', 'L', 'XL', 'XXL') THEN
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

CREATE OR REPLACE FUNCTION public.redeem_patron_reward(p_redemption_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_claim public.patron_reward_claims%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RETURN jsonb_build_object('error', 'Not authorized');
  END IF;
  UPDATE public.patron_reward_claims
  SET status = 'collected', collected_at = now(), collected_by = auth.uid()
  WHERE redemption_code = lower(trim(p_redemption_code)) AND status = 'ready'
  RETURNING * INTO v_claim;
  IF v_claim.id IS NULL THEN
    SELECT * INTO v_claim FROM public.patron_reward_claims
    WHERE redemption_code = lower(trim(p_redemption_code));
    IF v_claim.id IS NULL THEN
      RETURN jsonb_build_object('error', 'Pickup code not found');
    END IF;
    RETURN jsonb_build_object('error', 'This reward has already been collected');
  END IF;
  RETURN jsonb_build_object('success', true, 'status', v_claim.status, 'reward_type', v_claim.reward_type);
END;
$function$;

REVOKE ALL ON FUNCTION public.configure_patron_challenge_sites(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.configure_patron_challenge_sites(uuid[]) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.set_patron_vendor_pin(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_patron_vendor_pin(uuid, text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.submit_patron_vendor_purchase(text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_patron_vendor_purchase(text, text, text, text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.review_patron_vendor_purchase(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_patron_vendor_purchase(uuid, text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.create_patron_reward_claim(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_patron_reward_claim(text, text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.redeem_patron_reward(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.redeem_patron_reward(text) TO authenticated, service_role;