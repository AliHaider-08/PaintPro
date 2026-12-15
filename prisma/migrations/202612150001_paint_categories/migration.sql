WITH defaults(name) AS (
  VALUES
    ('Interior Emulsion'),
    ('Exterior Paint'),
    ('Distemper'),
    ('Enamel Paint'),
    ('Primers & Sealers'),
    ('Wall Putty & Fillers'),
    ('Wood Stains & Varnishes'),
    ('Waterproofing'),
    ('Spray Paint'),
    ('Tints & Colorants'),
    ('Thinners & Solvents'),
    ('Brushes, Rollers & Tools')
)
INSERT INTO categories (name)
SELECT defaults.name FROM defaults
WHERE NOT EXISTS (
  SELECT 1 FROM categories
  WHERE trim(categories.name) = defaults.name COLLATE NOCASE
);
