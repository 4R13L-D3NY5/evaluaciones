package com.xpertiflow.evaluaciones.api.controller;

import com.xpertiflow.evaluaciones.api.dto.AuditoriaResponseDto;
import com.xpertiflow.evaluaciones.api.dto.CambiarModalidadRequestDto;
import com.xpertiflow.evaluaciones.api.dto.ReprogramarRangoRequestDto;
import com.xpertiflow.evaluaciones.api.dto.ReprogramarRangoResponseDto;
import com.xpertiflow.evaluaciones.api.dto.RolExamenRequestDto;
import com.xpertiflow.evaluaciones.api.dto.RolExamenResponseDto;
import com.xpertiflow.evaluaciones.api.dto.RestablecerRolRequestDto;
import com.xpertiflow.evaluaciones.api.dto.RestaurarRolRequestDto;
import com.xpertiflow.evaluaciones.api.dto.TransicionEstadoRequestDto;
import com.xpertiflow.evaluaciones.api.dto.ConciliacionEntregaResponseDto;
import com.xpertiflow.evaluaciones.application.RolExamenService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/roles-examen")
@RequiredArgsConstructor
@Tag(name = "Roles de Examen", description = "Gestión del cronograma de evaluaciones")
public class RolExamenController {

    private final RolExamenService rolExamenService;

    @GetMapping
    @Operation(summary = "Listar roles de examen, opcionalmente filtrados por sede y/o carrera")
    public ResponseEntity<List<RolExamenResponseDto>> listar(
            @RequestParam(required = false) String sedeCodigo,
            @RequestParam(required = false) String carreraCodigo,
            @RequestParam(required = false) String campus,
            Authentication authentication) {
        return ResponseEntity.ok(rolExamenService.listarFiltrado(sedeCodigo, carreraCodigo, campus, authentication));
    }

    @GetMapping("/{id}")
    @Operation(summary = "Obtener un rol de examen por ID")
    public ResponseEntity<RolExamenResponseDto> obtener(@PathVariable String id, Authentication authentication) {
        return ResponseEntity.ok(rolExamenService.obtenerPorId(id, authentication));
    }

    @GetMapping("/{id}/rezagados")
    @Operation(summary = "Listar estudiantes que rindieron o tienen generado examen rezagado/reprogramado en este rol")
    public ResponseEntity<List<com.xpertiflow.evaluaciones.api.dto.EstudianteRezagadoDto>> listarRezagados(
            @PathVariable String id,
            Authentication authentication) {
        return ResponseEntity.ok(rolExamenService.listarEstudiantesRezagados(id, authentication));
    }

    @PostMapping
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES','DIRECTOR_CARRERA','VICERRECTOR') and @accesoAcademicoService.puedeCrearRolExamen(#dto, authentication)")
    @Operation(summary = "Crear un nuevo rol de examen")
    public ResponseEntity<RolExamenResponseDto> crear(@Valid @RequestBody RolExamenRequestDto dto,
                                                       Authentication authentication) {
        return ResponseEntity.status(HttpStatus.CREATED).body(rolExamenService.crear(dto, authentication));
    }

    @PostMapping("/reprogramar-rango")
    @PreAuthorize("hasRole('ADMINISTRADOR_SISTEMA')")
    @Operation(summary = "Reprogramar masivamente por rango de fechas exámenes de una carrera (solo administrador)")
    public ResponseEntity<ReprogramarRangoResponseDto> reprogramarRango(
            @Valid @RequestBody ReprogramarRangoRequestDto dto,
            Authentication authentication) {
        return ResponseEntity.ok(rolExamenService.reprogramarRangoParaCarrera(dto, authentication));
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES','DIRECTOR_CARRERA','VICERRECTOR') and @accesoAcademicoService.puedeModificarRol(#id, authentication)")
    @Operation(summary = "Actualizar un rol de examen programado o validado")
    public ResponseEntity<RolExamenResponseDto> actualizar(
            @PathVariable String id,
            @Valid @RequestBody RolExamenRequestDto dto,
            Authentication authentication) {
        return ResponseEntity.ok(rolExamenService.actualizar(id, dto, authentication));
    }

    @PutMapping("/{id}/modalidad")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES','DIRECTOR_CARRERA','VICERRECTOR') and @accesoAcademicoService.puedeModificarRol(#id, authentication)")
    @Operation(summary = "Cambiar el tipo de examen programado o validado")
    public ResponseEntity<RolExamenResponseDto> cambiarModalidad(
            @PathVariable String id,
            @Valid @RequestBody CambiarModalidadRequestDto dto,
            Authentication authentication) {
        return ResponseEntity.ok(rolExamenService.cambiarModalidad(id, dto.getModalidad(), authentication));
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES','DIRECTOR_CARRERA','VICERRECTOR') and @accesoAcademicoService.puedeModificarRol(#id, authentication)")
    @Operation(summary = "Eliminar un rol de examen programado o validado")
    public ResponseEntity<Void> eliminar(@PathVariable String id, Authentication authentication) {
        rolExamenService.eliminar(id, authentication);
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/vaciar")
    @PreAuthorize("hasRole('ADMINISTRADOR_SISTEMA')")
    @Operation(summary = "Vaciar los roles de examen programados seleccionados (solo administrador)")
    public ResponseEntity<Void> vaciar(@RequestBody List<String> ids) {
        rolExamenService.eliminarProgramados(ids);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/{id}/transicion")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES','PERSONAL_EVALUACIONES') and @accesoAcademicoService.puedeAccederRol(#id, authentication)")
    @Operation(summary = "Transicionar el estado de un rol de examen")
    public ResponseEntity<RolExamenResponseDto> transicionarEstado(
            @PathVariable String id,
            @Valid @RequestBody TransicionEstadoRequestDto dto,
            Authentication authentication) {
        return ResponseEntity.ok(rolExamenService.transicionarEstado(id, dto, authentication));
    }

    @PostMapping("/{id}/restablecer")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES','PERSONAL_EVALUACIONES') and @accesoAcademicoService.puedeAccederRol(#id, authentication)")
    @Operation(summary = "Restablecer un rol de examen posterior a VALIDADO a VALIDADO")
    public ResponseEntity<RolExamenResponseDto> restablecerAValidado(
            @PathVariable String id,
            @Valid @RequestBody RestablecerRolRequestDto dto,
            Authentication authentication) {
        return ResponseEntity.ok(rolExamenService.restablecerAValidado(id, dto, authentication));
    }

    @PostMapping("/{id}/restaurar-previo")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES','PERSONAL_EVALUACIONES') and @accesoAcademicoService.puedeAccederRol(#id, authentication)")
    @Operation(summary = "Restaurar un rol de examen restablecido por error a su estado previo")
    public ResponseEntity<RolExamenResponseDto> restaurarEstadoPrevio(
            @PathVariable String id,
            @RequestBody(required = false) RestaurarRolRequestDto dto,
            Authentication authentication) {
        return ResponseEntity.ok(rolExamenService.restaurarEstadoPrevio(id, dto, authentication));
    }

    @GetMapping("/{id}/auditoria")
    @PreAuthorize("@accesoAcademicoService.puedeAccederRol(#id, authentication)")
    @Operation(summary = "Listar auditoría de un rol de examen")
    public ResponseEntity<List<AuditoriaResponseDto>> auditoria(@PathVariable String id,
                                                                 Authentication authentication) {
        return ResponseEntity.ok(rolExamenService.listarAuditoria(id, authentication));
    }

    @GetMapping("/{id}/conciliacion-entrega")
    @PreAuthorize("@accesoAcademicoService.puedeAccederRol(#id, authentication)")
    @Operation(summary = "Verificar regularización de pagos entre entrega y devolución")
    public ResponseEntity<ConciliacionEntregaResponseDto> verificarRegularizaciones(
            @PathVariable String id,
            @RequestParam(name = "simular", required = false, defaultValue = "false") boolean simular) {
        return ResponseEntity.ok(rolExamenService.verificarRegularizaciones(id, simular));
    }

    @PutMapping("/{id}/snapshot-entrega")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES','PERSONAL_EVALUACIONES') and @accesoAcademicoService.puedeModificarRol(#id, authentication)")
    @Operation(summary = "Guardar snapshot de lista de entrega de estudiantes")
    public ResponseEntity<Void> guardarSnapshotEntrega(
            @PathVariable String id,
            @RequestBody Map<String, String> payload) {
        rolExamenService.guardarSnapshotEntrega(id, payload.get("snapshotJson"));
        return ResponseEntity.ok().build();
    }

    @PutMapping("/{id}/conciliacion-devolucion")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA','RESPONSABLE_EVALUACIONES','PERSONAL_EVALUACIONES') and @accesoAcademicoService.puedeModificarRol(#id, authentication)")
    @Operation(summary = "Guardar conciliación de devolución con estudiantes regularizados")
    public ResponseEntity<Void> guardarConciliacionDevolucion(
            @PathVariable String id,
            @RequestBody Map<String, String> payload) {
        rolExamenService.guardarConciliacionDevolucion(id, payload.get("conciliacionJson"));
        return ResponseEntity.ok().build();
    }

    @GetMapping("/{id}/reprogramaciones")
    @PreAuthorize("@accesoAcademicoService.puedeAccederRol(#id, authentication)")
    @Operation(summary = "Listar agendas de exámenes reprogramados de un rol")
    public ResponseEntity<List<com.xpertiflow.evaluaciones.api.dto.ReprogramacionProgramadaDto>> listarReprogramaciones(
            @PathVariable String id,
            Authentication authentication) {
        return ResponseEntity.ok(rolExamenService.listarReprogramaciones(id, authentication));
    }

    @GetMapping("/{id}/estudiantes-reprogramables")
    @PreAuthorize("@accesoAcademicoService.puedeProgramarReprogramacion(#id, authentication)")
    @Operation(summary = "Listar estudiantes del grupo con su estado actual para programar reprogramación")
    public ResponseEntity<List<com.xpertiflow.evaluaciones.api.dto.EstudianteReprogramableDto>> listarEstudiantesReprogramables(
            @PathVariable String id,
            Authentication authentication) {
        return ResponseEntity.ok(rolExamenService.listarEstudiantesReprogramables(id, authentication));
    }

    @PostMapping("/{id}/reprogramaciones")
    @PreAuthorize("@accesoAcademicoService.puedeProgramarReprogramacion(#id, authentication)")
    @Operation(summary = "Programar fecha, hora y estudiantes para un examen reprogramado")
    public ResponseEntity<com.xpertiflow.evaluaciones.api.dto.ReprogramacionProgramadaDto> programarReprogramacion(
            @PathVariable String id,
            @Valid @RequestBody com.xpertiflow.evaluaciones.api.dto.ReprogramacionProgramadaRequestDto dto,
            Authentication authentication) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(rolExamenService.programarReprogramacion(id, dto, authentication));
    }

    @PutMapping("/{id}/reprogramaciones/{reprogId}")
    @PreAuthorize("@accesoAcademicoService.puedeProgramarReprogramacion(#id, authentication)")
    @Operation(summary = "Actualizar una agenda de examen reprogramado en estado PROGRAMADO")
    public ResponseEntity<com.xpertiflow.evaluaciones.api.dto.ReprogramacionProgramadaDto> actualizarReprogramacion(
            @PathVariable String id,
            @PathVariable Long reprogId,
            @Valid @RequestBody com.xpertiflow.evaluaciones.api.dto.ReprogramacionProgramadaRequestDto dto,
            Authentication authentication) {
        return ResponseEntity.ok(rolExamenService.actualizarReprogramacion(id, reprogId, dto, authentication));
    }

    @DeleteMapping("/{id}/reprogramaciones/{reprogId}")
    @PreAuthorize("@accesoAcademicoService.puedeProgramarReprogramacion(#id, authentication)")
    @Operation(summary = "Cancelar una agenda de examen reprogramado aún no generado")
    public ResponseEntity<Void> cancelarReprogramacion(
            @PathVariable String id,
            @PathVariable Long reprogId,
            Authentication authentication) {
        rolExamenService.cancelarReprogramacion(id, reprogId, authentication);
        return ResponseEntity.noContent().build();
    }
}
