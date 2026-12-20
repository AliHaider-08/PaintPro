INSERT INTO categories (name)
SELECT 'Undercoat Primer'
WHERE NOT EXISTS (
  SELECT 1 FROM categories WHERE trim(name) = 'Undercoat Primer' COLLATE NOCASE
);
