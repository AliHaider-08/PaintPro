INSERT INTO categories (name)
SELECT 'Waterproof Regmal'
WHERE NOT EXISTS (SELECT 1 FROM categories WHERE trim(name) = 'Waterproof Regmal' COLLATE NOCASE);
