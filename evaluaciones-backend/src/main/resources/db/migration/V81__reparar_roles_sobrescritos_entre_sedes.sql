-- Migración V81: Reparación automática e idempotente de roles de examen sobrescritos entre sedes
-- por importación sin filtro de sede/carrera.
-- 1) Si la sede original ya creó un nuevo rol (ej. VALIDADO o con examen cargado), lo conserva intacto
--    y le transfiere el banco/verificación del rol original si el nuevo aún no tenía uno.
-- 2) Si la sede original no creó un nuevo rol, restaura el rol original (sede, grupo, docente, fecha, estado y banco)
--    y preserva la programación de la sede importadora (ej. CBA) en su propio ID.

DO $$
DECLARE
    rec RECORD;
    v_orig_group_id VARCHAR(64);
    v_orig_fecha DATE;
    v_orig_sede_cod VARCHAR(10);
    v_orig_sede_nom VARCHAR(100);
    v_orig_car_cod VARCHAR(30);
    v_orig_car_nom VARCHAR(150);
    v_orig_doc_nom VARCHAR(150);
    v_orig_doc_ci VARCHAR(30);
    v_orig_campus VARCHAR(100);
    v_orig_aula VARCHAR(50);
    v_nuevo_id VARCHAR(64);
    v_nuevo_estado VARCHAR(30);
    v_nuevo_tiene_banco BOOLEAN;
    v_viejo_tiene_banco BOOLEAN;
    v_cba_id VARCHAR(64);
    v_fecha_txt TEXT;
BEGIN
    FOR rec IN
        SELECT r.*
        FROM sea_roles_evaluaciones r
        WHERE r.sea_group_id IS NOT NULL
          AND r.id ~ '^ROL-[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}-'
          AND r.id NOT LIKE 'ROL-' || r.sea_group_id || '-%'
    LOOP
        v_orig_group_id := substring(rec.id FROM '^ROL-([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})-');

        -- Buscar si la sede original ya creó un registro nuevo para ese sea_group_id y parcial
        SELECT n.id, n.estado_flujo
        INTO v_nuevo_id, v_nuevo_estado
        FROM sea_roles_evaluaciones n
        WHERE n.sea_group_id = v_orig_group_id
          AND n.tipo_parcial = rec.tipo_parcial
          AND n.id <> rec.id
          AND n.estado_flujo <> 'SUSPENDIDO'
        ORDER BY n.version DESC, n.creado_en DESC
        LIMIT 1;

        IF v_nuevo_id IS NOT NULL THEN
            -- Caso A: Ya existe un rol nuevo en la sede original -> conservarlo intacto
            SELECT EXISTS(SELECT 1 FROM sea_bancos_preguntas b WHERE b.rol_examen_id = v_nuevo_id)
            INTO v_nuevo_tiene_banco;

            SELECT EXISTS(SELECT 1 FROM sea_bancos_preguntas b WHERE b.rol_examen_id = rec.id)
            INTO v_viejo_tiene_banco;

            -- Si el nuevo aún no tiene banco pero el viejo sí tenía, transferir el banco al nuevo
            IF NOT v_nuevo_tiene_banco AND v_viejo_tiene_banco THEN
                UPDATE sea_bancos_preguntas
                SET rol_examen_id = v_nuevo_id
                WHERE rol_examen_id = rec.id;

                UPDATE sea_verificaciones_examenes
                SET rol_examen_id = v_nuevo_id
                WHERE rol_examen_id = rec.id
                  AND NOT EXISTS (SELECT 1 FROM sea_verificaciones_examenes v2 WHERE v2.rol_examen_id = v_nuevo_id);

                UPDATE sea_documentos_examen_sin_cartilla
                SET rol_examen_id = v_nuevo_id
                WHERE rol_examen_id = rec.id
                  AND NOT EXISTS (SELECT 1 FROM sea_documentos_examen_sin_cartilla d2 WHERE d2.rol_examen_id = v_nuevo_id);

                IF v_nuevo_estado = 'PROGRAMADO' AND rec.estado_flujo = 'VALIDADO' THEN
                    UPDATE sea_roles_evaluaciones
                    SET estado_flujo = 'VALIDADO',
                        hash_encriptacion = COALESCE(hash_encriptacion, rec.hash_encriptacion),
                        fecha_validacion = COALESCE(fecha_validacion, rec.fecha_validacion)
                    WHERE id = v_nuevo_id;
                END IF;

                -- Dejar la fila importada de la sede destino (ej. CBA) en PROGRAMADO sin el hash del banco transferido
                UPDATE sea_roles_evaluaciones
                SET estado_flujo = 'PROGRAMADO',
                    hash_encriptacion = NULL,
                    fecha_validacion = NULL
                WHERE id = rec.id
                  AND estado_flujo = 'VALIDADO';
            END IF;
        ELSE
            -- Caso B: No existe rol nuevo en la sede original -> recuperar datos originales desde parciales previos o ID
            v_orig_sede_cod := NULL;
            SELECT p.sede_codigo, p.sede_nombre, p.carrera_codigo, p.carrera_nombre,
                   p.docente_nombre, p.docente_ci, p.campus, p.aula
            INTO v_orig_sede_cod, v_orig_sede_nom, v_orig_car_cod, v_orig_car_nom,
                 v_orig_doc_nom, v_orig_doc_ci, v_orig_campus, v_orig_aula
            FROM sea_roles_evaluaciones p
            WHERE p.sea_group_id = v_orig_group_id
              AND p.id <> rec.id
            ORDER BY p.creado_en DESC
            LIMIT 1;

            -- Intentar recuperar fecha original desde auditoría ("Cambio de fecha: YYYY-MM-DD -> ...") o del ID
            SELECT substring(a.detalles_json FROM 'Cambio de fecha: ([0-9]{4}-[0-9]{2}-[0-9]{2}) ->')
            INTO v_fecha_txt
            FROM sea_auditoria_evaluaciones a
            WHERE a.rol_examen_id = rec.id
              AND a.detalles_json LIKE '%Cambio de fecha:%'
            ORDER BY a.fecha_evento ASC
            LIMIT 1;

            IF v_fecha_txt IS NULL THEN
                v_fecha_txt := substring(rec.id FROM '-([0-9]{4}-[0-9]{2}-[0-9]{2})(?:-V[0-9]+)?$');
            END IF;

            IF v_orig_sede_cod IS NOT NULL AND v_fecha_txt IS NOT NULL THEN
                v_orig_fecha := v_fecha_txt::DATE;

                -- Preservar la programación de la sede importadora (ej. CBA) en su propio ID si aún no existe
                v_cba_id := 'ROL-' || rec.sea_group_id || '-' ||
                    CASE rec.tipo_parcial
                        WHEN '1er Parcial' THEN '1P'
                        WHEN '2do Parcial' THEN '2P'
                        WHEN 'Final' THEN 'FIN'
                        ELSE '2I'
                    END || '-' || to_char(rec.fecha, 'YYYY-MM-DD');

                IF NOT EXISTS (SELECT 1 FROM sea_roles_evaluaciones x WHERE x.id = v_cba_id) THEN
                    INSERT INTO sea_roles_evaluaciones (
                        id, sea_group_id, sea_syllabus_course_id, sede_codigo, sede_nombre,
                        carrera_codigo, carrera_nombre, materia_codigo, materia_nombre,
                        semestre, grupo, tipo_clase, docente_nombre, docente_ci,
                        tipo_parcial, modalidad, con_cartilla, estado_flujo,
                        semana, dia, fecha, fecha_display, horario, aula, campus, version
                    ) VALUES (
                        v_cba_id, rec.sea_group_id, rec.sea_syllabus_course_id, rec.sede_codigo, rec.sede_nombre,
                        rec.carrera_codigo, rec.carrera_nombre, rec.materia_codigo, rec.materia_nombre,
                        rec.semestre, rec.grupo, rec.tipo_clase, rec.docente_nombre, rec.docente_ci,
                        rec.tipo_parcial, rec.modalidad, rec.con_cartilla, 'PROGRAMADO',
                        rec.semana, rec.dia, rec.fecha, rec.fecha_display, rec.horario, rec.aula, rec.campus, 1
                    );
                END IF;

                -- Restaurar el rol original con su sede, grupo, docente, fecha y banco intacto
                UPDATE sea_roles_evaluaciones
                SET sea_group_id = v_orig_group_id,
                    sede_codigo = v_orig_sede_cod,
                    sede_nombre = COALESCE(v_orig_sede_nom, sede_nombre),
                    carrera_codigo = COALESCE(v_orig_car_cod, carrera_codigo),
                    carrera_nombre = COALESCE(v_orig_car_nom, carrera_nombre),
                    docente_nombre = COALESCE(v_orig_doc_nom, docente_nombre),
                    docente_ci = COALESCE(v_orig_doc_ci, docente_ci),
                    campus = COALESCE(v_orig_campus, campus),
                    aula = COALESCE(v_orig_aula, aula),
                    fecha = v_orig_fecha,
                    fecha_display = to_char(v_orig_fecha, 'DD/MM/YYYY')
                WHERE id = rec.id;
            END IF;
        END IF;
    END LOOP;
END $$;
