package dev.flaremo.core.db

/**
 * 本地库 DDL。
 *
 * 与 Apple 端 `FlareMoCore/Database/DatabaseSchema.swift`、以及服务端 D1 保持同一批表与语义：
 * `memos` / `memo_relations` / `memos_fts` / `outbox` / `sync_state` / `review_marks` / `app_settings`。
 */
internal const val SCHEMA_VERSION = 4

internal object Schema {
    const val CREATE_MEMOS = """
        CREATE TABLE IF NOT EXISTS memos (
            id         TEXT PRIMARY KEY NOT NULL,
            content    TEXT NOT NULL,
            status     TEXT NOT NULL DEFAULT 'normal',
            pinned     INTEGER NOT NULL DEFAULT 0,
            source     TEXT NOT NULL DEFAULT 'native',
            tags       TEXT NOT NULL DEFAULT '',
            payload    TEXT NOT NULL DEFAULT '{}',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            deleted_at TEXT,
            version    INTEGER NOT NULL DEFAULT 1
        )
    """

    const val CREATE_MEMOS_TIMELINE_INDEX = """
        CREATE INDEX IF NOT EXISTS memos_timeline_idx
        ON memos (status, pinned DESC, created_at DESC, id DESC)
    """

    /** 记录关联表（含评论关系 `type = 'comment'`），与服务端 D1 `memo_relations` 同构。 */
    const val CREATE_MEMO_RELATIONS = """
        CREATE TABLE IF NOT EXISTS memo_relations (
            memo_id         TEXT NOT NULL,
            related_memo_id TEXT NOT NULL,
            type            TEXT NOT NULL DEFAULT 'comment',
            created_at      TEXT NOT NULL,
            updated_at      TEXT NOT NULL,
            PRIMARY KEY (memo_id, related_memo_id, type)
        )
    """

    const val CREATE_MEMO_RELATIONS_PARENT_INDEX = """
        CREATE INDEX IF NOT EXISTS memo_relations_parent_idx
        ON memo_relations (related_memo_id, type)
    """

    /** 派生全文索引（FTS5 + trigram）：>=3 字符走 trigram，<3 字符走 LIKE 降级（§7.4）。 */
    const val CREATE_MEMOS_FTS = """
        CREATE VIRTUAL TABLE IF NOT EXISTS memos_fts USING fts5(
            memo_id UNINDEXED,
            content,
            tags,
            tokenize='trigram'
        )
    """

    /** 待上送队列。列与 Apple 端一致，排序按 `(created_at, rowid)` 严守入队顺序。 */
    const val CREATE_OUTBOX = """
        CREATE TABLE IF NOT EXISTS outbox (
            id              TEXT PRIMARY KEY NOT NULL,
            op              TEXT NOT NULL,
            entity          TEXT NOT NULL,
            entity_id       TEXT NOT NULL,
            payload         TEXT NOT NULL DEFAULT '{}',
            idempotency_key TEXT NOT NULL UNIQUE,
            depends_on      TEXT,
            attempts        INTEGER NOT NULL DEFAULT 0,
            next_attempt_at TEXT,
            created_at      TEXT NOT NULL
        )
    """

    const val CREATE_OUTBOX_ENTITY_OP_INDEX = """
        CREATE INDEX IF NOT EXISTS outbox_entity_op_idx
        ON outbox (entity_id, op)
    """

    /** 单行水位：`seq` 覆盖四类实体的一个单调游标；`generation` 是换代标记。 */
    const val CREATE_SYNC_STATE = """
        CREATE TABLE IF NOT EXISTS sync_state (
            id           INTEGER PRIMARY KEY CHECK (id = 1),
            seq          INTEGER NOT NULL DEFAULT 0,
            generation   INTEGER NOT NULL DEFAULT 0,
            last_pull_at TEXT,
            last_push_at TEXT
        )
    """

    const val SEED_SYNC_STATE = """
        INSERT OR IGNORE INTO sync_state (id, seq, generation) VALUES (1, 0, 0)
    """

    /** 今日回顾本地标记：离线可持久化已回顾/不再提示状态，联网时同步到 `/api/app/review/marks`。 */
    const val CREATE_REVIEW_MARKS = """
        CREATE TABLE IF NOT EXISTS review_marks (
            memo_id     TEXT NOT NULL,
            review_date TEXT NOT NULL,
            action      TEXT NOT NULL,
            updated_at  TEXT NOT NULL,
            PRIMARY KEY (memo_id, review_date, action)
        )
    """

    const val CREATE_REVIEW_MARKS_DATE_ACTION_INDEX = """
        CREATE INDEX IF NOT EXISTS review_marks_date_action_idx
        ON review_marks (review_date, action)
    """

    /** 通用键值设置（实例级非秘密同步元数据）。 */
    const val CREATE_APP_SETTINGS = """
        CREATE TABLE IF NOT EXISTS app_settings (
            key   TEXT PRIMARY KEY NOT NULL,
            value TEXT NOT NULL
        )
    """
}
