UPDATE categories SET name = 'WetherSheet'
WHERE id = (SELECT MIN(id) FROM categories WHERE trim(name) = 'Sheet' COLLATE NOCASE)
AND NOT EXISTS (SELECT 1 FROM categories WHERE trim(name) = 'WetherSheet' COLLATE NOCASE);
