DELETE FROM categories
WHERE trim(name) COLLATE NOCASE IN ('Wood Stains & Varnishes', 'Wall Putty & Fillers')
AND NOT EXISTS (SELECT 1 FROM products WHERE categoryId = categories.id);
