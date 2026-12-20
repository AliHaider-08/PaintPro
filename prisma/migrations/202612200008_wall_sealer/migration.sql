UPDATE categories SET name = 'Wall Sealer'
WHERE id = (
  SELECT min(id) FROM categories
  WHERE lower(trim(name)) IN ('primers & sealers', 'primer & sealer', 'premier & sealer')
)
AND NOT EXISTS (SELECT 1 FROM categories WHERE trim(name) = 'Wall Sealer' COLLATE NOCASE);

INSERT INTO categories (name)
SELECT 'Wall Sealer'
WHERE NOT EXISTS (SELECT 1 FROM categories WHERE trim(name) = 'Wall Sealer' COLLATE NOCASE);
