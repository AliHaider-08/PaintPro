UPDATE units SET name = 'Balti', symbol = 'balti'
WHERE name = 'Bucket' COLLATE NOCASE AND symbol = 'bucket' COLLATE NOCASE
AND NOT EXISTS (SELECT 1 FROM units WHERE name = 'Balti' COLLATE NOCASE OR symbol = 'balti' COLLATE NOCASE);

UPDATE product_variants SET packageSize = 'Balti'
WHERE trim(packageSize) = 'Bucket' COLLATE NOCASE
AND NOT EXISTS (
  SELECT 1 FROM product_variants AS other
  WHERE other.productId = product_variants.productId
    AND trim(other.packageSize) = 'Balti' COLLATE NOCASE
);
