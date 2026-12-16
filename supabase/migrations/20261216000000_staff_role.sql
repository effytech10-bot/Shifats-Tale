-- =============================================================================
-- Staff accounts (STAFF role)
-- =============================================================================
-- The main teacher account (role TEACHER) can create staff logins from
-- /teacher/staff. Staff work inside the teacher area but cannot open or change
-- Overview, Manage Students, Manage Batches, Payment Ledger or Finance
-- Management. The app hides and blocks those pages; this migration adds the
-- same limits in the database so they also hold for direct API calls.
--
-- Safe to run more than once. Every role check below compares role::text, so
-- the whole file also works when it runs as one transaction together with the
-- ALTER TYPE ... ADD VALUE line.
-- =============================================================================

-- 1. New role value ----------------------------------------------------------
ALTER TYPE public.user_role ADD VALUE IF NOT EXISTS 'STAFF';

-- 2. Role helpers ------------------------------------------------------------
-- Main teacher only.
CREATE OR REPLACE FUNCTION public.is_main_teacher()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE auth_user_id = auth.uid()
      AND role::text = 'TEACHER'
      AND account_status::text = 'ACTIVE'
  );
$$;

-- Active staff member.
CREATE OR REPLACE FUNCTION public.is_active_staff()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE auth_user_id = auth.uid()
      AND role::text = 'STAFF'
      AND account_status::text = 'ACTIVE'
  );
$$;

-- Teacher area access: the main teacher and active staff. Every existing RLS
-- policy that uses is_active_teacher() now lets staff in too; the restrictive
-- policies in step 4 take the money and people tables back out of reach.
CREATE OR REPLACE FUNCTION public.is_active_teacher()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE auth_user_id = auth.uid()
      AND role::text IN ('TEACHER', 'STAFF')
      AND account_status::text = 'ACTIVE'
  );
$$;

REVOKE ALL ON FUNCTION public.is_main_teacher() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_active_staff() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_main_teacher() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_active_staff() TO authenticated, service_role;

-- 3. Teacher-only functions stay with the main teacher -------------------------
-- Private teacher notes on students and payments.
CREATE OR REPLACE FUNCTION public.get_student_teacher_note(student_uuid UUID)
RETURNS TEXT AS $$
BEGIN
  IF public.is_main_teacher() THEN
    RETURN (SELECT teacher_note FROM public.student_profiles WHERE id = student_uuid);
  ELSE
    RETURN NULL;
  END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.get_payment_teacher_note(payment_uuid UUID)
RETURNS TEXT AS $$
BEGIN
  IF public.is_main_teacher() THEN
    RETURN (SELECT teacher_note FROM public.payments WHERE id = payment_uuid);
  ELSE
    RETURN NULL;
  END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Student, enrollment and student-code changes run only from the server with
-- the service role (the app already calls them that way). Signed-in users,
-- staff included, can no longer call them directly.
REVOKE ALL ON FUNCTION public.update_student_code_admin(UUID, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_student_code_admin(UUID, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.create_enrollment_atomic(UUID, UUID, public.enrollment_status)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_enrollment_atomic(UUID, UUID, public.enrollment_status) TO service_role;

REVOKE ALL ON FUNCTION public.update_enrollment_status_atomic(UUID, public.enrollment_status, TEXT, BOOLEAN)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_enrollment_status_atomic(UUID, public.enrollment_status, TEXT, BOOLEAN) TO service_role;

REVOKE ALL ON FUNCTION public.update_student_profile_by_teacher_atomic(UUID, TEXT, TEXT, TEXT, public.account_status, TEXT, TEXT, TEXT, TEXT, TEXT, DATE, public.registration_status, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_student_profile_by_teacher_atomic(UUID, TEXT, TEXT, TEXT, public.account_status, TEXT, TEXT, TEXT, TEXT, TEXT, DATE, public.registration_status, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.update_student_registration_atomic(UUID, public.registration_status)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_student_registration_atomic(UUID, public.registration_status) TO service_role;

-- 4. Restrictive policies for staff --------------------------------------------
-- A RESTRICTIVE policy is ANDed with the existing permissive ones, so these
-- only take access away from staff. Students and the main teacher are not
-- affected, and the service role bypasses RLS as before.

-- Money: no reading or writing at all.
DROP POLICY IF EXISTS staff_no_access_payments ON public.payments;
CREATE POLICY staff_no_access_payments ON public.payments
  AS RESTRICTIVE FOR ALL TO authenticated
  USING (NOT public.is_active_staff())
  WITH CHECK (NOT public.is_active_staff());

DROP POLICY IF EXISTS staff_no_access_finance_expenses ON public.finance_expenses;
CREATE POLICY staff_no_access_finance_expenses ON public.finance_expenses
  AS RESTRICTIVE FOR ALL TO authenticated
  USING (NOT public.is_active_staff())
  WITH CHECK (NOT public.is_active_staff());

DROP POLICY IF EXISTS staff_no_access_finance_expense_categories ON public.finance_expense_categories;
CREATE POLICY staff_no_access_finance_expense_categories ON public.finance_expense_categories
  AS RESTRICTIVE FOR ALL TO authenticated
  USING (NOT public.is_active_staff())
  WITH CHECK (NOT public.is_active_staff());

-- People and batches: staff can read (exam and report pages need names and
-- batch lists) but cannot add, change or remove anything.
DO $$
DECLARE
  t TEXT;
  op TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['profiles', 'student_profiles', 'batches', 'enrollments'] LOOP
    FOREACH op IN ARRAY ARRAY['insert', 'update', 'delete'] LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'staff_no_' || op || '_' || t, t);
      IF op = 'insert' THEN
        EXECUTE format(
          'CREATE POLICY %I ON public.%I AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (NOT public.is_active_staff())',
          'staff_no_' || op || '_' || t, t);
      ELSIF op = 'update' THEN
        EXECUTE format(
          'CREATE POLICY %I ON public.%I AS RESTRICTIVE FOR UPDATE TO authenticated USING (NOT public.is_active_staff()) WITH CHECK (NOT public.is_active_staff())',
          'staff_no_' || op || '_' || t, t);
      ELSE
        EXECUTE format(
          'CREATE POLICY %I ON public.%I AS RESTRICTIVE FOR DELETE TO authenticated USING (NOT public.is_active_staff())',
          'staff_no_' || op || '_' || t, t);
      END IF;
    END LOOP;
  END LOOP;
END $$;

-- 5. New-user trigger ----------------------------------------------------------
-- Same as the live version, with one addition at the top: a user created by
-- the main teacher with app_metadata.role = 'STAFF' gets a STAFF profile and
-- no student record. app_metadata can only be set with the service role, so a
-- public sign-up cannot make itself staff.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  new_profile_id UUID;
  new_student_code TEXT;
  academic_year_str TEXT;
  year_suffix TEXT;
  next_seq INT;
BEGIN
  IF COALESCE(NEW.raw_app_meta_data->>'role', '') = 'STAFF' THEN
    INSERT INTO public.profiles (auth_user_id, role, full_name, email, phone, account_status)
    VALUES (
      NEW.id,
      'STAFF',
      COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.email),
      LOWER(NEW.email),
      NEW.raw_user_meta_data->>'phone',
      'ACTIVE'
    );
    RETURN NEW;
  END IF;

  INSERT INTO public.profiles (auth_user_id, role, full_name, email, phone, account_status)
  VALUES (
    NEW.id,
    'STUDENT',
    COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.email),
    LOWER(NEW.email),
    NEW.raw_user_meta_data->>'phone',
    'ACTIVE'
  )
  RETURNING id INTO new_profile_id;

  academic_year_str := COALESCE(NEW.raw_user_meta_data->>'academic_level', TO_CHAR(CURRENT_DATE, 'YYYY'));

  IF length(academic_year_str) >= 4 THEN
    year_suffix := RIGHT(academic_year_str, 2);
  ELSE
    year_suffix := TO_CHAR(CURRENT_DATE, 'YY');
  END IF;

  SELECT COALESCE(MAX(NULLIF(regexp_replace(SUBSTRING(student_code FROM 5), '[^0-9]', '', 'g'), '')::INT), 0) + 1
  INTO next_seq
  FROM public.student_profiles
  WHERE student_code LIKE 'ST' || year_suffix || '%';

  new_student_code := 'ST' || year_suffix || LPAD(next_seq::TEXT, 3, '0');

  INSERT INTO public.student_profiles (
    profile_id,
    student_code,
    academic_level,
    institution,
    guardian_name,
    guardian_phone,
    address,
    registration_status
  )
  VALUES (
    new_profile_id,
    new_student_code,
    academic_year_str,
    COALESCE(NEW.raw_user_meta_data->>'institution', 'Not Specified'),
    COALESCE(NEW.raw_user_meta_data->>'guardian_name', 'Not Specified'),
    COALESCE(NEW.raw_user_meta_data->>'guardian_phone', 'Not Specified'),
    COALESCE(NEW.raw_user_meta_data->>'address', 'Not Specified'),
    'PENDING'
  );

  RETURN NEW;
END;
$$;

-- =============================================================================
-- Checks to run afterwards (read only):
--   SELECT enum_range(NULL::public.user_role);              -- includes STAFF
--   SELECT policyname, permissive, cmd FROM pg_policies
--    WHERE schemaname = 'public' AND policyname LIKE 'staff_no_%'
--    ORDER BY policyname;                                     -- 15 rows, RESTRICTIVE
--   SELECT pg_get_functiondef('public.is_active_teacher'::regproc);
-- =============================================================================
