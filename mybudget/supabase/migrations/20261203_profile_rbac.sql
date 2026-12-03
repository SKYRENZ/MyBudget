-- ============================================================
-- Migration: Role-Based Access Control & Developer Feature Toggles
-- ============================================================

ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS role text NOT NULL DEFAULT 'user'
    CHECK (role IN ('admin', 'user')),
  ADD COLUMN IF NOT EXISTS ai_tracker_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS developer_tools_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS beta_features_enabled boolean NOT NULL DEFAULT false;

-- Example to promote the application owner to admin:
-- UPDATE profiles
-- SET role = 'admin', ai_tracker_enabled = true, developer_tools_enabled = true
-- WHERE username = 'your_admin_username';
