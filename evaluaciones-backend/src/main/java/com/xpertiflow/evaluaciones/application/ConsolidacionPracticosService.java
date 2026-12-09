package com.xpertiflow.evaluaciones.application;

import com.xpertiflow.evaluaciones.api.dto.gateway.StudentItemDto;
import com.xpertiflow.evaluaciones.api.dto.sincronizacion.*;
import com.xpertiflow.evaluaciones.domain.entity.*;
import com.xpertiflow.evaluaciones.domain.enums.EstadoFlujo;
import com.xpertiflow.evaluaciones.domain.enums.ModalidadExamen;
import com.xpertiflow.evaluaciones.domain.enums.TipoParcial;
import com.xpertiflow.evaluaciones.domain.repository.*;
import com.xpertiflow.evaluaciones.infrastructure.gateway.UnitepcGatewayClient;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDateTime;
import java.util.*;
import java.util.stream.Collectors;

/**
 * Detecta asignaturas con grupo teórico (TA) cuyos exámenes se tomaron en grupos prácticos
 * (PA, PS, etc.) dentro de la misma sede, analiza cobertura/faltantes/sobrantes y permite
 * copiar/migrar las notas hacia el grupo teórico para su sincronización al SEA.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class ConsolidacionPracticosService {

    private final RolExamenRepository rolExamenRepository;
    private final CalificacionOmrRepository calificacionOmrRepository;
    private final NotaDocenteRepository notaDocenteRepository;
    private final IntentoExamenVirtualRepository intentoVirtualRepository;
    private final SalaExamenVirtualRepository salaVirtualRepository;
    private final AuditoriaEvaluacionRepository auditoriaRepository;
    private final UnitepcGatewayClient unitepcGatewayClient;

    private record NotaExtraida(
            String codigoEstudiante,
            String nombreCompleto,
            BigDecimal notaSobre60,
            BigDecimal notaSobre100,
            boolean esReprogramado,
            CalificacionOmr omrOrigen
    ) {}

    @Transactional(readOnly = true)
    public ConsolidacionPracticosReporteDto detectar(
            String sedeCodigo,
            String carreraCodigo,
            String tipoParcialParam,
            Authentication auth) {

        validarPermisos(auth);
        if (sedeCodigo == null || sedeCodigo.isBlank()) {
            throw new IllegalArgumentException("La sede institucional es obligatoria para el análisis.");
        }

        String sedeNorm = sedeCodigo.trim().toUpperCase(Locale.ROOT);
        String carreraNorm = (carreraCodigo != null && !carreraCodigo.isBlank() && !"TODAS".equalsIgnoreCase(carreraCodigo))
                ? carreraCodigo.trim()
                : null;
        TipoParcial parcialFiltro = parseTipoParcial(tipoParcialParam);

        List<RolExamen> rolesSede = (carreraNorm != null
                ? rolExamenRepository.findBySedeCodigoAndCarreraCodigo(sedeNorm, carreraNorm)
                : rolExamenRepository.findBySedeCodigo(sedeNorm))
                .stream()
                .filter(r -> r.getEstadoFlujo() != EstadoFlujo.SUSPENDIDO)
                .filter(r -> parcialFiltro == null || r.getTipoParcial() == parcialFiltro)
                .toList();

        // Agrupar estrictamente por (sede, carrera, materia, parcial)
        Map<String, List<RolExamen>> porAsignaturaParcial = rolesSede.stream()
                .collect(Collectors.groupingBy(r ->
                        r.getSedeCodigo() + "|" + r.getCarreraCodigo() + "|" + r.getMateriaCodigo()
                                + "|" + (r.getTipoParcial() != null ? r.getTipoParcial().name() : "NA"),
                        LinkedHashMap::new,
                        Collectors.toList()));

        Map<String, List<StudentItemDto>> gatewayCache = new HashMap<>();
        List<ConsolidacionTeoricoItemDto> items = new ArrayList<>();
        int exactos1a1 = 0;
        int na1Completos = 0;
        int conDiscrepancias = 0;

        for (List<RolExamen> grupoRoles : porAsignaturaParcial.values()) {
            List<RolExamen> teoricos = grupoRoles.stream().filter(this::esGrupoTeorico).toList();
            List<RolExamen> practicos = grupoRoles.stream().filter(r -> !esGrupoTeorico(r)).toList();
            if (teoricos.isEmpty() || practicos.isEmpty()) {
                continue;
            }

            Map<String, Map<String, NotaExtraida>> notasPorRolId = new HashMap<>();
            Map<String, Map<String, StudentItemDto>> nominaPorRolId = new HashMap<>();
            for (RolExamen r : grupoRoles) {
                notasPorRolId.put(r.getId(), extraerNotasRol(r));
                nominaPorRolId.put(r.getId(), mapearNomina(obtenerNominaGateway(r.getSeaGroupId(), gatewayCache)));
            }

            List<RolExamen> practicosConNotas = practicos.stream()
                    .filter(p -> !notasPorRolId.get(p.getId()).isEmpty())
                    .toList();
            if (practicosConNotas.isEmpty()) {
                continue;
            }

            // Asignar cada práctico con notas al teórico con mayor coincidencia en su nómina oficial
            Map<String, List<RolExamen>> practicosPorTeorico = new HashMap<>();
            for (RolExamen p : practicosConNotas) {
                Map<String, StudentItemDto> nominaP = nominaPorRolId.get(p.getId());
                Set<String> baseEmparejamiento = !nominaP.isEmpty()
                        ? nominaP.keySet()
                        : notasPorRolId.get(p.getId()).keySet();
                RolExamen mejorTeorico = null;
                long maxCoincidencias = 0;
                for (RolExamen t : teoricos) {
                    Map<String, StudentItemDto> nomT = nominaPorRolId.get(t.getId());
                    long coincidencias = baseEmparejamiento.stream().filter(nomT::containsKey).count();
                    if (coincidencias > maxCoincidencias) {
                        maxCoincidencias = coincidencias;
                        mejorTeorico = t;
                    }
                }
                if (mejorTeorico != null) {
                    practicosPorTeorico.computeIfAbsent(mejorTeorico.getId(), k -> new ArrayList<>()).add(p);
                }
            }

            for (RolExamen teorico : teoricos) {
                Map<String, StudentItemDto> nominaTeorico = nominaPorRolId.get(teorico.getId());
                if (nominaTeorico.isEmpty()) {
                    continue;
                }
                Map<String, NotaExtraida> notasYaEnTeorico = notasPorRolId.get(teorico.getId());

                List<RolExamen> practicosRelacionados = practicosPorTeorico.getOrDefault(teorico.getId(), List.of());

                if (practicosRelacionados.isEmpty()) {
                    continue;
                }

                // Indexar notas disponibles en los prácticos relacionados por código de estudiante
                Map<String, Map.Entry<RolExamen, NotaExtraida>> notaEnPracticoRel = new LinkedHashMap<>();
                for (RolExamen p : practicosRelacionados) {
                    for (NotaExtraida n : notasPorRolId.get(p.getId()).values()) {
                        notaEnPracticoRel.putIfAbsent(n.codigoEstudiante(), Map.entry(p, n));
                    }
                }

                List<ConsolidacionEstudianteDetalleDto> detalles = new ArrayList<>();
                int cubiertos = 0;
                int faltantes = 0;
                int sobrantes = 0;

                for (Map.Entry<String, StudentItemDto> entry : nominaTeorico.entrySet()) {
                    String codigo = entry.getKey();
                    StudentItemDto estDto = entry.getValue();
                    String nombre = estDto.getFullName() != null ? estDto.getFullName() : "ESTUDIANTE";

                    Map.Entry<RolExamen, NotaExtraida> encontrada = notaEnPracticoRel.get(codigo);
                    if (encontrada != null) {
                        cubiertos++;
                        RolExamen rolP = encontrada.getKey();
                        NotaExtraida nota = encontrada.getValue();
                        detalles.add(ConsolidacionEstudianteDetalleDto.builder()
                                .codigoEstudiante(codigo)
                                .nombreCompleto(nombre)
                                .estadoCruce("CUBIERTO")
                                .notaSobre60(nota.notaSobre60())
                                .notaSobre100(nota.notaSobre100())
                                .esReprogramado(nota.esReprogramado())
                                .rolOrigenId(rolP.getId())
                                .grupoOrigen(rolP.getGrupo())
                                .rolDestinoSugeridoId(teorico.getId())
                                .grupoDestinoSugerido(teorico.getGrupo())
                                .tieneNotaDisponible(true)
                                .detalle("Nota disponible en " + rolP.getGrupo())
                                .build());
                    } else {
                        faltantes++;
                        // Localizar al estudiante faltante en TODOS los demás grupos de esta misma sede/asignatura/parcial
                        RolExamen rolHallado = null;
                        NotaExtraida notaHallada = null;
                        for (RolExamen otro : grupoRoles) {
                            if (otro.getId().equals(teorico.getId())) continue;
                            NotaExtraida nOtro = notasPorRolId.get(otro.getId()).get(codigo);
                            if (nOtro != null) {
                                rolHallado = otro;
                                notaHallada = nOtro;
                                break;
                            }
                            if (rolHallado == null && nominaPorRolId.get(otro.getId()).containsKey(codigo)) {
                                rolHallado = otro;
                            }
                        }

                        String detalleMsg;
                        if (rolHallado != null && notaHallada != null) {
                            detalleMsg = "Localizado con nota (" + notaHallada.notaSobre100()
                                    + " pts) en " + rolHallado.getGrupo() + " (jalar desde ahí)";
                        } else if (rolHallado != null) {
                            detalleMsg = "Inscrito en " + rolHallado.getGrupo() + " pero aún sin nota registrada";
                        } else {
                            detalleMsg = "Sin nota ni inscripción en otro grupo de esta sede";
                        }

                        detalles.add(ConsolidacionEstudianteDetalleDto.builder()
                                .codigoEstudiante(codigo)
                                .nombreCompleto(nombre)
                                .estadoCruce("FALTANTE")
                                .notaSobre60(notaHallada != null ? notaHallada.notaSobre60() : null)
                                .notaSobre100(notaHallada != null ? notaHallada.notaSobre100() : null)
                                .esReprogramado(notaHallada != null && notaHallada.esReprogramado())
                                .rolOrigenId(rolHallado != null ? rolHallado.getId() : null)
                                .grupoOrigen(rolHallado != null ? rolHallado.getGrupo() : null)
                                .rolDestinoSugeridoId(teorico.getId())
                                .grupoDestinoSugerido(teorico.getGrupo())
                                .tieneNotaDisponible(notaHallada != null)
                                .detalle(detalleMsg)
                                .build());
                    }
                }

                // Sobrantes: estudiantes con nota en los prácticos relacionados que NO pertenecen a este teórico
                for (Map.Entry<String, Map.Entry<RolExamen, NotaExtraida>> entry : notaEnPracticoRel.entrySet()) {
                    String codigo = entry.getKey();
                    if (nominaTeorico.containsKey(codigo)) {
                        continue;
                    }
                    sobrantes++;
                    RolExamen rolP = entry.getValue().getKey();
                    NotaExtraida nota = entry.getValue().getValue();

                    RolExamen teoricoCorrecto = teoricos.stream()
                            .filter(t -> !t.getId().equals(teorico.getId())
                                    && nominaPorRolId.get(t.getId()).containsKey(codigo))
                            .findFirst()
                            .orElse(null);

                    String detalleMsg = teoricoCorrecto != null
                            ? "Pertenece al grupo teórico " + teoricoCorrecto.getGrupo() + " (en esta misma sede)"
                            : "No figura en la nómina de ningún grupo teórico de esta materia/sede";

                    detalles.add(ConsolidacionEstudianteDetalleDto.builder()
                            .codigoEstudiante(codigo)
                            .nombreCompleto(nota.nombreCompleto())
                            .estadoCruce("SOBRANTE")
                            .notaSobre60(nota.notaSobre60())
                            .notaSobre100(nota.notaSobre100())
                            .esReprogramado(nota.esReprogramado())
                            .rolOrigenId(rolP.getId())
                            .grupoOrigen(rolP.getGrupo())
                            .rolDestinoSugeridoId(teoricoCorrecto != null ? teoricoCorrecto.getId() : null)
                            .grupoDestinoSugerido(teoricoCorrecto != null ? teoricoCorrecto.getGrupo() : null)
                            .tieneNotaDisponible(true)
                            .detalle(detalleMsg)
                            .build());
                }

                // Determinar caso (1:1 exacto vs N:1 completo vs con faltantes/sobrantes)
                String caso = "CON_FALTANTES_O_SOBRANTES";
                if (practicosRelacionados.size() == 1 && faltantes == 0 && sobrantes == 0) {
                    RolExamen unicoP = practicosRelacionados.get(0);
                    Set<String> setP = nominaPorRolId.get(unicoP.getId()).isEmpty()
                            ? notasPorRolId.get(unicoP.getId()).keySet()
                            : nominaPorRolId.get(unicoP.getId()).keySet();
                    if (setP.equals(nominaTeorico.keySet())) {
                        caso = "EXACTO_1_A_1";
                        exactos1a1++;
                    } else {
                        caso = "N_A_1_COMPLETO";
                        na1Completos++;
                    }
                } else if (faltantes == 0 && sobrantes == 0) {
                    caso = "N_A_1_COMPLETO";
                    na1Completos++;
                } else {
                    conDiscrepancias++;
                }

                List<ConsolidacionPracticoOrigenDto> practicosDtos = practicosRelacionados.stream()
                        .map(p -> {
                            Map<String, NotaExtraida> nP = notasPorRolId.get(p.getId());
                            int coinciden = (int) nP.keySet().stream().filter(nominaTeorico::containsKey).count();
                            return ConsolidacionPracticoOrigenDto.builder()
                                    .rolPracticoId(p.getId())
                                    .grupo(p.getGrupo())
                                    .seaGroupId(p.getSeaGroupId())
                                    .modalidad(p.getModalidad() != null ? p.getModalidad().name() : "DESCONOCIDA")
                                    .totalInscritos(nominaPorRolId.get(p.getId()).size())
                                    .totalCalificados(nP.size())
                                    .coincidenConTeorico(coinciden)
                                    .build();
                        })
                        .toList();

                detalles.sort(Comparator.comparing(ConsolidacionEstudianteDetalleDto::getEstadoCruce)
                        .thenComparing(ConsolidacionEstudianteDetalleDto::getCodigoEstudiante));

                items.add(ConsolidacionTeoricoItemDto.builder()
                        .rolTeoricoId(teorico.getId())
                        .sedeCodigo(teorico.getSedeCodigo())
                        .carreraCodigo(teorico.getCarreraCodigo())
                        .carreraNombre(teorico.getCarreraNombre())
                        .materiaCodigo(teorico.getMateriaCodigo())
                        .materiaNombre(teorico.getMateriaNombre())
                        .grupoTeorico(teorico.getGrupo())
                        .tipoParcial(teorico.getTipoParcial() != null ? teorico.getTipoParcial().getValor() : "")
                        .estadoFlujoTeorico(teorico.getEstadoFlujo() != null ? teorico.getEstadoFlujo().getValor() : "")
                        .modalidadTeorico(teorico.getModalidad() != null ? teorico.getModalidad().name() : "PRESENCIAL_CARTILLA")
                        .totalInscritosTeorico(nominaTeorico.size())
                        .totalNotasYaEnTeorico(notasYaEnTeorico.size())
                        .casoConsolidacion(caso)
                        .totalCubiertos(cubiertos)
                        .totalFaltantes(faltantes)
                        .totalSobrantes(sobrantes)
                        .practicosOrigen(practicosDtos)
                        .detallesEstudiantes(detalles)
                        .build());
            }
        }

        items.sort(Comparator.comparing(ConsolidacionTeoricoItemDto::getMateriaCodigo)
                .thenComparing(ConsolidacionTeoricoItemDto::getGrupoTeorico));

        return ConsolidacionPracticosReporteDto.builder()
                .sedeCodigo(sedeNorm)
                .carreraCodigo(carreraNorm)
                .tipoParcial(tipoParcialParam)
                .totalTeoricosAnalizados(items.size())
                .totalExactos1a1(exactos1a1)
                .totalNa1Completos(na1Completos)
                .totalConDiscrepancias(conDiscrepancias)
                .items(items)
                .build();
    }

    @Transactional
    public MigrarPracticosATeoricoResultadoDto migrar(
            MigrarPracticosATeoricoRequestDto request,
            Authentication auth,
            String ipOrigen) {

        String usuario = validarPermisos(auth);
        String ipValida = (ipOrigen != null && !ipOrigen.isBlank()) ? ipOrigen : "127.0.0.1";

        RolExamen teorico = rolExamenRepository.findById(request.getRolTeoricoId())
                .orElseThrow(() -> new IllegalArgumentException("Rol teórico no encontrado: " + request.getRolTeoricoId()));

        if (request.getRolPracticoIds() == null || request.getRolPracticoIds().isEmpty()) {
            throw new IllegalArgumentException("Debe indicar al menos un grupo práctico de origen.");
        }

        List<RolExamen> practicos = rolExamenRepository.findAllById(request.getRolPracticoIds());
        for (RolExamen p : practicos) {
            if (!Objects.equals(p.getSedeCodigo(), teorico.getSedeCodigo())
                    || !Objects.equals(p.getMateriaCodigo(), teorico.getMateriaCodigo())
                    || !Objects.equals(p.getTipoParcial(), teorico.getTipoParcial())) {
                throw new IllegalStateException("Todos los grupos prácticos deben pertenecer a la misma sede, materia y parcial que el grupo teórico.");
            }
        }

        Map<String, StudentItemDto> nominaTeorico = mapearNomina(
                obtenerNominaGateway(teorico.getSeaGroupId(), new HashMap<>()));
        Set<String> filtroEstudiantes = (request.getCodigosEstudiantesPermitidos() != null
                && !request.getCodigosEstudiantesPermitidos().isEmpty())
                ? request.getCodigosEstudiantesPermitidos().stream().map(String::trim).collect(Collectors.toSet())
                : null;
        boolean sobrescribir = Boolean.TRUE.equals(request.getSobrescribirExistentes());

        int migrados = 0;
        int omitidos = 0;
        List<String> errores = new ArrayList<>();
        List<String> detalles = new ArrayList<>();
        Set<String> yaProcesados = new HashSet<>();

        for (RolExamen p : practicos) {
            Map<String, NotaExtraida> notasP = extraerNotasRol(p);
            for (NotaExtraida nota : notasP.values()) {
                String codigo = nota.codigoEstudiante();
                if (!nominaTeorico.containsKey(codigo) || !yaProcesados.add(codigo)) {
                    continue;
                }
                if (filtroEstudiantes != null && !filtroEstudiantes.contains(codigo)) {
                    continue;
                }
                try {
                    boolean guardado = copiarNotaHaciaTeorico(teorico, p, nota, sobrescribir, usuario);
                    if (guardado) {
                        migrados++;
                        detalles.add(codigo + " (" + nota.notaSobre100() + " pts) <- " + p.getGrupo());
                    } else {
                        omitidos++;
                    }
                } catch (Exception ex) {
                    errores.add(codigo + ": " + ex.getMessage());
                }
            }
        }

        if (migrados > 0) {
            String estadoPrevio = teorico.getEstadoFlujo() != null ? teorico.getEstadoFlujo().getValor() : "PROGRAMADO";
            if (teorico.getEstadoFlujo() != EstadoFlujo.CALIFICADO && teorico.getEstadoFlujo() != EstadoFlujo.CONFIRMADO) {
                teorico.setEstadoFlujo(EstadoFlujo.CALIFICADO);
            }
            teorico.setSincronizadoSea(false);
            rolExamenRepository.save(teorico);

            auditoriaRepository.save(AuditoriaEvaluacion.builder()
                    .rolExamen(teorico)
                    .etapaOrigen(estadoPrevio)
                    .etapaDestino(teorico.getEstadoFlujo().getValor())
                    .accion("CONSOLIDACION_NOTAS_PRACTICO_A_TEORICO")
                    .usuario(usuario)
                    .ipOrigen(ipValida)
                    .detallesJson("Migradas " + migrados + " notas desde grupos prácticos hacia " + teorico.getGrupo())
                    .build());
        }

        return MigrarPracticosATeoricoResultadoDto.builder()
                .rolTeoricoId(teorico.getId())
                .grupoTeorico(teorico.getGrupo())
                .migrados(migrados)
                .omitidos(omitidos)
                .errores(errores)
                .detalles(detalles)
                .build();
    }

    private boolean copiarNotaHaciaTeorico(
            RolExamen teorico,
            RolExamen practicoOrigen,
            NotaExtraida nota,
            boolean sobrescribir,
            String usuario) {

        ModalidadExamen modalidadDest = teorico.getModalidad();
        if (modalidadDest == ModalidadExamen.PRESENCIAL_SIN_CARTILLA) {
            Optional<NotaDocente> existenteOpt = notaDocenteRepository
                    .findByRolExamenIdAndCodigoEstudiante(teorico.getId(), nota.codigoEstudiante());
            if (existenteOpt.isPresent() && !sobrescribir) {
                return false;
            }
            NotaDocente nd = existenteOpt.orElseGet(NotaDocente::new);
            nd.setRolExamenId(teorico.getId());
            nd.setCodigoEstudiante(nota.codigoEstudiante());
            nd.setEstudianteNombreCompleto(nota.nombreCompleto());
            nd.setNotaSobre60(nota.notaSobre60());
            nd.setNotaSobre100(nota.notaSobre100());
            nd.setEsReprogramado(nota.esReprogramado());
            nd.setGuardadoPor(usuario + " [Copiado desde " + practicoOrigen.getGrupo() + "]");
            nd.setGuardadoEn(LocalDateTime.now());
            nd.setSincronizadoSea(false);
            nd.setFechaSincronizacionSea(null);
            nd.setSincronizadoSeaPor(null);
            notaDocenteRepository.save(nd);
            return true;
        }

        Optional<CalificacionOmr> existenteOmrOpt = calificacionOmrRepository
                .findByRolExamenIdAndCodigoEstudiante(teorico.getId(), nota.codigoEstudiante());
        if (existenteOmrOpt.isPresent() && !sobrescribir) {
            return false;
        }

        CalificacionOmr cal = existenteOmrOpt.orElseGet(CalificacionOmr::new);
        CalificacionOmr origen = nota.omrOrigen();
        cal.setRolExamenId(teorico.getId());
        cal.setCodigoEstudiante(nota.codigoEstudiante());
        cal.setEstudianteNombreCompleto(nota.nombreCompleto());
        cal.setLetraVariante(origen != null && origen.getLetraVariante() != null ? origen.getLetraVariante() : "A");
        cal.setTotalReactivos(origen != null && origen.getTotalReactivos() != null ? origen.getTotalReactivos() : 60);
        cal.setAciertos(origen != null && origen.getAciertos() != null ? origen.getAciertos() : 0);
        cal.setFallos(origen != null && origen.getFallos() != null ? origen.getFallos() : 0);
        cal.setBlancos(origen != null && origen.getBlancos() != null ? origen.getBlancos() : 0);
        cal.setDoblesMarcas(origen != null && origen.getDoblesMarcas() != null ? origen.getDoblesMarcas() : 0);
        cal.setNotaSobre60(nota.notaSobre60());
        cal.setNotaSobre100(nota.notaSobre100());
        cal.setEstadoCalificacion(origen != null && origen.getEstadoCalificacion() != null ? origen.getEstadoCalificacion() : "CALIFICADO");
        cal.setRespuestasDetectadasJson(origen != null && origen.getRespuestasDetectadasJson() != null ? origen.getRespuestasDetectadasJson() : "{}");
        cal.setProcesadoPor(usuario + " [Copiado desde " + practicoOrigen.getGrupo() + "]");
        cal.setEsReprogramado(nota.esReprogramado());
        cal.setSincronizadoSea(false);
        cal.setFechaSincronizacionSea(null);
        cal.setSincronizadoSeaPor(null);
        calificacionOmrRepository.save(cal);
        return true;
    }

    private Map<String, NotaExtraida> extraerNotasRol(RolExamen rol) {
        Map<String, NotaExtraida> mapa = new LinkedHashMap<>();
        ModalidadExamen mod = rol.getModalidad();

        if (mod == ModalidadExamen.PRESENCIAL_SIN_CARTILLA) {
            for (NotaDocente nd : notaDocenteRepository.findByRolExamenId(rol.getId())) {
                if (nd.getCodigoEstudiante() == null || nd.getNotaSobre100() == null) continue;
                String cod = nd.getCodigoEstudiante().trim();
                mapa.put(cod, new NotaExtraida(
                        cod,
                        nd.getEstudianteNombreCompleto(),
                        nd.getNotaSobre60() != null ? nd.getNotaSobre60() : BigDecimal.ZERO,
                        nd.getNotaSobre100(),
                        Boolean.TRUE.equals(nd.getEsReprogramado()),
                        null));
            }
            return mapa;
        }

        if (mod == ModalidadExamen.VIRTUAL) {
            List<SalaExamenVirtual> salas = salaVirtualRepository.findByRolExamenIdOrderByCreadoEnDesc(rol.getId());
            if (!salas.isEmpty()) {
                for (IntentoExamenVirtual iv : intentoVirtualRepository.findBySalaIdOrderByCodigoEstudianteAsc(salas.get(0).getId())) {
                    if (iv.getCodigoEstudiante() == null || iv.getNotaSobre100() == null) continue;
                    String cod = iv.getCodigoEstudiante().trim();
                    BigDecimal n100 = iv.getNotaSobre100();
                    BigDecimal n60 = n100.multiply(BigDecimal.valueOf(60)).divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP);
                    mapa.putIfAbsent(cod, new NotaExtraida(
                            cod,
                            iv.getNombreEstudiante() != null ? iv.getNombreEstudiante() : "ESTUDIANTE",
                            n60,
                            n100,
                            false,
                            null));
                }
            }
            return mapa;
        }

        for (CalificacionOmr cal : calificacionOmrRepository.findByRolExamenIdOrderByCodigoEstudianteAsc(rol.getId())) {
            if (cal.getCodigoEstudiante() == null || cal.getNotaSobre100() == null) continue;
            String cod = cal.getCodigoEstudiante().trim();
            mapa.put(cod, new NotaExtraida(
                    cod,
                    cal.getEstudianteNombreCompleto(),
                    cal.getNotaSobre60() != null ? cal.getNotaSobre60() : BigDecimal.ZERO,
                    cal.getNotaSobre100(),
                    Boolean.TRUE.equals(cal.getEsReprogramado()),
                    cal));
        }
        return mapa;
    }

    private boolean esGrupoTeorico(RolExamen rol) {
        if (rol.getTipoClase() != null && !rol.getTipoClase().isBlank()) {
            return "TEORICO".equalsIgnoreCase(rol.getTipoClase().trim())
                    || "TEÓRICO".equalsIgnoreCase(rol.getTipoClase().trim());
        }
        String grupo = rol.getGrupo() != null ? rol.getGrupo().trim().toUpperCase(Locale.ROOT) : "";
        return grupo.startsWith("T");
    }

    private List<StudentItemDto> obtenerNominaGateway(String seaGroupId, Map<String, List<StudentItemDto>> cache) {
        if (seaGroupId == null || seaGroupId.isBlank()) {
            return List.of();
        }
        return cache.computeIfAbsent(seaGroupId, id -> {
            try {
                List<StudentItemDto> lista = unitepcGatewayClient.getStudentsByGroup(id);
                return lista != null ? lista : List.of();
            } catch (Exception ex) {
                log.warn("No se pudo obtener nómina Gateway para groupId={}: {}", id, ex.getMessage());
                return List.of();
            }
        });
    }

    private Map<String, StudentItemDto> mapearNomina(List<StudentItemDto> estudiantes) {
        Map<String, StudentItemDto> mapa = new LinkedHashMap<>();
        for (StudentItemDto s : estudiantes) {
            if (s.getStudentCode() != null && !s.getStudentCode().isBlank()) {
                mapa.putIfAbsent(s.getStudentCode().trim(), s);
            }
        }
        return mapa;
    }

    private TipoParcial parseTipoParcial(String param) {
        if (param == null || param.isBlank() || "TODOS".equalsIgnoreCase(param)) {
            return null;
        }
        return switch (param.trim().toUpperCase(Locale.ROOT)) {
            case "PRIMER_PARCIAL", "1P" -> TipoParcial.PRIMER_PARCIAL;
            case "SEGUNDO_PARCIAL", "2P" -> TipoParcial.SEGUNDO_PARCIAL;
            case "FINAL", "FIN" -> TipoParcial.FINAL;
            case "SEGUNDA_INSTANCIA", "2I" -> TipoParcial.SEGUNDA_INSTANCIA;
            default -> null;
        };
    }

    private String validarPermisos(Authentication auth) {
        if (auth == null || !auth.isAuthenticated()) {
            throw new AccessDeniedException("Se requiere autenticación.");
        }
        boolean autorizado = auth.getAuthorities().stream()
                .anyMatch(a -> "ROLE_ADMINISTRADOR_SISTEMA".equals(a.getAuthority())
                        || "ROLE_RESPONSABLE_EVALUACIONES".equals(a.getAuthority()));
        if (!autorizado) {
            throw new AccessDeniedException("No cuenta con permisos para consolidar notas de prácticos a teórico.");
        }
        return auth.getName();
    }
}
