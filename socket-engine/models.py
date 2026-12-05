"""All socket-engine SQL lives here; values always use psycopg placeholders."""
import os
import psycopg2
from psycopg2.extras import RealDictCursor


def connect():
    return psycopg2.connect(
        host=os.environ.get("DB_HOST", "localhost"),
        port=os.environ.get("DB_PORT", "5432"),
        dbname=os.environ["DB_NAME"],
        user=os.environ["DB_USER"],
        password=os.environ["DB_PASSWORD"],
        cursor_factory=RealDictCursor,
        connect_timeout=5,
    )


def find_user(conn, username):
    with conn, conn.cursor() as cursor:
        cursor.execute(
            """SELECT u.id, u.username, u.password_hash, r.name AS role
               FROM users u JOIN roles r ON r.id = u.role_id
               WHERE u.username = %s""", (username,)
        )
        return cursor.fetchone()


def permissions(conn, user_id):
    with conn, conn.cursor() as cursor:
        cursor.execute(
            """SELECT p.name FROM users u
               JOIN role_permissions rp ON rp.role_id = u.role_id
               JOIN permissions p ON p.id = rp.permission_id
               WHERE u.id = %s""", (user_id,)
        )
        return {row["name"] for row in cursor.fetchall()}


def start_session(conn, user_id, wrapped):
    with conn, conn.cursor() as cursor:
        cursor.execute(
            "INSERT INTO chat_sessions (user_id, wrapped_key) VALUES (%s, %s) RETURNING id",
            (user_id, wrapped),
        )
        return cursor.fetchone()["id"]


def end_session(conn, session_id):
    with conn, conn.cursor() as cursor:
        cursor.execute(
            "UPDATE chat_sessions SET ended_at = COALESCE(ended_at, NOW()) WHERE id = %s",
            (session_id,),
        )


def save_message(conn, session_id, sender_id, encrypted):
    with conn, conn.cursor() as cursor:
        cursor.execute(
            """INSERT INTO messages (chat_session_id, sender_id, encrypted_text)
               VALUES (%s, %s, %s) RETURNING id, sent_at""",
            (session_id, sender_id, encrypted),
        )
        return cursor.fetchone()


def get_messages(conn, after_id):
    with conn, conn.cursor() as cursor:
        cursor.execute(
            """SELECT m.id, m.sent_at, u.username AS sender, m.encrypted_text, cs.wrapped_key
               FROM messages m JOIN users u ON u.id = m.sender_id
               JOIN chat_sessions cs ON cs.id = m.chat_session_id
               WHERE m.id > %s ORDER BY m.id ASC LIMIT 100""", (after_id,)
        )
        return cursor.fetchall()


def delete_message(conn, message_id):
    with conn, conn.cursor() as cursor:
        cursor.execute("DELETE FROM messages WHERE id = %s", (message_id,))
        return cursor.rowcount > 0
