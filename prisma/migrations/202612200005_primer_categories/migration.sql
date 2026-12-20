UPDATE categories SET name = 'Interior Primer'
WHERE trim(name) = 'Primer Interior' COLLATE NOCASE
AND NOT EXISTS (SELECT 1 FROM categories WHERE trim(name) = 'Interior Primer' COLLATE NOCASE);

UPDATE categories SET name = 'Exterior Primer'
WHERE trim(name) = 'Primer Exterior' COLLATE NOCASE
AND NOT EXISTS (SELECT 1 FROM categories WHERE trim(name) = 'Exterior Primer' COLLATE NOCASE);

INSERT INTO categories (name)
SELECT 'Interior Primer' WHERE NOT EXISTS (SELECT 1 FROM categories WHERE trim(name) = 'Interior Primer' COLLATE NOCASE);

INSERT INTO categories (name)
SELECT 'Exterior Primer' WHERE NOT EXISTS (SELECT 1 FROM categories WHERE trim(name) = 'Exterior Primer' COLLATE NOCASE);

DELETE FROM categories WHERE trim(name) = 'Primer' COLLATE NOCASE
AND NOT EXISTS (SELECT 1 FROM products WHERE categoryId = categories.id);
