DELETE FROM categories
WHERE trim(name) COLLATE NOCASE IN ('Brushes, Rollers & Tools', 'Red Oxide Primer')
AND NOT EXISTS (SELECT 1 FROM products WHERE categoryId = categories.id)
AND (NOT EXISTS (SELECT 1 FROM users) OR EXISTS (
  SELECT 1 FROM settings WHERE key = 'shopName' AND lower(trim(value)) = 'adnan paint store'
));

UPDATE categories SET name = 'Varnish'
WHERE id = (SELECT min(id) FROM categories WHERE trim(name) = 'Synthetic Varnish' COLLATE NOCASE)
AND NOT EXISTS (SELECT 1 FROM categories WHERE trim(name) = 'Varnish' COLLATE NOCASE)
AND (NOT EXISTS (SELECT 1 FROM users) OR EXISTS (
  SELECT 1 FROM settings WHERE key = 'shopName' AND lower(trim(value)) = 'adnan paint store'
));
