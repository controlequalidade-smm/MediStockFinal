-- Post-enum migration: update legacy roles and signup default

-- Migrate legacy role to the new explicit role
UPDATE public.user_roles
SET role = 'department_technician'
WHERE role = 'user';

-- Ensure new users are created with the explicit department role
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    INSERT INTO public.profiles (user_id, full_name)
    VALUES (NEW.id, NEW.raw_user_meta_data->>'full_name');
    
    INSERT INTO public.user_roles (user_id, role)
    VALUES (NEW.id, 'department_technician');
    
    RETURN NEW;
END;
$$;
