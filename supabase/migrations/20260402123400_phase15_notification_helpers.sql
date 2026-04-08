-- ============================================================================
-- Phase 15 (slice 2): notification helper functions only
-- Scope: helpers only; no RLS/policy/trigger/cron/frontend changes
-- Idempotent and additive
-- ============================================================================

DROP FUNCTION IF EXISTS public.notify_batch_expired(uuid, uuid, text, uuid, numeric);
DROP FUNCTION IF EXISTS public.notify_batch_expiring(uuid, uuid, text, uuid, integer, numeric);
DROP FUNCTION IF EXISTS public.notify_low_stock(uuid, uuid, text, numeric, numeric);
DROP FUNCTION IF EXISTS public.resolve_notifications_for_entity(text, uuid, text);
DROP FUNCTION IF EXISTS public.notify_upsert(text, text, text, text, text, text, uuid, uuid, uuid, text[], text, jsonb);

CREATE OR REPLACE FUNCTION public.notify_upsert(
  _type text,
  _title text,
  _message text,
  _link text DEFAULT NULL,
  _priority text DEFAULT 'medium',
  _entity_type text DEFAULT NULL,
  _entity_id uuid DEFAULT NULL,
  _user_id uuid DEFAULT NULL,
  _target_department_id uuid DEFAULT NULL,
  _target_roles text[] DEFAULT NULL,
  _fingerprint text DEFAULT NULL,
  _metadata jsonb DEFAULT NULL
)
RETURNS public.notifications
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_notification public.notifications;
  v_actor uuid;
  v_has_updated_at boolean;
BEGIN
  v_actor := auth.uid();

  IF _type IS NULL OR btrim(_type) = '' THEN
    RAISE EXCEPTION 'Notification type is required';
  END IF;
  IF _title IS NULL OR btrim(_title) = '' THEN
    RAISE EXCEPTION 'Notification title is required';
  END IF;
  IF _message IS NULL OR btrim(_message) = '' THEN
    RAISE EXCEPTION 'Notification message is required';
  END IF;

  IF _fingerprint IS NOT NULL AND btrim(_fingerprint) <> '' THEN
    SELECT n.*
    INTO v_notification
    FROM public.notifications n
    WHERE n.fingerprint = _fingerprint
      AND n.resolved_at IS NULL
    ORDER BY n.created_at DESC
    LIMIT 1;
  END IF;

  IF v_notification.id IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1
      FROM information_schema.columns c
      WHERE c.table_schema = 'public'
        AND c.table_name = 'notifications'
        AND c.column_name = 'updated_at'
    )
    INTO v_has_updated_at;

    IF v_has_updated_at THEN
      EXECUTE
        'UPDATE public.notifications
           SET title = $1,
               message = $2,
               link = $3,
               priority = $4,
               metadata = $5,
               entity_type = COALESCE($6, entity_type),
               entity_id = COALESCE($7, entity_id),
               user_id = COALESCE($8, user_id),
               target_department_id = COALESCE($9, target_department_id),
               target_roles = COALESCE($10, target_roles),
               fingerprint = COALESCE($11, fingerprint),
               resolved_at = NULL,
               updated_at = now()
         WHERE id = $12
         RETURNING *'
      INTO v_notification
      USING
        _title,
        _message,
        _link,
        COALESCE(NULLIF(btrim(_priority), ''), 'medium'),
        _metadata,
        _entity_type,
        _entity_id,
        _user_id,
        _target_department_id,
        _target_roles,
        _fingerprint,
        v_notification.id;
    ELSE
      UPDATE public.notifications
      SET
        title = _title,
        message = _message,
        link = _link,
        priority = COALESCE(NULLIF(btrim(_priority), ''), 'medium'),
        metadata = _metadata,
        entity_type = COALESCE(_entity_type, entity_type),
        entity_id = COALESCE(_entity_id, entity_id),
        user_id = COALESCE(_user_id, user_id),
        target_department_id = COALESCE(_target_department_id, target_department_id),
        target_roles = COALESCE(_target_roles, target_roles),
        fingerprint = COALESCE(_fingerprint, fingerprint),
        resolved_at = NULL
      WHERE id = v_notification.id
      RETURNING * INTO v_notification;
    END IF;

    RETURN v_notification;
  END IF;

  INSERT INTO public.notifications (
    type,
    title,
    message,
    link,
    read,
    target_roles,
    target_department_id,
    user_id,
    created_by,
    entity_type,
    entity_id,
    priority,
    resolved_at,
    metadata,
    fingerprint
  )
  VALUES (
    _type,
    _title,
    _message,
    _link,
    false,
    _target_roles,
    _target_department_id,
    _user_id,
    v_actor,
    _entity_type,
    _entity_id,
    COALESCE(NULLIF(btrim(_priority), ''), 'medium'),
    NULL,
    _metadata,
    _fingerprint
  )
  RETURNING * INTO v_notification;

  RETURN v_notification;
END;
$$;

CREATE OR REPLACE FUNCTION public.resolve_notifications_for_entity(
  _entity_type text,
  _entity_id uuid,
  _fingerprint_prefix text DEFAULT NULL
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_affected integer := 0;
BEGIN
  IF _entity_type IS NULL OR btrim(_entity_type) = '' THEN
    RAISE EXCEPTION 'Entity type is required';
  END IF;
  IF _entity_id IS NULL THEN
    RAISE EXCEPTION 'Entity id is required';
  END IF;

  UPDATE public.notifications n
  SET resolved_at = now()
  WHERE n.entity_type = _entity_type
    AND n.entity_id = _entity_id
    AND n.resolved_at IS NULL
    AND (
      _fingerprint_prefix IS NULL
      OR n.fingerprint LIKE (_fingerprint_prefix || '%')
    );

  GET DIAGNOSTICS v_affected = ROW_COUNT;
  RETURN v_affected;
END;
$$;

CREATE OR REPLACE FUNCTION public.notify_low_stock(
  _product_id uuid,
  _department_id uuid,
  _product_name text,
  _current_quantity numeric,
  _min_stock numeric
)
RETURNS public.notifications
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_type text;
  v_priority text;
  v_title text;
  v_message text;
  v_fingerprint text;
BEGIN
  IF _product_id IS NULL THEN
    RAISE EXCEPTION 'Product id is required';
  END IF;
  IF _department_id IS NULL THEN
    RAISE EXCEPTION 'Department id is required';
  END IF;

  v_type := CASE WHEN COALESCE(_current_quantity, 0) = 0 THEN 'alert' ELSE 'warning' END;
  v_priority := CASE WHEN COALESCE(_current_quantity, 0) = 0 THEN 'high' ELSE 'medium' END;
  v_title := format('Stock baixo: %s', COALESCE(NULLIF(btrim(_product_name), ''), 'Produto'));
  v_message := format(
    'Quantidade atual: %s. Stock mínimo: %s.',
    COALESCE(_current_quantity, 0),
    COALESCE(_min_stock, 0)
  );
  v_fingerprint := 'low_stock:' || _product_id::text || ':' || _department_id::text;

  RETURN public.notify_upsert(
    v_type,
    v_title,
    v_message,
    NULL,
    v_priority,
    'product',
    _product_id,
    NULL,
    _department_id,
    NULL,
    v_fingerprint,
    jsonb_build_object(
      'subtype', 'low_stock',
      'current_quantity', _current_quantity,
      'min_stock', _min_stock
    )
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.notify_batch_expiring(
  _batch_id uuid,
  _product_id uuid,
  _product_name text,
  _department_id uuid,
  _days_until_expiry integer,
  _current_quantity numeric
)
RETURNS public.notifications
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_title text;
  v_message text;
  v_fingerprint text;
BEGIN
  IF _batch_id IS NULL THEN
    RAISE EXCEPTION 'Batch id is required';
  END IF;

  v_title := format('Lote a expirar: %s', COALESCE(NULLIF(btrim(_product_name), ''), 'Produto'));
  v_message := format(
    'Lote %s expira em %s dia(s). Quantidade atual: %s.',
    _batch_id::text,
    COALESCE(_days_until_expiry, 0),
    COALESCE(_current_quantity, 0)
  );
  v_fingerprint := 'expiring_batch:' || _batch_id::text;

  RETURN public.notify_upsert(
    'warning',
    v_title,
    v_message,
    NULL,
    'medium',
    'batch',
    _batch_id,
    NULL,
    _department_id,
    NULL,
    v_fingerprint,
    jsonb_build_object(
      'subtype', 'expiring_batch',
      'product_id', _product_id,
      'days_until_expiry', _days_until_expiry,
      'current_quantity', _current_quantity
    )
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.notify_batch_expired(
  _batch_id uuid,
  _product_id uuid,
  _product_name text,
  _department_id uuid,
  _current_quantity numeric
)
RETURNS public.notifications
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_priority text;
  v_title text;
  v_message text;
  v_fingerprint text;
BEGIN
  IF _batch_id IS NULL THEN
    RAISE EXCEPTION 'Batch id is required';
  END IF;

  v_priority := CASE WHEN COALESCE(_current_quantity, 0) > 0 THEN 'critical' ELSE 'high' END;
  v_title := format('Lote expirado: %s', COALESCE(NULLIF(btrim(_product_name), ''), 'Produto'));
  v_message := format(
    'Lote %s está expirado. Quantidade atual: %s.',
    _batch_id::text,
    COALESCE(_current_quantity, 0)
  );
  v_fingerprint := 'expired_batch:' || _batch_id::text;

  RETURN public.notify_upsert(
    'alert',
    v_title,
    v_message,
    NULL,
    v_priority,
    'batch',
    _batch_id,
    NULL,
    _department_id,
    NULL,
    v_fingerprint,
    jsonb_build_object(
      'subtype', 'expired_batch',
      'product_id', _product_id,
      'current_quantity', _current_quantity
    )
  );
END;
$$;
