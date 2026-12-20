WITH defaults(name) AS (
  VALUES ('Metallic Finish'), ('Matt Finish'), ('Aluminium Paint'),
         ('Aqua Stainmree'), ('SUNRISE Flexi Coat Paint'), ('Polyurethane Varnish')
)
INSERT INTO categories (name)
SELECT defaults.name FROM defaults
WHERE NOT EXISTS (
  SELECT 1 FROM categories WHERE trim(categories.name) = defaults.name COLLATE NOCASE
);
