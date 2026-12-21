UPDATE categories SET name = 'Sunyre'
WHERE id = (SELECT min(id) FROM categories WHERE trim(name) = 'Sunehri' COLLATE NOCASE)
AND NOT EXISTS (SELECT 1 FROM categories WHERE trim(name) = 'Sunyre' COLLATE NOCASE);
