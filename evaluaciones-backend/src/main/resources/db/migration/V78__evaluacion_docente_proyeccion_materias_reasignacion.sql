-- V78: Proyección de materias habilitadas/deshabilitadas y reasignación de materia al docente arrastrando puntaje

CREATE TABLE IF NOT EXISTS sea_materia_proyeccion_estado (
    id BIGSERIAL PRIMARY KEY,
    gestion VARCHAR(20) NOT NULL,
    sede_codigo VARCHAR(20) NOT NULL,
    carrera_codigo VARCHAR(30) NOT NULL,
    materia_codigo VARCHAR(50) NOT NULL,
    materia_nombre VARCHAR(255),
    habilitada BOOLEAN NOT NULL DEFAULT TRUE,
    usuario_actualizador VARCHAR(100),
    actualizado_en TIMESTAMP NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_materia_proyeccion_estado UNIQUE (gestion, sede_codigo, carrera_codigo, materia_codigo)
);

CREATE INDEX IF NOT EXISTS idx_materia_proyeccion_lookup
    ON sea_materia_proyeccion_estado (gestion, sede_codigo, carrera_codigo);

ALTER TABLE sea_materia_asignacion_director
    ADD COLUMN IF NOT EXISTS origen_materia_codigo VARCHAR(50),
    ADD COLUMN IF NOT EXISTS origen_materia_nombre VARCHAR(255),
    ADD COLUMN IF NOT EXISTS origen_grupo_codigo VARCHAR(30),
    ADD COLUMN IF NOT EXISTS es_reasignacion_materia BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS nota_director_arrastrada NUMERIC(6,2),
    ADD COLUMN IF NOT EXISTS nota_estudiantes_arrastrada NUMERIC(6,2),
    ADD COLUMN IF NOT EXISTS nota_final_arrastrada NUMERIC(6,2),
    ADD COLUMN IF NOT EXISTS estado_ratificacion_arrastrado VARCHAR(30);
