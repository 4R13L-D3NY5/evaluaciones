package com.xpertiflow.evaluaciones.api.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.xpertiflow.evaluaciones.api.dto.CalificacionOmrResponseDto;
import com.xpertiflow.evaluaciones.api.dto.AjustarCalificacionOmrRequestDto;
import com.xpertiflow.evaluaciones.api.dto.AnulacionPreguntaOmrRequestDto;
import com.xpertiflow.evaluaciones.api.dto.AnulacionPreguntaOmrResponseDto;
import com.xpertiflow.evaluaciones.api.dto.ConfiguracionOmrDto;
import com.xpertiflow.evaluaciones.api.dto.CorregirClavePatronRequestDto;
import com.xpertiflow.evaluaciones.api.dto.CorregirClavePatronResponseDto;
import com.xpertiflow.evaluaciones.api.dto.PatronCalificadoResponseDto;
import com.xpertiflow.evaluaciones.api.dto.RecalificarOmrRequestDto;
import com.xpertiflow.evaluaciones.api.dto.ReprogramacionOmrRequestDto;
import com.xpertiflow.evaluaciones.api.dto.EstudianteNominaOmrDto;
import com.xpertiflow.evaluaciones.api.dto.VarianteVinculadaDto;
import com.xpertiflow.evaluaciones.application.OmrProcesamientoService;
import com.xpertiflow.evaluaciones.application.OmrEscaneadoService;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaTypeFactory;
import org.springframework.http.MediaType;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import jakarta.validation.Valid;
import jakarta.servlet.http.HttpServletRequest;

import java.util.List;

@RestController
@RequestMapping("/api/omr")
@RequiredArgsConstructor
@Tag(name = "Procesamiento OMR", description = "Lectura de códigos y respuestas de cartillas escaneadas")
public class OmrProcesamientoController {
    private final OmrProcesamientoService omrProcesamientoService;
    private final OmrEscaneadoService omrEscaneadoService;

    @GetMapping("/{rolExamenId}/calificaciones/{calificacionId}/escaneado")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES','PERSONAL_EVALUACIONES') and @accesoAcademicoService.puedeAccederRol(#rolExamenId, authentication)")
    @Operation(summary = "Consultar el escaneado original asociado a una calificación OMR")
    public ResponseEntity<Resource> escaneado(@PathVariable String rolExamenId, @PathVariable Long calificacionId) {
        return omrEscaneadoService.buscar(rolExamenId, calificacionId)
                .map(archivo -> ResponseEntity.ok()
                        .cacheControl(CacheControl.noStore())
                        .header("X-Content-Type-Options", "nosniff")
                        .header(HttpHeaders.CONTENT_DISPOSITION,
                                ContentDisposition.inline().filename(archivo.getFileName().toString()).build().toString())
                        .contentType(MediaTypeFactory.getMediaType(archivo.getFileName().toString())
                                .orElse(MediaType.APPLICATION_OCTET_STREAM))
                        .body((Resource) new FileSystemResource(archivo)))
                .orElseGet(() -> ResponseEntity.notFound().build());
    }

    @PostMapping("/{rolExamenId}/procesar")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES','PERSONAL_EVALUACIONES')")
    @Operation(summary = "Enviar un escaneo de cartillas al motor OMR")
    public ResponseEntity<JsonNode> procesar(@PathVariable String rolExamenId,
                                             @RequestParam("file") MultipartFile archivo,
                                             @RequestParam(required = false) String impresora,
                                             @RequestParam(required = false, defaultValue = "false") boolean permitirCantidadDiferente,
                                             @RequestParam(required = false, defaultValue = "false") boolean reemplazarPrevias,
                                             Authentication authentication,
                                             HttpServletRequest httpRequest) {
        return ResponseEntity.accepted().body(
                omrProcesamientoService.solicitar(rolExamenId, archivo, impresora, permitirCantidadDiferente,
                        reemplazarPrevias, authentication, httpRequest == null ? null : httpRequest.getRemoteAddr()));
    }

    @PostMapping("/{rolExamenId}/procesar-lectura")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES','PERSONAL_EVALUACIONES')")
    @Operation(summary = "Leer código y respuestas de un escaneo para conciliación")
    public ResponseEntity<JsonNode> procesarLectura(@PathVariable String rolExamenId,
                                                    @RequestParam("file") MultipartFile archivo,
                                                    @RequestParam(required = false) String impresora) {
        return ResponseEntity.accepted().body(omrProcesamientoService.solicitarLecturaConciliacion(rolExamenId, archivo, impresora));
    }

    @GetMapping("/jobs/{jobId}")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES','PERSONAL_EVALUACIONES')")
    @Operation(summary = "Consultar el resultado de lectura OMR")
    public ResponseEntity<JsonNode> consultar(@PathVariable String jobId) {
        return ResponseEntity.ok(omrProcesamientoService.consultar(jobId));
    }

    @GetMapping("/{rolExamenId}/calificaciones")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES','PERSONAL_EVALUACIONES')")
    @Operation(summary = "Listar calificaciones OMR persistidas de una evaluación")
    public ResponseEntity<List<CalificacionOmrResponseDto>> listarCalificaciones(@PathVariable String rolExamenId) {
        return ResponseEntity.ok(omrProcesamientoService.listarCalificaciones(rolExamenId));
    }

    @GetMapping("/{rolExamenId}/patron-calificado")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES','PERSONAL_EVALUACIONES','DIRECTOR_CARRERA','VICERRECTOR','DOCENTE') and @accesoAcademicoService.puedeAccederRol(#rolExamenId, authentication)")
    @Operation(summary = "Consultar el patrón de respuestas después de entregar o devolver el examen")
    public ResponseEntity<PatronCalificadoResponseDto> consultarPatronCalificado(@PathVariable String rolExamenId,
                                                                                    Authentication authentication) {
        return ResponseEntity.ok(omrProcesamientoService.consultarPatronCalificado(rolExamenId, authentication));
    }

    @GetMapping(value = "/{rolExamenId}/patron-calificado/pdf", produces = MediaType.APPLICATION_PDF_VALUE)
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES','PERSONAL_EVALUACIONES','DIRECTOR_CARRERA','VICERRECTOR','DOCENTE') and @accesoAcademicoService.puedeAccederRol(#rolExamenId, authentication)")
    @Operation(summary = "Generar el PDF del patrón de respuestas después de entregar o devolver el examen")
    public ResponseEntity<byte[]> imprimirPatronCalificado(@PathVariable String rolExamenId,
                                                            Authentication authentication,
                                                            HttpServletRequest request) {
        byte[] pdf = omrProcesamientoService.generarPatronCalificadoPdf(rolExamenId,
                authentication == null ? null : authentication.getName(),
                request == null ? null : request.getRemoteAddr(), authentication);
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION,
                        "inline; filename=patron-oficial-" + rolExamenId + ".pdf")
                .cacheControl(CacheControl.noStore())
                .contentType(MediaType.APPLICATION_PDF)
                .body(pdf);
    }

    @GetMapping("/configuracion")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES','PERSONAL_EVALUACIONES')")
    @Operation(summary = "Consultar parámetros de lectura OMR")
    public ResponseEntity<ConfiguracionOmrDto> obtenerConfiguracion() {
        return ResponseEntity.ok(omrProcesamientoService.obtenerConfiguracion());
    }

    @PutMapping("/configuracion")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES')")
    @Operation(summary = "Guardar parámetros de lectura OMR")
    public ResponseEntity<ConfiguracionOmrDto> guardarConfiguracion(
            @Valid @RequestBody ConfiguracionOmrDto request) {
        return ResponseEntity.ok(omrProcesamientoService.guardarConfiguracion(request));
    }

    @GetMapping("/configuraciones")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES','PERSONAL_EVALUACIONES')")
    @Operation(summary = "Listar configuraciones OMR general, por campus y por impresora")
    public ResponseEntity<List<ConfiguracionOmrDto>> listarConfiguraciones() {
        return ResponseEntity.ok(omrProcesamientoService.listarConfiguraciones());
    }

    @PutMapping("/configuraciones")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES')")
    @Operation(summary = "Guardar una configuración OMR por alcance")
    public ResponseEntity<ConfiguracionOmrDto> guardarConfiguracionPorAlcance(
            @Valid @RequestBody ConfiguracionOmrDto request) {
        return ResponseEntity.ok(omrProcesamientoService.guardarConfiguracionPorAlcance(request));
    }

    @DeleteMapping("/configuraciones/{id}")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES')")
    @Operation(summary = "Desactivar una configuración OMR específica")
    public ResponseEntity<Void> eliminarConfiguracion(@PathVariable Short id) {
        omrProcesamientoService.eliminarConfiguracion(id);
        return ResponseEntity.noContent().build();
    }

    @PutMapping("/{rolExamenId}/calificaciones/ajustar")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES','PERSONAL_EVALUACIONES')")
    @Operation(summary = "Guardar una corrección manual de código y respuestas OMR")
    public ResponseEntity<CalificacionOmrResponseDto> ajustarCalificacion(
            @PathVariable String rolExamenId,
            @Valid @RequestBody AjustarCalificacionOmrRequestDto request,
            Authentication authentication,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(omrProcesamientoService.ajustarCalificacion(rolExamenId, request, authentication,
                httpRequest == null ? null : httpRequest.getRemoteAddr()));
    }

    @GetMapping("/{rolExamenId}/anulaciones-preguntas")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES') and @accesoAcademicoService.puedeAccederRol(#rolExamenId, authentication)")
    @Operation(summary = "Listar preguntas OMR anuladas de una evaluación")
    public ResponseEntity<List<AnulacionPreguntaOmrResponseDto>> listarAnulaciones(@PathVariable String rolExamenId) {
        return ResponseEntity.ok(omrProcesamientoService.listarAnulaciones(rolExamenId));
    }

    @PostMapping("/{rolExamenId}/anulaciones-preguntas")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES') and @accesoAcademicoService.puedeAccederRol(#rolExamenId, authentication)")
    @Operation(summary = "Anular una pregunta OMR por variante")
    public ResponseEntity<AnulacionPreguntaOmrResponseDto> anularPregunta(
            @PathVariable String rolExamenId,
            @Valid @RequestBody AnulacionPreguntaOmrRequestDto request,
            Authentication authentication,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(omrProcesamientoService.anularPregunta(rolExamenId, request, authentication,
                httpRequest == null ? null : httpRequest.getRemoteAddr()));
    }

    @DeleteMapping("/{rolExamenId}/anulaciones-preguntas/{letraVariante}/{numeroPregunta}")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES') and @accesoAcademicoService.puedeAccederRol(#rolExamenId, authentication)")
    @Operation(summary = "Reactivar una pregunta OMR anulada")
    public ResponseEntity<Void> reactivarPregunta(
            @PathVariable String rolExamenId,
            @PathVariable String letraVariante,
            @PathVariable Integer numeroPregunta,
            Authentication authentication,
            HttpServletRequest httpRequest) {
        omrProcesamientoService.reactivarPregunta(rolExamenId, letraVariante, numeroPregunta, authentication,
                httpRequest == null ? null : httpRequest.getRemoteAddr());
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/{rolExamenId}/preguntas/{letraVariante}/{numeroPregunta}/variantes-vinculadas")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES') and @accesoAcademicoService.puedeAccederRol(#rolExamenId, authentication)")
    @Operation(summary = "Consultar variantes donde se repite la misma pregunta del banco")
    public ResponseEntity<VarianteVinculadaDto.ResumenVariantesVinculadasDto> consultarVariantesVinculadas(
            @PathVariable String rolExamenId,
            @PathVariable String letraVariante,
            @PathVariable Integer numeroPregunta) {
        return ResponseEntity.ok(omrProcesamientoService.consultarVariantesVinculadas(rolExamenId, letraVariante, numeroPregunta));
    }

    @PutMapping("/{rolExamenId}/preguntas/corregir-clave")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES') and @accesoAcademicoService.puedeAccederRol(#rolExamenId, authentication)")
    @Operation(summary = "Corregir la clave de respuestas de una pregunta con propagación y recálculo automático")
    public ResponseEntity<CorregirClavePatronResponseDto> corregirClavePatron(
            @PathVariable String rolExamenId,
            @Valid @RequestBody CorregirClavePatronRequestDto request,
            Authentication authentication,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(omrProcesamientoService.corregirClavePatron(rolExamenId, request, authentication,
                httpRequest == null ? null : httpRequest.getRemoteAddr()));
    }

    @PostMapping("/{rolExamenId}/recalificar")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES','PERSONAL_EVALUACIONES') and @accesoAcademicoService.puedeAccederRol(#rolExamenId, authentication)")
    @Operation(summary = "Recalificar una evaluación OMR con auditoría formal")
    public ResponseEntity<List<CalificacionOmrResponseDto>> recalificarEvaluacion(
            @PathVariable String rolExamenId,
            @Valid @RequestBody RecalificarOmrRequestDto request,
            Authentication authentication,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(omrProcesamientoService.recalificarEvaluacion(rolExamenId, request, authentication,
                httpRequest == null ? null : httpRequest.getRemoteAddr()));
    }

    @PostMapping("/{rolExamenId}/estudiantes/{codigoEstudiante}/anular-examen")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES','PERSONAL_EVALUACIONES') and @accesoAcademicoService.puedeAccederRol(#rolExamenId, authentication)")
    @Operation(summary = "Anular o restaurar el examen de un estudiante individual")
    public ResponseEntity<CalificacionOmrResponseDto> anularExamenEstudiante(
            @PathVariable String rolExamenId,
            @PathVariable String codigoEstudiante,
            @RequestParam(defaultValue = "true") boolean anular,
            @RequestParam(required = false, defaultValue = "Anulación administrativa") String motivo,
            Authentication authentication,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(omrProcesamientoService.anularExamenEstudiante(rolExamenId, codigoEstudiante, anular, motivo, authentication,
                httpRequest == null ? null : httpRequest.getRemoteAddr()));
    }

    @DeleteMapping("/{rolExamenId}/estudiantes/{codigoEstudiante}/calificacion")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES','PERSONAL_EVALUACIONES') and @accesoAcademicoService.puedeAccederRol(#rolExamenId, authentication)")
    @Operation(summary = "Eliminar una calificación OMR errónea no sincronizada con el SEA")
    public ResponseEntity<Void> eliminarCalificacionEstudiante(
            @PathVariable String rolExamenId,
            @PathVariable String codigoEstudiante,
            Authentication authentication,
            HttpServletRequest httpRequest) {
        omrProcesamientoService.eliminarCalificacionEstudiante(rolExamenId, codigoEstudiante, authentication,
                httpRequest == null ? null : httpRequest.getRemoteAddr());
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/{rolExamenId}/estudiantes-nomina")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES','PERSONAL_EVALUACIONES') and @accesoAcademicoService.puedeAccederRol(#rolExamenId, authentication)")
    @Operation(summary = "Listar nómina oficial de estudiantes y estado de calificación para reprogramación")
    public ResponseEntity<List<EstudianteNominaOmrDto>> listarEstudiantesNomina(@PathVariable String rolExamenId) {
        return ResponseEntity.ok(omrProcesamientoService.listarEstudiantesNomina(rolExamenId));
    }

    @PostMapping("/{rolExamenId}/estudiantes/{codigoEstudiante}/reprogramar")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES','PERSONAL_EVALUACIONES') and @accesoAcademicoService.puedeAccederRol(#rolExamenId, authentication)")
    @Operation(summary = "Registrar o actualizar la calificación de un estudiante por examen oral reprogramado")
    public ResponseEntity<CalificacionOmrResponseDto> registrarReprogramacionEstudiante(
            @PathVariable String rolExamenId,
            @PathVariable String codigoEstudiante,
            @Valid @RequestBody ReprogramacionOmrRequestDto request,
            Authentication authentication,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(omrProcesamientoService.registrarReprogramacionEstudiante(
                rolExamenId, codigoEstudiante, request, authentication,
                httpRequest == null ? null : httpRequest.getRemoteAddr()));
    }

    @PostMapping("/{rolExamenId}/estudiantes/{codigoEstudiante}/revertir-reprogramacion")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES','PERSONAL_EVALUACIONES') and @accesoAcademicoService.puedeAccederRol(#rolExamenId, authentication)")
    @Operation(summary = "Revertir calificación de reprogramación y restaurar calificación original OMR si existía")
    public ResponseEntity<CalificacionOmrResponseDto> revertirReprogramacionEstudiante(
            @PathVariable String rolExamenId,
            @PathVariable String codigoEstudiante,
            Authentication authentication,
            HttpServletRequest httpRequest) {
        return ResponseEntity.ok(omrProcesamientoService.revertirReprogramacionEstudiante(
                rolExamenId, codigoEstudiante, authentication,
                httpRequest == null ? null : httpRequest.getRemoteAddr()));
    }
}
