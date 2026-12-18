UPDATE settings SET value='Shewa Adda Mardan Swabi Road'
WHERE key='address' AND trim(value) IN ('','Shuja Adda, Swabi')
AND EXISTS (SELECT 1 FROM settings WHERE key='shopName' AND lower(trim(value))='adnan paint store');
UPDATE settings SET value='03146853300'
WHERE key='phone' AND trim(value)=''
AND EXISTS (SELECT 1 FROM settings WHERE key='shopName' AND lower(trim(value))='adnan paint store');
CREATE INDEX IF NOT EXISTS sales_numeric_invoice ON sales(CAST(number AS INTEGER))
WHERE number <> '' AND number NOT GLOB '*[^0-9]*';
