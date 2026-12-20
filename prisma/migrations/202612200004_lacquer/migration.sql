INSERT INTO categories (name)
SELECT 'Lacquer'
WHERE NOT EXISTS (SELECT 1 FROM categories WHERE trim(name) = 'Lacquer' COLLATE NOCASE);
