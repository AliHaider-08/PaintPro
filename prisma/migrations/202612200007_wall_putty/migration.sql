DELETE FROM categories WHERE trim(name) = 'Wall Putty' COLLATE NOCASE
AND NOT EXISTS (SELECT 1 FROM products WHERE categoryId = categories.id);

WITH defaults(name) AS (
  VALUES ('Interior Wall Putty'), ('Exterior Wall Putty')
)
INSERT INTO categories (name)
SELECT defaults.name FROM defaults
WHERE NOT EXISTS (
  SELECT 1 FROM categories WHERE trim(categories.name) = defaults.name COLLATE NOCASE
);
