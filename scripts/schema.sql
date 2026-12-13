CREATE TABLE IF NOT EXISTS queue_rooms (
  id text PRIMARY KEY,
  state jsonb NOT NULL,
  host_hash text NOT NULL,
  recovery_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now()+interval '7 days'
);
ALTER TABLE queue_rooms ADD COLUMN IF NOT EXISTS recovery_code_hash text;
ALTER TABLE queue_rooms ADD COLUMN IF NOT EXISTS recovery_ciphertext text;
ALTER TABLE queue_rooms ADD COLUMN IF NOT EXISTS recovery_previous_code_hash text;
CREATE INDEX IF NOT EXISTS queue_rooms_previous_recovery ON queue_rooms(recovery_previous_code_hash);
CREATE UNIQUE INDEX IF NOT EXISTS queue_rooms_recovery_code ON queue_rooms(recovery_code_hash);
CREATE INDEX IF NOT EXISTS queue_rooms_legacy_recovery ON queue_rooms(recovery_hash);
CREATE INDEX IF NOT EXISTS queue_rooms_expiry ON queue_rooms(expires_at);
CREATE TABLE IF NOT EXISTS queue_video_cache (
  room_id text NOT NULL REFERENCES queue_rooms(id) ON DELETE CASCADE,
  video_id text NOT NULL, video jsonb NOT NULL, expires_at timestamptz NOT NULL,
  PRIMARY KEY(room_id,video_id)
);
CREATE TABLE IF NOT EXISTS queue_limits (key text PRIMARY KEY, count integer NOT NULL, expires_at timestamptz NOT NULL);
CREATE TABLE IF NOT EXISTS queue_api_budget(day text PRIMARY KEY,count integer NOT NULL);
CREATE TABLE IF NOT EXISTS queue_search_budget(day text PRIMARY KEY,count integer NOT NULL);
CREATE TABLE IF NOT EXISTS queue_discovery_cache(key text PRIMARY KEY,result jsonb NOT NULL,expires_at timestamptz NOT NULL);
CREATE INDEX IF NOT EXISTS queue_discovery_expiry ON queue_discovery_cache(expires_at);
