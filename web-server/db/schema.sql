-- 德育管理系统 Postgres 结构（对应 SQLite 版 server/utils/db.ts 的 initSchema）
-- created_at 使用 TEXT 存储 Asia/Shanghai 本地时间串，保持原有 date(r.created_at) 查询语义

CREATE TABLE IF NOT EXISTS grades (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS classes (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  grade_id INTEGER NOT NULL REFERENCES grades(id),
  head_teacher_user_id INTEGER,
  deputy_head_teacher_user_id INTEGER
);

CREATE TABLE IF NOT EXISTS students (
  id BIGSERIAL PRIMARY KEY,
  student_no TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  class_id INTEGER NOT NULL REFERENCES classes(id)
);

CREATE TABLE IF NOT EXISTS users (
  id BIGSERIAL PRIMARY KEY,
  account TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin','principal','moral_director','grade_director','head_teacher','deputy_head_teacher','student','supervisor_manager')),
  grade_id INTEGER REFERENCES grades(id),
  class_id INTEGER REFERENCES classes(id),
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT to_char(now() AT TIME ZONE 'Asia/Shanghai', 'YYYY-MM-DD HH24:MI:SS')
);

CREATE TABLE IF NOT EXISTS user_roles (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('admin','principal','moral_director','grade_director','head_teacher','deputy_head_teacher','student','supervisor_manager')),
  grade_id INTEGER REFERENCES grades(id),
  class_id INTEGER REFERENCES classes(id),
  enabled INTEGER NOT NULL DEFAULT 1,
  is_primary INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT to_char(now() AT TIME ZONE 'Asia/Shanghai', 'YYYY-MM-DD HH24:MI:SS')
);

CREATE INDEX IF NOT EXISTS idx_user_roles_user ON user_roles(user_id);
CREATE UNIQUE INDEX IF NOT EXISTS ux_user_roles_enabled_primary
  ON user_roles(user_id) WHERE enabled=1 AND is_primary=1;
CREATE UNIQUE INDEX IF NOT EXISTS ux_user_roles_enabled_identity
  ON user_roles(user_id, role, COALESCE(grade_id, 0), COALESCE(class_id, 0))
  WHERE enabled=1;

CREATE TABLE IF NOT EXISTS rule_items (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('add','subtract')),
  default_score NUMERIC(10,2) NOT NULL DEFAULT 1,
  category TEXT,
  enabled INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS records (
  id BIGSERIAL PRIMARY KEY,
  class_id INTEGER NOT NULL REFERENCES classes(id),
  student_id INTEGER REFERENCES students(id),
  rule_item_id INTEGER REFERENCES rule_items(id),
  custom_rule_name TEXT,
  type TEXT NOT NULL CHECK (type IN ('add','subtract')),
  score NUMERIC(10,2) NOT NULL,
  reason TEXT,
  recorder_user_id INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT to_char(now() AT TIME ZONE 'Asia/Shanghai', 'YYYY-MM-DD HH24:MI:SS'),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','void')),
  -- 教师归属：空=班级记录；非空=归到该教师（班级正/副班主任）名下的记录
  target_teacher_user_id INTEGER REFERENCES users(id),
  -- 教师记录指向来源班级记录 id，撤销班级记录时连带作废
  source_record_id INTEGER
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT
);

CREATE INDEX IF NOT EXISTS idx_records_class ON records(class_id);
CREATE INDEX IF NOT EXISTS idx_records_created ON records(created_at);
CREATE INDEX IF NOT EXISTS idx_records_teacher ON records(target_teacher_user_id);
CREATE INDEX IF NOT EXISTS idx_records_source ON records(source_record_id);
