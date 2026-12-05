-- Safe to rerun: restore the exact permission matrix, without creating users.
BEGIN;
INSERT INTO roles (name) VALUES ('user'), ('moderator'), ('admin')
ON CONFLICT (name) DO NOTHING;
INSERT INTO permissions (name) VALUES
  ('read_messages'), ('send_message'), ('delete_any_message'), ('manage_users')
ON CONFLICT (name) DO NOTHING;
DELETE FROM role_permissions;
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
WHERE p.name IN ('read_messages', 'send_message')
   OR (r.name IN ('moderator', 'admin') AND p.name = 'delete_any_message')
   OR (r.name = 'admin' AND p.name = 'manage_users');
COMMIT;
-- Register through the website, then replace this username in pgAdmin:
-- UPDATE users SET role_id = (SELECT id FROM roles WHERE name = 'admin')
-- WHERE username = 'your_username';
