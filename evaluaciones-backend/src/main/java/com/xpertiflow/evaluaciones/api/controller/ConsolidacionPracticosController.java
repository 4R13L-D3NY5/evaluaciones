package com.xpertiflow.evaluaciones.api.controller;

import com.xpertiflow.evaluaciones.api.dto.sincronizacion.ConsolidacionPracticosReporteDto;
import com.xpertiflow.evaluaciones.api.dto.sincronizacion.MigrarPracticosATeoricoRequestDto;
import com.xpertiflow.evaluaciones.api.dto.sincronizacion.MigrarPracticosATeoricoResultadoDto;
import com.xpertiflow.evaluaciones.application.ConsolidacionPracticosService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@RequiredArgsConstructor
@RequestMapping("/api/integracion/sincronizacion-sea/practicos-a-teorico")
@Tag(name = "Consolidación Prácticos a Teórico SEA", description = "Análisis y copia de notas desde grupos prácticos (PA/PS) hacia grupo teórico (TA) en la misma sede")
public class ConsolidacionPracticosController {

    private final ConsolidacionPracticosService consolidacionService;

    @GetMapping("/detectar")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA', 'RESPONSABLE_EVALUACIONES')")
    @Operation(summary = "Detectar asignaturas con grupo teórico y notas rendidas en grupos prácticos de la misma sede")
    public ResponseEntity<ConsolidacionPracticosReporteDto> detectar(
            @RequestParam String sedeCodigo,
            @RequestParam(required = false) String carreraCodigo,
            @RequestParam(required = false, defaultValue = "TODOS") String tipoParcial,
            Authentication authentication) {
        return ResponseEntity.ok(consolidacionService.detectar(sedeCodigo, carreraCodigo, tipoParcial, authentication));
    }

    @PostMapping("/migrar")
    @PreAuthorize("hasAnyRole('ADMINISTRADOR_SISTEMA', 'RESPONSABLE_EVALUACIONES')")
    @Operation(summary = "Copiar/migrar notas desde grupos prácticos hacia el grupo teórico de la misma sede")
    public ResponseEntity<MigrarPracticosATeoricoResultadoDto> migrar(
            @Valid @RequestBody MigrarPracticosATeoricoRequestDto request,
            Authentication authentication,
            HttpServletRequest httpRequest) {
        String ipOrigen = httpRequest != null ? httpRequest.getRemoteAddr() : "127.0.0.1";
        return ResponseEntity.ok(consolidacionService.migrar(request, authentication, ipOrigen));
    }
}
