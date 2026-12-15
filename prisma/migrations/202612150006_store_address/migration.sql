UPDATE "settings" SET "value" = 'Shuja Adda, Swabi'
WHERE "key" = 'address' AND (trim("value") = '' OR EXISTS (
  SELECT 1 FROM "settings" WHERE "key" = 'shopName' AND lower(trim("value")) = 'adnan paint store'
));
UPDATE "settings" SET "value" = 'A5'
WHERE "key" = 'paperSize' AND EXISTS (
  SELECT 1 FROM "settings" WHERE "key" = 'shopName' AND lower(trim("value")) = 'adnan paint store'
);
