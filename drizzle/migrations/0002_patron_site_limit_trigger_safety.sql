CREATE OR REPLACE FUNCTION public.enforce_patron_site_limit()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $function$
DECLARE
  v_active_count integer;
BEGIN
  IF NEW.is_active THEN
    IF TG_OP = 'INSERT' OR (TG_OP = 'UPDATE' AND NOT OLD.is_active) THEN
      SELECT count(*) INTO v_active_count
      FROM public.patron_challenge_sites
      WHERE is_active;
      IF v_active_count >= 7 THEN
        RAISE EXCEPTION 'Only seven challenge sites may be active';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;