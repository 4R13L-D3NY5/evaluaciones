-- Alinea el banco requerido de 2da Instancia a 120 preguntas (30/60/30) preservando las demás cuotas configuradas
DO $$
BEGIN
    IF to_regclass('public.sea_configuracion_evaluaciones') IS NOT NULL THEN
        UPDATE sea_configuracion_evaluaciones
        SET estructura_preguntas_json = (
            estructura_preguntas_json::jsonb || jsonb_build_object(
                '2DA_INSTANCIA',
                COALESCE(estructura_preguntas_json::jsonb -> '2DA_INSTANCIA', '{}'::jsonb)
                    || '{"bancoTotal":120,"bancoFacil":30,"bancoMedio":60,"bancoDificil":30,"bancoG1":30,"bancoG2":60,"bancoG3":30}'::jsonb
            )
        )::text
        WHERE estructura_preguntas_json IS NOT NULL
          AND btrim(estructura_preguntas_json) <> ''
          AND left(btrim(estructura_preguntas_json), 1) = '{'
          AND COALESCE((estructura_preguntas_json::jsonb -> '2DA_INSTANCIA' ->> 'bancoTotal')::int, 0) IN (0, 60, 100);
    END IF;
END $$;
