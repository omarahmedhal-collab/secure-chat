-- Run once in secure_chat, then run seed.sql. Never store plaintext secrets.
BEGIN;
CREATE TABLE roles (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name VARCHAR(20) NOT NULL UNIQUE CHECK (name IN ('user', 'moderator', 'admin'))
);
CREATE TABLE permissions (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name VARCHAR(40) NOT NULL UNIQUE CHECK (name IN (
    'read_messages', 'send_message', 'delete_any_message', 'manage_users'
  ))
);
CREATE TABLE role_permissions (
  role_id INTEGER NOT NULL REFERENCES roles(id),
  permission_id INTEGER NOT NULL REFERENCES permissions(id),
  PRIMARY KEY (role_id, permission_id)
);
CREATE TABLE users (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  username VARCHAR(20) NOT NULL UNIQUE CHECK (username ~ '^[a-z0-9_]{3,20}$'),
  password_hash TEXT NOT NULL CHECK (password_hash ~ '^\$2[aby]\$12\$[./A-Za-z0-9]{53}$'),
  role_id INTEGER NOT NULL REFERENCES roles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE chat_sessions (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  wrapped_key TEXT NOT NULL,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ended_at TIMESTAMPTZ,
  UNIQUE (id, user_id),
  CHECK (ended_at IS NULL OR ended_at >= started_at)
);
CREATE TABLE messages (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  chat_session_id INTEGER NOT NULL,
  sender_id INTEGER NOT NULL REFERENCES users(id),
  encrypted_text TEXT NOT NULL,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  -- Enforce that the chat session belongs to the sender.
  FOREIGN KEY (chat_session_id, sender_id) REFERENCES chat_sessions(id, user_id)
);
CREATE INDEX chat_sessions_user_idx ON chat_sessions(user_id);
CREATE INDEX messages_session_idx ON messages(chat_session_id);
COMMIT;
