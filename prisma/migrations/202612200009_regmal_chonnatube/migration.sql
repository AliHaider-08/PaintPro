UPDATE categories SET name = 'Regmal'
WHERE id = (SELECT min(id) FROM categories WHERE trim(name) = 'Waterproofing' COLLATE NOCASE)
AND NOT EXISTS (SELECT 1 FROM categories WHERE trim(name) = 'Regmal' COLLATE NOCASE);

WITH defaults(name) AS (VALUES ('Regmal'), ('Chonnatube'))
INSERT INTO categories (name)
SELECT defaults.name FROM defaults WHERE NOT EXISTS (
  SELECT 1 FROM categories WHERE trim(categories.name) = defaults.name COLLATE NOCASE
);

INSERT INTO units (name, symbol, dimension)
SELECT 'Feet', 'ft', 'length'
WHERE EXISTS (SELECT 1 FROM users)
AND NOT EXISTS (SELECT 1 FROM units WHERE symbol = 'ft' OR name = 'Feet');
