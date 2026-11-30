-- The queries that took the most database time since the last pg_stat_statements_reset().
SELECT calls, round(mean_exec_time::numeric, 0) AS mean_ms, round(max_exec_time::numeric, 0) AS max_ms,
       round(total_exec_time::numeric / 1000, 0) AS total_s, left(regexp_replace(query, '\s+', ' ', 'g'), 260) AS query
FROM pg_stat_statements ORDER BY total_exec_time DESC LIMIT 12;
