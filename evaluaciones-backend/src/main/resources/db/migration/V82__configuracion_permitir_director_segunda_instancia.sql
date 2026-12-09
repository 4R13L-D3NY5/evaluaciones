ALTER TABLE sea_configuracion_evaluaciones
    ADD COLUMN IF NOT EXISTS permitir_director_segunda_instancia BOOLEAN NOT NULL DEFAULT TRUE;
