-- Server-managed public settings. No client policies: service-role routes enforce Zaal-only writes.
CREATE TABLE IF NOT EXISTS admin_settings (
  setting_key text PRIMARY KEY CHECK (setting_key = 'testflight_url'),
  setting_value text,
  updated_by text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE admin_settings ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS admin_setting_changes (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  setting_key text NOT NULL CHECK (setting_key = 'testflight_url'),
  old_value text,
  new_value text,
  changed_by text NOT NULL,
  changed_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE admin_setting_changes ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION log_admin_setting_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO admin_setting_changes (setting_key, old_value, new_value, changed_by)
  VALUES (NEW.setting_key, CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE OLD.setting_value END,
          NEW.setting_value, NEW.updated_by);
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS admin_settings_change_log ON admin_settings;
CREATE TRIGGER admin_settings_change_log
AFTER INSERT OR UPDATE ON admin_settings
FOR EACH ROW EXECUTE FUNCTION log_admin_setting_change();

NOTIFY pgrst, 'reload schema';
