CREATE TABLE IF NOT EXISTS sea_lotes_bonificaciones (
    id                              BIGSERIAL PRIMARY KEY,
    sede_codigo                     VARCHAR(30) NOT NULL,
    carrera_codigo                  VARCHAR(40) NOT NULL,
    tipo_parcial                    VARCHAR(30) NOT NULL DEFAULT 'FINAL',
    motivo                          VARCHAR(180) NOT NULL,
    puntos_ponderados               NUMERIC(6,2) NOT NULL CHECK (puntos_ponderados > 0),
    porcentaje_ponderacion_examen   NUMERIC(6,2) NOT NULL DEFAULT 30.00 CHECK (porcentaje_ponderacion_examen > 0 AND porcentaje_ponderacion_examen <= 100),
    nombre_archivo                  VARCHAR(255),
    total_estudiantes               INTEGER NOT NULL DEFAULT 0,
    activo                          BOOLEAN NOT NULL DEFAULT TRUE,
    creado_por                      VARCHAR(100) NOT NULL,
    creado_en                       TIMESTAMP NOT NULL DEFAULT NOW(),
    anulado_por                     VARCHAR(100),
    anulado_en                      TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_lotes_bonif_scope
    ON sea_lotes_bonificaciones (sede_codigo, carrera_codigo, tipo_parcial, activo);

CREATE TABLE IF NOT EXISTS sea_bonificaciones_estudiantes (
    id                  BIGSERIAL PRIMARY KEY,
    lote_id             BIGINT NOT NULL REFERENCES sea_lotes_bonificaciones(id) ON DELETE CASCADE,
    sede_codigo         VARCHAR(30) NOT NULL,
    carrera_codigo      VARCHAR(40) NOT NULL,
    tipo_parcial        VARCHAR(30) NOT NULL DEFAULT 'FINAL',
    materia_codigo      VARCHAR(30) NOT NULL,
    grupo               VARCHAR(30) NOT NULL,
    codigo_estudiante   VARCHAR(30) NOT NULL,
    nombre_estudiante   VARCHAR(200),
    observacion         VARCHAR(255),
    creado_en           TIMESTAMP NOT NULL DEFAULT NOW(),
    CONSTRAINT uk_bono_lote_est_mat_grp UNIQUE (lote_id, codigo_estudiante, materia_codigo, grupo)
);

CREATE INDEX IF NOT EXISTS idx_bonif_est_lookup
    ON sea_bonificaciones_estudiantes (sede_codigo, carrera_codigo, materia_codigo, grupo, tipo_parcial);

CREATE INDEX IF NOT EXISTS idx_bonif_est_codigo
    ON sea_bonificaciones_estudiantes (codigo_estudiante);
