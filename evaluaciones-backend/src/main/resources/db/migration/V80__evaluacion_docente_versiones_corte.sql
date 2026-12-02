-- Historial de cortes/versiones por cierre de periodo de validaciones (v1, v2, ...)
CREATE TABLE IF NOT EXISTS evaluacion_docente_corte_version (
    id BIGSERIAL PRIMARY KEY,
    gestion VARCHAR(20) NOT NULL,
    sede_codigo VARCHAR(20) NOT NULL,
    carrera_codigo VARCHAR(30) NOT NULL,
    carrera_nombre VARCHAR(255),
    version_numero INTEGER NOT NULL,
    total_materias INTEGER NOT NULL DEFAULT 0,
    materias_modificadas INTEGER NOT NULL DEFAULT 0,
    snapshot_json TEXT NOT NULL,
    generado_por VARCHAR(150),
    fecha_corte TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uk_ed_corte_version UNIQUE (gestion, sede_codigo, carrera_codigo, version_numero)
);

CREATE INDEX IF NOT EXISTS idx_ed_corte_version_lookup
    ON evaluacion_docente_corte_version (gestion, sede_codigo, carrera_codigo, version_numero DESC);
