UPDATE categories SET name = 'Paint Oil'
WHERE id = (SELECT min(id) FROM categories WHERE trim(name) = 'Oil' COLLATE NOCASE)
AND NOT EXISTS (SELECT 1 FROM categories WHERE trim(name) = 'Paint Oil' COLLATE NOCASE);

UPDATE categories SET name = 'Paint Spray'
WHERE id = (SELECT min(id) FROM categories WHERE trim(name) = 'Spray Paint' COLLATE NOCASE)
AND NOT EXISTS (SELECT 1 FROM categories WHERE trim(name) = 'Paint Spray' COLLATE NOCASE);

WITH defaults(name) AS (
  VALUES
    ('Paint'),
    ('Distemper'),
    ('Brushes'),
    ('Paint Oil'),
    ('Neel'),
    ('Chuna'),
    ('Turpentine'),
    ('Gilo'),
    ('Roller'),
    ('Roll Buff'),
    ('Stick Roller'),
    ('Paint Spray'),
    ('Wall Putty'),
    ('Sunehri'),
    ('Sealer'),
    ('Tanker'),
    ('Primer'),
    ('Primer Interior'),
    ('Primer Exterior'),
    ('Red Ox'),
    ('Red Oxide Primer'),
    ('Paint Remover'),
    ('Synthetic Varnish')
)
INSERT INTO categories (name)
SELECT defaults.name FROM defaults
WHERE NOT EXISTS (
  SELECT 1 FROM categories
  WHERE trim(categories.name) = defaults.name COLLATE NOCASE
);
