package com.xpertiflow.evaluaciones.api.controller;

import com.xpertiflow.evaluaciones.api.dto.evaluaciondocente.*;
import com.xpertiflow.evaluaciones.domain.entity.MateriaAsignacionDirector;
import com.xpertiflow.evaluaciones.application.evaluaciondocente.EvaluacionDocenteCorteService;
import com.xpertiflow.evaluaciones.application.evaluaciondocente.EvaluacionDocenteEstudianteService;
import com.xpertiflow.evaluaciones.application.evaluaciondocente.EvaluacionDocenteService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;

@Slf4j
@RestController
@RequestMapping("/api/evaluacion-docente")
@RequiredArgsConstructor
@Tag(name = "Evaluación Docente", description = "Instrumentos y aplicación de evaluaciones docentes por Directores de Carrera y Administradores")
public class EvaluacionDocenteController {

    private final EvaluacionDocenteService evaluacionDocenteService;
    private final EvaluacionDocenteEstudianteService evaluacionDocenteEstudianteService;
    private final com.xpertiflow.evaluaciones.application.evaluaciondocente.EvaluacionDocenteReportesService evaluacionDocenteReportesService;
    private final EvaluacionDocenteCorteService evaluacionDocenteCorteService;

    @GetMapping("/instrumento-vigente")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES','DIRECTOR_CARRERA','VICERRECTOR','TALENTO_HUMANO')")
    @Operation(summary = "Obtener el instrumento de evaluación docente que se encuentra actualmente en vigencia")
    public ResponseEntity<EvaluacionInstrumentoDto> obtenerInstrumentoVigente() {
        return ResponseEntity.ok(evaluacionDocenteService.obtenerInstrumentoVigente());
    }

    @GetMapping("/instrumentos")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES')")
    @Operation(summary = "Listar todos los instrumentos registrados (Administración)")
    public ResponseEntity<List<EvaluacionInstrumentoDto>> listarInstrumentos() {
        return ResponseEntity.ok(evaluacionDocenteService.listarInstrumentos());
    }

    @GetMapping("/instrumentos/{id}")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES')")
    @Operation(summary = "Obtener detalle completo de un instrumento por su ID")
    public ResponseEntity<EvaluacionInstrumentoDto> obtenerInstrumentoPorId(@PathVariable String id) {
        return ResponseEntity.ok(evaluacionDocenteService.obtenerInstrumentoPorId(id));
    }

    @PostMapping("/instrumentos")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES')")
    @Operation(summary = "Crear o actualizar un instrumento de evaluación docente")
    public ResponseEntity<EvaluacionInstrumentoDto> guardarInstrumento(
            @Valid @RequestBody CrearOEditarInstrumentoRequestDto dto,
            Authentication authentication) {
        String usuario = authentication != null ? authentication.getName() : "ADMIN_EVALUACIONES";
        return ResponseEntity.ok(evaluacionDocenteService.crearOActualizarInstrumento(dto, usuario));
    }

    @PutMapping("/instrumentos/{id}/poner-en-vigencia")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES')")
    @Operation(summary = "Activar un instrumento y ponerlo en vigencia exclusiva")
    public ResponseEntity<EvaluacionInstrumentoDto> ponerEnVigencia(
            @PathVariable String id,
            Authentication authentication) {
        String usuario = authentication != null ? authentication.getName() : "ADMIN_EVALUACIONES";
        return ResponseEntity.ok(evaluacionDocenteService.ponerEnVigencia(id, usuario));
    }

    @GetMapping("/registros")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES','DIRECTOR_CARRERA','VICERRECTOR','TALENTO_HUMANO')")
    @Operation(summary = "Listar evaluaciones docentes aplicadas por gestión, sede y carrera")
    public ResponseEntity<List<EvaluacionDocenteRegistroDto>> listarRegistros(
            @RequestParam String gestion,
            @RequestParam String sedeCodigo,
            @RequestParam(required = false) String carreraCodigo) {
        return ResponseEntity.ok(evaluacionDocenteService.listarRegistros(gestion, sedeCodigo, carreraCodigo));
    }

    @GetMapping("/registros/{id}")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES','DIRECTOR_CARRERA','VICERRECTOR','TALENTO_HUMANO')")
    @Operation(summary = "Obtener el detalle y respuestas de una evaluación docente aplicada")
    public ResponseEntity<EvaluacionDocenteRegistroDto> obtenerRegistroPorId(@PathVariable String id) {
        return ResponseEntity.ok(evaluacionDocenteService.obtenerRegistroPorId(id));
    }

    @PostMapping("/aplicar")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES','DIRECTOR_CARRERA')")
    @Operation(summary = "Aplicar y guardar una evaluación docente")
    public ResponseEntity<EvaluacionDocenteRegistroDto> aplicarEvaluacion(
            @Valid @RequestBody EvaluacionDocenteAplicarRequestDto dto,
            Authentication authentication) {
        return ResponseEntity.ok(evaluacionDocenteService.aplicarEvaluacion(dto, authentication));
    }

    @DeleteMapping("/registros/{id}")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES')")
    @Operation(summary = "Restablecer evaluación docente (exclusivo Administrador) para permitir re-evaluación")
    public ResponseEntity<Void> restablecerEvaluacion(
            @PathVariable String id,
            Authentication authentication) {
        String usuario = authentication != null ? authentication.getName() : "ADMIN_EVALUACIONES";
        evaluacionDocenteService.restablecerEvaluacion(id, usuario);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/avance-estudiantes")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES','DIRECTOR_CARRERA','VICERRECTOR','TALENTO_HUMANO')")
    @Operation(summary = "Consultar avance de evaluación docente por estudiantes (ej. 3/5) en una carrera")
    public ResponseEntity<List<EstudianteAvanceEvaluacionDto>> listarAvanceEstudiantes(
            @RequestParam String sedeCodigo,
            @RequestParam String carreraCodigo,
            @RequestParam(required = false) String gestion) {
        return ResponseEntity.ok(evaluacionDocenteEstudianteService.listarAvanceEstudiantesPorCarrera(sedeCodigo, carreraCodigo, gestion));
    }

    @GetMapping("/resumen-consolidado")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES','DIRECTOR_CARRERA','VICERRECTOR','TALENTO_HUMANO')")
    @Operation(summary = "Obtener resumen consolidado (50% Director + 50% Estudiantes) por materia y docente")
    public ResponseEntity<List<EvaluacionConsolidadaDocenteMateriaDto>> listarResumenConsolidado(
            @RequestParam String sedeCodigo,
            @RequestParam String carreraCodigo,
            @RequestParam(required = false) String gestion) {
        return ResponseEntity.ok(evaluacionDocenteEstudianteService.listarResumenConsolidado(sedeCodigo, carreraCodigo, gestion));
    }

    @GetMapping("/semestres/estados")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES','DIRECTOR_CARRERA','VICERRECTOR','TALENTO_HUMANO')")
    @Operation(summary = "Consultar el estado de habilitación de evaluación por semestres para una carrera")
    public ResponseEntity<List<SemestreHabilitacionEstadoDto>> listarEstadosSemestres(
            @RequestParam String sedeCodigo,
            @RequestParam String carreraCodigo,
            @RequestParam(required = false) String gestion) {
        return ResponseEntity.ok(evaluacionDocenteEstudianteService.listarEstadosSemestres(sedeCodigo, carreraCodigo, gestion));
    }

    @PostMapping("/semestres/habilitar")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES','DIRECTOR_CARRERA')")
    @Operation(summary = "Habilitar la evaluación docente por 90 minutos para uno o varios semestres")
    public ResponseEntity<List<SemestreHabilitacionEstadoDto>> habilitarSemestres(
            @Valid @RequestBody HabilitarSemestresRequestDto request,
            Authentication authentication) {
        String usuario = authentication != null ? authentication.getName() : "DIRECTOR";
        return ResponseEntity.ok(evaluacionDocenteEstudianteService.habilitarSemestres(request, usuario));
    }

    @PostMapping("/semestres/deshabilitar")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES','DIRECTOR_CARRERA')")
    @Operation(summary = "Cerrar anticipadamente la ventana de evaluación para un semestre específico")
    public ResponseEntity<List<SemestreHabilitacionEstadoDto>> deshabilitarSemestre(
            @RequestParam String sedeCodigo,
            @RequestParam String carreraCodigo,
            @RequestParam Integer semestre,
            @RequestParam(required = false) String gestion,
            Authentication authentication) {
        String usuario = authentication != null ? authentication.getName() : "DIRECTOR";
        return ResponseEntity.ok(evaluacionDocenteEstudianteService.deshabilitarSemestre(sedeCodigo, carreraCodigo, gestion, semestre, usuario));
    }

    @GetMapping({"/periodo/estado", "/periodo-estado"})
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES','DIRECTOR_CARRERA','VICERRECTOR','TALENTO_HUMANO')")
    @Operation(summary = "Consultar el estado del período de evaluación docente (abierto o cerrado)")
    public ResponseEntity<java.util.Map<String, Object>> obtenerEstadoPeriodo() {
        return ResponseEntity.ok(java.util.Map.of(
                "periodoEvaluacionDocenteAbierto", evaluacionDocenteReportesService.obtenerEstadoPeriodo()
        ));
    }

    @PutMapping({"/periodo/conmutar", "/periodo-estado"})
    @PreAuthorize("hasRole('ADMINISTRADOR_SISTEMA')")
    @Operation(summary = "Cerrar o reabrir el período institucional de evaluación docente (exclusivo Administrador)")
    public ResponseEntity<java.util.Map<String, Object>> conmutarPeriodoEvaluacion(
            @RequestParam boolean abierto,
            Authentication authentication,
            jakarta.servlet.http.HttpServletRequest request) {
        String ipOrigen = com.xpertiflow.evaluaciones.infrastructure.security.ClientIpUtil.obtenerIpCliente(request);
        boolean nuevo = evaluacionDocenteReportesService.conmutarPeriodoEvaluacion(abierto, authentication, ipOrigen);
        return ResponseEntity.ok(java.util.Map.of(
                "periodoEvaluacionDocenteAbierto", nuevo
        ));
    }

    @GetMapping({"/reportes/ratificaciones", "/reportes/ratificados"})
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES','DIRECTOR_CARRERA','VICERRECTOR','TALENTO_HUMANO')")
    @Operation(summary = "Reporte de Docentes Ratificados (>=71) y No Ratificados (<=70) por Asignatura/Materia, incluyendo Acefalías y Validaciones")
    public ResponseEntity<List<DocenteRatificacionMateriaDto>> listarReporteRatificados(
            @RequestParam String gestion,
            @RequestParam String sedeCodigo,
            @RequestParam(required = false) String carreraCodigo,
            @RequestParam(required = false) String estadoFiltro) {
        return ResponseEntity.ok(evaluacionDocenteReportesService.listarReporteRatificados(gestion, sedeCodigo, carreraCodigo, estadoFiltro));
    }

    @PostMapping(value = "/validaciones-rol", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES','DIRECTOR_CARRERA','VICERRECTOR','TALENTO_HUMANO')")
    @Operation(summary = "Guardar validación u observación por rol (Director Carrera, Director Académico, Vicerrector) con adjunto PDF opcional")
    public ResponseEntity<ValidacionRolDto> guardarValidacionRol(
            @Valid @ModelAttribute GuardarValidacionRolRequestDto dto,
            @RequestPart(value = "archivoPdf", required = false) MultipartFile archivoPdf,
            Authentication authentication) {
        return ResponseEntity.ok(evaluacionDocenteReportesService.guardarValidacionRol(dto, archivoPdf, authentication));
    }

    @PostMapping("/validaciones/validar-carrera")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES','DIRECTOR_CARRERA','VICERRECTOR')")
    @Operation(summary = "Validar masivamente todas las asignaturas pendientes de una carrera para un rol")
    public ResponseEntity<java.util.Map<String, Object>> validarCarreraMasivo(
            @Valid @RequestBody ValidarCarreraRequestDto dto,
            Authentication authentication) {
        return ResponseEntity.ok(evaluacionDocenteReportesService.validarCarreraMasivo(dto, authentication));
    }

    @GetMapping("/buscar-docentes")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES','DIRECTOR_CARRERA','VICERRECTOR','TALENTO_HUMANO')")
    @Operation(summary = "Buscar docentes por C.I. o Nombre para autocompletado en asignaciones y grupos")
    public ResponseEntity<List<DocenteBusquedaDto>> buscarDocentes(
            @RequestParam(name = "q", required = false, defaultValue = "") String query) {
        return ResponseEntity.ok(evaluacionDocenteReportesService.buscarDocentes(query));
    }

    @PostMapping("/asignar-docente-acefalia")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES','DIRECTOR_CARRERA','VICERRECTOR')")
    @Operation(summary = "Asignar docente a una materia acéfala o crear un nuevo grupo oficial")
    public ResponseEntity<MateriaAsignacionDirector> asignarDocenteAcefalia(
            @Valid @RequestBody AsignarDocenteAcefaliaRequestDto dto,
            Authentication authentication) {
        return ResponseEntity.ok(evaluacionDocenteReportesService.asignarDocenteAcefalia(dto, authentication));
    }

    @DeleteMapping("/asignacion-director")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES','DIRECTOR_CARRERA','VICERRECTOR')")
    @Operation(summary = "Eliminar grupo asignado o revertir reasignación creada por el Director")
    public ResponseEntity<Void> eliminarAsignacionDirector(
            @RequestParam String gestion,
            @RequestParam String sedeCodigo,
            @RequestParam String carreraCodigo,
            @RequestParam String materiaCodigo,
            @RequestParam String grupoCodigo,
            Authentication authentication) {
        evaluacionDocenteReportesService.eliminarAsignacionDirector(
                gestion, sedeCodigo, carreraCodigo, materiaCodigo, grupoCodigo, authentication);
        return ResponseEntity.noContent().build();
    }

    @PutMapping("/proyeccion-materia")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES','DIRECTOR_CARRERA','VICERRECTOR')")
    @Operation(summary = "Habilitar o deshabilitar una materia en la proyección de la siguiente gestión")
    public ResponseEntity<com.xpertiflow.evaluaciones.domain.entity.MateriaProyeccionEstado> toggleMateriaProyeccion(
            @Valid @RequestBody ToggleMateriaProyeccionRequestDto dto,
            Authentication authentication) {
        return ResponseEntity.ok(evaluacionDocenteReportesService.toggleMateriaProyeccion(dto, authentication));
    }

    @GetMapping("/ventanas-validacion")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES','DIRECTOR_CARRERA','VICERRECTOR','TALENTO_HUMANO')")
    @Operation(summary = "Obtener el estado de las ventanas de validación para Directores y Dirección Académica")
    public ResponseEntity<ConfiguracionVentanasValidacionDto> obtenerVentanasValidacion() {
        return ResponseEntity.ok(evaluacionDocenteReportesService.obtenerVentanasValidacion());
    }

    @PutMapping("/ventanas-validacion")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','VICERRECTOR')")
    @Operation(summary = "Habilitar o deshabilitar ventanas de validación para Directores de Carrera y Dirección Académica")
    public ResponseEntity<ConfiguracionVentanasValidacionDto> actualizarVentanasValidacion(
            @RequestBody ConfiguracionVentanasValidacionDto dto,
            Authentication authentication) {
        return ResponseEntity.ok(evaluacionDocenteReportesService.actualizarVentanasValidacion(dto, authentication));
    }

    @PostMapping("/cortes/cerrar-periodo")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','VICERRECTOR')")
    @Operation(summary = "Cerrar ventanas de validación y generar reporte versionado (v1, v2...) para carreras con cambios")
    public ResponseEntity<java.util.Map<String, Object>> cerrarPeriodoYGenerarCorte(
            @Valid @RequestBody CerrarPeriodoRequestDto dto,
            Authentication authentication) {
        return ResponseEntity.ok(evaluacionDocenteCorteService.cerrarPeriodoYGenerarCorte(dto, authentication));
    }

    @GetMapping("/cortes")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','VICERRECTOR','TALENTO_HUMANO','DIRECTOR_CARRERA','RESPONSABLE_EVALUACIONES')")
    @Operation(summary = "Listar versiones de cortes generados por cierre de período")
    public ResponseEntity<List<CorteVersionResumenDto>> listarCortes(
            @RequestParam String gestion,
            @RequestParam String sedeCodigo,
            @RequestParam(required = false) String carreraCodigo) {
        return ResponseEntity.ok(evaluacionDocenteCorteService.listarCortes(gestion, sedeCodigo, carreraCodigo));
    }

    @GetMapping("/cortes/{id}")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','VICERRECTOR','TALENTO_HUMANO','DIRECTOR_CARRERA','RESPONSABLE_EVALUACIONES')")
    @Operation(summary = "Obtener el detalle completo y trazabilidad de cambios de un corte de versión")
    public ResponseEntity<CorteVersionDetalleDto> obtenerDetalleCorte(@PathVariable Long id) {
        return ResponseEntity.ok(evaluacionDocenteCorteService.obtenerDetalleCorte(id));
    }

    @GetMapping("/cortes/{id}/excel")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','VICERRECTOR','TALENTO_HUMANO','DIRECTOR_CARRERA','RESPONSABLE_EVALUACIONES')")
    @Operation(summary = "Descargar en Excel el reporte de un corte de versión (resaltando cambios en v2+)")
    public ResponseEntity<byte[]> exportarCorteExcel(@PathVariable Long id) {
        byte[] bytes = evaluacionDocenteCorteService.exportarCorteExcel(id);
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"))
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"CORTE_VERSION_" + id + ".xlsx\"")
                .body(bytes);
    }

    @GetMapping("/validaciones/adjunto-archivo")
    @Operation(summary = "Descargar documento PDF adjunto de una observación")
    public ResponseEntity<Resource> obtenerAdjuntoValidacion(@RequestParam String nombre) {
        Resource recurso = evaluacionDocenteReportesService.obtenerAdjuntoValidacion(nombre);
        return ResponseEntity.ok()
                .contentType(MediaType.APPLICATION_PDF)
                .header(HttpHeaders.CONTENT_DISPOSITION, "inline; filename=\"" + recurso.getFilename() + "\"")
                .body(recurso);
    }

    @PutMapping({"/reportes/ratificaciones/{id}/modificar", "/ratificacion/{id}"})
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','TALENTO_HUMANO','VICERRECTOR')")
    @Operation(summary = "Modificar manualmente la ratificación de un docente en una materia (con motivo obligatorio)")
    public ResponseEntity<DocenteRatificacionMateriaDto> modificarRatificacion(
            @PathVariable Long id,
            @Valid @RequestBody ModificarRatificacionRequestDto dto,
            Authentication authentication,
            jakarta.servlet.http.HttpServletRequest request) {
        String ipOrigen = com.xpertiflow.evaluaciones.infrastructure.security.ClientIpUtil.obtenerIpCliente(request);
        return ResponseEntity.ok(evaluacionDocenteReportesService.modificarRatificacion(id, dto, authentication, ipOrigen));
    }

    @PutMapping("/reportes/ratificaciones/modificar-por-clave")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','TALENTO_HUMANO','VICERRECTOR')")
    @Operation(summary = "Modificar manualmente la ratificación de una materia reasignada o asignada por clave")
    public ResponseEntity<DocenteRatificacionMateriaDto> modificarRatificacionPorClave(
            @Valid @RequestBody ModificarRatificacionPorClaveRequestDto dto,
            Authentication authentication,
            jakarta.servlet.http.HttpServletRequest request) {
        String ipOrigen = com.xpertiflow.evaluaciones.infrastructure.security.ClientIpUtil.obtenerIpCliente(request);
        return ResponseEntity.ok(evaluacionDocenteReportesService.modificarRatificacionPorClave(dto, authentication, ipOrigen));
    }

    @GetMapping("/reportes/cumplimiento")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES','VICERRECTOR','TALENTO_HUMANO')")
    @Operation(summary = "Reporte de porcentaje de cumplimiento de evaluación docente por Sede, Carrera y Materia")
    public ResponseEntity<List<CumplimientoEvaluacionDto>> listarCumplimiento(
            @RequestParam String gestion,
            @RequestParam String sedeCodigo,
            @RequestParam(required = false) String carreraCodigo) {
        return ResponseEntity.ok(evaluacionDocenteReportesService.listarCumplimiento(gestion, sedeCodigo, carreraCodigo));
    }

    @GetMapping("/ficha-oficial")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES','DIRECTOR_CARRERA','VICERRECTOR','TALENTO_HUMANO')")
    @Operation(summary = "Obtener Ficha Oficial Consolidada de la Asignatura para el docente")
    public ResponseEntity<FichaOficialMateriaDocenteDto> obtenerFichaOficial(
            @RequestParam String gestion,
            @RequestParam String sedeCodigo,
            @RequestParam String carreraCodigo,
            @RequestParam String materiaCodigo,
            @RequestParam(required = false) String docenteCi,
            @RequestParam(required = false) String docenteNombre) {
        return ResponseEntity.ok(evaluacionDocenteReportesService.obtenerFichaOficial(
                gestion, sedeCodigo, carreraCodigo, materiaCodigo, docenteCi, docenteNombre));
    }

    @PutMapping("/ficha-oficial/director")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','DIRECTOR_CARRERA')")
    @Operation(summary = "Guardar o actualizar observaciones y retroalimentación del Director de Carrera")
    public ResponseEntity<Void> guardarObservacionesDirector(
            @Valid @RequestBody GuardarObservacionesDirectorRequestDto dto,
            Authentication authentication) {
        evaluacionDocenteReportesService.guardarObservacionesDirector(dto, authentication);
        return ResponseEntity.ok().build();
    }

    @PostMapping("/ficha-oficial/observacion-tercero")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','VICERRECTOR','TALENTO_HUMANO')")
    @Operation(summary = "Registrar o actualizar observación de un tercero autorizado en la asignatura")
    public ResponseEntity<ObservacionTerceroDto> guardarObservacionTercero(
            @Valid @RequestBody GuardarObservacionTerceroRequestDto dto,
            Authentication authentication) {
        return ResponseEntity.ok(evaluacionDocenteReportesService.guardarObservacionTercero(dto, authentication));
    }

    @GetMapping("/firmantes")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','TALENTO_HUMANO','VICERRECTOR')")
    @Operation(summary = "Listar usuarios firmantes y autoridades para configuración de firmas")
    public ResponseEntity<List<FirmanteConfiguracionDto>> listarFirmantes() {
        return ResponseEntity.ok(evaluacionDocenteReportesService.listarFirmantesConfiguracion());
    }

    @PutMapping("/firmantes/{usuarioId}")
    @PreAuthorize("hasRole('ADMINISTRADOR_SISTEMA')")
    @Operation(summary = "Actualizar configuración de firmante oficial (cargo/título, permisos de observación y ratificación)")
    public ResponseEntity<FirmanteConfiguracionDto> actualizarFirmante(
            @PathVariable Long usuarioId,
            @RequestBody ActualizarFirmanteRequestDto dto,
            Authentication authentication,
            jakarta.servlet.http.HttpServletRequest request) {
        String ipOrigen = com.xpertiflow.evaluaciones.infrastructure.security.ClientIpUtil.obtenerIpCliente(request);
        return ResponseEntity.ok(evaluacionDocenteReportesService.actualizarFirmanteConfiguracion(usuarioId, dto, authentication, ipOrigen));
    }
}
