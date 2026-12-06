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
  SELECT count(DISTINCT u.location_id) INTO v_count FROM unnest(v_ids) AS u(location_id);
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
REVOKE ALL ON FUNCTION public.configure_patron_challenge_sites(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.configure_patron_challenge_sites(uuid[]) TO authenticated, service_role;