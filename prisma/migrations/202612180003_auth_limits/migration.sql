CREATE TABLE auth_limits (
  scope TEXT NOT NULL PRIMARY KEY,
  failures INTEGER NOT NULL,
  updatedAt DATETIME NOT NULL,
  blockedUntil DATETIME NOT NULL
);
