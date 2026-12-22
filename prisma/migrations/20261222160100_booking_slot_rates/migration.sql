INSERT INTO stay_packages (branch_id, code, "durationMinutes", "stepMinutes", "firstStartMinute", "lastStartMinute")
SELECT b.id, s.code::"PackageCode", s.duration, 30, s.start, s.start
FROM branches b CROSS JOIN (VALUES ('AFTERNOON',180,840), ('EVENING',180,1080), ('OVERNIGHT',840,1320)) s(code,duration,start)
WHERE b.id = 'can-tho' ON CONFLICT DO NOTHING;

INSERT INTO rate_rules (id, room_type_id, package, kind, amount)
SELECT t.id || '-' || s.code, t.id, s.code::"PackageCode", 'BASE',
  CASE WHEN t.slug = 'serein' THEN s.small ELSE s.large END
FROM room_types t CROSS JOIN (VALUES ('AFTERNOON',199000,249000), ('EVENING',199000,249000), ('OVERNIGHT',349000,449000)) s(code,small,large)
WHERE t.branch_id = 'can-tho' AND t.slug IN ('serein', 'lumiere') ON CONFLICT DO NOTHING;

-- Keep old fixture rooms and their booking history available for reporting.
UPDATE rooms SET enabled = false
WHERE branch_id = 'can-tho' AND slug IN ('elio-serein-102','elio-serein-103','elio-lumiere-202');

