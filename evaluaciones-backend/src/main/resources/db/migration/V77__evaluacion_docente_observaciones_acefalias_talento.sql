-- =============================================================================
-- V77: Evaluación Docente - Observaciones Multinivel, Gobernanza y Acefalías
-- =============================================================================

-- 1. Flags de gobernanza de ventanas de validación en configuración institucional
ALTER TABLE sea_configuracion_evaluaciones
    ADD COLUMN IF NOT EXISTS validacion_director_carrera_habilitada BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS validacion_director_academico_habilitada BOOLEAN NOT NULL DEFAULT TRUE;

COMMENT ON COLUMN sea_configuracion_evaluaciones.validacion_director_carrera_habilitada IS
'Indica si los Directores de Carrera tienen habilitada la ventana para validar u observar asignaciones docentes.';

COMMENT ON COLUMN sea_configuracion_evaluaciones.validacion_director_academico_habilitada IS
'Indica si la Dirección Académica tiene habilitada la ventana para validar u observar asignaciones docentes.';

-- 2. Tabla de observaciones multinivel (Director de Carrera, Director Académico, Vicerrectorado)
CREATE TABLE IF NOT EXISTS sea_evaluacion_docente_validaciones_rol (
    id BIGSERIAL PRIMARY KEY,
    gestion VARCHAR(30) NOT NULL,
    sede_codigo VARCHAR(30) NOT NULL,
    carrera_codigo VARCHAR(50) NOT NULL,
    materia_codigo VARCHAR(50) NOT NULL,
    materia_nombre VARCHAR(150) NOT NULL,
    grupo_codigo VARCHAR(100) NOT NULL DEFAULT '',
    docente_ci VARCHAR(30) NOT NULL DEFAULT '',
    docente_nombre VARCHAR(150) NOT NULL DEFAULT '',
    
    -- Rol de validación: 'DIRECTOR_CARRERA', 'DIRECTOR_ACADEMICO', 'VICERRECTOR_INSTITUCIONAL'
    nivel_rol VARCHAR(40) NOT NULL,
    
    -- Estado: 'VALIDADO' (default) u 'OBSERVADO'
    estado VARCHAR(20) NOT NULL DEFAULT 'VALIDADO',
    observacion TEXT NULL,
    
    -- Adjunto probatorio PDF opcional
    adjunto_pdf_nombre VARCHAR(255) NULL,
    adjunto_pdf_url VARCHAR(500) NULL,
    adjunto_pdf_tamano_bytes BIGINT NULL,
    
    -- Auditoría
    usuario_id BIGINT NULL REFERENCES sea_usuarios_sistema(id),
    usuario_nombre VARCHAR(150) NOT NULL,
    creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    actualizado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    
    CONSTRAINT uq_val_materia_docente_nivel 
        UNIQUE (gestion, sede_codigo, carrera_codigo, materia_codigo, grupo_codigo, docente_ci, nivel_rol)
);

CREATE INDEX IF NOT EXISTS idx_val_materia_docente_busq 
    ON sea_evaluacion_docente_validaciones_rol (gestion, sede_codigo, carrera_codigo, materia_codigo);

CREATE INDEX IF NOT EXISTS idx_val_rol_estado
    ON sea_evaluacion_docente_validaciones_rol (gestion, nivel_rol, estado);

-- 3. Tabla para registro de asignaciones de materias acéfalas y nuevos grupos creados por el Director
CREATE TABLE IF NOT EXISTS sea_materia_asignacion_director (
    id BIGSERIAL PRIMARY KEY,
    gestion VARCHAR(30) NOT NULL,
    sede_codigo VARCHAR(30) NOT NULL,
    carrera_codigo VARCHAR(50) NOT NULL,
    materia_codigo VARCHAR(50) NOT NULL,
    materia_nombre VARCHAR(150) NOT NULL,
    semestre INT NOT NULL DEFAULT 1,
    syllabus_course_id VARCHAR(100) NULL,
    
    -- Datos del grupo
    grupo_codigo VARCHAR(50) NOT NULL,
    tipo_grupo VARCHAR(20) NOT NULL DEFAULT 'TA',
    es_grupo_nuevo BOOLEAN NOT NULL DEFAULT FALSE,
    
    -- Docente asignado
    docente_ci VARCHAR(30) NOT NULL,
    docente_nombre VARCHAR(150) NOT NULL,
    
    -- Auditoría
    usuario_creador VARCHAR(100) NOT NULL,
    creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    actualizado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    
    CONSTRAINT uq_asig_director_materia_grupo
        UNIQUE (gestion, sede_codigo, carrera_codigo, materia_codigo, grupo_codigo)
);

CREATE INDEX IF NOT EXISTS idx_asig_director_busq
    ON sea_materia_asignacion_director (gestion, sede_codigo, carrera_codigo);
