CREATE TABLE IF NOT EXISTS sea_reprogramaciones_programadas (
    id                  BIGSERIAL PRIMARY KEY,
    rol_examen_id       VARCHAR(64) NOT NULL REFERENCES sea_roles_evaluaciones(id) ON DELETE CASCADE,
    fecha_reprogramada  DATE NOT NULL,
    horario             VARCHAR(50) NOT NULL,
    aula                VARCHAR(50),
    observacion         VARCHAR(500),
    estado              VARCHAR(30) NOT NULL DEFAULT 'PROGRAMADO',
    programado_por      VARCHAR(100) NOT NULL,
    job_generacion_id   VARCHAR(100),
    creado_en           TIMESTAMP NOT NULL DEFAULT NOW(),
    actualizado_en      TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reprog_prog_rol ON sea_reprogramaciones_programadas (rol_examen_id);
CREATE INDEX IF NOT EXISTS idx_reprog_prog_fecha ON sea_reprogramaciones_programadas (fecha_reprogramada);
CREATE INDEX IF NOT EXISTS idx_reprog_prog_estado ON sea_reprogramaciones_programadas (estado);

CREATE TABLE IF NOT EXISTS sea_reprogramaciones_estudiantes (
    id                  BIGSERIAL PRIMARY KEY,
    reprogramacion_id   BIGINT NOT NULL REFERENCES sea_reprogramaciones_programadas(id) ON DELETE CASCADE,
    codigo_estudiante   VARCHAR(30) NOT NULL,
    nombre_completo     VARCHAR(200),
    motivo              VARCHAR(255),
    estado_individual   VARCHAR(30) NOT NULL DEFAULT 'PROGRAMADO',
    creado_en           TIMESTAMP NOT NULL DEFAULT NOW(),
    CONSTRAINT uk_reprog_est_codigo UNIQUE (reprogramacion_id, codigo_estudiante)
);

CREATE INDEX IF NOT EXISTS idx_reprog_est_codigo ON sea_reprogramaciones_estudiantes (codigo_estudiante);
