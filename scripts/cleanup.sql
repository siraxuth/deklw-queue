DELETE FROM queue_rooms WHERE expires_at <= now();
DELETE FROM queue_limits WHERE expires_at <= now();
DELETE FROM queue_video_cache WHERE expires_at <= now();
DELETE FROM queue_api_budget WHERE day < to_char(now()-interval '3 days','YYYY-MM-DD');
DELETE FROM queue_search_budget WHERE day < to_char(now()-interval '3 days','YYYY-MM-DD');
DELETE FROM queue_discovery_cache WHERE expires_at <= now();
