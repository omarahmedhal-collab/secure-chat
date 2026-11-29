-- Optional Stage 2 chat history. The sample accounts have no login credentials.
INSERT INTO users (username)
VALUES ('sara'), ('mariam'), ('omar')
ON CONFLICT (username) DO NOTHING;

INSERT INTO messages (sender_id, text, sent_at)
SELECT users.id, sample.text, sample.sent_at
FROM (VALUES
  ('sara', 'Welcome to Secure Chat!', '2026-11-10 09:00:00+00'::timestamptz),
  ('mariam', 'Hi everyone, is the server running?', '2026-11-10 09:01:30+00'::timestamptz),
  ('omar', 'Yes, it works on my machine :)', '2026-11-10 09:02:10+00'::timestamptz)
) AS sample(username, text, sent_at)
JOIN users USING (username)
WHERE users.password_hash IS NULL
  AND NOT EXISTS (
    SELECT 1 FROM messages
    WHERE sender_id = users.id AND text = sample.text AND sent_at = sample.sent_at
  );
