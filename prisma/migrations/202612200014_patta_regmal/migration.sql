UPDATE categories SET name = 'Patta Regmal'
WHERE id = (SELECT min(id) FROM categories WHERE trim(name) = 'Regmal' COLLATE NOCASE)
AND NOT EXISTS (SELECT 1 FROM categories WHERE trim(name) = 'Patta Regmal' COLLATE NOCASE);
