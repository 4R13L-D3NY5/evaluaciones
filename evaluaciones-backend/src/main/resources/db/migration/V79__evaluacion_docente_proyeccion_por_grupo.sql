-- V79: Permitir habilitar/deshabilitar proyección por grupo específico (además de por materia)

ALTER TABLE sea_materia_proyeccion_estado
    ADD COLUMN IF NOT EXISTS grupo_codigo VARCHAR(30) NOT NULL DEFAULT '';

ALTER TABLE sea_materia_proyeccion_estado
    DROP CONSTRAINT IF EXISTS uq_materia_proyeccion_estado;

ALTER TABLE sea_materia_proyeccion_estado
    ADD CONSTRAINT uq_materia_proyeccion_estado UNIQUE (gestion, sede_codigo, carrera_codigo, materia_codigo, grupo_codigo);
