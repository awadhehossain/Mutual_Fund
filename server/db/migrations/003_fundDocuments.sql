-- PDF documents attached to a fund (fact sheets, prospectus, reports).
-- The file itself lives on disk under a random name; this table holds the metadata.
CREATE TABLE IF NOT EXISTS fundDocuments (
  id                INT UNSIGNED NOT NULL AUTO_INCREMENT,
  fundId            INT UNSIGNED NOT NULL,
  title             VARCHAR(200) NOT NULL,
  docType           ENUM('FACT_SHEET','PROSPECTUS','ANNUAL_REPORT','QUARTERLY_REPORT','OTHER') NOT NULL,
  publishedDate     DATE NULL,
  storedFileName    VARCHAR(100) NOT NULL,
  originalFileName  VARCHAR(255) NOT NULL,
  mimeType          VARCHAR(100) NOT NULL,
  sizeBytes         INT UNSIGNED NOT NULL,
  dataProvenance    ENUM('SAMPLE','SOURCED') NOT NULL DEFAULT 'SAMPLE',
  uploadedBy        INT UNSIGNED NULL,
  createdAt         TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_doc_stored_name (storedFileName),
  KEY idx_doc_fund (fundId),
  CONSTRAINT fk_doc_fund FOREIGN KEY (fundId) REFERENCES funds (id) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
