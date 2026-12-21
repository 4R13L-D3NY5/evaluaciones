package com.xpertiflow.evaluaciones.api.controller;

import com.xpertiflow.evaluaciones.api.dto.sincronizacion.BonificacionEstudianteDetalleDto;
import com.xpertiflow.evaluaciones.api.dto.sincronizacion.ImportarBonificacionesRequestDto;
import com.xpertiflow.evaluaciones.api.dto.sincronizacion.LoteBonificacionDto;
import com.xpertiflow.evaluaciones.application.BonificacionExamenService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequiredArgsConstructor
@RequestMapping("/api/integracion/sincronizacion-sea/bonificaciones")
@Tag(name = "Bonificaciones SEA", description = "Gestión de lotes de puntos extra ponderados aplicados al sincronizar notas al SEA")
public class BonificacionExamenController {

    private final BonificacionExamenService bonificacionService;

    @GetMapping
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA', 'RESPONSABLE_EVALUACIONES')")
    @Operation(summary = "Listar lotes de bonificaciones por sede, carrera y parcial")
    public ResponseEntity<List<LoteBonificacionDto>> listarLotes(
            @RequestParam String sedeCodigo,
            @RequestParam String carreraCodigo,
            @RequestParam(required = false, defaultValue = "FINAL") String tipoParcial) {
        return ResponseEntity.ok(bonificacionService.listarLotes(sedeCodigo, carreraCodigo, tipoParcial));
    }

    @PostMapping
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA', 'RESPONSABLE_EVALUACIONES')")
    @Operation(summary = "Importar un lote de bonificaciones ponderadas desde Excel")
    public ResponseEntity<LoteBonificacionDto> importarLote(
            @Valid @RequestBody ImportarBonificacionesRequestDto request,
            Authentication authentication) {
        String usuario = authentication != null ? authentication.getName() : "SISTEMA";
        return ResponseEntity.ok(bonificacionService.importarLote(request, usuario));
    }

    @GetMapping("/{loteId}/estudiantes")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA', 'RESPONSABLE_EVALUACIONES')")
    @Operation(summary = "Listar estudiantes incluidos en un lote de bonificaciones")
    public ResponseEntity<List<BonificacionEstudianteDetalleDto>> listarEstudiantesPorLote(
            @PathVariable Long loteId) {
        return ResponseEntity.ok(bonificacionService.listarEstudiantesPorLote(loteId));
    }

    @DeleteMapping("/{loteId}")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA', 'RESPONSABLE_EVALUACIONES')")
    @Operation(summary = "Anular un lote de bonificaciones importado")
    public ResponseEntity<LoteBonificacionDto> anularLote(
            @PathVariable Long loteId,
            Authentication authentication) {
        String usuario = authentication != null ? authentication.getName() : "SISTEMA";
        return ResponseEntity.ok(bonificacionService.anularLote(loteId, usuario));
    }
}
