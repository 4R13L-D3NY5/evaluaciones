package com.xpertiflow.evaluaciones.application.evaluaciondocente;

import com.xpertiflow.evaluaciones.api.dto.evaluaciondocente.*;
import com.xpertiflow.evaluaciones.api.dto.gateway.CourseDto;
import com.xpertiflow.evaluaciones.config.AppProperties;
import com.xpertiflow.evaluaciones.domain.entity.*;
import com.xpertiflow.evaluaciones.domain.repository.AuditoriaUsuarioRepository;
import com.xpertiflow.evaluaciones.domain.repository.ConfiguracionEvaluacionesRepository;
import com.xpertiflow.evaluaciones.domain.repository.DocenteRatificacionRepository;
import com.xpertiflow.evaluaciones.domain.repository.EvaluacionDocenteObservacionTerceroRepository;
import com.xpertiflow.evaluaciones.domain.repository.EvaluacionDocenteRegistroRepository;
import com.xpertiflow.evaluaciones.domain.repository.EvaluacionDocenteValidacionRolRepository;
import com.xpertiflow.evaluaciones.domain.repository.EvaluacionEstudianteRegistroRepository;
import com.xpertiflow.evaluaciones.domain.repository.EvaluacionEstudianteRespuestaRepository;
import com.xpertiflow.evaluaciones.domain.repository.EvaluacionInstrumentoRepository;
import com.xpertiflow.evaluaciones.domain.repository.MateriaAsignacionDirectorRepository;
import com.xpertiflow.evaluaciones.domain.repository.MateriaProyeccionEstadoRepository;
import com.xpertiflow.evaluaciones.domain.repository.RolExamenRepository;
import com.xpertiflow.evaluaciones.domain.repository.UsuarioSistemaRepository;
import com.xpertiflow.evaluaciones.infrastructure.gateway.UnitepcGatewayClient;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.time.LocalDateTime;
import java.util.*;
import java.util.stream.Collectors;

@Slf4j
@Service
@RequiredArgsConstructor
public class EvaluacionDocenteReportesService {

    private final EvaluacionDocenteEstudianteService evaluacionDocenteEstudianteService;
    private final DocenteRatificacionRepository docenteRatificacionRepository;
    private final ConfiguracionEvaluacionesRepository configuracionEvaluacionesRepository;
    private final UsuarioSistemaRepository usuarioRepository;
    private final AuditoriaUsuarioRepository auditoriaUsuarioRepository;
    private final RolExamenRepository rolExamenRepository;
    private final EvaluacionDocenteRegistroRepository docenteRegistroRepository;
    private final EvaluacionEstudianteRegistroRepository estudianteRegistroRepository;
    private final EvaluacionEstudianteRespuestaRepository estudianteRespuestaRepository;
    private final EvaluacionDocenteObservacionTerceroRepository observacionTerceroRepository;
    private final EvaluacionInstrumentoRepository instrumentoRepository;
    private final EvaluacionDocenteValidacionRolRepository validacionRolRepository;
    private final MateriaAsignacionDirectorRepository asignacionDirectorRepository;
    private final MateriaProyeccionEstadoRepository materiaProyeccionEstadoRepository;
    private final UnitepcGatewayClient unitepcGatewayClient;
    private final AppProperties appProperties;

    /**
     * Consulta el estado del período de evaluación docente (abierto o cerrado).
     */
    @Transactional(readOnly = true)
    public boolean obtenerEstadoPeriodo() {
        return configuracionEvaluacionesRepository.findById((short) 1)
                .map(ConfiguracionEvaluaciones::getPeriodoEvaluacionDocenteAbierto)
                .orElse(true);
    }

    /**
     * Conmuta el estado del período de evaluación docente (exclusivo Administrador).
     */
    @Transactional
    public boolean conmutarPeriodoEvaluacion(boolean abierto, Authentication authentication, String ipOrigen) {
        ConfiguracionEvaluaciones config = configuracionEvaluacionesRepository.findById((short) 1)
                .orElseGet(() -> {
                    ConfiguracionEvaluaciones c = new ConfiguracionEvaluaciones();
                    c.setId((short) 1);
                    return c;
                });
        config.setPeriodoEvaluacionDocenteAbierto(abierto);
        config.setActualizadoEn(LocalDateTime.now());
        String actor = authentication != null ? authentication.getName() : "ADMIN";
        config.setActualizadoPor(actor);
        configuracionEvaluacionesRepository.save(config);

        AuditoriaUsuario auditoria = new AuditoriaUsuario();
        auditoria.setAccion("PERIODO_EVALUACION_DOCENTE_CONMUTADO");
        auditoria.setRealizadoPor(actor);
        auditoria.setDetalle("Se " + (abierto ? "ABRIO" : "CERRO") + " el periodo de evaluacion docente institucional");
        auditoria.setIpOrigen(ipOrigen != null && !ipOrigen.isBlank() ? ipOrigen : "127.0.0.1");
        auditoria.setFechaEvento(LocalDateTime.now());
        auditoriaUsuarioRepository.save(auditoria);

        log.info("Período de evaluación docente conmutado a abierto={} por {}", abierto, actor);
        return abierto;
    }

    /**
     * Reporte de Ratificación de Docentes por Materia.
     * Regla institucional:
     * - Nota Final (Director 50% + Estudiantes 50%) >= 71.00 -> RATIFICADO
     * - Nota Final <= 70.99 -> NO_RATIFICADO
     */
    @Transactional
    public List<DocenteRatificacionMateriaDto> listarReporteRatificados(
            String gestion, String sedeCodigo, String carreraCodigo, String estadoFiltro) {

        if (sedeCodigo == null || sedeCodigo.isBlank()) {
            return Collections.emptyList();
        }

        // Obtener carreras a procesar
        List<String> carreras = new ArrayList<>();
        if (carreraCodigo != null && !carreraCodigo.isBlank() && !"TODAS".equalsIgnoreCase(carreraCodigo)) {
            carreras.add(carreraCodigo.trim());
        } else {
            List<RolExamen> rolesSede = rolExamenRepository.findBySedeCodigo(sedeCodigo.trim());
            rolesSede.stream()
                    .map(RolExamen::getCarreraCodigo)
                    .filter(c -> c != null && !c.isBlank())
                    .distinct()
                    .forEach(carreras::add);
        }

        List<DocenteRatificacionMateriaDto> resultado = new ArrayList<>();

        for (String carCod : carreras) {
            List<EvaluacionConsolidadaDocenteMateriaDto> consolidados =
                    evaluacionDocenteEstudianteService.listarResumenConsolidado(sedeCodigo.trim(), carCod, gestion);

            for (EvaluacionConsolidadaDocenteMateriaDto c : consolidados) {
                BigDecimal notaDir = c.getDirectorPuntos50() != null ? c.getDirectorPuntos50() : BigDecimal.ZERO;
                BigDecimal notaEst = c.getEstudiantesPuntos50() != null ? c.getEstudiantesPuntos50() : BigDecimal.ZERO;
                BigDecimal notaTotal = notaDir.add(notaEst).setScale(2, RoundingMode.HALF_UP);

                // Regla oficial: >= 71 RATIFICADO, <= 70 NO_RATIFICADO
                String estadoCalc = notaTotal.compareTo(BigDecimal.valueOf(71)) >= 0 ? "RATIFICADO" : "NO_RATIFICADO";

                String docCi = c.getDocenteCi() != null ? c.getDocenteCi().trim() : "";
                String matCod = c.getMateriaCodigo() != null ? c.getMateriaCodigo().trim() : "";

                Optional<DocenteRatificacion> optR = docenteRatificacionRepository
                        .findByGestionAndSedeCodigoAndCarreraCodigoAndMateriaCodigoAndDocenteCi(
                                c.getGestion(), c.getSedeCodigo(), c.getCarreraCodigo(), matCod, docCi);

                DocenteRatificacion r;
                if (optR.isPresent()) {
                    r = optR.get();
                    r.setNotaDirector(notaDir);
                    r.setNotaEstudiantes(notaEst);
                    r.setNotaFinal(notaTotal);
                    r.setEstadoCalculado(estadoCalc);
                    if (!r.isEsModificadoManualmente()) {
                        r.setEstadoDefinitivo(estadoCalc);
                    }
                    r = docenteRatificacionRepository.save(r);
                } else {
                    r = DocenteRatificacion.builder()
                            .gestion(c.getGestion())
                            .sedeCodigo(c.getSedeCodigo())
                            .carreraCodigo(c.getCarreraCodigo())
                            .materiaCodigo(matCod)
                            .materiaNombre(c.getMateriaNombre())
                            .grupoCodigo(c.getGrupoCodigo() != null ? c.getGrupoCodigo() : "")
                            .docenteCi(docCi)
                            .docenteNombre(c.getDocenteNombre())
                            .notaDirector(notaDir)
                            .notaEstudiantes(notaEst)
                            .notaFinal(notaTotal)
                            .estadoCalculado(estadoCalc)
                            .estadoDefinitivo(estadoCalc)
                            .esModificadoManualmente(false)
                            .build();
                    r = docenteRatificacionRepository.save(r);
                }

                // Filtrar si se solicitó estadoFiltro (RATIFICADO o NO_RATIFICADO)
                if (estadoFiltro != null && !estadoFiltro.isBlank() && !"TODOS".equalsIgnoreCase(estadoFiltro)) {
                    if (!r.getEstadoDefinitivo().equalsIgnoreCase(estadoFiltro.trim())) {
                        continue;
                    }
                }

                resultado.add(DocenteRatificacionMateriaDto.builder()
                        .id(r.getId())
                        .gestion(r.getGestion())
                        .sedeCodigo(r.getSedeCodigo())
                        .carreraCodigo(r.getCarreraCodigo())
                        .materiaCodigo(r.getMateriaCodigo())
                        .materiaNombre(r.getMateriaNombre())
                        .grupoCodigo(r.getGrupoCodigo())
                        .docenteCi(r.getDocenteCi())
                        .docenteNombre(r.getDocenteNombre())
                        .notaDirector(r.getNotaDirector())
                        .notaEstudiantes(r.getNotaEstudiantes())
                        .notaFinal(r.getNotaFinal())
                        .estadoCalculado(r.getEstadoCalculado())
                        .estadoDefinitivo(r.getEstadoDefinitivo())
                        .esModificadoManualmente(r.isEsModificadoManualmente())
                        .modificadoPorUsuario(r.getModificadoPorUsuario())
                        .modificadoPorNombre(r.getModificadoPorNombre())
                        .motivoModificacion(r.getMotivoModificacion())
                        .fechaModificacion(r.getFechaModificacion())
                        .directorEvaluado(c.isDirectorEvaluado())
                        .totalEstudiantesEvaluaron(c.getTotalEstudiantesEvaluaron())
                        .totalEstudiantesMatriculados(c.getTotalEstudiantesMatriculados())
                        .estudiantesParticipacionPorcentaje(c.getEstudiantesParticipacionPorcentaje())
                        .acefala(false)
                        .build());
            }

            // Cargar estado de proyección (Habilitada / Deshabilitada) por materia y grupo para la siguiente gestión
            Map<String, Boolean> proyeccionMap = new HashMap<>();
            for (MateriaProyeccionEstado pe : materiaProyeccionEstadoRepository
                    .findByGestionAndSedeCodigoAndCarreraCodigo(gestion, sedeCodigo.trim(), carCod)) {
                if (pe.getMateriaCodigo() != null) {
                    String key = pe.getMateriaCodigo().trim().toUpperCase() + "::" + normalizarGrupoProyeccion(pe.getGrupoCodigo());
                    proyeccionMap.put(key, Boolean.TRUE.equals(pe.getHabilitada()));
                }
            }

            // Incorporar asignaciones locales creadas por el Director
            List<MateriaAsignacionDirector> asignacionesLocales = asignacionDirectorRepository
                    .findByGestionAndSedeCodigoAndCarreraCodigo(gestion, sedeCodigo.trim(), carCod);
            Set<String> asignadasKeys = resultado.stream()
                    .filter(item -> item.getCarreraCodigo().equalsIgnoreCase(carCod))
                    .map(item -> (item.getMateriaCodigo() + "_" + item.getGrupoCodigo()).toUpperCase())
                    .collect(Collectors.toSet());

            for (MateriaAsignacionDirector asig : asignacionesLocales) {
                boolean esReasigMat = Boolean.TRUE.equals(asig.getEsReasignacionMateria());
                boolean esGrupoAcefalo = (asig.getDocenteCi() == null || asig.getDocenteCi().isBlank())
                        || "SIN DOCENTE ASIGNADO".equalsIgnoreCase(asig.getDocenteNombre());
                boolean habMat = estaHabilitadaEnProyeccion(proyeccionMap, asig.getMateriaCodigo(), asig.getGrupoCodigo());
                String key = (asig.getMateriaCodigo() + "_" + asig.getGrupoCodigo()).toUpperCase();
                if (!asignadasKeys.contains(key)) {
                    asignadasKeys.add(key);
                    String estadoDest = esGrupoAcefalo
                            ? (habMat ? "ACEFALA" : "DESHABILITADA")
                            : (esReasigMat && asig.getEstadoRatificacionArrastrado() != null
                                ? asig.getEstadoRatificacionArrastrado()
                                : "ASIGNADO_DIRECTOR");
                    resultado.add(DocenteRatificacionMateriaDto.builder()
                            .gestion(asig.getGestion())
                            .sedeCodigo(asig.getSedeCodigo())
                            .carreraCodigo(asig.getCarreraCodigo())
                            .materiaCodigo(asig.getMateriaCodigo())
                            .materiaNombre(asig.getMateriaNombre())
                            .grupoCodigo(asig.getGrupoCodigo())
                            .docenteCi(esGrupoAcefalo ? "" : asig.getDocenteCi())
                            .docenteNombre(esGrupoAcefalo ? "SIN DOCENTE ASIGNADO" : asig.getDocenteNombre())
                            .semestre(asig.getSemestre())
                            .syllabusCourseId(asig.getSyllabusCourseId())
                            .tipoGrupo(asig.getTipoGrupo())
                            .esAsignacionDirector(true)
                            .esReasignacionMateria(esReasigMat)
                            .reasignadaOrigenTexto(esReasigMat && asig.getOrigenMateriaCodigo() != null
                                    ? "Reasignado desde " + asig.getOrigenMateriaCodigo() + " (" + (asig.getOrigenGrupoCodigo() != null ? asig.getOrigenGrupoCodigo() : "") + ")"
                                    : null)
                            .materiaHabilitada(habMat)
                            .acefala(esGrupoAcefalo && habMat)
                            .notaDirector(esReasigMat ? asig.getNotaDirectorArrastrada() : null)
                            .notaEstudiantes(esReasigMat ? asig.getNotaEstudiantesArrastrada() : null)
                            .notaFinal(esReasigMat ? asig.getNotaFinalArrastrada() : null)
                            .estadoCalculado(estadoDest)
                            .estadoDefinitivo(estadoDest)
                            .build());
                } else {
                    // Reasignación o marcación de acefalía sobre un grupo existente
                    for (DocenteRatificacionMateriaDto existente : resultado) {
                        if (existente.getCarreraCodigo().equalsIgnoreCase(carCod)
                                && existente.getMateriaCodigo().equalsIgnoreCase(asig.getMateriaCodigo())
                                && (existente.getGrupoCodigo() != null ? existente.getGrupoCodigo() : "").equalsIgnoreCase(asig.getGrupoCodigo())) {
                            if (esGrupoAcefalo) {
                                existente.setDocenteCi("");
                                existente.setDocenteNombre("SIN DOCENTE ASIGNADO");
                                existente.setTipoGrupo(asig.getTipoGrupo());
                                existente.setEsAsignacionDirector(true);
                                existente.setEsReasignacionMateria(false);
                                existente.setMateriaHabilitada(habMat);
                                existente.setAcefala(habMat);
                                existente.setNotaDirector(BigDecimal.ZERO);
                                existente.setNotaEstudiantes(BigDecimal.ZERO);
                                existente.setNotaFinal(BigDecimal.ZERO);
                                existente.setEstadoCalculado(habMat ? "ACEFALA" : "DESHABILITADA");
                                existente.setEstadoDefinitivo(habMat ? "ACEFALA" : "DESHABILITADA");
                            } else {
                                existente.setDocenteCi(asig.getDocenteCi());
                                existente.setDocenteNombre(asig.getDocenteNombre());
                                existente.setTipoGrupo(asig.getTipoGrupo());
                                existente.setEsAsignacionDirector(true);
                                existente.setEsReasignacionMateria(esReasigMat);
                                existente.setAcefala(false);
                                existente.setNotaDirector(esReasigMat ? asig.getNotaDirectorArrastrada() : null);
                                existente.setNotaEstudiantes(esReasigMat ? asig.getNotaEstudiantesArrastrada() : null);
                                existente.setNotaFinal(esReasigMat ? asig.getNotaFinalArrastrada() : null);
                                String est = esReasigMat && asig.getEstadoRatificacionArrastrado() != null
                                        ? asig.getEstadoRatificacionArrastrado()
                                        : "REASIGNADO";
                                existente.setEstadoCalculado(est);
                                existente.setEstadoDefinitivo(est);
                                if (esReasigMat && asig.getOrigenMateriaCodigo() != null) {
                                    existente.setReasignadaOrigenTexto("Reasignado desde " + asig.getOrigenMateriaCodigo() + " (" + (asig.getOrigenGrupoCodigo() != null ? asig.getOrigenGrupoCodigo() : "") + ")");
                                }
                            }
                        }
                    }
                }

                // Marcar la materia origen como acéfala (conservando su estado habilitada/deshabilitada) cuando se reasignó a otra materia
                if (esReasigMat && asig.getOrigenMateriaCodigo() != null) {
                    String origMat = asig.getOrigenMateriaCodigo().trim();
                    String origGrp = asig.getOrigenGrupoCodigo() != null ? asig.getOrigenGrupoCodigo().trim() : "";
                    for (DocenteRatificacionMateriaDto origen : resultado) {
                        if (origen.getCarreraCodigo().equalsIgnoreCase(carCod)
                                && origen.getMateriaCodigo().equalsIgnoreCase(origMat)
                                && (origGrp.isBlank() || (origen.getGrupoCodigo() != null ? origen.getGrupoCodigo().trim() : "").equalsIgnoreCase(origGrp))
                                && !origen.isEsReasignacionMateria()) {
                            origen.setReasignadaAotraMateria(true);
                            origen.setReasignadaDestinoTexto(asig.getMateriaCodigo() + " (" + asig.getGrupoCodigo() + ") - " + asig.getMateriaNombre());
                            if (!origen.isEsAsignacionDirector()) {
                                boolean habOrigen = estaHabilitadaEnProyeccion(proyeccionMap, origen.getMateriaCodigo(), origen.getGrupoCodigo());
                                origen.setDocenteCi("");
                                origen.setDocenteNombre("SIN DOCENTE ASIGNADO");
                                origen.setMateriaHabilitada(habOrigen);
                                origen.setAcefala(habOrigen);
                                origen.setNotaDirector(BigDecimal.ZERO);
                                origen.setNotaEstudiantes(BigDecimal.ZERO);
                                origen.setNotaFinal(BigDecimal.ZERO);
                                origen.setEstadoCalculado(habOrigen ? "ACEFALA" : "DESHABILITADA");
                                origen.setEstadoDefinitivo(habOrigen ? "ACEFALA" : "DESHABILITADA");
                            }
                        }
                    }
                }
            }

            // Consultar pensum de Gateway para detectar materias acéfalas y enriquecer planCurricular / tipoMateria
            Map<String, CourseDto> coursesByCode = new HashMap<>();
            try {
                String careerId = unitepcGatewayClient.resolveCareerId(sedeCodigo.trim(), carCod);
                if (careerId != null && !careerId.isBlank()) {
                    List<CourseDto> courses = unitepcGatewayClient.getCourses(sedeCodigo.trim(), careerId);
                    if (courses != null) {
                        for (CourseDto c : courses) {
                            if (c.getCourseCode() != null && !c.getCourseCode().isBlank()) {
                                coursesByCode.putIfAbsent(c.getCourseCode().trim().toUpperCase(), c);
                            }
                        }
                        Set<String> materiasConGrupo = resultado.stream()
                                .filter(item -> item.getCarreraCodigo().equalsIgnoreCase(carCod))
                                .map(DocenteRatificacionMateriaDto::getMateriaCodigo)
                                .map(String::toUpperCase)
                                .collect(Collectors.toSet());

                        for (CourseDto course : courses) {
                            if (course.getCourseCode() != null && !materiasConGrupo.contains(course.getCourseCode().toUpperCase())) {
                                materiasConGrupo.add(course.getCourseCode().toUpperCase());
                                boolean hab = estaHabilitadaEnProyeccion(proyeccionMap, course.getCourseCode(), "SIN_GRUPO");
                                resultado.add(DocenteRatificacionMateriaDto.builder()
                                        .gestion(gestion)
                                        .sedeCodigo(sedeCodigo.trim())
                                        .carreraCodigo(carCod)
                                        .materiaCodigo(course.getCourseCode())
                                        .materiaNombre(course.getCourseName())
                                        .grupoCodigo("SIN_GRUPO")
                                        .docenteCi("")
                                        .docenteNombre("SIN DOCENTE ASIGNADO")
                                        .semestre(course.getSemester())
                                        .syllabusCourseId(course.getSyllabusCourseId())
                                        .planCurricular(course.getPlanCurricular())
                                        .tipoMateria(resolverTipoMateria(course))
                                        .materiaHabilitada(hab)
                                        .acefala(hab) // Solo cuenta como acéfala si está habilitada en proyección
                                        .notaDirector(BigDecimal.ZERO)
                                        .notaEstudiantes(BigDecimal.ZERO)
                                        .notaFinal(BigDecimal.ZERO)
                                        .estadoCalculado(hab ? "ACEFALA" : "DESHABILITADA")
                                        .estadoDefinitivo(hab ? "ACEFALA" : "DESHABILITADA")
                                        .build());
                            }
                        }
                    }
                }
            } catch (Exception ex) {
                log.warn("No se pudo obtener el pensum del Gateway para sede {} carrera {}: {}", sedeCodigo, carCod, ex.getMessage());
            }

            // Aplicar flag materiaHabilitada y enriquecer planCurricular / tipoMateria / semestre a todas las filas de esta carrera
            for (DocenteRatificacionMateriaDto item : resultado) {
                if (item.getCarreraCodigo().equalsIgnoreCase(carCod) && item.getMateriaCodigo() != null) {
                    String matKey = item.getMateriaCodigo().trim().toUpperCase();
                    boolean hab = estaHabilitadaEnProyeccion(proyeccionMap, item.getMateriaCodigo(), item.getGrupoCodigo());
                    item.setMateriaHabilitada(hab);
                    CourseDto c = coursesByCode.get(matKey);
                    if (c != null) {
                        if (item.getPlanCurricular() == null || item.getPlanCurricular().isBlank()) {
                            item.setPlanCurricular(c.getPlanCurricular());
                        }
                        if (item.getTipoMateria() == null || item.getTipoMateria().isBlank()) {
                            item.setTipoMateria(resolverTipoMateria(c));
                        }
                        if (item.getSemestre() == null && c.getSemester() != null) {
                            item.setSemestre(c.getSemester());
                        }
                    }
                }
            }
        }

        // Calcular asignaturas por docente y sobrecarga (> 2 asignaturas), excluyendo materias origen ya reasignadas
        Map<String, Long> countPorDocente = resultado.stream()
                .filter(r -> !r.isAcefala() && !r.isReasignadaAotraMateria() && r.getDocenteCi() != null && !r.getDocenteCi().isBlank())
                .collect(Collectors.groupingBy(r -> r.getDocenteCi().trim(), Collectors.counting()));

        // Cargar observaciones multinivel por rol
        List<EvaluacionDocenteValidacionRol> validaciones = validacionRolRepository.findByGestionAndSedeCodigo(gestion, sedeCodigo.trim());
        Map<String, EvaluacionDocenteValidacionRol> valMap = new HashMap<>();
        Map<String, EvaluacionDocenteValidacionRol> valMapSinCi = new HashMap<>();
        for (EvaluacionDocenteValidacionRol v : validaciones) {
            String key = generarKeyValidacion(v.getCarreraCodigo(), v.getMateriaCodigo(), v.getGrupoCodigo(), v.getDocenteCi(), v.getNivelRol());
            valMap.put(key, v);
            String keySinCi = generarKeyValidacionSinCi(v.getCarreraCodigo(), v.getMateriaCodigo(), v.getGrupoCodigo(), v.getNivelRol());
            EvaluacionDocenteValidacionRol previo = valMapSinCi.get(keySinCi);
            if (previo == null || (v.getActualizadoEn() != null && (previo.getActualizadoEn() == null || v.getActualizadoEn().isAfter(previo.getActualizadoEn())))) {
                valMapSinCi.put(keySinCi, v);
            }
        }

        for (DocenteRatificacionMateriaDto r : resultado) {
            if (!r.isAcefala() && r.getDocenteCi() != null && !r.getDocenteCi().isBlank()) {
                int totalAsig = countPorDocente.getOrDefault(r.getDocenteCi().trim(), 1L).intValue();
                r.setTotalAsignaturasDocente(totalAsig);
                r.setTieneSobrecarga(totalAsig > 2);
            }

            r.setValidacionDirectorCarrera(resolverValidacionPorNivel(valMap, valMapSinCi, r, "DIRECTOR_CARRERA"));
            r.setValidacionDirectorAcademico(resolverValidacionPorNivel(valMap, valMapSinCi, r, "DIRECTOR_ACADEMICO"));
            r.setValidacionVicerrectorado(resolverValidacionPorNivel(valMap, valMapSinCi, r, "VICERRECTOR_INSTITUCIONAL"));
        }

        // Aplicar filtro si se solicitó
        if (estadoFiltro != null && !estadoFiltro.isBlank() && !"TODOS".equalsIgnoreCase(estadoFiltro)) {
            String filtroNorm = estadoFiltro.trim().toUpperCase();
            if ("ACEFALA".equals(filtroNorm)) {
                resultado = resultado.stream().filter(DocenteRatificacionMateriaDto::isAcefala).collect(Collectors.toList());
            } else if ("SOBRECARGA".equals(filtroNorm)) {
                resultado = resultado.stream().filter(DocenteRatificacionMateriaDto::isTieneSobrecarga).collect(Collectors.toList());
            } else if ("OBSERVADO".equals(filtroNorm)) {
                resultado = resultado.stream().filter(r ->
                        (r.getValidacionDirectorCarrera() != null && "OBSERVADO".equalsIgnoreCase(r.getValidacionDirectorCarrera().getEstado())) ||
                        (r.getValidacionDirectorAcademico() != null && "OBSERVADO".equalsIgnoreCase(r.getValidacionDirectorAcademico().getEstado())) ||
                        (r.getValidacionVicerrectorado() != null && "OBSERVADO".equalsIgnoreCase(r.getValidacionVicerrectorado().getEstado()))
                ).collect(Collectors.toList());
            } else if ("OBSERVADO_DIRECTOR".equals(filtroNorm)) {
                resultado = resultado.stream().filter(r -> r.getValidacionDirectorCarrera() != null && "OBSERVADO".equalsIgnoreCase(r.getValidacionDirectorCarrera().getEstado())).collect(Collectors.toList());
            } else if ("OBSERVADO_ACADEMICO".equals(filtroNorm)) {
                resultado = resultado.stream().filter(r -> r.getValidacionDirectorAcademico() != null && "OBSERVADO".equalsIgnoreCase(r.getValidacionDirectorAcademico().getEstado())).collect(Collectors.toList());
            } else if ("OBSERVADO_VICERRECTORADO".equals(filtroNorm)) {
                resultado = resultado.stream().filter(r -> r.getValidacionVicerrectorado() != null && "OBSERVADO".equalsIgnoreCase(r.getValidacionVicerrectorado().getEstado())).collect(Collectors.toList());
            } else if ("RATIFICADO".equals(filtroNorm) || "NO_RATIFICADO".equals(filtroNorm)) {
                resultado = resultado.stream().filter(r -> !r.isAcefala() && filtroNorm.equalsIgnoreCase(r.getEstadoDefinitivo())).collect(Collectors.toList());
            }
        }

        // Ordenar: asignadas alfabéticamente por docente, luego acéfalas por semestre y nombre
        resultado.sort(Comparator.comparing(DocenteRatificacionMateriaDto::isAcefala)
                .thenComparing(DocenteRatificacionMateriaDto::getDocenteNombre)
                .thenComparing(DocenteRatificacionMateriaDto::getSemestre, Comparator.nullsLast(Comparator.naturalOrder()))
                .thenComparing(DocenteRatificacionMateriaDto::getMateriaNombre));

        return resultado;
    }

    private String resolverTipoMateria(CourseDto c) {
        if (c == null) return null;
        int t = c.getTheoryHours() != null ? c.getTheoryHours() : 0;
        int p = c.getPracticeHours() != null ? c.getPracticeHours() : 0;
        if (t > 0 && p > 0) return "TEORICO_PRACTICO";
        if (p > 0) return "PRACTICO";
        if (t > 0) return "TEORICO";
        return null;
    }

    private String generarKeyValidacion(String car, String mat, String grp, String ci, String nivel) {
        return String.format("%s|%s|%s|%s|%s",
                car != null ? car.trim().toUpperCase() : "",
                mat != null ? mat.trim().toUpperCase() : "",
                grp != null ? grp.trim().toUpperCase() : "",
                ci != null ? ci.trim().toUpperCase() : "",
                nivel != null ? nivel.trim().toUpperCase() : "");
    }

    private String generarKeyValidacionSinCi(String car, String mat, String grp, String nivel) {
        return String.format("%s|%s|%s|%s",
                car != null ? car.trim().toUpperCase() : "",
                mat != null ? mat.trim().toUpperCase() : "",
                grp != null ? grp.trim().toUpperCase() : "",
                nivel != null ? nivel.trim().toUpperCase() : "");
    }

    private ValidacionRolDto resolverValidacionPorNivel(
            Map<String, EvaluacionDocenteValidacionRol> valMap,
            Map<String, EvaluacionDocenteValidacionRol> valMapSinCi,
            DocenteRatificacionMateriaDto r,
            String nivel) {
        EvaluacionDocenteValidacionRol encontrada = valMap.get(
                generarKeyValidacion(r.getCarreraCodigo(), r.getMateriaCodigo(), r.getGrupoCodigo(), r.getDocenteCi(), nivel));
        if (encontrada == null) {
            encontrada = valMapSinCi.get(
                    generarKeyValidacionSinCi(r.getCarreraCodigo(), r.getMateriaCodigo(), r.getGrupoCodigo(), nivel));
        }
        return mapearValidacion(encontrada, nivel);
    }

    private void validarPermisoNivelRol(UsuarioSistema usuarioAuth, String nivel) {
        if (usuarioAuth == null || !"VICERRECTOR".equalsIgnoreCase(usuarioAuth.getRolCodigo())) {
            return;
        }
        String titulo = usuarioAuth.getTituloFirmaEvaluacionDocente();
        String tituloNorm = (titulo != null && !titulo.isBlank()) ? titulo.trim().toLowerCase() : "dirección académica";
        boolean esVicerrectorInstitucional = tituloNorm.contains("vicerrector");
        if ("VICERRECTOR_INSTITUCIONAL".equals(nivel) && !esVicerrectorInstitucional) {
            throw new AccessDeniedException("Tu perfil está configurado como Dirección Académica; solo Vicerrectorado Institucional puede validar este nivel.");
        }
        if ("DIRECTOR_ACADEMICO".equals(nivel) && esVicerrectorInstitucional) {
            throw new AccessDeniedException("Tu perfil está configurado como Vicerrectorado Institucional; este nivel corresponde a Dirección Académica.");
        }
    }

    private ValidacionRolDto mapearValidacion(EvaluacionDocenteValidacionRol v, String nivelRol) {
        if (v == null) {
            return ValidacionRolDto.builder()
                    .nivelRol(nivelRol)
                    .estado("PENDIENTE")
                    .observacion(null)
                    .build();
        }
        return ValidacionRolDto.builder()
                .id(v.getId())
                .nivelRol(v.getNivelRol())
                .estado(v.getEstado() != null ? v.getEstado() : "PENDIENTE")
                .observacion(v.getObservacion())
                .adjuntoPdfNombre(v.getAdjuntoPdfNombre())
                .adjuntoPdfUrl(v.getAdjuntoPdfUrl())
                .adjuntoPdfTamanoBytes(v.getAdjuntoPdfTamanoBytes())
                .usuarioNombre(v.getUsuarioNombre())
                .actualizadoEn(v.getActualizadoEn())
                .build();
    }

    @Transactional
    public ValidacionRolDto guardarValidacionRol(
            GuardarValidacionRolRequestDto dto, MultipartFile archivoPdf, Authentication authentication) {

        if (authentication == null) {
            throw new AccessDeniedException("Usuario no autenticado");
        }

        ConfiguracionEvaluaciones config = configuracionEvaluacionesRepository.findById((short) 1).orElse(null);
        String nivel = dto.getNivelRol().trim().toUpperCase();

        if ("DIRECTOR_CARRERA".equals(nivel)) {
            if (config != null && !Boolean.TRUE.equals(config.getValidacionDirectorCarreraHabilitada())) {
                throw new IllegalStateException("La ventana de validación para Directores de Carrera se encuentra cerrada.");
            }
        } else if ("DIRECTOR_ACADEMICO".equals(nivel)) {
            if (config != null && !Boolean.TRUE.equals(config.getValidacionDirectorAcademicoHabilitada())) {
                throw new IllegalStateException("La ventana de validación para Dirección Académica se encuentra cerrada.");
            }
        }

        String adjuntoNombre = null;
        String adjuntoUrl = null;
        Long adjuntoBytes = null;

        if (archivoPdf != null && !archivoPdf.isEmpty()) {
            String original = archivoPdf.getOriginalFilename() != null ? archivoPdf.getOriginalFilename() : "documento.pdf";
            if (!original.toLowerCase().endsWith(".pdf")) {
                throw new IllegalArgumentException("El archivo adjunto debe ser un documento PDF.");
            }
            try {
                String subDir = "evaluacion-docente/validaciones";
                Path storageDir = Path.of(appProperties.getStorage().getBasePath(), subDir);
                Files.createDirectories(storageDir);

                String safeName = UUID.randomUUID().toString() + "_" + original.replaceAll("[^a-zA-Z0-9.-]", "_");
                Path destino = storageDir.resolve(safeName);
                Files.copy(archivoPdf.getInputStream(), destino, StandardCopyOption.REPLACE_EXISTING);

                adjuntoNombre = original;
                adjuntoUrl = "/api/evaluacion-docente/validaciones/adjunto-archivo?nombre=" + safeName;
                adjuntoBytes = archivoPdf.getSize();
            } catch (IOException e) {
                log.error("Error al guardar archivo PDF de validación: {}", e.getMessage(), e);
                throw new RuntimeException("Error al guardar el archivo adjunto: " + e.getMessage());
            }
        }

        UsuarioSistema usuarioAuth = usuarioRepository.findByUsuarioIgnoreCase(authentication.getName()).orElse(null);
        validarPermisoNivelRol(usuarioAuth, nivel);
        String usuarioNombre = usuarioAuth != null ? usuarioAuth.getNombreCompleto() : authentication.getName();

        EvaluacionDocenteValidacionRol entidad = validacionRolRepository
                .findByGestionAndSedeCodigoAndCarreraCodigoAndMateriaCodigoAndGrupoCodigoAndDocenteCiAndNivelRol(
                        dto.getGestion(), dto.getSedeCodigo(), dto.getCarreraCodigo(),
                        dto.getMateriaCodigo(), dto.getGrupoCodigo() != null ? dto.getGrupoCodigo() : "",
                        dto.getDocenteCi() != null ? dto.getDocenteCi() : "", nivel)
                .orElseGet(() -> EvaluacionDocenteValidacionRol.builder()
                        .gestion(dto.getGestion())
                        .sedeCodigo(dto.getSedeCodigo())
                        .carreraCodigo(dto.getCarreraCodigo())
                        .materiaCodigo(dto.getMateriaCodigo())
                        .materiaNombre(dto.getMateriaNombre())
                        .grupoCodigo(dto.getGrupoCodigo() != null ? dto.getGrupoCodigo() : "")
                        .docenteCi(dto.getDocenteCi() != null ? dto.getDocenteCi() : "")
                        .docenteNombre(dto.getDocenteNombre() != null ? dto.getDocenteNombre() : "")
                        .nivelRol(nivel)
                        .build());

        entidad.setEstado(dto.getEstado().trim().toUpperCase());
        entidad.setObservacion(dto.getObservacion());
        if (adjuntoNombre != null) {
            entidad.setAdjuntoPdfNombre(adjuntoNombre);
            entidad.setAdjuntoPdfUrl(adjuntoUrl);
            entidad.setAdjuntoPdfTamanoBytes(adjuntoBytes);
        }
        entidad.setUsuarioId(usuarioAuth != null ? usuarioAuth.getId() : null);
        entidad.setUsuarioNombre(usuarioNombre);

        EvaluacionDocenteValidacionRol guardado = validacionRolRepository.save(entidad);
        return mapearValidacion(guardado, nivel);
    }

    @Transactional
    public Map<String, Object> validarCarreraMasivo(
            ValidarCarreraRequestDto dto, Authentication authentication) {

        if (authentication == null) {
            throw new AccessDeniedException("Usuario no autenticado");
        }

        ConfiguracionEvaluaciones config = configuracionEvaluacionesRepository.findById((short) 1).orElse(null);
        String nivel = dto.getNivelRol().trim().toUpperCase();

        if ("DIRECTOR_CARRERA".equals(nivel)) {
            if (config != null && !Boolean.TRUE.equals(config.getValidacionDirectorCarreraHabilitada())) {
                throw new IllegalStateException("La ventana de validación para Directores de Carrera se encuentra cerrada.");
            }
        } else if ("DIRECTOR_ACADEMICO".equals(nivel)) {
            if (config != null && !Boolean.TRUE.equals(config.getValidacionDirectorAcademicoHabilitada())) {
                throw new IllegalStateException("La ventana de validación para Dirección Académica se encuentra cerrada.");
            }
        }

        UsuarioSistema usuarioAuth = usuarioRepository.findByUsuarioIgnoreCase(authentication.getName()).orElse(null);
        validarPermisoNivelRol(usuarioAuth, nivel);
        String usuarioNombre = usuarioAuth != null ? usuarioAuth.getNombreCompleto() : authentication.getName();
        int validados = 0;
        int acefalasGeneradas = 0;

        for (ValidarCarreraRequestDto.ItemValidarDto item : dto.getItems()) {
            String grp = item.getGrupoCodigo() != null ? item.getGrupoCodigo() : "";
            String ci = item.getDocenteCi() != null ? item.getDocenteCi() : "";

            EvaluacionDocenteValidacionRol existente = validacionRolRepository
                    .findByGestionAndSedeCodigoAndCarreraCodigoAndMateriaCodigoAndGrupoCodigoAndDocenteCiAndNivelRol(
                            dto.getGestion(), dto.getSedeCodigo(), dto.getCarreraCodigo(),
                            item.getMateriaCodigo(), grp, ci, nivel)
                    .orElse(null);

            if (existente != null && "OBSERVADO".equalsIgnoreCase(existente.getEstado())) {
                continue; // Respetar observaciones existentes
            }
            if (existente != null && "VALIDADO".equalsIgnoreCase(existente.getEstado())) {
                continue; // Ya validado previamente
            }

            EvaluacionDocenteValidacionRol entidad = existente != null ? existente : EvaluacionDocenteValidacionRol.builder()
                    .gestion(dto.getGestion())
                    .sedeCodigo(dto.getSedeCodigo())
                    .carreraCodigo(dto.getCarreraCodigo())
                    .materiaCodigo(item.getMateriaCodigo())
                    .materiaNombre(item.getMateriaNombre() != null ? item.getMateriaNombre() : item.getMateriaCodigo())
                    .grupoCodigo(grp)
                    .docenteCi(ci)
                    .docenteNombre(item.getDocenteNombre() != null ? item.getDocenteNombre() : "")
                    .nivelRol(nivel)
                    .build();

            entidad.setEstado("VALIDADO");
            entidad.setUsuarioId(usuarioAuth != null ? usuarioAuth.getId() : null);
            entidad.setUsuarioNombre(usuarioNombre);
            validacionRolRepository.save(entidad);
            validados++;

            // Al validar Vicerrectorado Institucional, toda materia/grupo NO RATIFICADA y HABILITADA pasa a ser ACÉFALA
            if ("VICERRECTOR_INSTITUCIONAL".equals(nivel) && Boolean.TRUE.equals(item.getPasarAAcefala())) {
                MateriaAsignacionDirector asig = asignacionDirectorRepository
                        .findByGestionAndSedeCodigoAndCarreraCodigoAndMateriaCodigoAndGrupoCodigo(
                                dto.getGestion(), dto.getSedeCodigo(), dto.getCarreraCodigo(),
                                item.getMateriaCodigo(), grp)
                        .orElseGet(() -> MateriaAsignacionDirector.builder()
                                .gestion(dto.getGestion())
                                .sedeCodigo(dto.getSedeCodigo())
                                .carreraCodigo(dto.getCarreraCodigo())
                                .materiaCodigo(item.getMateriaCodigo())
                                .materiaNombre(item.getMateriaNombre() != null ? item.getMateriaNombre() : item.getMateriaCodigo())
                                .semestre(item.getSemestre() != null ? item.getSemestre() : 1)
                                .syllabusCourseId(item.getSyllabusCourseId())
                                .grupoCodigo(grp)
                                .tipoGrupo(item.getTipoGrupo() != null ? item.getTipoGrupo() : "TA")
                                .esGrupoNuevo(false)
                                .build());
                asig.setDocenteCi("");
                asig.setDocenteNombre("SIN DOCENTE ASIGNADO");
                asig.setEsReasignacionMateria(false);
                asig.setOrigenMateriaCodigo(null);
                asig.setOrigenMateriaNombre(null);
                asig.setOrigenGrupoCodigo(null);
                asig.setNotaDirectorArrastrada(null);
                asig.setNotaEstudiantesArrastrada(null);
                asig.setNotaFinalArrastrada(null);
                asig.setEstadoRatificacionArrastrado(null);
                asig.setUsuarioCreador(authentication.getName());
                asignacionDirectorRepository.save(asig);
                acefalasGeneradas++;
            }
        }

        return Map.of("validados", validados, "acefalasGeneradas", acefalasGeneradas);
    }

    @Transactional(readOnly = true)
    public List<DocenteBusquedaDto> buscarDocentes(String query) {
        String q = query != null ? query.trim() : "";
        org.springframework.data.domain.Pageable limit = org.springframework.data.domain.PageRequest.of(0, 30);
        return usuarioRepository.buscarDocentesActivos(q, limit).stream()
                .map(u -> DocenteBusquedaDto.builder()
                        .ci(u.getCi())
                        .nombreCompleto(u.getNombreCompleto())
                        .correo(u.getCorreo())
                        .build())
                .collect(Collectors.toList());
    }

    @Transactional
    public MateriaAsignacionDirector asignarDocenteAcefalia(
            AsignarDocenteAcefaliaRequestDto dto, Authentication authentication) {

        if (authentication == null) {
            throw new AccessDeniedException("Usuario no autenticado");
        }

        MateriaAsignacionDirector asig = asignacionDirectorRepository
                .findByGestionAndSedeCodigoAndCarreraCodigoAndMateriaCodigoAndGrupoCodigo(
                        dto.getGestion(), dto.getSedeCodigo(), dto.getCarreraCodigo(),
                        dto.getMateriaCodigo(), dto.getGrupoCodigo())
                .orElseGet(() -> MateriaAsignacionDirector.builder()
                        .gestion(dto.getGestion())
                        .sedeCodigo(dto.getSedeCodigo())
                        .carreraCodigo(dto.getCarreraCodigo())
                        .materiaCodigo(dto.getMateriaCodigo())
                        .materiaNombre(dto.getMateriaNombre())
                        .semestre(dto.getSemestre() != null ? dto.getSemestre() : 1)
                        .syllabusCourseId(dto.getSyllabusCourseId())
                        .grupoCodigo(dto.getGrupoCodigo())
                        .tipoGrupo(dto.getTipoGrupo() != null ? dto.getTipoGrupo() : "TA")
                        .esGrupoNuevo(Boolean.TRUE.equals(dto.getEsGrupoNuevo()))
                        .build());

        String ciLimpio = dto.getDocenteCi() != null ? dto.getDocenteCi().trim() : "";
        String nomLimpio = dto.getDocenteNombre() != null ? dto.getDocenteNombre().trim() : "";
        if (ciLimpio.isBlank() || nomLimpio.isBlank()) {
            ciLimpio = "";
            nomLimpio = "SIN DOCENTE ASIGNADO";
        }
        asig.setDocenteCi(ciLimpio);
        asig.setDocenteNombre(nomLimpio);
        asig.setTipoGrupo(dto.getTipoGrupo() != null ? dto.getTipoGrupo() : asig.getTipoGrupo());
        asig.setEsGrupoNuevo(Boolean.TRUE.equals(dto.getEsGrupoNuevo()));
        asig.setEsReasignacionMateria(Boolean.TRUE.equals(dto.getEsReasignacionMateria()));
        asig.setOrigenMateriaCodigo(dto.getOrigenMateriaCodigo());
        asig.setOrigenMateriaNombre(dto.getOrigenMateriaNombre());
        asig.setOrigenGrupoCodigo(dto.getOrigenGrupoCodigo());
        asig.setNotaDirectorArrastrada(dto.getNotaDirectorArrastrada());
        asig.setNotaEstudiantesArrastrada(dto.getNotaEstudiantesArrastrada());
        asig.setNotaFinalArrastrada(dto.getNotaFinalArrastrada());
        asig.setEstadoRatificacionArrastrado(dto.getEstadoRatificacionArrastrado());
        asig.setUsuarioCreador(authentication.getName());

        MateriaAsignacionDirector saved = asignacionDirectorRepository.save(asig);

        // Si es reasignación de materia, habilitamos el destino en proyección y conservamos el estado habilitado/deshabilitado del origen
        if (Boolean.TRUE.equals(dto.getEsReasignacionMateria()) && dto.getOrigenMateriaCodigo() != null && !dto.getOrigenMateriaCodigo().isBlank()) {
            guardarEstadoProyeccion(dto.getGestion(), dto.getSedeCodigo(), dto.getCarreraCodigo(),
                    dto.getMateriaCodigo().trim(), dto.getGrupoCodigo(), dto.getMateriaNombre(), true, authentication.getName());
        }

        return saved;
    }

    @Transactional
    public MateriaProyeccionEstado toggleMateriaProyeccion(
            ToggleMateriaProyeccionRequestDto dto, Authentication authentication) {
        if (authentication == null) {
            throw new AccessDeniedException("Usuario no autenticado");
        }
        return guardarEstadoProyeccion(
                dto.getGestion(), dto.getSedeCodigo(), dto.getCarreraCodigo(),
                dto.getMateriaCodigo().trim(), dto.getGrupoCodigo(), dto.getMateriaNombre(),
                Boolean.TRUE.equals(dto.getHabilitada()), authentication.getName());
    }

    private MateriaProyeccionEstado guardarEstadoProyeccion(
            String gestion, String sedeCodigo, String carreraCodigo,
            String materiaCodigo, String grupoCodigo, String materiaNombre, boolean habilitada, String usuario) {
        String grupoNorm = normalizarGrupoProyeccion(grupoCodigo);
        MateriaProyeccionEstado estado = materiaProyeccionEstadoRepository
                .findByGestionAndSedeCodigoAndCarreraCodigoAndMateriaCodigoAndGrupoCodigo(
                        gestion, sedeCodigo.trim(), carreraCodigo.trim(), materiaCodigo, grupoNorm)
                .orElseGet(() -> MateriaProyeccionEstado.builder()
                        .gestion(gestion)
                        .sedeCodigo(sedeCodigo.trim())
                        .carreraCodigo(carreraCodigo.trim())
                        .materiaCodigo(materiaCodigo)
                        .grupoCodigo(grupoNorm)
                        .materiaNombre(materiaNombre)
                        .build());
        if (materiaNombre != null && !materiaNombre.isBlank()) {
            estado.setMateriaNombre(materiaNombre);
        }
        estado.setHabilitada(habilitada);
        estado.setUsuarioActualizador(usuario);
        return materiaProyeccionEstadoRepository.save(estado);
    }

    private String normalizarGrupoProyeccion(String grupoCodigo) {
        if (grupoCodigo == null) return "";
        String norm = grupoCodigo.trim().toUpperCase();
        return "SIN_GRUPO".equals(norm) ? "" : norm;
    }

    private boolean estaHabilitadaEnProyeccion(Map<String, Boolean> proyeccionMap, String materiaCodigo, String grupoCodigo) {
        if (materiaCodigo == null || materiaCodigo.isBlank()) return true;
        String matKey = materiaCodigo.trim().toUpperCase();
        String grupoKey = matKey + "::" + normalizarGrupoProyeccion(grupoCodigo);
        if (proyeccionMap.containsKey(grupoKey)) {
            return proyeccionMap.get(grupoKey);
        }
        return proyeccionMap.getOrDefault(matKey + "::", true);
    }

    @Transactional
    public void eliminarAsignacionDirector(
            String gestion, String sedeCodigo, String carreraCodigo,
            String materiaCodigo, String grupoCodigo, Authentication authentication) {

        if (authentication == null) {
            throw new AccessDeniedException("Usuario no autenticado");
        }

        MateriaAsignacionDirector asig = asignacionDirectorRepository
                .findByGestionAndSedeCodigoAndCarreraCodigoAndMateriaCodigoAndGrupoCodigo(
                        gestion, sedeCodigo, carreraCodigo, materiaCodigo, grupoCodigo)
                .orElseThrow(() -> new IllegalArgumentException("No se encontró el grupo o asignación del Director para eliminar."));

        asignacionDirectorRepository.delete(asig);
    }

    @Transactional(readOnly = true)
    public ConfiguracionVentanasValidacionDto obtenerVentanasValidacion() {
        ConfiguracionEvaluaciones config = configuracionEvaluacionesRepository.findById((short) 1).orElse(null);
        return ConfiguracionVentanasValidacionDto.builder()
                .validacionDirectorCarreraHabilitada(config != null && Boolean.TRUE.equals(config.getValidacionDirectorCarreraHabilitada()))
                .validacionDirectorAcademicoHabilitada(config != null && Boolean.TRUE.equals(config.getValidacionDirectorAcademicoHabilitada()))
                .periodoEvaluacionDocenteAbierto(config != null && Boolean.TRUE.equals(config.getPeriodoEvaluacionDocenteAbierto()))
                .build();
    }

    @Transactional
    public ConfiguracionVentanasValidacionDto actualizarVentanasValidacion(
            ConfiguracionVentanasValidacionDto dto, Authentication authentication) {

        if (authentication == null) {
            throw new AccessDeniedException("Usuario no autenticado");
        }
        ConfiguracionEvaluaciones config = configuracionEvaluacionesRepository.findById((short) 1)
                .orElseThrow(() -> new IllegalStateException("Configuración no encontrada"));

        if (dto.getValidacionDirectorCarreraHabilitada() != null) {
            config.setValidacionDirectorCarreraHabilitada(dto.getValidacionDirectorCarreraHabilitada());
        }
        if (dto.getValidacionDirectorAcademicoHabilitada() != null) {
            config.setValidacionDirectorAcademicoHabilitada(dto.getValidacionDirectorAcademicoHabilitada());
        }
        if (dto.getPeriodoEvaluacionDocenteAbierto() != null) {
            config.setPeriodoEvaluacionDocenteAbierto(dto.getPeriodoEvaluacionDocenteAbierto());
        }
        config.setActualizadoEn(LocalDateTime.now());
        config.setActualizadoPor(authentication.getName());
        configuracionEvaluacionesRepository.save(config);

        return obtenerVentanasValidacion();
    }

    public Resource obtenerAdjuntoValidacion(String nombre) {
        String safeName = Paths.get(nombre).getFileName().toString();
        Path destino = Path.of(appProperties.getStorage().getBasePath(), "evaluacion-docente", "validaciones", safeName);
        if (!Files.exists(destino)) {
            throw new IllegalArgumentException("Archivo no encontrado: " + safeName);
        }
        return new FileSystemResource(destino.toFile());
    }

    /**
     * Modifica manualmente el estado de ratificación de un docente en una materia específica.
     * Solo usuarios autorizados:
     * - ADMINISTRADOR_SISTEMA
     * - TALENTO_HUMANO
     * - VICERRECTOR (o usuario) con puedeModificarRatificacionDocente == true
     */
    @Transactional
    public DocenteRatificacionMateriaDto modificarRatificacion(
            Long id, ModificarRatificacionRequestDto dto, Authentication authentication, String ipOrigen) {

        if (authentication == null) {
            throw new AccessDeniedException("Usuario no autenticado");
        }

        boolean esAdmin = authentication.getAuthorities().stream()
                .anyMatch(a -> a.getAuthority().equals("ROLE_ADMINISTRADOR_SISTEMA"));
        boolean esTalento = authentication.getAuthorities().stream()
                .anyMatch(a -> a.getAuthority().equals("ROLE_TALENTO_HUMANO"));

        UsuarioSistema usuarioAuth = usuarioRepository.findByUsuarioIgnoreCase(authentication.getName()).orElse(null);
        boolean puedeModificar = esAdmin || esTalento || (usuarioAuth != null && usuarioAuth.isPuedeModificarRatificacionDocente());

        if (!puedeModificar) {
            throw new AccessDeniedException("No tiene permisos para modificar la ratificación de docentes.");
        }

        DocenteRatificacion r = docenteRatificacionRepository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Registro de ratificación no encontrado con ID: " + id));

        String estadoAnterior = r.getEstadoDefinitivo();
        r.setEstadoDefinitivo(dto.getNuevoEstado());
        r.setEsModificadoManualmente(true);
        r.setModificadoPorUsuario(authentication.getName());
        r.setModificadoPorNombre(usuarioAuth != null ? usuarioAuth.getNombreCompleto() : authentication.getName());
        r.setMotivoModificacion(dto.getMotivo().trim());
        r.setFechaModificacion(LocalDateTime.now());
        r = docenteRatificacionRepository.save(r);

        AuditoriaUsuario auditoria = new AuditoriaUsuario();
        auditoria.setAccion("DOCENTE_RATIFICACION_MODIFICADA");
        auditoria.setRealizadoPor(authentication.getName());
        auditoria.setDetalle(String.format("Docente %s en materia %s (%s) cambio estado de %s a %s. Motivo: %s",
                r.getDocenteNombre(), r.getMateriaNombre(), r.getMateriaCodigo(), estadoAnterior, r.getEstadoDefinitivo(), dto.getMotivo().trim()));
        auditoria.setIpOrigen(ipOrigen != null && !ipOrigen.isBlank() ? ipOrigen : "127.0.0.1");
        auditoria.setFechaEvento(LocalDateTime.now());
        auditoriaUsuarioRepository.save(auditoria);

        log.info("Ratificación modificada para {} en {}: {} -> {} por {}",
                r.getDocenteNombre(), r.getMateriaCodigo(), estadoAnterior, r.getEstadoDefinitivo(), authentication.getName());

        return DocenteRatificacionMateriaDto.builder()
                .id(r.getId())
                .gestion(r.getGestion())
                .sedeCodigo(r.getSedeCodigo())
                .carreraCodigo(r.getCarreraCodigo())
                .materiaCodigo(r.getMateriaCodigo())
                .materiaNombre(r.getMateriaNombre())
                .grupoCodigo(r.getGrupoCodigo())
                .docenteCi(r.getDocenteCi())
                .docenteNombre(r.getDocenteNombre())
                .notaDirector(r.getNotaDirector())
                .notaEstudiantes(r.getNotaEstudiantes())
                .notaFinal(r.getNotaFinal())
                .estadoCalculado(r.getEstadoCalculado())
                .estadoDefinitivo(r.getEstadoDefinitivo())
                .esModificadoManualmente(r.isEsModificadoManualmente())
                .modificadoPorUsuario(r.getModificadoPorUsuario())
                .modificadoPorNombre(r.getModificadoPorNombre())
                .motivoModificacion(r.getMotivoModificacion())
                .fechaModificacion(r.getFechaModificacion())
                .build();
    }

    @Transactional
    public DocenteRatificacionMateriaDto modificarRatificacionPorClave(
            ModificarRatificacionPorClaveRequestDto dto, Authentication authentication, String ipOrigen) {

        if (authentication == null) {
            throw new AccessDeniedException("Usuario no autenticado");
        }

        boolean esAdmin = authentication.getAuthorities().stream()
                .anyMatch(a -> a.getAuthority().equals("ROLE_ADMINISTRADOR_SISTEMA"));
        boolean esTalento = authentication.getAuthorities().stream()
                .anyMatch(a -> a.getAuthority().equals("ROLE_TALENTO_HUMANO"));

        UsuarioSistema usuarioAuth = usuarioRepository.findByUsuarioIgnoreCase(authentication.getName()).orElse(null);
        boolean puedeModificar = esAdmin || esTalento || (usuarioAuth != null && usuarioAuth.isPuedeModificarRatificacionDocente());

        if (!puedeModificar) {
            throw new AccessDeniedException("No tiene permisos para modificar la ratificación de docentes.");
        }

        String grp = dto.getGrupoCodigo() != null ? dto.getGrupoCodigo().trim() : "";
        MateriaAsignacionDirector asig = asignacionDirectorRepository
                .findByGestionAndSedeCodigoAndCarreraCodigoAndMateriaCodigoAndGrupoCodigo(
                        dto.getGestion(), dto.getSedeCodigo(), dto.getCarreraCodigo(),
                        dto.getMateriaCodigo(), grp)
                .orElseThrow(() -> new IllegalArgumentException(
                        "No se encontró la asignación para modificar ratificación: " + dto.getMateriaCodigo() + " (" + grp + ")"));

        String estadoAnterior = asig.getEstadoRatificacionArrastrado() != null ? asig.getEstadoRatificacionArrastrado() : "RATIFICADO";
        asig.setEstadoRatificacionArrastrado(dto.getNuevoEstado());
        asignacionDirectorRepository.save(asig);

        AuditoriaUsuario auditoria = new AuditoriaUsuario();
        auditoria.setAccion("DOCENTE_RATIFICACION_MODIFICADA");
        auditoria.setRealizadoPor(authentication.getName());
        auditoria.setDetalle(String.format("Docente %s en materia reasignada %s (%s - %s) cambio estado de %s a %s. Motivo: %s",
                asig.getDocenteNombre(), asig.getMateriaNombre(), asig.getMateriaCodigo(), grp, estadoAnterior, dto.getNuevoEstado(), dto.getMotivo().trim()));
        auditoria.setIpOrigen(ipOrigen != null && !ipOrigen.isBlank() ? ipOrigen : "127.0.0.1");
        auditoria.setFechaEvento(LocalDateTime.now());
        auditoriaUsuarioRepository.save(auditoria);

        return DocenteRatificacionMateriaDto.builder()
                .gestion(asig.getGestion())
                .sedeCodigo(asig.getSedeCodigo())
                .carreraCodigo(asig.getCarreraCodigo())
                .materiaCodigo(asig.getMateriaCodigo())
                .materiaNombre(asig.getMateriaNombre())
                .grupoCodigo(asig.getGrupoCodigo())
                .docenteCi(asig.getDocenteCi())
                .docenteNombre(asig.getDocenteNombre())
                .notaDirector(asig.getNotaDirectorArrastrada())
                .notaEstudiantes(asig.getNotaEstudiantesArrastrada())
                .notaFinal(asig.getNotaFinalArrastrada())
                .estadoCalculado(dto.getNuevoEstado())
                .estadoDefinitivo(dto.getNuevoEstado())
                .esModificadoManualmente(true)
                .modificadoPorUsuario(authentication.getName())
                .modificadoPorNombre(usuarioAuth != null ? usuarioAuth.getNombreCompleto() : authentication.getName())
                .motivoModificacion(dto.getMotivo().trim())
                .fechaModificacion(LocalDateTime.now())
                .build();
    }

    /**
     * Reporte de Cumplimiento de Evaluación Docente por Sede, Carrera y Materia.
     */
    @Transactional(readOnly = true)
    public List<CumplimientoEvaluacionDto> listarCumplimiento(String gestion, String sedeCodigo, String carreraCodigo) {
        if (sedeCodigo == null || sedeCodigo.isBlank()) {
            return Collections.emptyList();
        }

        List<String> carreras = new ArrayList<>();
        if (carreraCodigo != null && !carreraCodigo.isBlank() && !"TODAS".equalsIgnoreCase(carreraCodigo)) {
            carreras.add(carreraCodigo.trim());
        } else {
            List<RolExamen> rolesSede = rolExamenRepository.findBySedeCodigo(sedeCodigo.trim());
            rolesSede.stream()
                    .map(RolExamen::getCarreraCodigo)
                    .filter(c -> c != null && !c.isBlank())
                    .distinct()
                    .forEach(carreras::add);
        }

        List<CumplimientoEvaluacionDto> lista = new ArrayList<>();

        for (String carCod : carreras) {
            List<EvaluacionConsolidadaDocenteMateriaDto> consolidados =
                    evaluacionDocenteEstudianteService.listarResumenConsolidado(sedeCodigo.trim(), carCod, gestion);

            for (EvaluacionConsolidadaDocenteMateriaDto c : consolidados) {
                String estado;
                if (c.isDirectorEvaluado() && c.getTotalEstudiantesEvaluaron() > 0) {
                    estado = "COMPLETO";
                } else if (c.isDirectorEvaluado()) {
                    estado = "SOLO_DIRECTOR";
                } else if (c.getTotalEstudiantesEvaluaron() > 0) {
                    estado = "SOLO_ESTUDIANTES";
                } else {
                    estado = "PENDIENTE";
                }

                lista.add(CumplimientoEvaluacionDto.builder()
                        .sedeCodigo(c.getSedeCodigo())
                        .carreraCodigo(c.getCarreraCodigo())
                        .materiaCodigo(c.getMateriaCodigo())
                        .materiaNombre(c.getMateriaNombre())
                        .grupoCodigo(c.getGrupoCodigo())
                        .docenteNombre(c.getDocenteNombre())
                        .docenteCi(c.getDocenteCi())
                        .directorEvaluado(c.isDirectorEvaluado())
                        .totalEstudiantesMatriculados(c.getTotalEstudiantesMatriculados())
                        .totalEstudiantesEvaluaron(c.getTotalEstudiantesEvaluaron())
                        .estudiantesParticipacionPorcentaje(c.getEstudiantesParticipacionPorcentaje())
                        .estadoEvaluacion(estado)
                        .build());
            }
        }

        lista.sort(Comparator.comparing(CumplimientoEvaluacionDto::getCarreraCodigo)
                .thenComparing(CumplimientoEvaluacionDto::getMateriaNombre));

        return lista;
    }

    /**
     * Obtiene la Ficha Oficial de Evaluación Docente por Asignatura consolidando:
     * - Evaluación del Director de Carrera (50 pts, competencias actitudinal, procedimental, cognitiva, obs y retroalimentación)
     * - Evaluación de los Estudiantes (50 pts, desglose de las 5 dimensiones oficiales, participación)
     * - Puntaje Final Consolidado (100 pts) y estado de Ratificación
     * - Observaciones de Terceros (Vicerrectores / Directores con título oficial)
     * - Firmantes Oficiales Institucionales
     */
    @Transactional(readOnly = true)
    public FichaOficialMateriaDocenteDto obtenerFichaOficial(
            String gestion, String sedeCodigo, String carreraCodigo, String materiaCodigo, String docenteCi, String docenteNombre) {

        String gActual = evaluacionDocenteEstudianteService.resolverGestionActiva(gestion);
        String matCod = materiaCodigo != null ? materiaCodigo.trim() : "";
        String docCi = docenteCi != null ? docenteCi.trim() : "";
        String docNom = docenteNombre != null ? docenteNombre.trim() : "";

        // 1. Componente Director
        List<EvaluacionDocenteRegistro> registrosDirector = docenteRegistroRepository
                .findByGestionAndSedeCodigoAndCarreraCodigoOrderByCreadoEnDesc(gActual, sedeCodigo, carreraCodigo);

        EvaluacionDocenteRegistro regDir = registrosDirector.stream()
                .filter(r -> r.getMateriaCodigo().trim().equalsIgnoreCase(matCod)
                        && (r.getDocenteNombre().trim().equalsIgnoreCase(docNom)
                            || (!docCi.isBlank() && docCi.equalsIgnoreCase(r.getDocenteIdentificacion()))))
                .findFirst()
                .orElse(null);

        boolean dirEvaluado = regDir != null;
        BigDecimal dirPuntos50 = BigDecimal.ZERO;
        List<EvaluacionDocenteRespuestaDto> dirRespuestas = new ArrayList<>();
        if (dirEvaluado) {
            BigDecimal puntajeTotal = regDir.getPuntajeTotal() != null ? regDir.getPuntajeTotal() : BigDecimal.ZERO;
            dirPuntos50 = puntajeTotal.multiply(BigDecimal.valueOf(50)).divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP);
            if (regDir.getRespuestas() != null) {
                dirRespuestas = regDir.getRespuestas().stream()
                        .map(r -> EvaluacionDocenteRespuestaDto.builder()
                                .criterioId(r.getCriterio() != null ? r.getCriterio().getId() : null)
                                .seccionCodigo(r.getCriterio() != null && r.getCriterio().getSeccion() != null ? r.getCriterio().getSeccion().getCodigo() : null)
                                .numero(r.getCriterio() != null ? r.getCriterio().getNumero() : null)
                                .puntuacion(r.getPuntuacion())
                                .build())
                        .toList();
            }
        }

        // 2. Componente Estudiantes
        List<EvaluacionEstudianteRegistro> evalsEst = estudianteRegistroRepository
                .findByGestionAndMateriaCodigoAndDocenteNombre(gActual, matCod, docNom);

        Map<String, EvaluacionEstudianteRegistro> evalsPorEstudiante = new HashMap<>();
        for (EvaluacionEstudianteRegistro er : evalsEst) {
            evalsPorEstudiante.putIfAbsent(er.getEstudianteCodigo().trim(), er);
        }
        int totalEvaluaron = evalsPorEstudiante.size();

        // Obtener total matriculados de roles examen
        List<EvaluacionConsolidadaDocenteMateriaDto> consolidados =
                evaluacionDocenteEstudianteService.listarResumenConsolidado(sedeCodigo, carreraCodigo, gActual);
        EvaluacionConsolidadaDocenteMateriaDto consolidadoMateria = consolidados.stream()
                .filter(c -> c.getMateriaCodigo().trim().equalsIgnoreCase(matCod)
                        && c.getDocenteNombre().trim().equalsIgnoreCase(docNom))
                .findFirst()
                .orElse(null);

        int totalMatriculados = consolidadoMateria != null ? consolidadoMateria.getTotalEstudiantesMatriculados() : 0;
        BigDecimal estPromedioPct = BigDecimal.ZERO;
        BigDecimal estPuntos50 = BigDecimal.ZERO;
        BigDecimal estParticipacionPct = BigDecimal.ZERO;

        if (totalEvaluaron > 0) {
            BigDecimal sumaPorcentajes = evalsPorEstudiante.values().stream()
                    .map(EvaluacionEstudianteRegistro::getPorcentaje)
                    .filter(Objects::nonNull)
                    .reduce(BigDecimal.ZERO, BigDecimal::add);
            estPromedioPct = sumaPorcentajes.divide(BigDecimal.valueOf(totalEvaluaron), 2, RoundingMode.HALF_UP);
            estPuntos50 = estPromedioPct.multiply(BigDecimal.valueOf(50)).divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP);
        }
        if (totalMatriculados > 0) {
            estParticipacionPct = BigDecimal.valueOf((double) totalEvaluaron * 100 / totalMatriculados)
                    .setScale(2, RoundingMode.HALF_UP);
        }

        // Desglose de áreas estudiantiles (5 dimensiones oficiales)
        List<AreaPuntajeEstudianteDto> areasEstudiantes = calcularAreasEstudiantes(evalsPorEstudiante.values());

        // 3. Consolidado Final (100 Pts)
        BigDecimal puntajeFinal100 = dirPuntos50.add(estPuntos50).setScale(2, RoundingMode.HALF_UP);

        // Estado Ratificación
        Optional<DocenteRatificacion> optR = docenteRatificacionRepository
                .findByGestionAndSedeCodigoAndCarreraCodigoAndMateriaCodigoAndDocenteCi(
                        gActual, sedeCodigo, carreraCodigo, matCod, docCi);

        String estadoRatificacion;
        boolean ratifManual = false;
        String modificadoPor = null;
        String motivoModificacion = null;

        if (optR.isPresent()) {
            DocenteRatificacion r = optR.get();
            estadoRatificacion = r.getEstadoDefinitivo();
            ratifManual = r.isEsModificadoManualmente();
            modificadoPor = r.getModificadoPorNombre() != null ? r.getModificadoPorNombre() : r.getModificadoPorUsuario();
            motivoModificacion = r.getMotivoModificacion();
        } else {
            estadoRatificacion = puntajeFinal100.compareTo(BigDecimal.valueOf(71)) >= 0 ? "RATIFICADO" : "NO_RATIFICADO";
        }

        // 4. Observaciones de Terceros
        List<EvaluacionDocenteObservacionTercero> obsList = observacionTerceroRepository
                .findByGestionAndSedeCodigoAndCarreraCodigoAndMateriaCodigoAndDocenteCiOrderByCreadoEnAsc(
                        gActual, sedeCodigo, carreraCodigo, matCod, docCi);

        List<ObservacionTerceroDto> obsDtos = obsList.stream()
                .map(this::mapearObservacionTercero)
                .toList();

        // 5. Firmantes Oficiales
        List<FirmanteOficialDto> firmantes = listarFirmantesOficiales();

        String sedeNom = regDir != null ? regDir.getSedeNombre() : (consolidadoMateria != null ? consolidadoMateria.getSedeCodigo() : sedeCodigo);
        String carNom = regDir != null ? regDir.getCarreraNombre() : (consolidadoMateria != null ? consolidadoMateria.getCarreraCodigo() : carreraCodigo);
        String matNom = regDir != null ? regDir.getMateriaNombre() : (consolidadoMateria != null ? consolidadoMateria.getMateriaNombre() : matCod);
        String grpCod = regDir != null ? regDir.getGrupoCodigo() : (consolidadoMateria != null ? consolidadoMateria.getGrupoCodigo() : "");
        String directorNombre = resolverDirectorCarreraNombre(sedeCodigo, carreraCodigo, regDir);

        // Cargar validaciones multinivel (Dir. Carrera, Dir. Académico, Vicerrectorado) con PDF adjunto
        String grpFinal = grpCod != null ? grpCod.trim() : "";
        List<EvaluacionDocenteValidacionRol> validacionesMateria = validacionRolRepository
                .findByGestionAndSedeCodigo(gActual, sedeCodigo != null ? sedeCodigo.trim() : "").stream()
                .filter(v -> v.getCarreraCodigo() != null && v.getCarreraCodigo().trim().equalsIgnoreCase(carreraCodigo.trim()))
                .filter(v -> v.getMateriaCodigo() != null && v.getMateriaCodigo().trim().equalsIgnoreCase(matCod))
                .filter(v -> grpFinal.isBlank() || v.getGrupoCodigo() == null || v.getGrupoCodigo().isBlank()
                        || v.getGrupoCodigo().trim().equalsIgnoreCase(grpFinal))
                .filter(v -> (!docCi.isBlank() && v.getDocenteCi() != null && v.getDocenteCi().trim().equalsIgnoreCase(docCi))
                        || (!docNom.isBlank() && v.getDocenteNombre() != null && v.getDocenteNombre().trim().equalsIgnoreCase(docNom)))
                .toList();

        List<ValidacionRolDto> validacionesRolesDtos = new ArrayList<>();
        for (String nivel : List.of("DIRECTOR_CARRERA", "DIRECTOR_ACADEMICO", "VICERRECTOR_INSTITUCIONAL")) {
            EvaluacionDocenteValidacionRol encontrada = validacionesMateria.stream()
                    .filter(v -> nivel.equalsIgnoreCase(v.getNivelRol()))
                    .findFirst()
                    .orElse(null);
            if (encontrada != null) {
                validacionesRolesDtos.add(mapearValidacion(encontrada, nivel));
            }
        }

        return FichaOficialMateriaDocenteDto.builder()
                .gestion(gActual)
                .sedeCodigo(sedeCodigo)
                .sedeNombre(sedeNom)
                .carreraCodigo(carreraCodigo)
                .carreraNombre(carNom)
                .materiaCodigo(matCod)
                .materiaNombre(matNom)
                .grupoCodigo(grpCod)
                .docenteCi(docCi)
                .docenteNombre(docNom)
                .directorEvaluado(dirEvaluado)
                .directorRegistroId(regDir != null ? regDir.getId() : null)
                .directorCarreraNombre(directorNombre)
                .directorEvaluadorNombre(regDir != null && regDir.getEvaluadorNombre() != null ? regDir.getEvaluadorNombre() : directorNombre)
                .directorEvaluadorRol(regDir != null ? regDir.getEvaluadorRol() : "DIRECTOR_CARRERA")
                .directorFechaEvaluacion(regDir != null && regDir.getFechaEvaluacion() != null ? regDir.getFechaEvaluacion().toString() : null)
                .directorHoraEvaluacion(regDir != null ? regDir.getHoraEvaluacion() : null)
                .directorInstrumentoTitulo(regDir != null && regDir.getInstrumento() != null ? regDir.getInstrumento().getTitulo() : "EVALUACIÓN DE LA COMPETENCIA DOCENTE")
                .directorPuntajeActitudinal(regDir != null ? regDir.getPuntajeActitudinal() : BigDecimal.ZERO)
                .directorPuntajeProcedimental(regDir != null ? regDir.getPuntajeProcedimental() : BigDecimal.ZERO)
                .directorPuntajeCognitivo(regDir != null ? regDir.getPuntajeCognitivo() : BigDecimal.ZERO)
                .directorPuntajeTotal(regDir != null ? regDir.getPuntajeTotal() : BigDecimal.ZERO)
                .directorPuntos50(dirPuntos50)
                .directorObservaciones(regDir != null ? regDir.getObservaciones() : null)
                .directorRetroalimentacion(regDir != null ? regDir.getRetroalimentacion() : null)
                .directorRespuestas(dirRespuestas)
                .totalEstudiantesMatriculados(totalMatriculados)
                .totalEstudiantesEvaluaron(totalEvaluaron)
                .estudiantesParticipacionPorcentaje(estParticipacionPct)
                .estudiantesPromedioPorcentaje(estPromedioPct)
                .estudiantesPuntos50(estPuntos50)
                .estudiantesPuntajePorAreas(areasEstudiantes)
                .puntajeFinal100(puntajeFinal100)
                .estadoRatificacion(estadoRatificacion)
                .ratificacionModificadaManualmente(ratifManual)
                .ratificacionModificadoPor(modificadoPor)
                .ratificacionMotivo(motivoModificacion)
                .observacionesTerceros(obsDtos)
                .validacionesRoles(validacionesRolesDtos)
                .firmantesOficiales(firmantes)
                .build();
    }

    /**
     * Resuelve el nombre oficial del Director de Carrera para la sede y carrera indicadas.
     */
    private String resolverDirectorCarreraNombre(String sedeCodigo, String carreraCodigo, EvaluacionDocenteRegistro regDir) {
        String sedeCod = sedeCodigo != null ? sedeCodigo.trim() : "";
        String carCod = carreraCodigo != null ? carreraCodigo.trim() : "";

        List<UsuarioSistema> directores = usuarioRepository.findAllByOrderByNombreCompletoAsc().stream()
                .filter(u -> u.isActivo() && "DIRECTOR_CARRERA".equals(u.getRolCodigo()))
                .filter(u -> {
                    boolean coincideCarrera = u.getCarreras() != null && u.getCarreras().stream()
                            .anyMatch(c -> c.getCodigo() != null && c.getCodigo().trim().equalsIgnoreCase(carCod));
                    boolean coincideSede = u.getSedes() == null || u.getSedes().isEmpty() || u.getSedes().stream()
                            .anyMatch(s -> s.getCodigo() != null && s.getCodigo().trim().equalsIgnoreCase(sedeCod));
                    boolean coincideAsignacion = u.getAsignaciones() != null && u.getAsignaciones().stream()
                            .anyMatch(a -> a.getCarreraCodigo().trim().equalsIgnoreCase(carCod)
                                    && (a.getSedeCodigo().isBlank() || a.getSedeCodigo().trim().equalsIgnoreCase(sedeCod)));
                    return (coincideCarrera && coincideSede) || coincideAsignacion;
                })
                .toList();

        if (!directores.isEmpty()) {
            return directores.get(0).getNombreCompleto();
        }

        if (regDir != null && regDir.getEvaluadorRol() != null 
                && regDir.getEvaluadorRol().toUpperCase().contains("DIRECTOR")
                && regDir.getEvaluadorNombre() != null && !regDir.getEvaluadorNombre().isBlank()) {
            return regDir.getEvaluadorNombre();
        }

        if (regDir != null && regDir.getEvaluadorNombre() != null && !regDir.getEvaluadorNombre().isBlank()
                && (regDir.getDocenteNombre() == null || !regDir.getEvaluadorNombre().trim().equalsIgnoreCase(regDir.getDocenteNombre().trim()))) {
            return regDir.getEvaluadorNombre();
        }

        return "Director de Carrera";
    }

    /**
     * Calcula los puntajes por dimensión/área de las evaluaciones estudiantiles.
     */
    private List<AreaPuntajeEstudianteDto> calcularAreasEstudiantes(Collection<EvaluacionEstudianteRegistro> registros) {
        EvaluacionInstrumento inst = instrumentoRepository.findById("inst-estudiante-unitepc-v1").orElse(null);

        Map<String, String> nombresPorCodigo = new LinkedHashMap<>();
        if (inst != null && inst.getSecciones() != null && !inst.getSecciones().isEmpty()) {
            inst.getSecciones().stream()
                    .sorted(Comparator.comparingInt(com.xpertiflow.evaluaciones.domain.entity.EvaluacionSeccion::getOrden))
                    .forEach(s -> nombresPorCodigo.put(s.getCodigo(), s.getNombre()));
        } else {
            nombresPorCodigo.put("DOMINIO", "DOMINIO DE LA ASIGNATURA");
            nombresPorCodigo.put("PLANIFICACION", "PLANIFICACIÓN DE LA ASIGNATURA");
            nombresPorCodigo.put("METODOLOGIA", "METODOLOGÍA DE ENSEÑANZA");
            nombresPorCodigo.put("EVALUACION", "EVALUACIÓN DE APRENDIZAJES");
            nombresPorCodigo.put("ACTITUD", "ACTITUD DOCENTE");
        }

        if (registros == null || registros.isEmpty()) {
            return nombresPorCodigo.entrySet().stream()
                    .map(e -> AreaPuntajeEstudianteDto.builder()
                            .areaCodigo(e.getKey())
                            .areaNombre(e.getValue())
                            .puntajePromedio(BigDecimal.ZERO)
                            .puntajeMaximo(BigDecimal.valueOf(3.00))
                            .porcentaje(BigDecimal.ZERO)
                            .build())
                    .toList();
        }

        List<String> regIds = registros.stream().map(EvaluacionEstudianteRegistro::getId).toList();
        List<EvaluacionEstudianteRespuesta> respuestas = estudianteRespuestaRepository.findByRegistroIdIn(regIds);

        // Fallback defensivo: Si no hay detalle de respuestas (registros históricos o agregados) pero sí porcentaje consolidado
        if (respuestas.isEmpty()) {
            double promPct = registros.stream()
                    .filter(r -> r.getPorcentaje() != null)
                    .mapToDouble(r -> r.getPorcentaje().doubleValue())
                    .average()
                    .orElse(0.0);
            BigDecimal pctGlobal = BigDecimal.valueOf(promPct).setScale(2, RoundingMode.HALF_UP);
            BigDecimal promGlobal = pctGlobal.multiply(BigDecimal.valueOf(3.0)).divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP);
            return nombresPorCodigo.entrySet().stream()
                    .map(e -> AreaPuntajeEstudianteDto.builder()
                            .areaCodigo(e.getKey())
                            .areaNombre(e.getValue())
                            .puntajePromedio(promGlobal)
                            .puntajeMaximo(BigDecimal.valueOf(3.00))
                            .porcentaje(pctGlobal)
                            .build())
                    .toList();
        }

        Map<String, List<Integer>> puntuacionesPorArea = new LinkedHashMap<>();
        nombresPorCodigo.keySet().forEach(k -> puntuacionesPorArea.put(k, new ArrayList<>()));

        for (EvaluacionEstudianteRespuesta r : respuestas) {
            if (r.getCriterio() != null && r.getCriterio().getSeccion() != null) {
                String secCod = r.getCriterio().getSeccion().getCodigo();
                if (puntuacionesPorArea.containsKey(secCod) && r.getPuntuacion() != null) {
                    puntuacionesPorArea.get(secCod).add(r.getPuntuacion());
                }
            }
        }

        List<AreaPuntajeEstudianteDto> resultado = new ArrayList<>();
        for (Map.Entry<String, String> entry : nombresPorCodigo.entrySet()) {
            String cod = entry.getKey();
            String nom = entry.getValue();
            List<Integer> pts = puntuacionesPorArea.getOrDefault(cod, Collections.emptyList());

            BigDecimal prom = BigDecimal.ZERO;
            BigDecimal pct = BigDecimal.ZERO;
            if (!pts.isEmpty()) {
                double avg = pts.stream().mapToInt(Integer::intValue).average().orElse(0.0);
                prom = BigDecimal.valueOf(avg).setScale(2, RoundingMode.HALF_UP);
                pct = prom.divide(BigDecimal.valueOf(3), 4, RoundingMode.HALF_UP)
                        .multiply(BigDecimal.valueOf(100)).setScale(2, RoundingMode.HALF_UP);
            } else if (registros != null && !registros.isEmpty()) {
                double promPct = registros.stream()
                        .filter(r -> r.getPorcentaje() != null)
                        .mapToDouble(r -> r.getPorcentaje().doubleValue())
                        .average()
                        .orElse(0.0);
                if (promPct > 0) {
                    pct = BigDecimal.valueOf(promPct).setScale(2, RoundingMode.HALF_UP);
                    prom = pct.multiply(BigDecimal.valueOf(3.0)).divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP);
                }
            }

            resultado.add(AreaPuntajeEstudianteDto.builder()
                    .areaCodigo(cod)
                    .areaNombre(nom)
                    .puntajePromedio(prom)
                    .puntajeMaximo(BigDecimal.valueOf(3.00))
                    .porcentaje(pct)
                    .build());
        }

        return resultado;
    }

    /**
     * Guarda o actualiza las observaciones y retroalimentación del Director de Carrera.
     */
    @Transactional
    public void guardarObservacionesDirector(GuardarObservacionesDirectorRequestDto dto, Authentication authentication) {
        if (dto.getRegistroId() == null || dto.getRegistroId().isBlank()) {
            throw new IllegalArgumentException("El ID del registro de evaluación es obligatorio");
        }
        EvaluacionDocenteRegistro reg = docenteRegistroRepository.findById(dto.getRegistroId())
                .orElseThrow(() -> new IllegalArgumentException("Registro no encontrado: " + dto.getRegistroId()));

        reg.setObservaciones(dto.getObservaciones());
        reg.setRetroalimentacion(dto.getRetroalimentacion());
        reg.setActualizadoEn(LocalDateTime.now());
        docenteRegistroRepository.save(reg);
    }

    /**
     * Guarda o actualiza una observación de un tercero autorizado (Vicerrector / autoridad) para la materia.
     */
    @Transactional
    public ObservacionTerceroDto guardarObservacionTercero(
            GuardarObservacionTerceroRequestDto dto, Authentication authentication) {
        if (authentication == null) {
            throw new AccessDeniedException("Usuario no autenticado");
        }
        UsuarioSistema usuario = usuarioRepository.findByUsuario(authentication.getName())
                .orElseThrow(() -> new AccessDeniedException("Usuario no encontrado"));

        boolean esAdmin = authentication.getAuthorities().stream()
                .anyMatch(a -> a.getAuthority().equals("ROLE_ADMINISTRADOR_SISTEMA"));
        boolean esVicerrector = authentication.getAuthorities().stream()
                .anyMatch(a -> a.getAuthority().equals("ROLE_VICERRECTOR"));
        if (!esAdmin && !esVicerrector && !usuario.isPuedeObservarEvaluacionDocente()) {
            throw new AccessDeniedException("No tiene permisos para registrar observaciones en esta asignatura");
        }

        String titulo = usuario.getTituloFirmaEvaluacionDocente();
        if (titulo == null || titulo.isBlank()) {
            titulo = switch (usuario.getRolCodigo()) {
                case "VICERRECTOR" -> "Dirección Académica";
                case "TALENTO_HUMANO" -> "Jefe de Talento Humano";
                default -> "Observador Institucional";
            };
        }

        String gActual = evaluacionDocenteEstudianteService.resolverGestionActiva(dto.getGestion());

        Optional<EvaluacionDocenteObservacionTercero> optObs = observacionTerceroRepository
                .findByGestionAndSedeCodigoAndCarreraCodigoAndMateriaCodigoAndDocenteCiAndUsuarioId(
                        gActual, dto.getSedeCodigo(), dto.getCarreraCodigo(),
                        dto.getMateriaCodigo(), dto.getDocenteCi(), usuario.getId());

        EvaluacionDocenteObservacionTercero obs;
        if (optObs.isPresent()) {
            obs = optObs.get();
            obs.setObservacion(dto.getObservacion().trim());
            obs.setTituloFirma(titulo);
            obs.setActualizadoEn(LocalDateTime.now());
        } else {
            obs = EvaluacionDocenteObservacionTercero.builder()
                    .gestion(gActual)
                    .sedeCodigo(dto.getSedeCodigo())
                    .carreraCodigo(dto.getCarreraCodigo())
                    .materiaCodigo(dto.getMateriaCodigo())
                    .materiaNombre(dto.getMateriaNombre() != null ? dto.getMateriaNombre() : "")
                    .grupoCodigo(dto.getGrupoCodigo() != null ? dto.getGrupoCodigo() : "")
                    .docenteCi(dto.getDocenteCi())
                    .docenteNombre(dto.getDocenteNombre() != null ? dto.getDocenteNombre() : "")
                    .usuarioId(usuario.getId())
                    .usuarioNombre(usuario.getNombreCompleto())
                    .usuarioRol(usuario.getRolCodigo())
                    .tituloFirma(titulo)
                    .observacion(dto.getObservacion().trim())
                    .build();
        }
        EvaluacionDocenteObservacionTercero guardada = observacionTerceroRepository.save(obs);
        return mapearObservacionTercero(guardada);
    }

    /**
     * Lista los firmantes institucionales configurados para el bloque de firmas.
     */
    @Transactional(readOnly = true)
    public List<FirmanteOficialDto> listarFirmantesOficiales() {
        return usuarioRepository.findAllByOrderByNombreCompletoAsc().stream()
                .filter(u -> u.isActivo() && u.isEsFirmanteEvaluacionDocente())
                .map(u -> {
                    String titulo = u.getTituloFirmaEvaluacionDocente();
                    if (titulo == null || titulo.isBlank()) {
                        titulo = switch (u.getRolCodigo()) {
                            case "TALENTO_HUMANO" -> "Jefe de Talento Humano";
                            case "VICERRECTOR" -> "Dirección Académica";
                            default -> "Autoridad Institucional";
                        };
                    }
                    boolean esSoloVisual = "TALENTO_HUMANO".equals(u.getRolCodigo());
                    return FirmanteOficialDto.builder()
                            .usuarioId(u.getId())
                            .usuario(u.getUsuario())
                            .nombreCompleto(u.getNombreCompleto())
                            .rol(u.getRolCodigo())
                            .tituloFirma(titulo)
                            .ordenFirma(u.getOrdenFirmaEvaluacionDocente())
                            .esFirmante(u.isEsFirmanteEvaluacionDocente())
                            .puedeObservar(u.isPuedeObservarEvaluacionDocente())
                            .puedeRatificar(u.isPuedeModificarRatificacionDocente())
                            .esSoloVisual(esSoloVisual)
                            .build();
                })
                .sorted(Comparator.comparingInt(FirmanteOficialDto::getOrdenFirma)
                        .thenComparing(FirmanteOficialDto::getNombreCompleto))
                .toList();
    }

    /**
     * Lista todos los usuarios candidatos o configurados como firmantes/observadores para la vista de Administración.
     */
    @Transactional(readOnly = true)
    public List<FirmanteConfiguracionDto> listarFirmantesConfiguracion() {
        return usuarioRepository.findAllByOrderByNombreCompletoAsc().stream()
                .filter(u -> "VICERRECTOR".equals(u.getRolCodigo())
                        || "TALENTO_HUMANO".equals(u.getRolCodigo())
                        || "ADMINISTRADOR_SISTEMA".equals(u.getRolCodigo())
                        || u.isEsFirmanteEvaluacionDocente()
                        || u.isPuedeObservarEvaluacionDocente()
                        || u.isPuedeModificarRatificacionDocente()
                        || (u.getTituloFirmaEvaluacionDocente() != null && !u.getTituloFirmaEvaluacionDocente().isBlank()))
                .map(this::mapearFirmanteConfiguracion)
                .sorted(Comparator.comparing(FirmanteConfiguracionDto::isEsFirmante).reversed()
                        .thenComparingInt(FirmanteConfiguracionDto::getOrdenFirma)
                        .thenComparing(FirmanteConfiguracionDto::getNombreCompleto))
                .toList();
    }

    /**
     * Actualiza la configuración de un firmante (permisos de observación, ratificación, título oficial y orden).
     */
    @Transactional
    public FirmanteConfiguracionDto actualizarFirmanteConfiguracion(
            Long usuarioId, ActualizarFirmanteRequestDto dto, Authentication authentication, String ipOrigen) {
        UsuarioSistema u = usuarioRepository.findById(usuarioId)
                .orElseThrow(() -> new IllegalArgumentException("Usuario no encontrado: " + usuarioId));

        u.setEsFirmanteEvaluacionDocente(dto.isEsFirmante());
        u.setPuedeObservarEvaluacionDocente(dto.isPuedeObservar());
        u.setPuedeModificarRatificacionDocente(dto.isPuedeModificarRatificacion());
        u.setTituloFirmaEvaluacionDocente(dto.getTituloFirma() != null ? dto.getTituloFirma().trim() : null);
        u.setOrdenFirmaEvaluacionDocente(dto.getOrdenFirma());
        u.setActualizadoEn(LocalDateTime.now());
        UsuarioSistema guardado = usuarioRepository.save(u);

        String actor = authentication != null ? authentication.getName() : "ADMIN";
        registrarAuditoria(guardado, "FIRMANTE_ACTUALIZADO", actor,
                "Firma: " + u.isEsFirmanteEvaluacionDocente() + ", Título: " + u.getTituloFirmaEvaluacionDocente() + ", Obs: " + u.isPuedeObservarEvaluacionDocente() + ", Ratif: " + u.isPuedeModificarRatificacionDocente(), ipOrigen);

        return mapearFirmanteConfiguracion(guardado);
    }

    private ObservacionTerceroDto mapearObservacionTercero(EvaluacionDocenteObservacionTercero obs) {
        return ObservacionTerceroDto.builder()
                .id(obs.getId())
                .usuarioId(obs.getUsuarioId())
                .usuarioNombre(obs.getUsuarioNombre())
                .usuarioRol(obs.getUsuarioRol())
                .tituloFirma(obs.getTituloFirma())
                .observacion(obs.getObservacion())
                .fechaRegistro(obs.getCreadoEn())
                .fechaActualizacion(obs.getActualizadoEn())
                .build();
    }

    private FirmanteConfiguracionDto mapearFirmanteConfiguracion(UsuarioSistema u) {
        String titulo = u.getTituloFirmaEvaluacionDocente();
        if (titulo == null || titulo.isBlank()) {
            titulo = switch (u.getRolCodigo()) {
                case "TALENTO_HUMANO" -> "Jefe de Talento Humano";
                case "VICERRECTOR" -> "Dirección Académica";
                default -> "Autoridad Institucional";
            };
        }
        String rolNombre = switch (u.getRolCodigo()) {
            case "TALENTO_HUMANO" -> "Talento Humano";
            case "VICERRECTOR" -> "Vicerrector";
            case "ADMINISTRADOR_SISTEMA" -> "Administrador del Sistema";
            default -> u.getRolCodigo();
        };
        boolean esSoloVisual = "TALENTO_HUMANO".equals(u.getRolCodigo());
        return FirmanteConfiguracionDto.builder()
                .usuarioId(u.getId())
                .usuario(u.getUsuario())
                .nombreCompleto(u.getNombreCompleto())
                .correo(u.getCorreo())
                .rolCodigo(u.getRolCodigo())
                .rolNombre(rolNombre)
                .activo(u.isActivo())
                .esFirmante(u.isEsFirmanteEvaluacionDocente())
                .puedeObservar(u.isPuedeObservarEvaluacionDocente())
                .puedeModificarRatificacion(u.isPuedeModificarRatificacionDocente())
                .tituloFirma(titulo)
                .ordenFirma(u.getOrdenFirmaEvaluacionDocente())
                .esSoloVisual(esSoloVisual)
                .build();
    }

    private void registrarAuditoria(UsuarioSistema usuario, String accion, String actor, String detalle, String ipOrigen) {
        AuditoriaUsuario auditoria = new AuditoriaUsuario();
        auditoria.setUsuarioObjetivoId(usuario.getId());
        auditoria.setUsuarioObjetivoCi(usuario.getCi());
        auditoria.setAccion(accion);
        auditoria.setRealizadoPor(actor == null || actor.isBlank() ? "SISTEMA" : actor);
        auditoria.setDetalle(detalle);
        auditoria.setIpOrigen(ipOrigen != null && !ipOrigen.isBlank() ? ipOrigen : "127.0.0.1");
        auditoria.setFechaEvento(LocalDateTime.now());
        auditoriaUsuarioRepository.save(auditoria);
    }
}
