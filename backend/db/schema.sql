CREATE TABLE IF NOT EXISTS users (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  username text NOT NULL UNIQUE CHECK ((username COLLATE "C") ~ '^[a-z0-9_]{3,20}$'),
  password_salt bytea,
  password_hash bytea,
  CHECK (
    (password_salt IS NULL AND password_hash IS NULL)
    OR (password_salt IS NOT NULL AND octet_length(password_salt) = 16
        AND password_hash IS NOT NULL AND octet_length(password_hash) = 64)
  )
);

-- Update databases created with the older account roles.
ALTER TABLE users DROP COLUMN IF EXISTS role;

CREATE TABLE IF NOT EXISTS messages (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  sender_id integer NOT NULL REFERENCES users (id),
  text text NOT NULL CHECK (char_length(text) BETWEEN 1 AND 500),
  sent_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS messages_history_idx ON messages (sent_at DESC, id DESC);
