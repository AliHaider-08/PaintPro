DELETE FROM categories WHERE trim(name) = 'Tanker' COLLATE NOCASE
AND NOT EXISTS (SELECT 1 FROM products WHERE categoryId = categories.id);
