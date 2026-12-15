-- V83: Trazabilidad explícita de estudiantes con examen escrito rezagado/reprogramado
-- Idempotente y retrocompatible con registros existentes en producción.

ALTER TABLE sea_mapeo_estudiantes_variantes
    ADD COLUMN IF NOT EXISTS es_rezagado BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE sea_mapeo_estudiantes_variantes
    ADD COLUMN IF NOT EXISTS fecha_generacion_rezagado TIMESTAMP NULL;

ALTER TABLE sea_mapeo_estudiantes_variantes
    ADD COLUMN IF NOT EXISTS rezagado_generado_por VARCHAR(100) NULL;

ALTER TABLE sea_mapeo_estudiantes_variantes
    ADD COLUMN IF NOT EXISTS job_rezagado_id VARCHAR(100) NULL;

CREATE INDEX IF NOT EXISTS idx_mapeo_rezagado
    ON sea_mapeo_estudiantes_variantes (rol_examen_id)
    WHERE es_rezagado = TRUE;

-- Backfill seguro para exámenes rezagados generados previamente
UPDATE sea_mapeo_estudiantes_variantes
   SET es_rezagado = TRUE,
       fecha_generacion_rezagado = COALESCE(fecha_generacion_rezagado, creado_en)
 WHERE cuadernillo_individual_pdf LIKE '%rezagados%'
   AND es_rezagado = FALSE;
