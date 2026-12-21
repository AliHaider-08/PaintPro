UPDATE categories SET name = 'Thinners'
WHERE id = (SELECT min(id) FROM categories WHERE trim(name) = 'Thinners & Solvents' COLLATE NOCASE)
AND NOT EXISTS (SELECT 1 FROM categories WHERE trim(name) = 'Thinners' COLLATE NOCASE);
