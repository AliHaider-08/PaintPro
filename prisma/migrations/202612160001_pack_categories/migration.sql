WITH defaults(name) AS (
  VALUES ('Paint'), ('Oil'), ('Distemper'), ('Sheet')
)
INSERT INTO categories (name)
SELECT defaults.name FROM defaults
WHERE NOT EXISTS (
  SELECT 1 FROM categories
  WHERE trim(categories.name) = defaults.name COLLATE NOCASE
);
